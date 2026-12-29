'use strict';

// npx mocha tests/test-ChatMessageActions.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const room = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'Room.js'), 'utf8');

function extractMethod(signature) {
    const start = source.indexOf(`    ${signature} {`);
    assert.ok(start !== -1, `${signature} not found`);
    const end = source.indexOf('\n    }\n', start);
    return source.slice(start, end + 7);
}

const GIF_URL = 'https://static.klipy.com/ii/abc/funny.webp';

function setup() {
    const dom = new JSDOM('<ul id="chatPublicMessages"></ul><ul id="chatGPTMessages"></ul>', {
        runScripts: 'outside-only',
    });
    const { window } = dom;
    // jsdom has no layout, so it lacks innerText
    Object.defineProperty(window.HTMLElement.prototype, 'innerText', {
        get() {
            return this.textContent;
        },
    });
    const copied = [];
    const spoken = [];
    Object.assign(window, {
        filterXSS: (s) => s,
        hljs: { highlightAll() {} },
        icons: { speech: 'S', pen: 'E', paste: 'C', smile: ':)', trash: 'D' },
        chatHistory: { scrollTop: 0 },
        updateChatEmptyNotice() {},
        copyTextToClipboard: async (text) => (copied.push(text), true),
    });
    window.eval(`
        var isPresenter = false;
        var chatMessagesId = 0;
        var chatPublicMessages = document.getElementById('chatPublicMessages');
        var chatGPTMessages = document.getElementById('chatGPTMessages');
        var deepSeekMessages = chatGPTMessages;
        var chatPrivateMessages = chatPublicMessages;
        var getId = (id) => document.getElementById(id);
        window.Client = class {
            ${[
                "appendMessage(side, img, fromName, fromId, msg, toId, toName, msgId = '', createdAt = 0)",
                'createSelfNameLabel()',
                'copyToClipboard(id)',
                'getChatImageOnlyUrl(source)',
                'speechElementText(elemId)',
                'isValidHttpURL(input)',
                'isOwnRelayedChatMessage(fromId, toId, msgId)',
                'canDeleteRelayedChatMessage(fromId, toId, msgId)',
                'isChatMessageOnlyMine(msgEl)',
                'canDeleteChatMessage(msgEl)',
                "updateChatDeleteButtons(msgEls = document.querySelectorAll('li[data-msg-id]'))",
            ]
                .map(extractMethod)
                .join('\n')}
        };
    `);
    const rc = new window.Client();
    Object.assign(rc, {
        peer_id: 'me',
        isSpeechSynthesisSupported: true,
        speechUtterances: new Map(),
        isMobileDevice: true,
        waitingMessages: new Map(),
        getId: (id) => window.document.getElementById(id),
        isValidAvatarURL: () => false,
        getTimeNow: () => '12:00:00',
        sanitizeHtml: (s) => s,
        formatMsg: (s) => s,
        collectMessages() {},
        processMessage: (s) => s,
        streamMessage: (el, s) => (el.innerHTML = s),
        userLog() {},
        speechText: (t) => spoken.push(t),
    });
    return { window, rc, copied, spoken };
}

const buttons = (window, n) =>
    [...window.document.querySelectorAll(`#msg-${n} .about-buttons button`)]
        .filter((b) => b.style.display !== 'none')
        .map((b) => b.id.split('-')[1]);

