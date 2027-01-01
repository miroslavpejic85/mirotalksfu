'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');
const jwt = require('jsonwebtoken');
const { getJwtKeys } = require('../app/src/JwtSecret');
const { createScaling } = require('../app/src/scaling');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const slice = (from, to) => serverSource.slice(serverSource.indexOf(from), serverSource.indexOf(to));

const tokenSource = slice('const CREATE_ROOM_TOKEN_EXP', 'const hostCfg = {');
const handlerSource = slice("        socket.on('createRoom',", "        socket.on('join',");
const routeSource = slice("    app.get('/createRoomToken'", '    // Handle Direct join room with params');
const policySource = slice('    function isAllowedRoomAccess(', '    async function roomExistsForUser(');
const joinTokenSource = slice('    async function isJoinTokenAuthorized(', '    async function isValidToken(');

const jwtKeys = getJwtKeys('a'.repeat(32));
const JWT_VERIFY_OPTIONS = { algorithms: ['HS256'] };

describe('Room creation authorization (Socket.IO createRoom)', () => {
    function setupSocket({ oidcEnabled = false, hostProtected = false, authRequired = false }) {
        const handlers = {};
        const socket = { id: 'anon', on: (event, handler) => (handlers[event] = handler) };
        const roomList = new Map([['existing', {}]]);
        const context = vm.createContext({
            socket,
            jwt,
            jwtKeys,
            JWT_VERIFY_OPTIONS,
            OIDC: { enabled: oidcEnabled, config: { authRequired } },
            hostCfg: { protected: hostProtected },
            log: { debug() {}, warn() {}, error() {} },
            roomList,
            roomExists: (s) => roomList.has(s.room_id),
            getPeer: (s) => roomList.get(s.room_id)?.peers?.get(s.id),
            Validator: { isValidRoomName: () => true },
            getIpSocket: () => '127.0.0.1',
            checkCreateRoomLimit: () => true,
            getMediasoupWorker: async () => ({}),
            // Horizontal scaling disabled (default): always local, no router pool
            scaling: createScaling(),
            config: { mediasoup: { router: { mediaCodecs: [] } } },
            io: {},
            applyBreakoutRoomName() {},
            inheritAIAccess() {},
            inheritModerator() {},
            Room: class {
                constructor(id) {
                    this.id = id;
                }
                async ready() {
                    return this;
                }
            },
        });
        vm.runInContext(`${tokenSource}\n${handlerSource}`, context);
        return { handlers, socket, roomList, context };
    }

    it('rejects an anonymous createRoom for a new room when OIDC is enabled', async () => {
        const { handlers, socket, roomList } = setupSocket({ oidcEnabled: true });
        const cb = sinon.spy();
        await handlers.createRoom({ room_id: 'new-room' }, cb);
        assert.equal(cb.firstCall.args[0].error, 'Room creation not authorized');
        assert.equal(roomList.has('new-room'), false);
        assert.equal(socket.room_id, undefined);
    });

    it('rejects a token issued for a different room, a forged token and an expired token', async () => {
        const { handlers, context, roomList } = setupSocket({ oidcEnabled: true });
        const forged = jwt.sign({ scope: 'create-room', roomId: 'new-room' }, 'x'.repeat(32));
        const otherRoom = context.createCreateRoomToken('other-room');
        const wrongScope = jwt.sign({ scope: 'rec-upload', roomId: 'new-room' }, jwtKeys.createRoom);
        const expired = jwt.sign({ scope: 'create-room', roomId: 'new-room' }, jwtKeys.createRoom, { expiresIn: -10 });
        for (const token of [forged, otherRoom, wrongScope, expired, undefined, {}]) {
            const cb = sinon.spy();
            await handlers.createRoom({ room_id: 'new-room', token }, cb);
            assert.equal(cb.firstCall.args[0].error, 'Room creation not authorized');
        }
        assert.equal(roomList.has('new-room'), false);
    });

    it('creates the room with a valid token for that room', async () => {
        const { handlers, context, roomList, socket } = setupSocket({ oidcEnabled: true });
        const cb = sinon.spy();
        await handlers.createRoom({ room_id: 'new-room', token: context.createCreateRoomToken('new-room') }, cb);
        assert.equal(cb.firstCall.args[0].room_id, 'new-room');
        assert.equal(roomList.has('new-room'), true);
        assert.equal(socket.room_id, 'new-room');
    });

    it('still lets anyone join an existing room when OIDC is enabled', async () => {
        const { handlers, socket } = setupSocket({ oidcEnabled: true });
        const cb = sinon.spy();
        await handlers.createRoom({ room_id: 'existing' }, cb);
        assert.equal(cb.firstCall.args[0].error, 'already exists');
        assert.equal(socket.room_id, 'existing');
    });

    // undefined: express-openid-connect requires the login when authRequired is not set
    for (const authRequired of [true, undefined]) {
        it(`requires the OIDC login for any room when authRequired is ${authRequired}`, async () => {
            const { handlers, socket, context } = setupSocket({ oidcEnabled: true });
            context.OIDC.config = { authRequired };
            const user = { sub: 'auth0|1' };
            const forged = jwt.sign({ scope: 'oidc-identity', roomId: 'existing', user }, 'x'.repeat(32));
            const otherRoom = context.createOidcIdentityToken('other-room', user);
            for (const room_id of ['existing', 'new-room']) {
                for (const oidc_identity_token of [undefined, forged, otherRoom]) {
                    const cb = sinon.spy();
                    await handlers.createRoom({ room_id, oidc_identity_token }, cb);
                    assert.equal(cb.firstCall.args[0].error, 'unauthorized');
                    assert.equal(socket.room_id, undefined);
                }
            }
        });
    }

    it('lets a logged-in OIDC user without the creation permission join an existing room only', async () => {
        const { handlers, socket, context } = setupSocket({ oidcEnabled: true, authRequired: true });
        const create = async (room_id) => {
            const cb = sinon.spy();
            const oidc_identity_token = context.createOidcIdentityToken(room_id, { sub: 'auth0|1' });
            await handlers.createRoom({ room_id, oidc_identity_token }, cb);
            return cb.firstCall.args[0].error;
        };
        assert.equal(await create('new-room'), 'Room creation not authorized');
        assert.equal(socket.room_id, undefined);
        assert.equal(await create('existing'), 'already exists');
        assert.equal(socket.room_id, 'existing');
    });

    it('rejects an anonymous createRoom for a new room when host protection is enabled', async () => {
        const { handlers, roomList, context } = setupSocket({ hostProtected: true });
        const denied = sinon.spy();
        await handlers.createRoom({ room_id: 'new-room' }, denied);
        assert.equal(denied.firstCall.args[0].error, 'Room creation not authorized');
        assert.equal(roomList.has('new-room'), false);

        const created = sinon.spy();
        await handlers.createRoom({ room_id: 'new-room', token: context.createCreateRoomToken('new-room') }, created);
        assert.equal(created.firstCall.args[0].room_id, 'new-room');
    });

    it('does not require a token when neither OIDC nor host protection is enabled', async () => {
        const { handlers, roomList } = setupSocket({ oidcEnabled: false });
        const cb = sinon.spy();
        await handlers.createRoom({ room_id: 'new-room' }, cb);
        assert.equal(cb.firstCall.args[0].room_id, 'new-room');
        assert.equal(roomList.has('new-room'), true);
    });

    it('does not let a room member bind its socket to another room', async () => {
        const { handlers, socket, roomList } = setupSocket({});
        roomList.set('joined', { peers: new Map([[socket.id, {}]]) });
        socket.room_id = 'joined';
        for (const room_id of ['existing', 'new-room']) {
            const cb = sinon.spy();
            await handlers.createRoom({ room_id }, cb);
            assert.equal(cb.firstCall.args[0].error, 'already in a room');
        }
        assert.equal(socket.room_id, 'joined');
        assert.equal(roomList.has('new-room'), false);
    });

    it('never replaces a live room when two createRoom calls overlap', async () => {
        const { handlers, roomList } = setupSocket({});
        const liveRoom = roomList.get('existing');
        const overlapping = sinon.spy();
        const creating = handlers.createRoom({ room_id: 'new-room' }, sinon.spy());
        await handlers.createRoom({ room_id: 'existing' }, overlapping);
        await creating;
        assert.equal(overlapping.firstCall.args[0].error, 'already in a room');
        assert.equal(roomList.get('existing'), liveRoom);
        assert.equal(roomList.get('new-room').id, 'new-room');
    });
});

