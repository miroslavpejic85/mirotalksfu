'use strict';

// npx mocha tests/test-SoundEvents.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function loadSoundEvents() {
    const window = {};
    vm.runInNewContext(read('public/js/SoundEvents.js'), { window, performance });
    return window.SoundEvents;
}

function loadSoundsConfig(env) {
    const source = read('app/src/config.template.js');
    const start = source.indexOf('sounds: {');
    const body = source.slice(start, source.indexOf('\n            },', start));
    return vm.runInNewContext(`({ ${body}\n } })`, { process: { env }, Math, Number }).sounds;
}

describe('SoundEvents (meeting sounds per event)', () => {
    let soundEvents;

    beforeEach(() => {
        soundEvents = loadSoundEvents();
    });

    it('follows locked, user choice, broadcast mode, then the server default', () => {
        const isEnabled = (state) => soundEvents.isEnabled('chatPublic', state);
        assert.equal(isEnabled({}), true);
        assert.equal(isEnabled({ config: { chatPublic: false } }), false);
        assert.equal(isEnabled({ config: { chatPublic: true }, isBroadcasting: true }), false);
        assert.equal(isEnabled({ choices: { chatPublic: true }, isBroadcasting: true }), true);
        assert.equal(isEnabled({ config: { chatPublic: false }, choices: { chatPublic: true } }), true);
        assert.equal(isEnabled({ config: { chatPublic: false, locked: true }, choices: { chatPublic: true } }), false);
        assert.equal(isEnabled({ config: { chatPublic: true, locked: true }, isBroadcasting: true }), true);
    });

    it('silences only public chat, participants and reactions in broadcast mode', () => {
        const silent = soundEvents.EVENTS.filter((event) => !soundEvents.isEnabled(event, { isBroadcasting: true }));
        assert.deepEqual([...silent], ['chatPublic', 'participants', 'reactions']);
    });

    it('plays one chat sound per interval, without private messages being hidden by public ones', () => {
        const state = { config: { chatInterval: 5 } };
        const play = (event, now) => soundEvents.shouldPlay('message', event, state, now);
        assert.equal(play('chatPublic', 0), true);
        assert.equal(play('chatPublic', 4999), false);
        assert.equal(play('chatPrivate', 4999), true);
        assert.equal(play('chatPublic', 5000), true);
    });

    it('does not limit the other events, nor the chat when the interval is 0', () => {
        assert.equal(soundEvents.shouldPlay('raiseHand', undefined, {}, 0), true);
        assert.equal(soundEvents.shouldPlay('raiseHand', undefined, {}, 1), true);
        const state = { config: { chatInterval: 0 } };
        assert.equal(soundEvents.shouldPlay('message', 'chatPrivate', state, 0), true);
        assert.equal(soundEvents.shouldPlay('message', 'chatPrivate', state, 0), true);
    });

    it('never silences alerts through the events', () => {
        const config = Object.fromEntries(soundEvents.EVENTS.map((event) => [event, false]));
        assert.equal(soundEvents.shouldPlay('alert', undefined, { config }), true);
        assert.equal(soundEvents.shouldPlay('click', undefined, { config }), false);
    });

    it('reads the server defaults from the environment', () => {
        assert.equal(loadSoundsConfig({}).chatPublic, true);
        assert.equal(loadSoundsConfig({}).chatInterval, 5);
        assert.equal(loadSoundsConfig({}).locked, false);
        const config = loadSoundsConfig({
            SOUND_CHAT_PUBLIC: 'false',
            SOUND_CHAT_INTERVAL: '0',
            SOUND_LOCKED: 'true',
        });
        assert.equal(config.chatPublic, false);
        assert.equal(config.chatInterval, 0);
        assert.equal(config.locked, true);
    });

    it('only plays sound files that exist', () => {
        const names = ['Room', 'RoomClient', 'Transcription', 'SpeechRec'].flatMap((file) =>
            [...read(`public/js/${file}.js`).matchAll(/\bsound\('(\w+)'(?!, options)/g)].map((m) => m[1])
        );
        assert.ok(names.includes('notify'));
        const missing = names.filter((name) => !fs.existsSync(path.join(ROOT, 'public/sounds', `${name}.wav`)));
        assert.deepEqual(missing, []);
    });

    it('has a settings switch for every event', () => {
        const switches = [...read('public/views/Room.html').matchAll(/data-sound-event="(\w+)"/g)].map((m) => m[1]);
        assert.deepEqual(switches, [...soundEvents.EVENTS]);
    });
});
