'use strict';

require('should');

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const roomClientSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomClient.js'), 'utf8');
const roomHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'views', 'Room.html'), 'utf8');

describe('test-Reconnect', () => {
    let getReconnectDirectJoinURL;
    let proto;
    let testWindow;

    before(() => {
        testWindow = { location: { origin: 'https://localhost:3010', search: '' }, localStorage: {} };
        const storage = new Map();
        const context = vm.createContext({
            window: testWindow,
            sessionStorage: {
                getItem: (key) => storage.get(key) ?? null,
                setItem: (key, value) => storage.set(key, value),
                removeItem: (key) => storage.delete(key),
            },
            BRAND: { app: { name: 'My Meet' } },
            URLSearchParams,
            endRoomSession: () => {},
            participantsCount: 0,
            console: { log() {}, warn() {}, error() {} },
            setTimeout: () => {}, // refreshBrowser defers the actual navigation
        });
        vm.runInContext(`${roomClientSource}; globalThis.RoomClientForTest = RoomClient;`, context);
        proto = context.RoomClientForTest.prototype;
        getReconnectDirectJoinURL = proto.getReconnectDirectJoinURL;
    });

    function createRestartClient() {
        const banners = [];
        const client = {
            _isConnected: true,
            serverRestarting: false,
            serverAwayShown: false,
            maxReconnectAttempts: 10,
            serverRestartReconnectAttempts: 120,
            reconnectAttempts: null,
            connectCalls: 0,
            banners,
            socket: {
                io: { reconnectionAttempts: (n) => (client.reconnectAttempts = n) },
                connect: () => client.connectCalls++,
            },
            sound: () => {},
            isRecording: () => false,
            hasActiveRecorder: () => false,
            showReconnectAlert: (reason) => banners.push({ type: 'reconnect', reason }),
            showServerRestartAlert: (meta) => banners.push({ type: 'restart', meta }),
            renderReconnectBanner: (opts) => banners.push({ type: 'render', opts }),
            peer_info: { peer_audio: true, peer_video: true, peer_screen: false, peer_name: 'User' },
        };
        client.handleServerRestart = proto.handleServerRestart.bind(client);
        for (const method of [
            'saveReconnectMediaState',
            'canResumeSession',
            'endSession',
            'keepFileShareForReconnection',
        ]) {
            client[method] = proto[method].bind(client);
        }
        return client;
    }

    it('rejoins with the media state from before the server restart, not the one left by closed transports', () => {
        const client = createRestartClient();
        let stored = null;
        client.updatePeerInfoInLocalStorage = (info) => (stored = info);
        client.getReconnectDirectJoinURL = () => 'url';

        proto.handleServerRestart.call(client);
        // transportclose -> closeProducer -> setIsAudio/setIsVideo(false)
        client.peer_info.peer_audio = false;
        client.peer_info.peer_video = false;
        proto.handleDisconnect.call(client, 'transport close');

        proto.refreshBrowser.call(client);

        // Object built inside the vm realm: compare a plain copy
        JSON.parse(JSON.stringify(stored)).should.eql({
            peer_audio: true,
            peer_video: true,
            peer_screen: false,
            peer_name: 'User',
        });
    });

    it('asks for the shared file, not for the screen, when rejoining after a server restart', () => {
        const client = createRestartClient();
        client.room_id = 'room';
        client.peer_info.peer_screen = true;
        client.localFileShare = {
            file: { name: 'movie.mp4', size: 42 },
            source: { currentTime: 12.5, ended: false, loop: true },
        };
        let stored = null;
        client.updatePeerInfoInLocalStorage = (info) => (stored = info);
        client.getReconnectDirectJoinURL = () => 'url';

        proto.handleServerRestart.call(client);
        client.localFileShare = null; // transportclose -> closeProducer
        proto.handleDisconnect.call(client, 'transport close');
        proto.refreshBrowser.call(client);
        stored.peer_screen.should.be.false();

        const take = (room_id) => JSON.stringify(proto.takeReconnectFileShare.call({ room_id }));
        JSON.parse(take('room')).should.eql({ name: 'movie.mp4', size: 42, time: 12.5, loop: true, room_id: 'room' });
        take('room').should.equal('null', 'asked only once');

        proto.keepFileShareForReconnection.call(client);
        take('another-room').should.equal('null');
    });

    it('shows the server restart banner and extends reconnect attempts on serverShutdown', () => {
        const client = createRestartClient();

        proto.handleServerRestart.call(client);

        client.serverRestarting.should.be.true();
        client._isConnected.should.be.false();
        client.maxReconnectAttempts.should.equal(120);
        client.reconnectAttempts.should.equal(120);
        client.banners.should.eql([{ type: 'restart', meta: undefined }]);

        proto.handleServerRestart.call(client);
        client.banners.length.should.equal(1);
    });

    it('keeps the restart banner on disconnect and resumes reconnect after a server-initiated disconnect', () => {
        const client = createRestartClient();
        proto.handleServerRestart.call(client);

        proto.handleDisconnect.call(client, 'transport close');
        client.connectCalls.should.equal(0);

        proto.handleDisconnect.call(client, 'io server disconnect');
        client.connectCalls.should.equal(1);

        client.banners.every((b) => b.type === 'restart').should.be.true();
    });

    it('shows the generic reconnect banner on an unplanned disconnect', () => {
        const client = createRestartClient();

        proto.handleDisconnect.call(client, 'transport close');

        client.banners.should.eql([{ type: 'reconnect', reason: 'transport close' }]);
        client.connectCalls.should.equal(0);
    });

    describe('session resume', () => {
        const createResumeClient = (overrides = {}) => {
            const calls = [];
            const client = {
                ...createRestartClient(),
                calls,
                producers: new Map(),
                producerLabel: new Map(),
                peer_id: 'me',
                device: {},
                producerTransport: { id: 'send', connectionState: 'connected', closed: false },
                consumerTransport: { id: 'recv', connectionState: 'connected', closed: false },
                closeReconnectAlert: () => calls.push('banner closed'),
                updateChatRecipientsCount: () => {},
                reconcileConsumers: async () => calls.push('reconcile'),
                handleTransportLost: async (kind) => calls.push(`recover ${kind}`),
                restartProducerIce: async () => calls.push('ice producer'),
                restartConsumerIce: async () => calls.push('ice consumer'),
                handleReconnect: () => calls.push('reload'),
                saveRecording: () => calls.push('recording saved'),
                isRecording: () => true,
                ...overrides,
            };
            client.socket = {
                connected: true,
                emit: (event, data) => calls.push([event, data?.type, data?.status]),
                request: async (type, data) => {
                    calls.push([type, data.transport_ids || data.type]);
                    if (type === 'resumeSession' && client.refused) throw new Error('Not in room');
                    return { producers: client.serverProducers || [], peer_audio: true, peer_hand: false };
                },
            };
            for (const name of [
                'handleDisconnect',
                'canResumeSession',
                'endSession',
                'saveReconnectMediaState',
                'resumeSession',
                'syncSession',
                'sendPeerInfo',
                'resumeMedia',
            ]) {
                client[name] = proto[name].bind(client);
            }
            return client;
        };
        const plain = (value) => JSON.parse(JSON.stringify(value));

        it('keeps the call and the recording running after a lost connection, without a reload', async () => {
            const client = createResumeClient();
            client.handleDisconnect('ping timeout');
            client.resumePending.should.be.true();
            client.calls.should.eql([]);

            await client.resumeSession();
            client._isConnected.should.be.true();
            client.resumePending.should.be.false();
            plain(client.calls).should.eql([
                ['resumeSession', ['send', 'recv']],
                'banner closed',
                'reconcile',
                ['getDataProducers', null, null],
            ]);
        });

        it('joins again when the server did not keep the place, or closed the session', async () => {
            const client = createResumeClient({ refused: true });
            client.handleDisconnect('transport close');
            await client.resumeSession();
            client.calls.slice(1).should.eql(['recording saved', 'reload']);

            const closed = createResumeClient();
            closed.handleDisconnect('io server disconnect');
            closed.calls.should.eql(['recording saved']);
        });

        it('waits for the next connection when it is lost again while resuming', async () => {
            const client = createResumeClient({ refused: true });
            client.handleDisconnect('transport close');
            client.socket.connected = false;
            await client.resumeSession();
            client.resumePending.should.be.true();
            client.calls.length.should.equal(1);
        });

        it('aligns what the server missed: mute, raised hand and closed producers', async () => {
            const client = createResumeClient({
                producers: new Map([['mic', { paused: true }]]),
                producerLabel: new Map([['audioType', 'mic']]),
                serverProducers: [
                    { id: 'mic', type: 'audioType', paused: false },
                    { id: 'camera', type: 'videoType', paused: false },
                ],
            });
            client.peer_info = { peer_audio: false, peer_hand: true };
            client.handleDisconnect('transport close');
            await client.resumeSession();
            const calls = plain(client.calls);
            calls.should.containEql(['pauseProducer', 'audioType']);
            calls.should.containEql(['producerClosed', 'videoType', false]);
            calls.should.containEql(['updatePeerInfo', 'audio', false]);
            calls.should.containEql(['updatePeerInfo', 'hand', true]);
        });

        it('reacts at once to a network change, without giving up its place while resuming', async () => {
            const client = createResumeClient({
                reconnectNow: () => client.calls.push('reconnect now'),
                checkConnection: async () => true,
            });
            const changeNetwork = () => proto.handleNetworkChange.call(client);
            client.socket.active = true;
            await changeNetwork();
            client.calls.splice(0).should.eql(['ice producer', 'ice consumer']);

            client.handleDisconnect('transport close');
            await changeNetwork();
            client.calls.should.eql([]);

            client.socket.connected = false;
            await changeNetwork();
            client.calls.splice(0).should.eql(['reconnect now']);

            client.socket.active = false;
            await changeNetwork();
            client.calls.should.eql([]);
        });

        it('recovers only the media that was lost meanwhile', async () => {
            const client = createResumeClient();
            client.producerTransport.connectionState = 'disconnected';
            client.consumerTransport.closed = true;
            client.handleDisconnect('transport close');
            await client.resumeSession();
            plain(client.calls)[0].should.eql(['resumeSession', ['send']]);
            client.calls.slice(-2).should.eql(['ice producer', 'recover consumer']);
        });
    });

    it('shows the retry countdown in the restart banner while reconnecting', () => {
        const client = createRestartClient();
        client.serverRestarting = true;

        proto.updateReconnectAlert.call(client, 15000, 3);

        client.banners.should.eql([{ type: 'restart', meta: 'Attempt 3/10 - Retry in 15s' }]);
    });

    it('renders the restart card and switches back to the restored banner', () => {
        const document = new JSDOM(roomHtml).window.document;
        const client = {
            getId: (id) => document.getElementById(id),
            maxReconnectAttempts: 120,
            serverRestarting: true,
        };
        for (const method of [
            'cacheReconnectBannerElements',
            'getReconnectBanner',
            'renderReconnectBanner',
            'showServerRestartAlert',
            'updateReconnectAlert',
            'hideReconnectBanner',
        ]) {
            client[method] = proto[method].bind(client);
        }

        client.showServerRestartAlert();
        const banner = document.getElementById('disconnectBanner');
        const overlay = document.getElementById('disconnectOverlay');
        banner.classList.contains('is-planned').should.be.true();
        banner.getAttribute('aria-hidden').should.equal('false');
        overlay.classList.contains('is-visible').should.be.true();
        document.getElementById('disconnectBannerIcon').className.should.equal('fa-solid fa-arrows-rotate');
        document.getElementById('disconnectBannerTitle').textContent.should.equal('My Meet is updating');
        document
            .getElementById('disconnectBannerMessage')
            .textContent.should.equal(
                "We're applying improvements, and you'll be reconnected shortly.\n\nThanks for your understanding!"
            );
        document.getElementById('disconnectBannerMeta').textContent.should.equal('Reconnecting automatically');
        document.getElementById('disconnectBannerSpinner').style.display.should.equal('inline-flex');

        client.updateReconnectAlert(15000, 3);
        document.getElementById('disconnectBannerMeta').textContent.should.equal('Attempt 3/120 - Retry in 15s');

        client.renderReconnectBanner({ title: 'Back online', message: 'Connection restored.', state: 'restored' });
        banner.classList.contains('is-planned').should.be.false();
        banner.classList.contains('is-restored').should.be.true();
        overlay.classList.contains('is-visible').should.be.false();

        client.showServerRestartAlert();
        client.hideReconnectBanner();
        banner.classList.contains('is-planned').should.be.false();
        banner.getAttribute('aria-hidden').should.equal('true');
        overlay.getAttribute('aria-hidden').should.equal('true');
    });

    it('translates the restart card and keeps the app name', () => {
        const { dialogs } = JSON.parse(
            fs.readFileSync(path.join(__dirname, '..', 'public', 'lang', 'it.json'), 'utf8')
        );
        let banner;
        testWindow.i18n = { t: (text, ns) => (ns === 'dialogs' && dialogs[text]) || text };
        try {
            proto.showServerRestartAlert.call({ renderReconnectBanner: (options) => (banner = options) });
        } finally {
            delete testWindow.i18n;
        }

        banner.title.should.equal('My Meet è in aggiornamento');
        banner.message.should.equal(
            'Stiamo applicando dei miglioramenti e verrai riconnesso a breve.\n\nGrazie per la comprensione!'
        );
    });

    it('does not include the stale client presenter flag in reconnect URLs', () => {
        const client = {
            room_id: 'test',
            RoomPassword: false,
            peer_name: 'Presenter',
            getPeerInfoFromLocalStorage: () => ({
                peer_presenter: true,
                peer_audio: false,
                peer_video: false,
                peer_screen: false,
                peer_token: 'signed-token',
            }),
        };

        const reconnectUrl = getReconnectDirectJoinURL.call(client);

        reconnectUrl.includes('isPresenter').should.be.false();
        reconnectUrl.includes('token=signed-token').should.be.true();
        reconnectUrl.should.equal(
            'https://localhost:3010/join?room=test&roomPassword=false&name=Presenter&audio=false&video=false&screen=false&notify=0&token=signed-token'
        );
    });

    it('keeps the breakout session and its pass in reconnect URLs', () => {
        const client = {
            room_id: 'test_breakout_1',
            RoomPassword: false,
            peer_name: 'Guest',
            getPeerInfoFromLocalStorage: () => ({ peer_audio: false, peer_video: false, peer_screen: false }),
        };
        testWindow.location.search = '?room=test_breakout_1&breakoutMain=test&breakoutName=Room%201&breakoutPass=p-1';
        try {
            getReconnectDirectJoinURL
                .call(client)
                .should.equal(
                    'https://localhost:3010/join?room=test_breakout_1&roomPassword=false&name=Guest&audio=false&video=false&screen=false&notify=0&breakoutMain=test&breakoutName=Room%201&breakoutPass=p-1'
                );
        } finally {
            testWindow.location.search = '';
        }
    });
});

