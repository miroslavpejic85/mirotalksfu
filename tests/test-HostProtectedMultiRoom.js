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
const hostAuthSource = slice('    // Global flag: true while', '    function removeHostLogin(');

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
            scaling: { clusterEnabled: false },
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
        return { routes, roomList };
    }

    // Browsers behind the same IP address, each one with its own cookies
    const browser = () => ({ ip: '10.0.0.1', headers: {}, oidc: { isAuthenticated: () => false } });

    const res = (client) => ({
        cookie(name, value) {
            client.headers.cookie = `${name}=${value}`;
        },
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

    const join = async (routes, client, room) => {
        const out = res(client);
        await routes['GET /join/']({ ...client, query: { room } }, out);
        return out;
    };

    async function loginAndJoin(routes, client, room) {
        const login = res(client);
        await routes['POST /login']({ ...client, body: { username: 'host', password: 'pw' } }, login);
        assert.equal(login.statusCode, 200);
        // Login.js redirect from the waiting room: /join/?room=<room> (no token in the URL)
        return join(routes, client, room);
    }

    it('lets a second host log in and start a meeting while another one is running', async () => {
        const { routes, roomList } = setup();

        assert.equal((await loginAndJoin(routes, browser(), 'roomA')).view, 'room');
        roomList.set('roomA', {});

        const second = await loginAndJoin(routes, browser(), 'roomB');
        assert.equal(second.redirectUrl, undefined);
        assert.equal(second.view, 'room');
    });

    it('still sends a guest to the waiting room for a meeting that has not started, also with the IP of a host', async () => {
        const { routes, roomList } = setup();
        await loginAndJoin(routes, browser(), 'roomA');
        roomList.set('roomA', {});

        assert.equal((await join(routes, browser(), 'roomB')).redirectUrl, '/whoAreYou/roomB');
    });

    it('lets a guest join a running meeting after the host logged out', async () => {
        const { routes, roomList } = setup();
        roomList.set('roomA', {});

        assert.equal((await join(routes, browser(), 'roomA')).view, 'room');
    });
});