describe('chat message actions', () => {
    it('shows the translated (You) next to my name only', () => {
        const { window, rc } = setup();
        window.i18n = { t: (text) => (text === '(You)' ? '(Tu)' : text) };
        rc.appendMessage('left', '', 'Ann', 'me', 'hello', 'all', 'all', 'me_1');
        rc.appendMessage('right', '', 'Bob', 'bob', 'hi', 'all', 'all', 'bob_1');
        const headers = [...window.document.querySelectorAll('.message-data-time')].map((el) => el.textContent.trim());
        assert.deepEqual(headers, ['12:00:00, Ann (Tu)', '12:00:00, Bob']);
    });

    it('hides Speech and Edit for image/GIF messages but keeps Copy (copies the URL)', async () => {
        const { window, rc, copied, spoken } = setup();
        rc.appendMessage('left', '', 'Me', 'me', `<img src="${GIF_URL}" width="200px">`, 'all', 'all', 'me_1');
        rc.appendMessage('left', '', 'Me', 'me', 'hello there', 'all', 'all', 'me_2');

        assert.deepEqual(buttons(window, 0), ['copy', 'react', 'delete']);
        assert.deepEqual(buttons(window, 1), ['copy', 'speech', 'react', 'edit', 'delete']);

        rc.copyToClipboard('message-0');
        rc.copyToClipboard('message-1');
        await new Promise((r) => setImmediate(r));
        assert.deepEqual(copied, [GIF_URL, 'hello there']);

        rc.speechElementText('message-0');
        rc.speechElementText('message-1');
        assert.deepEqual(spoken, ['hello there']);
    });

    it('keeps the line breaks of plain text, not the ones between HTML elements', () => {
        const { window, rc } = setup();
        const { document } = window;
        const style = document.createElement('style');
        style.textContent = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'GroupChat.css'), 'utf8');
        document.head.appendChild(style);
        document.body.className = 'chat';
        document.getElementById('chatPublicMessages').className = 'chat-history';

        const whiteSpace = (msg) => {
            const li = rc.appendMessage('left', '', 'Me', 'me', msg, 'all', 'all');
            return window.getComputedStyle(li.querySelector('.message > span')).whiteSpace;
        };
        assert.equal(whiteSpace('first line\nsecond line'), 'pre-wrap');
        assert.equal(whiteSpace('&lt;ul&gt;\n  &lt;li&gt;one&lt;/li&gt;\n&lt;/ul&gt;'), 'pre-wrap');
        assert.notEqual(whiteSpace('<h1>Title</h1>\n<p>text</p>\n'), 'pre-wrap');
    });

    it('hides Speech for image messages in the AI assistant chats', () => {
        const { window, rc } = setup();
        rc.appendMessage('left', '', 'Me', 'me', `<img src="${GIF_URL}">`, 'ChatGPT', 'ChatGPT');
        rc.appendMessage('right', '', 'ChatGPT', 'me', 'Hi, how can I help?', 'ChatGPT', 'ChatGPT');
        assert.deepEqual(buttons(window, 0), ['copy', 'react', 'delete']);
        assert.deepEqual(buttons(window, 1), ['copy', 'speech', 'react', 'delete']);
    });

    describe('delete for everyone', () => {
        const HOST = 'host';
        const deleteHandler = server.slice(
            server.indexOf("        socket.on('deleteChatMessage',"),
            server.indexOf("        socket.on('editChatMessage',")
        );
        const start = source.indexOf('    handleDeleteChatMessage = (data) => {');
        const clientMethods = ['deleteMessage(id)', 'removeChatMessageElement(msgEl)', 'isMyChatMessage(msgEl)']
            .map(extractMethod)
            .concat(source.slice(start, source.indexOf('\n    };\n', start) + 8));

        // A host and two guests, connected through the real server handler
        function setupRoom() {
            const clients = {};
            const send = (id, event, data) => clients[id]?.rc.handleDeleteChatMessage(data);
            const chatRoom = {
                broadCast: (from, event, data) =>
                    Object.keys(clients)
                        .filter((id) => id !== from)
                        .forEach((id) => send(id, event, data)),
                sendTo: send,
            };
            for (const id of [HOST, 'ann', 'bob']) {
                const { window, rc: base } = setup();
                const handlers = {};
                vm.runInNewContext(deleteHandler, {
                    socket: { id, on: (event, handler) => (handlers[event] = handler) },
                    roomExists: () => true,
                    getRoomAndPeer: () => ({ room: chatRoom, peer: { peer_name: id, peer_uuid: id } }),
                    isPeerPresenter: (roomId, peerId) => peerId === HOST,
                    getIpSocket: () => '',
                    log: { debug() {}, warn() {} },
                });
                window.eval(`isPresenter = ${id === HOST};
                    var swalBackground = '', image = {};
                    var swalDestructiveOptions = () => ({});
                    window.CSS = { escape: (s) => s };
                    window.Deleter = class extends Client { ${clientMethods.join('\n')} };`);
                const rc = Object.assign(new window.Deleter(), base, {
                    peer_id: id,
                    waitingMessages: Object.assign(new Map(), { remove() {} }),
                    chatMessages: [],
                    chatMessageRaw: new Map(),
                    unreadMessageCounts: { all: 2 },
                    chatOnVideo: { delete() {} },
                    filterPrivateMessage() {},
                    saveChatHistory() {},
                    updateUnreadCountBadge() {},
                    sound() {},
                    socket: { emit: (event, data) => handlers[event](data) },
                });
                const client = { window, rc, dialog: null, whileOpen() {} };
                window.Swal = {
                    fire: async (options) => {
                        client.dialog = options.title;
                        client.whileOpen();
                        return { isConfirmed: true };
                    },
                };
                clients[id] = client;
            }
            const post = (from, to = 'all', msgId = `${from}_1`) =>
                Object.entries(clients)
                    .filter(([id]) => to === 'all' || [from, to].includes(id))
                    .forEach(([id, { rc }]) =>
                        rc.appendMessage(id === from ? 'left' : 'right', '', from, from, 'hi', to, to, msgId)
                    );
            const remove = async (id) => {
                clients[id].rc.deleteMessage('msg-0');
                await new Promise((r) => setImmediate(r));
                return clients[id].dialog;
            };
            const hasBin = (id) => buttons(clients[id].window, 0).includes('delete');
            const left = () =>
                Object.fromEntries(
                    Object.entries(clients).map(([id, { window }]) => [
                        id,
                        window.document.querySelectorAll('#chatPublicMessages > li').length,
                    ])
                );
            return { clients, post, remove, hasBin, left };
        }

        const FOR_EVERYONE = 'Delete this message for everyone?';

        it('lets guests delete only their own messages', async () => {
            const { clients, post, remove, hasBin, left } = setupRoom();
            post('ann');
            assert.deepEqual([HOST, 'ann', 'bob'].map(hasBin), [true, true, false]);
            assert.equal(await remove('bob'), null);
            assert.deepEqual(left(), { host: 1, ann: 1, bob: 1 });

            // Not even with a forged request
            clients.bob.rc.socket.emit('deleteChatMessage', { msg_id: 'ann_1', to_peer_id: 'all' });
            assert.deepEqual(left(), { host: 1, ann: 1, bob: 1 });

            assert.equal(await remove('ann'), FOR_EVERYONE);
            assert.deepEqual(left(), { host: 0, ann: 0, bob: 0 });
        });

        it('lets the host delete the messages of the others', async () => {
            const { clients, post, remove, left } = setupRoom();
            post('ann');
            assert.equal(await remove(HOST), FOR_EVERYONE);
            assert.deepEqual(left(), { host: 0, ann: 0, bob: 0 });
            // The message was never unread for its author
            assert.equal(clients.ann.rc.unreadMessageCounts.all, 2);
            assert.equal(clients.bob.rc.unreadMessageCounts.all, 1);
        });

        it('lets the host delete a private message received from a guest, for both', async () => {
            const { post, remove, left } = setupRoom();
            post('ann', HOST);
            assert.equal(await remove(HOST), FOR_EVERYONE);
            assert.deepEqual(left(), { host: 0, ann: 0, bob: 0 });
        });

        it('lets the host delete own messages sent before a page reload', async () => {
            const { clients, post, remove, left } = setupRoom();
            post(HOST);
            clients[HOST].rc.peer_id = 'host-after-reload';
            assert.equal(await remove(HOST), FOR_EVERYONE);
            assert.deepEqual(left(), { host: 0, ann: 0, bob: 0 });
        });

        it('hides the bin of guest messages sent before a page reload, instead of deleting them only locally', async () => {
            const { clients, post, remove, hasBin, left } = setupRoom();
            post('ann');
            clients.ann.rc.peer_id = 'ann-after-reload';
            clients.ann.rc.updateChatDeleteButtons();
            assert.equal(hasBin('ann'), false);
            assert.equal(await remove('ann'), null);
            assert.deepEqual(left(), { host: 1, ann: 1, bob: 1 });
        });

        it('follows a role change, also while the dialog is open', async () => {
            const { clients, post, remove, hasBin, left } = setupRoom();
            post('ann');
            const { window, rc } = clients[HOST];
            clients[HOST].whileOpen = () => (window.isPresenter = false);
            assert.equal(await remove(HOST), FOR_EVERYONE);
            assert.deepEqual(left(), { host: 1, ann: 1, bob: 1 });

            rc.updateChatDeleteButtons();
            assert.equal(hasBin(HOST), false);
        });

        it('deletes for everyone a message delivered while the dialog is open', async () => {
            const { clients, post, remove, left } = setupRoom();
            post('ann');
            const { window, rc } = clients.ann;
            const waiting = { delivered: false };
            rc.waitingMessages.set('w-1', waiting);
            window.document.getElementById('msg-0').setAttribute('data-waiting-id', 'w-1');
            clients.ann.whileOpen = () => (waiting.delivered = true);
            assert.equal(await remove('ann'), 'Delete this Message?');
            assert.deepEqual(left(), { host: 0, ann: 0, bob: 0 });
        });

        it('deletes the messages of the AI assistants without telling the others', async () => {
            const { clients, remove } = setupRoom();
            const { rc, window } = clients.bob;
            let emitted = 0;
            rc.socket = { emit: () => emitted++ };
            rc.appendMessage('right', '', 'ChatGPT', 'bob', 'Hi', 'ChatGPT', 'ChatGPT');
            assert.equal(await remove('bob'), 'Delete this Message?');
            assert.equal(window.document.getElementById('msg-0'), null);
            assert.equal(emitted, 0);
        });

        it('has no bin on file notices, which are not shared messages', () => {
            const { clients, hasBin } = setupRoom();
            clients[HOST].rc.appendMessage('left', '', 'host', HOST, 'File send', 'all', 'all');
            assert.equal(hasBin(HOST), false);
        });
    });

    describe('stop reading aloud', () => {
        function setupSpeech() {
            const { window, rc } = setup();
            const queue = [];
            const track = { enabled: true };
            Object.assign(window, {
                SpeechSynthesisUtterance: class {
                    constructor(text) {
                        this.text = text;
                    }
                },
                speechSynthesis: {
                    speaking: true,
                    speak: (speech) => queue.push(speech),
                    // Browsers report canceled speech later, through onerror
                    cancel: () => queue.splice(0).forEach((speech) => setImmediate(() => speech.onerror())),
                },
                VideoAI: { active: false },
                mediaType: { audio: 'audio' },
            });
            window.icons.speechStop = 'STOP';
            window.document.body.insertAdjacentHTML('beforeend', '<button id="chatStopSpeakingButton" class="hidden">');
            window.eval(
                `window.Speech = class { ${[
                    'speechMessage(newMsg = true, from, msg, msgEl = null)',
                    "speak(text, elemId = '')",
                    'stopSpeaking()',
                    'updateSpeechControls()',
                    'onSpeechDone(speech)',
                    'setMicSilenced(silenced)',
                    "speechText(msg, elemId = '')",
                ]
                    .map(extractMethod)
                    .join('\n')} };`
            );
            delete rc.speechText;
            Object.getOwnPropertyNames(window.Speech.prototype)
                .filter((name) => name !== 'constructor')
                .forEach((name) => (rc[name] = window.Speech.prototype[name]));
            Object.assign(rc, {
                setTippy() {},
                producerLabel: new Map([['audio', 'mic']]),
                producers: new Map([['mic', { track, paused: false }]]),
            });
            const first = rc.appendMessage('right', '', 'ChatGPT', 'me', 'A long answer', 'ChatGPT', 'ChatGPT');
            const second = rc.appendMessage('right', '', 'Bob', 'bob', 'hello', 'all', 'all');
            const state = () => ({
                stopShown: !window.document.getElementById('chatStopSpeakingButton').classList.contains('hidden'),
                icons: [0, 1].map((n) => window.document.getElementById(`msg-speech-${n}`).textContent.trim()),
                queued: queue.length,
                micOn: track.enabled,
            });
            after(() => window.close());
            return { rc, queue, first, second, state };
        }
        const idle = { stopShown: false, icons: ['S', 'S'], queued: 0, micOn: true };

        it('stops the current and queued messages at once, then reads new ones normally', async () => {
            const { rc, queue, first, second, state } = setupSpeech();
            rc.speechMessage(true, 'ChatGPT', 'A long answer', first);
            rc.speechMessage(true, 'Bob', 'hello', second);
            assert.deepEqual(state(), { stopShown: true, icons: ['STOP', 'STOP'], queued: 2, micOn: false });

            rc.stopSpeaking();
            assert.deepEqual(state(), idle);

            // The late events of the canceled speech must not end the new one (mic open while reading)
            rc.speechMessage(true, 'Bob', 'hello', second);
            await new Promise((r) => setTimeout(r, 5));
            assert.deepEqual(state(), { stopShown: true, icons: ['S', 'STOP'], queued: 1, micOn: false });

            queue.shift().onend();
            assert.deepEqual(state(), idle);
        });

        it('stops from the Speech button of the message being read', () => {
            const { rc, state } = setupSpeech();
            rc.speechElementText('message-0');
            assert.deepEqual(state(), { stopShown: true, icons: ['STOP', 'S'], queued: 1, micOn: false });
            rc.speechElementText('message-0');
            assert.deepEqual(state(), idle);
        });
    });

    it('turns only real addresses into links, not text like "Agenda: intro"', () => {
        const { window } = setup();
        const methods = [
            'formatMsg(msg, useMarkdown = isChatMarkdownOn)',
            'isValidHttpURL(input)',
            'isImageURL(input)',
            'getLink(input)',
            'getImage(input)',
        ];
        window.eval(`var isChatMarkdownOn = false, isChatPasteTxt = false;
            window.Formatter = class { ${methods.map(extractMethod).join('\n')} };`);
        const rc = Object.assign(new window.Formatter(), { isHtml: () => false, getLineBreaks: () => 0 });
        window.console.log = () => {};

        for (const text of [
            'Agenda: 1. intro',
            'Agenda:demo',
            'note:https://a.com',
            'https://a.com/x see this',
            'https:',
        ]) {
            assert.equal(rc.formatMsg(text), text);
        }
        for (const url of ['https://a.com/x', 'HTTP://localhost:3010/a?b=c', 'mailto:me@a.com', 'tel:+39123']) {
            assert.match(rc.formatMsg(url), /^<a href=/);
        }
        assert.match(rc.formatMsg(GIF_URL), /^<img src=/);
    });

    it('shows < and > as typed in pasted lines and Markdown code', () => {
        const { window } = setup();
        const methods = [
            'formatMsg(msg, useMarkdown = isChatMarkdownOn)',
            'isValidHttpURL(input)',
            'unescapeTags(text)',
            'getPre(input)',
        ];
        window.eval(`var isChatMarkdownOn = false, isChatPasteTxt = false;
            window.filterXSS = (text) => text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
            window.Formatter = class { ${methods.map(extractMethod).join('\n')} };`);
        const rc = Object.assign(new window.Formatter(), {
            isHtml: () => false,
            getLineBreaks: (s) => s.split('\n').length,
        });
        window.console.log = () => {};
        const code = 'if (a < 2 && b > 1)\n  List<String> x;';

        const pre = window.document.createElement('div');
        pre.innerHTML = rc.formatMsg(code);
        assert.equal(pre.innerHTML.startsWith('<pre>'), true);
        assert.equal(pre.textContent, code);

        const tokens = ['code', 'codespan', 'text'].map((type) => ({ type, text: 'a &lt; b' }));
        window.marked = { parse: (text, { walkTokens }) => (tokens.forEach(walkTokens), text) };
        assert.equal(rc.formatMsg('a < b', true), 'a &lt; b');
        assert.deepEqual(
            tokens.map(({ text }) => text),
            ['a < b', 'a < b', 'a &lt; b']
        );
    });

    it('replaces emoji shortcuts but keeps plain text like "Agenda:Demo"', () => {
        const source = [
            room.match(/^const chatInputEmoji = \{[\s\S]*?^\};/m)[0],
            room.match(/^function replaceEmojiShortcuts[\s\S]*?^\}/m)[0],
        ].join('\n');
        const replace = new Function(source + '; return replaceEmojiShortcuts;')();
        for (const text of [
            'Agenda:Demo',
            'Agenda:demo',
            'price:$5',
            'issue:#12',
            'FOXDIE',
            '10:30',
            'mailto:me@a.com',
        ]) {
            assert.equal(replace(text), text);
        }
        assert.equal(replace(':D hello:) XD i<3u'), '😀 hello😃 😆 i❤️u');
    });
});
