'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { PROVIDERS } = require('../app/src/AiAccess');
const checkXSS = require('../app/src/XSS');
const sinon = require('sinon');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const messageSource = serverSource.slice(
    serverSource.indexOf("        socket.on('message',"),
    serverSource.indexOf("        socket.on('chatTyping',")
);
const editSource = serverSource.slice(
    serverSource.indexOf("        socket.on('editChatMessage',"),
    serverSource.indexOf("        socket.on('getChatGPT',")
);

describe('Socket.IO chat message sender identity', () => {
    function setup() {
        const handlers = {};
        const room = {
            _moderator: null,
            broadCast: sinon.spy(),
            sendTo: sinon.spy(),
            canSeePeer: sinon.stub().returns(true),
        };
        const peer = { peer_name: 'Bob', peer_avatar: 'https://example.com/bob.png' };
        const socket = { id: 'bob-id', on: (event, handler) => (handlers[event] = handler) };

        const context = vm.createContext({
            socket,
            AI_PROVIDERS: PROVIDERS,
            roomExists: () => true,
            getRoomAndPeer: () => ({ room, peer }),
            getIpSocket: () => '127.0.0.1',
            checkXSS,
            Validator: { isValidData: (data) => Boolean(data && typeof data === 'object') },
            log: { debug: sinon.spy(), warn: sinon.spy() },
        });

        vm.runInContext(messageSource + editSource, context);

        return { handlers, room };
    }

    const forged = (to_peer_id) => ({
        peer_name: 'Bob',
        peer_id: 'alice-id',
        peer_avatar: 'https://invalid.invalid/" onerror="alert(document.domain)',
        to_peer_id,
        to_peer_name: 'Carol',
        peer_msg: 'hi',
        msg_id: 'bob-id_1',
    });

    it('relays private messages with the stored avatar and socket id, not client values', () => {
        const { handlers, room } = setup();

        handlers.message(forged('carol-id'));

        assert.equal(room.sendTo.callCount, 1);
        const [target, action, data] = room.sendTo.firstCall.args;
        assert.equal(target, 'carol-id');
        assert.equal(action, 'message');
        assert.equal(data.peer_id, 'bob-id');
        assert.equal(data.peer_avatar, 'https://example.com/bob.png');
        assert.equal(data.peer_msg, 'hi');
    });

    it('blocks private messages to a peer the sender cannot see, but not public ones', () => {
        const { handlers, room } = setup();
        room.canSeePeer.returns(false);

        handlers.message(forged('carol-id'));
        assert.equal(room.sendTo.callCount, 0);
        assert.deepEqual(room.canSeePeer.firstCall.args, ['bob-id', 'carol-id']);

        handlers.message(forged('all'));
        assert.equal(room.broadCast.callCount, 1);
    });

    it('relays public messages with the stored avatar and socket id, not client values', () => {
        const { handlers, room } = setup();

        handlers.message(forged('all'));

        assert.equal(room.broadCast.callCount, 1);
        const [from, action, data] = room.broadCast.firstCall.args;
        assert.equal(from, 'bob-id');
        assert.equal(action, 'message');
        assert.equal(data.peer_id, 'bob-id');
        assert.equal(data.peer_avatar, 'https://example.com/bob.png');
    });

    it('relays private and edited messages as they were written', () => {
        const { handlers, room } = setup();
        const url = 'https://example.com/?next=%2Fa%3Fx%3D1%26y%3D2';
        const peer_msg = `<pre>use List&lt;String&gt;\n<a href="${url}" target="_blank">${url}</a></pre>`;

        handlers.message({ ...forged('carol-id'), peer_msg });
        handlers.editChatMessage({ msg_id: 'bob-id_1', to_peer_id: 'carol-id', peer_msg });

        assert.deepEqual(
            room.sendTo.args.map(([target, action, data]) => [target, action, data.peer_msg]),
            [
                ['carol-id', 'message', peer_msg],
                ['carol-id', 'editChatMessage', peer_msg],
            ]
        );
    });

    it('does not relay messages that are too long or too complex', () => {
        const { handlers, room } = setup();

        for (const peer_msg of ['x'.repeat(100001), '<div>'.repeat(5000), undefined]) {
            handlers.message({ ...forged('carol-id'), peer_msg });
            handlers.message({ ...forged('all'), peer_msg });
        }
        handlers.message(null);

        assert.equal(room.sendTo.callCount + room.broadCast.callCount, 0);
    });
});
