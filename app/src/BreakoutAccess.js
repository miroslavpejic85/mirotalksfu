'use strict';

const crypto = require('node:crypto');

const BREAKOUT_SEPARATOR = '_breakout_';
const PASS_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PASSES_PER_ROOM = 500;

// Breakout rooms are only launched from main rooms (ids without the separator), so the main room is the prefix
function getBreakoutMainRoomId(roomId) {
    if (typeof roomId !== 'string') return null;
    const idx = roomId.indexOf(BREAKOUT_SEPARATOR);
    return idx > 0 ? roomId.slice(0, idx) : null;
}

function isAdmissionRestricted(room) {
    return Boolean(room && (room.isLocked() || room.isJoinLocked() || room.isLobbyEnabled()));
}

/**
 * Security: a breakout room inherits its main room admission controls (lock, join lock, lobby).
 * While they are on (or were on when the session was launched), only peers holding a pass issued
 * by the main room presenter can join the breakout room.
 */
class BreakoutAccess {
    constructor({ ttlMs = PASS_TTL_MS, now = Date.now } = {}) {
        this.ttlMs = ttlMs;
        this.now = now;
        this.rooms = new Map(); // breakoutRoomId -> { restricted, passes: Map(pass -> expiresAt) }
    }

    issuePass(breakoutRoomId, mainRoom) {
        this.prune();
        const entry = this.rooms.get(breakoutRoomId) || { restricted: false, passes: new Map() };
        if (isAdmissionRestricted(mainRoom)) entry.restricted = true;
        const pass = crypto.randomBytes(24).toString('base64url');
        entry.passes.set(pass, this.now() + this.ttlMs);
        if (entry.passes.size > MAX_PASSES_PER_ROOM) {
            entry.passes.delete(entry.passes.keys().next().value);
        }
        this.rooms.set(breakoutRoomId, entry);
        return pass;
    }

    canJoin(breakoutRoomId, mainRoom, pass) {
        this.prune();
        const entry = this.rooms.get(breakoutRoomId);
        if (!isAdmissionRestricted(mainRoom) && !entry?.restricted) return true;
        if (!entry || typeof pass !== 'string' || !pass) return false;
        const expiresAt = entry.passes.get(pass);
        return typeof expiresAt === 'number' && expiresAt > this.now();
    }

    clear(mainRoomId) {
        const prefix = `${mainRoomId}${BREAKOUT_SEPARATOR}`;
        for (const roomId of this.rooms.keys()) {
            if (roomId.startsWith(prefix)) this.rooms.delete(roomId);
        }
    }

    prune() {
        const now = this.now();
        for (const [roomId, entry] of this.rooms) {
            for (const [pass, expiresAt] of entry.passes) {
                if (expiresAt <= now) entry.passes.delete(pass);
            }
            if (entry.passes.size === 0) this.rooms.delete(roomId);
        }
    }
}

module.exports = { BreakoutAccess, getBreakoutMainRoomId };
