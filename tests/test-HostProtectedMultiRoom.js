'use strict';

// npx mocha tests/test-HostProtectedMultiRoom.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Host = require('../app/src/Host');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const slice = (from, to) => serverSource.slice(serverSource.indexOf(from), serverSource.indexOf(to));

const loginSource = slice("    app.post('/login',", '    function isValidRequest(');
const joinSource = slice('    // Handle Direct join room with params', '    // join room by id');
const policySource = slice('    function isAllowedRoomAccess(', '    async function roomExistsForUser(');
const hostAuthSource = slice('    // Global flag: true while', '    function removeIP(');

describe('HOST_PROTECTED with several meetings in parallel', () => {
    function setup() {
        const routes = {};
        const hostCfg = { protected: true, user_auth: false, users_from_db: false, authenticated: false };
        const authHost = new Host();
        const roomList = new Map();
        const context = vm.createContext({
            app: {
                get: (route, ...fns) => (routes[`GET ${route}`] = fns[fns.length - 1]),
                post: (route, ...fns) => (routes[`POST ${route}`] = fns[fns.length - 1]),
            },
            loginLimiter: (req, res, next) => next(),
            hostCfg,
            authHost,
            roomList,
            OIDC: { enabled: false },
            log: { debug() {}, warn() {}, error() {} },
            checkXSS: (d) => d,
            getIP: (req) => req.ip,
            Validator: { isValidPassword: () => true, isValidRoomName: () => true },
            isAuthPeer: async (u, p) => p === 'pw',
            getAuthPeer: (u) => ({ username: u, displayname: u }),
            encodeToken: () => 'token',
            getUserAllowedRooms: async () => ['*'],
            isRoomAllowedForUser: async () => false,
            htmlInjector: { injectHtml: (view, res) => (res.view = view) },
            views: { room: 'room', login: 'login', landing: 'landing' },
        });
        vm.runInContext(`${hostAuthSource}\n${policySource}\n${loginSource}\n${joinSource}`, context);
        return { routes, hostCfg, authHost, roomList };
    }

    const res = () => ({
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        redirect(url) {
            this.redirectUrl = url;
        },
    });

    async function loginAndJoin(routes, ip, room) {
        const login = res();
        await routes['POST /login']({ ip, body: { username: ip, password: 'pw' } }, login);
        assert.equal(login.statusCode, 200);
        // Login.js redirect from the waiting room: /join/?room=<room> (no token in the URL)
        const join = res();
        await routes['GET /join/']({ ip, query: { room }, oidc: { isAuthenticated: () => false } }, join);
        return join;
    }

    it('lets a second host log in and start a meeting while another one is running', async () => {
        const { routes, authHost, roomList } = setup();

        const first = await loginAndJoin(routes, '10.0.0.1', 'roomA');
        assert.equal(first.view, 'room');
        roomList.set('roomA', {});

        const second = await loginAndJoin(routes, '10.0.0.2', 'roomB');
        assert.equal(second.redirectUrl, undefined);
        assert.equal(second.view, 'room');
        assert.equal(authHost.isAuthorizedIP('10.0.0.2'), true);
    });

    it('still sends a guest to the waiting room for a meeting that has not started', async () => {
        const { routes, roomList } = setup();
        await loginAndJoin(routes, '10.0.0.1', 'roomA');
        roomList.set('roomA', {});

        const guest = res();
        await routes['GET /join/'](
            { ip: '10.0.0.9', query: { room: 'roomB' }, oidc: { isAuthenticated: () => false } },
            guest
        );
        assert.equal(guest.redirectUrl, '/whoAreYou/roomB');
    });
});
