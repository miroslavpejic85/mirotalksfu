'use strict';

// npx mocha tests/test-FeaturePolicy.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const Room = require('../app/src/Room');
const { AiAccess } = require('../app/src/AiAccess');
const { FeaturePolicy, FEATURES } = require('../app/src/FeaturePolicy');

const read = (...file) => fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
const serverSource = read('app', 'src', 'Server.js');
const noop = () => {};

const policyOf = (env) => new FeaturePolicy({}, env);

function createRoom(env) {
    const worker = { appData: {}, createRouter: async () => ({ observer: { on: noop } }) };
    const room = new Room('room', worker, {}, { featurePolicy: policyOf(env) });
    room.peers = new Map([
        ['host', { peer_name: 'host', peer_presenter: true }],
        ['guest', { peer_name: 'guest', peer_presenter: false }],
    ]);
    return room;
}

describe('feature policy', () => {
    describe('values', () => {
        it('leaves everything to the presenters when nothing is set', () => {
            const policy = policyOf({});
            assert.deepEqual(new Set(Object.values(policy.values)), new Set(['host']));
            assert.deepEqual(policy.toJson(), { rules: {}, recording: 'host' });
            assert.equal(policy.applyToButtons(undefined), false);
        });

        it('reads the env also with a config.js that does not know the option, which wins when it does', () => {
            const env = { POLICY_CHAT: 'presenters', POLICY_POLLS: ' OFF ' };
            assert.equal(new FeaturePolicy(undefined, env).values.chat, 'presenters');
            assert.equal(new FeaturePolicy(undefined, env).values.polls, 'off');
            assert.equal(new FeaturePolicy({ chat: 'on' }, env).values.chat, 'on');
        });

        it('accepts true and false, and never opens a feature because of a typo', () => {
            const policy = policyOf({ POLICY_CHAT: 'true', POLICY_POLLS: 'false', POLICY_EDITOR: 'presenter' });
            const { chat, polls, editor } = policy.values;
            assert.deepEqual([chat, polls, editor], ['on', 'off', 'presenters']);
            assert.deepEqual(policy.invalid, [{ env: 'POLICY_EDITOR', value: 'presenter' }]);
        });

        it('documents every setting', () => {
            const template = read('.env.template');
            const config = read('app', 'src', 'config.template.js');
            for (const [feature, { env }] of Object.entries(FEATURES)) {
                assert.match(template, new RegExp(`^${env}=host `, 'm'));
                assert.ok(config.includes(`${feature}: process.env.${env},`), env);
            }
        });

        it('turns the buttons off for everyone without touching the configuration', () => {
            const buttons = { main: { startScreenButton: true, chatButton: true }, chat: { chatGPT: true } };
            const result = policyOf({ POLICY_SCREEN_SHARING: 'off', POLICY_AI_CHAT: 'off' }).applyToButtons(buttons);
            assert.deepEqual(result.main, { startScreenButton: false, chatButton: true });
            assert.deepEqual(result.chat, { chatGPT: false, deepSeek: false });
            assert.equal(buttons.main.startScreenButton, true);
        });
    });

    describe('room', () => {
        const env = {
            POLICY_CHAT: 'presenters',
            POLICY_POLLS: 'off',
            POLICY_EDITOR: 'on',
            POLICY_RECORDING: 'presenters',
        };

        it('no presenter can change what is locked, the rest is still theirs', () => {
            const room = createRoom(env);
            const check = () => {
                const { chat_cant_use, polls_cant_use, editor_cant_use } = room._moderator;
                assert.deepEqual([chat_cant_use, polls_cant_use, editor_cant_use], [true, true, false]);
            };
            check();
            room.updateRoomModerator({ type: 'chat_cant_use', status: false });
            room.updateRoomModerator({ type: 'editor_cant_use', status: true });
            room.updateRoomModerator({ type: 'files_cant_share', status: true });
            check();
            assert.equal(room._moderator.files_cant_share, true);
            room.updateRoomModeratorALL({ chat_cant_use: false, polls_cant_use: false, editor_cant_use: true });
            check();
        });

        it('applies off to the presenters too', () => {
            const room = createRoom(env);
            const allowed = (rule) => ['host', 'guest'].map((id) => room.isAllowedBy(rule, id));
            assert.deepEqual(allowed('chat_cant_use'), [true, false]);
            assert.deepEqual(allowed('polls_cant_use'), [false, false]);
            assert.deepEqual(allowed('editor_cant_use'), [true, true]);
        });

        it('keeps the recording limit whatever the presenters ask', () => {
            for (const [value, expected] of [
                ['on', false],
                ['presenters', true],
                ['off', true],
            ]) {
                const room = createRoom({ POLICY_RECORDING: value });
                assert.equal(room.isHostOnlyRecording(), expected);
                room.setHostOnlyRecording(!expected);
                assert.equal(room.isHostOnlyRecording(), expected, value);
            }
        });

        it('locks who can use the AI assistants, within the allowed users', () => {
            const denials = (mode) => {
                const access = new AiAccess({ chatGPT: ['alice'] }, policyOf({ POLICY_AI_CHAT: mode }).getAiMode());
                access.setMode('deepSeek', 'selected');
                assert.equal(access.canManage('deepSeek', 'host', true), mode === 'host');
                return [
                    access.getDenial('deepSeek', 'host', true),
                    access.getDenial('deepSeek', 'guest', false),
                    access.getDenial('chatGPT', 'host', true),
                ];
            };
            assert.deepEqual(denials('on'), [null, null, 'server']);
            assert.deepEqual(denials('presenters'), [null, 'server', 'server']);
            assert.deepEqual(denials('off'), ['server', 'server', 'server']);
            assert.deepEqual(denials('host'), [null, 'moderator', 'server']);
        });
    });

    it('server: a presenter can not use what is off, nor unlock it', () => {
        const slice = (start, end) => serverSource.slice(serverSource.indexOf(start), serverSource.indexOf(end));
        const room = createRoom({
            POLICY_WHITEBOARD: 'off',
            POLICY_EDITOR: 'off',
            POLICY_MEDIA_SHARING: 'off',
            POLICY_SCREEN_SHARING: 'off',
        });
        const relayed = [];
        room.broadCast = (from, event) => relayed.push(event);
        room.getPeer = () => ({ peer_name: 'host', peer_info: { peer_name: 'host' } });
        const handlers = {};
        const context = vm.createContext({
            socket: { id: 'host', room_id: 'room', on: (event, handler) => (handlers[event] = handler) },
            log: { debug: noop },
            checkXSS: (data) => data,
            isValidHttpURL: () => true,
            Validator: { isValidData: () => true, sanitizeWbCanvasJson: (data) => data },
            roomExists: () => true,
            getRoom: () => room,
            getPeer: () => room.getPeer(),
            isPeerPresenter: () => true,
        });
        vm.runInContext(
            slice("        socket.on('updateRoomModerator',", "        socket.on('updateRoomModeratorALL',") +
                slice("        socket.on('shareVideoAction',", '        // Video drawing overlay') +
                slice('        const getEditorSender =', "        socket.on('disconnect',") +
                slice('    // Returns the moderator policy that forbids', '    // Socket-bound presenter check'),
            context
        );
        handlers.updateRoomModerator({ moderator: { type: 'whiteboard_cant_use', status: false } });
        handlers.shareVideoAction({ action: 'open', peer_id: 'all', video_url: 'https://a.b/c.mp4' });
        handlers.wbCanvasToJson({ objects: [] });
        handlers.whiteboardObject({ action: 'remove', object_id: 'x' });
        handlers.whiteboardAction({ action: 'clear' });
        handlers.editorChange({ ops: [] });
        handlers.editorActions({ action: 'open' });
        handlers.editorUpdate({ ops: [] });
        assert.deepEqual(relayed, []);
        assert.equal(
            context.getBlockingMediaPolicy(room, {}, { id: 'host' }, 'video', 'screenType'),
            'screen_cant_share'
        );
        assert.equal(context.getBlockingMediaPolicy(room, {}, { id: 'host' }, 'video', 'videoType'), null);
    });

    describe('client', () => {
        function setup({ presenter, rules }) {
            const { document } = new JSDOM('').window;
            const context = vm.createContext({
                window: { location: { origin: 'https://localhost:3010' } },
                document,
                console: { log: noop, warn: noop, error: noop, info: noop },
                isPresenter: presenter,
                userName: {},
                setMyPeerName: (name) => (context.assigned = name),
                filterXSS: (text) => text,
                WaitingMessages: class {},
            });
            vm.runInContext(`${read('public', 'js', 'RoomClient.js')}; globalThis.RoomClient = RoomClient;`, context);
            const client = Object.create(context.RoomClient.prototype);
            Object.assign(client, { _moderator: {}, featurePolicy: { rules, recording: 'host' } });
            return { client, context };
        }

        it('limits the guests, and the presenters only for what is off, whatever the moderator chose', () => {
            const rules = { chat_cant_use: 'presenters', polls_cant_use: 'off', editor_cant_use: 'on' };
            const active = (presenter) => {
                const { client } = setup({ presenter, rules });
                client._moderator = { editor_cant_use: true, snapshot_cant_take: true };
                return ['chat', 'polls', 'editor', 'snapshot'].filter((feature) => client.isGuestFeatureOff(feature));
            };
            assert.deepEqual(active(false), ['chat', 'polls', 'snapshot']);
            assert.deepEqual(active(true), ['polls']);
        });

        it('uses the name the server assigned to a login, the one its identity checks expect', () => {
            const { client, context } = setup({ presenter: true, rules: {} });
            Object.assign(client, { peer_name: 'typed', peer_info: { peer_name: 'typed' }, room_id: 'room' });
            client.adoptServerName('Alice Smith');
            assert.deepEqual(
                [client.peer_name, client.peer_info.peer_name, context.assigned],
                ['Alice Smith', 'Alice Smith', 'Alice Smith']
            );
        });
    });
});