describe('GET /createRoomToken', () => {
    function setupRoute({ oidc, roomList = new Map(), joinTokenOk = false, hostCfg, nameAllowed = false }) {
        let handler;
        const context = vm.createContext({
            app: { get: (route, ...fns) => (handler = fns[fns.length - 1]) },
            createRoomTokenLimiter: (req, res, next) => next(),
            OIDC: oidc,
            hostCfg: hostCfg || { protected: false, authenticated: true },
            roomList,
            Validator: { isValidRoomName: (r) => /^[\w-]+$/.test(r) },
            checkXSS: (d) => d,
            log: { debug() {}, warn() {} },
            jwt,
            jwtKeys,
            JWT_VERIFY_OPTIONS,
            isHostRequesterAuthenticated: (req) => req.__hostRequesterAuthenticated === true,
            isJoinTokenAuthorized: async () => joinTokenOk,
            isRoomAllowedForUser: async (msg, name) => nameAllowed && name === 'alice',
        });
        vm.runInContext(
            `${tokenSource}\n${policySource}\n${routeSource}\nthis.isCreateRoomTokenValid = isCreateRoomTokenValid;`,
            context
        );
        return { handler, context };
    }

    function call(
        handler,
        { room = 'new-room', authenticated = false, authorization, name, hostRequesterAuthenticated = false } = {}
    ) {
        const res = {
            statusCode: 200,
            status(code) {
                this.statusCode = code;
                return this;
            },
            set() {},
            json(body) {
                this.body = body;
                return this;
            },
        };
        const req = {
            query: { room, name },
            headers: authorization ? { authorization } : {},
            oidc: { isAuthenticated: () => authenticated },
            __hostRequesterAuthenticated: hostRequesterAuthenticated,
        };
        return Promise.resolve(handler(req, res)).then(() => res);
    }

    const oidc = (allow) => ({ enabled: true, allow_rooms_creation_for_auth_users: allow });
    const existing = () => new Map([['existing', {}]]);

    it('requires no token when OIDC and host protection are disabled', async () => {
        const { handler } = setupRoute({ oidc: { enabled: false } });
        const res = await call(handler);
        assert.equal(res.body.required, false);
        assert.equal(res.body.token, null);
    });

    it('denies an anonymous user even if the room name already exists', async () => {
        const { handler } = setupRoute({ oidc: oidc(false), roomList: existing() });
        const res = await call(handler, { room: 'existing' });
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.token, null);
    });

    it('denies an authenticated user when room creation for auth users is disabled', async () => {
        const { handler } = setupRoute({ oidc: oidc(false), roomList: existing() });
        const res = await call(handler, { authenticated: true });
        assert.equal(res.statusCode, 403);
    });

    it('issues a room-bound token to an authenticated user when creation is allowed', async () => {
        const { handler, context } = setupRoute({ oidc: oidc(true), roomList: existing() });
        const res = await call(handler, { authenticated: true });
        assert.equal(res.statusCode, 200);
        assert.equal(context.isCreateRoomTokenValid(res.body.token, 'new-room'), true);
        assert.equal(context.isCreateRoomTokenValid(res.body.token, 'other-room'), false);
    });

    it('issues a token for a valid join token even without an OIDC session', async () => {
        const { handler, context } = setupRoute({ oidc: oidc(false), roomList: existing(), joinTokenOk: true });
        const res = await call(handler, { authorization: 'Bearer join-token' });
        assert.equal(res.statusCode, 200);
        assert.equal(context.isCreateRoomTokenValid(res.body.token, 'new-room'), true);
    });

    describe('host protection', () => {
        const host = (authenticated) => ({ protected: true, authenticated });
        const off = { enabled: false };

        it('denies anonymous creation when other rooms exist', async () => {
            const { handler } = setupRoute({ oidc: off, hostCfg: host(true), roomList: existing() });
            const res = await call(handler);
            assert.equal(res.statusCode, 403);
        });

        it('allows the first room once the host is logged in, but not before', async () => {
            const loggedIn = setupRoute({ oidc: off, hostCfg: host(true) });
            assert.equal((await call(loggedIn.handler, { hostRequesterAuthenticated: true })).statusCode, 200);
            const loggedOut = setupRoute({ oidc: off, hostCfg: host(false) });
            assert.equal((await call(loggedOut.handler)).statusCode, 403);
        });

        it('allows a valid join token (login/API flow)', async () => {
            const { handler, context } = setupRoute({
                oidc: off,
                hostCfg: host(false),
                roomList: existing(),
                joinTokenOk: true,
            });
            const res = await call(handler, { authorization: 'Bearer join-token' });
            assert.equal(res.statusCode, 200);
            assert.equal(context.isCreateRoomTokenValid(res.body.token, 'new-room'), true);
        });

        it('allows a direct join by an allowed user name only while the host is logged in', async () => {
            const on = setupRoute({ oidc: off, hostCfg: host(true), roomList: existing(), nameAllowed: true });
            assert.equal((await call(on.handler, { name: 'alice', hostRequesterAuthenticated: true })).statusCode, 200);
            assert.equal((await call(on.handler, { name: 'mallory' })).statusCode, 403);
            const out = setupRoute({ oidc: off, hostCfg: host(false), roomList: existing(), nameAllowed: true });
            assert.equal((await call(out.handler, { name: 'alice' })).statusCode, 403);
        });

        it('denies unauthenticated clients from other IPs even while another host session is active', async () => {
            const firstRoom = setupRoute({ oidc: off, hostCfg: host(true), roomList: new Map() });
            assert.equal((await call(firstRoom.handler)).statusCode, 403);

            const existingRoom = setupRoute({
                oidc: off,
                hostCfg: host(true),
                roomList: existing(),
                nameAllowed: true,
            });
            assert.equal((await call(existingRoom.handler, { name: 'alice' })).statusCode, 403);
        });

        it('allows a logged-in host to create a new room while another host meeting is active', async () => {
            const { handler, context } = setupRoute({ oidc: off, hostCfg: host(true), roomList: existing() });
            const res = await call(handler, { hostRequesterAuthenticated: true });
            assert.equal(res.statusCode, 200);
            assert.equal(context.isCreateRoomTokenValid(res.body.token, 'new-room'), true);
        });

        it('never trusts a self-asserted name with OIDC enabled', async () => {
            const { handler } = setupRoute({
                oidc: oidc(false),
                hostCfg: host(true),
                roomList: existing(),
                nameAllowed: true,
            });
            assert.equal((await call(handler, { name: 'alice' })).statusCode, 403);
        });
    });

    it('rejects an invalid room name', async () => {
        const { handler } = setupRoute({ oidc: oidc(true) });
        const res = await call(handler, { room: '../bad', authenticated: true });
        assert.equal(res.statusCode, 400);
    });
});

