'use strict';

// npx mocha tests/test-WaitingMessages.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { PROVIDERS } = require('../app/src/AiAccess');
const { JSDOM } = require('jsdom');

const read = (...file) => fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
const clientSource = read('public', 'js', 'RoomClient.js');
const storeSource = read('public', 'js', 'WaitingMessages.js') + read('public', 'js', 'ChatHistory.js');
const serverSource = read('app', 'src', 'Server.js');
const messageHandlerSource = serverSource.slice(
    serverSource.indexOf("        socket.on('message',"),
    serverSource.indexOf("        socket.on('chatTyping',")
);

function extract(signature, end = '\n    }\n') {
    const start = clientSource.indexOf(`    ${signature} {`);
    assert.ok(start !== -1, `${signature} not found`);
    return clientSource.slice(start, clientSource.indexOf(end, start) + end.length);
}

const METHODS = [
    'cleanMessage()',
    'checkLineBreaks()',
    'async sendMessage()',
    "appendMessage(side, img, fromName, fromId, msg, toId, toName, msgId = '', createdAt = 0)",
    'createSelfNameLabel()',
    'updateChatRecipientsCount(chatPeersCount)',
    'filterPrivateMessage(li, peer_id)',
    'getChatMessageElement(msgId)',
    'getWaitingMessageId(message)',
    'showWaitingMessage(message)',
    'updateWaitingMessageStatus(message)',
    'restoreWaitingMessages()',
    "deliverWaitingMessages(peer_id = '')",
    'async receiveWaitingMessage(data)',
    'removeChatMessageElement(msgEl)',
    'isOwnRelayedChatMessage(fromId, toId, msgId)',
    'canDeleteRelayedChatMessage(fromId, toId, msgId)',
    'isChatMessageOnlyMine(msgEl)',
    'canDeleteChatMessage(msgEl)',
    "updateChatDeleteButtons(msgEls = document.querySelectorAll('li[data-msg-id]'))",
    'applyChatMessageEdit(msgEl, peerMsg)',
    'markChatMessageEdited(msgEl, date = new Date())',
    'collectMessages(message)',
    'setWaitingId(msgEl, waitingId)',
    'getChatMessageEntry(msgEl)',
    'saveChatHistory()',
    'restoreChatHistory(sessionId)',
    'restoreChatMessage(message)',
    "applyReactionToElement(msgEl, emoji, peerName, action = 'add')",
].map((signature) => extract(signature));

// A room running the real server 'message' handler
function createRoom() {
    const members = new Map();
    const room = {
        _moderator: {},
        getAdmittedPeerIds: () => [...members].filter(([, m]) => !m.lobby).map(([id]) => id),
        sendTo: (id, action, data) => members.get(id)?.rc.handleMessage(structuredClone(data)),
        broadCast: (from, action, data) =>
            room
                .getAdmittedPeerIds()
                .filter((id) => id !== from)
                .forEach((id) => room.sendTo(id, action, data)),
    };
    const connect = (id, peer_name) => {
        const handlers = {};
        vm.runInNewContext(messageHandlerSource, {
            socket: { id, on: (event, handler) => (handlers[event] = handler) },
            AI_PROVIDERS: PROVIDERS,
            roomExists: () => true,
            getRoomAndPeer: () => ({ room, peer: { peer_name } }),
            getIpSocket: () => '127.0.0.1',
            checkXSS: (data) => data,
            Validator: { isValidData: () => true },
            log: { debug() {}, warn() {} },
        });
        return (event, data) => handlers[event]?.(structuredClone(data));
    };
    return { room, members, connect };
}

