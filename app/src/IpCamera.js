'use strict';

/**
 * IP camera (RTSP) ingestion.
 *
 * Presenters add RTSP surveillance/IP cameras to a room; each running camera shows up as a
 * video-only "virtual participant" that everyone consumes like any other webcam.
 *
 *   RTSP camera -> FFmpeg (transcode to VP8/H264) -> RTP on loopback -> RtpRelay -> PlainTransport -> Producer
 *
 * - FFmpeg is spawned without a shell, with an argument array and a protocol whitelist.
 * - Optional passthrough: H.264 cameras are forwarded without transcoding while their stream suits
 *   WebRTC (see H264PassthroughGuard.js), otherwise FFmpeg restarts and transcodes to H264.
 * - The relay keeps a single, stable source port for the mediasoup PlainTransport (comedia mode
 *   locks onto the first sender), so FFmpeg can be restarted on reconnect without recreating the
 *   producer, and it rewrites sequence numbers/timestamps so the consumers see one seamless stream.
 * - Camera URLs (and their credentials) stay on the server: participants only see the camera name,
 *   presenters get a redacted URL.
 * - SSRF: only rtsp:// and rtsps://, the host is resolved and every address must be public unless the
 *   server config explicitly allows private networks or lists the host. FFmpeg connects through a
 *   loopback relay (see RtspRelay.js) tied to the validated IP address, so neither a DNS answer nor
 *   an RTSP redirect can move the connection to another host after the check.
 */

const dgram = require('node:dgram');
const dns = require('node:dns').promises;
const net = require('node:net');
const nodeCrypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { v4: uuidv4 } = require('uuid');
const config = require('./config');
const H264PassthroughGuard = require('./H264PassthroughGuard');
const Peer = require('./Peer');
const RtspRelay = require('./RtspRelay');
const Validator = require('./Validator');
const checkXSS = require('./XSS');
const Logger = require('./Logger');

const log = new Logger('IpCamera');

const STATUS = Object.freeze({
    STOPPED: 'stopped',
    CONNECTING: 'connecting',
    LIVE: 'live',
    RECONNECTING: 'reconnecting',
    ERROR: 'error',
});

const PEER_ID_PREFIX = 'ipcam-';
const MAX_URL_LENGTH = 2048;
const MAX_NAME_LENGTH = 32;
const DEFAULT_NAME = 'IP camera';
const PAYLOAD_TYPES = { vp8: 101, h264: 102 };
const RTP_PACKET_SIZE = 1200;
const STDERR_TAIL_LENGTH = 4096;
const KILL_TIMEOUT_MS = 3000;
const WATCHDOG_INTERVAL_MS = 1000;
const RECONNECT_MIN_DELAY_MS = 2000;
const PASSTHROUGH_MAX_KEYFRAME_INTERVAL = 5; // seconds
const PASSTHROUGH_ERROR =
    /bitstream filter|\bmux(er|ing)\b|could not write header|timestamps are unset|non[- ]monoton/i;
const INPUT_PROTOCOLS = 'rtsp,tcp,udp,rtp'; // TLS (rtsps) is handled by RtspRelay
const SENSITIVE_QUERY_KEY = /pass|pwd|token|key|secret|auth|user|login|sig/i;

// Never reachable, even when private networks are allowed: unspecified, link-local (cloud metadata)
// and multicast/reserved ranges. Only an explicit allowedHosts entry can open them.
const ALWAYS_BLOCKED = new net.BlockList();
ALWAYS_BLOCKED.addSubnet('0.0.0.0', 8, 'ipv4');
ALWAYS_BLOCKED.addSubnet('169.254.0.0', 16, 'ipv4');
ALWAYS_BLOCKED.addSubnet('224.0.0.0', 3, 'ipv4');
ALWAYS_BLOCKED.addAddress('::', 'ipv6');
ALWAYS_BLOCKED.addSubnet('fe80::', 10, 'ipv6');
ALWAYS_BLOCKED.addSubnet('ff00::', 8, 'ipv6');

// Cameras started on this server (all rooms), for the server-wide limit
const runningCameras = new Set();

// Server.js listens to push camera list updates to the presenters of the room
const events = new EventEmitter();

class IpCameraError extends Error {
    constructor(message) {
        super(message);
        this.name = 'IpCameraError';
    }
}

// ####################################################
// CONFIG
// ####################################################

function toInt(value, fallback, min, max) {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(Math.max(n, min), max);
}

function parseAllowedHosts(value) {
    const entries = Array.isArray(value) ? value : String(value || '').split(',');
    const allowed = { addresses: new net.BlockList(), hostnames: new Set(), suffixes: [], size: 0 };

    for (const raw of entries) {
        const entry = String(raw || '')
            .trim()
            .toLowerCase();
        if (!entry) continue;

        const cidr = entry.match(/^([0-9a-f:.]+)\/(\d{1,3})$/);
        if (cidr && net.isIP(cidr[1])) {
            const type = net.isIPv6(cidr[1]) ? 'ipv6' : 'ipv4';
            const prefix = parseInt(cidr[2], 10);
            if (prefix > (type === 'ipv6' ? 128 : 32)) continue;
            allowed.addresses.addSubnet(cidr[1], prefix, type);
        } else if (net.isIP(entry)) {
            allowed.addresses.addAddress(entry, net.isIPv6(entry) ? 'ipv6' : 'ipv4');
        } else if (entry.startsWith('*.') && entry.length > 2) {
            allowed.suffixes.push(entry.slice(1));
        } else if (/^[a-z0-9.-]+$/.test(entry)) {
            allowed.hostnames.add(entry.replace(/\.$/, ''));
        } else {
            continue;
        }
        allowed.size++;
    }
    return allowed;
}

