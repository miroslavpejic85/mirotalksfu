'use strict';

// npx mocha test-ServerApi.js

require('should');

const sinon = require('sinon');
const proxyquire = require('proxyquire');
const jwt = require('jsonwebtoken');
const ServerApi = require('../app/src/ServerApi');
const config = require('../app/src/config');
const { getJwtKeys } = require('../app/src/JwtSecret');
const { decryptPayload } = require('../app/src/TokenPayload');

describe('test-ServerAPI', () => {
    let serverApi;
    const host = 'example.com';
    const authorization = 'secret-key';
    const apiKeySecret = 'secret-key';
    const timestamp = new Date().toISOString();

    beforeEach(() => {
        // Mocking config values
        sinon.stub(config.api, 'keySecret').value(apiKeySecret);
        serverApi = new ServerApi(host, authorization);
    });

    afterEach(() => {
        sinon.restore();
    });

    describe('isAuthorized', () => {
        it('should return true when authorization matches the api key secret', () => {
            serverApi.isAuthorized().should.be.true();
        });

        it('should return false when authorization does not match the api key secret', () => {
            serverApi = new ServerApi(host, 'wrong-key');
            serverApi.isAuthorized().should.be.false();
        });

        it('should refuse the published default secret, also when it matches', () => {
            const publishedDefault = 'mirotalksfu_default_secret';
            sinon.restore();
            sinon.stub(config.api, 'keySecret').value(publishedDefault);
            serverApi = new ServerApi(host, publishedDefault);
            serverApi.isAuthorized().should.be.false();
            serverApi.getUnauthorizedError().should.match(/API_KEY_SECRET/);
        });

        it('should refuse every request when the secret is not set', () => {
            for (const unset of [undefined, '']) {
                sinon.restore();
                sinon.stub(config.api, 'keySecret').value(unset);
                new ServerApi(host, unset).isAuthorized().should.be.false();
            }
        });
    });

    describe('getStats', () => {
        it('should return total number of rooms and users', () => {
            const roomList = new Map([
                [
                    'room1',
                    {
                        peers: new Map([
                            ['peer1', { peer_info: { peer_name: 'John Doe' } }],
                            ['peer2', { peer_info: { peer_name: 'Jane Doe' } }],
                        ]),
                    },
                ],
                [
                    'room2',
                    {
                        peers: new Map([['peer3', { peer_info: { peer_name: 'Sam Smith' } }]]),
                    },
                ],
            ]);

            const result = serverApi.getStats(roomList, timestamp);

            result.should.deepEqual({
                timestamp: timestamp,
                totalRooms: 2,
                totalUsers: 3,
            });
        });

        it('should return 0 users when there are no peers in any room', () => {
            const roomList = new Map([
                ['room1', { peers: new Map() }],
                ['room2', { peers: new Map() }],
            ]);

            const result = serverApi.getStats(roomList, timestamp);

            result.should.deepEqual({
                timestamp: timestamp,
                totalRooms: 2,
                totalUsers: 0,
            });
        });

        it('should return 0 rooms when roomList is empty', () => {
            const roomList = new Map();

            const result = serverApi.getStats(roomList, timestamp);

            result.should.deepEqual({
                timestamp: timestamp,
                totalRooms: 0,
                totalUsers: 0,
            });
        });
    });

    describe('getActiveRooms', () => {
        it('returns the breakout room display name when one is set', () => {
            const roomList = new Map([
                ['main', { peers: new Map([['p1', {}]]), getDisplayName: () => null }],
                ['main_breakout_1', { peers: new Map([['p2', {}]]), getDisplayName: () => 'Living Room' }],
            ]);

            serverApi.getActiveRooms(roomList).should.deepEqual([
                { id: 'main', peers: 1, join: `https://${host}/join/main` },
                {
                    id: 'main_breakout_1',
                    name: 'Living Room',
                    peers: 1,
                    join: `https://${host}/join/main_breakout_1`,
                },
            ]);
        });

        it('returns a join link that keeps the room name intact', () => {
            const rooms = ['Q&A', 'team #3', 'x?y', 'a/b', 'abc%', 'café', 'room\uD800'];
            const roomList = new Map(rooms.map((id) => [id, { peers: new Map([['p', {}]]) }]));

            const result = serverApi.getActiveRooms(roomList);

            result.map((room) => room.id).should.deepEqual(rooms);
            result.forEach((room) => {
                const url = new URL(room.join);
                url.hash.should.equal('');
                // The client reads /join/<id> as-is and ?room= decoded
                const joined = url.searchParams.get('room') ?? url.pathname.slice('/join/'.length);
                joined.should.equal(room.id.toWellFormed());
            });
            result[0].join.should.equal(`https://${host}/join/Q&A`);
            result[1].join.should.equal(`https://${host}/join/?room=team%20%233`);
        });
    });

    describe('getMeetings', () => {
        it('should return formatted meetings with peer information', () => {
            const roomList = new Map([
                [
                    'room1',
                    {
                        peers: new Map([
                            [
                                'peer1',
                                {
                                    peer_info: {
                                        peer_name: 'John Doe',
                                        peer_presenter: true,
                                        peer_video: true,
                                        peer_audio: true,
                                        peer_screen: false,
                                        peer_hand: false,
                                        os_name: 'Windows',
                                        os_version: '10',
                                        browser_name: 'Chrome',
                                        browser_version: '100',
                                    },
                                },
                            ],
                        ]),
                    },
                ],
            ]);

            const result = serverApi.getMeetings(roomList);
            result.should.deepEqual([
                {
                    roomId: 'room1',
                    peers: [
                        {
                            id: 'peer1',
                            name: 'John Doe',
                            presenter: true,
                            video: true,
                            audio: true,
                            screen: false,
                            hand: false,
                            lobby: false,
                            os: 'Windows 10',
                            browser: 'Chrome 100',
                        },
                    ],
                },
            ]);
        });

        it('should handle rooms with no peers', () => {
            const roomList = new Map([['room1', { peers: new Map() }]]);
            const result = serverApi.getMeetings(roomList);
            result.should.deepEqual([{ roomId: 'room1', peers: [] }]);
        });
    });

    describe('getMeetingURL', () => {
        it('should return a meeting URL with a generated UUID', () => {
            const uuidV4Stub = sinon.stub().returns('12345');
            const ServerApi = proxyquire('../app/src/ServerApi', {
                uuid: { v4: uuidV4Stub },
            });

            serverApi = new ServerApi(host, authorization);

            const result = serverApi.getMeetingURL();
            result.should.equal('https://example.com/join/12345');
        });
    });

    describe('getJoinURL', () => {
        it('should return a valid join URL with the given data', () => {
            const data = {
                room: 'room1',
                roomPassword: 'password123',
                name: 'John Doe',
                avatar: 'test.jpg',
                audio: true,
                video: false,
                screen: false,
                chat: false,
                hide: false,
                notify: false,
                duration: '00:30:00',
                token: { username: 'user', password: 'pass', presenter: true, expire: '1h' },
            };

            const tokenStub = sinon.stub(serverApi, 'getToken').returns('testToken');

            const result = serverApi.getJoinURL(data);
            result.should.equal(
                'https://example.com/join?room=room1&roomPassword=password123&name=John%20Doe&avatar=test.jpg&audio=true&video=false&screen=false&chat=false&hide=false&notify=false&duration=00:30:00&token=testToken'
            );

            tokenStub.restore();
        });

        it('should add noiseSuppression only when provided', () => {
            const ServerApi = proxyquire('../app/src/ServerApi', {
                uuid: { v4: sinon.stub().returns('room1') },
            });
            serverApi = new ServerApi(host, authorization);

            serverApi
                .getJoinURL({ room: 'room1', noiseSuppression: false })
                .should.containEql('&noiseSuppression=false');
            serverApi.getJoinURL({ room: 'room1', noiseSuppression: '1' }).should.containEql('&noiseSuppression=1');
            serverApi.getJoinURL({ room: 'room1' }).should.not.containEql('noiseSuppression');
        });

        it('should encode the room name and password so the join URL keeps them and the other params', () => {
            sinon.stub(serverApi, 'getToken').returns('testToken');

            for (const value of ['Q&A', 'team #3', 'a+b', 'abc%']) {
                const params = new URL(
                    serverApi.getJoinURL({ room: value, roomPassword: value, name: 'Bob', audio: true, token: {} })
                ).searchParams;
                params.get('room').should.equal(value);
                params.get('roomPassword').should.equal(value);
                params.get('name').should.equal('Bob');
                params.get('audio').should.equal('true');
                params.get('token').should.equal('testToken');
            }
        });

        it('should use default values when data is not provided', () => {
            const randomStub = sinon.stub().returns('123456');
            const uuidV4Stub = sinon.stub().returns('room1');
            const ServerApi = proxyquire('../app/src/ServerApi', {
                uuid: { v4: uuidV4Stub },
            });

            serverApi = new ServerApi(host, authorization);
            sinon.stub(serverApi, 'getRandomNumber').callsFake(randomStub);

            const result = serverApi.getJoinURL({});
            result.should.equal(
                'https://example.com/join?room=room1&roomPassword=false&name=User-123456&avatar=false&audio=false&video=false&screen=false&chat=false&hide=false&notify=false&duration=unlimited'
            );
        });
    });

    describe('getToken', () => {
        it('should return an encrypted JWT token', () => {
            const jwtSecret = 'test-jwt-secret-0123456789-abcdefghijkl';
            const jwtKey = getJwtKeys(jwtSecret).auth;
            const ServerApi = proxyquire('../app/src/ServerApi', {
                './config': {
                    api: { keySecret: apiKeySecret },
                    security: { jwt: { key: jwtSecret, exp: '1h' } },
                    '@noCallThru': true,
                },
            });
            serverApi = new ServerApi(host, authorization);
            const tokenData = { username: 'user', password: 'pass', presenter: true, expire: '1h' };
            const signStub = sinon.stub(jwt, 'sign').returns('jwtToken');

            const result = serverApi.getToken(tokenData);
            result.should.equal('jwtToken');

            signStub.calledOnce.should.be.true();
            const [claims, key, options] = signStub.firstCall.args;
            key.should.equal(jwtKey);
            options.should.eql({ expiresIn: '1h' });
            decryptPayload(claims.data, jwtKey).should.equal(
                JSON.stringify({ username: 'user', password: 'pass', presenter: 'true' })
            );

            signStub.restore();
        });

        it('should return an empty string if no token data is provided', () => {
            const result = serverApi.getToken(null);
            result.should.equal('');
        });
    });

    describe('endMeeting', () => {
        it('should end an existing meeting and return success', () => {
            const removePeerStub = sinon.stub();
            const sendToAllStub = sinon.stub();
            const roomList = new Map([
                [
                    'room1',
                    {
                        getPeers: () =>
                            new Map([
                                ['peer1', {}],
                                ['peer2', {}],
                            ]),
                        removePeer: removePeerStub,
                        sendToAll: sendToAllStub,
                    },
                ],
            ]);

            const result = serverApi.endMeeting(roomList, 'room1');

            result.should.deepEqual({ success: true, message: 'Meeting ended', room: 'room1' });
            sendToAllStub.calledOnce.should.be.true();
            sendToAllStub
                .calledWith('cmd', { type: 'ejectAll', peer_name: 'API', broadcast: true, redirect: '' })
                .should.be.true();
            removePeerStub.calledTwice.should.be.true();
            roomList.has('room1').should.be.false();
        });

        it('should pass redirect URL to peers when provided', () => {
            const removePeerStub = sinon.stub();
            const sendToAllStub = sinon.stub();
            const roomList = new Map([
                [
                    'room1',
                    {
                        getPeers: () => new Map([['peer1', {}]]),
                        removePeer: removePeerStub,
                        sendToAll: sendToAllStub,
                    },
                ],
            ]);

            const result = serverApi.endMeeting(roomList, 'room1', 'https://example.com/goodbye');

            result.should.deepEqual({ success: true, message: 'Meeting ended', room: 'room1' });
            sendToAllStub
                .calledWith('cmd', {
                    type: 'ejectAll',
                    peer_name: 'API',
                    broadcast: true,
                    redirect: 'https://example.com/goodbye',
                })
                .should.be.true();
            removePeerStub.calledOnce.should.be.true();
            roomList.has('room1').should.be.false();
        });

        it('should use empty redirect when redirect is not provided', () => {
            const sendToAllStub = sinon.stub();
            const roomList = new Map([
                [
                    'room1',
                    {
                        getPeers: () => new Map([['peer1', {}]]),
                        removePeer: sinon.stub(),
                        sendToAll: sendToAllStub,
                    },
                ],
            ]);

            serverApi.endMeeting(roomList, 'room1');

            sendToAllStub
                .calledWith('cmd', { type: 'ejectAll', peer_name: 'API', broadcast: true, redirect: '' })
                .should.be.true();
        });

        it('should return error when room does not exist', () => {
            const roomList = new Map();

            const result = serverApi.endMeeting(roomList, 'nonexistent');

            result.should.deepEqual({ success: false, error: 'Room not found' });
        });

        it('should pass a normalized reason message to peers when provided', () => {
            const sendToAllStub = sinon.stub();
            const roomList = new Map([
                [
                    'room1',
                    {
                        getPeers: () => new Map([['peer1', {}]]),
                        removePeer: sinon.stub(),
                        sendToAll: sendToAllStub,
                    },
                ],
            ]);

            serverApi.endMeeting(roomList, 'room1', '', '  Session\ntime expired  ');

            sendToAllStub
                .calledWith('cmd', {
                    type: 'ejectAll',
                    peer_name: 'API',
                    broadcast: true,
                    redirect: '',
                    message: 'Session time expired',
                })
                .should.be.true();
        });

        it('should omit the reason message when it is empty or not a string', () => {
            for (const message of ['   ', 123, { text: 'x' }, null]) {
                const sendToAllStub = sinon.stub();
                const roomList = new Map([
                    [
                        'room1',
                        {
                            getPeers: () => new Map(),
                            removePeer: sinon.stub(),
                            sendToAll: sendToAllStub,
                        },
                    ],
                ]);

                serverApi.endMeeting(roomList, 'room1', '', message);

                sendToAllStub.firstCall.args[1].should.not.have.property('message');
            }
        });

        it('should cap the reason message length', () => {
            ServerApi.normalizeEjectMessage('a'.repeat(500)).length.should.equal(200);
        });

        it('should handle room with no peers', () => {
            const sendToAllStub = sinon.stub();
            const roomList = new Map([
                [
                    'room1',
                    {
                        getPeers: () => new Map(),
                        removePeer: sinon.stub(),
                        sendToAll: sendToAllStub,
                    },
                ],
            ]);

            const result = serverApi.endMeeting(roomList, 'room1');

            result.should.deepEqual({ success: true, message: 'Meeting ended', room: 'room1' });
            roomList.has('room1').should.be.false();
        });
    });

    describe('participants', () => {
        const createRoom = (peer = {}) => {
            const peers = new Map([['peer1', { peer_info: {}, ...peer }]]);
            return {
                id: 'room1',
                peers,
                getPeer: (id) => peers.get(id),
                sendTo: sinon.stub(),
                ipCameras: { handlePeerAction: sinon.stub() },
            };
        };

        it('should report missing rooms, participants and invalid actions', () => {
            const roomList = new Map([['room1', createRoom()]]);

            serverApi.getMeeting(roomList, 'nope').status.should.equal(404);
            serverApi.removePeer(roomList, 'room1', 'nope').status.should.equal(404);
            serverApi.peerAction(roomList, 'room1', 'peer1', 'eject').status.should.equal(400);
            serverApi.peerAction(roomList, 'room1', 'peer1', 'toString').status.should.equal(400);
        });

        it('should map actions to the notifications the clients handle', () => {
            const room = createRoom();
            const roomList = new Map([['room1', room]]);

            for (const action of ['mute', 'stopVideo', 'stopScreen']) {
                serverApi.peerAction(roomList, 'room1', 'peer1', action).success.should.be.true();
            }

            room.sendTo.args.map(([, , data]) => data.action).should.deepEqual(['mute', 'hide', 'stop']);
        });

        it('should remove a participant, escaping the reason and enforcing the exit', () => {
            const clock = sinon.useFakeTimers();
            const room = createRoom();
            const socket = { room_id: 'room1', disconnect: sinon.stub() };
            const io = { sockets: { sockets: new Map([['peer1', socket]]) } };

            serverApi.removePeer(new Map([['room1', room]]), 'room1', 'peer1', '<b>bye</b>', { io });

            room.sendTo.firstCall.args[2].message.should.equal('&lt;b&gt;bye&lt;/b&gt;');
            socket.disconnect.called.should.be.false();
            clock.runAll();
            socket.disconnect.calledOnceWith(true).should.be.true();
        });

        it('should stop the source of media-only participants and refuse other actions', () => {
            const whip = createRoom({ isWhip: true, isMediaOnly: true });
            const camera = createRoom({ isIpCamera: true, isMediaOnly: true });
            const whipServer = { closeSessionByPeerId: sinon.stub() };

            serverApi.removePeer(new Map([['room1', whip]]), 'room1', 'peer1', '', { whipServer });
            serverApi.removePeer(new Map([['room1', camera]]), 'room1', 'peer1');

            whipServer.closeSessionByPeerId.calledWith('peer1').should.be.true();
            camera.ipCameras.handlePeerAction.calledWith('peer1', 'eject').should.be.true();
            serverApi.peerAction(new Map([['room1', whip]]), 'room1', 'peer1', 'mute').status.should.equal(409);
        });
    });

    describe('getRandomNumber', () => {
        it('should return a random number between 0 and 999999', () => {
            const result = serverApi.getRandomNumber();
            result.should.be.within(0, 999999);
        });
    });
});
