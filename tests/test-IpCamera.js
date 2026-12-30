'use strict';

const assert = require('assert/strict');
const dgram = require('node:dgram');
const fs = require('fs');
const net = require('node:net');
const path = require('path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { JSDOM } = require('jsdom');
const mediasoup = require('mediasoup');

const Room = require('../app/src/Room');
const Peer = require('../app/src/Peer');
const IpCamera = require('../app/src/IpCamera');
const H264PassthroughGuard = require('../app/src/H264PassthroughGuard');
const { assignFallbackPresenter } = require('../app/src/PresenterManager');

const {
    IpCameraError,
    RtpRelay,
    STATUS,
    normalizeConfig,
    parseRtspUrl,
    buildRtspUrl,
    redactRtspUrl,
    resolveCameraHost,
    buildFfmpegArgs,
    classifyFfmpegError,
    sanitizeName,
} = IpCamera;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, timeoutMs = 5000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (check()) return;
        await wait(20);
    }
    throw new Error('Timed out waiting for condition');
}

async function getInboundRtpStats(producer) {
    return (await producer.getStats()).find(({ type }) => type === 'inbound-rtp');
}

function rtpPacket({ pt = 101, seq = 1, ts = 1000, ssrc = 1234, marker = false, payload = 20 } = {}) {
    const buf = Buffer.alloc(12 + payload);
    buf[0] = 0x80;
    buf[1] = (marker ? 0x80 : 0) | pt;
    buf.writeUInt16BE(seq, 2);
    buf.writeUInt32BE(ts >>> 0, 4);
    buf.writeUInt32BE(ssrc, 8);
    return buf;
}

// H.264 RTP payloads. SPS from real x264 streams
const hex = (value) => Buffer.from(value, 'hex');
const SPS_MAIN_720P = hex('674d401fd9005005bb011000000300100000030320f1832480');
const SPS_HIGH_1080P = hex('67640028acb200f0044fcb80880000030008000003019078c19240');
const SPS_HIGH10 = hex('676e001ea6cb201405ff2e0220000003002000000641e2c5c9');
const SPS_INTERLACED = hex('67640028ace401e0113f78088000000300800000190f8b1724');
const IDR = hex('65888400');
const P_SLICE = hex('419a0000');
const B_SLICE = hex('019e0000');

function stapA(...nals) {
    return Buffer.concat([Buffer.from([0x78]), ...nals.flatMap((nal) => [Buffer.from([0, nal.length]), nal])]);
}

const fuA = (nal, start = true) =>
    Buffer.concat([Buffer.from([(nal[0] & 0xe0) | 28, (start ? 0x80 : 0) | (nal[0] & 0x1f)]), nal.subarray(1)]);

function h264Packet(payload, options) {
    return Buffer.concat([rtpPacket({ pt: 102, payload: 0, ...options }), payload]);
}

const lookupReturning =
    (...addresses) =>
    async () =>
        addresses.map((address) => ({ address, family: 4 }));

