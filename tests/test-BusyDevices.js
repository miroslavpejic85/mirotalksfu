'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');

const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/Room.js'), 'utf8');
const start = roomSource.indexOf('async function refreshMyVideoDevices()');
const end = roomSource.indexOf('function setupInitButtons()');
const deviceSource =
    roomSource.slice(start, end) +
    roomSource.slice(
        roomSource.indexOf('async function setSelectsInit('),
        roomSource.indexOf('function refreshLsDevices()')
    );

function domError(name) {
    const err = new Error(name);
    err.name = name;
    return err;
}

function createSelect() {
    const select = {
        options: [],
        selectedIndex: 0,
        disabled: false,
        set innerHTML(_) {
            this.options.length = 0;
        },
        appendChild(option) {
            this.options.push(option);
        },
        get length() {
            return this.options.length;
        },
        get value() {
            return this.options[this.selectedIndex]?.value ?? '';
        },
    };
    return select;
}

function createStream(deviceId) {
    const track = { stop: sinon.spy(), getSettings: () => ({ deviceId }) };
    return { getTracks: () => [track], track };
}

describe('busy or broken default media devices', () => {
    let context;
    let getUserMedia;

    function setup({ devices, getUserMediaImpl }) {
        getUserMedia = sinon.spy(getUserMediaImpl);
        context = vm.createContext({
            navigator: {
                mediaDevices: {
                    getUserMedia,
                    enumerateDevices: async () => devices,
                },
            },
            document: { createElement: () => ({ value: '', innerText: '' }) },
            console: { log() {}, warn() {}, error() {} },
            lS: { DEVICES_COUNT: { video: 0, audio: 0, speaker: 0 }, getLocalStorageDevices() {} },
            localStorageDevices: { video: { select: null }, audio: { select: 'removed' }, speaker: { select: null } },
            refreshLsDevices() {},
            isDirectJoin: false,
            changeCamera: sinon.spy(),
            videoSelect: createSelect(),
            initVideoSelect: createSelect(),
            microphoneSelect: createSelect(),
            initMicrophoneSelect: createSelect(),
            speakerSelect: createSelect(),
            initSpeakerSelect: createSelect(),
            speakerSelectDiv: {},
            sinkId: true,
            isVideoAllowed: false,
            isAudioAllowed: false,
            isEnumerateVideoDevices: false,
            isEnumerateAudioDevices: false,
            mediaErrors: { audio: null, video: null },
            unusableSavedDevices: { audio: false, video: false },
            hide() {},
            updateDeviceSettingsVisibility() {},
            getMicrophoneVolumeIndicator: async () => {},
        });
        vm.runInContext(deviceSource, context);
    }

    const cameras = [
        { kind: 'videoinput', deviceId: 'cam-default', label: 'OBS Busy Camera' },
        { kind: 'videoinput', deviceId: 'cam-2', label: 'USB Camera' },
    ];

    it('allows joining without video when the camera becomes busy after enumeration', async () => {
        setup({
            devices: cameras,
            getUserMediaImpl: async ({ video }) => {
                if (video === true) return createStream('cam-default');
                throw domError('NotReadableError');
            },
        });
        await context.initEnumerateVideoDevices();
        Object.assign(context, {
            initStream: null,
            joinRoomWithScreen: false,
            isInitVideoLoaded: false,
            initAudioVideoButton: {},
            initVideoOffShow() {},
            elemDisplay() {},
            updateMediaUnavailableUI: sinon.spy(),
            handleMediaError: (_, error) => {
                throw error;
            },
        });
        vm.runInContext(
            roomSource.slice(
                roomSource.indexOf('async function changeCamera('),
                roomSource.indexOf('function detectCameraFacingMode(')
            ),
            context
        );

        await context.changeCamera(context.initVideoSelect.value);
        assert.equal(context.isVideoAllowed, false);
        assert.equal(context.isInitVideoLoaded, true);
        assert.equal(context.isEnumerateVideoDevices, false);
        assert.equal(context.mediaErrors.video, 'NotReadableError');
        sinon.assert.calledOnce(context.updateMediaUnavailableUI);
    });

    it('uses another camera when the default camera is busy', async () => {
        setup({
            devices: cameras,
            getUserMediaImpl: async (constraints) => {
                if (constraints.video === true) throw domError('NotReadableError');
                if (constraints.video.deviceId.exact === 'cam-2') return createStream('cam-2');
                throw domError('NotReadableError');
            },
        });

        await context.initEnumerateVideoDevices();

        assert.equal(context.isVideoAllowed, true);
        assert.equal(context.videoSelect.options.length, 2);
        assert.equal(context.initVideoSelect.options.length, 2);
        assert.equal(context.videoSelect.value, 'cam-2');

        await context.setSelectsInit();
        assert.equal(context.videoSelect.value, 'cam-2');
        sinon.assert.calledWithExactly(context.changeCamera, 'cam-2');
    });

    it('uses a working camera when the saved camera is busy, keeping the preference', async () => {
        setup({
            devices: cameras,
            getUserMediaImpl: async ({ video }) => {
                if (video === true) return createStream('cam-2');
                throw domError('NotReadableError');
            },
        });
        context.localStorageDevices.video.select = 'cam-default';

        await context.initEnumerateVideoDevices();
        assert.equal(getUserMedia.firstCall.args[0].video.deviceId.exact, 'cam-default');
        assert.equal(context.videoSelect.value, 'cam-2');

        const savedVideo = [];
        context.refreshLsDevices = () => savedVideo.push(context.videoSelect.value);
        context.localStorageDevices.audio.select = null;
        await context.setSelectsInit();
        assert.equal(context.videoSelect.value, 'cam-2');
        assert.equal(context.initVideoSelect.value, 'cam-2');
        sinon.assert.calledWithExactly(context.changeCamera, 'cam-2');
        // The busy camera stays the saved preference
        assert.ok(savedVideo.every((value) => value === 'cam-default'));
    });

    it('opens the saved camera directly when it works', async () => {
        setup({ devices: cameras, getUserMediaImpl: async ({ video }) => createStream(video.deviceId.exact) });
        context.localStorageDevices.video.select = 'cam-2';

        await context.initEnumerateVideoDevices();
        assert.equal(getUserMedia.callCount, 1);
        assert.equal(context.videoSelect.value, 'cam-2');

        context.localStorageDevices.audio.select = null;
        await context.setSelectsInit();
        sinon.assert.calledWithExactly(context.changeCamera, 'cam-2');
    });

    it('keeps video disallowed when no camera can be opened', async () => {
        setup({
            devices: cameras,
            getUserMediaImpl: async () => {
                throw domError('NotReadableError');
            },
        });

        await context.initEnumerateVideoDevices();

        assert.equal(context.isVideoAllowed, false);
    });

    it('does not try other cameras when permission is denied', async () => {
        setup({
            devices: cameras,
            getUserMediaImpl: async () => {
                throw domError('NotAllowedError');
            },
        });

        await context.initEnumerateVideoDevices();

        assert.equal(context.isVideoAllowed, false);
        assert.equal(getUserMedia.callCount, 1);
    });

    it('uses another microphone when the default microphone is busy', async () => {
        setup({
            devices: [
                { kind: 'audioinput', deviceId: 'default', label: 'Default' },
                { kind: 'audioinput', deviceId: 'mic-default', label: 'OBS Busy Mic' },
                { kind: 'audioinput', deviceId: 'mic-2', label: 'USB Mic' },
                { kind: 'audiooutput', deviceId: 'spk-1', label: 'Speakers' },
            ],
            getUserMediaImpl: async (constraints) => {
                if (constraints.audio === true) throw domError('NotReadableError');
                if (constraints.audio.deviceId.exact === 'mic-2') return createStream('mic-2');
                throw domError('NotReadableError');
            },
        });

        await context.initEnumerateAudioDevices();

        assert.equal(context.isAudioAllowed, true);
        assert.equal(context.microphoneSelect.value, 'mic-2');
        assert.equal(context.speakerSelect.options.length, 1);

        await context.setSelectsInit();
        assert.equal(context.microphoneSelect.value, 'mic-2');
        assert.equal(context.initMicrophoneSelect.value, 'mic-2');
    });

    it('remembers why a device is unavailable and clears it once it works', async () => {
        setup({
            devices: [{ kind: 'audioinput', deviceId: 'mic-1', label: 'Mic' }],
            getUserMediaImpl: async () => {
                throw domError('NotAllowedError');
            },
        });
        await context.initEnumerateAudioDevices();
        assert.equal(context.mediaErrors.audio, 'NotAllowedError');
        assert.equal(context.getMediaUnavailableInfo('audio').type, 'blocked');

        context.navigator.mediaDevices.getUserMedia = async () => createStream('mic-1');
        await context.initEnumerateAudioDevices();
        assert.equal(context.isAudioAllowed, true);
        assert.equal(context.mediaErrors.audio, null);
    });

    it('keeps the last error when no fallback device can be opened', async () => {
        setup({
            devices: cameras,
            getUserMediaImpl: async () => {
                throw domError('NotReadableError');
            },
        });
        await context.initEnumerateVideoDevices();
        assert.equal(context.mediaErrors.video, 'NotReadableError');
        assert.equal(context.getMediaUnavailableInfo('video').type, 'busy');
    });

    it('describes the unavailable device by error type', () => {
        setup({ devices: [], getUserMediaImpl: async () => createStream('x') });
        const cases = [
            ['video', 'NotFoundError', 'missing'],
            ['audio', 'NotReadableError', 'busy'],
            ['video', 'NotAllowedError', 'blocked'],
            ['audio', 'TypeError', 'error'],
        ];
        for (const [kind, name, type] of cases) {
            context.mediaErrors[kind] = name;
            assert.equal(context.getMediaUnavailableInfo(kind).type, type, `${kind} ${name}`);
        }
    });

    it('shows a fallback name for devices without a label', async () => {
        setup({ devices: [], getUserMediaImpl: async () => createStream('x') });
        const select = createSelect();

        await context.addChild({ kind: 'videoinput', deviceId: 'a', label: '' }, [select]);
        await context.addChild({ kind: 'audioinput', deviceId: 'b', label: '' }, [select]);
        await context.addChild({ kind: 'audiooutput', deviceId: 'c', label: '' }, [select]);

        assert.deepEqual(
            select.options.map((o) => o.innerText),
            ['camera 1', 'microphone 2', 'speaker 3']
        );
    });
});
