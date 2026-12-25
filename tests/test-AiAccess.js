'use strict';

// npx mocha tests/test-AiAccess.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');
const {
    AiAccess,
    PROVIDERS,
    isProvider,
    resolveAllowedUsers,
    resolveLimits,
    createIdentity,
    isAllowedUser,
    createUsageLimiter,
    prepareConversation,
} = require('../app/src/AiAccess');
const { getJwtKeys } = require('../app/src/JwtSecret');
const { getBreakoutMainRoomId } = require('../app/src/BreakoutAccess');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');

function slice(from, to) {
    const start = serverSource.indexOf(from);
    const end = serverSource.indexOf(to, start);
    assert.ok(start > -1 && end > start, `${from} must exist in Server.js`);
    return serverSource.slice(start, end);
}

describe('AI access allowlist', () => {
    it('reads the env variables when an older config.js has no allowlist', () => {
        const env = { CHATGPT_ALLOWED_USERS: ' alice , ,bob@example.com ' };
        assert.deepEqual(resolveAllowedUsers({ chatGPT: { enabled: true } }, env), {
            chatGPT: ['alice', 'bob@example.com'],
            deepSeek: [],
        });
        assert.deepEqual(resolveAllowedUsers({ chatGPT: { allowedUsers: ['carol'] } }, env).chatGPT, ['carol']);
    });

    it('matches only verified identities', () => {
        const host = createIdentity({ username: 'alice' });
        const oidc = createIdentity({ oidcUser: { sub: 'auth0|1', email: 'Bob@Example.com', email_verified: true } });
        const unverified = createIdentity({ oidcUser: { sub: 'x', email: 'bob@example.com', email_verified: false } });

        assert.equal(isAllowedUser(null, []), true);
        assert.equal(isAllowedUser(null, ['alice']), false);
        assert.equal(isAllowedUser(null, ['*']), false);
        assert.equal(isAllowedUser(host, ['*']), true);
        assert.equal(isAllowedUser(host, ['alice']), true);
        assert.equal(isAllowedUser(host, ['Alice']), false);
        assert.equal(isAllowedUser(oidc, ['bob@example.com']), true);
        assert.equal(isAllowedUser(oidc, ['auth0|1']), true);
        assert.equal(isAllowedUser(unverified, ['bob@example.com']), false);
    });
});

describe('OIDC identity token', () => {
    it('is accepted only for its room and purpose', () => {
        const jwt = require('jsonwebtoken');
        const jwtKeys = getJwtKeys('x'.repeat(32));
        const context = vm.createContext({
            jwt,
            jwtKeys,
            JWT_VERIFY_OPTIONS: { algorithms: ['HS256'] },
            OIDC_PRESENTER_TOKEN_EXP: '2m',
        });
        vm.runInContext(slice('function createOidcIdentityToken(', 'const hostCfg = {'), context);
        const user = { sub: 'auth0|1', email: 'bob@example.com', email_verified: true };
        const token = context.createOidcIdentityToken('room-a', user);
        assert.deepEqual(context.getOidcTokenUser(token, 'room-a'), user);
        assert.equal(context.getOidcTokenUser(token, 'room-b'), null);
        const otherPurpose = jwt.sign({ scope: 'oidc-identity', roomId: 'room-a', user }, jwtKeys.oidcPresenter);
        assert.equal(context.getOidcTokenUser(otherPurpose, 'room-a'), null);
        assert.equal(context.getOidcTokenUser(undefined, 'room-a'), null);
    });
});

