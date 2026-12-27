'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');

const TOOLS = [
    'fileShareButton',
    'fileShareExtraButton',
    'shareMediaExtraButton',
    'fileShareChatButton',
    'chatMarkdownButton',
    'chatGifButton',
];

describe('broadcast guest tools', () => {
    function setup({ broadcasting = true, presenter = false, chatPeerId = 'all' } = {}) {
        const { document } = new JSDOM(TOOLS.map((id) => `<button id="${id}"></button>`).join('')).window;
        const context = vm.createContext({
            window: { location: { origin: 'https://localhost:3010' } },
            document,
            console: { log() {}, info() {}, warn() {}, error() {} },
            isBroadcastingEnabled: broadcasting,
            isPresenter: presenter,
            isChatMarkdownOn: false,
        });
        vm.runInContext(`${source}; globalThis.RoomClientForTest = RoomClient;`, context);
        const warnings = [];
        const client = Object.create(context.RoomClientForTest.prototype);
        Object.assign(client, {
            chatPeerId,
            _moderator: {},
            getId: (id) => document.getElementById(id),
            userLog: (type) => warnings.push(type),
            sound() {},
        });
        document.getElementById('chatMarkdownButton').onclick = () => {
            context.isChatMarkdownOn = !context.isChatMarkdownOn;
        };
        const limited = () => TOOLS.filter((id) => client.getId(id).classList.contains('broadcast-limited'));
        return { client, context, limited, warnings };
    }

    it('limits the public chat of the guests and turns Markdown off', () => {
        const { client, context, limited } = setup();
        context.isChatMarkdownOn = true;
        client.updateBroadcastGuestTools();
        assert.deepEqual(limited(), TOOLS);
        assert.equal(context.isChatMarkdownOn, false);
    });

    it('keeps the chat tools in a private chat with a host, where files can be sent', () => {
        const { client, limited } = setup({ chatPeerId: 'host-id' });
        client.updateBroadcastGuestTools();
        assert.deepEqual(limited(), ['fileShareButton', 'fileShareExtraButton', 'shareMediaExtraButton']);
    });

    it('restores the tools when promoted or when the broadcast ends', () => {
        for (const change of [{ isPresenter: true }, { isBroadcastingEnabled: false }]) {
            const { client, context, limited } = setup();
            client.updateBroadcastGuestTools();
            Object.assign(context, change);
            client.updateBroadcastGuestTools();
            assert.deepEqual(limited(), []);
        }
    });

    it('refuses a file for everyone, but not one for a host', async () => {
        const { client, warnings } = setup();
        let pickers = 0;
        client.openFilePickerModal = async () => void pickers++;

        await client.selectFileToShare('me', true);
        assert.equal(pickers, 0);
        assert.deepEqual(warnings, ['warning']);

        await client.selectFileToShare('host-id', false, 'Host');
        assert.equal(pickers, 1);
    });

    describe('private message from a host while the chat is open', () => {
        const message = { peer_id: 'host-id', peer_name: 'Bishop', peer_msg: 'hi', to_peer_id: 'guest-id' };

        function setupChat({ draft = '', isListOpen = false, ...options } = {}) {
            const room = setup(options);
            const { client, context } = room;
            const switches = [];
            const toasts = [];
            const list = { getElementsByTagName: () => [] };
            Object.assign(context, {
                BUTTONS: { main: { chatButton: true } },
                VideoAI: {},
                chatMessage: { value: draft },
                swalBackground: '',
                Swal: { close() {} },
                showSwalToast: (toast) => {
                    toasts.push(toast);
                    return new Promise((resolve) => (toast.dismiss = resolve));
                },
            });
            Object.assign(client, {
                isChatOpen: true,
                isChatPinned: true,
                showChatOnMessage: true,
                unreadMessageCounts: {},
                chatOnVideo: { isOn: () => false },
                privateNoticeShown: null,
                privateNoticeWaiting: new Map(),
                getId: () => list,
                isPlistOpen: () => isListOpen,
                clearChatTyping() {},
                setMsgAvatar() {},
                appendMessage() {},
                updateUnreadCountBadge() {},
                showPeerAboutAndMessages: (id) => {
                    switches.push(id);
                    client.chatPeerId = id;
                    client.unreadMessageCounts[id] = 0;
                },
            });
            return { ...room, switches, toasts };
        }

        it('switches from Everyone to the host, with nothing left unread', async () => {
            const { client, switches, toasts } = setupChat();
            await client.showMessage(message);
            await client.showMessage(message);
            assert.deepEqual(switches, ['host-id']);
            assert.equal(toasts.length, 0);
            assert.equal(client.unreadMessageCounts['host-id'], 0);
        });

        it('shows one notice instead when the guest is busy, its button opens the chat', async () => {
            for (const busy of [{ draft: 'typing' }, { chatPeerId: 'other-host' }, { isListOpen: true }]) {
                const { client, switches, toasts } = setupChat(busy);
                await client.showMessage(message);
                await client.showMessage(message);
                assert.deepEqual(switches, []);
                assert.equal(toasts.length, 1);
                assert.equal(client.unreadMessageCounts['host-id'], 2);

                assert.equal(toasts[0].titleText, 'Bishop');
                toasts[0].dismiss({ isConfirmed: true });
                await new Promise(setImmediate);
                assert.deepEqual(switches, ['host-id']);

                client.chatPeerId = 'other-host';
                await client.showMessage(message);
                assert.equal(toasts.length, 2);
                toasts[1].dismiss({ isConfirmed: false });
                await new Promise(setImmediate);
                assert.deepEqual(switches, ['host-id']);
            }
        });

        it('never switches the chat of a host, guests writing during a notice are grouped in the next one', async () => {
            const { client, switches, toasts } = setupChat({ presenter: true });
            let listOpened = 0;
            client.toggleShowParticipants = () => void listOpened++;
            const receive = (id) => client.showMessage({ ...message, peer_id: id, peer_name: id });
            const close = async (toast, isConfirmed = false) => {
                toast.dismiss({ isConfirmed });
                await new Promise(setImmediate);
            };
            for (const id of ['ann', 'bob', 'cid', 'cid', 'dan']) await receive(id);
            assert.deepEqual(switches, []);
            assert.equal(toasts.length, 1);
            assert.equal(toasts[0].titleText, 'ann');

            client.showPeerAboutAndMessages('dan'); // read meanwhile
            await close(toasts[0]);
            assert.equal(toasts.length, 2);
            assert.equal(toasts[1].titleText, 'bob, cid');
            assert.match(toasts[1].text, /: 3$/);

            await close(toasts[1], true);
            assert.equal(listOpened, 1);
            assert.deepEqual(switches, ['dan']);
            assert.equal(toasts.length, 2);
        });

        it('keeps the unread counts when the participants list is rebuilt', () => {
            const { client } = setup({ presenter: true });
            const { document } = new JSDOM(
                ['ann', 'bob']
                    .map((id) => `<li id="${id}"><span id="${id}-unread-count" class="hidden"></span></li>`)
                    .join('')
            ).window;
            client.getId = (id) => document.getElementById(id);
            client.unreadMessageCounts = { ann: 2, bob: 0, left: 1 };
            client.refreshUnreadParticipants();
            const rows = ['ann', 'bob'].map((id) => [
                client.getId(id).classList.contains('pulsate'),
                client.getId(`${id}-unread-count`).textContent,
                client.getId(`${id}-unread-count`).classList.contains('hidden'),
            ]);
            assert.deepEqual(rows, [
                [true, '2', false],
                [false, '', true],
            ]);
        });

        it('stays on Everyone in normal rooms, for public messages and when switched off', async () => {
            for (const [options, data, state] of [
                [{ broadcasting: false }, message],
                [{}, { ...message, to_peer_id: 'all' }],
                [{}, message, { showChatOnMessage: false }],
            ]) {
                const { client, switches, toasts } = setupChat(options);
                Object.assign(client, state);
                await client.showMessage(data);
                assert.deepEqual(switches, []);
                assert.equal(toasts.length, 0);
            }
        });
    });
});