function normalizeConfig(cfg = {}) {
    const passthrough = cfg.passthrough === true;
    return {
        enabled: cfg.enabled === true,
        ffmpegPath: cfg.ffmpegPath || 'ffmpeg',
        maxCameras: toInt(cfg.maxCameras, 10, 1, 1000),
        maxCamerasPerRoom: toInt(cfg.maxCamerasPerRoom, 4, 1, 100),
        allowPrivateNetworks: cfg.allowPrivateNetworks === true,
        allowedHosts: parseAllowedHosts(cfg.allowedHosts),
        allowedHostsOnly: cfg.allowedHostsOnly === true,
        rtspTransport: String(cfg.rtspTransport || '').toLowerCase() === 'udp' ? 'udp' : 'tcp',
        passthrough,
        // The producer codec can't change: the passthrough fallback must be H264 too
        videoCodec: passthrough || String(cfg.videoCodec || '').toLowerCase() === 'h264' ? 'h264' : 'vp8',
        maxWidth: toInt(cfg.maxWidth, 1280, 160, 3840),
        maxHeight: toInt(cfg.maxHeight, 720, 120, 2160),
        fps: toInt(cfg.fps, 15, 1, 60),
        videoBitrate: toInt(cfg.videoBitrate, 1500, 100, 20000),
        keyframeInterval: toInt(cfg.keyframeInterval, 2, 1, 10),
        connectTimeoutMs: toInt(cfg.connectTimeout, 20, 3, 300) * 1000,
        stallTimeoutMs: toInt(cfg.stallTimeout, 10, 3, 300) * 1000,
        reconnect: cfg.reconnect !== false,
        reconnectMaxDelayMs: toInt(cfg.reconnectMaxDelay, 30, 2, 600) * 1000,
        maxReconnectAttempts: toInt(cfg.maxReconnectAttempts, 0, 0, 100000),
        listenIp: '127.0.0.1',
    };
}

// ####################################################
// URL
// ####################################################

/**
 * Strict RTSP URL parser. The original user info, path and query are kept verbatim (FFmpeg gets
 * them as typed), only the host is validated and later swapped for the resolved address.
 * @param {string} raw
 * @returns {{scheme: string, userinfo: string, host: string, port: number|null, rest: string}}
 */
function parseRtspUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) throw new IpCameraError('Enter the RTSP URL');
    const value = raw.trim();
    if (value.length > MAX_URL_LENGTH) throw new IpCameraError('The RTSP URL is too long');
    if (/[\s\u0000-\u001F\u007F]/.test(value)) throw new IpCameraError('The RTSP URL contains invalid characters');

    const match = value.match(/^(rtsps?):\/\/([^/?#]*)([^#]*)$/i);
    if (!match) {
        throw new IpCameraError(
            /^rtsps?:\/\//i.test(value) ? 'Invalid RTSP URL' : 'The URL must start with rtsp:// or rtsps://'
        );
    }

    const [, scheme, authority, rest] = match;
    const at = authority.lastIndexOf('@');
    const userinfo = at >= 0 ? authority.slice(0, at) : '';
    const hostPort = at >= 0 ? authority.slice(at + 1) : authority;

    let host;
    let port;
    const ipv6 = hostPort.match(/^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/i);
    if (ipv6) {
        if (!net.isIPv6(ipv6[1])) throw new IpCameraError('Invalid camera host');
        host = ipv6[1].toLowerCase();
        port = ipv6[2];
    } else {
        const hp = hostPort.match(/^([a-z0-9.-]+)(?::(\d{1,5}))?$/i);
        if (!hp) throw new IpCameraError('Invalid camera host');
        host = hp[1].toLowerCase().replace(/\.$/, '');
        port = hp[2];
        const labels = host.split('.');
        const validName = labels.every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
        // Numeric forms other than dotted-quad IPv4 (0x7f000001, 2130706433, 0177.0.0.1) only obfuscate an address
        const numericLike = labels.every((label) => /^(0x[0-9a-f]*|\d+)$/.test(label));
        if (!host || host.length > 253 || (!net.isIPv4(host) && (!validName || numericLike))) {
            throw new IpCameraError('Invalid camera host');
        }
    }

    let portNumber = null;
    if (port !== undefined) {
        portNumber = Number(port);
        if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
            throw new IpCameraError('Invalid camera port');
        }
    }

    return { scheme: scheme.toLowerCase(), userinfo, host, port: portNumber, rest };
}

function formatHost(host) {
    return net.isIPv6(host) ? `[${host}]` : host;
}

function buildRtspUrl(parsed, address = parsed.host) {
    const auth = parsed.userinfo ? `${parsed.userinfo}@` : '';
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.scheme}://${auth}${formatHost(address)}${port}${parsed.rest}`;
}

// rtsp://user:pass@cam:554/live?password=x -> rtsp://***@cam:554/live?password=***
function redactRtspUrl(parsed) {
    const auth = parsed.userinfo ? '***@' : '';
    const port = parsed.port ? `:${parsed.port}` : '';
    const [path, query] = splitOnce(parsed.rest, '?');
    const safeQuery =
        query === undefined
            ? ''
            : '?' +
              query
                  .split('&')
                  .map((pair) => {
                      const [key] = splitOnce(pair, '=');
                      return SENSITIVE_QUERY_KEY.test(key) && pair.includes('=') ? `${key}=***` : pair;
                  })
                  .join('&');
    return `${parsed.scheme}://${auth}${formatHost(parsed.host)}${port}${path}${safeQuery}`;
}

function splitOnce(value, separator) {
    const index = value.indexOf(separator);
    return index < 0 ? [value] : [value.slice(0, index), value.slice(index + 1)];
}

// ::ffff:10.0.0.1 -> 10.0.0.1, so IPv4 rules also apply to mapped addresses
function normalizeAddress(address) {
    const mapped = String(address).match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
    return mapped ? mapped[1] : String(address).toLowerCase();
}

function addressType(address) {
    return net.isIPv6(address) ? 'ipv6' : 'ipv4';
}

