'use strict';

// npx mocha tests/test-Slack.js
//
// POST /slack verifies the signature over the raw body, and must not crash on hostile payloads.

require('should');

const fs = require('fs');
const path = require('path');
const nodeCrypto = require('node:crypto');
const express = require('express');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const slice = (from, to) => {
    const start = serverSource.indexOf(from);
    const end = serverSource.indexOf(to, start);
    if (start < 0 || end < 0) throw new Error(`Cannot find "${from}" in Server.js`);
    return serverSource.slice(start, end);
};

const compareSource = slice('function safeCompareSecret(', '// Compute total active RTMP streams');
const parsersSource = slice('    app.use(express.json(', '    app.use(express.raw(');
const routeSource = slice("    app.post('/slack'", '    // ####');

const SECRET = 'test-slack-signing-secret';
const MEETING_URL = 'https://sfu.example/join/room';

describe('POST /slack', () => {
    let server;

    before((done) => {
        const app = express();
        const scope = {
            app,
            express,
            nodeCrypto,
            slackEnabled: true,
            slackSigningSecret: SECRET,
            restApi: { allowed: { slack: true } },
            log: { debug() {} },
            ServerApi: class {
                getMeetingURL() {
                    return MEETING_URL;
                }
            },
        };
        new Function(...Object.keys(scope), `${compareSource}\n${parsersSource}\n${routeSource}`)(
            ...Object.values(scope)
        );
        app.use((err, req, res, next) => res.status(500).end(err.message));
        server = app.listen(0, '127.0.0.1', done);
    });

    after((done) => {
        server.close(done);
        server.closeAllConnections();
    });

    function postSlack(body, { signedBody = body, contentType = 'application/x-www-form-urlencoded' } = {}) {
        const timestamp = String(Math.floor(Date.now() / 1000));
        const hmac = nodeCrypto.createHmac('sha256', SECRET).update(`v0:${timestamp}:${signedBody}`);
        return fetch(`http://127.0.0.1:${server.address().port}/slack`, {
            method: 'POST',
            headers: {
                'Content-Type': contentType,
                'X-Slack-Request-Timestamp': timestamp,
                'X-Slack-Signature': 'v0=' + hmac.digest('hex'),
            },
            body,
        });
    }

    it('returns a meeting URL for a correctly signed request', async () => {
        const res = await postSlack('command=%2Fsfu&text=hello+world&user_name=mi%2Aro');
        (await res.text()).should.equal(MEETING_URL);
    });

    it('rejects a body that does not match the signature', async () => {
        const res = await postSlack('command=%2Fsfu&text=tampered', { signedBody: 'command=%2Fsfu&text=hello' });
        (await res.text()).should.match(/Wrong signature/);
    });

    it('rejects a deeply nested JSON body without a server error', async () => {
        const body = '{"a":'.repeat(10000) + '1' + '}'.repeat(10000);
        const res = await postSlack(body, { contentType: 'application/json' });
        res.status.should.equal(200);
        (await res.text()).should.match(/Wrong signature/);
    });
});