describe('isJoinTokenAuthorized', () => {
    function load({ valid, creds, authOk, roomOk = true }) {
        const context = vm.createContext({
            isValidToken: async () => valid,
            decodeToken: () => creds,
            checkXSS: (d) => d,
            isAuthPeer: async () => authOk,
            isRoomAllowedForUser: async () => roomOk,
        });
        vm.runInContext(`${joinTokenSource}\nthis.isJoinTokenAuthorized = isJoinTokenAuthorized;`, context);
        return context.isJoinTokenAuthorized;
    }

    it('accepts only a valid token whose credentials authenticate', async () => {
        const creds = { username: 'alice', password: 'pw' };
        assert.equal(await load({ valid: true, creds, authOk: true })('t', 'r'), true);
        assert.equal(await load({ valid: true, creds, authOk: false })('t'), false);
        assert.equal(await load({ valid: false, creds, authOk: true })('t'), false);
        assert.equal(await load({ valid: true, creds, authOk: true })(''), false);
    });

    it('requires presenter tokens to be allowed for the room', async () => {
        const presenter = { username: 'alice', password: 'pw', presenter: 'true' };
        assert.equal(await load({ valid: true, creds: presenter, authOk: true, roomOk: false })('t', 'r'), false);
        assert.equal(await load({ valid: true, creds: presenter, authOk: true, roomOk: true })('t', 'r'), true);
        const guest = { username: 'alice', password: 'pw', presenter: 'false' };
        assert.equal(await load({ valid: true, creds: guest, authOk: true, roomOk: false })('t', 'r'), true);
    });
});
