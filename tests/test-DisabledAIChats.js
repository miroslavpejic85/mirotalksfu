'use strict';

// npx mocha tests/test-DisabledAIChats.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const clientSource = read('public/js/RoomClient.js');
const roomSource = read('public/js/Room.js');

function extractMethod(name) {
    const start = clientSource.search(new RegExp(`\\n    (async )?${name}\\(.*\\) \\{\\n`));
    assert.ok(start > -1, `${name} must exist in RoomClient.js`);
    return clientSource.slice(start, clientSource.indexOf('\n    }\n', start) + 6);
}

const AI_CHATS = [
    { id: 'ChatGPT', provider: 'chatGPT' },
    { id: 'DeepSeek', provider: 'deepSeek' },
];

// Access as sent by the server: `denied` are the providers this peer can't use
function buildAccess({ denied = [], reason = 'moderator', ...state } = {}) {
    const access = {};
    for (const { provider } of AI_CHATS) {
        const canUse = !denied.includes(provider);
        access[provider] = { mode: 'everyone', canUse, reason: canUse ? null : reason, canManage: false, ...state };
    }
    return access;
}

describe('AI chats access', () => {
    let context;
    let rc;
    let shown;
    let refreshes;
    let toasts;
    let emitted;

    beforeEach(() => {
        const noop = () => {};
        shown = [];
        refreshes = 0;
        toasts = [];
        emitted = [];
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
            updateAIAccessUI: noop,
            localStorageSettings: {},
            getRoomParticipants: () => refreshes++,
        });
        const methods = [
            'handleUpdateRoomModerator',
            'getAIChatAccess',
            'isAIChatDisabled',
            'warnAIChatDenied',
            'getAIAccessSettingKey',
            'getSavedAIAccessMode',
            'syncAIAccess',
            'getAIGrants',
            'getAIBadgeLabel',
            'updateChatAIGrants',
            'handleAIAccess',
            'refreshAIChats',
            'leaveDisabledAIChat',
            'leaveCurrentChat',
        ];
        const RoomClient = vm.runInContext(`(class { ${methods.map(extractMethod).join('\n')} })`, context);
        rc = new RoomClient();
        Object.assign(rc, {
            _moderator: {},
            aiAccess: buildAccess(),
            userLog: (icon, message) => toasts.push(message),
            chatPeerId: 'all',
            isChatOpen: true,
            socket: { emit: (event, data) => emitted.push({ event, ...data }) },
            getModeratorData: (data) => data,
            updateGuestPermissions: noop,
            showPeerAboutAndMessages: (id) => shown.push(id),
            toggleChat: () => (rc.isChatOpen = false),
            stopChatTyping: noop,
            switchChatDraft: noop,
            hidePeerMessages: noop,
            setChatAbout: noop,
        });
    });

    for (const { id, provider } of AI_CHATS) {
        it(`applies a ${id} change to the people already in the room`, () => {
            rc.chatPeerId = id;
            rc.handleAIAccess({ access: buildAccess({ denied: [provider] }) });
            assert.equal(rc.isAIChatDisabled(id), true);
            assert.deepEqual(shown, ['all']);
            assert.equal(refreshes, 1);

            rc.handleAIAccess({ access: buildAccess() });
            assert.equal(rc.isAIChatDisabled(id), false);
            assert.equal(refreshes, 2);
            assert.deepEqual(toasts, [`You can no longer use ${id}`, `You can now use ${id}`]);
        });

        it(`tells who denies ${id}`, () => {
            rc.aiAccess = buildAccess({ denied: [provider], reason: 'server' });
            rc.warnAIChatDenied(id);
            rc.aiAccess = buildAccess({ denied: [provider] });
            rc.warnAIChatDenied(id);
            assert.deepEqual(toasts, [
                `You are not allowed to use ${id} on this server`,
                `The moderator does not allow you to chat with ${id}`,
            ]);
        });
    }

    it('applies the saved choice, a disabled assistant of older settings included, only where it can manage it', () => {
        rc.aiAccess = buildAccess({ canManage: true });
        context.localStorageSettings = { moderator_chat_cant_chatgpt: true, moderator_deep_seek_access: 'presenters' };
        rc.syncAIAccess();
        assert.deepEqual(emitted, [
            { event: 'updateAIAccess', provider: 'chatGPT', mode: 'nobody', initial: true },
            { event: 'updateAIAccess', provider: 'deepSeek', mode: 'presenters', initial: true },
        ]);

        emitted = [];
        rc.aiAccess = buildAccess();
        rc.syncAIAccess();
        assert.deepEqual(emitted, []);
    });

    it('offers to allow only the people the server accepts, in the selected people mode', () => {
        const people = { canManage: true, eligible: ['bob', 'carol'], selected: ['bob'] };
        const labels = (id) => Array.from(rc.getAIGrants(id), ({ label }) => label);
        rc.aiAccess = buildAccess({ ...people, mode: 'selected' });
        assert.deepEqual(labels('bob'), ['Remove ChatGPT access', 'Remove DeepSeek access']);
        assert.deepEqual(labels('carol'), ['Allow ChatGPT', 'Allow DeepSeek']);
        assert.deepEqual(labels('guest'), []);
        rc.aiAccess = buildAccess({ ...people, mode: 'everyone' });
        assert.deepEqual(labels('carol'), []);
    });

    it('offers the same choices in the menu of the private chat, kept in sync', () => {
        const dom = new JSDOM(read('public/views/Room.html'));
        const { document } = dom.window;
        Object.assign(context, { document, isPresenter: true, _PEER: { ai: '<i></i>', aiAllowed: '<i></i>' } });
        vm.runInContext(read('public/js/RoomTemplate.js'), context);
        rc.getId = (id) => document.getElementById(id);

        const item = document.getElementById('chatAIGrants');
        const buttons = () => (item.classList.contains('hidden') ? [] : [...item.querySelectorAll('button')]);
        const labels = () => buttons().map((button) => button.textContent.trim());
        const open = (id) => {
            rc.chatPeerId = id;
            rc.updateChatAIGrants();
            return labels();
        };
        const participants = (carol = {}) =>
            new Map([
                ['bob', { peer_info: {} }],
                ['carol', { peer_info: carol }],
                ['host', { peer_info: { peer_presenter: true } }],
            ]);
        const people = { canManage: true, eligible: ['bob', 'carol', 'host', 'left'], mode: 'selected' };
        rc.aiAccess = buildAccess({ ...people, selected: ['bob'] });
        rc.updateChatAIGrants(participants());

        for (const id of ['all', 'ChatGPT', 'DeepSeek', 'host', 'left']) assert.deepEqual(open(id), [], id);
        assert.deepEqual(open('bob'), ['Remove ChatGPT access', 'Remove DeepSeek access']);
        assert.deepEqual(open('carol'), ['Allow ChatGPT', 'Allow DeepSeek']);
        assert.equal(buttons()[0].getAttribute('onclick'), "rc.setPeerAIAccess('chatGPT', 'carol', true)");

        rc.aiAccess = buildAccess({ ...people, selected: ['bob', 'carol'] });
        rc.updateChatAIGrants(participants());
        assert.deepEqual(labels(), ['Remove ChatGPT access', 'Remove DeepSeek access']);

        rc.updateChatAIGrants(participants({ peer_presenter: true }));
        assert.deepEqual(labels(), []);

        context.isPresenter = false;
        assert.deepEqual(open('bob'), []);
        dom.window.close();
    });

    it('marks who has access only in the selected people mode, for who can manage it', () => {
        const people = { canManage: true, eligible: ['bob', 'carol'], selected: ['bob'], mode: 'selected' };
        rc.aiAccess = buildAccess(people);
        assert.equal(rc.getAIBadgeLabel('bob', false), 'Can use ChatGPT and DeepSeek');
        assert.equal(rc.getAIBadgeLabel('carol', false), '');
        assert.equal(rc.getAIBadgeLabel('carol', true), 'Can use ChatGPT and DeepSeek');
        assert.equal(rc.getAIBadgeLabel('denied-by-server', true), '');
        rc.aiAccess.chatGPT.selected = [];
        assert.equal(rc.getAIBadgeLabel('bob', false), 'Can use DeepSeek');
        rc.aiAccess.deepSeek.mode = 'everyone';
        assert.equal(rc.getAIBadgeLabel('bob', false), '');
        rc.aiAccess = buildAccess({ mode: 'selected' });
        assert.equal(rc.getAIBadgeLabel('bob', false), '');
    });

    it('refreshes the list when the public chat is disabled or enabled again', () => {
        rc.handleUpdateRoomModerator({ type: 'chat_cant_publicly', status: true });
        rc.handleUpdateRoomModerator({ type: 'chat_cant_publicly', status: false });
        assert.equal(refreshes, 2);
        assert.deepEqual(shown, []);
    });

    it('keeps the open conversation when another assistant is disabled', () => {
        rc.chatPeerId = 'DeepSeek';
        rc.handleAIAccess({ access: buildAccess({ denied: ['chatGPT'] }) });
        assert.deepEqual(shown, []);
        assert.equal(rc.chatPeerId, 'DeepSeek');
    });

    it('closes the chat when the public one is blocked too', () => {
        context.isChatGPTOn = true;
        rc.chatPeerId = 'ChatGPT';
        rc._moderator.chat_cant_publicly = true;
        rc.handleAIAccess({ access: buildAccess({ denied: ['chatGPT'] }) });
        assert.equal(rc.isChatOpen, false);
        assert.equal(rc.chatPeerId, 'all');
        assert.equal(context.isChatGPTOn, false);
        assert.deepEqual(shown, []);
    });

    it('does not mark public messages as read while the chat is closed', () => {
        rc.isChatOpen = false;
        rc.chatPeerId = 'ChatGPT';
        rc.handleAIAccess({ access: buildAccess({ denied: ['chatGPT'] }) });
        assert.equal(rc.chatPeerId, 'all');
        assert.deepEqual(shown, []);
    });
});

