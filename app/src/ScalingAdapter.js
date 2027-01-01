'use strict';

/**
 * MiroTalk SFU specifics for the generic scaling module (./scaling).
 * The module itself knows nothing about MiroTalk: routes, room naming and host
 * protection are plugged in from here by Server.js.
 */

const BREAKOUT_SEPARATOR = '_breakout_';

function safeDecode(value) {
    try {
        return decodeURIComponent(value);
    } catch {
        return null;
    }
}

// Room id of the HTTP entry points that must be served by the node hosting the room
function getRoutedRoomId(req) {
    const path = req.path || '';
    if (req.method === 'GET') {
        if (path === '/join' || path === '/join/') {
            return typeof req.query?.room === 'string' ? req.query.room : null;
        }
        const match = path.match(/^\/join\/([^/]+)\/?$/) || path.match(/^\/whoAreYou\/([^/]+)\/?$/);
        return match ? safeDecode(match[1]) : null;
    }
    if (req.method === 'POST') {
        const match = path.match(/^\/whip\/([^/]+)\/?$/);
        return match ? safeDecode(match[1]) : null;
    }
    return null;
}

// Breakout rooms share in-memory state with their main room, so they must live on the same node
function getPlacementRoomId(roomId) {
    const index = roomId.indexOf(BREAKOUT_SEPARATOR);
    return index > 0 ? roomId.slice(0, index) : roomId;
}

// Room info published in the node snapshot (cluster-wide /activeRooms, /stats)
function describeRoom(room) {
    const info = {
        peers: room?.getPeersCount?.() ?? 0,
        broadcasting: Boolean(room?.isBroadcasting?.()),
    };
    // Breakout room display name given by the presenter
    const name = room?.getDisplayName?.();
    if (name) info.name = name;
    return info;
}

// Host protection: a host login on any node is valid on every node.
// Shared as "<session key>.<expiration>": the key is a hash, the session cookie itself never leaves the node.
async function shareHostLogins(scaling, authHost, hostCfg) {
    const addLocal = authHost.addSession.bind(authHost);
    const deleteLocal = authHost.deleteSession.bind(authHost);
    const parse = (item) => {
        const [key, expiresAt] = item.split('.');
        return { key, expiresAt: Number(expiresAt) };
    };

    const shared = await scaling.createSharedSet('hostsessions', {
        onAdd: (item) => {
            const { key, expiresAt } = parse(item);
            if (!(expiresAt > Date.now())) return;
            addLocal(key, expiresAt);
            if (hostCfg.protected) hostCfg.authenticated = true;
        },
        onRemove: (item) => {
            deleteLocal(parse(item).key);
            if (hostCfg.protected) hostCfg.authenticated = authHost.hasSessions();
        },
    });
    if (!shared) return false;

    authHost.addSession = (key, expiresAt) => {
        addLocal(key, expiresAt);
        shared.add(`${key}.${expiresAt}`);
    };
    authHost.deleteSession = (key) => {
        const expiresAt = authHost.sessions.get(key);
        const deleted = deleteLocal(key);
        if (deleted) shared.remove(`${key}.${expiresAt}`);
        return deleted;
    };
    return true;
}

module.exports = { getRoutedRoomId, getPlacementRoomId, describeRoom, shareHostLogins };
