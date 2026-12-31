'use strict';

// npx mocha tests/test-ParticipantViewMobile.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const roomSource = fs.readFileSync(path.join(root, 'public/js/Room.js'), 'utf8');
const clientSource = fs.readFileSync(path.join(root, 'public/js/RoomClient.js'), 'utf8');
const gridSource = fs.readFileSync(path.join(root, 'public/js/VideoGrid.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/views/Room.html'), 'utf8');

function extractFunction(src, name) {
    const match = src.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`));
    assert.ok(match, `${name} not found`);
    return match[0];
}

function extractMethod(src, name) {
    const match = src.match(new RegExp(`\\n    ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}\\n`));
    assert.ok(match, `${name} not found`);
    return match[0].trim();
}

function extractConst(src, name) {
    const match = src.match(new RegExp(`const ${name} = [^;]*;`));
    assert.ok(match, `${name} not found`);
    return match[0];
}

function setup(isMobile) {
    const select = html.match(
        /<div class="select-with-icon">\s*<i class="pv-icon select-value-icon"[^>]*><\/i>\s*<select\s+id="participantViewMode"[\s\S]*?<\/select>\s*<\/div>/
    )[0];
    const menu = html.match(/<div id="participantViewMenu"[\s\S]*?<\/button>\s*<\/div>/)[0];
    const dom = new JSDOM(
        `${select}${menu}<select id="pinVideoPosition"><option value="speaker-left"></option>
        <option value="speaker-top"></option><option value="speaker-bottom"></option><option value="speaker-1:1"></option></select>`,
        {
            runScripts: 'outside-only',
        }
    );
    const { window } = dom;
    window.eval(`
        var isMobileDevice = ${isMobile};
        var isBroadcastingEnabled = false;
        var conferenceProfile = window.conferenceProfile || { lockView: false, defaultView: '' };
        var localStorageSettings = {};
        var lS = { setSettings() {} };
        var resizeVideoMedia = () => {};
        var getId = (id) => document.getElementById(id);
        var participantViewMode = getId('participantViewMode');
        var pinVideoPosition = getId('pinVideoPosition');
        var pins = [];
        var sounds = [];
        var rc = {
            isVideoPinned: false,
            isPinSoundMuted: false,
            clearVideoFocusMode() {},
            // Mimics the tile pin button click, which plays its own sound unless muted
            autoPinVideoForLayout() {
                if (this.isVideoPinned) return true;
                if (!this.isPinSoundMuted) this.sound('click');
                this.isVideoPinned = true;
            },
            toggleVideoPin(position) { pins.push(position); },
            sound(name) { sounds.push(name); },
            userLog() {},
        };
        ${extractConst(roomSource, 'MOBILE_PARTICIPANT_VIEW_MODES')}
        ${extractFunction(roomSource, 'updateSelectValueIcon')}
        ${extractFunction(roomSource, 'removeUnsupportedMobileParticipantViews')}
        ${extractFunction(roomSource, 'setParticipantViewMode')}
        ${extractFunction(roomSource, 'applyParticipantViewMode')}
        window.api = { setParticipantViewMode, removeUnsupportedMobileParticipantViews, rc, pins: () => pins, sounds: () => sounds };
    `);
    return { window, api: window.api, select: window.document.getElementById('participantViewMode') };
}

function makeClient(isMobileDevice) {
    const dom = new JSDOM('<div id="pin"></div><div id="grid"></div><div id="vb"></div>');
    const { document } = dom.window;
    global.resizeVideoMedia = () => {};
    const client = new Function(
        `return { ${extractMethod(clientSource, 'toggleVideoPin')}, ${extractMethod(clientSource, 'appendPinButton')} };`
    )();
    Object.assign(client, {
        isMobileDevice,
        isVideoPinned: true,
        videoPinMediaContainer: document.getElementById('pin'),
        videoMediaContainer: document.getElementById('grid'),
        getPinnedSidePanelWidth: () => 0,
    });
    return { client, document };
}

describe('Participant view on mobile', () => {
    after(() => delete global.resizeVideoMedia);

    it('offers only grid, speaker top/bottom and 1:1 on mobile, in settings and in the toolbar menu', () => {
        const { api, select, window } = setup(true);
        api.removeUnsupportedMobileParticipantViews();
        assert.deepEqual(
            [...select.options].map((o) => o.value),
            ['grid', 'speaker-top', 'speaker-bottom', 'speaker-1:1']
        );
        assert.deepEqual(
            [...window.document.querySelectorAll('#participantViewMenu [data-participant-view]')].map(
                (b) => b.dataset.participantView
            ),
            ['grid', 'speaker-top', 'speaker-bottom', 'speaker-1:1']
        );
    });

    it('pins the speaker for supported modes and falls back to grid for side views', () => {
        const { api, select } = setup(true);
        api.removeUnsupportedMobileParticipantViews();

        api.setParticipantViewMode('speaker-top', false, false);
        assert.equal(select.value, 'speaker-top');
        assert.equal(api.rc.isVideoPinned, true);
        assert.equal(api.pins().join(), 'speaker-top');

        api.rc.isVideoPinned = false;
        api.setParticipantViewMode('speaker-left', false, false);
        assert.equal(select.value, 'grid');
        assert.equal(api.rc.isVideoPinned, false);
    });

    it('keeps every view available on desktop', () => {
        const { api, select } = setup(false);
        api.setParticipantViewMode('speaker-left', false, false);
        assert.equal(select.value, 'speaker-left');
        assert.equal(select.options.length, 7);
    });

    it('plays one click sound for every user-selected view, including speaker-to-speaker switches', () => {
        const { api } = setup(false);

        api.setParticipantViewMode('speaker-left', false);
        assert.equal(api.sounds().length, 1, 'the auto-pin click is silenced, not doubled');
        api.setParticipantViewMode('speaker-right', false);
        api.setParticipantViewMode('speaker-bottom', false);
        assert.equal(api.sounds().length, 3);
        assert.equal(api.rc.isPinSoundMuted, false);

        api.setParticipantViewMode('speaker-top', false, false);
        assert.equal(api.sounds().length, 3, 'programmatic changes stay silent');
    });

    it('keeps every participant on the server locked view', () => {
        const { api, select, window } = setup(false);
        window.eval(`conferenceProfile = { lockView: true, defaultView: 'speaker-top' };`);
        api.setParticipantViewMode('grid', false, false);
        assert.equal(select.value, 'speaker-top');
        api.setParticipantViewMode('speaker-left', false);
        assert.equal(select.value, 'speaker-top');
    });

    it('shows the layout icon of the selected participant view in the settings select', () => {
        const { api, select } = setup(false);
        const icon = select.parentElement.querySelector('.select-value-icon');

        api.setParticipantViewMode('speaker-1:1', false, false);
        assert.equal(icon.className, 'pv-icon select-value-icon pv-icon-speaker-1-1');

        api.setParticipantViewMode('unknown', false, false);
        assert.equal(icon.className, 'pv-icon select-value-icon pv-icon-grid', 'falls back with the grid icon');
    });

    it('keeps a hidden pin button in the DOM on mobile so layouts can pin tiles', () => {
        const { client, document } = makeClient(true);
        const vb = document.getElementById('vb');
        const pn = document.createElement('button');
        client.appendPinButton(vb, pn);
        assert.equal(pn.parentElement, vb);
        assert.ok(pn.classList.contains('hidden'));

        const desktop = makeClient(false);
        const desktopPn = desktop.document.createElement('button');
        desktop.client.appendPinButton(desktop.document.getElementById('vb'), desktopPn);
        assert.ok(!desktopPn.classList.contains('hidden'));
    });

    it('uses a fixed-size thumbnail strip on every device and maps side positions to speaker top on mobile', () => {
        const stripSize = 'var(--pinned-strip-size, 20vh)';
        const stripWithBar = `calc(${stripSize} + var(--buttons-bar-reserve, 0px))`;

        const { client } = makeClient(true);
        client.toggleVideoPin('speaker-top');
        assert.equal(client.videoPinMediaContainer.style.height, `calc(100% - ${stripWithBar})`);
        assert.equal(client.videoMediaContainer.style.top, `calc(100% - ${stripWithBar})`);
        assert.equal(client.videoMediaContainer.style.height, stripWithBar);

        client.toggleVideoPin('speaker-left');
        assert.equal(client.videoPinMediaContainer.style.width, '100%');
        assert.equal(client.videoMediaContainer.style.top, `calc(100% - ${stripWithBar})`, 'side maps to speaker-top');

        const desktop = makeClient(false).client;
        desktop.toggleVideoPin('speaker-top');
        assert.equal(desktop.videoMediaContainer.style.height, stripWithBar, 'desktop strip has the same fixed size');

        // Strip on top: the buttons bar reserve belongs to the speaker below it
        desktop.toggleVideoPin('speaker-bottom');
        assert.equal(desktop.videoMediaContainer.style.height, stripSize);
        assert.equal(desktop.videoPinMediaContainer.style.top, stripSize);
        assert.equal(desktop.videoPinMediaContainer.style.height, `calc(100% - ${stripSize})`);

        // Desktop side views use a bounded column, the pinned speaker takes the rest
        const column = 'clamp(var(--pinned-column-min, 200px), 20%, var(--pinned-column-max, 320px))';
        desktop.toggleVideoPin('speaker-left');
        assert.equal(desktop.videoPinMediaContainer.style.width, `calc(100% - ${column})`);
        assert.equal(desktop.videoMediaContainer.style.width, column);
        desktop.toggleVideoPin('speaker-right');
        assert.equal(desktop.videoPinMediaContainer.style.left, column);
    });

    it('lays out the tiles next to the pinned speaker as one scrollable row', () => {
        const dom = new JSDOM(
            `<div id="grid" class="screen-stage">${[0, 1, 2, 3, 4]
                .map((i) => `<div class="Camera" data-screen-stage="${i ? '' : 'main'}"></div>`)
                .join('')}</div>`,
            { runScripts: 'outside-only' }
        );
        const { window } = dom;
        window.eval(`
            var isMobileDevice = true;
            var customRatio = false;
            var ratio = 1;
            var rc = { isVideoPinned: true };
            ${extractFunction(gridSource, 'layoutPinnedStrip')}
            window.layoutPinnedStrip = layoutPinnedStrip;
        `);
        const grid = window.document.getElementById('grid');
        const cameras = [...grid.children];

        assert.equal(window.layoutPinnedStrip(grid, cameras, 400, 200, 5), true);
        assert.ok(grid.classList.contains('pinned-strip'));
        assert.ok(grid.classList.contains('pinned-strip-overflow'), '5 tiles do not fit, so the row scrolls');
        assert.ok(!grid.classList.contains('screen-stage'));
        assert.ok(
            cameras.every((c) => c.style.width === '156px' && c.style.height === '117px'),
            'fixed 4:3 tiles'
        );
        assert.ok(cameras.every((c) => !c.hasAttribute('data-screen-stage')));

        window.layoutPinnedStrip(grid, cameras.slice(0, 2), 400, 200, 5);
        assert.ok(!grid.classList.contains('pinned-strip-overflow'), 'a row that fits stays centered');

        window.eval('isMobileDevice = false;');
        assert.equal(window.layoutPinnedStrip(grid, cameras, 800, 200, 5), true, 'desktop strips are supported too');
        assert.ok(!grid.classList.contains('pinned-strip-vertical'));

        assert.equal(window.layoutPinnedStrip(grid, cameras, 300, 800, 5), true, 'speaker left/right column');
        assert.ok(grid.classList.contains('pinned-strip-vertical'));
        assert.ok(grid.classList.contains('pinned-strip-overflow'), '5 column tiles do not fit, so it scrolls');
        assert.ok(
            cameras.every((c) => c.style.width === '290px' && c.style.height === '218px'),
            'full column width'
        );

        window.eval('rc.isVideoPinned = false;');
        assert.equal(window.layoutPinnedStrip(grid, cameras, 400, 200, 5), false);
        assert.ok(!grid.classList.contains('pinned-strip'));
    });

    describe('focus mode in speaker views', () => {
        function setupFocus() {
            const tile = (id) =>
                `<div class="Camera" id="${id}__video" data-peer-id="${id}"><video id="${id}" name="${id}"></video>` +
                `<button id="${id}__pin"></button><button id="${id}__hideALL" class="focusMode"></button></div>`;
            const dom = new JSDOM(
                `<div id="videoPinMediaContainer"></div><div id="videoMediaContainer">${tile('a')}${tile('b')}</div>`,
                { runScripts: 'outside-only' }
            );
            const { window } = dom;
            window.eval(`
                var isHideMeActive = false;
                var isHideALLVideosActive = false;
                var isBroadcastingEnabled = false;
                var isPresenter = false;
                var customRatio = false;
                var ratio = 0.5625;
                var participantViewMode = { value: 'speaker-top' };
                var pinVideoPosition = { value: 'speaker-top' };
                var views = [];
                var setColor = (el, color) => (el.style.color = color);
                var handleAspectRatio = () => resizeVideoMedia();
                var setParticipantViewMode = (mode) => views.push(mode);
                var applyParticipantGridVisibility = () => {
                    const focused = isHideALLVideosActive ? document.querySelector('#videoMediaContainer > [focus-mode]') : null;
                    for (const tile of videoMediaContainer.children) {
                        tile.style.display = focused && tile !== focused ? 'none' : 'block';
                    }
                };
                ${extractFunction(gridSource, 'resizeVideoMedia')}
                ${extractFunction(gridSource, 'layoutPinnedStrip')}
                ${extractFunction(gridSource, 'layoutScreenStage')}
                ${extractFunction(gridSource, 'getVisibleCameraElements')}
                ${extractFunction(gridSource, 'resetZoom')}
                ${extractFunction(gridSource, 'Area')}
                ${extractFunction(gridSource, 'setWidth')}
                var rc = {
                    isVideoPinned: false,
                    videoMediaContainer: document.getElementById('videoMediaContainer'),
                    videoPinMediaContainer: document.getElementById('videoPinMediaContainer'),
                    getId: (id) => document.getElementById(id),
                    sound() {},
                    userLog() {},
                    toggleVideoPin() {},
                    scheduleParticipantViewRestore() {},
                    removeVideoPinMediaContainer() {
                        this.isVideoPinned = false;
                        this.pinnedVideoPlayerId = null;
                        this.restorePinnedVideoToGrid = null;
                    },
                    ${extractMethod(clientSource, 'handlePN')},
                    ${extractMethod(clientSource, 'toggleFocusMode')},
                    ${extractMethod(clientSource, 'clearVideoFocusMode')},
                    ${extractMethod(clientSource, 'runFocusPinChange')},
                    ${extractMethod(clientSource, 'leavePinnedViewForFocus')},
                    ${extractMethod(clientSource, 'restorePinnedViewAfterFocus')},
                };
                rc.handlePN('a', 'a__pin', 'a__video');
                rc.handlePN('b', 'b__pin', 'b__video');
                window.api = { rc, views, isFocused: () => isHideALLVideosActive };
            `);
            const $ = (id) => window.document.getElementById(id);
            $('a__pin').click();
            assert.equal($('a__video').parentElement.id, 'videoPinMediaContainer');
            return { api: window.api, $ };
        }

        it('shows only the focused thumbnail, full size, and brings the same speaker view back', () => {
            const { api, $ } = setupFocus();

            api.rc.toggleFocusMode('b__video');
            assert.ok(api.isFocused());
            assert.equal(api.rc.isVideoPinned, false, 'the speaker layout is left while focused');
            assert.equal($('a__video').parentElement.id, 'videoMediaContainer');
            assert.equal($('a__video').style.display, 'none');
            assert.equal($('b__video').style.width, '100%');
            assert.equal($('b__video').style.height, '100%');
            assert.ok(!$('videoMediaContainer').classList.contains('pinned-strip'));
            assert.equal($('b__hideALL').style.color, 'var(--state-on)');
            assert.deepEqual([...api.views], [], 'the grid view is not saved');

            api.rc.toggleFocusMode('b__video');
            assert.ok(!api.isFocused());
            assert.equal(api.rc.pinnedVideoPlayerId, 'a', 'the same speaker is pinned again');
            assert.equal($('a__video').parentElement.id, 'videoPinMediaContainer');
            assert.equal($('b__video').style.display, 'block');
            assert.ok(!$('b__video').hasAttribute('focus-mode'));
            assert.equal($('b__hideALL').style.color, 'var(--ink)');
        });

        it('focuses the pinned speaker too, without leaving an empty strip or a stuck focus', () => {
            const { api, $ } = setupFocus();

            api.rc.toggleFocusMode('a__video');
            assert.equal($('a__video').parentElement.id, 'videoMediaContainer');
            assert.ok($('a__video').hasAttribute('focus-mode'));
            assert.equal($('b__video').style.display, 'none');

            api.rc.clearVideoFocusMode();
            assert.ok(!api.isFocused());
            assert.equal(api.rc.pinnedVideoPlayerId, 'a');
        });

        it('ends focus mode without restoring the old speaker when a new layout or pin is chosen', () => {
            const { api, $ } = setupFocus();

            api.rc.toggleFocusMode('b__video');
            $('b__pin').click();
            assert.ok(!api.isFocused());
            assert.equal(api.rc.pinnedVideoPlayerId, 'b');
            assert.equal($('a__video').parentElement.id, 'videoMediaContainer');
            assert.equal($('a__video').style.display, 'block');

            api.rc.toggleFocusMode('a__video');
            api.rc.clearVideoFocusMode(false);
            assert.ok(!api.isFocused());
            assert.equal(api.rc.isVideoPinned, false, 'the caller applies its own view');
        });

        it('resets a focus whose tile is gone instead of keeping every tile hidden', () => {
            const { api, $ } = setupFocus();

            api.rc.toggleFocusMode('b__video');
            $('b__video').remove();
            api.rc.clearVideoFocusMode();
            assert.ok(!api.isFocused());
            assert.equal($('a__video').style.display, 'block');
            assert.equal(api.rc.pinnedVideoPlayerId, 'a');
        });
    });

    it('switches the dominant speaker without playing the pin/unpin click sounds', () => {
        const dom = new JSDOM('<button id="a__pin"></button><button id="b__pin"></button>');
        const { document } = dom.window;
        global.participantViewMode = { value: 'speaker-top' };
        const client = new Function(`return { ${extractMethod(clientSource, 'handleDominantSpeakerPin')} };`)();
        const sounds = [];
        Object.assign(client, {
            isVideoPinned: true,
            pinnedVideoPlayerId: 'a',
            isPinSoundMuted: false,
            getId: (id) => document.getElementById(id),
            getParticipantMediaElementByPeerId: () => ({ id: 'b' }),
            clearVideoFocusMode() {},
            toggleVideoPin() {},
        });
        ['a', 'b'].forEach((id) =>
            document.getElementById(`${id}__pin`).addEventListener('click', () => {
                if (!client.isPinSoundMuted) sounds.push('click');
                client.pinnedVideoPlayerId = id;
            })
        );

        client.handleDominantSpeakerPin('peerB');
        assert.equal(client.pinnedVideoPlayerId, 'b');
        assert.deepEqual(sounds, []);
        assert.equal(client.isPinSoundMuted, false, 'the user setting is restored');
        delete global.participantViewMode;
    });

    describe('my own tile on the main stage', () => {
        function setupStage({ presenter = true, mode = 'speaker-top', leading = false } = {}) {
            const dom = new JSDOM('<div id="videoPinMediaContainer"></div><div id="videoMediaContainer"></div>', {
                runScripts: 'outside-only',
            });
            const { window } = dom;
            const timers = [];
            window.setTimeout = (callback) => timers.push(callback);
            window.clearTimeout = (id) => delete timers[id - 1];
            window.eval(`
                var isPresenter = ${presenter};
                var isHideMeActive = false;
                var isHideALLVideosActive = false;
                var isBroadcastingEnabled = false;
                var hideMeIcon = document.createElement('i');
                var html = {};
                var participantViewMode = { value: '${mode}' };
                var pinVideoPosition = { value: '${mode}' };
                var switchDominantSpeakerFocus = { checked: true };
                var localStorageSettings = { participant_view: '${mode}' };
                var setColor = () => {}, handleAspectRatio = () => {}, resizeVideoMedia = () => {};
                var views = [], sounds = [];
                var rc = { ${[
                    'handlePN',
                    'handleHideMe',
                    'scheduleParticipantViewRestore',
                    'handleDominantSpeaker',
                    'handleDominantSpeakerPin',
                    'getVideoElementByPeerId',
                    'getParticipantMediaElementByPeerId',
                    'isMyMediaElement',
                    'isMyStageShared',
                    'isStageAvailable',
                    'getAutoPinVideoElement',
                    'autoPinVideoForLayout',
                ]
                    .map((name) => extractMethod(clientSource, name))
                    .join(', ')} };
                Object.assign(rc, {
                    peer_id: 'me',
                    videoProducerId: 'cam-me',
                    peer_info: { peer_presenter: ${presenter} },
                    peers: new Map(),
                    dominantSpeaker: true,
                    isVideoPinned: false,
                    pinnedVideoPlayerId: null,
                    autoPinnedSelfId: null,
                    isFollowMeActive: ${leading},
                    videoPinMediaContainer: document.getElementById('videoPinMediaContainer'),
                    videoMediaContainer: document.getElementById('videoMediaContainer'),
                    spoke: [],
                    getId: (id) => document.getElementById(id),
                    markSpeaking(peerId) { this.spoke.push(peerId); },
                    handleDominantSpeakerFocus(peerId) { this.focused = peerId; },
                    clearVideoFocusMode() {},
                    toggleVideoPin() {},
                    emitFollowMe() {},
                    sound: (name) => sounds.push(name),
                    removeVideoPinMediaContainer() {
                        this.isVideoPinned = false;
                        this.pinnedVideoPlayerId = null;
                    },
                });
                var setParticipantViewMode = (view) => {
                    views.push(view);
                    if (view !== 'grid') rc.autoPinVideoForLayout();
                };
            `);
            const { document } = window;
            const flush = () => timers.splice(0).forEach((callback) => callback?.());
            const join = (peerId, { peer_presenter = false } = {}) => {
                const id = `cam-${peerId}`;
                document.getElementById('videoMediaContainer').insertAdjacentHTML(
                    'beforeend',
                    `<div class="Camera" id="${id}__video"><video id="${id}" name="${peerId}"></video>
                    <button id="${id}__pin"></button></div>`
                );
                if (peerId !== 'me')
                    window.eval('rc').peers.set(peerId, { peer_info: { peer_id: peerId, peer_presenter } });
                window.eval('rc').handlePN(id, `${id}__pin`, `${id}__video`);
            };
            return { window, rc: window.eval('rc'), join, flush, $: (id) => document.getElementById(id) };
        }

        it('keeps the last remote speaker on my stage when I talk, and never focuses me in the grid', () => {
            const { window, rc, join, flush } = setupStage();
            ['me', 'bob', 'eve'].forEach((id) => join(id));
            flush();
            rc.handleDominantSpeaker({ peer_id: 'eve' });
            assert.equal(rc.pinnedVideoPlayerId, 'cam-eve');
            rc.handleDominantSpeaker({ peer_id: 'me' });
            assert.equal(rc.pinnedVideoPlayerId, 'cam-eve');
            assert.deepEqual([...rc.spoke], ['eve', 'me'], 'I am still marked as speaking');

            window.eval("participantViewMode.value = 'grid'");
            rc.handleDominantSpeaker({ peer_id: 'me' });
            assert.equal(rc.focused, undefined);
            rc.handleDominantSpeaker({ peer_id: 'bob' });
            assert.equal(rc.focused, 'bob');
        });

        it('shows a remote presenter first, then anyone else, skipping hidden tiles', () => {
            const { rc, join, flush, $ } = setupStage();
            join('me');
            join('bob');
            join('eve', { peer_presenter: true });
            $('cam-eve__video').style.display = 'none';
            assert.equal(rc.getAutoPinVideoElement().id, 'cam-bob');
            $('cam-eve__video').dataset.overLimit = 'true';
            flush();
            assert.equal(rc.pinnedVideoPlayerId, 'cam-eve', 'collapsed by the tile limit is not hidden');
        });

        it('gives my place to the first one who joins, silently, unless I pinned myself', () => {
            const { window, rc, join, flush, $ } = setupStage();
            join('me');
            flush();
            assert.equal(rc.pinnedVideoPlayerId, 'cam-me', 'alone I am on the stage');
            window.eval('sounds.length = 0; views.length = 0');
            join('bob');
            flush();
            assert.equal(rc.pinnedVideoPlayerId, 'cam-bob');
            assert.equal($('cam-me__video').parentElement.id, 'videoMediaContainer');
            assert.equal(window.eval('sounds.length'), 0);
            assert.equal(window.eval('views.includes("grid")'), false);

            $('cam-me__pin').click();
            join('eve');
            flush();
            assert.equal(rc.pinnedVideoPlayerId, 'cam-me', 'my own choice stays');
        });

        it('keeps me on the stage everyone watches: Livestream host and Follow me leader', () => {
            for (const options of [{ mode: 'livestream' }, { leading: true }]) {
                const { rc, join, flush } = setupStage(options);
                join('me');
                flush();
                join('bob', { peer_presenter: true });
                flush();
                assert.equal(rc.pinnedVideoPlayerId, 'cam-me');
            }
        });

        it('does not put me on the stage when I hide myself while someone else is there', () => {
            const { window, rc, join, flush } = setupStage();
            join('me');
            join('bob');
            flush();
            window.eval('isHideMeActive = true; rc.handleHideMe()');
            assert.equal(rc.pinnedVideoPlayerId, 'cam-bob');
        });
    });

    it('does not fall back to grid when the pinned camera-off tile is replaced by the camera turning on', () => {
        const dom = new JSDOM(
            `<div id="videoMediaContainer">
                <div id="peer1__videoOff"><button id="peer1__img__pin"></button></div>
            </div>`,
            { runScripts: 'outside-only' }
        );
        const { document } = dom.window;
        global.handleAspectRatio = () => {};
        const client = new Function(`return { ${extractMethod(clientSource, 'removeVideoOff')} };`)();
        let restoreScheduled = 0;
        let unpinnedAsManual = false;
        Object.assign(client, {
            peer_id: 'me',
            isVideoPinned: true,
            pinnedVideoPlayerId: 'peer1__img',
            isApplyingParticipantViewMode: false,
            videoMediaContainer: document.getElementById('videoMediaContainer'),
            getId: (id) => document.getElementById(id),
            toggleFocusMode() {},
            sound() {},
            scheduleParticipantViewRestore() {
                restoreScheduled++;
            },
        });
        // Mimics the handlePN click handler: a manual unpin persists grid, a programmatic one must not
        document.getElementById('peer1__img__pin').addEventListener('click', () => {
            client.isVideoPinned = false;
            if (!client.isApplyingParticipantViewMode) unpinnedAsManual = true;
        });

        client.removeVideoOff('peer1');
        assert.equal(unpinnedAsManual, false, 'the unpin click must not be treated as a manual unpin');
        assert.equal(client.isApplyingParticipantViewMode, false, 'the guard flag is released');
        assert.equal(restoreScheduled, 1, 'the saved speaker view is restored');
        assert.equal(document.getElementById('peer1__videoOff'), null);
        delete global.handleAspectRatio;
    });
});
