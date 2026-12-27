'use strict';

// npx mocha tests/test-ChatOnVideo.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const sinon = require('sinon');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const clientSource = read('public/js/RoomClient.js');

function extractMethod(name) {
    const start = clientSource.search(new RegExp(`\\n    (async )?${name}\\(.*\\) \\{\\n`));
    assert.ok(start > -1, `${name} must exist in RoomClient.js`);
    return clientSource.slice(start, clientSource.indexOf('\n    }\n', start) + 6);
}

const METHODS = ['showMessage', 'isChatKeptClosed', 'notifyPrivateMessage', 'processMessage'];

describe('new chat messages over the video', () => {
    let window;
    let document;
    let clock;
    let rc;
    let opened;
    let toasts;

    const shown = () => [...document.querySelectorAll('.chat-on-video-message:not(.is-leaving)')];
    const texts = () => shown().map((el) => el.querySelector('.chat-on-video-text').textContent);
    const receive = (peer_msg, data = {}, ...args) =>
        rc.showMessage(
            { peer_id: 'ann', peer_name: 'Ann', peer_msg, to_peer_id: 'all', msg_id: 'ann_1', ...data },
            ...args
        );

    beforeEach(() => {
        ({ window } = new JSDOM('<ul id="participantsList"></ul>', { runScripts: 'outside-only' }));
        ({ document } = window);
        clock = sinon.useFakeTimers();
        Object.assign(window, {
            setTimeout,
            clearTimeout,
            filterXSS: (s) => s,
            VideoAI: {},
            isBroadcastingEnabled: true,
        });
        window.eval(`${read('public/js/ChatOnVideo.js')}
            window.ChatOnVideo = ChatOnVideo;
            window.Client = class { ${METHODS.map(extractMethod).join('\n')} };`);
        opened = [];
        toasts = [];
        rc = new window.Client();
        Object.assign(rc, {
            chatOnVideo: new window.ChatOnVideo((peer) => opened.push(peer.id)),
            showChatOnMessage: true,
            isChatOpen: false,
            chatPeerId: 'all',
            unreadMessageCounts: {},
            privateNoticeWaiting: new Map(),
            getId: (id) => document.getElementById(id),
            isAnyPanelPinned: () => false,
            isChatAvailable: () => true,
            canSwitchToHostChat: () => false,
            toggleChat: async () => (rc.isChatOpen = true),
            queueSidePanel: () => assert.fail('the chat must not open later'),
            showPrivateMessageNotice: () => toasts.push('private notice'),
            userLog: (type, text) => toasts.push(text),
        });
        for (const name of ['clearChatTyping', 'setMsgAvatar', 'appendMessage', 'sound', 'updateUnreadCountBadge']) {
            rc[name] = () => {};
        }
    });

    afterEach(() => {
        clock.restore();
        window.close();
    });

    it('is off by default: the chat opens as before', async () => {
        await receive('hi');
        assert.equal(rc.isChatOpen, true);
        assert.deepEqual(shown(), []);
    });

    it('replaces both the chat opening and the notification, and still counts as unread', async () => {
        rc.chatOnVideo.setPosition('top');
        for (const autoOpen of [true, false]) {
            rc.showChatOnMessage = autoOpen;
            await receive('hi');
        }
        assert.equal(rc.isChatOpen, false);
        assert.deepEqual(toasts, []);
        assert.deepEqual(texts(), ['hi', 'hi']);
        assert.equal(rc.unreadMessageCounts.all, 2);
        assert.equal(document.getElementById('chatOnVideo').dataset.position, 'top');
    });

    it('shows a message only when its chat is not the one on screen', async () => {
        rc.chatOnVideo.setPosition('bottom');
        rc.isChatOpen = true;
        await receive('read in the chat');
        assert.deepEqual(texts(), []);
        rc.chatPeerId = 'bob';
        await receive('from another chat');
        assert.deepEqual(texts(), ['from another chat']);
    });

    it('never shows the text of private messages, and one notice for each sender', async () => {
        rc.chatOnVideo.setPosition('top');
        rc.isChatOpen = true;
        await receive('my secret', { to_peer_id: 'me' });
        await receive('another secret', { to_peer_id: 'me', msg_id: 'ann_2' });
        rc.chatOnVideo.update('ann_2', 'edited secret');
        assert.deepEqual(texts(), ['🔒 New private message']);
        assert.equal(document.body.textContent.includes('secret'), false);
        assert.deepEqual(toasts, []);
        shown()[0].click();
        assert.deepEqual(opened, ['ann']);
        assert.deepEqual(shown(), []);
    });

    it('keeps the last messages, each one for a few seconds unless it is being read', () => {
        const { chatOnVideo } = rc;
        const { DURATION, FADE_OUT, MAX_MESSAGES } = window.ChatOnVideo;
        chatOnVideo.setPosition('top');
        for (let i = 0; i <= MAX_MESSAGES; i++) {
            chatOnVideo.show({ msgId: `m${i}`, peer: { id: 'ann', name: 'Ann' }, html: `m${i}` });
        }
        assert.deepEqual(texts(), ['m1', 'm2', 'm3']);
        shown()[0].onmouseenter();
        clock.tick(DURATION + FADE_OUT);
        assert.deepEqual(texts(), ['m1']);
        shown()[0].onmouseleave();
        clock.tick(DURATION + FADE_OUT);
        assert.equal(document.querySelectorAll('.chat-on-video-message').length, 0);
    });

    it('follows edits, deletes, the opened chat and the switch off', () => {
        const { chatOnVideo } = rc;
        const show = (msgId) => chatOnVideo.show({ msgId, peer: { id: 'ann', name: 'Ann' }, html: msgId });
        chatOnVideo.setPosition('top');
        show('a');
        show('b');
        chatOnVideo.update('a', 'fixed');
        chatOnVideo.delete('b');
        assert.deepEqual(texts(), ['fixed']);
        chatOnVideo.clear('ann');
        assert.deepEqual(texts(), ['fixed'], 'the private chat was opened, not the public one');
        chatOnVideo.clear('all');
        assert.deepEqual(texts(), []);
        show('c');
        chatOnVideo.setPosition('');
        assert.deepEqual(texts(), []);
    });

    it('shows plain text only, whatever the message and the name contain', () => {
        const { chatOnVideo } = rc;
        chatOnVideo.setPosition('top');
        const show = (html, name = 'Ann') => chatOnVideo.show({ peer: { id: 'ann', name }, html });
        show('<h1>Agenda</h1><ul><li>intro</li><li>demo</li></ul>');
        show('<img src="https://example.com/cat.gif">', '<img src=x onerror=alert(1)>');
        assert.deepEqual(texts(), ['Agenda intro demo', '🖼️ Image']);
        assert.equal(document.querySelectorAll('#chatOnVideo :is(img, h1, li)').length, 0);
    });

    it('moves into the tile in full screen, and back to the page', () => {
        const tile = document.body.appendChild(document.createElement('div'));
        rc.chatOnVideo.setPosition('top');
        rc.chatOnVideo.show({ peer: { id: 'ann', name: 'Ann' }, html: 'hi' });
        const container = document.getElementById('chatOnVideo');
        for (const [fullscreenElement, parent] of [
            [tile, tile],
            [document.documentElement, document.body],
            [null, document.body],
        ]) {
            Object.defineProperty(document, 'fullscreenElement', { value: fullscreenElement, configurable: true });
            document.dispatchEvent(new window.Event('fullscreenchange'));
            assert.equal(container.parentElement, parent);
        }
    });

    it('leaves the full screen tile to open the chat, which is not visible there', () => {
        const tile = document.body.appendChild(document.createElement('div'));
        const exits = [];
        document.exitFullscreen = () => exits.push(true);
        Object.defineProperty(document, 'fullscreenElement', { value: tile, configurable: true });
        rc.chatOnVideo.setPosition('top');
        rc.chatOnVideo.show({ peer: { id: 'ann', name: 'Ann' }, html: 'hi' });
        shown()[0].click();
        assert.equal(exits.length, 1);
        assert.deepEqual(opened, ['all']);
    });
});
