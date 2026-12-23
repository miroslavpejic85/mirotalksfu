'use strict';

// npx mocha tests/test-DisabledAIChats.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const clientSource = read('public/js/RoomClient.js');
const roomSource = read('public/js/Room.js');

function extractMethod(name) {
    const start = clientSource.search(new RegExp(`\\n    (async )?${name}\\(.*\\) \\{\\n`));
    assert.ok(start > -1, `${name} must exist in RoomClient.js`);
    return clientSource.slice(start, clientSource.indexOf('\n    }\n', start) + 6);
}

const AI_CHATS = [
    { id: 'ChatGPT', rule: 'chat_cant_chatgpt' },
    { id: 'DeepSeek', rule: 'chat_cant_deep_seek' },
];

describe('AI chats disabled by the moderator', () => {
    let context;
    let rc;
    let shown;
    let refreshes;

    beforeEach(() => {
        const noop = () => {};
        shown = [];
        refreshes = 0;
        context = vm.createContext({
            isRulesActive: true,
            isPresenter: false,
            isParticipantsListOpen: true,
            isChatGPTOn: false,
            isDeepSeekOn: false,
            image: {},
            chatMessage: { blur: noop },
            rc: { roomMessage: noop },
            elemDisplay: noop,
            getRoomParticipants: () => refreshes++,
        });
        const methods = [
            'updateRoomModerator',
            'handleUpdateRoomModerator',
            'isAIChatDisabled',
            'refreshAIChats',
            'leaveDisabledAIChat',
            'leaveCurrentChat',
        ];
        const RoomClient = vm.runInContext(`(class { ${methods.map(extractMethod).join('\n')} })`, context);
        rc = new RoomClient();
        Object.assign(rc, {
            _moderator: {},
            chatPeerId: 'all',
            isChatOpen: true,
            socket: { emit: noop },
            getModeratorData: (data) => data,
            showPeerAboutAndMessages: (id) => shown.push(id),
            toggleChat: () => (rc.isChatOpen = false),
            stopChatTyping: noop,
            switchChatDraft: noop,
            hidePeerMessages: noop,
            setChatAbout: noop,
        });
    });

    for (const { id, rule } of AI_CHATS) {
        it(`applies the ${id} rule to the guests already in the room`, () => {
            rc.chatPeerId = id;
            rc.handleUpdateRoomModerator({ type: rule, status: true });
            assert.equal(rc.isAIChatDisabled(id), true);
            assert.deepEqual(shown, ['all']);
            assert.equal(refreshes, 1);

            rc.handleUpdateRoomModerator({ type: rule, status: false });
            assert.equal(rc.isAIChatDisabled(id), false);
            assert.equal(refreshes, 2);
        });

        it(`applies the ${id} rule to the presenter that changes it`, () => {
            context.isPresenter = true;
            rc.updateRoomModerator({ type: rule, status: true });
            assert.equal(rc.isAIChatDisabled(id), true);
            assert.equal(refreshes, 1);
        });
    }

    it('refreshes the list when the public chat is disabled or enabled again', () => {
        rc.handleUpdateRoomModerator({ type: 'chat_cant_publicly', status: true });
        rc.handleUpdateRoomModerator({ type: 'chat_cant_publicly', status: false });
        assert.equal(refreshes, 2);
        assert.deepEqual(shown, []);
    });

    it('keeps the open conversation when another assistant is disabled', () => {
        rc.chatPeerId = 'DeepSeek';
        rc.handleUpdateRoomModerator({ type: 'chat_cant_chatgpt', status: true });
        assert.deepEqual(shown, []);
        assert.equal(rc.chatPeerId, 'DeepSeek');
    });

    it('closes the chat when the public one is blocked too', () => {
        context.isChatGPTOn = true;
        rc.chatPeerId = 'ChatGPT';
        rc._moderator.chat_cant_publicly = true;
        rc.handleUpdateRoomModerator({ type: 'chat_cant_chatgpt', status: true });
        assert.equal(rc.isChatOpen, false);
        assert.equal(rc.chatPeerId, 'all');
        assert.equal(context.isChatGPTOn, false);
        assert.deepEqual(shown, []);
    });

    it('does not mark public messages as read while the chat is closed', () => {
        rc.isChatOpen = false;
        rc.chatPeerId = 'ChatGPT';
        rc.handleUpdateRoomModerator({ type: 'chat_cant_chatgpt', status: true });
        assert.equal(rc.chatPeerId, 'all');
        assert.deepEqual(shown, []);
    });
});

describe('AI chats in the participants list', () => {
    function renderList({ isPresenter, disabled = [], isPublicChatDisabled = false }) {
        const start = roomSource.indexOf('\nfunction getParticipantsList(peers) {');
        const source = roomSource.slice(start, roomSource.indexOf('\n}\n', start) + 2);
        const items = {};
        const context = vm.createContext({
            isPresenter,
            isRulesActive: true,
            participantsCount: 1,
            BUTTONS: { chat: {}, settings: {}, participantsList: {} },
            _PEER: {},
            image: {},
            socket: { id: 'me' },
            rc: {
                chatPeerName: 'all',
                _moderator: { chat_cant_publicly: isPublicChatDisabled },
                isAIChatDisabled: (id) => disabled.includes(id),
            },
            renderRoomTemplate: (template, { text = {}, html = {}, attrs = {} }) => {
                if (template === 'participantListStatusTemplate') return text.statusText;
                if (template === 'participantListItemTemplate') items[attrs.itemId] = html.statusHtml;
                return '';
            },
        });
        vm.runInContext(`${source}\ngetParticipantsList(new Map());`, context);
        return items;
    }

    for (const { id } of AI_CHATS) {
        it(`hides ${id} to guests and marks it as disabled to presenters`, () => {
            const other = AI_CHATS.find((chat) => chat.id !== id).id;
            const guest = renderList({ isPresenter: false, disabled: [id] });
            assert.equal(id in guest, false);
            assert.equal(other in guest, true);
            assert.equal('all' in guest, true);

            const presenter = renderList({ isPresenter: true, disabled: [id] });
            assert.equal(presenter[id], 'Disabled for everyone');
            assert.equal(presenter[other], 'Only visible to you');
        });
    }

    it('hides the public chat to guests only while it is disabled', () => {
        assert.equal('all' in renderList({ isPresenter: false, isPublicChatDisabled: true }), false);
        assert.equal('all' in renderList({ isPresenter: true, isPublicChatDisabled: true }), true);
        assert.equal('all' in renderList({ isPresenter: false }), true);
    });
});
