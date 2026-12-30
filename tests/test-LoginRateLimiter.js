'use strict';

require('should');

const express = require('express');
const proxyquire = require('proxyquire').noCallThru();

const MAX_ATTEMPTS = 3;

describe('test-LoginRateLimiter', () => {
    let server;

    beforeEach((done) => {
        const { createRateLimiters } = proxyquire('../app/src/middleware/RateLimiters', {
            '../config': {
                server: { trustProxy: 1 },
                security: { host: { maxAttempts: MAX_ATTEMPTS, minBlockTime: 15 } },
            },
        });
        const { loginLimiter } = createRateLimiters({ getRequesterKey: () => 'requester' });

        const app = express();
        app.set('trust proxy', 1);
        app.use(express.json());
        app.post('/login', loginLimiter, (req, res) => res.sendStatus(req.body.password === 'correct' ? 200 : 401));
        server = app.listen(0, '127.0.0.1', done);
    });

    afterEach((done) => {
        server.close(done);
        server.closeAllConnections();
    });

    async function login(ip, username, password = 'wrong') {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
            body: JSON.stringify({ username, password }),
        });
        await response.text();
        return response.status;
    }

    async function useAllAttempts(ip, username) {
        for (let i = 0; i < MAX_ATTEMPTS; i++) (await login(ip, username)).should.equal(401);
    }

    it('blocks the attacker IP without locking the account for the other IPs', async () => {
        await useAllAttempts('1.2.3.4', 'admin');
        (await login('1.2.3.4', 'admin', 'correct')).should.equal(429);
        (await login('5.6.7.8', 'admin', 'correct')).should.equal(200);
    });

    it('does not block the other users behind the same IP', async () => {
        await useAllAttempts('1.2.3.4', 'admin');
        (await login('1.2.3.4', 'alice', 'correct')).should.equal(200);
    });

    it('gives no new attempts for variants of the same username', async () => {
        await useAllAttempts('1.2.3.4', 'admin');
        for (const variant of ['admin<b></b>', '<i>admin</i>', '&#97;dmin', '%61dmin', 'Admin ', ['admin']]) {
            (await login('1.2.3.4', variant)).should.equal(429);
        }
    });

    it('gives no new attempts when rotating IPv6 addresses of the same subnet', async () => {
        await useAllAttempts('2001:db8:1:2::1', 'admin');
        (await login('2001:db8:1:2:ffff::9', 'admin')).should.equal(429);
        (await login('2001:db8:ffff::1', 'admin', 'correct')).should.equal(200);
    });

    it('limits requests without a username', async () => {
        await useAllAttempts('1.2.3.4', undefined);
        (await login('1.2.3.4', undefined)).should.equal(429);
    });
});
