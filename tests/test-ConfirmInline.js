'use strict';

// npx mocha tests/test-ConfirmInline.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'public/js', file), 'utf8');
const swalSource = read('Swal.js');
const clientSource = read('RoomClient.js');

describe('confirmations next to the button', () => {
    let window, document, client, asked, fired, emitted, answer;
    const byId = (id) => document.getElementById(id);

    beforeEach(() => {
        ({ window } = new JSDOM(
            `<ul id="list">
                <li class="dropdown">
                    <button id="bob-menu" data-in-view></button>
                    <ul class="participant-list-dropdown-menu" aria-labelledby="bob-menu">
                        <button id="bob-item" data-in-view></button>
                    </ul>
                    <button id="bob___pAudio" data-in-view></button>
                </li>
            </ul>
            <div class="videoMenuBar">
                <button id="tile-hide"></button>
                <div class="navbar-dropdown"><button id="tile-menu" data-in-view></button></div>
            </div>
            <button id="muteAllButton" data-in-view></button>`,
            { runScripts: 'outside-only' }
        ));
        ({ document } = window);
        asked = [];
        fired = [];
        emitted = [];
        answer = true;
        window.ConfirmPopover = {
            isVisible: (element) => !!element?.hasAttribute('data-in-view'),
            ask: async (anchor, options) => {
                asked.push({ anchor: anchor.id, ...options });
                return answer;
            },
        };
        window.Swal = {
            fire: async (options) => {
                fired.push(options);
                return { isConfirmed: answer };
            },
        };
        window.swalBackground = '';
        window.bootstrap = { Dropdown: { getInstance: () => null } };
        window._PEER = { audioOff: 'muted' };
        window.eval(`${swalSource.slice(swalSource.indexOf('function swalDestructiveOptions('))}
            window.confirmInline = confirmInline;`);
        window.eval(`${clientSource}\nwindow.RoomClient = RoomClient;`);
        client = Object.assign(Object.create(window.RoomClient.prototype), {
            socket: { emit: (event, data) => emitted.push([event, data.action]) },
            peerActionProgress() {},
            userLog() {},
        });
    });

    afterEach(() => window.close());

    const act = (action, button, broadcast = false) =>
        client.confirmPeerMediaAction(action, { action, peer_id: 'bob', broadcast }, button);

    it('asks next to the clicked button, or to the one that opens its menu', async () => {
        await act('mute', byId('bob___pAudio'));
        await act('mute', byId('bob-item'));
        await act('hide', byId('tile-hide'));
        assert.deepEqual(
            asked.map(({ anchor }) => anchor),
            ['bob___pAudio', 'bob-menu', 'tile-menu']
        );
        assert.equal(fired.length, 0);
        assert.equal(emitted.length, 3);
    });

    it('asks in a dialog for a voice command', async () => {
        await act('mute', null, true);
        assert.equal(asked.length, 0);
        assert.equal(fired[0].title, 'Mute everyone except yourself?');
        assert.equal(fired[0].customClass, undefined);
        assert.ok(!('destructive' in fired[0]) && !('findAnchor' in fired[0]));
        assert.deepEqual(emitted, [['peerAction', 'mute']]);
        assert.equal(byId('muteAllButton').style.display, 'none');
    });

    it('marks the dialog as destructive by default', async () => {
        await window.confirmInline(null, { text: 'Delete?' });
        assert.equal(fired[0].customClass.confirmButton, 'swal-destructive');
    });

    it('does nothing when cancelled', async () => {
        answer = false;
        await act('mute', byId('bob___pAudio'));
        assert.deepEqual(emitted, []);
        assert.equal(byId('bob___pAudio').innerHTML, '');
    });

    it('finds the button again after the participants list is rendered anew', async () => {
        await act('mute', byId('bob-item'));
        const old = byId('bob-menu');
        byId('list').innerHTML = '<button id="bob-menu"></button>';
        assert.notEqual(asked[0].findAnchor(), old);
        assert.equal(asked[0].findAnchor(), byId('bob-menu'));
    });
});