/**
 * Resolve the camera host and enforce the server network policy (SSRF protection).
 * @param {object} parsed parseRtspUrl() result
 * @param {object} policy normalized config (allowPrivateNetworks, allowedHosts, allowedHostsOnly)
 * @param {Function} lookup dns.promises.lookup compatible
 * @returns {Promise<{address: string, family: number}>} the only address the RTSP relay may connect to
 */
async function resolveCameraHost(parsed, policy, lookup = dns.lookup) {
    const { host } = parsed;
    let records;
    if (net.isIP(host)) {
        records = [{ address: host, family: net.isIP(host) }];
    } else {
        try {
            records = await lookup(host, { all: true, verbatim: true });
        } catch (error) {
            throw new IpCameraError('Unable to resolve the camera host');
        }
        if (!Array.isArray(records) || records.length === 0) {
            throw new IpCameraError('Unable to resolve the camera host');
        }
    }

    const addresses = records.map((record) => normalizeAddress(record.address)).filter((a) => net.isIP(a));
    if (addresses.length === 0) throw new IpCameraError('Unable to resolve the camera host');

    const allowed = policy.allowedHosts;
    const allowedByName = allowed.hostnames.has(host) || allowed.suffixes.some((suffix) => host.endsWith(suffix));
    const allowedByAddress = addresses.every((a) => allowed.addresses.check(a, addressType(a)));
    const explicitlyAllowed = allowedByName || allowedByAddress;

    if (!explicitlyAllowed) {
        if (policy.allowedHostsOnly) {
            throw new IpCameraError('This camera host is not allowed by the server configuration');
        }
        if (addresses.some((a) => ALWAYS_BLOCKED.check(a, addressType(a)))) {
            throw new IpCameraError('This camera address is not allowed');
        }
        const isPrivate =
            Validator.isPrivateOrLoopbackHost(host) || addresses.some((a) => Validator.isPrivateOrLoopbackHost(a));
        if (isPrivate && !policy.allowPrivateNetworks) {
            throw new IpCameraError('Cameras on local or private networks are not allowed on this server');
        }
    }

    return { address: addresses[0], family: net.isIP(addresses[0]) };
}

// ####################################################
// FFMPEG
// ####################################################

// Forwards the camera H.264 as is. SPS/PPS are repeated before each key frame: many cameras only send
// them in the SDP, but participants need them to start decoding. Fails for other codecs (HEVC, MJPEG...).
const PASSTHROUGH_ARGS = ['-c:v', 'copy', '-copyinkf', '-bsf:v', 'h264_mp4toannexb,dump_extra=freq=keyframe'];

function buildTranscodeArgs(cfg) {
    const gop = String(cfg.fps * cfg.keyframeInterval);
    const bitrate = `${cfg.videoBitrate}k`;
    const bufsize = `${cfg.videoBitrate * 2}k`;
    const codecArgs =
        cfg.videoCodec === 'h264'
            ? [
                  '-c:v',
                  'libx264',
                  '-preset',
                  'ultrafast',
                  '-tune',
                  'zerolatency',
                  '-profile:v',
                  'baseline',
                  '-bf',
                  '0',
                  '-sc_threshold',
                  '0',
                  '-keyint_min',
                  gop,
              ]
            : [
                  '-c:v',
                  'libvpx',
                  '-deadline',
                  'realtime',
                  '-cpu-used',
                  '8',
                  '-lag-in-frames',
                  '0',
                  '-auto-alt-ref',
                  '0',
                  '-error-resilient',
                  '1',
              ];

    return [
        '-vf',
        `scale=w='min(iw,${cfg.maxWidth})':h='min(ih,${cfg.maxHeight})':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=${cfg.fps},format=yuv420p`,
        ...codecArgs,
        '-b:v',
        bitrate,
        '-maxrate',
        bitrate,
        '-bufsize',
        bufsize,
        // Frequent key frames: the producer can't forward keyframe requests to FFmpeg
        '-g',
        gop,
    ];
}

function buildFfmpegArgs({ inputUrl, rtpPort, payloadType, ssrc, cfg, passthrough = false }) {
    return [
        '-hide_banner',
        '-nostdin',
        '-nostats',
        '-loglevel',
        'error',
        '-protocol_whitelist',
        INPUT_PROTOCOLS,
        '-rtsp_transport',
        cfg.rtspTransport,
        '-fflags',
        '+genpts+discardcorrupt+nobuffer',
        '-flags',
        'low_delay',
        '-i',
        inputUrl,
        '-map',
        '0:v:0',
        '-an',
        '-sn',
        '-dn',
        ...(passthrough ? PASSTHROUGH_ARGS : buildTranscodeArgs(cfg)),
        '-f',
        'rtp',
        '-payload_type',
        String(payloadType),
        '-ssrc',
        String(ssrc),
        // connect=1: if this server dies the relay port closes, the next send fails and FFmpeg exits (no orphans)
        `rtp://127.0.0.1:${rtpPort}?rtcpport=${rtpPort}&pkt_size=${RTP_PACKET_SIZE}&connect=1`,
    ];
}

function getProducerRtpParameters(codec, payloadType, ssrc) {
    const codecs =
        codec === 'h264'
            ? [
                  {
                      mimeType: 'video/H264',
                      payloadType,
                      clockRate: 90000,
                      parameters: {
                          'packetization-mode': 1,
                          'profile-level-id': '42e01f',
                          'level-asymmetry-allowed': 1,
                      },
                      rtcpFeedback: [],
                  },
              ]
            : [{ mimeType: 'video/VP8', payloadType, clockRate: 90000, rtcpFeedback: [] }];
    return { codecs, encodings: [{ ssrc }], rtcp: { cname: 'ipcamera', reducedSize: true } };
}

/**
 * Map FFmpeg output to a short, credential-free message for the presenters.
 * fatal: retrying can't help (bad credentials, missing encoder...).
 */
