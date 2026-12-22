'use strict';

// npx mocha tests/test-WaitingMessages.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const read = (...file) => fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
const clientSource = read('public', 'js', 'RoomClient.js');
const storeSource = read('public', 'js', 'WaitingMessages.js');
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
    'async sendMessage()',
    "appendMessage(side, img, fromName, fromId, msg, toId, toName, msgId = '')",
    'updateChatRecipientsCount(chatPeersCount)',
    'getChatMessageElement(msgId)',
    'getWaitingMessageId(message)',
    'showWaitingMessage(message)',
    'updateWaitingMessageStatus(message)',
    'restoreWaitingMessages()',
    "deliverWaitingMessages(peer_id = '')",
    'async receiveWaitingMessage(data)',
    'removeChatMessageElement(msgEl)',
    'isOwnRelayedChatMessage(fromId, toId, msgId)',
    'applyChatMessageEdit(msgEl, peerMsg)',
    'markChatMessageEdited(msgEl)',
    "collectMessages(time, from, msg, toId = 'all', toName = 'all', msgId = '')",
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

function createClient({ room, members, connect }, id, name, storage = {}, lobby = false) {
    const dom = new JSDOM(
        `<ul id="participantsList"><li class="active" data-to-id="all" data-to-name="all"></li></ul>
         <textarea id="chatMessage"></textarea><ul id="chatPublicMessages"></ul>`,
        { runScripts: 'outside-only', url: 'https://localhost' }
    );
    const { window } = dom;
    Object.entries(storage).forEach(([key, value]) => window.localStorage.setItem(key, value));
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
        var chatMessagesId = 0;
        var isChatPasteTxt = false;
        var getId = (id) => document.getElementById(id);
        var chatMessage = getId('chatMessage');
        var chatPublicMessages = getId('chatPublicMessages');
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
        socket: { emit: connect(id, name) },
        getId: (elId) => window.document.getElementById(elId),
        getTimeNow: () => '12:00',
        sanitizeHtml: (s) => s,
        formatMsg: (s) => s,
        processMessage: (s) => s,
        isValidAvatarURL: () => false,
        getChatImageOnlyUrl: () => null,
        setMsgAvatar() {},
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
                rc.getChatMessageElement(data.msg_id).setAttribute('data-waiting-id', data.waiting_id);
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