function createClient({ room, members, connect }, id, name, storage = {}, lobby = false, tab = {}) {
    const dom = new JSDOM(
        `<ul id="participantsList"><li class="active" data-to-id="all" data-to-name="all"></li></ul>
         <textarea id="chatMessage"></textarea><ul id="chatPublicMessages"></ul>
         <ul id="chatPrivateMessages"></ul><ul id="chatGPTMessages"></ul>`,
        { runScripts: 'outside-only', url: 'https://localhost' }
    );
    const { window } = dom;
    Object.entries(storage).forEach(([key, value]) => window.localStorage.setItem(key, value));
    Object.entries(tab).forEach(([key, value]) => window.sessionStorage.setItem(key, value));
    const notices = [];
    Object.assign(window, {
        CSS: { escape: (s) => s },
        filterXSS: (s) => s,
        hljs: { highlightAll() {} },
        icons: {},
        chatHistory: { scrollTop: 0 },
        updateChatEmptyNotice() {},
        VideoAI: { enabled: false, active: false },
        isChatGPTOn: false,
        isDeepSeekOn: false,
    });
    window.eval(`
        ${storeSource}
        var isPresenter = false;
        var chatMessagesId = 0;
        var isChatPasteTxt = false;
        var getId = (id) => document.getElementById(id);
        var chatMessage = getId('chatMessage');
        var chatPublicMessages = getId('chatPublicMessages');
        var chatPrivateMessages = getId('chatPrivateMessages');
        var chatGPTMessages = getId('chatGPTMessages');
        var renderRoomTemplate = () => '<span class="reaction-count">1</span>';
        window.WaitingMessages = WaitingMessages;
        window.Client = class { ${METHODS.join('\n')} ${extract('handleMessage = (data) =>', '\n    };\n')} };
    `);
    const rc = new window.Client();
    Object.assign(rc, {
        peer_id: id,
        peer_name: name,
        chatPeerId: 'all',
        room_id: 'room',
        _moderator: {},
        chatMessages: [],
        chatMessageRaw: new Map(),
        chatRecipientsCount: 0,
        waitingMessages: new window.WaitingMessages('room', name),
        waitingMessagesReceived: Promise.resolve(),
        chatMessageTimeLast: 0,
        chatMessageTimeBetween: -1,
        chatMessageSpamCount: 0,
        chatMessageSpamCountToBan: 10,
        isMobileDevice: true,
        setTippy() {},
        socket: { emit: connect(id, name) },
        getId: (elId) => window.document.getElementById(elId),
        getTimeNow: () => '12:00',
        sanitizeHtml: (s) => s,
        formatMsg: (s) => s,
        isPublicChatLimited: () => false,
        isGuestFeatureOff: () => false,
        processMessage: (s) => s,
        processAIMessage: (s) => s,
        highlightCodeBlocks() {},
        streamMessage: (el, s) => (el.innerHTML = `streaming ${s}`),
        isValidAvatarURL: () => false,
        getChatImageOnlyUrl: () => null,
        setMsgAvatar() {},
        chatOnVideo: { update() {}, delete() {} },
        stopChatTyping() {},
        needsChatTranslation: () => false,
        isChatDataChannelOpen: () => false,
        userLog: (type, text) => notices.push(text),
        showMessage: async (data) => {
            rc.appendMessage(
                'right',
                '',
                data.peer_name,
                data.peer_id,
                data.peer_msg,
                data.to_peer_id,
                data.to_peer_name,
                data.msg_id
            );
            if (data.waiting_id) {
                rc.setWaitingId(rc.getChatMessageElement(data.msg_id), data.waiting_id);
            }
        },
    });
    members.set(id, { rc, lobby });

    const items = () => [...window.document.querySelectorAll('#chatPublicMessages > li')];
    return {
        rc,
        window,
        notices,
        items,
        texts: () => items().map((li) => li.querySelector('[id^="message-"]').textContent),
        badges: () => items().map((li) => li.querySelector('.msg-waiting-badge')?.textContent),
        storage: () => ({ ...window.localStorage }),
        tab: () => ({ ...window.sessionStorage }),
        write: (text) => {
            window.document.getElementById('chatMessage').value = text;
            return rc.sendMessage();
        },
    };
}

// What the host does when the server announces that a peer joined
async function announceJoin(host, peer) {
    host.rc.updateChatRecipientsCount(2);
    host.rc.deliverWaitingMessages(peer.rc.peer_id);
    await peer.rc.waitingMessagesReceived;
}

