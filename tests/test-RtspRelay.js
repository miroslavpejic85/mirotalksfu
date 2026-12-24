'use strict';

const assert = require('assert/strict');
const net = require('node:net');

const RtspRelay = require('../app/src/RtspRelay');
const { RtspReplyGuard } = RtspRelay;

const TARGET = 'rtsp://10.77.0.5:8554/private';
const OK = 'RTSP/1.0 200 OK\r\nCSeq: 1\r\n\r\n';
const REDIRECT = `RTSP/1.0 302 Moved\r\nCSeq: 1\r\nLocation: ${TARGET}\r\n\r\n`;

const bytes = (value) => (Buffer.isBuffer(value) ? value : Buffer.from(value, 'latin1'));

function frame(payload, channel = 0) {
    const data = bytes(payload);
    return Buffer.concat([Buffer.from([0x24, channel, data.length >> 8, data.length & 0xff]), data]);
}

// What FFmpeg would receive for these camera bytes, and the error that closed the connection
function filter(input, { chunkSize = Infinity, udpSource } = {}) {
    const data = bytes(input);
    const guard = new RtspReplyGuard({ udpSource });
    const output = [];
    return new Promise((resolve) => {
        const done = (error) => resolve({ output: Buffer.concat(output).toString('latin1'), error: error?.message });
        guard.on('data', (chunk) => output.push(chunk));
        guard.on('error', done);
        guard.on('end', () => done());
        for (let i = 0; i < data.length; i += chunkSize) guard.write(data.subarray(i, i + chunkSize));
        guard.end();
    });
}

