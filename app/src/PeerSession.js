'use strict';

/**
 * A participant that only loses the signaling connection keeps its place in the room for a short time: its media
 * goes on through mediasoup, and once it reconnects it receives the events it missed.
 */

const crypto = require('crypto');

// Time to come back. Longer is useless: without network also the media is closed by the ICE consent timeout
const HOLD_MS = 30 * 1000;

// A dead connection is noticed only after the Socket.IO ping timeout (45s): what was sent meanwhile is lost too
const OUTBOX_TTL_MS = HOLD_MS + 60 * 1000;
const OUTBOX_MAX_EVENTS = 2000;
const OUTBOX_MAX_BYTES = 8 * 1024 * 1024;

// Only the latest value matters, and a new one is coming
const LIVE_EVENTS = new Set(['audioVolume', 'dominantSpeaker', 'whiteboardPointer', 'chatTyping']);

const SESSION_KEY_PATTERN = /^[\w-]{32,128}$/;

// The connection dropped, the peer itself did not leave
const CONNECTION_LOST_REASONS = new Set(['transport close', 'transport error', 'ping timeout']);

const heldPeers = new Map(); // peer_id -> { room_id, peer_name, peer_uuid, timer, leave }
const forcedExitPeers = new WeakSet();

let lastSeq = 0; // Shared by all the outboxes, so it keeps growing when a peer joins again

/**
 * Stable peer id across reconnections, derived from a secret known only by the page: the other peers, who know
 * the id, can't take it over.
 * @param {object} auth Socket.IO handshake auth
 * @returns {string|null} same format as a Socket.IO id, null without a valid key
 */
function getPeerId(auth) {
    const key = auth?.sessionKey;
    if (typeof key !== 'string' || !SESSION_KEY_PATTERN.test(key)) return null;
    return crypto.createHash('sha256').update(`mirotalk-sfu-peer:${key}`).digest('base64url').slice(0, 20);
}

/**
 * Socket.IO middleware: a page that reconnects gets the same socket.id
 * @param {object} io
 */
function createMiddleware(io) {
    return (socket, next) => {
        const peer_id = getPeerId(socket.handshake.auth);
        if (peer_id) {
            const previousSocket = io.sockets.sockets.get(peer_id);
            if (previousSocket) {
                // The page is back before its old connection timed out
                previousSocket.replaced = true;
                previousSocket.disconnect(true);
            }
            socket.id = peer_id;
            socket.hasSession = true;
        }
        next();
    };
}

/**
 * @param {object} socket
 * @param {object} peer
 * @param {string} reason Socket.IO disconnect reason
 * @returns {boolean} false if the peer left on purpose or was removed
 */
function canHold(socket, peer, reason) {
    if (!socket.hasSession || !peer || forcedExitPeers.has(peer)) return false;
    return socket.replaced === true || CONNECTION_LOST_REASONS.has(reason);
}

/**
 * @param {string} peer_id
 * @param {{ room_id: string, peer_name: string, peer_uuid: string, leave: function }} details leave: regular cleanup
 */
function hold(peer_id, details, holdMs = HOLD_MS) {
    release(peer_id);
    const timer = setTimeout(() => endHold(peer_id), holdMs);
    timer.unref?.();
    heldPeers.set(peer_id, { ...details, timer });
}

/**
 * The peer is back: it stays in the room
 * @returns {object|null} what was given to hold()
 */
function release(peer_id) {
    const held = heldPeers.get(peer_id);
    if (!held) return null;
    clearTimeout(held.timer);
    heldPeers.delete(peer_id);
    return held;
}

/**
 * The peer is not coming back: run its cleanup now
 * @returns {boolean} the peer was held
 */
function endHold(peer_id) {
    const held = release(peer_id);
    if (!held) return false;
    held.leave();
    return true;
}

/**
 * Same person opening the page again (e.g. after a browser crash): it must not find its own name in use
 * @returns {string|null} peer_id of its previous page, still held
 */
function findHeld(room_id, peer_name, peer_uuid) {
    if (!peer_uuid) return null;
    for (const [peer_id, held] of heldPeers) {
        if (held.room_id === room_id && held.peer_name === peer_name && held.peer_uuid === peer_uuid) return peer_id;
    }
    return null;
}

// Ejected or banned: dropping the connection is not a way to stay
function markForcedExit(peer) {
    if (peer) forcedExitPeers.add(peer);
}

function getPayloadBytes(data) {
    if (!data || typeof data !== 'object') return 0;
    let bytes = 0;
    for (const value of Object.values(data)) {
        if (typeof value === 'string') bytes += value.length;
        else if (Number.isInteger(value?.byteLength)) bytes += value.byteLength;
    }
    return bytes;
}

/**
 * Latest events sent to a peer. Each one carries its number, so a peer that reconnects tells the last it received.
 */
class Outbox {
    constructor() {
        this.events = [];
        this.bytes = 0;
        this.droppedSeq = 0;
    }

    /**
     * @returns {number|undefined} number of the event, undefined if it is not worth a replay
     */
    add(action, data, now = Date.now()) {
        if (LIVE_EVENTS.has(action)) return undefined;
        const event = { seq: ++lastSeq, action, data, bytes: getPayloadBytes(data), time: now };
        this.events.push(event);
        this.bytes += event.bytes;
        let drop = 0;
        while (
            drop < this.events.length &&
            (this.events.length - drop > OUTBOX_MAX_EVENTS ||
                this.bytes > OUTBOX_MAX_BYTES ||
                now - this.events[drop].time > OUTBOX_TTL_MS)
        ) {
            this.bytes -= this.events[drop].bytes;
            this.droppedSeq = this.events[drop].seq;
            drop++;
        }
        if (drop) this.events.splice(0, drop);
        return event.seq;
    }

    /**
     * @param {number} seq last event received by the peer
     * @returns {Array|null} events to send again, null if some are no longer available
     */
    getMissed(seq) {
        if (!Number.isSafeInteger(seq) || seq < this.droppedSeq) return null;
        return this.events.filter((event) => event.seq > seq);
    }
}

module.exports = {
    HOLD_MS,
    OUTBOX_TTL_MS,
    OUTBOX_MAX_EVENTS,
    OUTBOX_MAX_BYTES,
    Outbox,
    getPeerId,
    createMiddleware,
    canHold,
    hold,
    release,
    endHold,
    findHeld,
    markForcedExit,
};