describe('chat messages written while alone in the room', () => {
    let server;
    let host;

    beforeEach(() => {
        server = createRoom();
        host = createClient(server, 'host-1', 'Host');
    });

    it('shows the message as waiting and delivers it once, in order, to each person who joins', async () => {
        await host.write('Agenda');
        await host.write('Bring slides');
        assert.deepEqual(host.texts(), ['Agenda', 'Bring slides']);
        assert.deepEqual(host.badges(), ['Waiting for people to join', 'Waiting for people to join']);

        const alice = createClient(server, 'alice-1', 'Alice');
        await announceJoin(host, alice);
        const bob = createClient(server, 'bob-1', 'Bob');
        await announceJoin(host, bob);

        assert.deepEqual(alice.texts(), ['Agenda', 'Bring slides']);
        assert.deepEqual(bob.texts(), ['Agenda', 'Bring slides']);
        assert.equal(alice.items()[0].dataset.toId, 'all');
        assert.equal(host.badges()[0], 'Shared with everyone who joins');
    });

    it('does not reach people in the lobby until they are admitted', async () => {
        await host.write('Agenda');
        const guest = createClient(server, 'guest-1', 'Guest', {}, true);
        await announceJoin(host, guest);
        assert.deepEqual(guest.texts(), []);

        server.members.get('guest-1').lobby = false;
        await announceJoin(host, guest);
        assert.deepEqual(guest.texts(), ['Agenda']);
    });

    it('survives a reload: no duplicates, and people who already have it follow the edited text and new id', async () => {
        await host.write('Agenda');
        const alice = createClient(server, 'alice-1', 'Alice');
        await announceJoin(host, alice);

        server.members.delete('host-1');
        const [message] = host.rc.waitingMessages.list();
        host.rc.waitingMessages.update(message.id, { msg: 'Agenda v2' });
        const reloaded = createClient(server, 'host-2', 'Host', host.storage());
        reloaded.rc.chatRecipientsCount = 1;
        reloaded.rc.restoreWaitingMessages();
        await alice.rc.waitingMessagesReceived;

        assert.deepEqual(reloaded.texts(), ['Agenda v2']);
        assert.deepEqual(alice.texts(), ['Agenda v2']);
        assert.equal(alice.items()[0].dataset.msgId, reloaded.items()[0].dataset.msgId);
        assert.ok(alice.items()[0].dataset.msgId.startsWith('host-2_'));
    });

    it('is not restored for another participant of the same browser, nor after it expired', async () => {
        await host.write('Agenda');
        const guestTab = createClient(server, 'guest-1', 'Guest', host.storage());
        assert.equal(guestTab.rc.waitingMessages.list().length, 0);

        const [key, value] = Object.entries(host.storage())[0];
        const [message] = JSON.parse(value);
        message.createdAt -= 25 * 60 * 60 * 1000;
        const nextDay = createClient(server, 'host-2', 'Host', { [key]: JSON.stringify([message]) });
        assert.equal(nextDay.rc.waitingMessages.list().length, 0);
        assert.deepEqual(nextDay.storage(), {});
    });

    it('is no longer delivered nor stored once deleted', async () => {
        await host.write('Agenda');
        host.rc.removeChatMessageElement(host.items()[0]);
        const alice = createClient(server, 'alice-1', 'Alice');
        await announceJoin(host, alice);
        assert.deepEqual(alice.texts(), []);
        assert.deepEqual(host.storage(), {});
    });

    it('sends normally when someone can read it, and keeps the text of a private message with no recipient', async () => {
        const alice = createClient(server, 'alice-1', 'Alice');
        host.rc.updateChatRecipientsCount(2);
        await host.write('Hello');
        assert.deepEqual(alice.texts(), ['Hello']);
        assert.equal(host.rc.waitingMessages.list().length, 0);

        host.rc.updateChatRecipientsCount(1);
        host.rc.chatPeerId = 'alice-1';
        await host.write('Private');
        assert.equal(host.window.document.getElementById('chatMessage').value, 'Private');
        assert.deepEqual(host.notices, ['No participants in the room']);
    });
});

