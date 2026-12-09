'use strict';

// npx mocha tests/test-RoomLink.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { getJoinRoomPath } = require('../app/src/RoomLink');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const routeStart = serverSource.indexOf("    app.get('/:roomId'");
const routeSource = serverSource.slice(routeStart, serverSource.indexOf('\n    });\n', routeStart) + 8);

// Same as getRoomId() in public/js/Room.js: ?room= is decoded, the /join/<id> path is read as-is
function readClientRoom(location) {
    const url = new URL(location, 'https://host');
    return url.searchParams.get('room') || url.pathname.substring(6);
}

describe('test-RoomLink', () => {
    const rooms = ['plain-room', 'Q&A', 'team #3', 'x?y', 'a/b', 'abc%', 'abc%25', 'café'];

    it('/:roomId redirect keeps # ? / % in the room name', () => {
        let route;
        const context = vm.createContext({
            app: { get: (_path, handler) => (route = handler) },
            checkXSS: (data) => data,
            Validator: { isValidRoomName: () => true },
            getJoinRoomPath,
            log: { debug() {}, warn() {} },
        });
        vm.runInContext(routeSource, context);

        for (const room of rooms) {
            let location;
            route({ params: { roomId: room } }, { redirect: (url) => (location = url) });
            assert.equal(readClientRoom(location), room, `${room} -> ${location}`);
        }
    });

    it('keeps the /join/<room> path for names that round-trip as-is', () => {
        assert.equal(getJoinRoomPath('plain-room'), '/join/plain-room');
        assert.equal(getJoinRoomPath('Q&A'), '/join/Q&A');
        assert.equal(getJoinRoomPath('team #3'), '/join/?room=team%20%233');
    });

    it('does not throw for a name that cannot be URL-encoded', () => {
        assert.equal(getJoinRoomPath('room\uD800'), '/join/?room=room%EF%BF%BD');
    });
});