function classifyFfmpegError(stderr = '', killedReason = null, spawnError = null) {
    if (spawnError) {
        return spawnError.code === 'ENOENT'
            ? { message: 'FFmpeg is not installed on the server', fatal: true }
            : { message: 'FFmpeg could not be started', fatal: true };
    }
    if (killedReason === 'connect timeout') return { message: 'Connection timed out', fatal: false };
    if (killedReason === 'stalled') return { message: 'No video received from the camera', fatal: false };

    const s = String(stderr).toLowerCase();
    const rules = [
        [/rtsp redirect refused/, 'The camera redirects to another address, which is not allowed', true],
        [/malformed rtsp reply/, 'Unsupported or invalid camera stream', false],
        [
            /401 unauthorized|authorization failed|authentication failed/,
            'Authentication failed, check the camera username and password',
            true,
        ],
        [/403 forbidden/, 'Access denied by the camera', true],
        [/not on whitelist/, 'Unsupported stream protocol', true],
        [/unknown encoder|encoder not found|could not find encoder/, 'Video encoder not available in FFmpeg', true],
        [/404 not found|stream not found/, 'Stream not found, check the RTSP path', false],
        [/connection refused|econnrefused/, 'Connection refused by the camera', false],
        [
            /no route to host|network is unreachable|host is unreachable|ehostunreach|enetunreach/,
            'Camera host unreachable',
            false,
        ],
        [/timed out|timeout|etimedout/, 'Connection timed out', false],
        [/matches no streams|does not contain any stream|no video/, 'The camera stream has no video', false],
        [
            /invalid data found|could not find codec parameters|error while decoding/,
            'Unsupported or invalid camera stream',
            false,
        ],
    ];
    for (const [pattern, message, fatal] of rules) {
        if (pattern.test(s)) return { message, fatal };
    }
    return { message: 'Camera connection lost', fatal: false };
}

// ####################################################
// RTP RELAY
// ####################################################

function isLoopback(address) {
    return /^127\./.test(address) || address === '::1' || /^::ffff:127\./i.test(address);
}

/**
 * Loopback UDP relay between FFmpeg and the PlainTransport. One socket receives FFmpeg's RTP and
 * sends it to mediasoup, so mediasoup always sees the same source address across FFmpeg restarts.
 * Each FFmpeg run starts its own sequence/timestamp space: they are rewritten to continue the
 * previous run, and the SSRC is forced to the producer's one. RTCP is dropped.
 * With a guard (passthrough runs), packets stop being forwarded as soon as it rejects the stream.
 */
class RtpRelay {
    constructor({ payloadType, ssrc, targetIp = '127.0.0.1', targetPort, bindIp = '127.0.0.1', onPacket, onReject }) {
        this.payloadType = payloadType;
        this.ssrc = ssrc >>> 0;
        this.targetIp = targetIp;
        this.targetPort = targetPort;
        this.bindIp = bindIp;
        this.onPacket = onPacket || (() => {});
        this.onReject = onReject || (() => {});
        this.socket = null;
        this.port = null;
        this.closed = false;
        this.packets = 0;
        this.lastSeq = null;
        this.lastTs = null;
        this.lastAt = 0;
        this.newRun();
    }

    open() {
        return new Promise((resolve, reject) => {
            const socket = dgram.createSocket(net.isIPv6(this.bindIp) ? 'udp6' : 'udp4');
            this.socket = socket;
            socket.once('error', reject);
            socket.on('message', (msg, rinfo) => this.handleMessage(msg, rinfo));
            socket.bind(0, this.bindIp, () => {
                socket.off('error', reject);
                socket.on('error', (error) => log.warn('RTP relay socket error', { error: error.message }));
                this.port = socket.address().port;
                resolve(this.port);
            });
        });
    }

    // Called before each FFmpeg (re)start
    newRun(guard = null) {
        this.guard = guard;
        this.runSourcePort = null;
        this.runStarted = false;
        this.seqOffset = 0;
        this.tsOffset = 0;
    }

    handleMessage(msg, rinfo) {
        if (this.closed) return;
        // RTCP feedback from mediasoup (receiver reports, keyframe requests) can't be forwarded to FFmpeg
        if (rinfo.port === this.targetPort) return;
        if (!isLoopback(rinfo.address)) return;
        const packet = this.rewrite(msg, rinfo.port);
        if (!packet) {
            if (this.guard?.rejected) this.onReject(this.guard.rejected);
            return;
        }
        this.socket.send(packet, this.targetPort, this.targetIp);
        this.onPacket(packet);
    }

    /**
     * @returns {Buffer|null} rewritten RTP packet, or null when dropped
     */
    rewrite(msg, sourcePort, now = Date.now()) {
        if (!Buffer.isBuffer(msg) || msg.length < 12) return null;
        if (msg[0] >> 6 !== 2) return null;
        const secondByte = msg[1];
        if (secondByte >= 192 && secondByte <= 223) return null; // RTCP (RFC 5761)
        if ((secondByte & 0x7f) !== this.payloadType) return null;

        // Only one sender per run: the FFmpeg process that sent the first packet
        if (this.runSourcePort === null) this.runSourcePort = sourcePort;
        else if (sourcePort !== this.runSourcePort) return null;

        if (this.guard && !this.guard.check(msg)) return null;

        const seqIn = msg.readUInt16BE(2);
        const tsIn = msg.readUInt32BE(4);

        if (!this.runStarted) {
            this.runStarted = true;
            if (this.lastSeq !== null) {
                const elapsedTicks = Math.max(Math.round((now - this.lastAt) * 90), 1);
                this.seqOffset = (this.lastSeq + 1 - seqIn) & 0xffff;
                this.tsOffset = (this.lastTs + elapsedTicks - tsIn) >>> 0;
            }
        }

        const seq = (seqIn + this.seqOffset) & 0xffff;
        const ts = (tsIn + this.tsOffset) >>> 0;
        msg.writeUInt16BE(seq, 2);
        msg.writeUInt32BE(ts, 4);
        msg.writeUInt32BE(this.ssrc, 8);

        this.lastSeq = seq;
        this.lastTs = ts;
        this.lastAt = now;
        this.packets++;
        return msg;
    }