describe('test-IpCamera', function () {
    this.timeout(20000);

    // ####################################################
    // URL
    // ####################################################

    describe('parseRtspUrl', () => {
        it('parses rtsp/rtsps URLs and keeps credentials, path and query verbatim', () => {
            assert.deepEqual(parseRtspUrl(' rtsp://127.0.0.1:8654/cam3 '), {
                scheme: 'rtsp',
                userinfo: '',
                host: '127.0.0.1',
                port: 8654,
                rest: '/cam3',
            });
            const parsed = parseRtspUrl('RTSPS://admin:p%40ss@Cam.Example.com/Streaming/101?channel=1');
            assert.equal(parsed.scheme, 'rtsps');
            assert.equal(parsed.userinfo, 'admin:p%40ss');
            assert.equal(parsed.host, 'cam.example.com');
            assert.equal(parsed.port, null);
            assert.equal(parsed.rest, '/Streaming/101?channel=1');
            assert.equal(parseRtspUrl('rtsp://[::1]:554/live').host, '::1');
        });

        it('rejects other schemes, malformed hosts and ports, fragments and control characters', () => {
            const invalid = [
                '',
                'http://example.com/cam',
                'file:///etc/passwd',
                'rtsp://',
                'rtsp://cam.example.com/a#frag',
                'rtsp://cam example.com/x',
                'rtsp://cam.example.com/x\n-f',
                'rtsp://cam.example.com:0/x',
                'rtsp://cam.example.com:70000/x',
                'rtsp://-bad-.example.com/x',
                'rtsp://[zz::1]/x',
                `rtsp://cam.example.com/${'a'.repeat(2100)}`,
            ];
            for (const url of invalid) {
                assert.throws(() => parseRtspUrl(url), IpCameraError, url);
            }
        });

        it('rejects numeric forms that only obfuscate an address', () => {
            for (const url of ['rtsp://0x7f000001/x', 'rtsp://2130706433/x', 'rtsp://0177.0.0.1/x', 'rtsp://1.2.3/x']) {
                assert.throws(() => parseRtspUrl(url), /Invalid camera host/, url);
            }
        });
    });

    describe('buildRtspUrl / redactRtspUrl', () => {
        it('connects FFmpeg to the validated address, keeping credentials and path', () => {
            const parsed = parseRtspUrl('rtsp://user:secret@cam.example.com:554/live?x=1');
            assert.equal(buildRtspUrl(parsed, '198.51.100.7'), 'rtsp://user:secret@198.51.100.7:554/live?x=1');
            assert.equal(buildRtspUrl(parseRtspUrl('rtsp://h.example.com/a'), '2001:db8::1'), 'rtsp://[2001:db8::1]/a');
        });

        it('never exposes credentials, in the user info or the query', () => {
            const parsed = parseRtspUrl(
                'rtsp://admin:secret@cam.example.com/live?user=admin&password=secret&channel=2'
            );
            const shown = redactRtspUrl(parsed);
            assert.equal(shown, 'rtsp://***@cam.example.com/live?user=***&password=***&channel=2');
            assert.ok(!shown.includes('secret'));
        });
    });

    // ####################################################
    // SSRF POLICY
    // ####################################################

    describe('resolveCameraHost (SSRF policy)', () => {
        const policy = (cfg = {}) => normalizeConfig({ enabled: true, ...cfg });
        const resolve = (url, cfg, lookup) => resolveCameraHost(parseRtspUrl(url), policy(cfg), lookup);

        it('accepts public hosts and returns the address FFmpeg must use', async () => {
            const result = await resolve('rtsp://cam.example.com/x', {}, lookupReturning('198.51.100.10'));
            assert.equal(result.address, '198.51.100.10');
        });

        it('blocks loopback, private and internal hosts by default', async () => {
            for (const url of [
                'rtsp://127.0.0.1:8654/cam3',
                'rtsp://10.0.0.5/x',
                'rtsp://192.168.1.10/x',
                'rtsp://[::1]/x',
            ]) {
                await assert.rejects(resolve(url), /private networks are not allowed/, url);
            }
            await assert.rejects(resolve('rtsp://localhost/x', {}, lookupReturning('127.0.0.1')), /not allowed/);
        });

        it('rejects a hostname when any of its addresses is private (DNS tricks)', async () => {
            await assert.rejects(
                resolve('rtsp://cam.example.com/x', {}, lookupReturning('198.51.100.10', '10.1.2.3')),
                /private networks are not allowed/
            );
            await assert.rejects(
                resolve('rtsp://cam.example.com/x', {}, lookupReturning('::ffff:127.0.0.1')),
                /private networks are not allowed/
            );
        });

        it('allows private networks only when explicitly configured', async () => {
            const result = await resolve('rtsp://127.0.0.1:8654/cam3', { allowPrivateNetworks: true });
            assert.equal(result.address, '127.0.0.1');
        });

        it('allows listed IPs, CIDRs, hostnames and wildcard domains', async () => {
            const cfg = { allowedHosts: '127.0.0.1, 192.168.1.0/24, nvr.lan, *.cams.example' };
            assert.equal((await resolve('rtsp://127.0.0.1:8654/cam3', cfg)).address, '127.0.0.1');
            assert.equal((await resolve('rtsp://192.168.1.77/x', cfg)).address, '192.168.1.77');
            assert.equal((await resolve('rtsp://nvr.lan/x', cfg, lookupReturning('10.0.0.9'))).address, '10.0.0.9');
            assert.equal(
                (await resolve('rtsp://a.cams.example/x', cfg, lookupReturning('10.0.0.8'))).address,
                '10.0.0.8'
            );
            await assert.rejects(resolve('rtsp://192.168.2.1/x', cfg), /not allowed/);
        });

        it('accepts only the listed hosts in strict mode', async () => {
            const cfg = { allowedHosts: '192.168.1.0/24', allowedHostsOnly: true };
            assert.ok(await resolve('rtsp://192.168.1.5/x', cfg));
            await assert.rejects(
                resolve('rtsp://cam.example.com/x', cfg, lookupReturning('198.51.100.10')),
                /not allowed by the server configuration/
            );
        });

        it('always blocks metadata, unspecified and multicast addresses unless listed', async () => {
            for (const url of ['rtsp://169.254.169.254/latest', 'rtsp://0.0.0.0/x', 'rtsp://239.1.1.1/x']) {
                await assert.rejects(resolve(url, { allowPrivateNetworks: true }), /not allowed/, url);
            }
        });

        it('reports unresolvable hosts', async () => {
            const failing = async () => {
                throw new Error('ENOTFOUND');
            };
            await assert.rejects(resolve('rtsp://nope.example.com/x', {}, failing), /Unable to resolve/);
        });
    });

    // ####################################################
    // FFMPEG
    // ####################################################

    describe('buildFfmpegArgs', () => {
        const cfg = normalizeConfig({ enabled: true });
        const inputUrl = 'rtsp://u:p@198.51.100.1/live;$(touch /tmp/x)`id`';

        it('passes the camera URL as one argument after -i, with an input protocol whitelist', () => {
            const args = buildFfmpegArgs({ inputUrl, rtpPort: 40000, payloadType: 101, ssrc: 1234, cfg });
            assert.equal(args[args.indexOf('-i') + 1], inputUrl);
            assert.ok(args.indexOf('-protocol_whitelist') < args.indexOf('-i'));
            assert.equal(args[args.indexOf('-protocol_whitelist') + 1], 'rtsp,tcp,udp,rtp');
            assert.equal(args[args.indexOf('-rtsp_transport') + 1], 'tcp');
            assert.equal(args.at(-1), 'rtp://127.0.0.1:40000?rtcpport=40000&pkt_size=1200&connect=1');
            assert.ok(args.includes('-an'));
        });

        it('encodes VP8 by default and H264 constrained baseline when configured', () => {
            const vp8 = buildFfmpegArgs({ inputUrl, rtpPort: 1, payloadType: 101, ssrc: 1, cfg });
            assert.equal(vp8[vp8.indexOf('-c:v') + 1], 'libvpx');
            const h264Cfg = normalizeConfig({ enabled: true, videoCodec: 'h264', rtspTransport: 'udp' });
            const h264 = buildFfmpegArgs({ inputUrl, rtpPort: 1, payloadType: 102, ssrc: 1, cfg: h264Cfg });
            assert.equal(h264[h264.indexOf('-c:v') + 1], 'libx264');
            assert.equal(h264[h264.indexOf('-profile:v') + 1], 'baseline');
            assert.equal(h264[h264.indexOf('-rtsp_transport') + 1], 'udp');
        });

        it('uses the configured seconds between key frames, whatever the frame rate', () => {
            const gop = (extra) => {
                const args = buildFfmpegArgs({
                    inputUrl,
                    rtpPort: 1,
                    payloadType: 101,
                    ssrc: 1,
                    cfg: normalizeConfig({ enabled: true, ...extra }),
                });
                return args[args.indexOf('-g') + 1];
            };
            assert.equal(gop({}), '30');
            assert.equal(gop({ keyframeInterval: 1, fps: 25 }), '25');
            assert.equal(gop({ keyframeInterval: 0 }), '15');
        });

        it('passthrough copies the video without encoder options, and falls back to H264', () => {
            const passthroughCfg = normalizeConfig({ enabled: true, passthrough: true, videoCodec: 'vp8' });
            const options = { inputUrl, rtpPort: 1, payloadType: 102, ssrc: 1, cfg: passthroughCfg };
            const copy = buildFfmpegArgs({ ...options, passthrough: true });
            assert.equal(copy[copy.indexOf('-c:v') + 1], 'copy');
            assert.ok(!copy.includes('-vf') && !copy.includes('-b:v') && !copy.includes('-g'));
            const fallback = buildFfmpegArgs(options);
            assert.equal(fallback[fallback.indexOf('-c:v') + 1], 'libx264');
        });
    });

    describe('H264PassthroughGuard', () => {
        const FRAME = 3600; // 25 fps

        function run(payloads, { step = FRAME, ...options } = {}) {
            const guard = new H264PassthroughGuard({
                maxWidth: 1280,
                maxHeight: 720,
                maxKeyframeInterval: 5,
                ...options,
            });
            payloads.forEach((payload, i) => guard.check(h264Packet(payload, { ts: i * step })));
            return guard;
        }

        it('approves a clean stream, also when it starts in the middle of a GOP', () => {
            const clean = [stapA(SPS_MAIN_720P, IDR), ...Array(4).fill(fuA(P_SLICE))];
            assert.equal(run(clean).approved, true);
            assert.equal(run(clean.slice(0, 4)).approved, false);
            const midGop = run([...Array(20).fill(P_SLICE), ...clean]);
            assert.equal(midGop.approved, true);
            assert.equal(midGop.rejected, null);
            assert.equal(run(Array(20).fill(P_SLICE)).approved, false);
        });

        it('rejects B-frames in every packetization, even after the stream was approved', () => {
            const clean = [SPS_MAIN_720P, IDR, ...Array(10).fill(P_SLICE)];
            for (const slice of [B_SLICE, fuA(B_SLICE), stapA(B_SLICE)]) {
                assert.equal(run([...clean, slice]).rejected, 'B-frames');
            }
            // Only the first fragment holds the slice header
            assert.equal(run([...clean, fuA(B_SLICE, false)]).rejected, null);
        });

        it('rejects streams that browsers or the configured resolution do not support', () => {
            assert.match(run([SPS_HIGH_1080P]).rejected, /1920x1080 is over the 1280x720 limit/);
            assert.equal(run([SPS_HIGH_1080P], { maxWidth: 1920, maxHeight: 1080 }).rejected, null);
            assert.match(run([SPS_HIGH10]).rejected, /profile \(110\)/);
            assert.match(run([SPS_INTERLACED], { maxWidth: 1920, maxHeight: 1080 }).rejected, /interlaced/);
            assert.match(run([IDR]).rejected, /without stream parameters/);
            assert.match(run([SPS_MAIN_720P.subarray(0, 6)]).rejected, /unreadable/);
        });

        it('rejects rare key frames, but not a gap in the video', () => {
            const gop = (frames) => [stapA(SPS_MAIN_720P, IDR), ...Array(frames).fill(P_SLICE)];
            assert.equal(run([...gop(120), ...gop(120)]).rejected, null);
            assert.match(run(gop(130)).rejected, /key frames/);
            assert.equal(
                run(
                    [IDR, P_SLICE].map((nal) => stapA(SPS_MAIN_720P, nal)),
                    { step: 900000 }
                ).rejected,
                null
            );
        });
    });

    describe('classifyFfmpegError', () => {
        it('maps FFmpeg output to short messages that never include the URL', () => {
            const stderr =
                '[rtsp @ 0x1] method DESCRIBE failed: 401 Unauthorized\nrtsp://admin:secret@1.2.3.4/x: Server returned 401';
            const auth = classifyFfmpegError(stderr);
            assert.equal(auth.fatal, true);
            assert.match(auth.message, /Authentication failed/);
            assert.ok(!auth.message.includes('secret'));
            assert.equal(classifyFfmpegError('Connection refused').fatal, false);
            assert.match(classifyFfmpegError('404 Not Found').message, /Stream not found/);
            assert.match(classifyFfmpegError('', 'stalled').message, /No video/);
            assert.deepEqual(classifyFfmpegError('', null, { code: 'ENOENT' }), {
                message: 'FFmpeg is not installed on the server',
                fatal: true,
            });
        });
    });

    describe('sanitizeName', () => {
        it('strips markup and caps the length', () => {
            assert.ok(!/[<>"'`]/.test(sanitizeName('<img src=x onerror=alert(1)>"Cam`')));
            assert.equal(sanitizeName('x'.repeat(50)).length, 32);
        });
    });

    // ####################################################
    // RTP RELAY
    // ####################################################

    describe('RtpRelay', () => {
        it('drops RTCP, other payload types and other senders', () => {
            const relay = new RtpRelay({ payloadType: 101, ssrc: 99, targetPort: 5000 });
            const rtcp = rtpPacket();
            rtcp[1] = 200;
            assert.equal(relay.rewrite(rtcp, 1000), null);
            assert.equal(relay.rewrite(rtpPacket({ pt: 96 }), 1000), null);
            assert.equal(relay.rewrite(Buffer.alloc(8), 1000), null);
            assert.ok(relay.rewrite(rtpPacket(), 1000));
            assert.equal(relay.rewrite(rtpPacket({ seq: 2 }), 2000), null);
        });

        it('forces the producer SSRC and continues sequence/timestamps across FFmpeg restarts', () => {
            const relay = new RtpRelay({ payloadType: 101, ssrc: 0xabcdef, targetPort: 5000 });
            relay.rewrite(rtpPacket({ seq: 100, ts: 5000 }), 1000, 10000);
            const last = relay.rewrite(rtpPacket({ seq: 101, ts: 8000 }), 1000, 10033);
            assert.equal(last.readUInt32BE(8), 0xabcdef);

            // FFmpeg restarted 1s later: new source port, random sequence and timestamp
            relay.newRun();
            const first = relay.rewrite(rtpPacket({ seq: 65535, ts: 4294967000 }), 1001, 11033);
            assert.equal(first.readUInt16BE(2), 102);
            assert.equal(first.readUInt32BE(4), 8000 + 90000);
            const next = relay.rewrite(rtpPacket({ seq: 0, ts: 4294967000 + 3000 }), 1001, 11066);
            assert.equal(next.readUInt16BE(2), 103);
            assert.equal(next.readUInt32BE(4), 8000 + 90000 + 3000);
        });

        it('forwards packets from loopback to the target port', async () => {
            const target = dgram.createSocket('udp4');
            await new Promise((resolve) => target.bind(0, '127.0.0.1', resolve));
            const received = new Promise((resolve) => target.once('message', resolve));
            let packets = 0;
            const relay = new RtpRelay({
                payloadType: 101,
                ssrc: 777,
                targetPort: target.address().port,
                onPacket: () => packets++,
            });
            const port = await relay.open();
            const sender = dgram.createSocket('udp4');
            sender.send(rtpPacket({ ssrc: 1 }), port, '127.0.0.1');
            const msg = await received;
            assert.equal(msg.readUInt32BE(8), 777);
            assert.equal(packets, 1);
            relay.close();
            sender.close();
            target.close();
        });
    });

    // ####################################################
    // MANAGER (real mediasoup router, fake FFmpeg sending RTP)
    // ####################################################

    describe('IpCameraManager', () => {
        let worker;
        let room;
        let emitted;
        let spawned;
        let rtpTimers;

        // Behaves like FFmpeg: sends VP8-tagged RTP to the relay until killed
        // payloads: H.264 sent by passthrough runs, copyError: they fail with this output instead
        function fakeSpawn({ sendRtp = true, stderr = '', payloads = null, copyError = '' } = {}) {
            return (command, args) => {
                const child = new EventEmitter();
                child.pid = 10000 + spawned.length;
                child.stdout = new PassThrough();
                child.stderr = new PassThrough();
                child.args = args;
                child.killed = false;
                const out = args.at(-1).match(/^rtp:\/\/127\.0\.0\.1:(\d+)/);
                const port = Number(out[1]);
                const payloadType = Number(args[args.indexOf('-payload_type') + 1]);
                const socket = dgram.createSocket('udp4');
                let seq = 1;
                const copy = args.includes('copy');
                const nextPacket = () => {
                    const header = { pt: payloadType, seq: seq++, ts: seq * 3000 };
                    return copy && payloads
                        ? h264Packet(payloads[(seq - 2) % payloads.length], header)
                        : rtpPacket(header);
                };
                const timer =
                    sendRtp && !(copy && copyError)
                        ? setInterval(() => socket.send(nextPacket(), port, '127.0.0.1'), 20)
                        : null;
                rtpTimers.push(timer);
                child.exit = (code, signal = null) => {
                    if (child.exited) return;
                    child.exited = true;
                    clearInterval(timer);
                    socket.close();
                    if (stderr) child.stderr.write(stderr);
                    setImmediate(() => child.emit('close', code, signal));
                };
                child.kill = (signal) => {
                    child.killed = signal;
                    child.exit(null, signal);
                    return true;
                };
                spawned.push(child);
                if (copy && copyError) {
                    child.stderr.write(copyError);
                    setTimeout(() => child.exit(1), 30);
                }
                if (!sendRtp && stderr) setTimeout(() => child.exit(1), 30);
                return child;
            };
        }

        function makeIo() {
            return { to: (id) => ({ emit: (action, data) => emitted.push({ id, action, data }) }) };
        }

        async function createRoom(config = {}, spawnOptions = {}, id = 'ipcam-room') {
            const r = await new Room(id, worker, makeIo(), {
                ipCamera: {
                    config: { enabled: true, allowPrivateNetworks: true, ...config },
                    spawn: fakeSpawn(spawnOptions),
                    lookup: lookupReturning('198.51.100.10'),
                },
            }).ready();
            r.addPeer(
                new Peer('socket-1', { peer_info: { peer_name: 'Host', peer_uuid: 'uuid-1', peer_id: 'socket-1' } })
            );
            return r;
        }

        before(async () => {
            worker = await mediasoup.createWorker({ logLevel: 'error' });
        });

        after(() => worker.close());

        beforeEach(() => {
            emitted = [];
            spawned = [];
            rtpTimers = [];
        });

        afterEach(() => {
            room?.close();
            room = null;
            rtpTimers.forEach((timer) => clearInterval(timer));
        });

        it('publishes the camera as a video-only participant on its first frames', async () => {
            room = await createRoom();
            const info = await room.ipCameras.add({
                name: 'Front door',
                url: 'rtsp://admin:secret@127.0.0.1:8654/cam3',
            });

            assert.equal(info.url, 'rtsp://***@127.0.0.1:8654/cam3');
            assert.ok(!JSON.stringify(info).includes('secret'));
            assert.equal(spawned.length, 1);
            // FFmpeg gets the loopback relay, never the camera address
            const inputUrl = parseRtspUrl(spawned[0].args[spawned[0].args.indexOf('-i') + 1]);
            assert.equal(buildRtspUrl({ ...inputUrl, port: null }), 'rtsp://admin:secret@127.0.0.1/cam3');
            assert.notEqual(inputUrl.port, 8654);

            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            const { peer_id: peerId } = room.ipCameras.list()[0];
            const peer = room.getPeer(peerId);
            assert.ok(peer.isIpCamera && peer.isMediaOnly);
            assert.equal(peer.peer_name, 'Front door');
            assert.equal(peer.peer_info.peer_ipcam, true);
            assert.equal(peer.peer_info.peer_audio, false);
            // Parts of the URL that the random ids in peer_info can't contain
            assert.doesNotMatch(
                JSON.stringify(peer.peer_info),
                /rtsp:\/\/|127\.0\.0\.1|:8654|cam3|secret/,
                'participants never get the URL'
            );

            const announce = emitted.find((e) => e.action === 'newProducers');
            assert.equal(announce.id, 'socket-1');
            assert.equal(announce.data[0].type, 'videoType');
            assert.equal(announce.data[0].producer_socket_id, peerId);

            const producer = [...peer.producers.values()][0];
            await waitFor(() => producer.score?.[0]?.score > 0, 3000).catch(() => {});
            const inbound = await getInboundRtpStats(producer);
            assert.ok(inbound?.packetsReceived > 0, 'RTP reached the mediasoup producer');
        });

        it('stops and removes the camera, killing FFmpeg and closing the producer and transport', async () => {
            room = await createRoom();
            const { id } = await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            const peerId = room.ipCameras.list()[0].peer_id;
            const peer = room.getPeer(peerId);
            const producer = [...peer.producers.values()][0];
            const transport = [...peer.transports.values()][0];

            const stopped = room.ipCameras.stop(id);
            assert.equal(stopped.status, STATUS.STOPPED);
            assert.equal(spawned[0].killed, 'SIGTERM');
            assert.equal(room.getPeer(peerId), undefined);
            assert.ok(producer.closed && transport.closed && peer.closed);
            assert.ok(emitted.some((e) => e.action === 'removeMe' && e.data.peer_id === peerId));
            assert.equal(IpCamera.getRunningCount(), 0);

            await room.ipCameras.start(id);
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            assert.equal(spawned.length, 2);

            room.ipCameras.remove(id);
            assert.equal(room.ipCameras.list().length, 0);
            assert.equal(spawned[1].killed, 'SIGTERM');
            assert.equal(room.getPeersCount(), 1);
        });

        it('reconnects on the same producer when the stream drops', async () => {
            room = await createRoom();
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            const peerId = room.ipCameras.list()[0].peer_id;
            const producer = [...room.getPeer(peerId).producers.values()][0];

            spawned[0].exit(1);
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.RECONNECTING);
            const info = room.ipCameras.list()[0];
            assert.equal(info.attempts, 1);
            assert.ok(info.next_retry_at > Date.now());
            assert.ok(emitted.some((e) => e.action === 'ipCameraStatus' && e.data.status === STATUS.RECONNECTING));
            assert.ok(room.getPeer(peerId), 'the tile stays while reconnecting');

            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE, 6000);
            assert.equal(spawned.length, 2);
            assert.equal(room.ipCameras.list()[0].peer_id, peerId);
            assert.ok(!producer.closed);
        });

        const isCopy = (child) => child.args.includes('copy');
        const cleanGop = [stapA(SPS_MAIN_720P, IDR), ...Array(24).fill(P_SLICE)];

        it('passthrough forwards a browser-ready H.264 camera without transcoding', async () => {
            room = await createRoom({ passthrough: true }, { payloads: cleanGop });
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            await wait(200);
            assert.equal(spawned.length, 1);
            assert.ok(isCopy(spawned[0]));
        });

        it('passthrough switches to transcoding on B-frames before participants see the camera', async () => {
            const payloads = [stapA(SPS_MAIN_720P, IDR), P_SLICE, B_SLICE];
            room = await createRoom({ passthrough: true }, { payloads });
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            assert.ok(isCopy(spawned[0]));
            await waitFor(() => spawned.length === 2);
            assert.equal(spawned[0].killed, 'SIGTERM');
            assert.ok(!isCopy(spawned[1]));
            assert.equal(room.getPeersCount(), 1, 'not announced yet');
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            assert.ok(!emitted.some((e) => e.data?.status === STATUS.RECONNECTING));
        });

        it('passthrough keeps the tile and producer when a live camera starts sending B-frames', async () => {
            const payloads = [...cleanGop, B_SLICE];
            room = await createRoom({ passthrough: true }, { payloads });
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            const peerId = room.ipCameras.list()[0].peer_id;
            const producer = [...room.getPeer(peerId).producers.values()][0];
            await waitFor(() => spawned.length === 2);
            assert.equal(room.ipCameras.list()[0].peer_id, peerId);
            assert.equal(room.ipCameras.list()[0].status, STATUS.LIVE);
            assert.ok(!producer.closed);

            // Not tried again on reconnect, only when the presenter starts the camera again
            spawned[1].exit(1);
            await waitFor(() => spawned.length === 3, 6000);
            assert.ok(!isCopy(spawned[2]));
            const { id } = room.ipCameras.list()[0];
            room.ipCameras.stop(id);
            await room.ipCameras.start(id);
            assert.ok(isCopy(spawned[3]));
        });

        it('passthrough transcodes other codecs right away, but not on connection errors', async () => {
            const copyError =
                "Codec 'hevc' (172) is not supported by the bitstream filter 'h264_mp4toannexb'. Supported codecs are: h264 (27)";
            room = await createRoom({ passthrough: true }, { copyError });
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE, 1500);
            assert.equal(spawned.length, 2);
            assert.ok(!isCopy(spawned[1]));
            room.close();

            spawned = [];
            room = await createRoom({ passthrough: true }, { copyError: 'Connection refused' }, 'ipcam-room-2');
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.RECONNECTING);
            await waitFor(() => spawned.length === 2, 4000);
            assert.ok(isCopy(spawned[1]));
        });

        it('stops retrying on fatal errors (bad credentials) and keeps the camera with its error', async () => {
            room = await createRoom({}, { sendRtp: false, stderr: 'method DESCRIBE failed: 401 Unauthorized' });
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.ERROR);
            const info = room.ipCameras.list()[0];
            assert.match(info.error, /Authentication failed/);
            assert.equal(info.peer_id, null);
            assert.equal(room.getPeersCount(), 1, 'never announced');
            assert.equal(IpCamera.getRunningCount(), 0);
        });

        it('refuses a camera that redirects and does not retry', async () => {
            const camera = net.createServer((socket) => {
                socket.on('error', () => {});
                socket.once('data', () =>
                    socket.write('RTSP/1.0 302 Moved\r\nCSeq: 1\r\nLocation: rtsp://10.77.0.5:8554/private\r\n\r\n')
                );
            });
            await new Promise((resolve) => camera.listen(0, '127.0.0.1', resolve));
            try {
                room = await createRoom({}, { sendRtp: false });
                await room.ipCameras.add({ name: 'Cam', url: `rtsp://127.0.0.1:${camera.address().port}/live` });

                const { port } = parseRtspUrl(spawned[0].args[spawned[0].args.indexOf('-i') + 1]);
                const ffmpeg = net.connect(port, '127.0.0.1');
                let received = '';
                ffmpeg.on('error', () => {});
                ffmpeg.on('data', (chunk) => (received += chunk));
                ffmpeg.write('DESCRIBE rtsp://127.0.0.1/live RTSP/1.0\r\nCSeq: 1\r\n\r\n');
                await new Promise((resolve) => ffmpeg.once('close', resolve));
                assert.equal(received, '');

                spawned[0].exit(1);
                await waitFor(() => room.ipCameras.list()[0].status === STATUS.ERROR);
                assert.match(room.ipCameras.list()[0].error, /redirects to another address/);
                assert.equal(spawned.length, 1);
            } finally {
                camera.close();
            }
        });

        it('rejects blocked URLs before starting anything', async () => {
            room = await createRoom({ allowPrivateNetworks: false });
            await assert.rejects(room.ipCameras.add({ name: 'x', url: 'rtsp://127.0.0.1:8654/cam3' }), IpCameraError);
            await assert.rejects(room.ipCameras.add({ name: 'x', url: 'http://example.com/' }), IpCameraError);
            assert.equal(room.ipCameras.list().length, 0);
            assert.equal(spawned.length, 0);
        });

        it('enforces the per-room limit, unique names and the enabled flag', async () => {
            room = await createRoom({ maxCamerasPerRoom: 2 });
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/a', start: false });
            const second = await room.ipCameras.add({ name: 'cam', url: 'rtsp://127.0.0.1/b', start: false });
            assert.equal(second.name, 'cam (2)');
            await assert.rejects(room.ipCameras.add({ url: 'rtsp://127.0.0.1/c' }), /for this room/);

            const disabled = await new Room('disabled', worker, makeIo(), {
                ipCamera: { config: { enabled: false } },
            }).ready();
            assert.equal(disabled.toJson().ipCamera.enabled, false);
            await assert.rejects(disabled.ipCameras.add({ url: 'rtsp://127.0.0.1/a' }), /not enabled/);
            disabled.close();
        });

        it('enforces the server-wide limit across rooms', async () => {
            room = await createRoom({ maxCameras: 1 });
            const other = await createRoom({ maxCameras: 1 }, {}, 'other-room');
            await other.ipCameras.add({ url: 'rtsp://127.0.0.1/a' });
            const info = await room.ipCameras.add({ url: 'rtsp://127.0.0.1/b' });
            assert.equal(info.status, STATUS.ERROR);
            assert.match(info.error, /on this server/);
            other.close();
            assert.equal(IpCamera.getRunningCount(), 0);
        });

        it('presenter eject stops the camera and ban removes it', async () => {
            room = await createRoom();
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            let peerId = room.ipCameras.list()[0].peer_id;

            assert.equal(room.ipCameras.handlePeerAction(peerId, 'eject'), true);
            assert.equal(room.ipCameras.list()[0].status, STATUS.STOPPED);

            await room.ipCameras.start(room.ipCameras.list()[0].id);
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            peerId = room.ipCameras.list()[0].peer_id;
            room.ipCameras.handlePeerAction(peerId, 'ban');
            assert.equal(room.ipCameras.list().length, 0);
            assert.equal(room.ipCameras.handlePeerAction('socket-1', 'eject'), false);
        });

        it('cameras never keep a room alive nor become presenter, and the room close kills FFmpeg', async () => {
            room = await createRoom();
            await room.ipCameras.add({ name: 'Cam', url: 'rtsp://127.0.0.1/cam' });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE);
            assert.equal(room.hasNonWhipPeers(), true);

            const presenters = {};
            room.getPeer('socket-1').peer_lobby = true;
            assert.equal(
                assignFallbackPresenter('ipcam-room', room, presenters, { presenters: { join_first: true } }),
                null
            );
            room.getPeer('socket-1').peer_lobby = false;

            const router = room.router;
            room.removePeer('socket-1');
            assert.equal(room.getPeersCount(), 0);
            assert.ok(router.closed);
            assert.equal(spawned[0].killed, 'SIGTERM');
            assert.equal(IpCamera.getRunningCount(), 0);
            room = null;
        });

        it('strips spoofed ipcam flags from joining socket peers (server-owned)', () => {
            const source = fs.readFileSync(path.join(__dirname, '../app/src/Server.js'), 'utf8');
            assert.match(source, /delete data\.peer_info\.peer_ipcam;/);
            assert.match(source, /socket\.on\('ipCamera'[\s\S]{0,1200}isPeerPresenter\(/);
        });
    });

    // ####################################################
    // CLIENT PANEL
    // ####################################################

    describe('client panel (public/js/IpCamera.js)', () => {
        const { validateCameraInput, getStatusLabel, isRunning, formatRetry } = require('../public/js/IpCamera.js');

        it('pre-validates the form', () => {
            assert.deepEqual(validateCameraInput(' Door ', ' rtsp://127.0.0.1:8654/cam3 '), {
                name: 'Door',
                url: 'rtsp://127.0.0.1:8654/cam3',
            });
            assert.ok(validateCameraInput('', '').error);
            assert.ok(validateCameraInput('', 'http://x/y').error);
            assert.ok(validateCameraInput('', 'rtsp://a b/c').error);
            assert.equal(getStatusLabel('reconnecting'), 'Reconnecting');
            assert.equal(isRunning('live'), true);
            assert.equal(isRunning('error'), false);
            assert.equal(formatRetry(Date.now() + 4500, Date.now()), 'Retrying in 5s');
        });

        function loadPanel() {
            const dom = new JSDOM(
                `<form id="ipCameraForm"><input id="ipCameraName"><input id="ipCameraUrl"><button id="ipCameraAddButton"></button></form>
                 <p id="ipCameraStatus" class="hidden"></p><p id="ipCameraEmpty"></p><ul id="ipCameraList"></ul>`,
                { runScripts: 'outside-only' }
            );
            dom.window.eval(fs.readFileSync(path.join(__dirname, '../public/js/IpCamera.js'), 'utf8'));
            const doc = dom.window.document;
            const ids = [
                'ipCameraForm',
                'ipCameraName',
                'ipCameraUrl',
                'ipCameraAddButton',
                'ipCameraList',
                'ipCameraEmpty',
                'ipCameraStatus',
            ];
            const requests = [];
            const panel = dom.window.initIpCameraPanel({
                elements: Object.fromEntries(ids.map((id) => [id, doc.getElementById(id)])),
                request: async (payload) => {
                    requests.push(payload);
                    return { cameras: [{ id: 'c1', name: 'Door', url: 'rtsp://***@cam/x', status: 'connecting' }] };
                },
            });
            return { dom, doc, panel, requests };
        }

        it('renders names as text, never as HTML', () => {
            const { doc, panel, dom } = loadPanel();
            panel.setCameras([{ id: 'c1', name: '<img src=x onerror=alert(1)>', url: 'rtsp://cam/x', status: 'live' }]);
            assert.equal(doc.querySelector('#ipCameraList img'), null);
            assert.equal(doc.querySelector('.ipcam-item-name').textContent, '<img src=x onerror=alert(1)>');
            assert.ok(doc.querySelector('.ipcam-stop'));
            dom.window.close();
        });

        it('submits the form and clears the URL field afterwards', async () => {
            const { doc, requests, dom } = loadPanel();
            doc.getElementById('ipCameraName').value = 'Door';
            doc.getElementById('ipCameraUrl').value = 'rtsp://u:p@cam/x';
            doc.getElementById('ipCameraForm').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
            await wait(10);
            assert.equal(
                JSON.stringify(requests[0]),
                JSON.stringify({ action: 'add', name: 'Door', url: 'rtsp://u:p@cam/x' })
            );
            assert.equal(doc.getElementById('ipCameraUrl').value, '');
            assert.equal(doc.querySelectorAll('.ipcam-item').length, 1);
            dom.window.close();
        });

        it('updates the retry countdown without replacing the action buttons', async () => {
            const { doc, panel, dom } = loadPanel();
            panel.setCameras([
                {
                    id: 'c1',
                    name: 'Door',
                    url: 'rtsp://cam/x',
                    status: 'reconnecting',
                    error: 'Connection refused by the camera',
                    next_retry_at: Date.now() + 5000,
                },
            ]);
            const button = doc.querySelector('.ipcam-stop');
            const before = doc.querySelector('.ipcam-item-error').textContent;
            await wait(1100);
            assert.equal(doc.querySelector('.ipcam-stop'), button);
            assert.notEqual(doc.querySelector('.ipcam-item-error').textContent, before);
            panel.reset();
            dom.window.close();
        });
    });

    // ####################################################
    // OPTIONAL END-TO-END (real FFmpeg + RTSP source)
    // IPCAM_TEST_RTSP_URL=rtsp://127.0.0.1:8654/cam3 npx mocha tests/test-IpCamera.js
    // ####################################################

    describe('end-to-end with a real RTSP camera', function () {
        const url = process.env.IPCAM_TEST_RTSP_URL;
        let worker;

        before(async function () {
            if (!url) this.skip();
            worker = await mediasoup.createWorker({ logLevel: 'error' });
        });

        after(() => worker?.close());

        it('transcodes the RTSP stream into the mediasoup producer and cleans up', async () => {
            const room = await new Room(
                'e2e',
                worker,
                { to: () => ({ emit: () => {} }) },
                {
                    ipCamera: {
                        config: {
                            enabled: true,
                            allowPrivateNetworks: true,
                            ffmpegPath: process.env.IPCAM_TEST_FFMPEG || 'ffmpeg',
                        },
                    },
                }
            ).ready();
            room.addPeer(new Peer('h', { peer_info: { peer_name: 'H', peer_uuid: 'u', peer_id: 'h' } }));
            const { id } = await room.ipCameras.add({ name: 'E2E', url });
            await waitFor(() => room.ipCameras.list()[0].status === STATUS.LIVE, 15000);
            const camera = room.ipCameras.cameras.get(id);
            const child = camera.run.child;
            const producer = camera.producer;
            await wait(1500);
            assert.ok((await getInboundRtpStats(producer))?.packetsReceived > 0);
            const exited = new Promise((resolve) => child.once('exit', resolve));
            room.ipCameras.remove(id);
            await exited;
            assert.ok(producer.closed);
            room.close();
        });
    });
});