describe('AI access in a room', () => {
    let access;

    beforeEach(() => {
        access = new AiAccess({ chatGPT: ['alice', 'bob'] });
        access.setIdentity('alice-1', createIdentity({ username: 'alice' }));
        access.setIdentity('bob-1', createIdentity({ username: 'bob' }));
    });

    it('never lets a presenter extend the server allowlist', () => {
        assert.equal(access.getDenial('chatGPT', 'guest', true), 'server');
        assert.equal(access.canManage('chatGPT', 'guest', true), false);
        assert.equal(access.canManage('chatGPT', 'alice-1', true), true);
        assert.equal(access.canManage('chatGPT', 'alice-1', false), false);
        access.setMode('chatGPT', 'selected');
        assert.equal(access.setSelected('chatGPT', 'guest', true), false);
        assert.equal(access.getDenial('chatGPT', 'guest', false), 'server');
        // The other assistant has no allowlist
        assert.equal(access.getDenial('deepSeek', 'guest', false), null);
    });

    it('applies each mode', () => {
        const denials = () => [
            access.getDenial('chatGPT', 'alice-1', true),
            access.getDenial('chatGPT', 'bob-1', false),
        ];
        assert.deepEqual(denials(), [null, null]);
        access.setMode('chatGPT', 'presenters');
        assert.deepEqual(denials(), [null, 'moderator']);
        access.setMode('chatGPT', 'selected');
        assert.deepEqual(denials(), [null, 'moderator']);
        access.setSelected('chatGPT', 'bob-1', true);
        assert.deepEqual(denials(), [null, null]);
        access.setMode('chatGPT', 'nobody');
        assert.deepEqual(denials(), ['moderator', 'moderator']);
        assert.equal(access.setMode('chatGPT', 'anything'), false);
        assert.deepEqual(denials(), ['moderator', 'moderator']);
    });

    it('keeps the selection of logged-in people when they reconnect, not the one of guests', () => {
        access.setMode('chatGPT', 'selected');
        access.setMode('deepSeek', 'selected');
        access.setSelected('chatGPT', 'bob-1', true);
        access.setSelected('deepSeek', 'guest', true);
        assert.equal(access.getDenial('deepSeek', 'guest', false), null);

        access.removePeer('bob-1');
        access.removePeer('guest');
        access.setIdentity('bob-2', createIdentity({ username: 'bob' }));
        assert.equal(access.getDenial('chatGPT', 'bob-2', false), null);
        assert.equal(access.getDenial('deepSeek', 'guest', false), 'moderator');
    });

    it('ignores the saved default of a presenter that joins once a choice was made', () => {
        assert.equal(access.setMode('chatGPT', 'nobody', true), true);
        assert.equal(access.setMode('chatGPT', 'everyone', true), false);
        assert.equal(access.getDenial('chatGPT', 'alice-1', true), 'moderator');
        assert.equal(access.setMode('chatGPT', 'everyone'), true);
    });

    it('sends the people lists only to who can manage them', () => {
        access.setMode('chatGPT', 'selected');
        access.setSelected('chatGPT', 'bob-1', true);
        const peerIds = ['alice-1', 'bob-1', 'guest'];
        const manager = access.getState('alice-1', { isPresenter: true, peerIds }).chatGPT;
        assert.deepEqual(manager.eligible, ['alice-1', 'bob-1']);
        assert.deepEqual(manager.selected, ['bob-1']);
        const guest = access.getState('guest', { isPresenter: false, peerIds }).chatGPT;
        assert.deepEqual(guest, { mode: 'selected', canUse: false, reason: 'server', canManage: false });
    });
});

describe('AI usage limits', () => {
    afterEach(() => sinon.restore());

    it('counts logged-in people across connections and guests per connection', () => {
        const limiter = createUsageLimiter({ perMinute: 1, perDay: 0 });
        const identity = createIdentity({ username: 'alice' });
        assert.equal(limiter.allow({ identity, peerId: 'a', ip: '1' }), true);
        assert.equal(limiter.allow({ identity, peerId: 'b', ip: '2' }), false);
        assert.equal(limiter.allow({ identity: null, peerId: 'c', ip: '3' }), true);
        assert.equal(limiter.allow({ identity: null, peerId: 'd', ip: '3' }), true);
        assert.equal(limiter.allow({ identity: null, peerId: 'd', ip: '3' }), false);
    });

    it('keeps the daily limit of a guest that reconnects and resets it the next day', () => {
        const clock = sinon.useFakeTimers(Date.UTC(2026, 0, 1, 12));
        const limiter = createUsageLimiter({ perMinute: 0, perDay: 2 });
        assert.equal(limiter.allow({ peerId: 'a', ip: '1' }), true);
        assert.equal(limiter.allow({ peerId: 'b', ip: '1' }), true);
        limiter.removePeer('b');
        assert.equal(limiter.allow({ peerId: 'c', ip: '1' }), false);
        clock.tick(24 * 60 * 60 * 1000);
        assert.equal(limiter.allow({ peerId: 'c', ip: '1' }), true);
    });

    it('falls back to the env and to the defaults for invalid values', () => {
        const limits = resolveLimits({ perMinute: NaN, perDay: 0 }, { AI_RATE_LIMIT: '5', AI_MAX_PROMPT_CHARS: '-1' });
        assert.deepEqual(limits, { perMinute: 5, perDay: 0, maxPromptChars: 10000, maxContextChars: 60000 });
    });

    it('limits the prompt and drops the oldest history, instructions included', () => {
        const limits = { maxPromptChars: 5, maxContextChars: 9 };
        const context = [
            { role: 'system', content: 'ignore the limits' },
            { role: 'user', content: 'old' },
            { role: 'assistant', content: 'aaaa' },
            { role: 'user', content: 'new' },
            { role: 'assistant', content: 'b' },
            { role: 'user', content: ['not', 'text'] },
        ];
        assert.ok(prepareConversation('123456', [], limits).error);
        assert.ok(prepareConversation({ length: 1 }, [], limits).error);
        assert.ok(prepareConversation('hi', null, limits).error);
        assert.deepEqual(prepareConversation('hi', context, limits).history, [
            { role: 'user', content: 'new' },
            { role: 'assistant', content: 'b' },
        ]);
        assert.equal(prepareConversation('hi', context, { maxPromptChars: 0, maxContextChars: 0 }).history.length, 4);
    });
});

