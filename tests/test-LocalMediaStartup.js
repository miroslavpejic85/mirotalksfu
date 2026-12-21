'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');

describe('local media startup', () => {
    const context = vm.createContext({
        console: { log() {}, warn() {}, error() {} },
        microphoneSelect: { value: 'mic' },
        videoSelect: { value: 'cam' },
        isEnumerateAudioDevices: true,
        isEnumerateVideoDevices: true,
        startAudioButton: {},
        setColor() {},
        updateMediaUnavailableUI() {},
    });
    const { RoomClient, mediaType } = vm.runInContext(`${source}; ({ RoomClient, mediaType })`, context);

    for (const muted of [false, true]) {
        it(`starts the camera even if microphone capture fails (muted: ${muted})`, async () => {
            const client = Object.assign(Object.create(RoomClient.prototype), {
                isAudioAllowed: !muted,
                isVideoAllowed: true,
                _moderator: {},
                producerExist: () => false,
                produce: sinon.stub(),
            });
            client.produce.withArgs(mediaType.audio).rejects(new Error('Microphone busy'));
            client.produce.withArgs(mediaType.video).resolves({});

            await client.startLocalMedia();

            sinon.assert.calledWith(client.produce, mediaType.audio, 'mic');
            sinon.assert.calledWith(client.produce, mediaType.video, 'cam');
        });
    }
});
