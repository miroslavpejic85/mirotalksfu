'use strict';

// Same rule as getJoinRoomPath() in public/js/Room.js: the client reads /join/<id> as-is (not decoded),
// so the path form is used only when the id round-trips unchanged, else /join/?room=<encoded>
const PATH_SAFE_ROOM = /^(?:[\w.~!$&'()*+,;=:@-]|%[0-9A-Fa-f]{2})+$/;

function encodeRoom(roomId) {
    const room = String(roomId);
    try {
        return encodeURIComponent(room);
    } catch (err) {
        // A lone surrogate can't be URL-encoded: use the well-formed name instead of throwing
        return encodeURIComponent(room.toWellFormed());
    }
}

function getJoinRoomPath(roomId) {
    const room = String(roomId);
    return PATH_SAFE_ROOM.test(room) ? '/join/' + room : '/join/?room=' + encodeRoom(room);
}

module.exports = { encodeRoom, getJoinRoomPath };
