'use strict';

// npx mocha tests/test-Mattermost.js
//
// POST /mattermost only answers requests carrying the configured slash command token.

require('should');

const express = require('express');
const proxyquire = require('proxyquire').noCallThru();

const TOKEN = 'test-mattermost-token';

describe('POST /mattermost', () => {
    let server;

    function start(token) {
        const errors = [];
        const Mattermost = proxyquire('../app/src/Mattermost', {
            '@mattermost/client': {
                Client4: class {
                    setUrl() {}
                    async login() {
                        return { username: 'bot' };
                    }
                },
            },
            './config': {
                api: { allowed: { mattermost: true } },
                integrations: {
                    mattermost: {
                        enabled: true,
                        token,
                        commands: [{ name: '/sfu', message: 'Here is your meeting room:' }],
                        texts: [],
                    },
                },
            },
            './Logger': class {
                debug() {}
                error(...args) {
                    errors.push(args);
                }
            },
        });
        const app = express();
        app.use(express.json());
        new Mattermost(app);
        return new Promise((resolve) => {
            server = app.listen(0, '127.0.0.1', () => resolve(errors));
        });
    }

    function post(body) {
        return fetch(`http://127.0.0.1:${server.address().port}/mattermost`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: '/sfu', text: '', ...body }),
        });
    }

    afterEach((done) => {
        server.close(done);
        server.closeAllConnections();
    });

    it('answers the configured token with a meeting link', async () => {
        await start(TOKEN);
        const res = await post({ token: TOKEN });
        res.status.should.equal(200);
        (await res.json()).text.should.match(/\/join\//);
    });

    it('refuses wrong, empty, missing and non-string tokens, without logging them', async () => {
        const errors = await start(TOKEN);
        for (const token of ['test-mattermost-tokeX', 'short', '', undefined, [TOKEN]]) {
            (await post({ token })).status.should.equal(403);
        }
        JSON.stringify(errors).should.not.containEql('test-mattermost-tokeX');
    });

    for (const unset of ['', undefined]) {
        it(`stays disabled when the configured token is ${JSON.stringify(unset)}`, async () => {
            const errors = await start(unset);
            (await post({ token: unset })).status.should.equal(404);
            errors
                .flat()
                .join(' ')
                .should.match(/MATTERMOST_TOKEN/);
        });
    }
});
