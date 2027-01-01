'use strict';

// npx mocha tests/test-ActiveRoomsSwitch.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

function extractMethod(src, name) {
    const match = src.match(new RegExp(`\\n    async ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}\\n`));
    assert.ok(match, `${name} not found`);
    return match[0].trim();
}

describe('Switching to another active room', () => {
    const globals = ['confirmInline', 'runRoomExit', 'isExiting', 'endRoomSession', 'openURL', 'window'];
    afterEach(() => globals.forEach((name) => delete global[name]));

    const item = {};

    function setup(confirmed) {
        const opened = [];
        Object.assign(global, {
            confirmInline: async (anchor) => anchor === item && confirmed,
            runRoomExit: (fn) => fn(),
            endRoomSession: () => {},
            openURL: (url, blank) => opened.push({ url, blank }),
            window: { location: { origin: 'https://sfu.example.com' } },
        });
        const client = new Function(`return { ${extractMethod(clientSource, 'switchToRoom')} };`)();
        Object.assign(client, {
            room_id: 'current',
            peer_name: 'Bishop',
            peer_info: { peer_audio: true, peer_video: false },
            exit() {},
        });
        return { client, opened };
    }

    it('joins the selected room in the same tab, keeping name and media state', async () => {
        const { client, opened } = setup(true);
        await client.switchToRoom('party-2', item);
        assert.equal(opened.length, 1);
        assert.notEqual(opened[0].blank, true, 'no new tab');
        const url = new URL(opened[0].url);
        assert.equal(url.pathname, '/join');
        assert.equal(url.searchParams.get('room'), 'party-2');
        assert.equal(url.searchParams.get('name'), 'Bishop');
        assert.equal(url.searchParams.get('audio'), '1');
        assert.equal(url.searchParams.get('video'), '0');
    });

    it('stays when the user cancels or picks the current room', async () => {
        const { client, opened } = setup(false);
        await client.switchToRoom('party-2', item);
        await client.switchToRoom('current', item);
        assert.equal(opened.length, 0);
    });
});
