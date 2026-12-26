'use strict';

// npx mocha tests/test-ChatMessageActions.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');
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
    [...window.document.querySelectorAll(`#msg-${n} .about-buttons button`)].map((b) => b.id.split('-')[1]);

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

    it('hides Speech for image messages in the AI assistant chats', () => {
        const { window, rc } = setup();
        rc.appendMessage('left', '', 'Me', 'me', `<img src="${GIF_URL}">`, 'ChatGPT', 'ChatGPT');
        rc.appendMessage('right', '', 'ChatGPT', 'me', 'Hi, how can I help?', 'ChatGPT', 'ChatGPT');
        assert.deepEqual(buttons(window, 0), ['copy', 'react', 'delete']);
        assert.deepEqual(buttons(window, 1), ['copy', 'speech', 'react', 'delete']);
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
