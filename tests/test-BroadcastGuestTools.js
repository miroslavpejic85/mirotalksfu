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
});
