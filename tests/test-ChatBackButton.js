'use strict';

// npx mocha tests/test-ChatBackButton.js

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
    'showPeerAboutAndMessages',
    'toggleShowParticipants',
    'syncParticipantsListButton',
    'isPlistOpen',
    'isChatBackToList',
    'updateChatBackButton',
    'chatBack',
];

describe('chat back button', () => {
    const picked = { target: { tagName: 'LI' } };
    let rc;
    let tooltip;
    let elements;

    function element() {
        const classes = new Set();
        return {
            style: {},
            classList: {
                add: (name) => classes.add(name),
                remove: (name) => classes.delete(name),
                contains: (name) => classes.has(name),
                toggle: (name) => (classes.has(name) ? classes.delete(name) : classes.add(name)),
            },
            getElementsByTagName: () => [],
            setAttribute: () => {},
            focus() {
                elements.focused = this;
            },
        };
    }

    beforeEach(() => {
        const noop = () => {};
        tooltip = 'Back to everyone';
        elements = {};
        const getId = (id) => (elements[id] ??= element());
        const context = vm.createContext({
            console: { log: noop },
            window: {},
            document: { getElementById: getId, querySelector: () => null },
            image: {},
            isChatGPTOn: false,
            isDeepSeekOn: false,
            BUTTONS: { main: { chatButton: true } },
            plist: getId('plist'),
            getParticipantAvatar: noop,
        });
        const RoomClient = vm.runInContext(`(class { ${METHODS.map(extractMethod).join('\n')} })`, context);
        rc = new RoomClient();
        Object.assign(rc, {
            _moderator: {},
            unreadMessageCounts: {},
            chatOnVideo: { clear: noop },
            isChatPinned: true,
            isMobileDevice: false,
            isChatPickedFromList: false,
            isChatBackBtnToList: false,
            getId,
            isAIChatDisabled: () => false,
            isGuestFeatureOff: () => false,
            isChatAvailable: () => true,
            setTippy: (id, content) => (tooltip = content),
        });
        for (const name of [
            'hidePeerMessages',
            'stopChatTyping',
            'switchChatDraft',
            'updateBroadcastGuestTools',
            'renderChatTyping',
            'updateUnreadCountBadge',
            'setChatAbout',
            'filterPrivateMessage',
            'applyParticipantsListLayout',
        ]) {
            rc[name] = noop;
        }
    });

    for (const id of ['ChatGPT', 'DeepSeek', 'guest1']) {
        it(`goes back to the list ${id} was picked from`, () => {
            rc.showPeerAboutAndMessages(id, id, '', picked);
            assert.equal(rc.isPlistOpen(), false);
            assert.equal(tooltip, 'Back to participants');
            rc.chatBack();
            assert.equal(rc.isPlistOpen(), true);
            assert.equal(elements.focused, elements.searchParticipantsFromList);
        });
    }

    it('goes back to everyone from a chat not picked in the list', () => {
        rc.showPeerAboutAndMessages('guest1', 'Guest1', '', picked);
        rc.showPeerAboutAndMessages('guest2', 'Guest2');
        assert.equal(tooltip, 'Back to everyone');
        rc.chatBack();
        assert.equal(rc.chatPeerId, 'all');
        assert.equal(rc.isPlistOpen(), false);
        assert.equal(elements.focused, elements.chatMessage);
    });

    it('goes back to everyone while the list is beside the chat', () => {
        rc.isChatPinned = false;
        rc.showPeerAboutAndMessages('guest1', 'Guest1', '', picked);
        assert.equal(rc.isPlistOpen(), true);
        assert.equal(tooltip, 'Back to everyone');
        rc.chatBack();
        assert.equal(rc.chatPeerId, 'all');
    });
});
