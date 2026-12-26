'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const fileSource = serverSource.slice(
    serverSource.indexOf("        socket.on('fileInfo',"),
    serverSource.indexOf("        socket.on('shareVideoAction',")
);

describe('Socket.IO file transfer sender identity', () => {
    function setup() {
        const handlers = {};
        const room = {
            broadCast: sinon.spy(),
            sendTo: sinon.spy(),
            canSeePeer: sinon.stub().returns(true),
            isBroadcastGuest: sinon.stub().returns(false),
            canShareFiles: sinon.stub().returns(true),
            fileTargets: new Map(),
        };
        const peer = { peer_name: 'Bob', peer_avatar: 'https://example.com/bob.png' };
        const socket = {
            id: 'bob-id',
            room_id: 'room-1',
            on: (event, handler) => (handlers[event] = handler),
        };

        const context = vm.createContext({
            socket,
            roomExists: () => true,
            getRoom: () => room,
            getPeer: () => peer,
            checkXSS: (data) => data,
            isValidFileName: () => true,
            Validator: { isValidData: (data) => Boolean(data && typeof data === 'object') },
            log: { debug: sinon.spy(), warn: sinon.spy() },
        });

        vm.runInContext(fileSource, context);

        return { handlers, room };
    }

    it('overrides forged fileInfo identity with the real peer', () => {
        const { handlers, room } = setup();

        handlers.fileInfo({
            peer_id: 'all',
            sender_id: 'alice-id',
            broadcast: true,
            peer_name: 'Alice',
            peer_avatar: 'https://example.com/alice.png',
            fileName: 'a.txt',
            fileSize: 1,
            fileType: 'text/plain',
        });

        assert.equal(room.broadCast.callCount, 1);
        const [from, action, data] = room.broadCast.firstCall.args;
        assert.equal(from, 'bob-id');
        assert.equal(action, 'fileInfo');
        assert.equal(data.sender_id, 'bob-id');
        assert.equal(data.peer_name, 'Bob');
        assert.equal(data.peer_avatar, 'https://example.com/bob.png');
    });

    it('binds private fileInfo to the sender and keeps the target', () => {
        const { handlers, room } = setup();

        handlers.fileInfo({ peer_id: 'carol-id', broadcast: false, peer_name: 'Alice', fileName: 'a.txt' });

        assert.equal(room.sendTo.callCount, 1);
        const [target, action, data] = room.sendTo.firstCall.args;
        assert.equal(target, 'carol-id');
        assert.equal(action, 'fileInfo');
        assert.equal(data.sender_id, 'bob-id');
        assert.equal(data.peer_name, 'Bob');
    });

    it('tags file chunks with the real sender and drops extra fields', () => {
        const { handlers, room } = setup();

        handlers.file({
            peer_id: 'all',
            broadcast: true,
            sender_id: 'alice-id',
            peer_name: 'Alice',
            fileData: new ArrayBuffer(4),
        });

        const [, action, data] = room.broadCast.firstCall.args;
        assert.equal(action, 'file');
        assert.equal(data.sender_id, 'bob-id');
        assert.equal(data.peer_name, undefined);
        assert.equal(data.fileData.byteLength, 4);
    });

    for (const event of ['fileAbort', 'receiveFileAbort']) {
        it(`binds ${event} identity to the sending socket`, () => {
            const { handlers, room } = setup();

            handlers[event]({ peer_name: 'Alice', sender_id: 'alice-id' });

            const [, action, data] = room.broadCast.firstCall.args;
            assert.equal(action, event);
            assert.equal(data.sender_id, 'bob-id');
            assert.equal(data.peer_name, 'Bob');
        });
    }

    it('drops file transfers addressed to the sender', () => {
        const { handlers, room } = setup();

        handlers.fileInfo({ peer_id: 'bob-id', broadcast: false, fileName: 'a.txt' });
        handlers.file({ peer_id: 'bob-id', broadcast: false, fileData: new ArrayBuffer(1) });

        assert.equal(room.sendTo.callCount, 0);
        assert.equal(room.broadCast.callCount, 0);
    });

    it('blocks files to a peer the sender cannot see', () => {
        const { handlers, room } = setup();
        room.canSeePeer.returns(false);

        handlers.fileInfo({ peer_id: 'carol-id', broadcast: false, fileName: 'a.txt' });
        handlers.file({ peer_id: 'carol-id', broadcast: false, fileData: 'x' });

        assert.equal(room.sendTo.callCount, 0);
    });

    it('blocks files, public and private, when the moderator does not allow them, but not the abort', () => {
        const { handlers, room } = setup();
        room.canShareFiles.returns(false);

        for (const target of [
            { peer_id: 'all', broadcast: true },
            { peer_id: 'carol-id', broadcast: false },
        ]) {
            handlers.fileInfo({ ...target, fileName: 'a.txt' });
            handlers.file({ ...target, fileData: 'x' });
        }
        assert.equal(room.sendTo.callCount, 0);
        assert.equal(room.broadCast.callCount, 0);

        handlers.fileAbort({ peer_name: 'Bob' });
        assert.equal(room.broadCast.firstCall.args[1], 'fileAbort');
    });

    describe('broadcast guest', () => {
        function setupGuest() {
            const context = setup();
            context.room.isBroadcastGuest.returns(true);
            return context;
        }

        it('can send files to a presenter but not to everyone', () => {
            const { handlers, room } = setupGuest();

            handlers.fileInfo({ peer_id: 'all', broadcast: true, fileName: 'a.txt' });
            handlers.file({ peer_id: 'all', broadcast: true, fileData: 'x' });
            assert.equal(room.broadCast.callCount, 0);
            assert.equal(room.sendTo.callCount, 0);

            handlers.fileInfo({ peer_id: 'host-id', broadcast: false, fileName: 'a.txt' });
            handlers.file({ peer_id: 'host-id', broadcast: false, fileData: 'x' });
            assert.deepEqual(
                room.sendTo.args.map(([target, action]) => [target, action]),
                [
                    ['host-id', 'fileInfo'],
                    ['host-id', 'file'],
                ]
            );
        });

        it('aborts only their own transfer', () => {
            const { handlers, room } = setupGuest();

            handlers.fileAbort({ peer_name: 'Bob' });
            assert.equal(room.sendTo.callCount, 0);

            handlers.fileInfo({ peer_id: 'host-id', broadcast: false, fileName: 'a.txt' });
            handlers.fileAbort({ peer_name: 'Bob' });
            assert.deepEqual(room.sendTo.lastCall.args.slice(0, 2), ['host-id', 'fileAbort']);
            assert.equal(room.broadCast.callCount, 0);
        });

        it('stops a public transfer started before the broadcast', () => {
            const { handlers, room } = setup();
            handlers.fileInfo({ peer_id: 'bob-id', broadcast: true, fileName: 'a.txt' });
            room.isBroadcastGuest.returns(true);
            handlers.fileAbort({ peer_name: 'Bob' });
            assert.equal(room.broadCast.lastCall.args[1], 'fileAbort');
        });

        it('cannot stop the file a presenter sends to everyone, only the one sent to them', () => {
            const { handlers, room } = setupGuest();
            room.fileTargets.set('host-id', 'all').set('cohost-id', 'bob-id');

            handlers.receiveFileAbort({ peer_name: 'Bob' });
            assert.equal(room.broadCast.callCount, 0);
            assert.equal(room.sendTo.callCount, 1);
            assert.deepEqual(room.sendTo.firstCall.args.slice(0, 2), ['cohost-id', 'receiveFileAbort']);
        });
    });
});
