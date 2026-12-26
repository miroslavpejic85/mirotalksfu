'use strict';

// npx mocha tests/test-EditorSaveModeration.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');

describe('editor save moderation', () => {
    function setup({ presenter = false } = {}) {
        const { window } = new JSDOM(`
            <p id="chat">chat</p>
            <button id="editorCopyBtn"></button>
            <button id="editorSaveBtn"></button>
            <button data-panel-action-target="editorCopyBtn"></button>
            <button data-panel-action-target="editorSaveBtn"></button>
            <button id="editorCollabBtn"></button>
            <button id="editorPrivateBtn"></button>
            <div id="editorRoom"><div id="root"><p>shared text</p></div></div>
        `);
        const { document } = window;
        const copied = [];
        const saved = [];
        const warnings = [];
        const noop = () => {};
        const quill = {
            root: document.getElementById('root'),
            history: { clear: () => (quill.historyCleared = (quill.historyCleared || 0) + 1) },
            getText: () => 'shared text',
            getContents: () => ({ ops: [{ insert: 'shared text' }] }),
            setContents: noop,
            enable: noop,
        };
        const context = vm.createContext({
            window,
            document,
            quill,
            console: { log: noop, info: noop, warn: noop, error: noop },
            isRulesActive: true,
            isPresenter: presenter,
            isParticipantsListOpen: false,
            editorRoom: document.getElementById('editorRoom'),
            editorCollabBtn: document.getElementById('editorCollabBtn'),
            editorPrivateBtn: document.getElementById('editorPrivateBtn'),
            show: noop,
            hide: noop,
            rc: { roomMessage: noop },
            userLog: (type) => warnings.push(type),
            copyToClipboard: (text) => copied.push(text),
        });
        vm.runInContext(`${source}; globalThis.RoomClientForTest = RoomClient;`, context);
        const client = Object.create(context.RoomClientForTest.prototype);
        Object.assign(client, {
            _moderator: { editor_cant_save: false },
            isEditorOpen: true,
            isEditorPrivate: false,
            socket: { emit: noop },
            saveEditorAsText: () => saved.push('text'),
            setEditorControlState: noop,
            userLog: noop,
            sound: noop,
            updateShareMediaControls: noop,
            updateChatSaveButton: noop,
            updateFileSharingTools: noop,
        });
        const buttons = [...document.querySelectorAll('[id$="CopyBtn"], [id$="SaveBtn"], [data-panel-action-target]')];
        const hiddenButtons = () => buttons.filter((button) => button.classList.contains('hidden')).length;
        const fire = (selector, type = 'copy') => {
            const event = new window.Event(type, { bubbles: true, cancelable: true });
            const handler = (e) => client.handleEditorCopyEvent(e);
            document.addEventListener(type, handler, true);
            document.querySelector(selector).dispatchEvent(event);
            document.removeEventListener(type, handler, true);
            return event.defaultPrevented;
        };
        return { client, context, window, quill, copied, saved, warnings, hiddenButtons, fire };
    }

    it('blocks the guests from saving and copying while the rule is active', () => {
        const { client, copied, saved, warnings, hiddenButtons, fire } = setup();
        client.handleUpdateRoomModerator({ type: 'editor_cant_save', status: true });
        assert.equal(hiddenButtons(), 4);
        client.editorSave();
        client.editorCopy();
        client.handleEditorSaveResult({ isConfirmed: true });
        for (const type of ['copy', 'cut', 'dragstart']) assert.equal(fire('#root p', type), true);
        assert.deepEqual([copied.length, saved.length, warnings.length], [0, 0, 6]);

        client.handleUpdateRoomModeratorALL({ editor_cant_save: false });
        assert.equal(hiddenButtons(), 0);
        client.editorCopy();
        client.handleEditorSaveResult({ isConfirmed: true });
        assert.equal(fire('#root p'), false);
        assert.deepEqual([copied.length, saved.length], [1, 1]);
    });

    it('blocks a page-wide selection, but not copying outside of the editor', () => {
        const { client, window, fire } = setup();
        client.handleUpdateRoomModerator({ type: 'editor_cant_save', status: true });
        const selection = window.getSelection();
        selection.selectAllChildren(window.document.getElementById('chat'));
        assert.equal(fire('#chat'), false);
        selection.selectAllChildren(window.document.body);
        assert.equal(fire('#chat'), true);
        // Dragging something else, like a panel, does not carry the selected text
        assert.equal(fire('#chat', 'dragstart'), false);
    });

    it('never blocks private notes, and keeps the shared text out of their undo history', async () => {
        const { client, quill, copied, hiddenButtons, fire } = setup();
        client.handleUpdateRoomModerator({ type: 'editor_cant_save', status: true });
        await client.toggleEditorPrivate();
        assert.equal(quill.historyCleared, 1);
        assert.equal(hiddenButtons(), 0);
        client.editorCopy();
        assert.equal(copied.length, 1);
        assert.equal(fire('#root p'), false);

        client._exitEditorPrivateMode();
        assert.equal(quill.historyCleared, 2);
        assert.equal(hiddenButtons(), 4);
        assert.equal(fire('#root p'), true);
    });

    it('lets the presenters save and copy, until they go back to guest', () => {
        const { client, context, copied, hiddenButtons, fire } = setup({ presenter: true });
        client.updateRoomModerator({ type: 'editor_cant_save', status: true });
        client.updateEditorSaveTools();
        client.editorCopy();
        assert.equal(hiddenButtons(), 0);
        assert.equal(fire('#root p'), false);
        assert.equal(copied.length, 1);

        context.isPresenter = false;
        client.updateEditorSaveTools();
        client.editorCopy();
        assert.equal(hiddenButtons(), 4);
        assert.equal(copied.length, 1);
    });
});
