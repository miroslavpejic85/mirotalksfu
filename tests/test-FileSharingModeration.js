'use strict';

// npx mocha tests/test-FileSharingModeration.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const Room = require('../app/src/Room');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');

describe('file sharing moderation', () => {
    it('server: only the presenters can share while the rule is active', () => {
        const room = Object.create(Room.prototype);
        room._moderator = {};
        room.peers = new Map([
            ['host', { peer_presenter: true }],
            ['guest', { peer_presenter: false }],
        ]);
        const canShare = () => ['host', 'guest', 'unknown'].map((id) => room.canShareFiles(id));

        assert.deepEqual(canShare(), [true, true, true]);
        room.updateRoomModerator({ type: 'files_cant_share', status: true });
        assert.deepEqual(canShare(), [true, false, false]);
    });

    describe('client', () => {
        function setup({ presenter = false } = {}) {
            const { document } = new JSDOM('').window;
            const noop = () => {};
            const emitted = [];
            const warnings = [];
            const reader = {};
            const context = vm.createContext({
                window: { location: { origin: 'https://localhost:3010' } },
                document,
                console: { log: noop, info: noop, warn: noop, error: noop },
                isRulesActive: true,
                isPresenter: presenter,
                isBroadcastingEnabled: false,
                isParticipantsListOpen: false,
                rc: { roomMessage: noop },
                sendFileInfo: {},
                sendFileDiv: { style: {} },
                sendProgress: {},
                sendFilePercentage: {},
                FileReader: class {
                    addEventListener(event, handler) {
                        reader[event] = handler;
                    }
                    readAsArrayBuffer() {}
                },
            });
            vm.runInContext(`${source}; globalThis.RoomClientForTest = RoomClient;`, context);
            const client = Object.create(context.RoomClientForTest.prototype);
            Object.assign(client, {
                _moderator: {},
                chunkSize: 1,
                fileToSend: { name: 'a.txt', size: 3, type: 'text/plain', slice: noop },
                socket: { emit: (event) => emitted.push(event) },
                userLog: (type) => warnings.push(type),
                sound: noop,
            });
            const isBlocked = () => document.body.classList.contains('file-sharing-blocked');
            const sendChunk = () => reader.load({ target: { result: { byteLength: 1 } } });
            return { client, context, emitted, warnings, isBlocked, sendChunk };
        }

        it('refuses the files of a guest, picked or dropped, for everyone and for one person', async () => {
            const { client, emitted, warnings, isBlocked } = setup();
            let pickers = 0;
            client.openFilePickerModal = async () => void pickers++;
            client.handleUpdateRoomModerator({ type: 'files_cant_share', status: true });
            assert.equal(isBlocked(), true);

            await client.selectFileToShare('all', true);
            await client.selectFileToShare('host-id', false, 'Host');
            client.sendFileInformations({ name: 'a.txt', size: 1 }, 'host-id');
            assert.equal(pickers, 0);
            assert.deepEqual(emitted, []);
            assert.equal(warnings.length, 3);

            client.handleUpdateRoomModerator({ type: 'files_cant_share', status: false });
            await client.selectFileToShare('host-id', false, 'Host');
            assert.equal(isBlocked(), false);
            assert.equal(pickers, 1);
        });

        it('stops a running transfer and tells the receivers', () => {
            const { client, emitted, sendChunk } = setup();
            client.sendFileData('host-id', false);
            sendChunk();
            client.handleUpdateRoomModerator({ type: 'files_cant_share', status: true });
            sendChunk();
            assert.deepEqual(emitted, ['file', 'fileAbort']);
            assert.equal(client.sendInProgress, false);
        });

        it('does not limit the presenters, until they go back to guest', () => {
            const { client, context, isBlocked } = setup({ presenter: true });
            client.updateRoomModerator({ type: 'files_cant_share', status: true });
            client.updateFileSharingTools();
            assert.equal(isBlocked(), false);

            context.isPresenter = false;
            client.updateFileSharingTools();
            assert.equal(isBlocked(), true);
        });
    });
});
