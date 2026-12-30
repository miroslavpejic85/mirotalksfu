'use strict';

const he = require('he');
const jwt = require('jsonwebtoken');
const { encryptPayload } = require('./TokenPayload');
const { scheduleForcedDisconnect } = require('./ForcedExit');

const config = require('./config');
const { getJwtKeys } = require('./JwtSecret');
const { v4: uuidV4 } = require('uuid');
const { getJoinRoomPath } = require('./RoomLink');
const { parseGuestPermissions } = require('./GuestPermissions');

const JWT_EXP = config.security?.jwt?.exp || '1h';
const EJECT_MESSAGE_MAX_LENGTH = 200;
const DEFAULT_API_KEY_SECRET = 'mirotalksfu_default_secret';
// API action name => 'peerAction' notification the participant's app already handles
const PEER_ACTIONS = { mute: 'mute', stopVideo: 'hide', stopScreen: 'stop' };

function describePeers(room) {
    return Array.from(room.peers, ([id, { peer_info }]) => {
        const { os_name, os_version, browser_name, browser_version } = peer_info;
        return {
            id,
            name: peer_info.peer_name,
            presenter: peer_info.peer_presenter,
            video: peer_info.peer_video,
            audio: peer_info.peer_audio,
            screen: peer_info.peer_screen,
            hand: peer_info.peer_hand,
            lobby: Boolean(peer_info.peer_lobby),
            os: os_name ? `${os_name} ${os_version}` : '',
            browser: browser_name ? `${browser_name} ${browser_version}` : '',
        };
    });
}

function findPeer(roomList, room, peerId) {
    const roomObj = roomList.get(room);
    if (!roomObj) return { failure: { success: false, status: 404, error: 'Room not found' } };
    const peer = roomObj.getPeer(peerId);
    if (!peer) return { failure: { success: false, status: 404, error: 'Participant not found' } };
    return { roomObj, peer };
}

function getPeerNotification(peerId, action, message = '') {
    return { from_peer_name: 'API', peer_id: peerId, action, message, broadcast: false };
}

