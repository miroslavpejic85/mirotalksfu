'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');
const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/Room.js'), 'utf8');

function extractFunction(name) {
    const start = roomSource.indexOf(`\nfunction ${name}(`);
    assert.ok(start > -1, `${name} must exist in Room.js`);
    return roomSource.slice(start, roomSource.indexOf('\n}\n', start) + 3);
}

function extractMethod(name) {
    const start = clientSource.indexOf(`\n    ${name}(`);
    assert.ok(start > -1, `${name} must exist in RoomClient.js`);
    return clientSource.slice(start, clientSource.indexOf('\n    }\n', start) + 6);
}

const METHODS = [
    'toggleEditor',
    'toggleEditorPin',
    'editorPin',
    'editorUnpin',
    'restoreEditorHome',
    'editorCenter',
    'setEditorControlState',
    'pinStagePanel',
    'unpinStagePanel',
    'parkOtherStagePanel',
    'releaseStagePanel',
    'moveEditor',
    'isEditorVisible',
    'isPresentationPinned',
    'editorOpen',
    'editorUpdate',
];

// The whiteboard side (Room.js) is reduced to the calls it makes on the shared stage logic
function setup({ isMobileDevice = false } = {}) {
    const { window } = new JSDOM(
        `<div id="stage"></div>
        <main><section id="whiteboard"></section><section id="editorRoom"><button id="editorRoom__pin"></button><div id="editor" tabindex="0"></div></section></main>
        <div data-media-type="screenType"><video id="screen"></video></div>
        <div data-media-type="videoType"><video id="camera"></video></div>`,
        { runScripts: 'outside-only' }
    );
    window.eval(`
        var whiteboard = document.getElementById('whiteboard');
        var editorRoom = document.getElementById('editorRoom');
        var pinVideoPosition = { value: 'speaker-left' };
        var mediaType = { video: 'videoType', screen: 'screenType' };
        var quill = { root: document.getElementById('editor'), focus() { this.root.focus(); }, getContents: () => ({}) };
        var wbIsOpen = false;
        var wbIsKeptClosed = false;
        var wbIsLock = false;
        var wbShowParticipantNames = true;
        var isRulesActive = true;
        var isPresenter = true;
        var sent = [];
        var wbCanvasToJson = () => sent.push('whiteboard');
        var whiteboardAction = () => {};
        var getWhiteboardAction = () => ({});
        var views = [];
        var restores = 0;
        var setParticipantViewMode = (mode) => views.push(mode);
        var handleAspectRatio = () => {};
        var rc = {
            isMobileDevice: ${isMobileDevice},
            isEditorOpen: false,
            isEditorKeptClosed: false,
            socket: { emit: () => sent.push('editor') },
            editorSendAction() {},
            isEditorPinned: false,
            isVideoPinned: false,
            pinnedVideoPlayerId: null,
            parkedStagePanel: null,
            focusRestoreView: null,
            videoPinMediaContainer: document.getElementById('stage'),
            getId: (id) => document.getElementById(id),
            sound() {},
            toggleVideoPin() {},
            clearVideoFocusMode() {},
            scheduleParticipantViewRestore() { restores++; },
            removeVideoPinMediaContainer() {
                this.isVideoPinned = false;
                this.pinnedVideoPlayerId = null;
                this.restorePinnedVideoToGrid = null;
            },
            ${METHODS.map(extractMethod).join(',\n')}
        };
        var pinWhiteboard = () =>
            rc.pinStagePanel(whiteboard, () => document.querySelector('main').appendChild(whiteboard));
        var openWhiteboard = () => { wbIsOpen = true; wbIsKeptClosed = false; whiteboard.classList.add('show'); pinWhiteboard(); };
        var toggleWhiteboard = openWhiteboard;
        var pinTile = (id) => {
            if (rc.isVideoPinned) rc.restorePinnedVideoToGrid();
            Object.assign(rc, { isVideoPinned: true, pinnedVideoPlayerId: id, restorePinnedVideoToGrid() {} });
        };
        ${['showWhiteboardForDrawing', 'isWhiteboardVisible', 'wbUpdate'].map(extractFunction).join('\n')}
        Object.assign(window, { showWhiteboardForDrawing, isWhiteboardVisible, wbUpdate });
    `);
    const onStage = () => Array.from(window.document.getElementById('stage').children, (el) => el.id);
    return { window, rc: window.rc, onStage };
}