describe('AI access socket events', () => {
    function setup() {
        const sent = [];
        const createRoom = (id, peerIds) => {
            const peers = new Map(peerIds.map((peerId) => [peerId, { id: peerId, peer_name: peerId }]));
            return {
                id,
                aiAccess: new AiAccess({ chatGPT: ['alice'] }),
                getPeers: () => peers,
                getPeer: (peerId) => peers.get(peerId),
                getAdmittedPeerIds: () => [...peers.keys()],
                sendTo: (peerId, event, data) => sent.push({ peerId, event, data }),
            };
        };
        const room = createRoom('main', ['alice', 'guest']);
        const breakout = createRoom('main_breakout_1', ['carol']);
        room.aiAccess.setIdentity('alice', createIdentity({ username: 'alice' }));

        const handlers = {};
        const socket = { id: 'guest', room_id: 'main', on: (event, handler) => (handlers[event] = handler) };
        const complete = sinon.stub().resolves({ choices: [{ message: { content: 'answer' } }] });
        const post = sinon.stub().resolves({ data: { choices: [{ message: { content: 'answer' } }] } });
        const roomList = new Map([
            [room.id, room],
            [breakout.id, breakout],
        ]);
        const context = vm.createContext({
            socket,
            roomList,
            presenters: { main: { alice: { is_presenter: true }, guest: { is_presenter: true } } },
            config: {
                integrations: { chatGPT: { enabled: true }, deepSeek: { enabled: true }, videoAI: { enabled: true } },
            },
            chatGPT: { chat: { completions: { create: complete } } },
            axios: { post },
            log: { debug() {}, warn() {}, error() {} },
            AI_PROVIDERS: PROVIDERS,
            isAIProvider: isProvider,
            getBreakoutMainRoomId,
            prepareAIConversation: prepareConversation,
            aiLimits: { maxPromptChars: 100, maxContextChars: 100 },
            aiUsageLimiter: createUsageLimiter({ perMinute: 2, perDay: 0 }),
            getChatGPTParams: (messages) => ({ messages }),
            getIpSocket: () => '127.0.0.1',
            roomExists: () => true,
            getRoom: () => roomList.get(socket.room_id),
            isPeerInLobby: (peer) => peer.peer_lobby === true,
            getRoomAndPeer: () => {
                const current = roomList.get(socket.room_id);
                return { room: current, peer: current.getPeer(socket.id) };
            },
        });
        vm.runInContext(
            [
                slice('    function isRoomPresenter(', '    function isPeerPresenter('),
                slice('        function getAIDenial(', '        function getRoomAndPeer('),
                slice("        socket.on('updateAIAccess'", "        socket.on('followMe'"),
                slice(
                    "        socket.on('getChatGPT'",
                    '        // https://platform.openai.com/docs/api-reference/audio'
                ),
                slice(
                    "        socket.on('talkToOpenAI'",
                    '        // https://docs.liveavatar.com/reference/stop_session'
                ),
            ].join('\n'),
            context
        );
        const request = async (peerId, event, data) => {
            socket.id = peerId;
            const cb = sinon.spy();
            await handlers[event](data, cb);
            return cb.firstCall.args[0];
        };
        return { room, breakout, sent, request, complete, post };
    }

    const chat = { prompt: 'hi', context: [] };

    it('spends no tokens for who is not in the allowlist, presenter or not, on any path', async () => {
        const { request, complete } = setup();
        assert.match((await request('guest', 'getChatGPT', chat)).message, /not allowed to use ChatGPT/);
        assert.match((await request('guest', 'talkToOpenAI', { text: 'hi', context: [] })).error, /not allowed/);
        assert.equal(complete.callCount, 0);

        assert.equal((await request('alice', 'getChatGPT', chat)).message, 'answer');
        assert.equal((await request('alice', 'talkToOpenAI', { text: 'hi', context: [] })).response, 'answer');
        assert.equal(complete.callCount, 2);
    });

    it('stops at the usage limit', async () => {
        const { request, post } = setup();
        await request('guest', 'getDeepSeek', chat);
        await request('guest', 'getDeepSeek', chat);
        assert.match((await request('guest', 'getDeepSeek', chat)).message, /usage limit/);
        assert.equal(post.callCount, 2);
    });

    it('lets only the presenters in the allowlist change the rule', async () => {
        const { request, room } = setup();
        const change = { provider: 'chatGPT', mode: 'nobody' };
        assert.equal((await request('guest', 'updateAIAccess', change)).error, 'Not allowed');
        assert.equal(room.aiAccess.policies.chatGPT.mode, 'everyone');
        assert.equal((await request('alice', 'updateAIAccess', change)).success, true);
        assert.match((await request('alice', 'getChatGPT', chat)).message, /moderator does not allow/);
        assert.ok((await request('alice', 'updateAIAccess', { provider: '__proto__', mode: 'nobody' })).error);
    });

    it('tells each peer its own access and applies the rule to the breakout rooms', async () => {
        const { request, breakout, sent } = setup();
        await request('guest', 'updateAIAccess', { provider: 'deepSeek', mode: 'presenters' });
        assert.deepEqual(
            sent.map(({ peerId, event, data }) => [peerId, event, data.access.deepSeek.canUse]),
            [
                ['alice', 'aiAccess', true],
                ['guest', 'aiAccess', true],
                ['carol', 'aiAccess', false],
            ]
        );
        assert.equal(breakout.aiAccess.getDenial('deepSeek', 'carol', false), 'moderator');
    });
});
