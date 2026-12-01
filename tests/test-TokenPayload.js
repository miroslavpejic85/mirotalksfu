'use strict';

// npx mocha tests/test-TokenPayload.js

require('should');

const { encryptPayload, decryptPayload } = require('../app/src/TokenPayload');
const { getJwtKeys } = require('../app/src/JwtSecret');

describe('test-TokenPayload', () => {
    const key = getJwtKeys('test-jwt-secret-0123456789-abcdefghijkl').auth;
    const otherKey = getJwtKeys('another-jwt-secret-0123456789-abcdefgh').auth;
    const payload = JSON.stringify({ username: 'user', password: 'pass', presenter: 'true' });

    it('round-trips the payload', () => {
        decryptPayload(encryptPayload(payload, key), key).should.equal(payload);
    });

    it('uses a fresh IV per call', () => {
        encryptPayload(payload, key).should.not.equal(encryptPayload(payload, key));
    });

    it('rejects a payload encrypted with another key', () => {
        (() => decryptPayload(encryptPayload(payload, otherKey), key)).should.throw();
    });

    it('rejects a tampered payload', () => {
        const buf = Buffer.from(encryptPayload(payload, key), 'base64url');
        buf[buf.length - 1] ^= 0x01;
        (() => decryptPayload(buf.toString('base64url'), key)).should.throw();
    });

    it('rejects a truncated payload', () => {
        (() => decryptPayload('abc', key)).should.throw();
    });
});
