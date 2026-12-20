'use strict';

// npx mocha tests/test-VideoVisibility.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const Peer = require('../app/src/Peer');
const { resolveConferenceProfile } = require('../public/js/ConferenceProfile');

const root = path.join(__dirname, '..');
const roomSource = fs.readFileSync(path.join(root, 'public/js/Room.js'), 'utf8');

function extractFunction(src, name) {
    const match = src.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`));
    assert.ok(match, `${name} not found`);
    return match[0];
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Video visibility (pause hidden remote videos, layer by tile size)', () => {
    let observers;
    let VideoVisibility;

    before(() => {
        observers = [];
        global.IntersectionObserver = class {
            constructor(callback) {
                this.callback = callback;
                observers.push(this);
            }
            observe() {}
            unobserve() {}
        };
        VideoVisibility = require('../public/js/VideoVisibility');
    });

    after(() => delete global.IntersectionObserver);

    const element = (height) => ({ getBoundingClientRect: () => ({ height }) });
    const intersect = (vv, target, isIntersecting, height = 300) =>
        vv.intersectionObserver.callback([
            { target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0, boundingClientRect: { height } },
        ]);

    it('maps the rendered tile height to a simulcast layer', () => {
        assert.equal(VideoVisibility.qualityFor(120), 'low');
        assert.equal(VideoVisibility.qualityFor(300), 'medium');
        assert.equal(VideoVisibility.qualityFor(720), 'high');
        assert.equal(VideoVisibility.qualityFor(180, 3), 'medium', 'high-DPI screens need a sharper layer');
    });

    it('pauses a tile that stays hidden, resumes it at once and skips redundant updates', async () => {
        const sent = [];
        const vv = new VideoVisibility({
            send: async (id, state) => sent.push([id, state]),
            hideDelay: 20,
            debounce: 0,
        });
        const tile = element(120);
        vv.observe('c1', tile);

        intersect(vv, tile, true, 120);
        await tick(5);
        assert.deepEqual(sent, [['c1', { visible: true, quality: 'low' }]]);

        intersect(vv, tile, false);
        intersect(vv, tile, true, 120);
        await tick(30);
        assert.equal(sent.length, 1, 'a short hide (scroll) does not pause, same state is not re-sent');

        intersect(vv, tile, false);
        await tick(30);
        assert.deepEqual([sent[1][0], sent[1][1].visible], ['c1', false]);

        intersect(vv, tile, true, 720);
        await tick(5);
        assert.deepEqual(sent[2], ['c1', { visible: true, quality: 'high' }]);

        vv.unobserve('c1');
        intersect(vv, tile, false);
        await tick(30);
        assert.equal(sent.length, 3, 'removed tiles are no longer tracked');
    });

    it('keeps videos flowing while shown in Picture-in-Picture', async () => {
        const sent = [];
        let pip = false;
        const vv = new VideoVisibility({
            send: async (id, state) => sent.push(state),
            isForcedVisible: () => pip,
            hideDelay: 0,
            debounce: 0,
        });
        const tile = element(100);
        vv.observe('c1', tile);
        pip = true;
        intersect(vv, tile, false);
        await tick(5);
        assert.deepEqual(sent, [{ visible: true, quality: 'high' }]);
        pip = false;
        vv.refresh();
        await tick(5);
        assert.equal(sent[1].visible, false);
    });
});

describe('Peer.setConsumerView', () => {
    const createConsumer = (overrides = {}) => {
        const calls = [];
        return {
            calls,
            consumer: {
                id: 'c1',
                kind: 'video',
                type: 'simulcast',
                paused: false,
                closed: false,
                rtpParameters: { encodings: [{ scalabilityMode: 'L3T3' }] },
                async pause() {
                    calls.push('pause');
                    this.paused = true;
                },
                async resume() {
                    calls.push('resume');
                    this.paused = false;
                },
                async setPreferredLayers(layers) {
                    calls.push(layers);
                },
                ...overrides,
            },
        };
    };
    const createPeer = (consumer) => {
        const peer = new Peer('peer-id', { peer_info: { peer_uuid: 'u', peer_name: 'P' } });
        peer.consumers.set(consumer.id, consumer);
        return peer;
    };

    it('pauses hidden tiles and resumes visible ones on the layer that fits', async () => {
        const { consumer, calls } = createConsumer();
        const peer = createPeer(consumer);

        await peer.setConsumerView('c1', { visible: false, quality: 'low' });
        assert.deepEqual(calls, ['pause']);

        await peer.setConsumerView('c1', { visible: true, quality: 'low' });
        assert.deepEqual(calls.slice(1), [{ spatialLayer: 0, temporalLayer: 1 }, 'resume']);

        await peer.setConsumerView('c1', { visible: true, quality: 'medium' });
        await peer.setConsumerView('c1', { visible: true, quality: 'high' });
        assert.deepEqual(calls.slice(3), [
            { spatialLayer: 1, temporalLayer: 2 },
            { spatialLayer: 2, temporalLayer: 2 },
        ]);
    });

    it('rejects audio consumers and flags missing consumers as transient', async () => {
        const { consumer } = createConsumer({ kind: 'audio' });
        const peer = createPeer(consumer);
        await assert.rejects(peer.setConsumerView('c1', { visible: false, quality: 'low' }), /Only video/);
        await assert.rejects(peer.setConsumerView('nope', { visible: false, quality: 'low' }), (err) => err.transient);
    });
});

describe('Conference profile', () => {
    it('resolves per-device defaults and ignores invalid values', () => {
        const server = {
            defaultView: 'speaker-top',
            lockView: true,
            desktop: { maxVisibleTiles: 8, videoResolution: 'hd', videoFps: 30, opusDtx: true },
            mobile: { maxVisibleTiles: 3, videoResolution: '360p', videoFps: 15, opusDtx: false },
        };
        const mobile = resolveConferenceProfile(server, true);
        assert.equal(mobile.maxVisibleTiles, 3);
        assert.equal(mobile.videoResolution, '360p');
        assert.equal(mobile.videoFps, 15);
        assert.equal(mobile.opusDtx, false);
        assert.equal(resolveConferenceProfile(server, false).opusDtx, true);

        const invalid = resolveConferenceProfile(
            { defaultView: 'bogus', lockView: true, mobile: { videoFps: -1 } },
            true
        );
        assert.equal(invalid.defaultView, '');
        assert.equal(invalid.lockView, false, 'nothing to lock to');
        assert.equal(invalid.videoFps, 20);

        assert.equal(resolveConferenceProfile({ desktop: { videoResolution: 'VGA' } }, false).videoResolution, 'vga');
        assert.equal(resolveConferenceProfile({ desktop: { videoResolution: 'bogus' } }, false).videoResolution, 'hd');

        const older = resolveConferenceProfile(null, false);
        assert.equal(older.pauseHiddenVideo, true, 'older config.js files without the section get the defaults');
        assert.equal(older.videoResolution, 'hd');
        assert.equal(older.opusStereo, true);
        assert.equal(older.opusFec, true);
        assert.equal(older.opusMaxAverageBitrate, 0);
    });

    it('resolves mic Opus options and drops out-of-range bitrates', () => {
        const voice = resolveConferenceProfile(
            { opusStereo: false, opusFec: false, opusMaxAverageBitrate: 64000 },
            true
        );
        assert.equal(voice.opusStereo, false);
        assert.equal(voice.opusFec, false);
        assert.equal(voice.opusMaxAverageBitrate, 64000);
        assert.equal(resolveConferenceProfile({ opusMaxAverageBitrate: 1000 }, false).opusMaxAverageBitrate, 0);
        assert.equal(resolveConferenceProfile({ opusMaxAverageBitrate: 999999 }, false).opusMaxAverageBitrate, 0);
    });
});

describe('Max visible tiles', () => {
    it('collapses the extra remote cameras, keeping recent speakers, and shows a +N badge', () => {
        const tiles = ['me', 'a', 'b', 'c', 'd']
            .map((id) => `<div class="Camera" data-peer-id="${id}" data-media-type="video"></div>`)
            .join('');
        const dom = new JSDOM(
            `<div id="videoMediaContainer">${tiles}<div class="Camera" data-peer-id="e" data-media-type="screen"></div></div>`,
            {
                runScripts: 'outside-only',
            }
        );
        const { window } = dom;
        window.eval(`
            var conferenceProfile = { maxVisibleTiles: 2 };
            var videoMediaContainer = document.getElementById('videoMediaContainer');
            var getId = (id) => document.getElementById(id);
            var rc = { peer_id: 'me', lastSpokeAt: new Map([['d', 2], ['c', 1]]) };
            var watchGridTilesForLimit = () => {};
            ${extractFunction(roomSource, 'applyMaxVisibleTiles')}
            ${extractFunction(roomSource, 'updateHiddenTilesBadge')}
            window.apply = () => applyMaxVisibleTiles([...videoMediaContainer.querySelectorAll('.Camera')]);
        `);
        window.apply();
        const shown = [...window.document.querySelectorAll('.Camera')]
            .filter((c) => c.style.display !== 'none')
            .map((c) => c.dataset.peerId);
        assert.deepEqual(shown, ['me', 'c', 'd', 'e'], 'self and screen shares are never collapsed');
        assert.match(window.document.getElementById('hiddenTilesBadge').textContent, /\+2/);

        window.eval(`conferenceProfile.maxVisibleTiles = 10;
            document.querySelectorAll('.Camera').forEach((c) => (c.style.display = 'block'));`);
        window.apply();
        assert.equal(window.document.getElementById('hiddenTilesBadge'), null);

        // Speaker view on a participant: the pinned remote speaker takes one of the slots
        window.eval(`conferenceProfile.maxVisibleTiles = 2;
            document.querySelectorAll('.Camera').forEach((c) => (c.style.display = 'block'));
            rc.videoPinMediaContainer = document.createElement('div');
            rc.videoPinMediaContainer.innerHTML = '<div data-peer-id="host" data-media-type="video"></div>';`);
        window.apply();
        const shownWithPin = [...window.document.querySelectorAll('.Camera')]
            .filter((c) => c.style.display !== 'none' && c.dataset.peerId !== 'me' && c.dataset.mediaType !== 'screen')
            .map((c) => c.dataset.peerId);
        assert.deepEqual(shownWithPin, ['d'], 'pinned host + 1 thumbnail = 2 other people on screen');
        assert.match(window.document.getElementById('hiddenTilesBadge').textContent, /\+3/);
    });

    it('shows a participant who turns the camera on before camera-off participants', () => {
        const offTiles = ['a', 'b', 'c', 'd']
            .map((id) => `<div class="Camera" data-peer-id="${id}" data-camera-off="true"></div>`)
            .join('');
        const dom = new JSDOM(
            // e turned the camera on last: its video tile is appended at the end of the grid
            `<div id="videoMediaContainer">${offTiles}<div class="Camera" data-peer-id="e" data-media-type="video" data-camera-off="false"></div></div>`,
            { runScripts: 'outside-only' }
        );
        const { window } = dom;
        window.eval(`
            var conferenceProfile = { maxVisibleTiles: 3 };
            var videoMediaContainer = document.getElementById('videoMediaContainer');
            var getId = (id) => document.getElementById(id);
            var rc = { peer_id: 'me', lastSpokeAt: new Map([['c', 5]]) };
            var watchGridTilesForLimit = () => {};
            ${extractFunction(roomSource, 'applyMaxVisibleTiles')}
            ${extractFunction(roomSource, 'updateHiddenTilesBadge')}
            applyMaxVisibleTiles([...videoMediaContainer.querySelectorAll('.Camera')]);
        `);
        const shown = [...window.document.querySelectorAll('.Camera')]
            .filter((c) => c.style.display !== 'none')
            .map((c) => c.dataset.peerId);
        assert.deepEqual(shown, ['a', 'c', 'e'], 'camera on first, then the recent speaker, then join order');
    });

    it('shows a collapsed tile again once it is pinned as the speaker', () => {
        const dom = new JSDOM(
            `<div id="pin"></div><div id="videoMediaContainer">${['a', 'b']
                .map((id) => `<div class="Camera" data-peer-id="${id}" data-camera-off="false"></div>`)
                .join('')}</div>`,
            { runScripts: 'outside-only' }
        );
        const { window } = dom;
        window.eval(`
            var conferenceProfile = { maxVisibleTiles: 1 };
            var videoMediaContainer = document.getElementById('videoMediaContainer');
            var getId = (id) => document.getElementById(id);
            var rc = { peer_id: 'me', videoPinMediaContainer: document.getElementById('pin') };
            var watchGridTilesForLimit = () => {};
            ${extractFunction(roomSource, 'applyMaxVisibleTiles')}
            ${extractFunction(roomSource, 'updateHiddenTilesBadge')}
            window.apply = () => applyMaxVisibleTiles([...videoMediaContainer.querySelectorAll('.Camera')]);
        `);
        window.apply();
        const b = window.document.querySelector('[data-peer-id="b"]');
        assert.equal(b.style.display, 'none');
        // The dominant speaker focus pins b while it is collapsed
        window.document.getElementById('pin').appendChild(b);
        window.apply();
        assert.equal(b.style.display, 'block');
        assert.equal(
            window.document.querySelector('[data-peer-id="a"]').style.display,
            'none',
            'still 1 other on screen'
        );
    });
});
