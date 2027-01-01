'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');
const { canBePresenter, isConfiguredPresenter } = require('../app/src/PresenterManager');
const { findHostUser } = require('../app/src/HostUsers');
const { createIdentity } = require('../app/src/AiAccess');
const PeerSession = require('../app/src/PeerSession');
const { BreakoutAccess, getBreakoutMainRoomId } = require('../app/src/BreakoutAccess');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const handlersSource = serverSource.slice(
    serverSource.indexOf("        socket.on('createRoom',"),
    serverSource.indexOf("        socket.on('getRouterRtpCapabilities',")
);
const authorizationSource = serverSource.slice(
    serverSource.indexOf('    async function isRoomAllowedForUser('),
    serverSource.indexOf('    async function getPeerGeoLocation(')
);
const oidcLoginSource = serverSource.slice(
    serverSource.indexOf('function isOidcLoginRequired('),
    serverSource.indexOf('const OIDC_PRESENTER_TOKEN_EXP')
);

describe('Socket.IO join authorization', () => {
    function setup(overrides = {}, roomId = 'room-b') {
        const handlers = {};
        const peers = new Map();
        const room = {
            id: roomId,
            isBanned: () => false,
            getPeers: () => peers,
            getPeersCount: () => peers.size,
            getPeer: (peerId) => peers.get(peerId),
            removePeer: sinon.spy((peerId) => peers.delete(peerId)),
            addPeer: sinon.spy((peer) => peers.set(peer.id, peer)),
            isJoinLocked: () => false,
            isLocked: () => false,
            isLobbyEnabled: () => false,
            isGlobalLobbyEnabled: () => false,
            isTimeLimitReached: () => false,
            startTimeLimit: sinon.stub().returns(false),
            getTimeLimit: () => null,
            broadCast: sinon.spy(),
            getSessionId: () => 'session-id',
            getRoomNotifications: () => ({ mode: { email: 'host@example.com' }, events: { join: true } }),
            toJson: sinon.stub().returns({ id: roomId }),
            aiAccess: { setIdentity: sinon.spy() },
        };
        const hostCfg = {
            protected: false,
            user_auth: true,
            users_from_db: false,
            users: [
                { username: 'alice', password: 'alice-password', displayname: 'Alice', allowed_rooms: ['room-a'] },
                { username: 'bob', allowed_rooms: ['room-b'] },
            ],
            presenters: { list: ['admin'], join_first: false },
            ...overrides,
        };
        const socket = {
            id: 'attacker-socket',
            handshake: { headers: { host: 'localhost:3010' } },
            on: (event, handler) => (handlers[event] = handler),
        };
        const presenters = {};
        const token = { username: 'alice', password: 'alice-password', presenter: 'false' };
        const context = vm.createContext({
            socket,
            hostCfg,
            presenters,
            PeerSession,
            config: {},
            log: { debug() {}, warn() {}, error() {} },
            roomList: new Map([[roomId, room]]),
            Validator: { isValidRoomName: () => true },
            getIpSocket: () => '127.0.0.1',
            checkCreateRoomLimit: () => true,
            roomExists: () => socket.room_id === roomId,
            getRoom: () => room,
            getPeer: () => peers.get(socket.id),
            checkXSS: (data) => data,
            isValidToken: async () => true,
            decodeToken: () => token,
            isAuthPeer: async (username, password) => username === 'alice' && password === 'alice-password',
            getAuthPeer: (username, password) => findHostUser(hostCfg.users, username, password),
            OIDC: { enabled: false, config: { authRequired: false } },
            canBePresenter,
            isConfiguredPresenter,
            isOidcPresenterTokenValid: () => false,
            getOidcTokenUser: () => null,
            createAIIdentity: createIdentity,
            getAIAccessState: () => ({}),
            notifyAIAccessManagers() {},
            isPeerPresenter: () => false,
            breakoutAccess: new BreakoutAccess(),
            getBreakoutMainRoomId,
            Peer: class {
                constructor(peerId, data) {
                    this.id = peerId;
                    this.peer_name = data.peer_info.peer_name;
                    this.peer_info = data.peer_info;
                }
                updatePeerInfo() {}
            },
            getActiveRooms: () => [],
            getRTMPActiveStreams: () => [],
            widget: { alert: { enabled: false }, enabled: false },
            nodemailer: { sendEmailAlert() {}, sendEmailNotifications() {}, sendWaitingAlert: sinon.spy() },
            handleJoinWebHook: sinon.spy(),
            serverRecordingEnabled: true,
            createRecUploadToken: sinon.stub().returns('recording-token'),
            rtmpEnabled: true,
            rtmpCfg: { fromStream: true },
            createRtmpStreamToken: sinon.stub().returns('stream-token'),
            PEER_NAME_CHECK_LIMIT: 20,
            PEER_NAME_CHECK_WINDOW_MS: 60000,
        });
        vm.runInContext(`${oidcLoginSource}\n${authorizationSource}\n${handlersSource}`, context);
        const data = {
            room_id: roomId,
            peer_info: {
                peer_name: 'Alice',
                peer_id: socket.id,
                peer_uuid: 'alice-uuid',
                peer_token: 'signed-alice-token',
                peer_presenter: false,
            },
        };
        return { handlers, room, presenters, token, data, context, socket };
    }

    async function joinExistingRoom(state) {
        const created = sinon.spy();
        await state.handlers.createRoom({ room_id: state.room.id }, created);
        assert.equal(created.firstCall.args[0].error, 'already exists');
        assert.equal(state.socket.room_id, state.room.id);
        const callback = sinon.spy();
        await state.handlers.join(state.data, callback);
        assert.equal(callback.callCount, 1);
        return callback.firstCall.args[0];
    }

    function assertDenied(state, result) {
        assert.equal(result, 'notAllowed');
        assert.equal(state.room.addPeer.callCount, 0);
        assert.equal(state.room.removePeer.callCount, 0);
        assert.equal(Object.keys(state.presenters).length, 0);
        assert.equal(state.room.toJson.callCount, 0);
        assert.equal(state.context.createRecUploadToken.callCount, 0);
        assert.equal(state.context.createRtmpStreamToken.callCount, 0);
        assert.equal(state.context.handleJoinWebHook.callCount, 0);
    }

    for (const flags of [
        { protected: true, user_auth: false },
        { protected: false, user_auth: true },
        { protected: true, user_auth: true },
    ]) {
        it(`denies alice access to room-b with host flags ${JSON.stringify(flags)}`, async () => {
            const state = setup(flags);
            assertDenied(state, await joinExistingRoom(state));
        });
    }

    for (const displayName of ['bob', 'admin']) {
        it(`does not authorize alice using the spoofed display name ${displayName}`, async () => {
            const state = setup();
            state.data.peer_info.peer_name = displayName;
            assertDenied(state, await joinExistingRoom(state));
        });
    }

    it('denies a token presenter before adding the peer or presenter entry', async () => {
        const state = setup();
        state.token.presenter = 'true';
        assertDenied(state, await joinExistingRoom(state));
    });

    it('allows alice in room-a with an unrelated display name', async () => {
        const state = setup({}, 'room-a');
        state.data.peer_info.peer_name = 'Custom display name';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-a');
        // Recording upload tokens are issued per recording (getRecUploadToken), never on join
        assert.equal(result.recUploadToken, undefined);
        assert.equal(state.context.createRecUploadToken.callCount, 0);
        assert.equal(result.rtmpStreamToken, 'stream-token');
        assert.equal(state.room.addPeer.callCount, 1);
    });

    it('authenticates with peer_token but never stores or broadcasts it', async () => {
        const state = setup({}, 'room-a');
        state.token.presenter = 'true';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-a');
        assert.equal(state.room.addPeer.callCount, 1);
        const storedPeer = state.room.addPeer.firstCall.args[0];
        assert.equal(storedPeer.authUser, 'alice');
        assert.equal(Object.values(state.presenters['room-a'])[0].is_presenter, true);
        assert.equal('peer_token' in storedPeer.peer_info, false);
        assert.equal(JSON.stringify([...state.room.getPeers()]).includes('signed-alice-token'), false);
        assert.equal(state.context.handleJoinWebHook.callCount, 1);
        assert.equal('peer_token' in state.context.handleJoinWebHook.firstCall.args[2], false);
    });

    it('replaces a client supplied peer_id with the socket id (participants list XSS)', async () => {
        const state = setup({}, 'room-a');
        state.data.peer_info.peer_id = 'x" onanimationstart="alert(document.domain)" b="';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-a');
        const storedPeer = state.room.addPeer.firstCall.args[0];
        assert.equal(storedPeer.peer_info.peer_id, state.socket.id);
        assert.equal(JSON.stringify([...state.room.getPeers()]).includes('onanimationstart'), false);
    });

    it('announces a lobby guest with the sanitized stored avatar', async () => {
        const state = setup({}, 'room-a');
        state.room.isLobbyEnabled = () => true;
        state.context.Peer = require('../app/src/Peer');
        state.data.peer_info.peer_avatar = 'https://example.com/a.png?x=" onerror="alert(1)';
        assert.equal(await joinExistingRoom(state), 'isLobby');
        const [, event, data] = state.room.broadCast.lastCall.args;
        assert.equal(event, 'roomLobby');
        assert.equal(data.lobby_status, 'waiting');
        assert.equal(data.peer_id, state.socket.id);
        assert.match(data.peer_avatar, /^https:\/\/example\.com\/a\.png\?x=/);
        assert.doesNotMatch(data.peer_avatar, /["<>]/);
        const [payload, notifications] = state.context.nodemailer.sendWaitingAlert.firstCall.args;
        assert.equal(payload.room_id, 'room-a');
        assert.equal(notifications.mode.email, 'host@example.com');
    });

    it('marks a lobby guest as waiting before it is added to the room', async () => {
        const state = setup({}, 'room-a');
        state.room.isLobbyEnabled = () => true;
        state.context.Peer = require('../app/src/Peer');
        state.data.peer_info.peer_lobby = false;
        let lobbyWhenAdded;
        state.room.addPeer = sinon.spy((peer) => (lobbyWhenAdded = peer.peer_lobby));
        state.room.getPeer = () => ({ updatePeerInfo() {} });
        assert.equal(await joinExistingRoom(state), 'isLobby');
        assert.equal(lobbyWhenAdded, true);
    });

    it('never adds a peer whose malformed info makes the join fail', async () => {
        const state = setup({}, 'room-a');
        state.room.isLobbyEnabled = () => true;
        state.data.peer_info.os_name = { toString: 1 };
        await state.handlers.createRoom({ room_id: 'room-a' }, sinon.spy());
        await assert.rejects(state.handlers.join(state.data, sinon.spy()));
        assert.equal(state.room.addPeer.callCount, 0);
    });

    it('accepts a handshake without a Host header', async () => {
        const state = setup({}, 'room-a');
        delete state.socket.handshake.headers.host;
        assert.equal((await joinExistingRoom(state)).id, 'room-a');
    });

    it('does not let the socket change room while its join is being authorized', async () => {
        const state = setup({}, 'room-a');
        state.context.roomList.set('victim', {});
        let authorize;
        state.context.isRoomAllowedForUser = () => new Promise((resolve) => (authorize = resolve));
        await state.handlers.createRoom({ room_id: 'room-a' }, sinon.spy());
        const joining = state.handlers.join(state.data, sinon.spy());
        await new Promise((resolve) => setImmediate(resolve));
        const switched = sinon.spy();
        await state.handlers.createRoom({ room_id: 'victim' }, switched);
        assert.equal(switched.firstCall.args[0].error, 'already in a room');
        authorize(true);
        await joining;
        assert.equal(state.socket.room_id, 'room-a');
        assert.equal('victim' in state.presenters, false);
    });

    it('waits for the asynchronous authorization verdict before admission', async () => {
        const state = setup();
        let resolveAuthorization;
        const verdict = new Promise((resolve) => (resolveAuthorization = resolve));
        const authorize = sinon.stub().returns(verdict);
        state.context.isRoomAllowedForUser = authorize;
        await state.handlers.createRoom({ room_id: state.room.id }, sinon.spy());
        const callback = sinon.spy();
        const joining = state.handlers.join(state.data, callback);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(authorize.callCount, 1);
        assert.equal(authorize.firstCall.args[1], 'alice');
        assert.equal(callback.callCount, 0);
        assert.equal(state.room.addPeer.callCount, 0);
        resolveAuthorization(false);
        await joining;
        assertDenied(state, callback.firstCall.args[0]);
    });

    it('rejects an unauthenticated first presenter without trusting their name', async () => {
        const state = setup({ protected: true, user_auth: false, presenters: { list: ['admin'], join_first: true } });
        state.data.peer_info.peer_name = 'admin';
        state.data.peer_info.peer_token = '';
        assertDenied(state, await joinExistingRoom(state));
    });

    it('admits a guest as a guest, never as presenter, in a protected room the host left', async () => {
        const state = setup({ protected: true, user_auth: false, presenters: { list: [], join_first: true } });
        state.room.getPeers().set('other-guest', { id: 'other-guest', peer_name: 'Other' });
        state.data.peer_info.peer_token = '';
        state.data.peer_info.peer_presenter = true;
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-b');
        assert.equal(Object.keys(state.presenters['room-b']).length, 0);
    });

    it('gives the role back to the host returning to a protected room with only guests', async () => {
        const state = setup(
            { protected: true, user_auth: false, presenters: { list: [], join_first: true } },
            'room-a'
        );
        state.room.getPeers().set('other-guest', { id: 'other-guest', peer_name: 'Other' });
        state.token.presenter = 'true';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-a');
        assert.equal(state.presenters['room-a'][state.socket.id].is_presenter, true);
    });

    for (const [reason, presenters] of [
        ['first in a room without presenter', { list: [], join_first: true }],
        ['listed in PRESENTERS', { list: ['alice'], join_first: false }],
    ]) {
        it(`shows as presenter a token user the server made presenter: ${reason}`, async () => {
            const state = setup({ presenters }, 'room-a');
            state.room.getPeers().set('other', { id: 'other', peer_name: 'Other' });
            state.context.Peer = require('../app/src/Peer');
            await joinExistingRoom(state);
            assert.equal(state.presenters['room-a'][state.socket.id].is_presenter, true);
            assert.equal(state.room.addPeer.firstCall.args[0].peer_info.peer_presenter, true);
        });
    }

    it('keeps a token user without the presenter role a participant while a presenter is in the room', async () => {
        const state = setup({ presenters: { list: [], join_first: true } }, 'room-a');
        state.room.getPeers().set('host', { id: 'host', peer_name: 'Host' });
        state.presenters['room-a'] = { host: { is_presenter: true } };
        state.context.Peer = require('../app/src/Peer');
        await joinExistingRoom(state);
        assert.equal(state.socket.id in state.presenters['room-a'], false);
        assert.equal(state.room.addPeer.firstCall.args[0].peer_info.peer_presenter, false);
    });

    it('preserves tokenless guest access when only host protection is enabled', async () => {
        const state = setup({ protected: true, user_auth: false });
        state.data.peer_info.peer_token = '';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-b');
        assert.equal(state.room.addPeer.callCount, 1);
    });

    it('preserves configured presenter access based on the verified username', async () => {
        const state = setup({ presenters: { list: ['alice'], join_first: false } });
        state.token.presenter = 'true';
        state.data.peer_info.peer_name = 'Custom display name';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-b');
        assert.equal(state.presenters['room-b'][state.socket.id].is_configured_presenter, true);
    });

    it('grants presenter to a tokenless peer that proves a configured OIDC presenter session', async () => {
        const state = setup({ protected: false, user_auth: false, presenters: { list: [], join_first: false } });
        state.data.peer_info.peer_token = '';
        state.data.oidc_presenter_token = 'oidc-proof';
        state.context.isOidcPresenterTokenValid = (token, roomId) => token === 'oidc-proof' && roomId === 'room-b';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-b');
        assert.equal(state.presenters['room-b'][state.socket.id].is_configured_presenter, true);
        assert.equal(state.data.oidc_presenter_token, undefined);
    });

    for (const isAlone of [true, false]) {
        it(`with OIDC gives the first presenter role to a logged-in user, never to a guest (alone: ${isAlone})`, async () => {
            for (const oidcUser of [null, { sub: 'auth0|1' }]) {
                const state = setup({ user_auth: false, presenters: { list: [], join_first: true } });
                if (!isAlone) state.room.getPeers().set('other', { id: 'other', peer_name: 'Other' });
                state.context.OIDC.enabled = true;
                state.context.getOidcTokenUser = () => oidcUser;
                state.data.peer_info.peer_token = '';
                state.data.peer_info.peer_presenter = true;
                assert.equal((await joinExistingRoom(state)).id, 'room-b');
                assert.equal(state.room.addPeer.firstCall.args[0].isOidcUser, Boolean(oidcUser));
                assert.equal(state.socket.id in state.presenters['room-b'], Boolean(oidcUser));
            }
        });
    }

    describe('OIDC login required for all routes (authRequired)', () => {
        function oidcState(token) {
            const state = setup({ protected: false, user_auth: false }, 'room-a');
            state.context.OIDC = { enabled: true, config: { authRequired: true } };
            state.context.getOidcTokenUser = (value, roomId) =>
                value === 'identity-proof' && roomId === 'room-a' ? { sub: 'auth0|1' } : null;
            state.data.peer_info.peer_token = '';
            if (token) state.data.oidc_identity_token = token;
            state.socket.room_id = 'room-a';
            return state;
        }

        async function join(state) {
            const callback = sinon.spy();
            await state.handlers.join(state.data, callback);
            return callback.firstCall.args[0];
        }

        it('refuses a socket without a valid login, even with a valid peer_token', async () => {
            for (const [token, peerToken] of [
                [undefined, ''],
                ['forged', ''],
                [undefined, 'signed-alice-token'],
            ]) {
                const state = oidcState(token);
                state.data.peer_info.peer_token = peerToken;
                assert.equal(await join(state), 'unauthorized');
                assert.equal(state.room.addPeer.callCount, 0);
                assert.equal(state.room.toJson.callCount, 0);
            }
        });

        it('admits a logged-in user', async () => {
            const state = oidcState('identity-proof');
            assert.equal((await join(state)).id, 'room-a');
            assert.equal(state.room.addPeer.callCount, 1);
        });

        it('tells the names in use only to a logged-in user', async () => {
            for (const [token, inUse] of [
                [undefined, false],
                ['identity-proof', true],
            ]) {
                const state = oidcState();
                state.room.getPeers().set('other', { id: 'other', peer_name: 'Alex' });
                const callback = sinon.spy();
                await state.handlers.checkPeerName(
                    { room_id: 'room-a', peer_name: 'Alex', oidc_identity_token: token },
                    callback
                );
                assert.equal(callback.firstCall.args[0].inUse, inUse);
            }
        });
    });

    it('identifies the logged-in user for the AI access, never from the client supplied name', async () => {
        const state = setup({ protected: false, user_auth: false, presenters: { list: [], join_first: false } });
        state.data.peer_info.peer_token = '';
        state.data.oidc_identity_token = 'identity-proof';
        state.context.getOidcTokenUser = (token) => (token === 'identity-proof' ? { sub: 'auth0|1' } : null);
        await joinExistingRoom(state);
        assert.equal(state.data.oidc_identity_token, undefined);
        assert.equal(state.room.aiAccess.setIdentity.firstCall.args[1].sub, 'auth0|1');

        const anonymous = setup({ protected: false, user_auth: false, presenters: { list: [], join_first: false } });
        anonymous.data.peer_info.peer_token = '';
        await joinExistingRoom(anonymous);
        assert.equal(anonymous.room.aiAccess.setIdentity.firstCall.args[1], null);
    });

    it('does not grant presenter when the OIDC presenter proof is invalid', async () => {
        const state = setup({ protected: false, user_auth: false, presenters: { list: [], join_first: false } });
        state.data.peer_info.peer_token = '';
        state.data.oidc_presenter_token = 'forged';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-b');
        assert.equal(state.presenters['room-b'][state.socket.id], undefined);
    });

    for (const [lockFlag, expected] of [
        ['isLocked', 'isLocked'],
        ['isJoinLocked', 'isJoinLocked'],
    ]) {
        it(`rejects a non-presenter before adding the peer when the room is ${lockFlag}`, async () => {
            const state = setup({ protected: false, user_auth: false });
            state.room[lockFlag] = () => true;
            state.context.isSocketUnlocked = () => false;
            state.data.peer_info.peer_token = '';
            assert.equal(await joinExistingRoom(state), expected);
            assert.equal(state.room.addPeer.callCount, 0);
            assert.equal(Object.keys(state.presenters).length, 0);
        });
    }

    it('admits a socket that already proved the room password', async () => {
        const state = setup({ protected: false, user_auth: false });
        state.room.isLocked = () => true;
        state.context.isSocketUnlocked = () => true;
        state.data.peer_info.peer_token = '';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-b');
        assert.equal(state.room.addPeer.callCount, 1);
    });

    it('rejects new peers once the room time limit is reached', async () => {
        const state = setup({ protected: false, user_auth: false });
        state.room.isTimeLimitReached = () => true;
        state.data.peer_info.peer_token = '';
        assert.equal(await joinExistingRoom(state), 'isTimeLimitReached');
        assert.equal(state.room.addPeer.callCount, 0);
    });

    it('lets a presenter start the room time limit and notifies the other peers', async () => {
        const state = setup({ protected: false, user_auth: false, presenters: { list: [], join_first: true } });
        state.data.peer_info.peer_token = '';
        state.data.room_duration = '00:30:00';
        state.room.startTimeLimit = sinon.stub().returns(true);
        state.room.getTimeLimit = () => ({ durationMs: 1800000, remainingMs: 1800000, reached: false });
        await joinExistingRoom(state);
        assert.equal(state.room.startTimeLimit.firstCall.args[0], '00:30:00');
        const [peerId, action, payload] = state.room.broadCast.firstCall.args;
        assert.equal(peerId, state.socket.id);
        assert.equal(action, 'roomTimeLimit');
        assert.deepEqual(JSON.parse(JSON.stringify(payload)), {
            action: 'start',
            durationMs: 1800000,
            remainingMs: 1800000,
            reached: false,
        });
    });

    it('ignores a room time limit requested by a non-presenter', async () => {
        const state = setup({ protected: false, user_auth: false, presenters: { list: [], join_first: false } });
        state.data.peer_info.peer_token = '';
        state.data.room_duration = '00:00:01';
        await joinExistingRoom(state);
        assert.equal(state.room.startTimeLimit.callCount, 0);
        assert.equal(state.room.broadCast.callCount, 0);
    });

    it('ignores a room time limit requested in a breakout room', async () => {
        const state = setup(
            { protected: false, user_auth: false, presenters: { list: [], join_first: true } },
            'room-b_breakout_1'
        );
        state.data.peer_info.peer_token = '';
        state.data.room_duration = '00:10:00';
        state.context.notifyMainRoomBreakoutCountChanged = () => {};
        await joinExistingRoom(state);
        assert.equal(state.room.startTimeLimit.callCount, 0);
    });

    describe('breakout room of a protected main room', () => {
        function breakoutState(mainFlag) {
            const state = setup(
                { protected: false, user_auth: false, presenters: { list: [], join_first: true } },
                'room-b_breakout_1'
            );
            const mainRoom = { isLocked: () => false, isJoinLocked: () => false, isLobbyEnabled: () => false };
            mainRoom[mainFlag] = () => true;
            state.context.roomList.set('room-b', mainRoom);
            state.context.notifyMainRoomBreakoutCountChanged = () => {};
            state.data.peer_info.peer_token = '';
            return { state, mainRoom };
        }

        for (const mainFlag of ['isLocked', 'isJoinLocked', 'isLobbyEnabled']) {
            it(`rejects an outsider without a breakout pass when the main room ${mainFlag}`, async () => {
                const { state } = breakoutState(mainFlag);
                assert.equal(await joinExistingRoom(state), 'isJoinLocked');
                assert.equal(state.room.addPeer.callCount, 0);
            });
        }

        it('rejects a forged breakout pass', async () => {
            const { state } = breakoutState('isLocked');
            state.data.breakout_pass = 'forged';
            assert.equal(await joinExistingRoom(state), 'isJoinLocked');
            assert.equal(state.room.addPeer.callCount, 0);
        });

        it('admits a peer holding a pass issued by the main room presenter', async () => {
            const { state, mainRoom } = breakoutState('isLocked');
            state.data.breakout_pass = state.context.breakoutAccess.issuePass('room-b_breakout_1', mainRoom);
            const result = await joinExistingRoom(state);
            assert.equal(result.id, 'room-b_breakout_1');
            assert.equal(state.room.addPeer.callCount, 1);
            assert.equal('breakout_pass' in state.data, false);
        });

        it('does not accept a pass issued for another breakout room', async () => {
            const { state, mainRoom } = breakoutState('isLocked');
            state.data.breakout_pass = state.context.breakoutAccess.issuePass('room-b_breakout_2', mainRoom);
            assert.equal(await joinExistingRoom(state), 'isJoinLocked');
        });
    });

    it('enforces the HOST_USERS displayname as the peer name', async () => {
        const state = setup({}, 'room-a');
        state.data.peer_info.peer_name = 'Mallory';
        const result = await joinExistingRoom(state);
        assert.equal(result.id, 'room-a');
        assert.equal(state.room.addPeer.firstCall.args[0].peer_name, 'Alice');
        assert.equal(state.data.peer_info.peer_name, 'Alice');
    });

    it('keeps the typed name when the HOST_USERS entry has no displayname', async () => {
        const state = setup({}, 'room-a');
        state.context.hostCfg.users[0].displayname = '';
        state.data.peer_info.peer_name = 'Custom display name';
        await joinExistingRoom(state);
        assert.equal(state.room.addPeer.firstCall.args[0].peer_name, 'Custom display name');
    });

    it('rejects the enforced displayname when it is already in use in the room', async () => {
        const state = setup({}, 'room-a');
        state.room.getPeers().set('other-socket', { id: 'other-socket', peer_name: 'Alice' });
        state.data.peer_info.peer_name = 'Someone else';
        assert.equal(await joinExistingRoom(state), 'isNameInUse');
        assert.equal(state.room.addPeer.callCount, 0);
    });

    describe('accounts from the external user API (users_from_db)', () => {
        // alice may only use room-a
        function dbState(overrides = {}, roomId = 'room-b') {
            const state = setup(
                {
                    users_from_db: true,
                    users_api_room_allowed: 'http://users-api/isRoomAllowed',
                    users: [],
                    ...overrides,
                },
                roomId
            );
            state.context.notifyMainRoomBreakoutCountChanged = () => {};
            state.context.axios = {
                post: sinon.spy(async (url, { username, room }) => ({
                    data: { message: username === 'alice' && room === 'room-a' },
                })),
            };
            return state;
        }

        for (const isProtected of [true, false]) {
            it(`rejects a peer without a token when user_auth is on (protected: ${isProtected})`, async () => {
                const state = dbState({ protected: isProtected }, 'room-a');
                delete state.data.peer_info.peer_token;
                assert.equal(await joinExistingRoom(state), 'unauthorized');
                assert.equal(state.room.addPeer.callCount, 0);
                assert.equal(state.room.toJson.callCount, 0);
            });
        }

        for (const presenter of ['false', 'true']) {
            it(`denies a logged-in user in a room they are not allowed in (presenter: ${presenter})`, async () => {
                const state = dbState();
                state.token.presenter = presenter;
                assertDenied(state, await joinExistingRoom(state));
            });
        }

        it('denies the join when the room permission API fails', async () => {
            const state = dbState({}, 'room-a');
            state.context.axios.post = async () => {
                throw new Error('timeout');
            };
            assertDenied(state, await joinExistingRoom(state));
        });

        it('admits a presenter in an allowed room, asking the API only once', async () => {
            const state = dbState({ protected: true }, 'room-a');
            state.token.presenter = 'true';
            assert.equal((await joinExistingRoom(state)).id, 'room-a');
            assert.equal(state.presenters['room-a'][state.socket.id].is_presenter, true);
            assert.equal(state.context.axios.post.callCount, 1);
        });

        it('keeps tokenless guests with host protection only, but never as presenter', async () => {
            const hostOnly = { protected: true, user_auth: false };
            const guest = dbState(hostOnly);
            guest.data.peer_info.peer_token = '';
            assert.equal((await joinExistingRoom(guest)).id, 'room-b');

            const first = dbState({ ...hostOnly, presenters: { list: [], join_first: true } });
            first.data.peer_info.peer_token = '';
            assertDenied(first, await joinExistingRoom(first));
        });

        it('checks the main room permission for a breakout room', async () => {
            const allowed = dbState({}, 'room-a_breakout_1');
            assert.equal((await joinExistingRoom(allowed)).id, 'room-a_breakout_1');
            assert.equal(allowed.context.axios.post.firstCall.args[1].room, 'room-a');

            const denied = dbState({}, 'room-b_breakout_1');
            assertDenied(denied, await joinExistingRoom(denied));
        });

        it('reveals no names in use to a peer that join would reject', async () => {
            const check = async (state, peer_token) => {
                state.room.getPeers().set('other-socket', { id: 'other-socket', peer_name: 'Alex' });
                const callback = sinon.spy();
                await state.handlers.checkPeerName(
                    { room_id: state.room.id, peer_name: 'Alex', peer_uuid: 'alex-uuid', peer_token },
                    callback
                );
                return callback.firstCall.args[0].inUse;
            };
            assert.equal(await check(dbState({}, 'room-a'), ''), false);
            assert.equal(await check(dbState(), 'signed-alice-token'), false);
            assert.equal(await check(dbState({}, 'room-a'), 'signed-alice-token'), true);
        });
    });

    describe('Socket.IO pre-join display name check', () => {
        function guestState(overrides = {}) {
            return setup({ protected: false, user_auth: false, ...overrides });
        }

        async function checkName(state, data = {}) {
            const callback = sinon.spy();
            await state.handlers.checkPeerName(
                { room_id: state.room.id, peer_name: 'Alex', peer_uuid: 'alex-uuid', peer_token: '', ...data },
                callback
            );
            assert.equal(callback.callCount, 1);
            return { ...callback.firstCall.args[0] };
        }

        function addPeer(state, name, id = 'other-socket') {
            state.room.getPeers().set(id, { id, peer_name: name });
        }

        it('reports an exact name already used in the room, without joining', async () => {
            const state = guestState();
            addPeer(state, 'Alex');
            assert.deepEqual(await checkName(state), { inUse: true });
            assert.equal(state.socket.room_id, undefined);
            assert.equal(state.room.addPeer.callCount, 0);
        });

        it('reports a free name, using the same exact comparison as join', async () => {
            const state = guestState();
            addPeer(state, 'alex');
            assert.deepEqual(await checkName(state), { inUse: false });
        });

        it('does not count the caller own socket', async () => {
            const state = guestState();
            addPeer(state, 'Alex', state.socket.id);
            assert.deepEqual(await checkName(state), { inUse: false });
        });

        for (const [label, data] of [
            ['an unknown room', { room_id: 'missing-room' }],
            ['an empty name', { peer_name: '  ' }],
            ['a non-string name', { peer_name: { $ne: '' } }],
            ['a too long name', { peer_name: 'x'.repeat(255) }],
        ]) {
            it(`answers not in use for ${label}`, async () => {
                const state = guestState();
                addPeer(state, 'Alex');
                assert.deepEqual(await checkName(state, data), { inUse: false });
            });
        }

        it('reveals nothing to a peer that join would reject as unauthorized', async () => {
            const state = setup({ protected: false, user_auth: true });
            addPeer(state, 'Alex');
            assert.deepEqual(await checkName(state), { inUse: false });
        });

        it('reveals nothing to a host user for a room they are not allowed in', async () => {
            const state = setup({
                users: [{ username: 'alice', password: 'alice-password', allowed_rooms: ['room-a'] }],
            });
            addPeer(state, 'Alex');
            assert.deepEqual(await checkName(state, { peer_token: 'signed-alice-token' }), { inUse: false });
        });

        it('checks the typed name for an allowed host user without an enforced displayname', async () => {
            const state = setup({}, 'room-a');
            state.context.hostCfg.users[0].displayname = '';
            addPeer(state, 'Alex');
            assert.deepEqual(await checkName(state, { peer_token: 'signed-alice-token' }), { inUse: true });
        });

        it('skips the typed name when a HOST_USERS displayname will replace it on join', async () => {
            const state = setup({}, 'room-a');
            addPeer(state, 'Alex');
            assert.deepEqual(await checkName(state, { peer_token: 'signed-alice-token' }), { inUse: false });
        });

        it('reveals nothing to a banned peer', async () => {
            const state = guestState();
            state.room.isBanned = (uuid) => uuid === 'alex-uuid';
            addPeer(state, 'Alex');
            assert.deepEqual(await checkName(state), { inUse: false });
        });

        it('rate limits checks per socket', async () => {
            const state = guestState();
            addPeer(state, 'Alex');
            for (let i = 0; i < 20; i++) assert.deepEqual(await checkName(state), { inUse: true });
            assert.deepEqual(await checkName(state), { inUse: false });
        });

        it('ignores calls without an acknowledgement callback', async () => {
            const state = guestState();
            await state.handlers.checkPeerName({ room_id: state.room.id, peer_name: 'Alex' });
        });
    });
});