function listen(server) {
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

describe('test-RtspRelay', () => {
    describe('RtspReplyGuard', () => {
        it('forwards replies, bodies, media frames and camera requests unchanged, however they are split', async () => {
            const sdp = 'v=0\r\n\r\nRTSP/1.0 302 text inside a body is not a reply\r\n\r\n';
            const session = Buffer.concat(
                [
                    OK,
                    `RTSP/1.0 200 OK\r\nCSeq: 2\r\nContent-Type: application/sdp\r\nContent-Length: ${sdp.length}\r\n\r\n${sdp}`,
                    'RTSP/1.0 401 Unauthorized\r\nCSeq: 3\r\nWWW-Authenticate: Digest realm="cam", nonce="1"\r\n\r\n',
                    'RTSP/1.0 200 OK\r\nCSeq: 4\r\nTransport: RTP/AVP/TCP;unicast;interleaved=0-1\r\n\r\n',
                    frame(REDIRECT),
                    '\r\n',
                    'OPTIONS * RTSP/1.0\r\nCSeq: 9\r\n\r\n',
                    frame(Buffer.alloc(40000, 0x24), 1),
                    OK,
                ].map(bytes)
            );
            for (const chunkSize of [Infinity, 1000, 1]) {
                const { output, error } = await filter(session, { chunkSize });
                assert.equal(error, undefined);
                assert.ok(output === session.toString('latin1'), `chunks of ${chunkSize}`);
            }
        });

        it('refuses redirects at any point of the session', async () => {
            for (const before of ['', OK, frame(Buffer.alloc(20))]) {
                for (const chunkSize of [Infinity, 1]) {
                    const input = Buffer.concat([bytes(before), bytes(REDIRECT)]);
                    const { output, error } = await filter(input, { chunkSize });
                    assert.equal(error, 'RTSP redirect refused');
                    assert.equal(output, bytes(before).toString('latin1'));
                }
            }
            const { error } = await filter(`REDIRECT * RTSP/1.0\r\nCSeq: 1\r\nLocation: ${TARGET}\r\n\r\n`);
            assert.equal(error, 'RTSP redirect refused');
        });

        it('refuses status lines that FFmpeg would still read as a redirect', async () => {
            for (const line of [
                'RTSP/1.0 0302 Moved',
                'RTSP/1.0 +302 Moved',
                'RTSP/1.0 302abc',
                'RTSP/1 302 Moved',
                'RTSP/ 302 Moved',
                ' RTSP/1.0 302 Moved',
                'RTSP/1.0\t302 Moved',
                'RT\rSP/1.0 302 Moved',
                'RTSP/1.0 3\r02 Moved',
                'RTSP/1.0 302\u0000 Moved',
                `RTSP/1.0${' '.repeat(100)}302 Moved`,
            ]) {
                for (const eol of ['\r\n', '\n']) {
                    const { output, error } = await filter([line, `Location: ${TARGET}`, '', ''].join(eol));
                    assert.match(error || '', /refused/, JSON.stringify(line));
                    assert.equal(output, '', JSON.stringify(line));
                }
            }
        });

        it('refuses headers that would hide a second reply from the relay', async () => {
            const length = REDIRECT.length;
            for (const header of [
                `Content-Length : ${length}`,
                ` Content-Length: ${length}`,
                `Content-Length: ${length}\r\nContent-Length: 0`,
                `Content-Length: ${length}x`,
                'Content-Length: -1',
                'Content-Length: 9999999',
                `X: y\r\u0000`,
                `$\u0000\u0000\u0008`,
                `X: ${'a'.repeat(5000)}`,
            ]) {
                const { output, error } = await filter(`RTSP/1.0 200 OK\r\n${header}\r\n\r\n${REDIRECT}`);
                assert.equal(error, 'Malformed RTSP reply refused', JSON.stringify(header));
                assert.equal(output, '');
            }
        });

        it('drops the short media frames that FFmpeg would read as text', async () => {
            const { output, error } = await filter(Buffer.concat([frame('RTSP/1.'), frame(''), bytes(OK)]));
            assert.equal(error, undefined);
            assert.equal(output, OK);
        });

        it('stops buffering endless headers', async () => {
            const { output, error } = await filter('X'.repeat(20000), { chunkSize: 1000 });
            assert.equal(error, 'Malformed RTSP reply refused');
            assert.equal(output, '');
        });

        it('forces the validated address as the UDP media peer', async () => {
            const reply = (transport) => `RTSP/1.0 200 OK\r\nTransport: ${transport}\r\n\r\n`;
            const udp = 'RTP/AVP/UDP;unicast;client_port=5000-5001;server_port=22-23';
            const expected = reply(`${udp};source=198.51.100.1`);
            for (const transport of [udp, `${udp};source=127.0.0.1`, `${udp}; source=10.0.0.1;SOURCE=10.0.0.2`]) {
                assert.equal((await filter(reply(transport), { udpSource: '198.51.100.1' })).output, expected);
            }
            const { output } = await filter(reply(`${udp};source=10.0.0.1,`), { udpSource: '198.51.100.1' });
            assert.equal(output, reply(`${udp};source=198.51.100.1,`));
        });
    });

    describe('RtspRelay', () => {
        let camera;
        let relay;
        let connections;

        async function start(reply, options = {}) {
            connections = 0;
            camera = net.createServer((socket) => {
                connections++;
                socket.on('error', () => {});
                socket.on('data', (request) => socket.write(reply(request.toString())));
            });
            const port = await listen(camera);
            relay = new RtspRelay({ address: '127.0.0.1', host: '127.0.0.1', port, ...options });
            await relay.open();
        }

        // Sends one request like FFmpeg; resolves with the first reply, or with '' when the relay hangs up
        function request(text) {
            return new Promise((resolve) => {
                const socket = net.connect(relay.port, relay.bindIp);
                socket.on('error', () => {});
                socket.once('data', (data) => resolve(data.toString()));
                socket.once('close', () => resolve(''));
                socket.write(text);
            });
        }

        afterEach(() => {
            relay?.close();
            camera?.close();
        });

        it('relays one connection to the camera and refuses any other', async () => {
            await start((text) => `RTSP/1.0 200 OK\r\nX-Request: ${text.split(' ')[0]}\r\n\r\n`);
            assert.equal(await request('OPTIONS * RTSP/1.0\r\n\r\n'), 'RTSP/1.0 200 OK\r\nX-Request: OPTIONS\r\n\r\n');
            assert.equal(await request('OPTIONS * RTSP/1.0\r\n\r\n'), '');
            assert.equal(connections, 1);
        });

        it('hangs up and reports the reason once on a redirect', async () => {
            const errors = [];
            await start(() => REDIRECT, { onError: (error) => errors.push(error.message) });
            assert.equal(await request('DESCRIBE * RTSP/1.0\r\n\r\n'), '');
            assert.deepEqual(errors, ['RTSP redirect refused']);
        });

        it('reports an unreachable camera', async () => {
            const closed = net.createServer();
            const port = await listen(closed);
            await new Promise((resolve) => closed.close(resolve));
            const errors = [];
            await start(() => OK, { port, onError: (error) => errors.push(error.code) });
            assert.equal(await request('OPTIONS * RTSP/1.0\r\n\r\n'), '');
            assert.deepEqual(errors, ['ECONNREFUSED']);
        });
    });
});