describe('AI access filter of the participants list', () => {
    let dom;
    let context;
    let document;
    let toasts;
    let canSelect;

    const extractFunction = (name) => {
        const start = roomSource.indexOf(`\nfunction ${name}(`);
        assert.ok(start > -1, `${name} must exist in Room.js`);
        return roomSource.slice(start, roomSource.indexOf('\n}\n', start) + 2);
    };
    const shown = () =>
        [...document.querySelectorAll('#participantsList > li:not(.ai-filtered-out)')].map((li) => li.id);
    const isLit = () => document.getElementById('participantsAIBtn').classList.contains('is-filtering');
    const render = (people) => {
        const item = (id, badge = '', className = '') => `<li id="${id}" class="${className}">${badge}</li>`;
        document.getElementById('participantsList').innerHTML =
            ['all', 'ChatGPT', 'DeepSeek'].map((id) => item(id)).join('') +
            Object.entries(people)
                .map(([id, hasAccess]) => item(id, hasAccess ? `<span id="${id}___pAIBadge">AI</span>` : ''))
                .join('') +
            item('camera', '', 'participant-whip');
        context.refreshParticipantsAIFilter();
    };

    beforeEach(() => {
        dom = new JSDOM(read('public/views/Room.html'));
        document = dom.window.document;
        toasts = [];
        canSelect = true;
        context = vm.createContext({
            isRulesActive: true,
            isPresenter: true,
            rc: { canSelectAIPeople: () => canSelect },
            userLog: (icon, message) => toasts.push(message),
            getId: (id) => document.getElementById(id),
        });
        for (const id of [
            'participantsList',
            'participantsAIDropdown',
            'participantsAIBtn',
            'participantsWithAIBtn',
            'participantsWithoutAIBtn',
        ]) {
            context[id] = document.getElementById(id);
        }
        const functions = [
            'updateChatConversationsCount',
            'getParticipantsByAIAccess',
            'toggleParticipantsAIFilter',
            'refreshParticipantsAIFilter',
            'applyParticipantsAIFilter',
        ];
        vm.runInContext(`let participantsAIFilter = '';${functions.map(extractFunction).join('\n')}`, context);
    });

    afterEach(() => dom.window.close());

    it('shows the public chat and only the people with, or without, access, and everyone when picked again', () => {
        render({ bob: true, carol: false, dave: false });
        const everyone = shown();

        context.toggleParticipantsAIFilter('with');
        assert.deepEqual(shown(), ['all', 'bob']);
        assert.equal(document.getElementById('chatConversationsCount').textContent, '2 conversations');

        context.toggleParticipantsAIFilter('without');
        assert.deepEqual(shown(), ['all', 'carol', 'dave']);
        assert.equal(isLit(), true);

        context.toggleParticipantsAIFilter('without');
        assert.deepEqual(shown(), everyone);
        assert.equal(isLit(), false);
    });

    it('follows the access given while filtering, and ends when nobody is left', () => {
        render({ bob: true, carol: false, dave: false });
        context.toggleParticipantsAIFilter('without');
        render({ bob: true, carol: true, dave: false });
        assert.deepEqual(shown(), ['all', 'dave']);

        render({ bob: true, carol: true, dave: true });
        assert.equal(isLit(), false);
        assert.equal(shown().length, 7);

        context.toggleParticipantsAIFilter('without');
        assert.equal(isLit(), false);
        assert.deepEqual(toasts, ['No participants without AI access']);
    });

    it('is offered only to who picks the people, and ends with that role', () => {
        const isOffered = () => !document.getElementById('participantsAIDropdown').classList.contains('hidden');
        assert.equal(isOffered(), false);
        render({ bob: true, carol: false });
        assert.equal(isOffered(), true);

        context.toggleParticipantsAIFilter('with');
        canSelect = false;
        render({ bob: false, carol: false });
        assert.equal(isOffered(), false);
        assert.equal(isLit(), false);
        assert.equal(shown().length, 6);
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
                canManageAIChat: () => isPresenter,
                isGuestFeatureOff: () => false,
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
