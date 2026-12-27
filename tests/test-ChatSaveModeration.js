'use strict';

// npx mocha tests/test-ChatSaveModeration.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');

describe('chat save moderation', () => {
    function setup({ presenter = false, isEnabled = true } = {}) {
        const { document } = new JSDOM('<button id="chatSaveButton"></button>').window;
        const saved = [];
        const warnings = [];
        const emitted = [];
        const noop = () => {};
        const context = vm.createContext({
            window: { location: { origin: 'https://localhost:3010' } },
            document,
            console: { log: noop, info: noop, warn: noop, error: noop },
            BUTTONS: { chat: { chatSaveButton: isEnabled } },
            isRulesActive: true,
            isPresenter: presenter,
            isParticipantsListOpen: false,
            rc: { roomMessage: noop },
            userLog: (type) => warnings.push(type),
            saveObjToJsonFile: (data) => saved.push(data),
        });
        vm.runInContext(`${source}; globalThis.RoomClientForTest = RoomClient;`, context);
        const client = Object.create(context.RoomClientForTest.prototype);
        Object.assign(client, {
            _moderator: { chat_cant_save: false },
            chatMessages: [{ time: '10:00', from: 'bob', msg: 'hello', toId: 'all' }],
            socket: { emit: (event) => emitted.push(event) },
            getId: (id) => document.getElementById(id),
            updateShareMediaControls: noop,
            updateFileSharingTools: noop,
            userLog: noop,
        });
        const isHidden = () => document.getElementById('chatSaveButton').classList.contains('hidden');
        return { client, context, saved, warnings, emitted, isHidden };
    }

    it('blocks the guests while the rule is active, also without the button', () => {
        const { client, saved, warnings, isHidden } = setup();
        client.handleUpdateRoomModerator({ type: 'chat_cant_save', status: true });
        client.chatSave();
        assert.equal(isHidden(), true);
        assert.equal(saved.length, 0);
        assert.deepEqual(warnings, ['warning']);

        client.handleUpdateRoomModeratorALL({ chat_cant_save: false });
        client.chatSave();
        assert.equal(isHidden(), false);
        assert.equal(saved.length, 1);
    });

    it('lets the presenters save, until they go back to guest', () => {
        const { client, context, saved, emitted, isHidden } = setup({ presenter: true });
        client.updateRoomModerator({ type: 'chat_cant_save', status: true });
        client.updateChatSaveButton();
        client.chatSave();
        assert.deepEqual(emitted, ['updateRoomModerator']);
        assert.equal(isHidden(), false);
        assert.equal(saved.length, 1);

        context.isPresenter = false;
        client.updateChatSaveButton();
        client.chatSave();
        assert.equal(isHidden(), true);
        assert.equal(saved.length, 1);
    });

    it('blocks everyone, presenters included, when the server turns it off', () => {
        const { client, saved, isHidden } = setup({ presenter: true, isEnabled: false });
        client.updateChatSaveButton();
        client.chatSave();
        assert.equal(isHidden(), true);
        assert.equal(saved.length, 0);
    });
});