    close() {
        if (this.closed) return;
        this.closed = true;
        try {
            this.socket?.close();
        } catch (error) {
            // already closed
        }
    }
}

// ####################################################
// MANAGER (one per room)
// ####################################################

function sanitizeName(name) {
    if (typeof name !== 'string') return '';
    return checkXSS(name)
        .replace(/[\u0000-\u001F\u007F<>"'`]/g, '')
        .trim()
        .slice(0, MAX_NAME_LENGTH)
        .trim();
}

function randomSsrc() {
    return nodeCrypto.randomInt(1, 0xffffffff);
}

class IpCameraManager {
    /**
     * @param {object} room - Room instance (router, peers, broadcast helpers)
     * @param {object} [options]
     * @param {object} [options.config] - config.media.ipCamera (default: from config.js)
     * @param {Function} [options.spawn] - child_process.spawn compatible (tests)
     * @param {Function} [options.lookup] - dns.promises.lookup compatible (tests)
     */
    constructor(room, options = {}) {
        this.room = room;
        this.cfg = normalizeConfig(options.config !== undefined ? options.config : config?.media?.ipCamera);
        this.spawn = options.spawn || spawn;
        this.lookup = options.lookup || dns.lookup;
        this.cameras = new Map(); // camera id -> camera
        this.closed = false;
    }

    get enabled() {
        return this.cfg.enabled;
    }

    static getRunningCount() {
        return runningCameras.size;
    }

    // ####################################################
    // QUERIES
    // ####################################################

    // Presenter view: never includes the URL credentials or the resolved address
    toInfo(camera) {
        return {
            id: camera.id,
            name: camera.name,
            url: camera.displayUrl,
            status: camera.status,
            error: camera.error,
            peer_id: camera.announced && camera.peer ? camera.peer.id : null,
            attempts: camera.attempts,
            next_retry_at: camera.status === STATUS.RECONNECTING ? camera.nextRetryAt : null,
            status_since: camera.statusSince,
            added_by: camera.addedBy,
            created_at: camera.createdAt,
        };
    }

    list() {
        return [...this.cameras.values()].map((camera) => this.toInfo(camera));
    }

    get(id) {
        const camera = typeof id === 'string' ? this.cameras.get(id) : null;
        if (!camera) throw new IpCameraError('Camera not found');
        return camera;
    }

    getByPeerId(peerId) {
        if (typeof peerId !== 'string' || !peerId.startsWith(PEER_ID_PREFIX)) return null;
        for (const camera of this.cameras.values()) {
            if (camera.peer?.id === peerId) return camera;
        }
        return null;
    }

    isCameraPeer(peerId) {
        return this.getByPeerId(peerId) !== null;
    }

    // ####################################################
    // ACTIONS
    // ####################################################

    assertUsable() {
        if (!this.enabled) throw new IpCameraError('IP cameras are not enabled on this server');
        if (this.closed) throw new IpCameraError('Room is not active');
    }

    async add({ name, url, start = true } = {}, { addedBy = null } = {}) {
        this.assertUsable();
        if (this.cameras.size >= this.cfg.maxCamerasPerRoom) {
            throw new IpCameraError('Maximum number of IP cameras for this room reached');
        }

        const parsed = parseRtspUrl(url);
        // Early feedback; the policy is enforced again on every (re)connect
        await resolveCameraHost(parsed, this.cfg, this.lookup);

        const cameraName = this.getUniqueCameraName(sanitizeName(name) || DEFAULT_NAME);
        if (this.closed) throw new IpCameraError('Room is not active');
        if (this.cameras.size >= this.cfg.maxCamerasPerRoom) {
            throw new IpCameraError('Maximum number of IP cameras for this room reached');
        }

        const camera = {
            id: uuidv4(),
            name: cameraName,
            parsed,
            displayUrl: redactRtspUrl(parsed),
            status: STATUS.STOPPED,
            error: null,
            statusSince: Date.now(),
            addedBy: typeof addedBy === 'string' ? addedBy : null,
            createdAt: Date.now(),
            attempts: 0,
            passthrough: false,
            nextRetryAt: null,
            active: false,
            session: null,
            peer: null,
            transport: null,
            producer: null,
            relay: null,
            run: null,
            announced: false,
            retryTimer: null,
            watchdog: null,
            lastPacketAt: 0,
        };
        this.cameras.set(camera.id, camera);

        log.info('IP camera added', {
            room_id: this.room.id,
            camera_id: camera.id,
            name: camera.name,
            url: camera.displayUrl,
            added_by: camera.addedBy,
        });
        this.notify();

        if (start !== false) {
            try {
                await this.start(camera.id);
            } catch (error) {
                // Kept in the list with its error, so the presenter can fix the cause and start it again
                if (!(error instanceof IpCameraError)) throw error;
            }
        }
        return this.toInfo(camera);
    }

    async start(id) {
        this.assertUsable();
        const camera = this.get(id);
        if (camera.active) return this.toInfo(camera);

        if (runningCameras.size >= this.cfg.maxCameras) {
            this.setStatus(camera, STATUS.ERROR, 'Maximum number of IP cameras on this server reached');
            throw new IpCameraError('Maximum number of IP cameras on this server reached');
        }
        if (this.room.getPeersCount() >= this.room.maxParticipants) {
            this.setStatus(camera, STATUS.ERROR, 'Room is full');
            throw new IpCameraError('Room is full');
        }

        const session = Symbol('session');
        camera.active = true;
        camera.session = session;
        camera.attempts = 0;
        camera.passthrough = this.cfg.passthrough;
        runningCameras.add(camera);
        this.setStatus(camera, STATUS.CONNECTING, null);

        try {
            await this.setupMedia(camera);
        } catch (error) {
            if (camera.session === session) {
                const message = error instanceof IpCameraError ? error.message : 'Unable to start the camera';
                if (!(error instanceof IpCameraError)) {
                    log.error('IP camera media setup failed', { camera_id: camera.id, error: error.message });
                }
                this.teardown(camera, STATUS.ERROR, message);
                throw new IpCameraError(message);
            }
            throw new IpCameraError('Camera stopped');
        }
        if (camera.session !== session) throw new IpCameraError('Camera stopped');

        camera.watchdog = setInterval(() => this.checkWatchdog(camera), WATCHDOG_INTERVAL_MS);
        camera.watchdog.unref?.();

        await this.spawnRun(camera, session);
        return this.toInfo(camera);
    }

    stop(id, reason = 'stopped by presenter') {
        const camera = this.get(id);
        if (camera.active) {
            this.teardown(camera, STATUS.STOPPED, null, reason);
        } else if (camera.status !== STATUS.STOPPED) {
            this.setStatus(camera, STATUS.STOPPED, null);
        }
        return this.toInfo(camera);
    }

    remove(id, reason = 'removed by presenter') {
        const camera = this.get(id);
        if (camera.active) this.teardown(camera, STATUS.STOPPED, null, reason, { notify: false });
        this.cameras.delete(id);
        log.info('IP camera removed', { room_id: this.room.id, camera_id: id, name: camera.name, reason });
        this.notify();
        return true;
    }

    // Presenter eject/ban on the camera tile
    handlePeerAction(peerId, action) {
        const camera = this.getByPeerId(peerId);
        if (!camera) return false;
        if (action === 'ban') this.remove(camera.id, 'banned by presenter');
        else this.stop(camera.id, 'ejected by presenter');
        return true;
    }

    // Room closed: stop every camera and forget them
    closeAll(reason = 'room closed') {
        if (this.closed) return;
        this.closed = true;
        for (const camera of this.cameras.values()) {
            if (camera.active) this.teardown(camera, STATUS.STOPPED, null, reason, { notify: false });
        }
        this.cameras.clear();
    }

    // ####################################################
    // MEDIA
    // ####################################################

    async setupMedia(camera) {
        const { room, cfg } = this;
        await room.ready();
        const router = room.router;
        if (!router || router.closed || this.closed) throw new IpCameraError('Room is not active');

        const transport = await router.createPlainTransport({
            listenInfo: { protocol: 'udp', ip: cfg.listenIp },
            comedia: true,
        });
        camera.transport = transport;

        const peerId = `${PEER_ID_PREFIX}${uuidv4()}`;
        const peer = new Peer(peerId, { peer_info: this.buildPeerInfo(camera, peerId) });
        peer.isIpCamera = true;
        peer.addTransport(transport);
        camera.peer = peer;

        transport.observer.once('close', () => {
            if (camera.transport === transport && camera.active) {
                this.teardown(camera, STATUS.STOPPED, null, 'transport closed');
            }
        });

        const payloadType = PAYLOAD_TYPES[cfg.videoCodec];
        const ssrc = randomSsrc();
        const producer = await peer.createProducer(
            transport.id,
            getProducerRtpParameters(cfg.videoCodec, payloadType, ssrc),
            'video',
            'videoType'
        );
        camera.producer = producer;
        producer.observer.once('close', () => {
            room.clearVideoTextAnnotations(producer.id);
            room.clearVideoDrawingAnnotations(producer.id);
        });

        const relay = new RtpRelay({
            payloadType,
            ssrc,
            targetIp: transport.tuple.localAddress || cfg.listenIp,
            targetPort: transport.tuple.localPort,
            bindIp: cfg.listenIp,
            onPacket: () => this.onPacket(camera),
            onReject: (reason) => this.rejectPassthrough(camera, camera.run, reason),
        });
        camera.relay = relay;
        await relay.open();
        camera.payloadType = payloadType;
        camera.ssrc = ssrc;
    }

    buildPeerInfo(camera, peerId) {
        return {
            join_data_time: new Date().toISOString(),
            join_tz_offset: 0,
            peer_uuid: uuidv4(),
            peer_id: peerId,
            peer_name: camera.name,
            peer_avatar: false,
            peer_token: false,
            peer_presenter: false,
            peer_audio: false,
            peer_audio_volume: 100,
            peer_video: true,
            peer_screen: false,
            peer_recording: false,
            peer_video_privacy: false,
            peer_hand: false,
            peer_lobby: false,
            peer_ipcam: true,
            ipcam_status: STATUS.CONNECTING,
            is_desktop_device: true,
            is_mobile_device: false,
            is_tablet_device: false,
            is_ipad_pro_device: false,
            os_name: 'IP camera',
            os_version: '',
            browser_name: 'RTSP',
            browser_version: '',
            user_agent: 'RTSP',
        };
    }

    async spawnRun(camera, session) {
        let address;
        try {
            ({ address } = await resolveCameraHost(camera.parsed, this.cfg, this.lookup));
        } catch (error) {
            if (camera.session !== session) return;
            const message = error instanceof IpCameraError ? error.message : 'Unable to resolve the camera host';
            // A policy violation won't fix itself; a DNS failure might
            const fatal = !/resolve/i.test(message);
            return this.onRunFailed(camera, session, message, fatal);
        }
        if (camera.session !== session) return;

        const secure = camera.parsed.scheme === 'rtsps';
        const rtspTransport = secure ? 'tcp' : this.cfg.rtspTransport;
        const rtspRelay = new RtspRelay({
            address,
            host: camera.parsed.host,
            port: camera.parsed.port,
            secure,
            udp: rtspTransport === 'udp',
            onError: (error) => {
                run.stderr = `${run.stderr}\n${error.message}\n`.slice(-STDERR_TAIL_LENGTH);
            },
        });
        const run = {
            session,
            rtspRelay,
            guard: camera.passthrough
                ? new H264PassthroughGuard({
                      maxWidth: this.cfg.maxWidth,
                      maxHeight: this.cfg.maxHeight,
                      maxKeyframeInterval: PASSTHROUGH_MAX_KEYFRAME_INTERVAL,
                  })
                : null,
            child: null,
            stderr: '',
            killedReason: null,
            spawnError: null,
            exited: false,
            live: false,
            startedAt: Date.now(),
        };

        try {
            await rtspRelay.open();
        } catch (error) {
            log.error('RTSP relay failed', { room_id: this.room.id, camera_id: camera.id, error: error.message });
            return this.onRunFailed(camera, session, 'Unable to start the camera', false);
        }
        if (camera.session !== session) {
            rtspRelay.close();
            return;
        }

        camera.relay.newRun(run.guard);
        const args = buildFfmpegArgs({
            inputUrl: buildRtspUrl({ ...camera.parsed, scheme: 'rtsp', port: rtspRelay.port }, rtspRelay.bindIp),
            rtpPort: camera.relay.port,
            payloadType: camera.payloadType,
            ssrc: camera.ssrc,
            cfg: { ...this.cfg, rtspTransport },
            passthrough: camera.passthrough,
        });
        camera.run = run;

        let child;
        try {
            child = this.spawn(this.cfg.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        } catch (error) {
            run.exited = true;
            camera.run = null;
            rtspRelay.close();
            const { message, fatal } = classifyFfmpegError('', null, error);
            return this.onRunFailed(camera, session, message, fatal);
        }
        run.child = child;

        child.stdout?.resume();
        child.stderr?.on('data', (chunk) => {
            run.stderr = (run.stderr + chunk.toString()).slice(-STDERR_TAIL_LENGTH);
        });
        child.on('error', (error) => {
            run.spawnError = error;
            // 'close' may not follow a failed spawn
            setImmediate(() => this.onRunExit(camera, run, null, null));
        });
        child.on('close', (code, signal) => this.onRunExit(camera, run, code, signal));

        log.info('IP camera connecting', {
            room_id: this.room.id,
            camera_id: camera.id,
            name: camera.name,
            url: camera.displayUrl,
            attempt: camera.attempts,
            codec: this.cfg.videoCodec,
            passthrough: camera.passthrough,
            pid: child.pid,
        });
    }

    onPacket(camera) {
        camera.lastPacketAt = Date.now();
        const run = camera.run;
        // Passthrough: shown to the participants only once the stream is known to be playable
        if (run && !run.live && (!run.guard || run.guard.approved)) {
            run.live = true;
            this.onRunLive(camera, run);
        }
    }

    // The camera stream can't be sent as is: restart FFmpeg in transcode mode, until the camera is started again
    rejectPassthrough(camera, run, reason) {
        if (!camera.active || !camera.passthrough || !run) return;
        camera.passthrough = false;
        log.info('IP camera passthrough not possible, transcoding', {
            room_id: this.room.id,
            camera_id: camera.id,
            name: camera.name,
            reason,
        });
        this.killRun(run, 'passthrough');
    }

    onRunLive(camera, run) {
        if (!camera.active || camera.session !== run.session) return;
        camera.attempts = 0;
        if (!camera.announced && !this.announce(camera)) return;
        this.setStatus(camera, STATUS.LIVE, null);
        log.info('IP camera live', { room_id: this.room.id, camera_id: camera.id, name: camera.name });
    }

    // Adds the camera to the room as a participant, on its first frames
    announce(camera) {
        const { room } = this;
        const { peer, producer } = camera;
        if (this.closed || !peer || !producer || producer.closed || room.router?.closed) {
            this.teardown(camera, STATUS.STOPPED, null, 'room not active');
            return false;
        }
        if (room.getPeersCount() >= room.maxParticipants) {
            this.teardown(camera, STATUS.ERROR, 'Room is full', 'room full');
            return false;
        }

        peer.peer_name = this.getUniquePeerName(camera.name);
        peer.peer_info.peer_name = peer.peer_name;
        peer.peer_info.ipcam_status = STATUS.LIVE;

        room.addPeer(peer);
        camera.announced = true;

        room.broadCast(peer.id, 'newProducers', [
            {
                producer_id: producer.id,
                producer_socket_id: peer.id,
                peer_name: peer.peer_name,
                peer_info: peer.peer_info,
                type: producer.appData.mediaType,
            },
        ]);
        room.broadCast(peer.id, 'refreshParticipantsCount', {
            room_id: room.id,
            peer_counts: room.getPeersCount(),
        });
        return true;
    }

    checkWatchdog(camera) {
        const run = camera.run;
        if (!camera.active || !run || run.exited || run.killedReason) return;
        const now = Date.now();
        if (!run.live && now - run.startedAt > this.cfg.connectTimeoutMs) {
            if (run.guard?.started) this.rejectPassthrough(camera, run, 'stream not verified in time');
            else this.killRun(run, 'connect timeout');
        } else if (run.live && now - camera.lastPacketAt > this.cfg.stallTimeoutMs) {
            this.killRun(run, 'stalled');
        }
    }

    killRun(run, reason) {
        if (run.exited || !run.child) return;
        run.killedReason = run.killedReason || reason;
        try {
            run.child.kill('SIGTERM');
        } catch (error) {
            // already gone
        }
        const timer = setTimeout(() => {
            if (!run.exited) {
                try {
                    run.child.kill('SIGKILL');
                } catch (error) {
                    // already gone
                }
            }
        }, KILL_TIMEOUT_MS);
        timer.unref?.();
    }

    onRunExit(camera, run, code, signal) {
        if (run.exited) return;
        run.exited = true;
        run.rtspRelay.close();
        if (camera.run === run) camera.run = null;
        if (!camera.active || camera.session !== run.session || run.killedReason === 'stop') return;

        if (run.guard && !run.killedReason && !run.spawnError && PASSTHROUGH_ERROR.test(run.stderr)) {
            this.rejectPassthrough(camera, run, 'not supported by FFmpeg stream copy');
        }
        // One connection at a time: the camera is contacted again only after the passthrough FFmpeg is gone
        if (run.guard && !camera.passthrough) {
            this.spawnRun(camera, run.session);
            return;
        }

        const { message, fatal } =
            code === 0 && !run.killedReason && !run.spawnError
                ? { message: 'Camera stream ended', fatal: false }
                : classifyFfmpegError(run.stderr, run.killedReason, run.spawnError);

        log.warn('IP camera stream interrupted', {
            room_id: this.room.id,
            camera_id: camera.id,
            name: camera.name,
            code,
            signal,
            reason: message,
            // FFmpeg echoes the input URL: never log it (query strings may hold credentials too)
            stderr: run.stderr
                .replace(/rtsps?:\/\/\S+/gi, () => camera.displayUrl)
                .trim()
                .split('\n')
                .slice(-3)
                .join(' | '),
        });
        this.onRunFailed(camera, run.session, message, fatal);
    }

    onRunFailed(camera, session, message, fatal) {
        if (!camera.active || camera.session !== session) return;
        camera.attempts++;
        const { cfg } = this;
        const limitReached = cfg.maxReconnectAttempts > 0 && camera.attempts > cfg.maxReconnectAttempts;
        if (fatal || !cfg.reconnect || limitReached) {
            this.teardown(camera, STATUS.ERROR, message, 'connection failed');
            return;
        }

        const delay = Math.min(
            RECONNECT_MIN_DELAY_MS * 2 ** Math.min(camera.attempts - 1, 10),
            cfg.reconnectMaxDelayMs
        );
        camera.nextRetryAt = Date.now() + delay;
        this.setStatus(camera, STATUS.RECONNECTING, message);

        clearTimeout(camera.retryTimer);
        camera.retryTimer = setTimeout(() => {
            camera.retryTimer = null;
            if (camera.active && camera.session === session) this.spawnRun(camera, session);
        }, delay);
        camera.retryTimer.unref?.();
    }

    /**
     * Stop FFmpeg and release every media resource of the camera (relay, producer, transport, peer).
     */
    teardown(camera, status, error = null, reason = '', { notify = true } = {}) {
        const wasActive = camera.active;
        camera.active = false;
        camera.session = null;
        runningCameras.delete(camera);

        clearTimeout(camera.retryTimer);
        camera.retryTimer = null;
        clearInterval(camera.watchdog);
        camera.watchdog = null;

        if (camera.run) {
            this.killRun(camera.run, 'stop');
            camera.run = null;
        }

        camera.relay?.close();
        camera.relay = null;

        const { room } = this;
        const { peer, transport, announced } = camera;
        camera.peer = null;
        camera.transport = null;
        camera.producer = null;
        camera.announced = false;

        if (peer) {
            // When the Room is already tearing the peer down (peer.closed) there is nobody to notify
            if (announced && !peer.closed && room.getPeer(peer.id) === peer) {
                room.removePeer(peer.id);
                room.broadCast(peer.id, 'removeMe', {
                    room_id: room.id,
                    peer_id: peer.id,
                    peer_name: peer.peer_name,
                    peer_counts: room.getPeersCount(),
                    isPresenter: false,
                });
            } else {
                peer.close();
            }
        }
        if (transport && !transport.closed) transport.close();

        if (wasActive) {
            log.info('IP camera stopped', {
                room_id: room.id,
                camera_id: camera.id,
                name: camera.name,
                status,
                reason,
                error,
            });
        }
        if (notify) this.setStatus(camera, status, error);
        else {
            camera.status = status;
            camera.error = error;
        }
    }

    // ####################################################
    // STATUS
    // ####################################################

    setStatus(camera, status, error = null) {
        camera.status = status;
        camera.error = error;
        camera.statusSince = Date.now();
        if (status !== STATUS.RECONNECTING) camera.nextRetryAt = null;

        // Participants only get the state of the tile, never the error details or the URL
        if (camera.peer && camera.announced) {
            camera.peer.peer_info.ipcam_status = status;
            this.room.sendToAll('ipCameraStatus', { peer_id: camera.peer.id, status });
        }
        this.notify();
    }

    notify() {
        if (this.closed) return;
        events.emit('update', { room: this.room, cameras: this.list() });
    }

    getUniqueCameraName(name) {
        const names = new Set([...this.cameras.values()].map((camera) => camera.name.toLowerCase()));
        if (!names.has(name.toLowerCase())) return name;
        for (let i = 2; i < 100; i++) {
            const candidate = `${name.slice(0, MAX_NAME_LENGTH - 5)} (${i})`;
            if (!names.has(candidate.toLowerCase())) return candidate;
        }
        throw new IpCameraError('A camera with this name already exists');
    }

    getUniquePeerName(name) {
        const names = new Set([...this.room.getPeers().values()].map((peer) => peer.peer_name));
        if (!names.has(name)) return name;
        for (let i = 2; i < 100; i++) {
            const candidate = `${name.slice(0, MAX_NAME_LENGTH - 5)} (${i})`;
            if (!names.has(candidate)) return candidate;
        }
        return `${name.slice(0, MAX_NAME_LENGTH - 9)}-${uuidv4().slice(0, 8)}`;
    }
}

module.exports = IpCameraManager;
module.exports.IpCameraManager = IpCameraManager;
module.exports.IpCameraError = IpCameraError;
module.exports.RtpRelay = RtpRelay;
module.exports.STATUS = STATUS;
module.exports.events = events;
module.exports.normalizeConfig = normalizeConfig;
module.exports.parseAllowedHosts = parseAllowedHosts;
module.exports.parseRtspUrl = parseRtspUrl;
module.exports.buildRtspUrl = buildRtspUrl;
module.exports.redactRtspUrl = redactRtspUrl;
module.exports.resolveCameraHost = resolveCameraHost;
module.exports.buildFfmpegArgs = buildFfmpegArgs;
module.exports.getProducerRtpParameters = getProducerRtpParameters;
module.exports.classifyFfmpegError = classifyFfmpegError;
module.exports.sanitizeName = sanitizeName;
