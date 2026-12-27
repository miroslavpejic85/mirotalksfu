'use strict';

// npx mocha tests/test-SidePanel.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

function extractMethod(name) {
    const start = clientSource.search(new RegExp(`\\n    (async )?${name}\\(.*\\) \\{\\n`));
    assert.ok(start > -1, `${name} must exist in RoomClient.js`);
    return clientSource.slice(start, clientSource.indexOf('\n    }\n', start) + 6);
}

const METHODS = [
    'takeSidePanel',
    'queueSidePanel',
    'releaseSidePanel',
    'reopenDockedChat',
    'isChatKeptClosed',
    'isWritingInSidePanel',
];

describe('side panel shared by chat, polls, breakout rooms and transcription', () => {
    let context;
    let rc;
    let docked;
    let restored;
    let fits;

    // Each panel docks when opened and leaves the side panel when closed, like in the room
    const open = (name) => {
        rc.takeSidePanel(name);
        docked = name;
    };
    const close = (name) => {
        docked = null;
        return rc.releaseSidePanel(name);
    };
    const panel = (name) => ({
        isOpen: () => docked === name,
        isPinned: () => docked === name,
        canPin: () => fits(name),
        getState: () => ({ from: name }),
        close: () => close(name),
        reopen: (state) => {
            restored.push([name, state.from]);
            open(name);
        },
    });

    beforeEach(() => {
        docked = null;
        restored = [];
        fits = () => true;
        context = vm.createContext({
            isPresenter: true,
            chatMessage: { value: '' },
            breakoutBroadcastInput: { value: '' },
        });
        const RoomClient = vm.runInContext(`(class { ${METHODS.map(extractMethod).join('\n')} })`, context);
        rc = new RoomClient();
        const panels = Object.fromEntries(
            ['chat', 'poll', 'breakout', 'transcription'].map((name) => [name, panel(name)])
        );
        Object.assign(rc, {
            sidePanelsBehind: [],
            isSwappingSidePanel: false,
            isRestoringSidePanel: false,
            isMobileDevice: false,
            showChatOnMessage: true,
            chatOnVideo: { isOn: () => false },
            isChatOpen: false,
            getPinnablePanels: () => panels,
            isAnyPanelPinned: () => !!docked,
        });
    });

    it('brings the replaced panels back one by one, as they were', async () => {
        ['chat', 'poll', 'transcription'].forEach(open);
        assert.deepEqual(restored, [], 'replacing a panel must not bring back another one');
        await close('transcription');
        assert.equal(docked, 'poll');
        await close('poll');
        assert.equal(docked, 'chat');
        await close('chat');
        assert.equal(docked, null);
        assert.deepEqual(restored, [
            ['poll', 'poll'],
            ['chat', 'chat'],
        ]);
    });

    it('does not bring back twice a panel the user opened again', async () => {
        ['chat', 'poll', 'chat'].forEach(open);
        await close('chat');
        await close('poll');
        assert.equal(docked, null);
    });

    it('skips the panels that no longer fit or are no longer allowed', async () => {
        ['transcription', 'chat', 'breakout', 'poll'].forEach(open);
        fits = (name) => name !== 'chat';
        context.isPresenter = false;
        await close('poll');
        assert.equal(docked, 'transcription');
    });

    it('waits for the side panel to be free', async () => {
        ['chat', 'poll'].forEach(open);
        await rc.releaseSidePanel('transcription');
        assert.equal(docked, 'poll');
        assert.deepEqual(restored, []);
    });

    it('keeps the chat closed on a new message while another panel is docked, then opens it', async () => {
        assert.equal(rc.isChatKeptClosed(), false);
        ['transcription', 'poll'].forEach(open);
        assert.equal(rc.isChatKeptClosed(), true);
        rc.queueSidePanel('chat', { from: 'first message' });
        rc.queueSidePanel('chat', { from: 'second message' });
        await close('poll');
        await close('transcription');
        assert.deepEqual(restored, [
            ['transcription', 'transcription'],
            ['chat', 'first message'],
        ]);
    });

    it('waits again when another panel docks while the chat is coming back', async () => {
        const state = { isPlistOpen: true };
        rc.toggleChat = async () => {};
        rc.chatPin = () => assert.fail('the chat must not take the place of the new panel');
        await rc.reopenDockedChat(state);
        assert.equal(rc.sidePanelsBehind.at(-1).name, 'chat');
        assert.equal(rc.sidePanelsBehind.at(-1).state, state);
    });

    it('protects the message being written in the docked panel', () => {
        context.chatMessage.value = 'draft';
        assert.equal(rc.isWritingInSidePanel(), false, 'the chat is not docked');
        rc.isChatPinned = true;
        assert.equal(rc.isWritingInSidePanel(), true);
        context.chatMessage.value = '  ';
        assert.equal(rc.isWritingInSidePanel(), false);
    });
});
