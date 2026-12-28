'use strict';

// npx mocha tests/test-ChatDrafts.js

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

describe('unsent chat messages', () => {
    let context;
    let rc;

    beforeEach(() => {
        const noop = () => {};
        context = vm.createContext({
            console: { warn: noop },
            Map,
            isChatPasteTxt: false,
            chatMessage: { value: '', setAttribute: noop, focus: noop },
            chatSendButton: {},
            updateChatCharCount: noop,
        });
        const RoomClient = vm.runInContext(
            `(class { ${['switchChatDraft', 'translateChatInput'].map(extractMethod).join('\n')} })`,
            context
        );
        rc = new RoomClient();
        Object.assign(rc, {
            chatDrafts: new Map(),
            chatDraftPeerId: 'all',
            checkLineBreaks: noop,
            userLog: noop,
        });
    });

    it('keeps the text of each conversation in its own one', () => {
        const { chatMessage } = context;
        chatMessage.value = 'for everyone';
        context.isChatPasteTxt = true;
        rc.switchChatDraft('alice');
        assert.equal(chatMessage.value, '');
        assert.equal(context.isChatPasteTxt, false);
        chatMessage.value = 'only for Alice';
        rc.switchChatDraft('ChatGPT');
        assert.equal(chatMessage.value, '');
        rc.switchChatDraft('all');
        assert.equal(chatMessage.value, 'for everyone');
        assert.equal(context.isChatPasteTxt, true);
        rc.switchChatDraft('alice');
        assert.equal(chatMessage.value, 'only for Alice');
    });

    it('keeps what is being typed when the same conversation is shown again', () => {
        context.chatMessage.value = 'still typing';
        rc.switchChatDraft('all');
        assert.equal(context.chatMessage.value, 'still typing');
    });

    it('does not send a translated message to the conversation opened meanwhile', async () => {
        rc.switchChatDraft('alice');
        context.chatMessage.value = 'secret';
        rc.socket = {
            request: async () => {
                rc.switchChatDraft('all');
                return { text: 'segreto' };
            },
        };
        assert.equal(await rc.translateChatInput(), false);
        assert.equal(context.chatMessage.value, '');
        rc.switchChatDraft('alice');
        assert.equal(context.chatMessage.value, 'secret');
    });

    it('keeps fitting the input to the text typed after a paste', () => {
        const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/Room.js'), 'utf8');
        const start = roomSource.indexOf('function handleInputs() {');
        vm.runInContext(roomSource.slice(start, roomSource.indexOf('\n}\n', start) + 2), context);
        let fits = 0;
        context.rc = { checkLineBreaks: () => fits++, emitChatTyping() {} };
        context.replaceEmojiShortcuts = (text) => text.replace(':)', '🙂');
        context.handleInputs();

        context.chatMessage.onpaste();
        fits = 0;
        context.chatMessage.value = 'pasted :)';
        context.chatMessage.oninput();
        assert.equal(fits, 1);
        assert.equal(context.chatMessage.value, 'pasted :)', 'pasted text is kept as it is');
    });
});