describe('chat after a page reload', () => {
    const CALL = 'session-1';
    let server;
    let alice;

    const reload = (client, id, sessionId = CALL, name = client.rc.peer_name) => {
        server.members.delete(client.rc.peer_id);
        const reloaded = createClient(server, id, name, client.storage(), false, client.tab());
        reloaded.rc.restoreChatHistory(sessionId);
        reloaded.rc.restoreWaitingMessages();
        return reloaded;
    };
    const receive = (client, from, msg, msgId, to = 'all') =>
        client.rc.appendMessage('right', '', from, `${from}-1`, msg, to, to, msgId);

    beforeEach(() => {
        server = createRoom();
        alice = createClient(server, 'alice-1', 'Alice');
        alice.rc.restoreChatHistory(CALL);
    });

    it('shows public, private and AI messages again, with their time, edits and reactions', () => {
        receive(alice, 'Bob', 'Link', 'Bob-1_1');
        receive(alice, 'Bob', 'Secret', 'Bob-1_2', 'alice-1');
        alice.rc.appendMessage('right', '', 'ChatGPT', 'alice-1', 'Answer', 'ChatGPT', 'ChatGPT');
        alice.rc.applyChatMessageEdit(alice.items()[0], 'New link');
        alice.rc.applyReactionToElement(alice.items()[0], 'x', 'Carl');
        const { ts } = alice.items()[0].querySelector('.msg-time').dataset;

        const back = reload(alice, 'alice-2');
        assert.deepEqual(back.texts(), ['New link']);
        const [message] = back.items();
        assert.equal(message.querySelector('.msg-time').dataset.ts, ts);
        assert.ok(message.querySelector('.msg-edited-badge'));
        assert.equal(message.querySelector('.reaction-badge').dataset.peers, '["Carl"]');
        const text = (id) => back.window.document.querySelector(`#${id} [id^="message-"]`).textContent;
        assert.equal(text('chatPrivateMessages'), 'Secret');
        assert.equal(text('chatGPTMessages'), 'Answer');

        // Bob can still edit or delete it: same ids as before the reload
        assert.equal(message.dataset.msgId, 'Bob-1_1');
        assert.equal(message.dataset.fromId, 'Bob-1');
        assert.deepEqual(reload(back, 'alice-3').texts(), ['New link']);
    });

    it('shows a private message only in the chat of who wrote it, not in the one that is open', () => {
        alice.rc.chatPeerId = 'Bob-1';
        receive(alice, 'Bob', 'from Bob', 'Bob-1_1', 'alice-1');
        receive(alice, 'Carl', 'from Carl', 'Carl-1_1', 'alice-1');
        const items = [...alice.window.document.querySelectorAll('#chatPrivateMessages > li')];
        assert.deepEqual(
            items.map((li) => [li.dataset.fromName, li.style.display]),
            [
                ['Bob', ''],
                ['Carl', 'none'],
            ]
        );
    });

    it('is not shown in another call of the same room, nor to someone else using the tab', () => {
        receive(alice, 'Bob', 'Hello', 'Bob-1_1');
        assert.deepEqual(reload(alice, 'carl-1', CALL, 'Carl').texts(), []);
        const nextCall = reload(alice, 'alice-2', 'session-2');
        assert.deepEqual(nextCall.texts(), []);
        assert.deepEqual(nextCall.tab(), {});
    });

    it('comes back when the call ended because I was alone while reloading or reconnecting', () => {
        const gif = '<img src="https://example.com/a.gif" width="200px">';
        const link = '<a href="https://example.com/" target="_blank">https://example.com/</a>';
        const contents = (client) => client.items().map((li) => li.querySelector('[id^="message-"]').innerHTML);
        receive(alice, 'Bob', gif, 'Bob-1_1');
        receive(alice, 'Bob', link, 'Bob-1_2');

        alice.rc.chatStore.keepForReconnection();
        const reconnected = reload(alice, 'alice-2', 'session-2');
        assert.deepEqual(contents(reconnected), [gif, link]);

        const reloaded = createClient(server, 'alice-3', 'Alice', {}, false, reconnected.tab());
        reloaded.window.performance.getEntriesByType = () => [{ type: 'reload' }];
        reloaded.rc.restoreChatHistory('session-3');
        assert.deepEqual(contents(reloaded), [gif, link]);

        // Coming back later through the link is a new call
        assert.deepEqual(reload(reloaded, 'alice-4', 'session-4').texts(), []);
    });

    it('does not bring back deleted messages, including AI ones without a message id', () => {
        receive(alice, 'Bob', 'Hello', 'Bob-1_1');
        alice.rc.appendMessage('right', '', 'ChatGPT', 'alice-1', 'Answer', 'ChatGPT', 'ChatGPT');
        [...alice.window.document.querySelectorAll('li[id^="msg-"]')].forEach((el) =>
            alice.rc.removeChatMessageElement(el)
        );
        assert.deepEqual(alice.tab(), {});
    });

    it('keeps my waiting messages in place and not twice, for me and for who already has them', async () => {
        const host = createClient(server, 'host-1', 'Host');
        host.rc.restoreChatHistory(CALL);
        await host.write('Agenda');
        await announceJoin(host, alice);
        receive(host, 'Alice', 'Thanks', 'Alice-1_1');

        const hostBack = reload(host, 'host-2');
        assert.deepEqual(hostBack.texts(), ['Agenda', 'Thanks']);
        assert.deepEqual(hostBack.badges(), ['Shared with everyone who joins', undefined]);
        assert.ok(hostBack.items()[0].dataset.msgId.startsWith('host-2_'));

        const aliceBack = reload(alice, 'alice-2');
        await announceJoin(hostBack, aliceBack);
        assert.deepEqual(aliceBack.texts(), ['Agenda']);
        assert.equal(aliceBack.items()[0].dataset.fromId, 'host-2');
    });

    it('keeps only the newest messages, and fewer when the storage is full', () => {
        const store = alice.rc.chatStore;
        const messages = Array.from({ length: 205 }, (_, i) => ({ msg: `m${i}`, ts: i }));
        store.save(messages);
        assert.equal(store.load().length, 200);
        assert.equal(store.load().at(-1).msg, 'm204');

        const { setItem } = alice.window.Storage.prototype;
        alice.window.Storage.prototype.setItem = function (key, value) {
            if (value.length > 2000) throw new Error('QuotaExceededError');
            setItem.call(this, key, value);
        };
        store.save(messages);
        const fewer = store.load();
        assert.ok(fewer.length > 0 && fewer.length < 200);
        assert.equal(fewer.at(-1).msg, 'm204');
    });
});
