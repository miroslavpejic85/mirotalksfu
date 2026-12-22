'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

describe('tile microphone badge', () => {
    let window;
    let document;
    let client;

    beforeEach(() => {
        window = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' }).window;
        document = window.document;
        window.CSS = { escape: (value) => value };
        window.show = window.hide = () => {};
        window.eval(`${clientSource}\nwindow.RoomClient = RoomClient;`);
        client = Object.create(window.RoomClient.prototype);
    });

    afterEach(() => window.close());

    function addBadge(canClick = true) {
        const mic = client.createButton('peer1__audio', 'fas fa-microphone');
        document.body.appendChild(client.createTileBadges(mic, document.createElement('i'), canClick));
        return mic;
    }

    it('updates both the camera and the shared screen of a peer', () => {
        const badges = [addBadge(), addBadge()];

        client.setPeerAudio('peer1', false);
        badges.forEach((badge) => assert.equal(badge.className, 'fas fa-microphone-slash'));

        client.setPeerAudio('peer1', true);
        badges.forEach((badge) => assert.equal(badge.className, 'fas fa-microphone'));
    });

    it('shows broadcasting viewers when the presenter mutes', () => {
        window.eval('var isBroadcastingEnabled = true, isParticipantsListOpen = false;');
        const badge = addBadge(false);
        client.updatePeerInfo('Alice', 'peer1', 'audio', false, false, null);
        assert.equal(badge.className, 'fas fa-microphone-slash');
    });

    it('asks to mute only when the badge can be clicked', () => {
        window.eval('var isPresenter = true;');
        const actions = [];
        client.peerAction = (from, id, action) => actions.push(action);

        const locked = addBadge(false);
        client.handleAU(locked, 'peer1');
        locked.click();
        assert.deepEqual(actions, []);

        // The second tile with the same id must have its own handler
        const badge = addBadge();
        client.handleAU(badge, 'peer1');
        badge.click();
        client.setPeerAudio('peer1', false);
        badge.click();
        assert.deepEqual(actions, ['mute', 'unmute']);
    });
});
