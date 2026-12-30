'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');

const Validator = require('../app/src/Validator');
const { GeoLocationRequests } = require('../app/src/GeoLocation');
const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const cmdSource = serverSource.slice(
    serverSource.indexOf("        socket.on('cmd',"),
    serverSource.indexOf("        socket.on('roomAction',")
);

describe('Socket.IO cmd sender identity', () => {
    function setup({ gifSearchClientConfig = false, isPresenter = true, geoLocationMode = 'precise' } = {}) {
        const handlers = {};
        const room = { broadCast: sinon.spy(), sendTo: sinon.spy(), getPeer: () => ({}) };
        const geoLocationRequests = new GeoLocationRequests();
        const peer = {
            peer_name: 'Bob',
            peer_avatar: 'https://example.com/bob.png',
            getProducer: (id) => (id === 'bob-mic' ? { id } : undefined),
            updatePeerInfo: sinon.spy(),
        };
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
            Validator: {
                isValidData: (data) => Boolean(data && typeof data === 'object'),
                isValidRoomGifUrl: Validator.isValidRoomGifUrl,
            },
            config: { features: { remoteControl: { enabled: true } } },
            gifSearchClientConfig,
            isRoomPresenter: () => isPresenter,
            geoLocationMode,
            geoLocationRequests,
            getIpSocket: () => '203.0.113.7',
            getPeerCountry: async () => ({ country_code: 'ES', country_name: 'Spain' }),
            log: { debug: sinon.spy(), warn: sinon.spy() },
        });

        vm.runInContext(cmdSource, context);

        return { handlers, room, peer, geoLocationRequests };
    }

    it('binds roomGif reactions to the sender and broadcasts them', async () => {
        const { handlers, room } = setup({ gifSearchClientConfig: { enabled: true } });

        await handlers.cmd({
            type: 'roomGif',
            peer_id: 'alice-id',
            peer_name: 'Alice',
            gif: 'https://static.klipy.com/ii/abc/md.webp',
            broadcast: false,
        });

        assert.equal(room.sendTo.callCount, 0);
        assert.equal(room.broadCast.callCount, 1);
        const [from, action, data] = room.broadCast.firstCall.args;
        assert.equal(from, 'bob-id');
        assert.equal(action, 'cmd');
        assert.equal(data.peer_id, 'bob-id');
        assert.equal(data.peer_name, 'Bob');
        assert.equal(data.gif, 'https://static.klipy.com/ii/abc/md.webp');
    });

    it('drops roomGif reactions when GIF search is disabled or the URL is unsafe', async () => {
        const disabled = setup();
        await disabled.handlers.cmd({ type: 'roomGif', gif: 'https://static.klipy.com/ii/abc/md.webp' });
        assert.equal(disabled.room.broadCast.callCount, 0);

        const { handlers, room } = setup({ gifSearchClientConfig: { enabled: true } });
        await handlers.cmd({ type: 'roomGif', gif: 'javascript:alert(1)' });
        assert.equal(room.broadCast.callCount, 0);
        assert.equal(room.sendTo.callCount, 0);
    });

    it('overrides forged transcript author with the real peer', async () => {
        const { handlers, room } = setup();

        await handlers.cmd({
            type: 'transcript',
            peer_name: 'Alice',
            peer_avatar: 'https://example.com/alice.png',
            text_data: 'hello',
            broadcast: false,
        });

        assert.equal(room.broadCast.callCount, 1);
        const [from, action, data] = room.broadCast.firstCall.args;
        assert.equal(from, 'bob-id');
        assert.equal(action, 'cmd');
        assert.equal(data.peer_name, 'Bob');
        assert.equal(data.peer_avatar, 'https://example.com/bob.png');
        assert.equal(data.text_data, 'hello');
    });

    it('drops peerAudio for media the sender does not own or without a valid volume', async () => {
        const { handlers, room, peer } = setup();

        for (const forged of [
            { audioProducerId: 'alice-mic', volume: 0 },
            { audioConsumerId: 'alice-consumer', volume: 0 },
            { audioProducerId: 'bob-mic', volume: '0' },
            { audioProducerId: 'bob-mic', volume: NaN },
            { audioProducerId: 'bob-mic' },
        ]) {
            for (const broadcast of [true, false]) {
                await handlers.cmd({
                    type: 'peerAudio',
                    peer_id: 'alice-id',
                    volumeInputId: 'alice-id___pVolume',
                    broadcast,
                    ...forged,
                });
            }
        }

        assert.equal(room.broadCast.callCount, 0);
        assert.equal(room.sendTo.callCount, 0);
        assert.equal(peer.updatePeerInfo.callCount, 0);
    });

    it('binds peerAudio to the sender volume control and clamps the volume', async () => {
        const { handlers, room, peer } = setup();

        for (const volume of [0.4, 7, -1]) {
            await handlers.cmd({
                type: 'peerAudio',
                peer_id: 'alice-id',
                peer_name: 'Alice',
                audioProducerId: 'bob-mic',
                audioConsumerId: 'alice-consumer',
                volumeInputId: 'alice-id___pVolume',
                volume,
                broadcast: false,
            });
        }

        assert.equal(room.sendTo.callCount, 0);
        const relayed = room.broadCast.getCalls().map((call) => call.args[2]);
        assert.deepEqual(
            relayed.map((data) => data.volume),
            [0.4, 1, 0]
        );
        assert.deepEqual(relayed[0], {
            type: 'peerAudio',
            peer_id: 'bob-id',
            peer_name: 'Bob',
            audioProducerId: 'bob-mic',
            volumeInputId: 'bob-id___pVolume',
            volume: 0.4,
            broadcast: true,
        });
        assert.deepEqual(
            peer.updatePeerInfo.getCalls().map((call) => call.args[0].volume),
            [40, 100, 0]
        );
    });

    for (const type of ['privacy', 'roomEmoji']) {
        it(`binds ${type} to the sender and broadcasts it`, async () => {
            const { handlers, room } = setup();

            await handlers.cmd({ type, peer_id: 'alice-id', peer_name: 'Alice', active: true, broadcast: false });

            assert.equal(room.sendTo.callCount, 0);
            const data = room.broadCast.firstCall.args[2];
            assert.equal(data.peer_id, 'bob-id');
            assert.equal(data.peer_name, 'Bob');
            assert.equal(data.active, true);
        });
    }

    it('binds the transcriptionAll invitation to the sender', async () => {
        const { handlers, room } = setup();

        await handlers.cmd({
            type: 'transcriptionAll',
            data: { peer_id: 'alice-id', peer_name: 'Alice', transcriptionLanguageIndex: 3 },
            broadcast: true,
        });

        const { data } = room.broadCast.firstCall.args[2];
        assert.equal(data.peer_id, 'bob-id');
        assert.equal(data.peer_name, 'Bob');
        assert.equal(data.transcriptionLanguageIndex, 3);
    });

    it('binds the remote control answer to the sender', async () => {
        const { handlers, room } = setup();

        await handlers.cmd({ type: 'remoteControlKO', peer_id: 'carol-id', from_peer_name: 'Alice', data: 'no' });

        const [target, , data] = room.sendTo.firstCall.args;
        assert.equal(target, 'carol-id');
        assert.equal(data.from_peer_id, 'bob-id');
        assert.equal(data.from_peer_name, 'Bob');
    });

    for (const type of ['geoLocation', 'geoLocationOK', 'geoLocationKO']) {
        it(`binds ${type} identity to the sending socket`, async () => {
            const { handlers, room } = setup();

            await handlers.cmd({
                type,
                from_peer_name: 'Alice',
                from_peer_id: 'alice-id',
                peer_id: 'carol-id',
                broadcast: true,
            });

            assert.equal(room.broadCast.callCount, 0);
            assert.equal(room.sendTo.callCount, 1);
            const [target, action, data] = room.sendTo.firstCall.args;
            assert.equal(target, 'carol-id');
            assert.equal(action, 'cmd');
            assert.equal(data.from_peer_id, 'bob-id');
            assert.equal(data.from_peer_name, 'Bob');
        });
    }

    it('drops geolocation messages addressed to the sender', async () => {
        const { handlers, room } = setup();

        await handlers.cmd({ type: 'geoLocation', peer_id: 'bob-id' });

        assert.equal(room.sendTo.callCount, 0);
        assert.equal(room.broadCast.callCount, 0);
    });

    for (const geoLocationMode of ['precise', 'country']) {
        it(`drops geolocation requests from guests (${geoLocationMode})`, async () => {
            const { handlers, room, geoLocationRequests } = setup({ isPresenter: false, geoLocationMode });

            await handlers.cmd({ type: 'geoLocation', peer_id: 'carol-id' });

            assert.equal(room.sendTo.callCount, 0);
            assert.equal(geoLocationRequests.requests.size, 0);
        });
    }

    it('sends only the country in country mode, never the position sent by the client', async () => {
        const { handlers, room, geoLocationRequests } = setup({ isPresenter: false, geoLocationMode: 'country' });
        geoLocationRequests.add('room-1', 'alice-id', 'bob-id');
        const reply = { type: 'geoLocationOK', peer_id: 'alice-id', data: { latitude: 40.4, longitude: -3.7 } };

        await handlers.cmd({ ...reply });

        const [target, , data] = room.sendTo.firstCall.args;
        assert.equal(target, 'alice-id');
        assert.deepEqual(data.data, { country_code: 'ES', country_name: 'Spain' });

        // One request, one answer
        await handlers.cmd({ ...reply });
        assert.equal(room.sendTo.callCount, 1);
    });

    it('drops a country nobody asked for', async () => {
        const { handlers, room, geoLocationRequests } = setup({ geoLocationMode: 'country' });
        geoLocationRequests.add('room-1', 'alice-id', 'bob-id');

        await handlers.cmd({ type: 'geoLocationOK', peer_id: 'carol-id' });

        assert.equal(room.sendTo.callCount, 0);
    });

    it('answers the second request after the first popup was replaced', async () => {
        const { handlers, room, geoLocationRequests } = setup({ geoLocationMode: 'country' });
        geoLocationRequests.add('room-1', 'alice-id', 'bob-id');
        geoLocationRequests.add('room-1', 'alice-id', 'bob-id');

        await handlers.cmd({ type: 'geoLocationKO', peer_id: 'alice-id', data: 'declined' });
        await handlers.cmd({ type: 'geoLocationOK', peer_id: 'alice-id' });

        assert.deepEqual(
            room.sendTo.getCalls().map((call) => call.args[2].type),
            ['geoLocationKO', 'geoLocationOK']
        );
    });
});
