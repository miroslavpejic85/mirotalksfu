'use strict';

/**
 * Loopback RTSP relay between FFmpeg and one validated camera address.
 *
 *   FFmpeg -> rtsp://127.0.0.1:<port> -> RtspRelay -> camera (rtsp:// or rtsps://)
 *
 * FFmpeg follows RTSP redirects (3xx + Location) by itself, to any host, so validating the camera
 * address before starting it is not enough (SSRF). With the relay FFmpeg never connects to the
 * camera: every reply is parsed here, and redirects are refused together with anything that FFmpeg
 * could read differently than we do (fail closed).
 */

const net = require('node:net');
const tls = require('node:tls');
const { Transform, pipeline } = require('node:stream');

const RTSP_PORT = 554;
const RTSPS_PORT = 322;
const MAX_HEADER_SIZE = 16 * 1024;
const MAX_LINE_LENGTH = 4000; // FFmpeg truncates lines at 4095 bytes
const MAX_BODY_SIZE = 1024 * 1024;
const MIN_FRAME_LENGTH = 8;
const INTERLEAVED_MARKER = 0x24; // '$'
const LF = 0x0a;
const CR = 0x0d;

const REDIRECT_ERROR = 'RTSP redirect refused';
const MALFORMED_ERROR = 'Malformed RTSP reply refused';

/**
 * Camera -> FFmpeg stream filter. Only complete, well-formed messages are forwarded.
 */
class RtspReplyGuard extends Transform {
    /**
     * @param {object} [options]
     * @param {string|null} [options.udpSource] address to force as the UDP media peer (udp transport)
     */
    constructor({ udpSource = null } = {}) {
        super();
        this.udpSource = udpSource;
        this.pending = Buffer.alloc(0);
        this.passThrough = 0; // bytes left of the current body or media frame
    }

    _transform(chunk, encoding, callback) {
        try {
            this.pending = this.consume(this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk);
            callback();
        } catch (error) {
            callback(error);
        }
    }

    // Returns the bytes that need more data to be understood
    consume(data) {
        while (data.length > 0) {
            if (this.passThrough > 0) {
                const length = Math.min(this.passThrough, data.length);
                this.push(data.subarray(0, length));
                this.passThrough -= length;
                data = data.subarray(length);
                continue;
            }

            if (data[0] === INTERLEAVED_MARKER) {
                if (data.length < 4) break;
                const length = data.readUInt16BE(2);
                if (length < MIN_FRAME_LENGTH) {
                    // FFmpeg doesn't skip the payload of these frames and would read it as a reply: drop them
                    if (data.length < 4 + length) break;
                    data = data.subarray(4 + length);
                } else {
                    this.passThrough = 4 + length;
                }
                continue;
            }

            // Empty lines between messages
            const blank = data[0] === LF ? 1 : data[0] === CR && data[1] === LF ? 2 : 0;
            if (blank) {
                this.push(data.subarray(0, blank));
                data = data.subarray(blank);
                continue;
            }

            const end = findHeaderEnd(data);
            if ((end < 0 ? data.length : end) > MAX_HEADER_SIZE) throw new Error(MALFORMED_ERROR);
            if (end < 0) break;
            const { header, bodyLength } = this.checkHeader(data.toString('latin1', 0, end));
            this.push(Buffer.from(header, 'latin1'));
            this.passThrough = bodyLength;
            data = data.subarray(end);
        }
        return data;
    }

    checkHeader(text) {
        const lines = text
            .trimEnd()
            .split('\n')
            .map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));

        // FFmpeg skips every CR and stops at NUL, so they could hide a status line or a header
        if (lines.some((line) => line.length > MAX_LINE_LENGTH || /[\u0000-\u0008\u000A-\u001F]/.test(line))) {
            throw new Error(MALFORMED_ERROR);
        }

        checkStartLine(lines[0]);

        const headers = [];
        let bodyLength = null;
        for (const line of lines.slice(1)) {
            // FFmpeg reads '$' at the start of any line as a media frame
            if (line.startsWith('$')) throw new Error(MALFORMED_ERROR);

            const name = line.split(':', 1)[0].trim().toLowerCase();
            if (name === 'location') continue;
            if (name === 'content-length') {
                const match = line.match(/^content-length:[ \t]*(\d{1,7})[ \t]*$/i);
                if (!match || bodyLength !== null || Number(match[1]) > MAX_BODY_SIZE) throw new Error(MALFORMED_ERROR);
                bodyLength = Number(match[1]);
            }
            headers.push(name === 'transport' && this.udpSource ? this.pinTransport(line) : line);
        }

        return { header: [lines[0], ...headers, '', ''].join('\r\n'), bodyLength: bodyLength || 0 };
    }

    // The camera picks where FFmpeg sends its UDP packets (source=): always use the validated address
    pinTransport(line) {
        const value = line.slice(line.indexOf(':') + 1);
        const transports = value.split(',').map((transport) => {
            if (!transport.trim()) return transport;
            const params = transport.split(';').filter((param) => !/^\s*source\s*(=|$)/i.test(param));
            return [...params, `source=${this.udpSource}`].join(';');
        });
        return `Transport:${transports.join(',')}`;
    }
}

