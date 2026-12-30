'use strict';

require('should');
const sinon = require('sinon');
const { EventEmitter } = require('events');

const Room = require('../app/src/Room');
const Peer = require('../app/src/Peer');
const { FeaturePolicy } = require('../app/src/FeaturePolicy');

describe('test-Room', () => {
    describe('lobby peers', () => {
        const makeRoom = () => {
            const room = Object.create(Room.prototype);
            room.peers = new Map([
                ['sender', { peer_lobby: false }],
                ['member', { peer_lobby: false }],
                ['waiting', { peer_lobby: true }],
            ]);
            room.sent = [];
            room.send = (peer_id, action, data) => room.sent.push({ peer_id, action, data });
            return room;
        };

        it('does not deliver broadcasts or room-wide events to peers waiting in the lobby', () => {
            const room = makeRoom();
            room.broadCast('sender', 'message', {});
            room.sendToAll('breakoutRoomHelp', {});
            room.sent.map((s) => s.peer_id).should.deepEqual(['member', 'sender', 'member']);
        });

        it('still delivers targeted messages to a lobby peer', () => {
            const room = makeRoom();
            room.sendTo('waiting', 'roomLobby', {});
            room.sent.map((s) => s.peer_id).should.deepEqual(['waiting']);
        });
    });

    it('never sends the login of a peer to the room', () => {
        for (const peer_hand of [false, true]) {
            const peer = new Peer('member', { peer_info: { peer_name: 'Alice', peer_hand } });
            peer.authUser = 'alice@example.com';
            peer.isOidcUser = true;
            const room = Object.create(Room.prototype);
            room.canSeeRaisedHand = () => false;
            const sent = JSON.stringify(room.getPeerForViewer('guest', 'member', peer));
            sent.should.containEql('Alice');
            sent.should.not.match(/alice@example\.com|authUser|isOidcUser/);
        }
    });

    describe('raised hands', () => {
        const makeRoom = (broadcasting) => {
            const makePeer = (peer_presenter, peer_hand = false) => ({
                peer_presenter,
                peer_hand,
                peer_info: { peer_presenter, peer_hand },
                producers: new Map([['p', { id: 'p', appData: { mediaType: 'audioType' } }]]),
            });
            const room = Object.create(Room.prototype);
            room._isBroadcasting = broadcasting;
            room.videoDrawingPermissions = new Map();
            room.peers = new Map([
                ['guest', makePeer(false, true)],
                ['host', makePeer(true)],
                ['other', makePeer(false)],
            ]);
            room.sent = [];
            room.send = (peer_id, action, data) => room.sent.push({ peer_id, data });
            return room;
        };
        const handInProducers = (room, viewer) =>
            room.getProducerListForPeer(viewer).find((p) => p.producer_socket_id === 'guest').peer_info.peer_hand;

        it('notifies everyone in a standard meeting', () => {
            const room = makeRoom(false);
            room.broadCastRaisedHand('guest', 'updatePeerInfo', {});
            room.sent.map((s) => s.peer_id).should.deepEqual(['host', 'other']);
            handInProducers(room, 'other').should.be.true();
        });

        it('notifies only presenters in broadcast mode', () => {
            const room = makeRoom(true);
            room.broadCastRaisedHand('guest', 'updatePeerInfo', {});
            room.sent.map((s) => s.peer_id).should.deepEqual(['host']);
        });

        it('masks the hand from other guests in broadcast mode snapshots', () => {
            const room = makeRoom(true);
            const handFor = (viewer) => {
                const { peer_hand, peer_info } = room.getPeerForViewer(viewer, 'guest', room.peers.get('guest'));
                return [peer_hand, peer_info.peer_hand];
            };
            handFor('host').should.deepEqual([true, true]);
            handFor('guest').should.deepEqual([true, true]);
            handFor('other').should.deepEqual([false, false]);
            handFor('not-in-room').should.deepEqual([false, false]);
            handInProducers(room, 'other').should.be.false();
            handInProducers(room, 'host').should.be.true();

            room.broadCastPeerInfo('guest', 'setVideoOff', (peer_info) => peer_info.peer_hand);
            room.sent.should.deepEqual([
                { peer_id: 'host', data: true },
                { peer_id: 'other', data: false },
            ]);
            room.peers.get('guest').peer_info.peer_hand.should.be.true();
        });
    });

    describe('broadcast participants', () => {
        const makeRoom = (broadcasting) => {
            const makePeer = (peer_id, peer_presenter, peer_recording = false) => [
                peer_id,
                { peer_presenter, peer_info: { peer_id, peer_name: peer_id, peer_presenter, peer_recording } },
            ];
            const room = Object.create(Room.prototype);
            Object.assign(room, {
                _isBroadcasting: broadcasting,
                featurePolicy: new FeaturePolicy({}, {}),
                rtmpStreaming: {},
                ipCameras: {},
                getServerRecordingState: () => null,
                thereIsPolls: () => false,
                getShareMediaData: () => ({}),
                getTimeLimit: () => null,
            });
            room.peers = new Map([
                makePeer('host', true),
                makePeer('cohost', true),
                makePeer('guest', false),
                makePeer('other', false, true),
            ]);
            return room;
        };
        const visibleTo = (room, viewer) => JSON.parse(room.toJson(viewer).peers).map(([id]) => id);

        it('shows everyone to everyone in a standard meeting', () => {
            visibleTo(makeRoom(false), 'guest').should.deepEqual(['host', 'cohost', 'guest', 'other']);
        });

        it('shows guests only the presenters and themselves, with the whole room count', () => {
            const room = makeRoom(true);
            visibleTo(room, 'host').should.deepEqual(['host', 'cohost', 'guest', 'other']);
            visibleTo(room, 'guest').should.deepEqual(['host', 'cohost', 'guest']);

            const json = room.toJson('guest');
            json.peersCount.should.equal(4);
            json.chatRecipientsCount.should.equal(3);
            // The lobby accept snapshot is built while the viewer is still flagged as waiting
            room.peers.get('guest').peer_lobby = true;
            room.toJson('guest').chatRecipientsCount.should.equal(3);
            json.recordingPeers.map(({ peer_id }) => peer_id).should.deepEqual(['other']);
        });

        it('limits only the guests of a broadcast', () => {
            makeRoom(true).isBroadcastGuest('guest').should.be.true();
            makeRoom(true).isBroadcastGuest('cohost').should.be.false();
            makeRoom(false).isBroadcastGuest('guest').should.be.false();
        });

        it('follows role changes', () => {
            const room = makeRoom(true);
            room.peers.get('other').peer_presenter = true;
            visibleTo(room, 'guest').should.containEql('other');
            room.peers.get('guest').peer_presenter = true;
            room.peers.get('other').peer_presenter = false;
            visibleTo(room, 'guest').should.containEql('other');
        });
    });

    describe('breakout room display names', () => {
        const makeRoom = () => {
            const room = Object.create(Room.prototype);
            room._displayName = null;
            room._breakoutRoomNames = new Map();
            return room;
        };

        it('normalizes names: trims, strips control characters and caps the length', () => {
            Room.normalizeDisplayName('  Living Room  ').should.equal('Living Room');
            Room.normalizeDisplayName('Living\nRoom\u0000').should.equal('Living Room');
            Room.normalizeDisplayName('x'.repeat(50)).should.equal('x'.repeat(30));
            (Room.normalizeDisplayName('   ') === null).should.be.true();
            (Room.normalizeDisplayName(42) === null).should.be.true();
        });

        it('stores, renames and clears breakout room names on the main room', () => {
            const room = makeRoom();
            room.setBreakoutRoomName('main_breakout_1', 'Living Room').should.equal('Living Room');
            room.getBreakoutRoomName('main_breakout_1').should.equal('Living Room');
            room.setBreakoutRoomName('main_breakout_1', 'Kitchen');
            room.getBreakoutRoomName('main_breakout_1').should.equal('Kitchen');
            room.setBreakoutRoomName('main_breakout_1', '');
            (room.getBreakoutRoomName('main_breakout_1') === null).should.be.true();
        });

        it('caps the number of stored breakout room names', () => {
            const room = makeRoom();
            for (let i = 0; i < 150; i++) room.setBreakoutRoomName(`main_breakout_${i}`, `Room ${i}`);
            room._breakoutRoomNames.size.should.equal(100);
            room.setBreakoutRoomName('main_breakout_0', 'Renamed').should.equal('Renamed');
        });

        it('keeps its own display name', () => {
            const room = makeRoom();
            (room.getDisplayName() === null).should.be.true();
            room.setDisplayName(' Living Room ');
            room.getDisplayName().should.equal('Living Room');
        });
    });

    describe('room time limit', () => {
        const makeRoom = () => {
            const room = Object.create(Room.prototype);
            room.id = 'room-id';
            room.peers = new Map([
                ['peer-1', {}],
                ['peer-2', {}],
            ]);
            room._timeLimit = null;
            room.sent = [];
            room.disconnected = [];
            room.send = (peer_id, action, data) => room.sent.push({ peer_id, action, data });
            room.io = { in: (peer_id) => ({ disconnectSockets: () => room.disconnected.push(peer_id) }) };
            return room;
        };

        let clock;
        beforeEach(() => {
            clock = sinon.useFakeTimers({ now: 1000000 });
        });
        afterEach(() => clock.restore());

        it('parses only valid HH:MM:SS durations', () => {
            Room.parseDuration('00:00:30').should.equal(30000);
            Room.parseDuration('01:02:03').should.equal(3723000);
            Room.parseDuration('99:59:59').should.equal(359999000);
            Room.parseDuration('00:00:00').should.equal(0);
            Room.parseDuration('00:60:00').should.equal(0);
            Room.parseDuration('00:00:60').should.equal(0);
            Room.parseDuration('1:00:00').should.equal(0);
            Room.parseDuration('unlimited').should.equal(0);
            Room.parseDuration(undefined).should.equal(0);
            Room.parseDuration(3600).should.equal(0);
        });

        it('starts once, reports the remaining time and ignores later requests', () => {
            const room = makeRoom();
            (room.getTimeLimit() === null).should.equal(true);

            room.startTimeLimit('00:10:00').should.equal(true);
            clock.tick(60000);
            room.getTimeLimit().should.eql({ durationMs: 600000, remainingMs: 540000, reached: false });

            // A later presenter cannot shorten or extend it
            room.startTimeLimit('00:00:05').should.equal(false);
            room.getTimeLimit().remainingMs.should.equal(540000);
        });

        it('notifies everyone when the time is up and disconnects remaining peers after the grace period', () => {
            const room = makeRoom();
            room.startTimeLimit('00:00:30');

            clock.tick(29999);
            room.isTimeLimitReached().should.equal(false);
            room.sent.length.should.equal(0);

            clock.tick(1);
            room.isTimeLimitReached().should.equal(true);
            room.getTimeLimit().remainingMs.should.equal(0);
            room.sent.should.eql([
                { peer_id: 'peer-1', action: 'roomTimeLimit', data: { action: 'end' } },
                { peer_id: 'peer-2', action: 'roomTimeLimit', data: { action: 'end' } },
            ]);

            room.peers.delete('peer-1'); // left on its own
            clock.tick(15000);
            room.disconnected.should.eql(['peer-2']);
        });

        it('clears the timers when the room closes', () => {
            const room = makeRoom();
            room.startTimeLimit('00:00:30');
            room.clearTimeLimit();
            clock.tick(60000);
            (room.getTimeLimit() === null).should.equal(true);
            room.sent.length.should.equal(0);
            room.disconnected.length.should.equal(0);
        });
    });
    it('clears screen annotations when a producer closes because its transport closed', async () => {
        const room = Object.create(Room.prototype);
        room.videoTextAnnotations = new Map([['producer-id', new Map([['a', {}]])]]);
        room.videoDrawingAnnotations = new Map([['producer-id', new Map([['d', {}]])]]);
        room.videoDrawingPermissions = new Map([['producer-id', false]]);
        room.peers = new Map();
        room.broadCast = () => {};

        const observer = new EventEmitter();
        const producer = { id: 'producer-id', paused: false, appData: {}, observer };
        const peer = {
            peer_name: 'Peer',
            peer_info: {},
            hasTransport: () => true,
            getTransport: () => ({ iceState: 'connected', dtlsState: 'connected' }),
            createProducer: async () => producer,
        };
        room.peers.set('socket-id', peer);

        (await room.produce('socket-id', 'transport-id', { codecs: [] }, 'video', 'screenType')).should.equal(
            'producer-id'
        );

        observer.emit('close');

        room.videoTextAnnotations.has('producer-id').should.equal(false);
        room.videoDrawingAnnotations.has('producer-id').should.equal(false);
        room.videoDrawingPermissions.has('producer-id').should.equal(false);
    });

    it('persists presenter-only screen annotation moderation', () => {
        const room = Object.create(Room.prototype);
        room._moderator = { screen_annotations_cant_draw: false };

        room.updateRoomModerator({ type: 'screen_annotations_cant_draw', status: true });

        room._moderator.screen_annotations_cant_draw.should.equal(true);
    });

    it('persists the start-without-noise-suppression moderation for late joiners', () => {
        const room = Object.create(Room.prototype);
        room._moderator = { noise_suppression_start_off: false };

        room.updateRoomModerator({ type: 'noise_suppression_start_off', status: true });

        room._moderator.noise_suppression_start_off.should.equal(true);
    });

    it('includes persistent annotations with an existing screen producer', () => {
        const room = Object.create(Room.prototype);
        const textAnnotation = {
            type: 'text',
            action: 'create',
            producerId: 'screen-producer-id',
            annotationId: 'annotation-id',
            text: 'Review this\nmultiline note',
            x: 0.25,
            y: 0.5,
            color: '#ffeb3b',
            fontSize: 24,
            bold: true,
            italic: true,
            boxWidth: 0.5,
            underline: true,
            strikethrough: true,
            textAlign: 'center',
            backgroundColor: '#1a237e',
            rotation: 15,
        };
        const drawingAnnotation = {
            type: 'annotation',
            action: 'create',
            producerId: 'screen-producer-id',
            annotationId: 'drawing-id',
            drawerId: 'drawer-id',
            tool: 'circle',
            color: '#ff0000',
            width: 0.004,
            points: [
                { x: 0.25, y: 0.5 },
                { x: 0.4, y: 0.5 },
            ],
        };
        room.videoTextAnnotations = new Map([
            ['screen-producer-id', new Map([[textAnnotation.annotationId, textAnnotation]])],
        ]);
        room.videoDrawingAnnotations = new Map([
            ['screen-producer-id', new Map([[drawingAnnotation.annotationId, drawingAnnotation]])],
        ]);
        room.videoDrawingPermissions = new Map([['screen-producer-id', false]]);
        room.peers = new Map([
            [
                'screen-owner-id',
                {
                    peer_name: 'Owner',
                    peer_info: { peer_id: 'screen-owner-id' },
                    producers: new Map([
                        ['screen-producer-id', { id: 'screen-producer-id', appData: { mediaType: 'screenType' } }],
                    ]),
                },
            ],
            ['joining-peer-id', { producers: new Map() }],
        ]);

        const producers = room.getProducerListForPeer('joining-peer-id');

        producers.should.have.length(1);
        producers[0].text_annotations.should.deepEqual([textAnnotation]);
        producers[0].drawing_annotations.should.deepEqual([drawingAnnotation]);
        producers[0].annotations_allowed.should.equal(false);
        room.clearVideoDrawingAnnotations('screen-producer-id');
        room.videoDrawingPermissions.size.should.equal(0);
        room.getProducerListForPeer('joining-peer-id')[0].annotations_allowed.should.equal(true);
    });

    it('recognizes only active screenType producers as screen shares', () => {
        const room = Object.create(Room.prototype);
        const producer = { appData: { mediaType: 'screenType' } };

        room.getProducerById = () => producer;
        room.isScreenProducer('screen-producer-id').should.equal(true);

        producer.appData.mediaType = 'videoType';
        room.isScreenProducer('video-producer-id').should.equal(false);

        room.getProducerById = () => null;
        room.isScreenProducer('missing-producer-id').should.equal(false);
    });

    it('classifies a stale producer without asking the router to consume it', async () => {
        const room = Object.create(Room.prototype);
        let canConsumeCalled = false;

        room.peers = new Map([
            [
                'consumer-peer-id',
                {
                    peer_name: 'Consumer',
                    getProducer: () => undefined,
                },
            ],
        ]);
        room.router = {
            canConsume: () => {
                canConsumeCalled = true;
                return false;
            },
        };

        let consumeError;
        try {
            await room.consume('consumer-peer-id', 'transport-id', 'stale-producer-id', {}, 'audioType');
        } catch (error) {
            consumeError = error;
        }

        consumeError.should.have.property('code', 'PRODUCER_NOT_FOUND');
        consumeError.should.have.property('retryable', false);
        canConsumeCalled.should.equal(false);
    });

    it('preserves the transient classification for a stale consumer transport', async () => {
        const room = Object.create(Room.prototype);
        const transportError = new Error('Consumer transport with ID stale-transport-id not found');
        transportError.code = 'CONSUMER_TRANSPORT_NOT_FOUND';
        transportError.transient = true;
        transportError.retryable = false;
        const peer = {
            peer_name: 'Consumer',
            getProducer: () => ({ id: 'producer-id' }),
            createConsumer: async () => {
                throw transportError;
            },
        };

        room.peers = new Map([['consumer-peer-id', peer]]);
        room.router = { canConsume: () => true };

        let consumeError;
        try {
            await room.consume('consumer-peer-id', 'stale-transport-id', 'producer-id', {}, 'audioType');
        } catch (error) {
            consumeError = error;
        }

        consumeError.should.have.property('code', 'CONSUMER_TRANSPORT_NOT_FOUND');
        consumeError.should.have.property('transient', true);
        consumeError.should.have.property('retryable', false);
    });

    it('removes and reports a data consumer when its data producer closes', async () => {
        const room = Object.create(Room.prototype);
        const dataConsumer = Object.assign(new EventEmitter(), {
            id: 'data-consumer-id',
            label: 'chat',
        });
        let removedConsumerId;
        let notification;
        const peer = {
            peer_name: 'Consumer',
            createDataConsumer: async () => ({
                dataConsumer,
                params: { id: dataConsumer.id },
            }),
            removeDataConsumer: (id) => {
                removedConsumerId = id;
            },
            getTransport: () => ({ iceState: 'connected', dtlsState: 'connected' }),
        };

        room.peers = new Map([['consumer-peer-id', peer]]);
        room.send = (socketId, action, data) => {
            notification = { socketId, action, data };
        };

        await room.consumeData('consumer-peer-id', 'transport-id', 'data-producer-id');
        dataConsumer.emit('dataproducerclose');

        removedConsumerId.should.equal(dataConsumer.id);
        notification.should.deepEqual({
            socketId: 'consumer-peer-id',
            action: 'dataConsumerClosed',
            data: { dataConsumer_id: dataConsumer.id },
        });
    });

    it('does not become ready until its router has been created', async () => {
        const room = Object.create(Room.prototype);
        let resolveRouter;
        const router = { observer: new EventEmitter() };
        room.worker = {
            createRouter: () =>
                new Promise((resolve) => {
                    resolveRouter = resolve;
                }),
        };
        room.routerSettings = { mediaCodecs: [] };
        room.audioLevelObserverEnabled = false;
        room.activeSpeakerObserverEnabled = false;
        room.id = 'room-id';
        room.routerReady = room.createTheRouter();

        let ready = false;
        const readiness = room.ready().then(() => {
            ready = true;
        });
        await Promise.resolve();
        ready.should.equal(false);

        resolveRouter(router);
        await readiness;
        ready.should.equal(true);
        room.router.should.equal(router);
    });

    it('passes bitrate limits at creation and cleans up a transport through its observer', async () => {
        const room = Object.create(Room.prototype);
        let transportOptions;
        let removedTransportId;
        let notification;
        const transport = Object.assign(new EventEmitter(), {
            id: 'transport-id',
            type: 'webrtc',
            closed: false,
            iceParameters: {},
            iceCandidates: [],
            dtlsParameters: {},
            sctpParameters: {},
            observer: new EventEmitter(),
        });
        const peer = {
            peer_name: 'Peer',
            addTransport: () => {},
            delTransport: (id) => {
                removedTransportId = id;
            },
        };
        room.router = {
            createWebRtcTransport: async (options) => {
                transportOptions = options;
                return transport;
            },
        };
        room.peers = new Map([['peer-id', peer]]);
        room.webRtcServerActive = false;
        room.webRtcTransport = {
            listenInfos: [{ protocol: 'udp', ip: '127.0.0.1' }],
            initialAvailableOutgoingBitrate: 2500000,
            minimumAvailableOutgoingBitrate: 1000000,
            maxIncomingBitrate: 3000000,
        };
        room.send = (socketId, action, data) => {
            notification = { socketId, action, data };
        };

        await room.createWebRtcTransport('peer-id');
        transportOptions.enableBwe.should.equal(true);
        transportOptions.initialAvailableOutgoingBitrate.should.equal(2500000);
        transportOptions.minOutgoingBitrate.should.equal(1000000);
        transportOptions.maxIncomingBitrate.should.equal(3000000);
        transport.closed = true;
        transport.observer.emit('close');

        removedTransportId.should.equal(transport.id);
        notification.should.deepEqual({
            socketId: 'peer-id',
            action: 'transportClosed',
            data: { transport_id: transport.id },
        });
    });

    it('rejects with WorkerClosedError without logging an error when the mediasoup worker is closed', async () => {
        const room = Object.create(Room.prototype);
        room.router = {
            closed: false,
            createWebRtcTransport: async () => {
                const err = new Error('Channel closed, cannot send request [method:ROUTER_CREATE_WEBRTCTRANSPORT]');
                err.name = 'WorkerClosedError';
                throw err;
            },
        };
        room.peers = new Map([['peer-id', {}]]);
        room.webRtcServerActive = false;
        room.webRtcTransport = { listenInfos: [] };

        const originalError = console.error;
        let errorLogged = false;
        console.error = () => {
            errorLogged = true;
        };
        try {
            await room.createWebRtcTransport('peer-id').should.be.rejectedWith({ name: 'WorkerClosedError' });
        } finally {
            console.error = originalError;
        }
        errorLogged.should.equal(false);
    });
    describe('banned peers', () => {
        const makeRoom = () => {
            const room = Object.create(Room.prototype);
            room.bannedPeers = new Map();
            return room;
        };

        it('bans a replaced UUID when the verified account matches', () => {
            const room = makeRoom();
            room.addBannedPeer('uuid-1', 'Alice');
            room.isBanned('uuid-1').should.equal(true);
            room.isBanned('uuid-2', 'alice').should.equal(true);
            room.isBanned('uuid-2', 'bob').should.equal(false);
            room.isBanned('uuid-2').should.equal(false);
        });

        it('bans anonymous peers by UUID only', () => {
            const room = makeRoom();
            room.addBannedPeer('uuid-1', null);
            room.isBanned('uuid-1', 'alice').should.equal(true);
            room.isBanned('uuid-2', 'alice').should.equal(false);
        });

        it('expires bans after 24 hours', () => {
            const clock = sinon.useFakeTimers({ now: 1000000 });
            try {
                const room = makeRoom();
                room.addBannedPeer('uuid-1', 'alice');
                clock.tick(24 * 60 * 60 * 1000 + 1);
                room.isBanned('uuid-1', 'alice').should.equal(false);
            } finally {
                clock.restore();
            }
        });
    });
});
