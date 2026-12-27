'use strict';

// npx mocha tests/test-GuestPermissions.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const Room = require('../app/src/Room');
const ServerApi = require('../app/src/ServerApi');
const { FeaturePolicy } = require('../app/src/FeaturePolicy');
const { PRESETS, parseGuestPermissions } = require('../app/src/GuestPermissions');
const { getBreakoutMainRoomId } = require('../app/src/BreakoutAccess');

const read = (...file) => fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
const serverSource = read('app', 'src', 'Server.js');
const clientSource = read('public', 'js', 'RoomClient.js');
const rulesSource = read('public', 'js', 'Rules.js');
const permissionsSource = read('public', 'js', 'GuestPermissions.js');
const roomHtml = read('public', 'views', 'Room.html');
const noop = () => {};

describe('guest permissions', () => {
    describe('server', () => {
        const slice = (event, next) =>
            serverSource.slice(
                serverSource.indexOf(`        socket.on('${event}',`),
                serverSource.indexOf(`        socket.on('${next}',`)
            );

        function setup(peerId) {
            const sent = [];
            const room = Object.create(Room.prototype);
            Object.assign(room, {
                id: 'room',
                featurePolicy: new FeaturePolicy({}, {}),
                _moderator: {},
                isModeratorSet: false,
                clearVideoTextAnnotations: noop,
                clearVideoDrawingAnnotations: noop,
                peers: new Map(
                    ['host', 'cohost', 'guest', 'guest2'].map((id) => [
                        id,
                        { peer_name: id, peer_presenter: id.includes('host'), producers: new Map() },
                    ])
                ),
                send: (to, event, data) => sent.push({ to, event, data }),
            });
            const handlers = {};
            const isPresenter = () => peerId.includes('host');
            const socket = {
                id: peerId,
                room_id: 'room',
                on: (event, handler) => (handlers[event] = handler),
                emit: (event, data) => sent.push({ to: peerId, event, data }),
            };
            const context = vm.createContext({
                socket,
                AI_PROVIDERS: {},
                log: { debug: noop, warn: noop },
                roomExists: () => true,
                checkXSS: (data) => data,
                Validator: { isValidData: () => true },
                getRoom: () => room,
                getRoomAndPeer: () => ({ room, peer: room.peers.get(peerId) }),
                isPeerPresenter: isPresenter,
                isRoomPresenter: isPresenter,
                RoomPolls: { isThrottled: () => false },
                roomList: new Map([['room', room]]),
                getBreakoutMainRoomId,
                CLIENT_BLOCKED_PEER_INFO_TYPES: new Set(),
                getPeer: () => room.peers.get(peerId),
                config: {},
            });
            vm.runInContext(
                slice('updateRoomModerator', 'updateAIAccess') +
                    slice('updatePeerInfo', 'updateRoomNotifications') +
                    slice('cmd', 'roomAction') +
                    serverSource.slice(
                        serverSource.indexOf('    // The rules of a main room changed'),
                        serverSource.indexOf('    function inheritAIAccess(room)')
                    ) +
                    slice('message', 'chatTyping') +
                    slice('updatePoll', 'editPoll'),
                context
            );
            const receivers = (event) => sent.filter((item) => item.event === event).map(({ to }) => to);
            return { room, handlers, sent, receivers, context };
        }

        it('keeps the chat between the presenters, in both directions', () => {
            for (const [from, to, expected] of [
                ['host', 'all', ['cohost']],
                ['host', 'guest', []],
                ['host', 'cohost', ['cohost']],
                ['guest', 'all', []],
                ['guest', 'host', []],
            ]) {
                const { room, handlers, receivers } = setup(from);
                room._moderator.chat_cant_use = true;
                handlers.message({ peer_name: from, to_peer_id: to, peer_msg: 'hi' });
                assert.deepEqual(receivers('message'), expected, `${from} -> ${to}`);
            }
        });

        it('sends the polls only to who can use them', () => {
            const { room, handlers, receivers } = setup('guest');
            room.getPolls = () => [{}];
            room.convertPolls = (polls) => polls;
            handlers.updatePoll();
            assert.deepEqual(receivers('updatePolls'), ['guest']);
            room._moderator.polls_cant_use = true;
            handlers.updatePoll();
            assert.equal(receivers('updatePolls').length, 1);
            room.sendToAll('updatePolls', [], 'polls_cant_use');
            assert.deepEqual(receivers('updatePolls').slice(1), ['host', 'cohost']);
        });

        it('ends the screens of the guests, with their audio, and nothing else', () => {
            const { room, handlers } = setup('host');
            const closed = [];
            for (const id of ['cohost', 'guest']) {
                const peer = room.peers.get(id);
                for (const [kind, mediaType] of [
                    ['video', 'videoType'],
                    ['video', 'screenType'],
                    ['audio', 'audioTab'],
                ]) {
                    const producer = { id: `${id}-${mediaType}`, kind, appData: { mediaType } };
                    peer.producers.set(producer.id, producer);
                }
                peer.closeProducer = (producerId) => closed.push(producerId);
                peer.updatePeerInfo = (data) => closed.push(data.status);
            }
            handlers.updateRoomModerator({ moderator: { type: 'screen_cant_share', status: false } });
            assert.deepEqual(closed, []);
            handlers.updateRoomModerator({ moderator: { type: 'screen_cant_share', status: true } });
            assert.deepEqual(closed, ['guest-screenType', false, 'guest-audioTab']);
        });

        it('stops reactions, raised hands and transcripts of the guests only', () => {
            for (const [from, expected] of [
                ['guest', [0, 0, 0, 1]],
                ['host', [3, 3, 1, 1]],
            ]) {
                const { room, handlers, receivers } = setup(from);
                Object.assign(room._moderator, {
                    reactions_cant_send: true,
                    hand_cant_raise: true,
                    transcription_cant_use: true,
                });
                const hands = [];
                room.peers.get(from).updatePeerInfo = ({ status }) => hands.push(status);
                room.broadCastRaisedHand = (id, event) => room.broadCast(id, event);
                const count = (event) => receivers(event).length;

                handlers.cmd({ type: 'roomEmoji', broadcast: true });
                const reactions = count('cmd');
                handlers.updatePeerInfo({ type: 'hand', status: true, broadcast: true });
                const raised = count('updatePeerInfo');
                handlers.cmd({ type: 'transcript', broadcast: true });
                const transcripts = count('cmd') - reactions; // from the host to the other presenter only
                handlers.updatePeerInfo({ type: 'hand', status: false });
                assert.deepEqual([reactions, raised, transcripts, hands.filter((up) => !up).length], expected, from);
            }
        });

        it('breakout rooms follow the main room, but people can talk there', () => {
            const { room, handlers, context } = setup('host');
            const events = [];
            const breakout = Object.create(Room.prototype);
            Object.assign(breakout, {
                id: 'room_breakout_1',
                featurePolicy: room.featurePolicy,
                _hostOnlyRecording: false,
                _moderator: { chat_cant_use: false, audio_cant_unmute: false, audio_start_muted: false },
                peers: new Map(),
                sendToAll: (event) => events.push(event),
            });
            room._hostOnlyRecording = false;
            context.roomList.set(breakout.id, breakout);
            handlers.updateRoomModeratorALL({
                moderator: { chat_cant_use: true, audio_cant_unmute: true, audio_start_muted: true },
            });
            assert.deepEqual(breakout._moderator, {
                chat_cant_use: true,
                audio_cant_unmute: false,
                audio_start_muted: false,
            });
            assert.equal(breakout.isModeratorSet, true);
            handlers.updateRoomModerator({ moderator: { type: 'chat_cant_use', status: false } });
            assert.equal(breakout._moderator.chat_cant_use, false);
            assert.deepEqual(events, ['updateRoomModeratorALL', 'updateRoomModeratorALL']);
        });

        describe('permissions in the API token', () => {
            it('accepts a preset, single permissions, or both', () => {
                assert.deepEqual(parseGuestPermissions('open'), { rules: {}, hostOnlyRecording: false });
                assert.deepEqual(parseGuestPermissions({ chat: false, polls: true, microphone: false }), {
                    rules: { chat_cant_use: true, polls_cant_use: false, audio_cant_unmute: true },
                    hostOnlyRecording: undefined,
                });
                const { rules, hostOnlyRecording } = parseGuestPermissions({
                    preset: 'private',
                    recording: true,
                    snapshot: true,
                    screen: false,
                });
                assert.equal(hostOnlyRecording, false);
                assert.deepEqual(
                    [rules.snapshot_cant_take, rules.screen_cant_share, rules.chat_cant_save],
                    [false, true, true]
                );
            });

            it('refuses what it does not know instead of leaving the room open', () => {
                const api = new ServerApi('host', 'key');
                for (const permissions of [
                    'webinars',
                    { chatt: false },
                    { chat: 'false' },
                    { preset: 1 },
                    [],
                    null,
                    5,
                ]) {
                    assert.ok(api.checkPermissions({ permissions }).error, JSON.stringify(permissions));
                }
                assert.deepEqual(api.checkPermissions({}), {});
                assert.deepEqual(api.checkPermissions(undefined), {});
            });

            it('starts the room with them once, within the server policy', () => {
                const { room } = setup('guest');
                room.featurePolicy = new FeaturePolicy({}, { POLICY_CHAT: 'on', POLICY_RECORDING: 'presenters' });
                const apply = (permissions) => room.applyGuestPermissions(parseGuestPermissions(permissions));
                assert.equal(apply({ chat: false, polls: false, recording: true }), true);
                assert.deepEqual([room._moderator.chat_cant_use, room._moderator.polls_cant_use], [false, true]);
                assert.equal(room.isHostOnlyRecording(), true);
                assert.equal(apply('open'), false);
                assert.equal(room._moderator.polls_cant_use, true);
            });

            it('has the same presets as the settings', () => {
                const client = vm.runInNewContext(`${permissionsSource}; JSON.stringify(guestPresets)`);
                const expected = Object.fromEntries(
                    Object.entries(PRESETS).map(([name, { rules, recording }]) => [
                        name,
                        { rules: [...rules], hostOnlyRecording: !recording },
                    ])
                );
                assert.deepEqual(JSON.parse(client), expected);
            });
        });

        it('a presenter that joins later does not replace the rules of the room', () => {
            const { room, handlers, sent, receivers } = setup('cohost');
            handlers.updateRoomModeratorALL({ initial: true, moderator: { chat_cant_use: true } });
            assert.equal(room._moderator.chat_cant_use, true);
            assert.deepEqual(receivers('updateRoomModeratorALL'), ['host', 'guest', 'guest2']);

            sent.length = 0;
            handlers.updateRoomModeratorALL({ initial: true, moderator: { chat_cant_use: false } });
            assert.equal(room._moderator.chat_cant_use, true);
            assert.deepEqual(receivers('updateRoomModeratorALL'), ['cohost']);
            assert.equal(sent[0].data.chat_cant_use, true);

            handlers.updateRoomModeratorALL({ initial: false, moderator: { chat_cant_use: false } });
            assert.equal(room._moderator.chat_cant_use, false);
        });
    });

    describe('client', () => {
        function setup({ presenter = false } = {}) {
            const { document } = new JSDOM('').window;
            const calls = [];
            const context = vm.createContext({
                window: { location: { origin: 'https://localhost:3010' } },
                document,
                console: { log: noop, info: noop, warn: noop, error: noop },
                isPresenter: presenter,
                isRulesActive: true,
                isParticipantsListOpen: false,
                rc: { roomMessage: noop },
                BUTTONS: { main: { chatButton: true } },
                elemDisplay: noop,
                pollsContainer: { innerHTML: 'poll' },
                quill: { getText: () => '\n', enable: (status) => calls.push(`editor ${status}`) },
                wbIsOpen: true,
                wbCanvas: { getObjects: () => context.drawings },
                drawings: [{}],
                updateWhiteboardAccess: noop,
                toggleWhiteboard: () => calls.push('close whiteboard'),
                emojiPickerContainer: { style: { display: 'none' } },
                syncGestureHandRaise: noop,
            });
            vm.runInContext(`${clientSource}; globalThis.RoomClientForTest = RoomClient;`, context);
            const client = Object.create(context.RoomClientForTest.prototype);
            Object.assign(client, {
                _moderator: {},
                featurePolicy: { rules: {}, recording: 'host' },
                stopChatTyping: noop,
                sidePanelsBehind: [{ name: 'chat' }, { name: 'poll' }],
                producerLabel: new Map([['screenType', 'id']]),
                socket: { emit: (event) => calls.push(`emit ${event}`) },
                userLog: (type) => calls.push(type),
                closeProducer: (type) => calls.push(`close ${type}`),
                toggleChat: () => calls.push('close chat'),
                togglePoll: () => calls.push('close polls'),
                toggleEditor: () => calls.push('close editor'),
                isChatOpen: true,
                isPollOpen: true,
                isEditorOpen: true,
                peer_info: { peer_hand: true },
                updatePeerInfo: (name, id, type, status) => calls.push(`${type} ${status}`),
                transcription: {
                    isHidden: false,
                    isRunning: () => true,
                    stop: () => calls.push('stop transcription'),
                    toggle: () => calls.push('close transcription'),
                },
            });
            const setRule = (type, status) => client.handleUpdateRoomModerator({ type, status });
            return { client, context, calls, setRule, classes: () => [...document.body.classList] };
        }

        it('hides a feature and ends what the guest is using', () => {
            const { client, calls, setRule, classes } = setup();
            for (const [rule, className, expected] of [
                ['screen_cant_share', 'guest-no-screen', ['close screenType']],
                ['chat_cant_use', 'guest-no-chat', ['close chat']],
                ['polls_cant_use', 'guest-no-polls', ['close polls']],
                ['whiteboard_cant_use', 'guest-no-whiteboard', []], // shows something: stays open, read-only
                ['editor_cant_use', 'guest-no-editor', ['editor false', 'close editor']],
                ['snapshot_cant_take', 'guest-no-snapshot', []],
                ['reactions_cant_send', 'guest-no-reactions', []],
                ['hand_cant_raise', 'guest-no-hand', ['hand false']],
                ['transcription_cant_use', 'guest-no-transcription', ['stop transcription', 'close transcription']],
            ]) {
                calls.length = 0;
                setRule(rule, true);
                setRule(rule, true);
                assert.deepEqual(calls, expected, rule);
                assert.ok(classes().includes(className), rule);
            }
            assert.deepEqual(client.sidePanelsBehind, []);
            assert.equal(client.isGuestFeatureBlocked('snapshot'), true);
            assert.equal(calls.at(-1), 'warning');
        });

        it('brings the polls back when allowed again', () => {
            const { calls, setRule, classes } = setup();
            setRule('polls_cant_use', true);
            calls.length = 0;
            setRule('polls_cant_use', false);
            assert.deepEqual(calls, ['emit updatePoll', 'emit quiz']);
            assert.deepEqual(classes(), []);
        });

        it('never limits the presenters, until they go back to guest', () => {
            const { client, context, calls, classes } = setup({ presenter: true });
            client.getModeratorData = (data) => data;
            client.updateRoomModerator({ type: 'chat_cant_use', status: true });
            client.updateGuestPermissions();
            assert.deepEqual(calls, ['emit updateRoomModerator']);
            assert.equal(client.isChatAvailable(), true);

            context.isPresenter = false;
            client.updateGuestPermissions();
            assert.deepEqual(classes(), ['guest-no-chat']);
            assert.equal(client.isChatAvailable(), false);
        });
    });

    describe('settings', () => {
        function setup(settings = {}, { rules = {}, recording = 'host' } = {}) {
            const { window } = new JSDOM(roomHtml, { runScripts: 'outside-only' });
            const emitted = [];
            const elements = [...window.document.querySelectorAll('#mySettings [id]')].map(({ id }) => id);
            for (const id of elements) window[id] = window.document.getElementById(id);
            Object.assign(window, {
                rc: {
                    featurePolicy: { rules, recording },
                    isRuleLocked: (rule) => rule in rules,
                    isRecordingLocked: () => recording !== 'host',
                    updateRoomModerator: (data) => emitted.push({ ...data }),
                    updateRoomModeratorALL: (data) => emitted.push({ ...data }),
                    roomMessage: noop,
                    sound: noop,
                    syncAIAccess: noop,
                },
                localStorageSettings: { ...settings },
                lS: { setSettings: noop },
                userLog: noop,
                isTranscriptionEnabled: true,
            });
            window.eval(`${permissionsSource}\n${rulesSource}
                window.api = { handleGuestPermissions, loadModeratorData, getModeratorData, updateModeratorSwitchUI,
                    disable: (group, name) => (BUTTONS[group][name] = false) };`);
            const { api } = window;
            const { guestPresetSelect: select } = window;
            const toggle = (id) => window[id].click();
            const choose = (preset) => {
                select.value = preset;
                select.dispatchEvent(new window.Event('change', { bubbles: true }));
            };
            return { window, api, select, emitted, toggle, choose };
        }

        it('a switch turned off is a rule turned on, sent and remembered', () => {
            const { window, api, select, emitted, toggle } = setup();
            api.loadModeratorData();
            api.handleGuestPermissions();
            assert.equal(select.value, 'open');

            toggle('switchGuestChat');
            assert.deepEqual(emitted, [{ type: 'chat_cant_use', status: true }]);
            assert.equal(window.localStorageSettings.moderator_chat_cant_use, true);
            assert.equal(select.value, 'custom');

            // Changed by another presenter
            api.updateModeratorSwitchUI('chat_cant_use', false);
            assert.equal(window.switchGuestChat.checked, true);
            assert.equal(select.value, 'open');
        });

        it('keeps the choices saved before this card', () => {
            const { window, api } = setup({ moderator_screen_cant_share: true, moderator_files_cant_share: true });
            api.loadModeratorData();
            const off = ['Screen', 'Files', 'Media', 'Chat'].filter((name) => !window[`switchGuest${name}`].checked);
            assert.deepEqual(off, ['Screen', 'Files']);
        });

        it('a preset replaces every restriction, and keeps how people join', () => {
            const { window, api, select, emitted, choose } = setup({
                moderator_chat_cant_privately: true,
                moderator_audio_start_muted: true,
            });
            api.loadModeratorData();
            api.handleGuestPermissions();
            for (const preset of ['webinar', 'private', 'open']) {
                choose(preset);
                assert.equal(select.value, preset);
                assert.equal(window.switchHostOnlyRecording.checked, preset === 'private');
                const rules = emitted.at(-1);
                assert.equal(rules.audio_start_muted, true);
                assert.equal(rules.chat_cant_privately, false);
                assert.equal(rules.whiteboard_cant_use, preset === 'webinar');
                assert.equal(rules.snapshot_cant_take, preset === 'private');
                assert.equal(window.localStorageSettings.moderator_snapshot_cant_take, preset === 'private');
            }
        });

        it('shows what is off for everyone as locked, although its button is disabled', () => {
            const { window, api } = setup({}, { rules: { screen_cant_share: 'off' } });
            api.disable('main', 'startScreenButton');
            window.rc.featurePolicy = { rules: {}, recording: 'host' }; // known only after the join
            api.handleGuestPermissions();
            window.rc.featurePolicy = { rules: { screen_cant_share: 'off' }, recording: 'host' };
            api.loadModeratorData();
            assert.equal(window.switchGuestScreen.closest('tr').classList.contains('hidden'), false);
            assert.equal(window.switchGuestScreen.disabled, true);
        });

        it('shows what the server owner locked, and presets leave it alone', () => {
            const saved = { moderator_snapshot_cant_take: false, moderator_chat_cant_save: false };
            const { window, api, select, emitted, toggle, choose } = setup(saved, {
                rules: { snapshot_cant_take: 'presenters', chat_cant_save: 'off', polls_cant_use: 'on' },
                recording: 'presenters',
            });
            api.loadModeratorData();
            api.handleGuestPermissions();
            const locked = ['switchGuestSnapshot', 'switchGuestPolls', 'switchEveryoneCantSaveChat'];
            const state = () => locked.map((id) => [window[id].checked, window[id].disabled]);
            const expected = [
                [false, true],
                [true, true],
                [true, true],
            ];
            assert.deepEqual(state(), expected);
            assert.equal(window.switchHostOnlyRecording.checked && window.switchHostOnlyRecording.disabled, true);
            assert.equal(window.guestPresetLockedHint.classList.contains('hidden'), false);
            assert.equal(select.value, 'open');

            toggle('switchGuestSnapshot');
            assert.equal(emitted.length, 0);
            for (const preset of ['webinar', 'open']) {
                choose(preset);
                assert.deepEqual(state(), expected);
                assert.equal(select.value, preset);
            }
            assert.equal(window.localStorageSettings.moderator_snapshot_cant_take, false);

            api.loadModeratorData(); // again after a role change: one hint for each row
            assert.equal(window.switchGuestSnapshot.closest('tr').querySelectorAll('.policy-hint').length, 1);
        });

        it('does not offer what is disabled on the server', () => {
            const { window, api } = setup();
            api.disable('main', 'pollButton');
            api.handleGuestPermissions();
            const isHidden = (id) => window[id].closest('tr').classList.contains('hidden');
            assert.deepEqual([isHidden('switchGuestPolls'), isHidden('switchGuestEditor')], [true, false]);
        });
    });
});
