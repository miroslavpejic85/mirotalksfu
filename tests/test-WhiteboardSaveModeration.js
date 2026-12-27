'use strict';

// npx mocha tests/test-WhiteboardSaveModeration.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const readScript = (name) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', name), 'utf8');
const clientSource = readScript('RoomClient.js');
const saveSource = readScript('Room.js').match(/^function wbCanvasSaveImg\(\) \{[\s\S]*?^\}/m)[0];

describe('whiteboard save moderation', () => {
    function setup({ presenter = false } = {}) {
        const { window } = new JSDOM('<button id="whiteboardSaveBtn"></button>');
        const { document } = window;
        const saved = [];
        const warnings = [];
        const emitted = [];
        const noop = () => {};
        const context = vm.createContext({
            window,
            document,
            console: { log: noop, info: noop, warn: noop, error: noop },
            isRulesActive: true,
            isPresenter: presenter,
            isParticipantsListOpen: false,
            wbIsExporting: false,
            userLog: (type) => warnings.push(type),
            wbGetBoardRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
            wbGetContentRect: () => null,
            wbCanvas: { getZoom: () => 1, viewportTransform: [1, 0, 0, 1, 0, 0], toDataURL: () => 'data:image/png' },
            getDataTimeString: () => 'now',
            saveDataToFile: (dataURL) => saved.push(dataURL),
        });
        vm.runInContext(`${clientSource}; ${saveSource}; globalThis.RoomClientForTest = RoomClient;`, context);
        const client = Object.create(context.RoomClientForTest.prototype);
        Object.assign(client, {
            _moderator: { whiteboard_cant_save: false },
            socket: { emit: (event, data) => emitted.push([event, data.type, data.status]) },
            getModeratorData: (data) => data,
            userLog: noop,
            roomMessage: noop,
            updateShareMediaControls: noop,
            updateChatSaveButton: noop,
            updateFileSharingTools: noop,
            updateEditorSaveTools: noop,
        });
        context.rc = client;
        const isHidden = () => document.getElementById('whiteboardSaveBtn').classList.contains('hidden');
        return { client, context, saved, warnings, emitted, isHidden, save: () => context.wbCanvasSaveImg() };
    }

    it('blocks the guests from saving while the rule is active', () => {
        const { client, saved, warnings, isHidden, save } = setup();
        client.handleUpdateRoomModerator({ type: 'whiteboard_cant_save', status: true });
        assert.equal(isHidden(), true);
        save();
        assert.deepEqual([saved.length, warnings.length], [0, 1]);

        client.handleUpdateRoomModeratorALL({ whiteboard_cant_save: false });
        assert.equal(isHidden(), false);
        save();
        assert.deepEqual([saved.length, warnings.length], [1, 1]);
    });

    it('lets the presenters save, until they go back to guest', () => {
        const { client, context, saved, emitted, isHidden, save } = setup({ presenter: true });
        client.updateRoomModerator({ type: 'whiteboard_cant_save', status: true });
        assert.deepEqual(emitted, [['updateRoomModerator', 'whiteboard_cant_save', true]]);
        client.updateWhiteboardSaveButton();
        save();
        assert.equal(isHidden(), false);
        assert.equal(saved.length, 1);

        context.isPresenter = false;
        client.updateWhiteboardSaveButton();
        save();
        assert.equal(isHidden(), true);
        assert.equal(saved.length, 1);
    });
});