module.exports = class ServerApi {
    // Plain-text reason shown to participants when a meeting is ended (clients render it escaped)
    static normalizeEjectMessage(message) {
        if (typeof message !== 'string') return '';
        return message
            .replace(/[\u0000-\u001F\u007F]+/g, ' ')
            .trim()
            .slice(0, EJECT_MESSAGE_MAX_LENGTH)
            .trim();
    }

    constructor(host = null, authorization = null) {
        this._host = host;
        this._authorization = authorization;
        this._api_key_secret = config.api.keySecret;
    }

    // False while API_KEY_SECRET is unset or still the published default: the REST API stays closed
    static hasOwnSecret() {
        const keySecret = config.api?.keySecret;
        return typeof keySecret === 'string' && keySecret !== '' && keySecret !== DEFAULT_API_KEY_SECRET;
    }

    isAuthorized() {
        if (!ServerApi.hasOwnSecret()) return false;
        if (!this._authorization || typeof this._authorization !== 'string') return false;
        if (this._authorization !== this._api_key_secret) return false;
        return true;
    }

    getUnauthorizedError() {
        return ServerApi.hasOwnSecret() ? 'Unauthorized!' : 'Set your own API_KEY_SECRET to use the REST API.';
    }

    getStats(roomList, timestamp = new Date().toISOString()) {
        const totalUsers = Array.from(roomList.values()).reduce((total, room) => total + room.peers.size, 0);
        const totalRooms = roomList.size;
        return { timestamp, totalRooms, totalUsers };
    }

    getActiveRooms(roomList) {
        return Array.from(roomList.entries()).map(([roomId, room]) => {
            const name = room.getDisplayName?.();
            return {
                id: roomId,
                ...(name ? { name } : {}),
                peers: room.peers.size,
                join: 'https://' + this._host + getJoinRoomPath(roomId),
            };
        });
    }

    getMeetings(roomList) {
        return Array.from(roomList.entries()).map(([id, room]) => ({ roomId: id, peers: describePeers(room) }));
    }

    getMeeting(roomList, room) {
        const roomObj = roomList.get(room);
        if (!roomObj) return { success: false, status: 404, error: 'Room not found' };
        return { success: true, meeting: { roomId: room, peers: describePeers(roomObj) } };
    }

    removePeer(roomList, room, peerId, message, { io, whipServer, log } = {}) {
        const { roomObj, peer, failure } = findPeer(roomList, room, peerId);
        if (failure) return failure;

        // Media-only peers have no socket: stop their source instead
        if (peer.isWhip) {
            whipServer.closeSessionByPeerId(peerId, 'eject by API');
        } else if (peer.isIpCamera) {
            roomObj.ipCameras.handlePeerAction(peerId, 'eject');
        } else {
            // Clients render the reason as HTML
            const reason = he.escape(ServerApi.normalizeEjectMessage(message));
            roomObj.sendTo(peerId, 'peerAction', getPeerNotification(peerId, 'eject', reason));
            scheduleForcedDisconnect(io, roomObj, [peerId], 'eject', log);
        }
        return { success: true, message: 'Participant removed', room, peerId };
    }

    // Like the same action from a presenter: the participant's app applies it and can undo it
    peerAction(roomList, room, peerId, action) {
        if (!Object.hasOwn(PEER_ACTIONS, action)) {
            const actions = Object.keys(PEER_ACTIONS).join(', ');
            return { success: false, status: 400, error: `Invalid action, use one of: ${actions}` };
        }
        const { roomObj, peer, failure } = findPeer(roomList, room, peerId);
        if (failure) return failure;
        if (peer.isMediaOnly) {
            return { success: false, status: 409, error: 'This participant only supports being removed' };
        }
        roomObj.sendTo(peerId, 'peerAction', getPeerNotification(peerId, PEER_ACTIONS[action]));
        return { success: true, message: 'Action sent', room, peerId, action };
    }

    endMeeting(roomList, room, redirect = '', message = '') {
        if (!roomList.has(room)) {
            return { success: false, error: 'Room not found' };
        }

        const roomObj = roomList.get(room);

        const cmd = {
            type: 'ejectAll',
            peer_name: 'API',
            broadcast: true,
            redirect: redirect || '',
        };
        const reason = ServerApi.normalizeEjectMessage(message);
        if (reason) cmd.message = reason;

        // Notify all peers to exit (clients show the optional reason, then redirect)
        roomObj.sendToAll('cmd', cmd);

        // Remove all peers and close transports
        const peers = roomObj.getPeers();
        for (const [peerId] of peers) {
            roomObj.removePeer(peerId);
        }

        // Delete room from the active list
        roomList.delete(room);

        return { success: true, message: 'Meeting ended', room: room };
    }

    getMeetingURL() {
        return 'https://' + this._host + '/join/' + uuidV4();
    }

    getJoinURL(data) {
        // Get data
        const { room, roomPassword, name, avatar, audio, video, screen, chat, hide, notify, duration, token } = data;
        const { noiseSuppression } = data;

        const roomValue = room || uuidV4();
        const roomPasswordValue = roomPassword || false;
        const nameValue = name || 'User-' + this.getRandomNumber();
        const avatarValue = avatar || false;
        const audioValue = audio || false;
        const videoValue = video || false;
        const screenValue = screen || false;
        const chatValue = chat || false;
        const hideValue = hide || false;
        const notifyValue = notify || false;
        const durationValue = duration || 'unlimited';
        // Optional: omitted means the server default applies
        const noiseSuppressionParam =
            noiseSuppression === undefined || noiseSuppression === null || noiseSuppression === ''
                ? ''
                : `&noiseSuppression=${encodeURIComponent(noiseSuppression)}`;
        const jwtToken = token ? '&token=' + this.getToken(token) : '';

        const joinURL =
            'https://' +
            this._host +
            '/join?' +
            `room=${encodeURIComponent(roomValue)}` +
            `&roomPassword=${encodeURIComponent(roomPasswordValue)}` +
            `&name=${encodeURIComponent(nameValue)}` +
            `&avatar=${encodeURIComponent(avatarValue)}` +
            `&audio=${audioValue}` +
            `&video=${videoValue}` +
            `&screen=${screenValue}` +
            `&chat=${chatValue}` +
            `&hide=${hideValue}` +
            `&notify=${notifyValue}` +
            `&duration=${durationValue}` +
            noiseSuppressionParam +
            jwtToken;

        return joinURL;
    }

    // An unknown permission is refused, or the link would silently leave the room more open than expected
    checkPermissions(token) {
        return token?.permissions === undefined ? {} : parseGuestPermissions(token.permissions);
    }

    getToken(token) {
        if (!token) return '';

        const { username = 'username', password = 'password', presenter = false, expire, permissions } = token;

        const expireValue = expire || JWT_EXP;
        const jwtKey = getJwtKeys(config.security?.jwt?.key).auth;

        // Constructing payload
        const payload = {
            username: String(username),
            password: String(password),
            presenter: String(presenter),
            ...(permissions === undefined ? {} : { permissions }),
        };

        // Encrypt payload (AES-256-GCM)
        const payloadString = JSON.stringify(payload);
        const encryptedPayload = encryptPayload(payloadString, jwtKey);

        // Constructing JWT token
        const jwtToken = jwt.sign({ data: encryptedPayload }, jwtKey, { expiresIn: expireValue });

        return jwtToken;
    }

    getRandomNumber() {
        return Math.floor(Math.random() * 999999);
    }
};