describe('stage panels (whiteboard, editor)', () => {
    it('opens the editor on the stage and brings the participant view back on close', () => {
        const { window, rc, onStage } = setup();
        rc.toggleEditor();
        assert.deepEqual(onStage(), ['editorRoom']);
        assert.equal(rc.pinnedVideoPlayerId, 'editorRoom');

        rc.toggleEditor();
        assert.deepEqual(onStage(), []);
        assert.equal(rc.isVideoPinned, false);
        assert.deepEqual(Array.from(window.views), [], 'closing must not switch to grid');
        assert.equal(window.restores, 1);
    });

    it('keeps the editor open but floating on a manual unpin, and floating on mobile', () => {
        const { window, rc, onStage } = setup();
        rc.toggleEditor();
        rc.toggleEditorPin();
        assert.deepEqual(onStage(), []);
        assert.equal(rc.isEditorOpen, true);
        assert.deepEqual(Array.from(window.views), ['grid']);

        const mobile = setup({ isMobileDevice: true });
        mobile.rc.toggleEditor();
        assert.equal(mobile.rc.isEditorOpen, true);
        assert.deepEqual(mobile.onStage(), []);
    });

    it('hides the panel that loses the stage and gives the stage back when the other one closes', () => {
        const { window, rc, onStage } = setup();
        window.openWhiteboard();
        rc.toggleEditor();
        assert.deepEqual(onStage(), ['editorRoom']);
        assert.equal(rc.parkedStagePanel, window.whiteboard);
        assert.ok(window.whiteboard.classList.contains('stage-parked'));

        rc.toggleEditor();
        assert.deepEqual(onStage(), ['whiteboard']);
        assert.equal(rc.parkedStagePanel, null);
        assert.ok(!window.whiteboard.classList.contains('stage-parked'));
    });

    it('closes a hidden editor without touching the whiteboard on the stage', () => {
        const { window, rc, onStage } = setup();
        rc.toggleEditor();
        window.openWhiteboard();
        rc.toggleEditor();
        assert.equal(rc.isEditorOpen, false);
        assert.equal(rc.parkedStagePanel, null);
        assert.deepEqual(onStage(), ['whiteboard']);
    });

    it('floats while a screen or a video is presented, but takes the place of a pinned camera', () => {
        for (const [pinned, stage] of [
            ['screen', []],
            ['__videoShare', []],
            ['camera', ['editorRoom']],
        ]) {
            const { window, rc, onStage } = setup();
            window.pinTile(pinned);
            rc.toggleEditor();
            assert.deepEqual(onStage(), stage, pinned);
            assert.equal(rc.pinnedVideoPlayerId, stage[0] || pinned);
            assert.equal(rc.isEditorOpen, true);
        }
    });

    it('does not bring the hidden whiteboard back over a presented screen', () => {
        const { window, rc } = setup();
        window.openWhiteboard();
        rc.toggleEditor();
        window.pinTile('screen');
        rc.toggleEditor();
        assert.equal(rc.pinnedVideoPlayerId, 'screen');
        assert.equal(rc.parkedStagePanel, window.whiteboard, 'its button must still bring it back');
    });

    it('stays when someone draws on the closed whiteboard, pinned or floating', () => {
        for (const pinned of [null, 'screen']) {
            const { window, rc } = setup();
            if (pinned) window.pinTile(pinned);
            rc.toggleEditor();
            window.showWhiteboardForDrawing();
            assert.equal(window.wbIsOpen, false);
            assert.ok(!window.editorRoom.classList.contains('stage-parked'));

            rc.toggleEditor();
            window.showWhiteboardForDrawing();
            assert.equal(window.wbIsOpen, true);
        }
    });

    it('keeps the whiteboard of who is drawing when someone writes in the closed editor', () => {
        const { window, rc, onStage } = setup();
        window.openWhiteboard();
        rc.editorOpen();
        assert.equal(rc.isEditorOpen, false);
        assert.deepEqual(onStage(), ['whiteboard']);

        const closed = setup();
        closed.rc.editorOpen();
        assert.equal(closed.rc.isEditorOpen, true, 'with the whiteboard closed it opens');
    });

    it('shares with who joins later what was received while kept closed, not what was never used', () => {
        const share = ({ window, rc }) => {
            window.wbUpdate();
            rc.editorUpdate();
            return Array.from(window.sent);
        };
        assert.deepEqual(share(setup()), []);

        const writing = setup();
        writing.rc.toggleEditor();
        writing.window.showWhiteboardForDrawing();
        assert.deepEqual(share(writing), ['whiteboard', 'editor']);

        const drawing = setup();
        drawing.window.openWhiteboard();
        drawing.rc.editorOpen();
        assert.deepEqual(share(drawing), ['whiteboard', 'editor']);

        // Opened and closed by the user: not shared anymore, like before
        drawing.rc.toggleEditor();
        drawing.rc.toggleEditor();
        drawing.window.sent.length = 0;
        assert.deepEqual(share(drawing), ['whiteboard']);
    });

    it('keeps the caret of who is typing when pinned and unpinned, without stealing it', () => {
        const { window, rc } = setup();
        const { document, quill } = window;
        rc.toggleEditor();
        assert.notEqual(document.activeElement, quill.root);
        quill.focus();
        rc.toggleEditorPin();
        assert.equal(document.activeElement, quill.root);
        rc.toggleEditorPin();
        assert.equal(document.activeElement, quill.root);
    });

    it('does not reopen a panel closed during focus mode', () => {
        const { rc } = setup();
        rc.toggleEditor();
        rc.toggleEditorPin();
        rc.focusRestoreView = { pinnedId: 'editorRoom', mode: 'grid' };
        rc.toggleEditor();
        assert.equal(rc.focusRestoreView.pinnedId, null);
    });
});
