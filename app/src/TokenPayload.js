'use strict';

const crypto = require('crypto');

// Authenticated encryption (AES-256-GCM) for the payload carried inside the auth JWT.
// The 32-byte key is derived with HKDF from the (already HKDF-derived) auth key, so the
// encryption key is independent from the key that signs the JWT.

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function deriveEncryptionKey(authKey) {
    return Buffer.from(crypto.hkdfSync('sha256', String(authKey), '', 'mirotalksfu:auth-payload', 32));
}

function encryptPayload(plainText, authKey) {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, deriveEncryptionKey(authKey), iv);
    const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

// Throws if the payload was not produced by encryptPayload with the same key (or was tampered with).
function decryptPayload(encoded, authKey) {
    const data = Buffer.from(String(encoded), 'base64url');
    if (data.length < IV_LENGTH + TAG_LENGTH) throw new Error('Invalid token payload');
    const iv = data.subarray(0, IV_LENGTH);
    const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const encrypted = data.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = crypto.createDecipheriv(ALGORITHM, deriveEncryptionKey(authKey), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

module.exports = { encryptPayload, decryptPayload };
