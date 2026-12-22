'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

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
];

// The whiteboard side (Room.js) is reduced to the calls it makes on the shared stage logic
function setup({ isMobileDevice = false } = {}) {
    const { window } = new JSDOM(
        `<div id="stage"></div>
        <main><section id="whiteboard"></section><section id="editorRoom"><button id="editorRoom__pin"></button></section></main>`,
        { runScripts: 'outside-only' }
    );
    window.eval(`
        var whiteboard = document.getElementById('whiteboard');
        var editorRoom = document.getElementById('editorRoom');
        var pinVideoPosition = { value: 'speaker-left' };
        var views = [];
        var restores = 0;
        var setParticipantViewMode = (mode) => views.push(mode);
        var handleAspectRatio = () => {};
        var rc = {
            isMobileDevice: ${isMobileDevice},
            isEditorOpen: false,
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
        var openWhiteboard = () => { whiteboard.classList.add('show'); pinWhiteboard(); };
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

    it('does not reopen a panel closed during focus mode', () => {
        const { rc } = setup();
        rc.toggleEditor();
        rc.toggleEditorPin();
        rc.focusRestoreView = { pinnedId: 'editorRoom', mode: 'grid' };
        rc.toggleEditor();
        assert.equal(rc.focusRestoreView.pinnedId, null);
    });
});