describe('test-Reconnect virtual background restore', () => {
    const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'Room.js'), 'utf8');
    const match = roomSource.match(/async function restoreVirtualBackgroundState\(\) \{[\s\S]*?\n\}\n/);
    const resolver = roomSource.match(/async function resolveSavedVirtualBackgroundUrl\(saved\) \{[\s\S]*?\n\}\n/);

    async function restore(saved, available = true, storedVideos = {}) {
        const store = saved ? { virtualBackgroundSettings: JSON.stringify(saved) } : {};
        const context = vm.createContext({
            console: { warn() {} },
            localStorage: { getItem: (key) => store[key] ?? null },
            isVirtualBackgroundAvailable: () => available,
            indexedDBHelper: { getVideoUrl: async (id) => storedVideos[id] || null },
        });
        vm.runInContext(
            `var virtualBackgroundBlurLevel = null, virtualBackgroundSelectedImage = null, virtualBackgroundTransparent = null, virtualBackgroundLastImage;
            ${resolver[0]}
            ${match[0]}
            globalThis.done = restoreVirtualBackgroundState().then(() => {
                globalThis.state = { blur: virtualBackgroundBlurLevel, image: virtualBackgroundSelectedImage, transparent: virtualBackgroundTransparent };
            });`,
            context
        );
        await context.done;
        return JSON.parse(JSON.stringify(context.state));
    }

    it('exists in Room.js', () => {
        (match !== null).should.be.true();
        (resolver !== null).should.be.true();
    });

    it('restores an uploaded background video from its IndexedDB id', async () => {
        const saved = { blurLevel: null, imageUrl: null, videoId: 7, transparent: null };
        (await restore(saved, true, { 7: 'blob:https://localhost/video' })).should.eql({
            blur: null,
            image: 'blob:https://localhost/video',
            transparent: null,
        });
        // Deleted since: nothing to restore
        (await restore(saved)).should.eql({ blur: null, image: null, transparent: null });
    });

    it('restores blur before the rejoin produces the camera', async () => {
        (await restore({ blurLevel: 20, imageUrl: null, transparent: null })).should.eql({
            blur: 20,
            image: null,
            transparent: null,
        });
    });

    it('restores a virtual background image', async () => {
        (
            await restore({ blurLevel: null, imageUrl: '../images/virtual-background/x.jpg', transparent: null })
        ).should.eql({
            blur: null,
            image: '../images/virtual-background/x.jpg',
            transparent: null,
        });
    });

    it('restores a transparent background', async () => {
        (await restore({ blurLevel: null, imageUrl: null, transparent: true })).should.eql({
            blur: null,
            image: null,
            transparent: true,
        });
    });

    it('does nothing when nothing is saved or virtual background is unavailable', async () => {
        (await restore(null)).should.eql({ blur: null, image: null, transparent: null });
        (await restore({ blurLevel: 20 }, false)).should.eql({ blur: null, image: null, transparent: null });
    });
});