function findHeaderEnd(data) {
    const lf = data.indexOf('\n\n');
    const crlf = data.indexOf('\n\r\n');
    if (lf < 0 && crlf < 0) return -1;
    return crlf < 0 || (lf >= 0 && lf < crlf) ? lf + 2 : crlf + 3;
}

function checkStartLine(line) {
    const status = line.match(/^RTSP\/\d\.\d +(\d{3})(?: .*)?$/);
    if (status) {
        if (status[1][0] === '3') throw new Error(REDIRECT_ERROR);
        if (!/^[1245]/.test(status[1])) throw new Error(MALFORMED_ERROR);
        return;
    }
    // Requests sent by the camera (keep-alive, end of stream): FFmpeg only answers them
    const request = line.match(/^([A-Z_]+) +\S+ +RTSP\/\d\.\d *$/);
    if (!request) throw new Error(MALFORMED_ERROR);
    if (request[1] === 'REDIRECT') throw new Error(REDIRECT_ERROR);
}

/**
 * One relay per FFmpeg run: it accepts a single connection and only ever connects to `address`.
 */
class RtspRelay {
    /**
     * @param {object} options
     * @param {string} options.address validated camera address
     * @param {string} options.host camera host as typed (TLS server name)
     * @param {number|null} [options.port] camera port (default: 554, or 322 for rtsps)
     * @param {boolean} [options.secure] rtsps://
     * @param {boolean} [options.udp] media over UDP
     * @param {Function} [options.onError] called once with the first connection or protocol error
     */
    constructor({ address, host, port = null, secure = false, udp = false, onError = () => {} }) {
        this.address = address;
        this.servername = secure && !net.isIP(host) ? host : undefined;
        this.targetPort = port || (secure ? RTSPS_PORT : RTSP_PORT);
        this.secure = secure;
        this.udp = udp;
        this.onError = onError;
        // FFmpeg opens its UDP sockets with the address family of this connection
        this.bindIp = net.isIPv6(address) ? '::1' : '127.0.0.1';
        this.port = null;
        this.server = null;
        this.sockets = null;
        this.failed = false;
        this.closed = false;
    }

    open() {
        return new Promise((resolve, reject) => {
            this.server = net.createServer((client) => this.handleClient(client));
            this.server.once('error', reject);
            this.server.listen(0, this.bindIp, () => {
                this.port = this.server.address().port;
                resolve(this.port);
            });
        });
    }

    handleClient(client) {
        if (this.closed || this.sockets) {
            client.destroy();
            return;
        }
        this.server.close();

        const target = { host: this.address, port: this.targetPort };
        const upstream = this.secure
            ? // Cameras use self-signed certificates: not verified, like FFmpeg does by default
              tls.connect({ ...target, servername: this.servername, rejectUnauthorized: false })
            : net.connect(target);
        this.sockets = [client, upstream];

        const onDone = (error) => {
            if (error) this.fail(error);
            this.destroySockets();
        };
        pipeline(client, upstream, onDone);
        pipeline(upstream, new RtspReplyGuard({ udpSource: this.udp ? this.address : null }), client, onDone);
    }

    fail(error) {
        if (this.failed || this.closed || error.code === 'ERR_STREAM_PREMATURE_CLOSE') return;
        this.failed = true;
        this.onError(error);
    }

    destroySockets() {
        this.sockets?.forEach((socket) => socket.destroy());
    }

    close() {
        if (this.closed) return;
        this.closed = true;
        this.server?.close();
        this.destroySockets();
    }
}

module.exports = RtspRelay;
module.exports.RtspReplyGuard = RtspReplyGuard;
