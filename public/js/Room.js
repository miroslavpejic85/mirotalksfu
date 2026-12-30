'use strict';

if (location.href.substr(0, 5) !== 'https') location.href = 'https' + location.href.substr(4, location.href.length - 4);

/**
 * MiroTalk SFU - Room component
 *
 * @link    GitHub: https://github.com/miroslavpejic85/mirotalksfu
 * @link    Official Live demo: https://sfu.mirotalk.com
 * @license Open source: AGPLv3 | Commercial/closed source (official channel): https://docs.mirotalk.com/sites/sfu/
 * @author  Miroslav Pejic - miroslav.pejic.85@gmail.com
 * @version 3.2.15
 *
 */

// ####################################################
// STATIC SETTINGS
// ####################################################

console.log('Window Location', window.location);

const userAgent = navigator.userAgent;
const parser = new UAParser(userAgent);
const parserResult = parser.getResult();
const deviceType = parserResult.device.type || 'desktop';
const isMobileDevice = deviceType === 'mobile';
const isTabletDevice = deviceType === 'tablet';
const isIPadDevice = parserResult.device.model?.toLowerCase() === 'ipad';
const isDesktopDevice = deviceType === 'desktop';
const isFirefox = parserResult.browser.name?.toLowerCase() === 'firefox';
const thisInfo = getInfo();

const isEmbedded = window.self !== window.top;
const showDocumentPipBtn = !isEmbedded && 'documentPictureInPicture' in window;

/**
 * Initializes a Socket.IO client instance with custom connection and reconnection options.
 *
 * @property {string[]} transports - The transport mechanisms to use. Default: ['polling', 'websocket']. Here, only ['websocket'] is used.
 * @property {boolean} reconnection - Whether to automatically reconnect if connection is lost. Default: true.
 * @property {number} reconnectionAttempts - Maximum number of reconnection attempts before giving up. Default: Infinity. Here, set to 10.
 * @property {number} reconnectionDelay - How long to initially wait before attempting a new reconnection (in ms), then doubled at each attempt. Default: 1000.
 * @property {number} reconnectionDelayMax - Maximum amount of time to wait between reconnections (in ms). Default: 5000. Here, set to 15000.
 * @property {number} timeout - Connection timeout before an error is emitted (in ms). Default: 20000.
 * @property {Function} auth - Lets the server recognize this page when it reconnects, and send again the events it missed.
 * @property {Object} query - Sends the room id with the handshake so a load balancer can keep all peers of a room on the same node.
 */
let room_id = getRoomId();

// Secret of this page: the server derives my peer id from it
const sessionKey = Array.from(window.crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0')
).join('');
let lastEventSeq = 0;

const socket = io({
    auth: (callback) => callback({ sessionKey, lastEventSeq }),
    query: { room: room_id },
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    timeout: 20000,
});

socket.onAny((event, data, seq) => {
    if (Number.isInteger(seq)) lastEventSeq = seq;
});

let survey = {
    enabled: true,
    url: 'https://www.questionpro.com/t/AUs7VZq02P',
};

let redirect = {
    enabled: true,
    url: '/newroom',
};

let recCodecs = null;

const _PEER = {
    presenter: '<i class="fa-solid fa-user-shield"></i>',
    presenterActive: '<i class="fa-solid fa-user-shield" style="color: #5ad17f;"></i>',
    guest: '<i class="fa-solid fa-signal"></i>',
    audioOn: '<i class="fas fa-microphone"></i>',
    audioOff: '<i class="fas fa-microphone-slash red"></i>',
    videoOn: '<i class="fas fa-video"></i>',
    videoOff: '<i class="fas fa-video-slash red"></i>',
    screenOn: '<i class="fas fa-desktop"></i>',
    screenOff: '<i class="fas fa-desktop red"></i>',
    noiseSuppressionOn: '<i class="fas fa-ear-listen"></i>',
    noiseSuppressionOff: '<i class="fas fa-ear-listen red"></i>',
    raiseHand: '<i style="color: #FFD700;" class="fas fa-hand-paper pulsate"></i>',
    lowerHand: '',
    acceptPeer: '<i class="fas fa-check"></i>',
    banPeer: '<i class="fas fa-ban red"></i>',
    ejectPeer: '<i class="fas fa-right-from-bracket red"></i>',
    geoLocation: '<i class="fas fa-location-dot"></i>',
    remoteControl: '<i class="fas fa-computer-mouse"></i>',
    sendFile: '<i class="fas fa-upload"></i>',
    sendMsg: '<i class="fas fa-paper-plane"></i>',
    sendVideo: '<i class="fab fa-youtube"></i>',
    pinPeer: '<i class="fas fa-map-pin"></i>',
    gridShow: '<i class="fas fa-eye"></i>',
    gridHide: '<i class="fas fa-eye-slash"></i>',
    ai: '<i class="fas fa-robot"></i>',
    aiAllowed: '<i class="fas fa-robot" style="color: #5ad17f;"></i>',
};

const initUser = document.getElementById('initUser');
// Keep a reference: #initUser (and this button) leaves the DOM when the join popup closes
const initVideoAudioRefreshButton = document.getElementById('initVideoAudioRefreshButton');
const initVideoContainerClass = document.querySelector('.init-video-container');
let onInitModalClosed = null;
const bars = document.querySelectorAll('.volume-bar');

// Whiteboard
const wbImageInput = 'image/*';
const wbPdfInput = 'application/pdf';
// Per-page image budget (data URL chars), well under the server's 2 MB whiteboard message cap
const wbPdfMaxPageChars = 600_000;
// Reference dimensions for whiteboard (16:9 aspect ratio)
const wbReferenceWidth = 1920;
const wbReferenceHeight = 1080;
const wbGridSize = 20;
const wbStroke = '#cccccc63';
const wbMinZoom = 0.05;
const wbMaxZoom = 20;
let wbGridVisible = false;
let wbIsExporting = false;
// Set once the user zooms/pans: resizes then keep their view instead of fitting the board
let wbIsViewportCustom = false;
// Canvas settings saved while Space is held for panning
let wbSpacePanState = null;
let wbEditingNoteText = null;
// Pinned into the video layout (videoPinMediaContainer) instead of floating; wbHome restores it
let wbIsPinned = false;
let wbHome = null;

const swalImageUrl = '../images/pricing-illustration.svg';

// Media
const sinkId = 'sinkId' in HTMLMediaElement.prototype;

// ####################################################
// LOCAL STORAGE
// ####################################################

const lS = new LocalStorage();

const storedSettings = lS.getLocalStorageSettings();
const localStorageSettings = storedSettings || lS.SFU_SETTINGS;
// Buttons bar visible by default on every device, unless the user chose otherwise (older saved settings lack the key)
if (storedSettings?.keep_buttons_visible === undefined) localStorageSettings.keep_buttons_visible = true;

const locallyHiddenPeerIds = new Set();

let isHiddenParticipantsFilterActive = false;
let participantsAIFilter = ''; // 'with' or 'without' AI access, empty shows everyone

const localStorageDevices = lS.getLocalStorageDevices() || lS.LOCAL_STORAGE_DEVICES;

const localStorageInitConfig = lS.getLocalStorageInitConfig() || lS.INIT_CONFIG;

console.log('LOCAL_STORAGE', {
    localStorageSettings: localStorageSettings,
    localStorageDevices: localStorageDevices,
    localStorageInitConfig: localStorageInitConfig,
});

// ####################################################
// THEME CUSTOM COLOR - PICKER
// ####################################################

const themeCustom = {
    input: document.getElementById('themeColorPicker'),
    color: localStorageSettings.theme_color ? localStorageSettings.theme_color : '#000000',
    keep: localStorageSettings.theme_custom ? localStorageSettings.theme_custom : false,
};

const pickr = Pickr.create({
    el: themeCustom.input,
    theme: 'classic', // or 'monolith', or 'nano'
    default: themeCustom.color,
    useAsButton: true,

    swatches: [
        'rgba(244, 67, 54, 1)',
        'rgba(233, 30, 99, 0.95)',
        'rgba(156, 39, 176, 0.9)',
        'rgba(103, 58, 183, 0.85)',
        'rgba(63, 81, 181, 0.8)',
        'rgba(33, 150, 243, 0.75)',
        'rgba(3, 169, 244, 0.7)',
        'rgba(0, 188, 212, 0.7)',
        'rgba(0, 150, 136, 0.75)',
        'rgba(76, 175, 80, 0.8)',
        'rgba(139, 195, 74, 0.85)',
        'rgba(205, 220, 57, 0.9)',
        'rgba(255, 235, 59, 0.95)',
        'rgba(255, 193, 7, 1)',
    ],

    components: {
        // Main components
        preview: true,
        opacity: true,
        hue: true,

        // Input / output Options
        interaction: {
            hex: false,
            rgba: false,
            hsla: false,
            hsva: false,
            cmyk: false,
            input: false,
            clear: false,
            save: false,
        },
    },
})
    .on('init', (pickr) => {
        themeCustom.input.value = pickr.getSelectedColor().toHEXA().toString(0);
    })
    .on('change', (color) => {
        themeCustom.color = color.toHEXA().toString();
        themeCustom.input.value = themeCustom.color;
        setCustomTheme();
    })
    .on('changestop', (color) => {
        localStorageSettings.theme_color = themeCustom.color;
        lS.setSettings(localStorageSettings);
    });

// ####################################################
// ENUMERATE DEVICES SELECTS
// ####################################################

const participantsCountBadge = getId('participantsCountBadge');
const videoSelect = getId('videoSelect');
const videoQuality = getId('videoQuality');
const videoFps = getId('videoFps');
const screenQuality = getId('screenQuality');
const screenFps = getId('screenFps');
const screenOptimization = getId('screenOptimization');
const screenCamLayoutSelect = getId('screenCamLayoutSelect');
const initVideoSelect = getId('initVideoSelect');
const microphoneSelect = getId('microphoneSelect');
const initMicrophoneSelect = getId('initMicrophoneSelect');
const speakerSelect = getId('speakerSelect');
const initSpeakerSelect = getId('initSpeakerSelect');
const speakerVolume = getId('speakerVolume');
const speakerVolumeValue = getId('speakerVolumeValue');

const startVideoBtn = getId('startVideoButton');
const startAudioBtn = getId('startAudioButton');
const stopVideoBtn = getId('stopVideoButton');
const stopAudioBtn = getId('stopAudioButton');
const videoDropdown = getId('startVideoDeviceDropdown');
const audioDropdown = getId('startAudioDeviceDropdown');
const videoToggle = getId('startVideoDeviceMenuButton');
const audioToggle = getId('startAudioDeviceMenuButton');
const videoMenu = getId('startVideoDeviceMenu');
const audioMenu = getId('startAudioDeviceMenu');

const settingsSplit = getId('settingsSplit');
const settingsExtraDropdown = getId('settingsExtraDropdown');
const settingsExtraToggle = getId('settingsExtraToggle');
const settingsExtraMenu = getId('settingsExtraMenu');
const noExtraButtons = getId('noExtraButtons');
const openNetworkSettingsButton = getId('openNetworkSettingsButton');
const copyRoomUrlBtn = getId('copyRoomUrlBtn');
const participantsSplit = getId('participantsSplit');
const raiseHandSplit = getId('raiseHandSplit');
const raiseHandReactionsDropdown = getId('raiseHandReactionsDropdown');
const raiseHandRoomReactionsBtn = getId('raiseHandRoomReactionsBtn');
const raiseHandGestureRow = getId('raiseHandGestureRow');
const raiseHandGestureSwitch = getId('raiseHandGestureSwitch');
const participantsInviteBtn = getId('participantsInviteBtn');
const participantsCopyInviteLinkBtn = getId('participantsCopyInviteLinkBtn');
const participantsEmailInviteBtn = getId('participantsEmailInviteBtn');
const shareCardActions = getId('shareCardActions');
const tabSipPhoneBtn = getId('tabSipPhoneBtn');
const sipWsServer = getId('sipWsServer');
const sipDomain = getId('sipDomain');
const sipUsername = getId('sipUsername');
const sipAuthUsername = getId('sipAuthUsername');
const sipPassword = getId('sipPassword');
const sipTarget = getId('sipTarget');
const sipHackIpInContact = getId('sipHackIpInContact');
const sipDisplayName = getId('sipDisplayName');
const sipOutboundProxy = getId('sipOutboundProxy');
const sipPhoneGateway = getId('sipPhoneGateway');
const sipRegisterExpires = getId('sipRegisterExpires');
const sipStatus = getId('sipStatus');
const sipStatusBar = getId('sipStatusBar');
const sipCallTimer = getId('sipCallTimer');
const sipRemoteAudio = getId('sipRemoteAudio');
const sipAccountDetails = getId('sipAccountDetails');
const sipAccountSummary = getId('sipAccountSummary');
const sipGenerateUserBtn = getId('sipGenerateUserBtn');
const sipCopyUserBtn = getId('sipCopyUserBtn');
const sipRegisterBtn = getId('sipRegisterBtn');
const sipUnregisterBtn = getId('sipUnregisterBtn');
const sipTargetType = getId('sipTargetType');
const sipTargetPreview = getId('sipTargetPreview');
const sipBackspaceBtn = getId('sipBackspaceBtn');
const sipDialpad = getId('sipDialpad');
const sipCallBtn = getId('sipCallBtn');
const sipMuteBtn = getId('sipMuteBtn');
const sipMuteLabel = getId('sipMuteLabel');
const sipHangupBtn = getId('sipHangupBtn');
const sipIncomingActions = getId('sipIncomingActions');
const sipIncomingFrom = getId('sipIncomingFrom');
const sipAcceptBtn = getId('sipAcceptBtn');
const sipRejectBtn = getId('sipRejectBtn');
const sipRecentCalls = getId('sipRecentCalls');
const sipRecentList = getId('sipRecentList');
const tabWhipBtn = getId('tabWhipBtn');
const tabIpCameraBtn = getId('tabIpCameraBtn');

const exitDropdown = getId('exitDropdown');
const exitMenu = getId('exitMenu');
const exitLeaveBtn = getId('exitLeaveBtn');
const exitLeaveAllBtn = getId('exitLeaveAllBtn');

// ####################################################
// VIRTUAL BACKGROUND DEFAULT IMAGES AND INIT CLASS
// ####################################################

const fallbackVirtualBackgrounds = Object.values(image.virtualBackground);
let virtualBackgrounds = [...fallbackVirtualBackgrounds];
// Animated presets: only for the camera background pickers (virtualBackgrounds also feeds the room background)
let virtualBackgroundVideos = [];

const defaultVirtualBackgroundManifestPath = '../images/virtual-background/default/manifest.json';
const defaultVirtualBackgroundPathPattern =
    /^\.\.\/images\/virtual-background\/default\/[A-Za-z0-9._-]+\.(?:jpe?g|png|gif|webp)$/i;
const defaultVirtualBackgroundVideoPathPattern =
    /^\.\.\/images\/virtual-background\/videos\/[A-Za-z0-9._-]+\.(?:mp4|webm)$/i;
const defaultVirtualBackgroundPosterPathPattern =
    /^\.\.\/images\/virtual-background\/videos\/[A-Za-z0-9._-]+\.(?:jpe?g|png|webp)$/i;

loadVirtualBackgroundsFromManifest();

// Camera background presets: images, then videos
function getVirtualBackgroundPresets() {
    return [...virtualBackgrounds, ...virtualBackgroundVideos];
}

function loadVirtualBackgroundVideos(manifestVideos) {
    const videos = (Array.isArray(manifestVideos) ? manifestVideos : []).filter(
        (video) =>
            typeof video?.src === 'string' &&
            defaultVirtualBackgroundVideoPathPattern.test(video.src) &&
            (video.poster === undefined ||
                (typeof video.poster === 'string' && defaultVirtualBackgroundPosterPathPattern.test(video.poster)))
    );
    videos.forEach((video) => VirtualBackground.registerVideoPoster(video.src, video.poster));
    virtualBackgroundVideos = [...new Set(videos.map((video) => video.src))];
}

async function loadVirtualBackgroundsFromManifest() {
    try {
        const response = await fetch(defaultVirtualBackgroundManifestPath, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`Status ${response.status}`);
        }

        const manifest = await response.json();
        loadVirtualBackgroundVideos(manifest?.videos);
        const manifestBackgrounds = Array.isArray(manifest?.backgrounds) ? manifest.backgrounds : [];
        const validBackgrounds = [
            ...new Set(
                manifestBackgrounds.filter(
                    (backgroundPath) =>
                        typeof backgroundPath === 'string' && defaultVirtualBackgroundPathPattern.test(backgroundPath)
                )
            ),
        ];

        if (!validBackgrounds.length) {
            throw new Error('No valid background paths found');
        }

        virtualBackgrounds = validBackgrounds;
        return virtualBackgrounds;
    } catch (error) {
        console.warn('Unable to load default virtual backgrounds manifest, using fallback list.', error);
        virtualBackgrounds = [...fallbackVirtualBackgrounds];
        return virtualBackgrounds;
    }
}

const virtualBackground = new VirtualBackground();

const isMediaStreamTrackAndTransformerSupported = virtualBackground.checkSupport();

// Face accessories and filters, processed locally in the browser (public/video-effects)
const videoEffects =
    typeof MiroTalkVideoEffects !== 'undefined' && MiroTalkVideoEffects.isSupported()
        ? new MiroTalkVideoEffects()
        : null;
let videoEffectsPanel = null;
// Lobby preview without effects: the camera, or its virtual background
let initVideoBaseStream = null;
let isInitVideoEffectsRunning = false;

// ####################################################
// DYNAMIC SETTINGS
// ####################################################

let preventExit = false;
let bypassBeforeUnloadOnce = false;

let virtualBackgroundBlurLevel;
let virtualBackgroundSelectedImage;
let virtualBackgroundTransparent;
let virtualBackgroundLastImage;

const swalBackground = 'var(--surface-bg)'; // follows the theme

let rc = null;
let producer = null;
let participantsCount = 0;
let showCameraOffParticipants = localStorageSettings.show_camera_off_participants !== false;
let lobbyParticipantsCount = 0;
let chatMessagesId = 0;

let room_password = getRoomPassword();
let room_duration = getRoomDuration();
let peer_name = getPeerName();
let peer_avatar = getPeerAvatar();
let hasTemporaryAvatar = !!(
    peer_avatar &&
    localStorageSettings.peer_avatar &&
    peer_avatar === localStorageSettings.peer_avatar
);
let peer_uuid = getPeerUUID();
let peer_token = getPeerToken();
let isScreenAllowed = getScreen();
let isHideMeActive = getHideMeActive();
let notify = getNotify();
let chat = getChat();
isPresenter = isPeerPresenter();

let peer_info = null;

let isPushToTalkActive = false;
let isPushToTalkPressed = false;
let pushToTalkAudioContext = null;
let isPitchBarEnabled = true;
let isSpeakingHighlightEnabled = true;
let isSoundEnabled = true;
let isKeepButtonsVisible = false;
let isChatPinEnabled = true;
let isShortcutsEnabled = false;
let isBroadcastingEnabled = false;
let isLobbyEnabled = false;
let hostOnlyRecording = false;
let isEnumerateAudioDevices = false;
let isEnumerateVideoDevices = false;
let isAudioAllowed = false;
let isVideoAllowed = false;
let mediaErrors = { audio: null, video: null }; // last getUserMedia error name per device type
let unusableSavedDevices = { audio: false, video: false }; // saved device is present but could not be opened (busy)
let isRetryingMedia = false;
let isVideoPrivacyActive = false;
let isRecording = false;
let isParticipantsListOpen = false;
let isBreakoutPanelOpen = false;
let breakoutRooms = [];
let isVideoControlsOn = false;
let isChatPasteTxt = false;
let isChatMarkdownOn = false;
let isChatGPTOn = false;
let isDeepSeekOn = false;
let isSpeechSynthesisSupported = 'speechSynthesis' in window;
let joinRoomWithoutAudioVideo = true;
let joinRoomWithScreen = false;

let audio = false;
let video = false;
let screen = false;
let hand = false;
let camera = 'user';
let sessionVideoMirror = true;

let isTranscriptionEnabled = true; // on this server, whatever this browser supports
let gestureHandRaiseEnabled = false;
let handGestureManager = null;

let recTimer = null;
let recElapsedTime = null;
let recShowInfo = true;

let wbCanvas = null;
let wbIsLock = false;
let wbIsDrawing = false;
let wbIsOpen = false;
let wbIsKeptClosed = false; // others drew on it while the editor was in use: closed, but with drawings to share
let wbIsRedoing = false;
let wbIsObject = false;
let wbIsEraser = false;
let wbIsPencil = false;
let wbIsVanishing = false;
let wbIsBgTransparent = false;
let wbIsApplyingRemote = false;
let wbShowParticipantNames = false;
let wbObjectIdCounter = 0;
let wbLastPointerEmitAt = 0;
const wbTextSyncTimers = new Map();
const wbParticipantLabels = new Map();
let wbPop = [];
let wbVanishingObjects = [];
let coords = {};

let isButtonsVisible = false;
let isButtonsBarOver = false;

let isRoomLocked = false;
let isJoinLocked = false;

let initStream = null;
// Server-wide layout/media defaults for this device (config.media.conference), loaded with /config
let conferenceProfile = resolveConferenceProfile(null, isMobileDevice);
// Direct join (/join?...&name=): the lobby is skipped, so no preview camera is opened
let isDirectJoin = false;
let isInitVideoLoaded = false;
let initGravatarTimer = null;
let initGravatarToken = 0;

let audioContext = null;
let workletNode = null;

// window.location.origin + '/join/' + roomId
// window.location.origin + '/join/?room=' + roomId + '&token=' + myToken

let RoomURL = window.location.origin + getJoinRoomPath(room_id);

let isExiting = false;
let isLeavingRoom = false;

let transcription;

let quill = null;

// ####################################################
// SIP PHONE (MVP)
// ####################################################

function initSipPhoneControls() {
    if (typeof window.initSipPhoneMvp !== 'function') {
        console.warn('[SIP] initSipPhoneMvp is not available');
        return;
    }

    window.initSipPhoneMvp({
        elements: {
            tabSipPhoneBtn,
            sipWsServer,
            sipDomain,
            sipUsername,
            sipAuthUsername,
            sipPassword,
            sipTarget,
            sipHackIpInContact,
            sipDisplayName,
            sipOutboundProxy,
            sipPhoneGateway,
            sipRegisterExpires,
            sipStatus,
            sipStatusBar,
            sipCallTimer,
            sipRemoteAudio,
            sipAccountDetails,
            sipAccountSummary,
            sipGenerateUserBtn,
            sipCopyUserBtn,
            sipRegisterBtn,
            sipUnregisterBtn,
            sipTargetType,
            sipTargetPreview,
            sipBackspaceBtn,
            sipDialpad,
            sipCallBtn,
            sipMuteBtn,
            sipMuteLabel,
            sipHangupBtn,
            sipIncomingActions,
            sipIncomingFrom,
            sipAcceptBtn,
            sipRejectBtn,
            sipRecentCalls,
            sipRecentList,
        },
        getPeerName: () => peer_name,
        openSipTab: (e) => rc.openTab(e, 'tabSipPhone'),
        onUsernameCopied: () => userLog('toast', 'SIP username copied', 'top-end', 2000),
        onIncomingCall: () => userLog('info', 'Incoming SIP call', 'top-end', 6000),
    });
}

// ####################################################
// WHIP PUBLISH (client, RFC 9725)
// ####################################################

let whipClient = null;

function initWhipClientControls() {
    if (typeof window.initWhipClient !== 'function') {
        console.warn('[WHIP] initWhipClient is not available');
        return;
    }

    const elementIds = [
        'tabWhipBtn',
        'whipLiveStatus',
        'whipLiveLabel',
        'whipLiveStatusText',
        'whipStopButton',
        'whipStatus',
        'whipUseRoomBtn',
        'whipEndpoint',
        'whipAuthRow',
        'whipAuthType',
        'whipToken',
        'whipUsername',
        'whipPassword',
        'whipName',
        'whipSource',
        'whipAudio',
        'whipBitrate',
        'whipStartButton',
        'whipIngestSection',
        'whipGenerateTokenBtn',
        'whipIngestToggle',
        'whipIngestFields',
        'whipIngestUrl',
        'whipIngestToken',
        'whipCopyIngestUrlBtn',
        'whipCopyIngestTokenBtn',
    ];

    whipClient = window.initWhipClient({
        elements: Object.fromEntries(elementIds.map((id) => [id, getId(id)])),
        roomId: room_id,
        getPeerName: () => peer_name,
        getLocalStreams: () => ({ video: rc?.localVideoStream, audio: rc?.localAudioStream }),
        getDeviceIds: () => ({ video: videoSelect?.value, audio: microphoneSelect?.value }),
        canUseRoomEndpoint: () => Boolean(rc?.whipIngestEnabled && isPresenter),
        requestRoomToken: async () => {
            const { token, path } = await rc.socket.request('getWhipToken');
            return { url: window.location.origin + path, token };
        },
        openWhipTab: (e) => rc.openTab(e, 'tabWhip'),
        onCopied: () => userLog('success', 'Copied to clipboard', 'top-end', 2000),
        onStateChange: (state) => {
            if (state === 'live') userLog('success', 'WHIP publishing started', 'top-end', 3000);
        },
    });
}

// ####################################################
// IP CAMERAS (RTSP, presenters only)
// ####################################################

let ipCameraPanel = null;

function initIpCameraControls() {
    if (typeof window.initIpCameraPanel !== 'function') {
        console.warn('[IpCamera] initIpCameraPanel is not available');
        return;
    }

    const elementIds = [
        'ipCameraForm',
        'ipCameraName',
        'ipCameraUrl',
        'ipCameraAddButton',
        'ipCameraList',
        'ipCameraEmpty',
        'ipCameraStatus',
    ];

    ipCameraPanel = window.initIpCameraPanel({
        elements: Object.fromEntries(elementIds.map((id) => [id, getId(id)])),
        // Raw emit: error replies also carry the camera list (socket.request would reject with the message only)
        request: (payload) =>
            new Promise((resolve) => {
                rc.socket
                    .timeout(20000)
                    .emit('ipCamera', payload, (error, response) =>
                        resolve(error ? { error: 'Unable to reach the server' } : response)
                    );
            }),
        confirmRemove: async (name) => {
            const result = await Swal.fire({
                background: swalBackground,
                imageUrl: image.delete,
                position: 'center',
                title: 'Remove camera',
                text: `${name}`,
                ...swalDestructiveOptions(),
                confirmButtonText: 'Remove camera',
                cancelButtonText: 'Cancel',
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
            return result.isConfirmed;
        },
        onAdded: (camera) => {
            if (camera) userLog('success', `IP camera ${camera.name} added`, 'top-end', 3000);
        },
    });

    if (tabIpCameraBtn) {
        tabIpCameraBtn.onclick = (e) => {
            rc.openTab(e, 'tabIpCamera');
            ipCameraPanel.refresh();
        };
    }
}

// ####################################################
// INIT ROOM
// ####################################################

document.addEventListener('DOMContentLoaded', function () {
    initCursorLightEffect();
    initDocumentListener();
    socket.once('connect', () => {
        initClient();
    });
});

// ####################################################
// MOUSE CURSOR LIGHT EFFECT
// ####################################################

function initCursorLightEffect() {
    if (!videoMediaContainer || !isDesktopDevice) return;
    videoMediaContainer.classList.add('mouse-light');
    videoMediaContainer.addEventListener('mousemove', function (e) {
        const rect = videoMediaContainer.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        videoMediaContainer.style.setProperty('--mouse-x', x + '%');
        videoMediaContainer.style.setProperty('--mouse-y', y + '%');
    });
}

function initDocumentListener() {
    // Close navbar dropdowns when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.navbar-dropdown')) {
            document.querySelectorAll('.navbar-dropdown-content.show').forEach((el) => el.classList.remove('show'));
        }
    });
}

async function initClient() {
    // RTCStats must wrap RTCPeerConnection/getUserMedia before any media is requested
    await RtcStatsMonitor.ready;

    await getThemes();
    setTheme();

    // Transcription
    transcription = new Transcription();
    transcription.init();

    if (!isMobileDevice) {
        refreshMainButtonsToolTipPlacement();
        setTippy('mySettingsCloseBtn', 'Close', 'bottom');
        setTippy('shareCardCopy', 'Copy meeting link', 'top');
        setTippy('shareCardQrToggle', 'Show QR code', 'top');
        setTippy('mySettingsNavToggleBtn', 'Settings navigation', 'bottom');
        setTippy(
            'switchDominantSpeakerFocus',
            'If Active, When a participant speaks, their video will be focused and enlarged',
            'right'
        );
        setTippy(
            'switchNoiseSuppression',
            'If Active, the audio will be processed to reduce background noise, making the voice clearer',
            'right'
        );
        setTippy(
            'switchPushToTalk',
            'If Active, When SpaceBar keydown the microphone will be resumed, on keyup will be paused, like a walkie-talkie',
            'right'
        );
        setTippy('lobbyAcceptAllBtn', 'Accept', 'top');
        setTippy('lobbyRejectAllBtn', 'Reject', 'top');
        setTippy(
            'switchBroadcasting',
            'Broadcasting is the dissemination of audio or video content to a large audience (one to many)',
            'right'
        );
        setTippy(
            'switchLobby',
            'Lobby mode lets you protect your meeting by only allowing people to enter after a formal approval by a moderator',
            'right'
        );
        setTippy('initVideoAudioRefreshButton', 'Refresh audio/video devices', 'top');
        setTippy(
            'screenOptimizationLabel',
            'Detail: For high fidelity (screen sharing with text/graphics)<br />Motion: For high frame rate (video playback, game streaming',
            'right',
            true
        );
        setTippy('switchPitchBar', 'Toggle audio pitch bar', 'right');
        setTippy('switchSpeakingHighlight', 'Toggle the active speaker highlight', 'right');
        setTippy('switchSounds', 'Toggle the sounds notifications', 'right');
        setTippy('switchShowCameraOffParticipants', 'Show participants with the camera off in the grid', 'right');
        setTippy('switchShare', "Show 'Share Room' popup on join", 'right');
        setTippy('switchKeepButtonsVisible', 'Keep buttons always visible', 'right');
        setTippy('switchKeepVideoButtonsVisible', 'Always show video controls', 'right');
        setTippy('switchKeepAwake', 'Prevent sleep while the meeting is visible, even with the camera on', 'right');
        setTippy('switchChatPin', 'Auto pin chat when opened', 'right');
        setTippy('copyRoomUrlBtn', 'Share room link', 'left');
        setTippy('sessionTime', 'Session time', 'right');
        setTippy(
            'switchHostOnlyRecording',
            'Only the host (presenter) has the capability to record the meeting',
            'right'
        );
        setTippy('refreshVideoFiles', 'Refresh', 'left');
        setTippy('switchServerRecording', 'The recording will be stored on the server rather than locally', 'right');
        setTippy('whiteboardGhostButton', 'Toggle transparent background', 'bottom');
        setTippy('whiteboardGridBtn', 'Toggle whiteboard grid', 'bottom');
        setTippy('wbBackgroundColorEl', 'Background color', 'bottom');
        setTippy('wbDrawingColorEl', 'Drawing color', 'bottom');
        setTippy('whiteboardPencilBtn', 'Drawing mode', 'bottom');
        setTippy('whiteboardVanishingBtn', 'Vanishing pen (disappears in 5s)', 'bottom');
        setTippy('whiteboardEraserBtn', 'Eraser', 'bottom');
        setTippy('whiteboardObjectBtn', 'Object mode', 'bottom');
        setTippy('whiteboardUndoBtn', 'Undo', 'bottom');
        setTippy('whiteboardRedoBtn', 'Redo', 'bottom');
        setTippy('whiteboardLockBtn', 'Toggle Lock whiteboard', 'right');
        setTippy('whiteboardUnlockBtn', 'Toggle Lock whiteboard', 'right');
        setTippy('whiteboardParticipantNamesSwitch', 'Show participant names on the whiteboard', 'left');
        setTippy('whiteboardCloseBtn', 'Close', 'bottom');
        setTippy('whiteboard__pin', 'Toggle pin', 'bottom');
        setTippy('whiteboardZoomOutBtn', 'Zoom out', 'top');
        setTippy('whiteboardZoomResetBtn', 'Reset zoom', 'top');
        setTippy('whiteboardZoomInBtn', 'Zoom in', 'top');
        setTippy('whiteboardZoomFitBtn', 'Zoom to fit content', 'top');
        setTippy('chatCleanTextButton', 'Clear', 'top');
        setTippy('chatPasteButton', 'Paste', 'top');
        setTippy('chatSendButton', 'Send', 'top');
        setTippy('showChatOnMsg', 'Open chat on new messages', 'bottom');
        setTippy('chatOnVideoRow', 'Show new messages over the video instead of opening the chat', 'bottom');
        setTippy('speechIncomingMsg', 'Read incoming messages aloud', 'bottom');
        setTippy('chatTime12h', 'Use 12-hour AM/PM time', 'bottom');
        setTippy('chatSpeechStartButton', 'Start speech recognition', 'top');
        setTippy('chatSpeechStopButton', 'Stop speech recognition', 'top');
        setTippy('chatEmojiButton', 'Emoji', 'top');
        setTippy('chatGifButton', 'GIF', 'top');
        setTippy('chatTranslateButton', 'Translate my messages', 'top');
        setTippy('chatShowParticipantsListBtn', 'Toggle participants list', 'bottom');
        setTippy('chatBackBtn', 'Back to everyone', 'bottom');
        setTippy('chatMarkdownButton', 'Markdown', 'top');
        setTippy('fileShareChatButton', 'Share file', 'top');
        setTippy('chatCloseButton', 'Close', 'bottom');
        setTippy('chatTogglePin', 'Toggle pin', 'bottom');
        setTippy('chatHideParticipantsList', 'Hide', 'bottom');
        setTippy('chatMaxButton', 'Maximize', 'bottom');
        setTippy('chatMinButton', 'Minimize', 'bottom');
        setTippy('pollTogglePin', 'Toggle pin', 'bottom');
        setTippy('breakoutTogglePin', 'Toggle pin', 'bottom');
        setTippy('breakoutMaxButton', 'Maximize', 'bottom');
        setTippy('breakoutMinButton', 'Minimize', 'bottom');
        setTippy('breakoutRefreshBtn', 'Refresh rooms', 'bottom');
        setTippy('breakoutDeleteAllBtn', 'Delete all rooms', 'bottom');
        setTippy('breakoutPanelCloseBtn', 'Close', 'bottom');
        setTippy('pollMaxButton', 'Maximize', 'bottom');
        setTippy('pollMinButton', 'Minimize', 'bottom');
        setTippy('pollSaveButton', 'Save results', 'bottom');
        setTippy('pollCloseBtn', 'Close', 'bottom');
        setTippy('editorLockBtn', 'Toggle Lock editor', 'bottom');
        setTippy('editorUnlockBtn', 'Toggle Lock editor', 'bottom');
        setTippy('editorCollabBtn', 'Switch to Private Note (your notes will NOT be shared)', 'bottom');
        setTippy('editorPrivateBtn', 'Switch back to Collaborative editor', 'bottom');
        setTippy('editorRoom__pin', 'Toggle pin', 'bottom');
        setTippy('editorUndoBtn', 'Undo', 'bottom');
        setTippy('editorRedoBtn', 'Redo', 'bottom');
        setTippy('editorCopyBtn', 'Copy', 'bottom');
        setTippy('editorSaveBtn', 'Save', 'bottom');
        setTippy('editorCloseBtn', 'Close', 'bottom');
        setTippy('editorCleanBtn', 'Clear', 'bottom');
        setTippy('pollAddOptionBtn', 'Add option', 'top');
        setTippy('pollDelOptionBtn', 'Delete option', 'top');
        setTippy('participantsSaveBtn', 'Save participants info', 'bottom');
        setTippy('participantsRaiseHandBtn', 'Toggle raise hands', 'bottom');
        setTippy('participantsUnreadMessagesBtn', 'Toggle unread messages', 'bottom');
        setTippy('participantsHiddenBtn', 'Hidden participants', 'bottom');
        setTippy('transcriptionCloseBtn', 'Close', 'bottom');
        setTippy('transcriptionTogglePinBtn', 'Toggle pin', 'bottom');
        setTippy('transcriptionMaxBtn', 'Maximize', 'bottom');
        setTippy('transcriptionMinBtn', 'Minimize', 'bottom');
        setTippy('transcriptionSpeechStatus', 'Status', 'bottom');
        setTippy('transcriptShowOnMsg', 'Open transcript on new messages', 'bottom');
        setTippy('transcriptSendToAll', 'When enabled, your transcription will be sent to all participants', 'bottom');
        setTippy(
            'transcriptWhisperMode',
            'When enabled, uses server-side Whisper for higher accuracy transcription',
            'bottom'
        );
        setTippy('transcriptionSpeechStart', 'Start transcription', 'top');
        setTippy('transcriptionSpeechStop', 'Stop transcription', 'top');
    }
    setupWhiteboard();
    initEnumerateDevices();
    initSipPhoneControls();
    initWhipClientControls();
    initIpCameraControls();
    setupInitButtons();
}

// ####################################################
// HANDLE MAIN BUTTONS TOOLTIP
// ####################################################

function refreshMainButtonsToolTipPlacement() {
    if (!isMobileDevice) {
        //
        const position = BtnsBarPosition.options[BtnsBarPosition.selectedIndex].value;
        const bPlacement = position == 'horizontal' ? 'top' : 'right';

        // Bottom buttons
        setTippy(
            'startAudioButton',
            isMediaUnavailable('audio') ? 'Microphone unavailable' : 'Start the audio',
            bPlacement
        );
        setTippy('stopAudioButton', 'Stop the audio', bPlacement);
        setTippy(
            'startVideoButton',
            isMediaUnavailable('video') ? 'Camera unavailable' : 'Start the video',
            bPlacement
        );
        setTippy('stopVideoButton', 'Stop the video', bPlacement);
        setTippy('swapCameraButton', 'Swap the camera', bPlacement);
        setTippy('startScreenButton', 'Start screen share', bPlacement);
        setTippy('stopScreenButton', 'Stop screen share', bPlacement);
        setTippy('raiseHandButton', 'Raise your hand', bPlacement);
        setTippy('lowerHandButton', 'Lower your hand', bPlacement);
        setTippy('chatButton', 'Toggle the chat', bPlacement);
        setTippy('participantsButton', 'Toggle participants list', bPlacement);
        setTippy('participantViewButton', 'Change participant view', bPlacement);
        setTippy('settingsButton', 'Toggle the settings', bPlacement);
        refreshExitButtonTooltip(bPlacement);
    }
}

function refreshExitButtonTooltip(placement) {
    if (!exitButton || isMobileDevice) return;
    if (isPresenter && participantsCount > 1) {
        exitButton._tippy?.destroy();
        return;
    }
    const buttonPlacement =
        placement || (BtnsBarPosition.options[BtnsBarPosition.selectedIndex].value == 'horizontal' ? 'top' : 'right');
    setTippy('exitButton', 'Leave room', buttonPlacement);
}

// ####################################################
// HANDLE TOOLTIP
// ####################################################

function setTippy(elem, content, placement, allowHTML = false) {
    const element = document.getElementById(elem);
    if (element) {
        if (element._tippy) {
            element._tippy.destroy();
        }
        try {
            tippy(element, {
                content: content,
                placement: placement,
                allowHTML: allowHTML,
            });
        } catch (err) {
            console.error('setTippy error', err.message);
        }
        syncTooltipAriaLabel(element, content, allowHTML);
    } else {
        console.warn('setTippy element not found with content', content);
    }
}

// Give icon-only controls an accessible name that follows their tooltip text.
function syncTooltipAriaLabel(element, content, allowHTML) {
    if (allowHTML || typeof content !== 'string' || !content.trim()) return;
    const ownedByTooltip = element.dataset.ariaFromTooltip === 'true';
    if (!ownedByTooltip && (element.hasAttribute('aria-label') || element.textContent.trim())) return;
    const label = window.i18n?.t ? window.i18n.t(content, 'tooltips') : content;
    element.setAttribute('aria-label', label);
    element['__i18nAttr_aria-label'] = content; // translated again when the language changes
    element.dataset.ariaFromTooltip = 'true';
}

// ####################################################
// HELPERS
// ####################################################

function getQueryParam(param) {
    const urlParams = new URLSearchParams(window.location.search);
    return filterXSS(urlParams.get(param));
}

// ####################################################
// GET ROOM ID
// ####################################################

function getRoomId() {
    let queryRoomId = getQueryParam('room');
    let roomId = queryRoomId ? queryRoomId : location.pathname.substring(6);
    if (roomId == '' || roomId === 'random') {
        roomId = makeId(12);
    }
    console.log('Direct join', { room: roomId });
    window.localStorage.lastRoom = roomId;
    return roomId;
}

function getJoinRoomPath(roomId) {
    // Path ids are read as-is (not decoded): use /join/<id> only if it round-trips, else ?room= (e.g. abc% -> nginx 400)
    return /^(?:[\w.~!$&'()*+,;=:@-]|%[0-9A-Fa-f]{2})+$/.test(roomId)
        ? '/join/' + roomId
        : '/join/?room=' + encodeURIComponent(roomId);
}

function makeId(length) {
    let result = '';
    let characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let charactersLength = characters.length;
    for (let i = 0; i < length; i++) {
        result += characters.charAt(Math.floor(Math.random() * charactersLength));
    }
    return result;
}

// ####################################################
// INIT ROOM
// ####################################################

async function initRoom() {
    if (!isAudioAllowed && !isVideoAllowed && !joinRoomWithoutAudioVideo) {
        openURL(`/permission?room_id=${room_id}&message=Not allowed both Audio and Video`);
    } else {
        setButtonsInit();
        handleSelectsInit();
        handleUsernameEmojiPicker();
        await whoAreYou();
        await setSelectsInit();
    }
}

// ####################################################
// ENUMERATE DEVICES
// ####################################################

async function initEnumerateDevices() {
    console.log('01 ----> init Enumerate Devices');
    const hidePermissionHint = showPermissionHintIfNeeded();
    await initEnumerateVideoDevices();
    await initEnumerateAudioDevices();
    hidePermissionHint();
    await initRoom();
}

/**
 * Show the camera/microphone hint on the loading card, unless access was already granted or denied.
 * Does not delay the media request.
 * @returns {Function} call it when the media requests are done
 */
function showPermissionHintIfNeeded() {
    let done = false;
    const query = async (name) => {
        try {
            return (await navigator.permissions.query({ name })).state;
        } catch (err) {
            return 'prompt'; // Not supported by this browser: the prompt may appear
        }
    };
    Promise.all([query('camera'), query('microphone')]).then((states) => {
        if (!done && states.includes('prompt')) show('loadingMessage');
    });
    return () => {
        done = true;
        hide('loadingMessage');
    };
}

function hideLoadingCard() {
    const card = getId('loadingDiv');
    card.setAttribute('aria-busy', 'false');
    card.classList.add('loading-done');
    setTimeout(() => hide(card), 200); // --motion-base
}

async function refreshMyAudioVideoDevices() {
    await refreshMyVideoDevices();
    await refreshMyAudioDevices();
}

async function refreshMyVideoDevices() {
    if (!isVideoAllowed) return;
    const selects = [initVideoSelect, videoSelect].filter(Boolean);
    const previous = selects.map((el) => el.value);
    await initEnumerateVideoDevices();
    // Restore by deviceId: indexes shift when devices are added/removed (e.g. OBS virtual camera)
    selects.forEach((el, i) => restoreSelectValue(el, previous[i]));
}

async function refreshMyAudioDevices() {
    if (!isAudioAllowed) return;
    const selects = [initMicrophoneSelect, initSpeakerSelect, microphoneSelect, speakerSelect].filter(Boolean);
    const previous = selects.map((el) => el.value);
    await initEnumerateAudioDevices();
    // Restore by deviceId: indexes shift when devices are added/removed (e.g. OBS virtual mic)
    selects.forEach((el, i) => restoreSelectValue(el, previous[i]));
}

function restoreSelectValue(selectElement, value) {
    if (!value || !selectOptionByValueExist(selectElement, value)) selectElement.selectedIndex = 0;
}

async function getUserMediaWithFallback(type) {
    // Try the saved device first; if it is missing or busy, the default and then the other devices are used
    const savedDeviceId = localStorageDevices?.[type]?.select;
    unusableSavedDevices[type] = false;
    if (savedDeviceId) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                [type]: { deviceId: { exact: savedDeviceId } },
            });
            mediaErrors[type] = null;
            return stream;
        } catch (err) {
            if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(err.name)) {
                mediaErrors[type] = err.name;
                console.warn(`Permission denied for ${type}`, err);
                return null;
            }
            unusableSavedDevices[type] = true;
            console.warn(`Saved ${type} device not usable [${err.name}]`, err);
        }
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ [type]: true });
        mediaErrors[type] = null;
        return stream;
    } catch (err) {
        mediaErrors[type] = err?.name || 'Error';
        if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(err.name)) {
            console.warn(`Permission denied for ${type}`, err);
            return null;
        }
        // Default device busy or broken (e.g. held by OBS or another app): try the other devices
        console.warn(`Default ${type} device not usable [${err.name}], trying other devices`, err);
        const kind = type === 'audio' ? 'audioinput' : 'videoinput';
        let devices = [];
        try {
            devices = (await navigator.mediaDevices.enumerateDevices()).filter(
                (d) =>
                    d.kind === kind &&
                    d.deviceId &&
                    d.deviceId !== savedDeviceId &&
                    !['default', 'communications'].includes(d.deviceId)
            );
        } catch (enumErr) {
            console.warn('enumerateDevices failed', enumErr);
        }
        for (const device of devices) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    [type]: { deviceId: { exact: device.deviceId } },
                });
                console.log(`Using fallback ${type} device`, device.label);
                mediaErrors[type] = null;
                return stream;
            } catch (deviceErr) {
                console.warn(`${type} device not usable [${deviceErr.name}]`, device.label);
            }
        }
        return null;
    }
}

/**
 * Describe why a device is unavailable, based on the last getUserMedia error
 * @param {string} kind 'audio' or 'video'
 * @returns {{type: string, title: string, text: string}}
 */
function getMediaUnavailableInfo(kind) {
    const messages = {
        audio: {
            blocked: {
                title: 'Microphone blocked',
                text: 'Permission denied. Please allow access to the microphone in your browser settings, then try again.',
            },
            missing: {
                title: 'No microphone found',
                text: 'No microphone was detected. Connect one, then try again.',
            },
            busy: {
                title: 'Microphone busy',
                text: 'The microphone may be in use by another app. Close it, then try again.',
            },
            error: {
                title: 'Microphone unavailable',
                text: 'Unable to access the microphone. Check your browser and system settings, then try again.',
            },
        },
        video: {
            blocked: {
                title: 'Camera blocked',
                text: 'Permission denied. Please allow access to the camera in your browser settings, then try again.',
            },
            missing: {
                title: 'No camera found',
                text: 'No camera was detected. Connect one, then try again.',
            },
            busy: {
                title: 'Camera busy',
                text: 'The camera may be in use by another app. Close it, then try again.',
            },
            error: {
                title: 'Camera unavailable',
                text: 'Unable to access the camera. Check your browser and system settings, then try again.',
            },
        },
    };
    const types = {
        NotAllowedError: 'blocked',
        PermissionDeniedError: 'blocked',
        SecurityError: 'blocked',
        NotFoundError: 'missing',
        DevicesNotFoundError: 'missing',
        NotReadableError: 'busy',
        TrackStartError: 'busy',
        AbortError: 'busy',
    };
    const type = types[mediaErrors[kind]] || 'error';
    return { type, ...messages[kind][type] };
}

function selectStreamDevice(stream, selects) {
    const track = stream.getTracks()[0];
    const deviceId = track?.getSettings?.().deviceId;
    if (!deviceId) return;
    selects.filter(Boolean).forEach((el) => selectOptionByValueExist(el, deviceId));
}

async function initEnumerateVideoDevices() {
    // allow the video
    const stream = await getUserMediaWithFallback('video');
    if (!stream) {
        isVideoAllowed = false;
        return;
    }
    await enumerateVideoDevices(stream);
    isVideoAllowed = true;
}

async function enumerateVideoDevices(stream) {
    console.log('02 ----> Get Video Devices');

    if (videoSelect) videoSelect.innerHTML = '';
    if (initVideoSelect) initVideoSelect.innerHTML = '';

    await navigator.mediaDevices
        .enumerateDevices()
        .then((devices) =>
            devices.forEach(async (device) => {
                let el,
                    eli = null;
                if ('videoinput' === device.kind) {
                    if (videoSelect) el = videoSelect;
                    if (initVideoSelect) eli = initVideoSelect;
                    lS.DEVICES_COUNT.video++;
                }
                if (!el) return;
                await addChild(device, [el, eli]);
            })
        )
        .then(async () => {
            selectStreamDevice(stream, [videoSelect, initVideoSelect]);
            await stopTracks(stream);
            isEnumerateVideoDevices = true;
            updateDeviceSettingsVisibility();
        });
}

async function initEnumerateAudioDevices() {
    // allow the audio
    const stream = await getUserMediaWithFallback('audio');
    if (!stream) {
        isAudioAllowed = false;
        return;
    }
    await enumerateAudioDevices(stream);
    await getMicrophoneVolumeIndicator(stream);
    isAudioAllowed = true;
}

async function enumerateAudioDevices(stream) {
    console.log('03 ----> Get Audio Devices');

    if (microphoneSelect) microphoneSelect.innerHTML = '';
    if (initMicrophoneSelect) initMicrophoneSelect.innerHTML = '';

    if (speakerSelect) speakerSelect.innerHTML = '';
    if (initSpeakerSelect) initSpeakerSelect.innerHTML = '';

    await navigator.mediaDevices
        .enumerateDevices()
        .then((devices) =>
            devices.forEach(async (device) => {
                let el,
                    eli = null;
                if ('audioinput' === device.kind) {
                    if (microphoneSelect) el = microphoneSelect;
                    if (initMicrophoneSelect) eli = initMicrophoneSelect;
                    lS.DEVICES_COUNT.audio++;
                } else if ('audiooutput' === device.kind) {
                    if (speakerSelect) el = speakerSelect;
                    if (initSpeakerSelect) eli = initSpeakerSelect;
                    lS.DEVICES_COUNT.speaker++;
                }
                if (!el) return;
                await addChild(device, [el, eli]);
            })
        )
        .then(async () => {
            selectStreamDevice(stream, [microphoneSelect, initMicrophoneSelect]);
            await stopTracks(stream);
            isEnumerateAudioDevices = true;
            speakerSelect.disabled = !sinkId;
            // Check if there is speakers
            if (!sinkId || initSpeakerSelect.options.length === 0) {
                hide(initSpeakerSelect);
                hide(speakerSelectDiv);
            }
            updateDeviceSettingsVisibility();
        });
}

async function stopTracks(stream) {
    stream.getTracks().forEach((track) => {
        track.stop();
    });
}

async function addChild(device, els) {
    let kind = device.kind;
    els.forEach((el) => {
        let option = document.createElement('option');
        option.value = device.deviceId;
        switch (kind) {
            case 'videoinput':
                option.innerText = device.label || `camera ${el.length + 1}`;
                break;
            case 'audioinput':
                option.innerText = device.label || `microphone ${el.length + 1}`;
                break;
            case 'audiooutput':
                option.innerText = device.label || `speaker ${el.length + 1}`;
                break;
            default:
                break;
        }
        el.appendChild(option);
    });
}

// ####################################################
// INIT AUDIO/VIDEO/SCREEN BUTTONS
// ####################################################

function setupInitButtons() {
    initVideoAudioRefreshButton.onclick = () => {
        refreshMyAudioVideoDevices();
    };
    initVideoButton.onclick = () => {
        if (isMediaUnavailable('video')) return showMediaUnavailable('video');
        handleVideo();
    };
    initAudioButton.onclick = () => {
        if (isMediaUnavailable('audio')) return showMediaUnavailable('audio');
        handleAudio();
    };
    initStartScreenButton.onclick = async () => {
        await toggleScreenSharing();
    };
    initStopScreenButton.onclick = async () => {
        await toggleScreenSharing();
    };
    initVideoMirrorButton.onclick = () => {
        initVideo.classList.toggle('mirror');
        sessionVideoMirror = initVideo.classList.contains('mirror');
    };
    initVirtualBackgroundButton.onclick = () => {
        const imageGrid = getId('imageGrid');
        const imageGridVisible = imageGrid && getComputedStyle(imageGrid).display !== 'none';
        hideInitVideoEffects();
        imageGridVisible ? hideInitImageGrids() : showImageSelector();
    };
    initVideoEffectsButton.onclick = () => {
        toggleInitVideoEffects();
    };
    initUsernameEmojiButton.onclick = toggleUsernameEmoji;
    initExitButton.onclick = () => {
        initLeaveMeeting();
    };
    const initVideoOff = getId('initVideoOff');
    if (initVideoOff) {
        initVideoOff.onclick = handleInitVideoOffClick;
        initVideoOff.onkeydown = (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            handleInitVideoOffClick();
        };
    }
    getId('initMediaRetryButton').onclick = () => retryMediaAccess(getUnavailableMediaKinds());
}

// ####################################################
// UNAVAILABLE CAMERA / MICROPHONE (blocked, missing, busy...) AND RETRY
// ####################################################

/**
 * Devices enabled by config but not usable (blocked, missing, busy...)
 * @returns {Array<string>} 'audio' and/or 'video'
 */
function getUnavailableMediaKinds() {
    const kinds = [];
    if (BUTTONS.main.startAudioButton && !isEnumerateAudioDevices) kinds.push('audio');
    if (BUTTONS.main.startVideoButton && !isEnumerateVideoDevices) kinds.push('video');
    return kinds;
}

function isMediaUnavailable(kind) {
    return getUnavailableMediaKinds().includes(kind);
}

/**
 * Mark the mic/camera buttons as unavailable (they stay clickable to explain why),
 * refresh their tooltips and the pre-join notice
 */
function updateMediaUnavailableUI() {
    [
        ['audio', ['initAudioButton', 'startAudioButton']],
        ['video', ['initVideoButton', 'startVideoButton']],
    ].forEach(([kind, ids]) => {
        const unavailable = isMediaUnavailable(kind);
        ids.forEach((id) => {
            // The pre-join controls are detached from the page once the user joined
            const el = getId(id);
            if (!el) return;
            if (unavailable) {
                el.setAttribute('data-media-unavailable', 'true');
                el.setAttribute('aria-disabled', 'true');
                // Pre-join buttons look like a muted device (red, slashed); the retry restores them
                if (id.startsWith('init')) {
                    el.className = kind === 'audio' ? 'fas fa-microphone-slash' : 'fas fa-video-slash';
                    setColor(el, 'red');
                }
            } else {
                el.removeAttribute('data-media-unavailable');
                el.removeAttribute('aria-disabled');
            }
        });
    });
    if (!isMobileDevice) {
        if (getId('initAudioButton')) {
            setTippy(
                'initAudioButton',
                isMediaUnavailable('audio') ? 'Microphone unavailable' : 'Toggle the audio',
                'top'
            );
            setTippy('initVideoButton', isMediaUnavailable('video') ? 'Camera unavailable' : 'Toggle the video', 'top');
        }
        refreshMainButtonsToolTipPlacement();
    }
    updateInitMediaNotice();
}

/**
 * Show or hide the pre-join notice that explains why camera/microphone are unavailable
 */
function updateInitMediaNotice() {
    const notice = getId('initMediaNotice');
    const noticeText = getId('initMediaNoticeText');
    if (!notice || !noticeText) return;
    const kinds = getUnavailableMediaKinds();
    notice.hidden = kinds.length === 0;
    if (!kinds.length) return;
    const infos = kinds.map(getMediaUnavailableInfo);
    if (infos.length === 2 && infos.every((info) => info.type === 'blocked')) {
        noticeText.textContent =
            window.i18n?.t(
                'Camera and microphone are blocked. Please allow access in your browser settings, then try again. You can still join without them.',
                'labels'
            ) ||
            'Camera and microphone are blocked. Please allow access in your browser settings, then try again. You can still join without them.';
        return;
    }
    noticeText.textContent = infos.map((info) => window.i18n?.t(info.text, 'dialogs') || info.text).join(' ');
}

/**
 * Explain why the camera/microphone is unavailable and let the user try again.
 * The pre-join dialog is a modal, so there the explanation is the inline notice instead.
 * @param {string} kind 'audio' or 'video'
 */
function showMediaUnavailable(kind) {
    if (!isMediaUnavailable(kind) || isRetryingMedia) return;

    if (isPrejoinDialogVisible()) {
        const notice = getId('initMediaNotice');
        updateInitMediaNotice();
        notice.classList.remove('attention');
        void notice.offsetWidth; // restart the highlight animation
        notice.classList.add('attention');
        getId('initMediaRetryButton').focus();
        return;
    }

    const info = getMediaUnavailableInfo(kind);
    Swal.fire({
        background: swalBackground,
        position: 'center',
        icon: 'warning',
        title: info.title,
        text: info.text,
        footer:
            info.type === 'blocked'
                ? `<a href="https://blog.addpipe.com/common-getusermedia-errors/" target="_blank" rel="noopener noreferrer">${window.i18n?.t('Check the common getUserMedia errors', 'dialogs') || 'Check the common getUserMedia errors'}</a>`
                : undefined,
        showCancelButton: true,
        confirmButtonText: 'Try again',
        cancelButtonText: 'Close',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) retryMediaAccess([kind]);
    });
}

/**
 * Ask again for the camera/microphone (after the user fixed the permission or plugged the device).
 * Pre-join it restores the controls, in the room it also starts the recovered devices.
 * @param {Array<string>} kinds 'audio' and/or 'video'
 */
async function retryMediaAccess(kinds) {
    if (isRetryingMedia || !kinds.length) return;
    isRetryingMedia = true;
    const isPreJoin = isPrejoinDialogVisible();
    const retryButton = getId('initMediaRetryButton');
    if (retryButton) retryButton.disabled = true;
    const recovered = [];
    const failed = [];
    try {
        for (const kind of kinds) {
            const ok = kind === 'audio' ? await retryAudioAccess(isPreJoin) : await retryVideoAccess(isPreJoin);
            (ok ? recovered : failed).push(kind);
        }
    } catch (err) {
        console.error('Retry media access failed', err);
        failed.push(...kinds.filter((kind) => !recovered.includes(kind) && !failed.includes(kind)));
    } finally {
        isRetryingMedia = false;
        if (retryButton) retryButton.disabled = false;
        updateMediaUnavailableUI();
    }

    if (isPreJoin) return;
    if (recovered.includes('audio')) await startAudioButton.onclick();
    if (recovered.includes('video')) await startVideoButton.onclick();
    if (failed.length) showMediaUnavailable(failed[0]);
}

/**
 * Retry the microphone
 * @param {boolean} isPreJoin true while the pre-join dialog is open
 * @returns {Promise<boolean>} true if the microphone is now usable
 */
async function retryAudioAccess(isPreJoin) {
    lS.DEVICES_COUNT.audio = 0;
    lS.DEVICES_COUNT.speaker = 0;
    await initEnumerateAudioDevices();
    if (!isEnumerateAudioDevices) return false;

    if (isPreJoin) {
        show(initAudioButton);
        show(initMicrophoneSelect);
        initMicrophoneSelect.disabled = false;
        initSpeakerSelect.disabled = false;
        if (sinkId && initSpeakerSelect.options.length > 0) show(initSpeakerSelect);
        initAudioButton.className = 'fas fa-microphone';
        setColor(initAudioButton, 'var(--ink)');
        setColor(startAudioButton, 'var(--ink)');
        lS.setInitConfig(lS.MEDIA_TYPE.audio, true);
        if (!isMobileDevice) show(initVideoAudioRefreshButton);
    }
    return true;
}

/**
 * Retry the camera
 * @param {boolean} isPreJoin true while the pre-join dialog is open
 * @returns {Promise<boolean>} true if the camera is now usable
 */
async function retryVideoAccess(isPreJoin) {
    lS.DEVICES_COUNT.video = 0;
    await initEnumerateVideoDevices();
    if (!isEnumerateVideoDevices) return false;

    if (isPreJoin) {
        show(initVideoButton);
        show(initVideoSelect);
        initVideoButton.className = 'fas fa-video';
        setColor(initVideoButton, 'var(--ink)');
        setColor(startVideoButton, 'var(--ink)');
        lS.setInitConfig(lS.MEDIA_TYPE.video, true);
        if (!isMobileDevice) show(initVideoAudioRefreshButton);
        elemDisplay('initVideo', true);
        elemDisplay('initVideoLoader', true, 'flex');
        updateInitVideoOff();
        await checkInitVideo(true);
        if (!isEnumerateVideoDevices) return false;
        isVirtualBackgroundAvailable() && show(initVirtualBackgroundButton);
        isVideoEffectsAvailable() && show(initVideoEffectsButton);
    }
    showVirtualBackgroundTab();
    showVideoEffectsTab();
    return true;
}

// ####################################################
// MICROPHONE VOLUME INDICATOR
// ####################################################

async function getMicrophoneVolumeIndicator(stream) {
    if (isAudioContextSupported() && hasAudioTrack(stream)) {
        try {
            stopMicrophoneProcessing();
            console.log('Start microphone volume indicator for audio track', stream.getAudioTracks()[0]);
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const microphone = audioContext.createMediaStreamSource(stream);
            await audioContext.audioWorklet.addModule('/js/VolumeProcessor.js');
            workletNode = new AudioWorkletNode(audioContext, 'volume-processor');

            // Handle data from VolumeProcessor.js
            workletNode.port.onmessage = (event) => {
                const data = event.data;
                switch (data.type) {
                    case 'volumeIndicator':
                        updateVolumeIndicator(data.volume);
                        break;
                    //...
                    default:
                        console.warn('Unknown message type from VolumeProcessor:', data.type);
                        break;
                }
            };

            microphone.connect(workletNode);
            workletNode.connect(audioContext.destination);
        } catch (error) {
            console.error('Error initializing microphone volume indicator:', error);
            stopMicrophoneProcessing();
        }
    } else {
        console.warn('Microphone volume indicator not supported for this browser');
    }
}

function stopMicrophoneProcessing() {
    console.log('Stop microphone volume indicator');
    if (workletNode) {
        try {
            workletNode.disconnect();
        } catch (error) {
            console.warn('Error disconnecting workletNode:', error);
        }
        workletNode = null;
    }
    if (audioContext) {
        try {
            if (audioContext.state !== 'closed') {
                audioContext.close();
            }
        } catch (error) {
            console.warn('Error closing audioContext:', error);
        }
        audioContext = null;
    }
}

function updateVolumeIndicator(volume) {
    const normalizedVolume = Math.max(0, Math.min(1, volume));
    const activeBars = Math.round(normalizedVolume * bars.length);
    bars.forEach((bar, index) => {
        bar.classList.toggle('active', index < activeBars);
    });
}

function isAudioContextSupported() {
    return !!(window.AudioContext || window.webkitAudioContext);
}

function hasAudioTrack(mediaStream) {
    if (!mediaStream) return false;
    const audioTracks = mediaStream.getAudioTracks();
    return audioTracks.length > 0;
}

function hasVideoTrack(mediaStream) {
    if (!mediaStream) return false;
    const videoTracks = mediaStream.getVideoTracks();
    return videoTracks.length > 0;
}

// ####################################################
// QUERY PARAMS CHECK
// ####################################################

function getScreen() {
    let screen = getQueryParam('screen');
    if (screen) {
        screen = screen.toLowerCase();
        let queryScreen = screen === '1' || screen === 'true';
        if (queryScreen != null && (navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia)) {
            console.log('Direct join', { screen: queryScreen });
            return queryScreen;
        }
    }
    console.log('Direct join', { screen: false });
    return false;
}

function getNotify() {
    let notify = getQueryParam('notify');
    if (notify) {
        notify = notify.toLowerCase();
        let queryNotify = notify === '1' || notify === 'true';
        if (queryNotify != null) {
            console.log('Direct join', { notify: queryNotify });
            return queryNotify;
        }
    }
    notify = localStorageSettings.share_on_join;
    console.log('Direct join', { notify: notify });
    return notify;
}

function getChat() {
    let chat = getQueryParam('chat');
    if (chat) {
        chat = chat.toLowerCase();
        let queryChat = chat === '1' || chat === 'true';
        if (queryChat != null) {
            console.log('Direct join', { chat: queryChat });
            return queryChat;
        }
    }
    console.log('Direct join', { chat: chat });
    return chat;
}

// Priority: URL param (?noiseSuppression=0|1), then the user's own saved choice, then the server default
function applyNoiseSuppressionDefault() {
    let enabled;
    const queryValue = getQueryParam('noiseSuppression');
    if (queryValue) {
        const value = queryValue.toLowerCase();
        enabled = value === '1' || value === 'true';
    } else if (!localStorageSettings.mic_noise_suppression_user_set) {
        enabled = BUTTONS.settings.customNoiseSuppressionDefault !== false;
    } else {
        return;
    }
    localStorageSettings.mic_noise_suppression = enabled;
    console.log('Noise suppression default', { enabled });
}

function getHideMeActive() {
    let hide = getQueryParam('hide');
    let queryHideMe = false;
    if (hide) {
        hide = hide.toLowerCase();
        queryHideMe = hide === '1' || hide === 'true';
    }
    console.log('Direct join', { hide: queryHideMe });
    return queryHideMe;
}

function isPeerPresenter() {
    let presenter = getQueryParam('isPresenter');
    if (presenter) {
        presenter = presenter.toLowerCase();
        let queryPresenter = presenter === '1' || presenter === 'true';
        if (queryPresenter != null) {
            console.log('Direct join Reconnect', { isPresenter: queryPresenter });
            return queryPresenter;
        }
    }
    console.log('Direct join Reconnect', { presenter: false });
    return false;
}

function getPeerName() {
    const name = getQueryParam('name');
    if (isHtml(name)) {
        console.log('Direct join', { name: 'Invalid name' });
        return 'Invalid name';
    }
    console.log('Direct join', { name: name });

    if (isValidEmail(name)) {
        getId('notifyEmailInput').value = name;
    }

    if (name === 'random') {
        const randomName = generateRandomName();
        console.log('Direct join', { name: randomName });
        return randomName;
    }

    return name;
}

function generateRandomName() {
    const adjectives = ['Quick', 'Lazy', 'Happy', 'Sad', 'Brave', 'Clever', 'Witty', 'Calm', 'Bright', 'Charming'];
    const nouns = ['Fox', 'Dog', 'Cat', 'Mouse', 'Lion', 'Tiger', 'Bear', 'Wolf', 'Eagle', 'Shark'];
    const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const number = Math.floor(Math.random() * 1000);
    return `${adjective}${noun}${number}`;
}

function getPeerAvatar() {
    const avatar = getQueryParam('avatar');
    const avatarDisabled = avatar === '0' || avatar === 'false';
    const isBase64Avatar = typeof avatar === 'string' && avatar.startsWith('data:');
    console.log('Direct join', { avatar: avatar });
    if (avatarDisabled || isBase64Avatar || !isValidAvatarURL(avatar)) {
        const saved = localStorageSettings.peer_avatar;
        if (saved && isValidAvatarURL(saved)) {
            console.log('Restored avatar from localStorage', { avatar: saved });
            return saved;
        }
        return false;
    }
    return avatar;
}

function getPeerUUID() {
    if (lS.getItemLocalStorage('peer_uuid')) {
        return lS.getItemLocalStorage('peer_uuid');
    }
    const peer_uuid = getUUID();
    lS.setItemLocalStorage('peer_uuid', peer_uuid);
    return peer_uuid;
}

function getPeerToken() {
    if (window.sessionStorage.peer_token) return window.sessionStorage.peer_token;
    let token = getQueryParam('token');
    let queryToken = false;
    if (token) {
        queryToken = token;
    }
    console.log('Direct join', { token: queryToken });
    return queryToken;
}

function getRoomPassword() {
    let roomPassword = getQueryParam('roomPassword');
    if (roomPassword) {
        let queryNoRoomPassword = roomPassword === '0' || roomPassword === 'false';
        if (queryNoRoomPassword) {
            roomPassword = false;
        }
        console.log('Direct join', { password: roomPassword });
        return roomPassword;
    }
    return false;
}

function getRoomDuration() {
    const roomDuration = getQueryParam('duration');

    if (roomDuration && isValidDuration(roomDuration) && roomDuration !== 'unlimited') {
        console.log('Direct join', { duration: roomDuration, timeLimit: timeToMilliseconds(roomDuration) });
        return roomDuration;
    }
    console.log('The room has no time limit');
    return 'unlimited';
}

// ####################################################
// ROOM TIME LIMIT (duration=HH:MM:SS)
// ####################################################

let roomTimeLimitInterval = null;
let roomTimeLimitEndsAt = 0;
let roomTimeLimitShared = false;
let roomTimeLimitEnded = false;
let roomTimeLimitLastWarning = Infinity;

function isBreakoutSession() {
    return !!getQueryParam('breakoutMain');
}

function initRoomTimeLimit(timeLimit) {
    // Breakout rooms have their own countdown in the breakout toolbar
    if (isBreakoutSession()) return;

    if (timeLimit) {
        return handleRoomTimeLimit({ action: timeLimit.reached ? 'end' : 'start', ...timeLimit });
    }

    // No room-wide limit (not set by a presenter): keep the personal limit requested via URL
    if (room_duration !== 'unlimited') {
        startRoomTimeLimit(timeToMilliseconds(room_duration), false);
    }
}

function handleRoomTimeLimit(data) {
    if (!data || isBreakoutSession()) return;
    switch (data.action) {
        case 'start':
            startRoomTimeLimit(Number(data.remainingMs), true);
            break;
        case 'end':
            endRoomTimeLimit(true);
            break;
        default:
            break;
    }
}

function startRoomTimeLimit(remainingMs, shared) {
    if (roomTimeLimitEnded || !Number.isFinite(remainingMs) || remainingMs < 0) return;
    // The room-wide limit always takes precedence over a personal one
    if (roomTimeLimitShared && !shared) return;

    roomTimeLimitShared = shared;
    roomTimeLimitEndsAt = Date.now() + remainingMs;
    roomTimeLimitLastWarning = Math.ceil(remainingMs / 1000);

    const timerEl = getId('roomTimeLimit');
    if (timerEl) {
        timerEl.classList.remove('hidden');
        shared
            ? setTippy('roomTimeLimit', 'Meeting time remaining', 'bottom')
            : setTippy('roomTimeLimit', 'Your time remaining', 'bottom');
    }

    clearInterval(roomTimeLimitInterval);
    roomTimeLimitInterval = setInterval(tickRoomTimeLimit, 1000);
    tickRoomTimeLimit();

    console.log('Room time limit started', { remainingMs, shared });
}

function tickRoomTimeLimit() {
    const remaining = Math.max(0, Math.ceil((roomTimeLimitEndsAt - Date.now()) / 1000));

    const timerEl = getId('roomTimeLimit');
    const displayEl = getId('roomTimeLimitDisplay');
    if (displayEl) updateTimerDisplay(displayEl, remaining);
    if (timerEl) timerEl.classList.toggle('room-time-limit-warning', remaining <= 60);

    notifyRoomTimeLimit(remaining);

    if (remaining <= 0) endRoomTimeLimit(roomTimeLimitShared);
}

function notifyRoomTimeLimit(remaining) {
    // Each threshold is announced once, also when ticks are skipped (e.g. background tab)
    const crossed = (threshold) => remaining <= threshold && roomTimeLimitLastWarning > threshold;
    const [warn10s, warn1m, warn5m] = [crossed(10), crossed(60), crossed(300)];
    roomTimeLimitLastWarning = remaining;

    if (!rc || remaining <= 0 || !(warn10s || warn1m || warn5m)) return;

    if (warn10s) {
        rc.userLog('warning', 'The meeting ends in 10 seconds', 'top-end', 5000);
    } else if (warn1m) {
        rc.userLog('warning', 'The meeting ends in 1 minute', 'top-end', 6000);
    } else {
        rc.userLog('warning', 'The meeting ends in 5 minutes', 'top-end', 6000);
    }
    sound('notify');
}

function endRoomTimeLimit(shared) {
    if (roomTimeLimitEnded) return;
    roomTimeLimitEnded = true;

    clearInterval(roomTimeLimitInterval);
    roomTimeLimitInterval = null;

    const displayEl = getId('roomTimeLimitDisplay');
    if (displayEl) updateTimerDisplay(displayEl, 0);

    sound('eject');
    Swal.fire({
        background: swalBackground,
        position: 'center',
        title: 'Time Limit Reached',
        text: 'The room has reached its time limit and will close shortly',
        icon: 'warning',
        timer: 6000, // 6 seconds
        timerProgressBar: true,
        showConfirmButton: false,
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading();
        },
        willClose: () => {
            if (!rc) return;
            // The server ends a room-wide limit for everyone, a personal one ends the room from this client
            shared ? rc.exit() : rc.exitRoom(true);
        },
    });
}

function timeToMilliseconds(timeString) {
    const [hours, minutes, seconds] = timeString.split(':').map(Number);
    return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

function isValidDuration(duration) {
    if (duration === 'unlimited') return true;

    // Check if the format is HH:MM:SS
    const regex = /^(\d{2}):(\d{2}):(\d{2})$/;
    const match = duration.match(regex);
    if (!match) return false;
    const [hours, minutes, seconds] = match.slice(1).map(Number);
    // Validate ranges: hours, minutes, and seconds
    if (hours < 0 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
        return false;
    }
    return true;
}

// ####################################################
// INIT CONFIG
// ####################################################

function checkInitConfig() {
    const localStorageInitConfig = lS.getLocalStorageInitConfig();
    console.log('04.5 ----> Get init config', localStorageInitConfig);
    if (localStorageInitConfig) {
        if (isAudioAllowed && !localStorageInitConfig.audio) handleAudio();
        if (isVideoAllowed && !localStorageInitConfig.video) handleVideo();
    }
}

// ####################################################
// SOME PEER INFO
// ####################################################

function getPeerInfo() {
    peer_info = {
        join_data_time: getDataTimeString(),
        join_tz_offset: new Date().getTimezoneOffset(),
        peer_uuid: peer_uuid,
        peer_id: socket.id,
        peer_name: peer_name,
        peer_avatar: peer_avatar,
        peer_token: peer_token,
        peer_presenter: isPresenter,
        peer_audio: isAudioAllowed,
        peer_audio_volume: 100,
        peer_video: isVideoAllowed,
        peer_screen: isScreenAllowed,
        peer_recording: isRecording,
        peer_video_privacy: isVideoPrivacyActive,
        peer_hand: false,
        is_desktop_device: isDesktopDevice,
        is_mobile_device: isMobileDevice,
        is_tablet_device: isTabletDevice,
        is_ipad_pro_device: isIPadDevice,
        os_name: parserResult.os.name,
        os_version: parserResult.os.version,
        browser_name: parserResult.browser.name,
        browser_version: parserResult.browser.version,
        user_agent: userAgent,
    };
}

function getInfo() {
    try {
        console.log('Info', parserResult);

        const filterUnknown = (obj) => {
            const filtered = {};
            for (const [key, value] of Object.entries(obj)) {
                if (value && value !== 'Unknown') {
                    filtered[key] = value;
                }
            }
            return filtered;
        };

        const filteredResult = {
            //ua: parserResult.ua,
            browser: filterUnknown(parserResult.browser),
            cpu: filterUnknown(parserResult.cpu),
            device: filterUnknown(parserResult.device),
            engine: filterUnknown(parserResult.engine),
            os: filterUnknown(parserResult.os),
        };

        const sectionMeta = {
            browser: { iconMarkup: icons.infoBrowser, label: 'Browser' },
            cpu: { iconMarkup: icons.infoCpu, label: 'CPU info' },
            device: { iconMarkup: icons.infoDevice, label: 'Device' },
            engine: { iconMarkup: icons.infoEngine, label: 'Engine' },
            os: { iconMarkup: icons.infoOs, label: 'OS info' },
        };

        const rows = Object.entries(filteredResult)
            .filter(([, data]) => Object.keys(data).length > 0)
            .map(([section, data]) => {
                const { iconMarkup, label } = sectionMeta[section] || {
                    iconMarkup: icons.infoDefault,
                    label: section,
                };
                const badges = Object.entries(data)
                    .filter(([key]) => key !== 'major')
                    .map(([, val]) => renderRoomTemplate('extraInfoBadgeTemplate', { text: { value: String(val) } }))
                    .join('');
                return renderRoomTemplate('extraInfoRowTemplate', {
                    text: { label },
                    html: { iconMarkup, badges },
                    attrs: { rowClass: `extra-info-row extra-info-row--${section}` },
                });
            })
            .join('');

        extraInfo.innerHTML = renderRoomTemplate('extraInfoGridTemplate', { html: { rows } });

        return parserResult;
    } catch (error) {
        console.error('Error parsing user agent:', error);
    }
}

// ####################################################
// ENTER YOUR NAME | Enable/Disable AUDIO/VIDEO
// ####################################################

// Pre-join display name check; resolves false on timeout/error so the join-time check stays the fallback
function isPeerNameInUse(name, timeout = 3000) {
    return new Promise((resolve) => {
        try {
            socket
                .timeout(timeout)
                .emit('checkPeerName', { room_id, peer_name: name, peer_uuid, peer_token }, (err, response) =>
                    resolve(!err && response?.inUse === true)
                );
        } catch (error) {
            console.warn('Check peer name error', error.message);
            resolve(false);
        }
    });
}

async function showPeerNameInUseOnOpen(name) {
    if (!(await isPeerNameInUse(name))) return;
    const input = Swal.isVisible() ? Swal.getInput() : null;
    if (!input || input.id !== 'usernameInput' || input.disabled || input.value !== name) return;
    input.classList.add('swal2-inputerror');
    Swal.showValidationMessage('This name is already in use in this room. Please choose another one.');
}

async function whoAreYou() {
    console.log('04 ----> Who are you?');

    // Initialize video loading state
    isInitVideoLoaded = !isVideoAllowed;

    document.body.style.background = 'var(--body-bg)';

    try {
        const response = await axios.get('/config', {
            timeout: 5000,
        });
        const serverButtons = response.data.message;
        if (serverButtons) {
            // Merge serverButtons into BUTTONS, keeping the existing keys in BUTTONS if they are not present in serverButtons
            BUTTONS = mergeConfig(BUTTONS, serverButtons);

            console.log('04 ----> AXIOS ROOM BUTTONS SETTINGS', {
                serverButtons: serverButtons,
                clientButtons: BUTTONS,
            });
        }
        conferenceProfile = resolveConferenceProfile(response.data.conference, isMobileDevice);
        console.log('04 ----> CONFERENCE PROFILE', conferenceProfile);
    } catch (error) {
        console.error('04 ----> AXIOS GET CONFIG ERROR', error.message);
    }

    applyNoiseSuppressionDefault();

    if (navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia) {
        BUTTONS.main.startScreenButton && show(initStartScreenButton);
    }

    // Virtual Background if supported (Chrome/Edge/Opera/Vivaldi/...)
    // Note: the settings section (#videoVirtualBackground label + grid) visibility is owned by
    // rc.showVideoImageSelector(), so the label is only revealed once the image grid is populated.
    if (isVirtualBackgroundAvailable()) {
        show(initVirtualBackgroundButton);
    }

    if (isVideoEffectsAvailable()) {
        show(initVideoEffectsButton);
    }
    // One "Visual effects" entry point: the separate Background button/tab are merged into it
    applyVisualEffectsMerge();
    // Restore the saved effect early: assets and the face model load while the user is in the lobby
    initVideoEffects();

    if (peer_name) {
        isDirectJoin = true;
        hideLoadingCard();
        checkMedia();
        if (!BUTTONS.main.startScreenButton) isScreenAllowed = false;
        getPeerInfo();
        // No lobby preview: restore blur/virtual background before the camera is produced
        await restoreVirtualBackgroundState();
        joinRoom(peer_name, room_id);
        return;
    }

    let default_name = window.localStorage.peer_name ? window.localStorage.peer_name : '';
    if (getCookie(room_id + '_name')) {
        default_name = getCookie(room_id + '_name');
    }

    if (!BUTTONS.main.startVideoButton) {
        isVideoAllowed = false;
        isInitVideoLoaded = true;
        elemDisplay('initVideo', false);
        elemDisplay('initVideoLoader', false);
        elemDisplay('initVideoButton', false);
        elemDisplay('initVideoAudioRefreshButton', false);
        elemDisplay('initVideoSelect', false);
        initVideoContainerShow(false);
    }
    if (!BUTTONS.main.startAudioButton) {
        isAudioAllowed = false;
        elemDisplay('initAudioButton', false);
        elemDisplay('initVideoAudioRefreshButton', false);
        elemDisplay('initMicrophoneSelect', false);
        elemDisplay('initSpeakerSelect', false);
    }
    if (!BUTTONS.main.startScreenButton) {
        hide(initStartScreenButton);
    }

    // Fetch the OIDC profile and manage peer_name
    let force_peer_name = false;

    try {
        // Prepare headers for profile request
        const headers = {};
        if (peer_token) {
            headers.Authorization = `Bearer ${peer_token}`;
        }

        const { data: profile } = await axios.get('/profile', {
            timeout: 5000,
            headers: headers,
        });

        if (profile) {
            console.log('AXIOS GET OIDC Profile retrieved successfully', profile);

            // Define peer_name based on the profile properties and preferences
            const peerNamePreference = profile.peer_name || {};
            default_name =
                (peerNamePreference.email && profile.email) ||
                (peerNamePreference.name && profile.name) ||
                default_name;

            // Set localStorage and force_peer_name if applicable
            if (default_name && peerNamePreference.force) {
                window.localStorage.peer_name = default_name;
                force_peer_name = true;
            }
        } else {
            console.warn('AXIOS GET Profile data is empty or undefined');
        }
    } catch (error) {
        console.error('AXIOS OIDC Error fetching profile', error.message || error);
    }

    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        background: swalBackground,
        title: BRAND.app?.name,
        input: 'text',
        inputLabel: 'Display name',
        inputPlaceholder: 'Enter your email or name',
        inputAttributes: { maxlength: 254, id: 'usernameInput' },
        inputValue: default_name,
        html: initUser, // Inject HTML
        confirmButtonText: `Join meeting`,
        customClass: { popup: 'init-modal-size' },
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        willOpen: (popup) => {
            hideLoadingCard();
            // SweetAlert2 replaces the input id when inputLabel is set; restore it for existing lookups.
            const usernameInput = Swal.getInput();
            if (usernameInput) {
                usernameInput.id = 'usernameInput';
                usernameInput.addEventListener('input', updateInitVideoOffAvatar);
                // Next to the input, not around it: SweetAlert2 looks for it among the popup children
                usernameInput.after(initUsernameEmojiButton);
                const label = popup.querySelector('.swal2-input-label');
                if (label) label.htmlFor = 'usernameInput';
            }
        },
        didOpen: () => {
            showMobileAudioGuidance();
            if (default_name && !force_peer_name) showPeerNameInUseOnOpen(default_name);
        },
        willClose: () => {
            hideMobileAudioGuidance();
        },
        didClose: () => {
            if (onInitModalClosed) {
                onInitModalClosed();
                onInitModalClosed = null;
            }
        },
        inputValidator: (name) => {
            if (isVideoAllowed && !isInitVideoLoaded) {
                return 'Please wait for video to initialize...';
            }
            if (!name) return 'Please enter your email or name';
            const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name);
            if ((isEmail && name.length > 254) || (!isEmail && name.length > 32)) {
                return isEmail ? 'Email must be max 254 char' : 'Name must be max 32 char';
            }
            name = filterXSS(name);
            if (isHtml(name)) return 'Invalid name!';
            // A forced (OIDC) name cannot be edited here, so the join-time check handles it
            const nameCheck = force_peer_name ? Promise.resolve(false) : isPeerNameInUse(name);
            return nameCheck.then((inUse) => {
                if (inUse) return 'This name is already in use in this room. Please choose another one.';
                if (!getCookie(room_id + '_name')) {
                    window.localStorage.peer_name = name;
                }
                setCookie(room_id + '_name', name, 30);
                peer_name = name;

                if (isValidEmail(peer_name)) {
                    getId('notifyEmailInput').value = peer_name;
                }
            });
        },
    }).then(async () => {
        if (!usernameEmoji.classList.contains('hidden')) {
            usernameEmoji.classList.add('hidden');
        }
        if (initStream && !joinRoomWithScreen) {
            // Keep the last frame at its size; collapse only after the fade-out animation ends
            initVideo.pause();
            await stopTracks(initStream);
            stopInitVideoEffects();
            const hideInitVideo = () => {
                elemDisplay('initVideo', false);
                initVideoContainerShow(false);
            };
            Swal.isVisible() ? (onInitModalClosed = hideInitVideo) : hideInitVideo();
        }
        getPeerInfo();
        joinRoom(peer_name, room_id);
    });

    // Show the init user container injected in Swal
    initUser.classList.toggle('hidden');

    if (force_peer_name) {
        getId('usernameInput').disabled = true;
        hide(initUsernameEmojiButton);
    }

    if (!isVideoAllowed) {
        elemDisplay('initVideo', false);
        initVideoOffShow();
        hide(initVideoSelect);
    }
    if (!isAudioAllowed) {
        hide(initMicrophoneSelect);
        hide(initSpeakerSelect);
    }
    updateMediaUnavailableUI();
}

function mergeConfig(current, updated) {
    for (const key of Object.keys(updated)) {
        if (!current.hasOwnProperty(key) || typeof updated[key] !== 'object') {
            current[key] = updated[key];
        } else {
            mergeConfig(current[key], updated[key]);
        }
    }
    return current;
}

function showMobileAudioGuidance(autoCloseMs = 6000) {
    if (!isMobileDevice || !BUTTONS.main.startAudioButton || !isEnumerateAudioDevices) return;

    if (document.getElementById('mobileAudioGuidance')) return;

    const guidance =
        parserResult.os.name === 'iOS'
            ? 'Connect your Bluetooth headset or external microphone before joining. iOS controls audio routing.'
            : "If your external microphone isn't detected, disconnect and reconnect it.";

    const audioGuidanceDiv = document.createElement('div');
    audioGuidanceDiv.id = 'mobileAudioGuidance';
    audioGuidanceDiv.className = 'mic-guidance-popup';
    audioGuidanceDiv.setAttribute('role', 'status');
    audioGuidanceDiv.setAttribute('aria-live', 'polite');

    const icon = document.createElement('i');
    icon.className = 'fas fa-info-circle';
    icon.setAttribute('aria-hidden', 'true');

    const text = document.createElement('p');
    text.textContent = guidance;

    const autoCloseTimer = setTimeout(hideMobileAudioGuidance, autoCloseMs);

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'mic-guidance-close';
    closeButton.setAttribute('aria-label', 'Close');
    closeButton.innerHTML = '<i class="fas fa-times" aria-hidden="true"></i>';
    closeButton.addEventListener('click', () => {
        clearTimeout(autoCloseTimer);
        hideMobileAudioGuidance();
    });

    const progressBar = document.createElement('div');
    progressBar.className = 'mic-guidance-progress';
    progressBar.setAttribute('aria-hidden', 'true');
    progressBar.style.animationDuration = `${autoCloseMs}ms`;

    audioGuidanceDiv.append(icon, text, closeButton, progressBar);
    document.body.appendChild(audioGuidanceDiv);
}

function hideMobileAudioGuidance() {
    const audioGuidanceDiv = document.getElementById('mobileAudioGuidance');
    if (audioGuidanceDiv) audioGuidanceDiv.remove();
}

function handleAudio() {
    isAudioAllowed = isAudioAllowed ? false : true;
    initAudioButton.className = 'fas fa-microphone' + (isAudioAllowed ? '' : '-slash');
    setColor(initAudioButton, isAudioAllowed ? 'var(--ink)' : 'red');
    setColor(startAudioButton, isAudioAllowed ? 'var(--ink)' : 'red');
    checkInitAudio(isAudioAllowed);
    lS.setInitConfig(lS.MEDIA_TYPE.audio, isAudioAllowed);
}

function handleVideo() {
    isVideoAllowed = isVideoAllowed ? false : true;
    initVideoButton.className = 'fas fa-video' + (isVideoAllowed ? '' : '-slash');
    setColor(initVideoButton, isVideoAllowed ? 'var(--ink)' : 'red');
    setColor(startVideoButton, isVideoAllowed ? 'var(--ink)' : 'red');
    checkInitVideo(isVideoAllowed);
    lS.setInitConfig(lS.MEDIA_TYPE.video, isVideoAllowed);

    hideInitImageGrids();
    hideInitVideoEffects();

    isVideoAllowed && isVirtualBackgroundAvailable()
        ? show(initVirtualBackgroundButton)
        : hide(initVirtualBackgroundButton);
    isVideoAllowed && isVideoEffectsAvailable() ? show(initVideoEffectsButton) : hide(initVideoEffectsButton);
    refreshVisualEffectsUi();
}

async function checkInitVideo(isVideoAllowed) {
    if (isVideoAllowed && BUTTONS.main.startVideoButton) {
        if (initVideoSelect.value) {
            initVideoOffShow(false);
            initVideoContainerShow();
            await changeCamera(initVideoSelect.value);
            if (!isEnumerateVideoDevices) return;
            isInitVideoLoaded = true;
        }
        sound('joined');
    } else {
        if (initStream) {
            stopTracks(initStream);
            stopInitVideoEffects();
            elemDisplay('initVideo', false);
            elemDisplay('initVideoLoader', false);
            sound('left');
        }
        initVideoOffShow();
        isInitVideoLoaded = !isVideoAllowed;
    }
    initVideoSelect.disabled = !isVideoAllowed;
}

function initVideoOffShow(show = true) {
    // Keep the preview area when video is enabled in config: "Camera is off" if a camera exists, else "No camera available"
    const canShow = show && BUTTONS.main.startVideoButton;
    elemDisplay('initVideoOff', canShow, 'flex');
    if (show) initVideoContainerShow(canShow);
    if (canShow) {
        elemDisplay('initVideoLoader', false);
        updateInitVideoOff();
    }
}

function updateInitVideoOff() {
    const initVideoOff = getId('initVideoOff');
    const initVideoOffText = getId('initVideoOffText');
    if (!initVideoOff || !initVideoOffText) return;

    const hasCamera = !!initVideoSelect && initVideoSelect.options.length > 0;
    initUser.classList.toggle('no-camera', !hasCamera);
    const canToggle =
        hasCamera && !joinRoomWithScreen && initVideoButton.offsetParent !== null && !initVideoButton.disabled;

    initVideoOffText.textContent = hasCamera
        ? window.i18n?.t('Camera is off', 'labels') || 'Camera is off'
        : isMediaUnavailable('video') && getMediaUnavailableInfo('video').type === 'blocked'
          ? window.i18n?.t('Camera access is blocked', 'labels') || 'Camera access is blocked'
          : window.i18n?.t('No camera available', 'labels') || 'No camera available';

    initVideoOff.classList.toggle('clickable', canToggle);
    if (canToggle) {
        initVideoOff.setAttribute('role', 'button');
        initVideoOff.setAttribute('tabindex', '0');
    } else {
        initVideoOff.removeAttribute('role');
        initVideoOff.removeAttribute('tabindex');
    }
    updateInitVideoOffAvatar();
}

function updateInitVideoOffAvatar() {
    const avatar = getId('initVideoOffAvatar');
    if (!avatar) return;
    const hasCamera = !!initVideoSelect && initVideoSelect.options.length > 0;
    const name = (getId('usernameInput')?.value || '').trim();
    const customAvatar = peer_avatar && isValidAvatarURL(peer_avatar) ? peer_avatar : null;

    // Already showing the custom avatar: typing the name must not make it flicker
    if (hasCamera && customAvatar && avatar.querySelector('img')?.src === customAvatar) return;

    clearTimeout(initGravatarTimer);
    const avatarToken = ++initGravatarToken;

    avatar.replaceChildren();
    avatar.style.backgroundColor = '';
    avatar.classList.remove('initials');

    if (!hasCamera || (!name && !customAvatar)) {
        const icon = document.createElement('i');
        icon.className = 'fas fa-video-slash';
        avatar.appendChild(icon);
        return;
    }

    if (name) {
        // Same initials and color as the in-room avatar (RoomClient.genAvatarSvg)
        const red = Math.pow(name.charCodeAt(0), 7) % 200;
        const green = Math.pow(name.charCodeAt(1) || name.charCodeAt(0), 7) % 200;
        const blue = (red + green) % 200;
        avatar.style.backgroundColor = `rgb(${red}, ${green}, ${blue})`;
        avatar.classList.add('initials');
        avatar.textContent = name.substring(0, 2).toUpperCase();
    } else {
        const icon = document.createElement('i');
        icon.className = 'fas fa-video-slash';
        avatar.appendChild(icon);
    }

    const isPlaceholderVisible = getId('initVideoOff')?.style.display === 'flex';
    if (!isPlaceholderVisible) return;

    // Keep the fallback (initials/icon) until the image loads, and if it fails
    const loadAvatarImage = (src, onError) => {
        const img = new Image();
        img.alt = '';
        img.onload = () => {
            if (avatarToken !== initGravatarToken) return;
            avatar.style.backgroundColor = '';
            avatar.classList.remove('initials');
            avatar.replaceChildren(img);
        };
        img.onerror = () => {
            if (avatarToken === initGravatarToken) onError?.();
        };
        img.src = src;
    };

    // Same priority as in-room: custom avatar, then Gravatar for emails, then initials
    const loadGravatar = () => {
        if (!cfg.useAvatarSvg || !isValidEmail(name)) return;
        initGravatarTimer = setTimeout(() => loadAvatarImage(RoomClient.prototype.genGravatar(name, 176)), 400);
    };
    customAvatar ? loadAvatarImage(customAvatar, loadGravatar) : loadGravatar();
}

function handleInitVideoOffClick() {
    const initVideoOff = getId('initVideoOff');
    if (initVideoOff?.classList.contains('clickable') && !isVideoAllowed) initVideoButton.click();
}

function checkInitAudio(isAudioAllowed) {
    // The speaker stays selectable: you can still hear others while your microphone is off
    initMicrophoneSelect.disabled = !isAudioAllowed;
    isAudioAllowed ? sound('joined') : sound('left');
}

function initVideoContainerShow(show = true) {
    initVideoContainerClass.style.width = show ? '100%' : 'auto';
}

function checkMedia() {
    let audio = getQueryParam('audio');
    let video = getQueryParam('video');
    if (audio) {
        audio = audio.toLowerCase();
        let queryPeerAudio = audio === '1' || audio === 'true';
        if (queryPeerAudio != null) isAudioAllowed = queryPeerAudio;
    }
    if (video) {
        video = video.toLowerCase();
        let queryPeerVideo = video === '1' || video === 'true';
        if (queryPeerVideo != null) isVideoAllowed = queryPeerVideo;
    }
    // elemDisplay('tabVideoDevicesBtn', isVideoAllowed);
    // elemDisplay('tabAudioDevicesBtn', isAudioAllowed);

    // Enforce BUTTONS config: URL params cannot override disabled buttons
    if (!BUTTONS.main.startAudioButton) isAudioAllowed = false;
    if (!BUTTONS.main.startVideoButton) isVideoAllowed = false;

    console.log('Direct join', {
        audio: isAudioAllowed,
        video: isVideoAllowed,
    });
}

// ####################################################
// SHARE ROOM
// ####################################################

// Native share sheet where requested and available, otherwise the "Your meeting's ready" card
async function shareRoom(useNavigator = false) {
    if (navigator.share && useNavigator) {
        try {
            // url is passed separately so share targets can still load its preview metadata
            await navigator.share({ text: getInviteText(false), url: RoomURL });
            userLog('info', 'Room Shared successfully', 'top-end');
            return;
        } catch (err) {
            // User closed the share sheet: nothing to do
            if (err?.name === 'AbortError') return;
            console.error('Navigator share error', err);
        }
    }
    showShareCard();
}

// "Add others": the system share sheet where available (mobile, Safari, Edge), otherwise copy the invite
async function shareRoomInvite() {
    if (!navigator.share) return copyRoomInvite();
    try {
        await navigator.share({ text: getInviteText(false), url: RoomURL });
        userLog('info', 'Room Shared successfully', 'top-end');
    } catch (err) {
        if (err?.name === 'AbortError') return;
        console.error('Navigator share error', err);
        copyRoomInvite();
    }
}

// ####################################################
// SHARE CARD ("Your meeting's ready", like Google Meet)
// ####################################################

function isShareCardOpen() {
    const card = getId('shareCard');
    return !!card && !card.hidden;
}

function showShareCard() {
    shareCardPending = false;
    const card = getId('shareCard');
    const url = getId('shareCardUrl');
    if (!card || !url) return;
    url.textContent = RoomURL.replace(/^https?:\/\//, '');
    url.title = RoomURL;
    syncShareCardPassword();
    setShareCardQrOpen(false);
    if (card.hidden) sound('open');
    card.hidden = false;
    syncShareCardOffset();
    getId('shareButton')?.setAttribute('aria-expanded', 'true');
}

function hideShareCard() {
    shareCardPending = false;
    const card = getId('shareCard');
    if (card) card.hidden = true;
    getId('shareButton')?.setAttribute('aria-expanded', 'false');
}

let shareCardPending = false;

// On join, show the card once the video feed is in place and done animating, so the card doesn't jump around.
// Cancelled if someone joins (hideShareCard) in the meantime.
function showShareCardWhenReady(timeout = 3000) {
    shareCardPending = true;
    const start = performance.now();
    let lastLayout = '';
    let stableSince = start;
    const check = (now) => {
        if (!shareCardPending) return;
        const layout = [...(getId('videoMediaContainer')?.children || [])]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width && r.height)
            .map((r) => [r.left, r.top, r.width, r.height].map(Math.round).join(','))
            .join('|');
        if (!layout || layout !== lastLayout) {
            lastLayout = layout;
            stableSince = now;
        }
        if ((layout && now - stableSince >= 150) || now - start >= timeout) return showShareCard();
        requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
}

// The link and the invite never carry the password: when the room is locked, offer it on its own
function syncShareCardPassword() {
    const row = getId('shareCardPassword');
    if (row) row.hidden = !getInvitePassword();
}

function toggleShareCard() {
    isShareCardOpen() ? hideShareCard() : showShareCard();
}

function setShareCardQrOpen(open) {
    const qr = getId('shareCardQr');
    const toggle = getId('shareCardQrToggle');
    if (!qr || !toggle) return;
    qr.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('active', open);
}

function toggleShareCardQr() {
    const qr = getId('shareCardQr');
    if (!qr) return;
    if (!qr.hidden) return setShareCardQrOpen(false);
    try {
        makeRoomQR();
        setShareCardQrOpen(true);
    } catch (err) {
        console.warn('QR code unavailable', err);
    }
}

async function copyShareCardLink() {
    if (!(await copyTextToClipboard(RoomURL))) {
        return userLog('warning', 'Unable to copy to clipboard', 'top-end');
    }
    userLog('info', 'Meeting URL copied to clipboard', 'top-end');
    const btn = getId('shareCardCopy');
    const icon = btn?.querySelector('i');
    if (!icon) return;
    btn.classList.add('copied');
    icon.classList.replace('fa-copy', 'fa-check');
    clearTimeout(copyShareCardLink.timer);
    copyShareCardLink.timer = setTimeout(() => {
        btn.classList.remove('copied');
        icon.classList.replace('fa-check', 'fa-copy');
    }, 1500);
}

// Last seen buttons bar position, kept while the bar auto-hides
let shareCardBar = null;
let shareCardFeedObserver = null;

// The video stage, where the tiles and any pinned content are laid out (minus the bar reserve), so the card
// keeps to the bottom left of the screen whatever the size and position of the tiles (e.g. a pinned screen share
// on the left with the tiles in a strip on the right)
function getShareCardFeedRect() {
    const margin = 5; // full-size tiles keep this margin inside the stage: line the card up with them
    const rects = ['videoPinMediaContainer', 'videoMediaContainer']
        .map(getId)
        .filter(Boolean)
        .map((stage) => {
            const rect = stage.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            const style = getComputedStyle(stage);
            return {
                left: rect.left + (parseFloat(style.paddingLeft) || 0) + margin,
                right: rect.right - (parseFloat(style.paddingRight) || 0) - margin,
                bottom: rect.bottom - (parseFloat(style.paddingBottom) || 0) - margin,
            };
        })
        .filter(Boolean);
    if (!rects.length) return { left: 0, right: window.innerWidth, bottom: window.innerHeight };
    return {
        left: Math.min(...rects.map((r) => r.left)),
        right: Math.max(...rects.map((r) => r.right)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
    };
}

// Place the card at the bottom left of the video stage with a small, equal gap from its edges,
// never under the buttons bar (above it when horizontal, beside it when vertical)
function syncShareCardOffset() {
    if (!isShareCardOpen() || !bottomButtons) return;
    const root = document.documentElement.style;
    const gap = 8; // the peer name badge sits ~10px in: the card covers it
    const feed = getShareCardFeedRect();
    const position = bottomButtons.dataset.position === 'vertical' ? 'vertical' : 'horizontal';
    const barRect = bottomButtons.getBoundingClientRect();
    if (barRect.width && barRect.height) shareCardBar = { rect: barRect, position };
    let left = feed.left + gap;
    let bottomEdge = feed.bottom - gap;
    if (shareCardBar?.position === position) {
        if (position === 'vertical') left = Math.max(left, shareCardBar.rect.right + 12);
        else bottomEdge = Math.min(bottomEdge, shareCardBar.rect.top - 12);
    }
    root.setProperty('--share-card-left', `${Math.round(left)}px`);
    root.setProperty('--share-card-bottom', `${Math.round(window.innerHeight - bottomEdge)}px`);
    root.setProperty('--share-card-right', `${Math.round(window.innerWidth - feed.right + gap)}px`);
    // Follow the tiles when the layout changes
    [...(getId('videoMediaContainer')?.children || [])].forEach((el) => shareCardFeedObserver?.observe(el));
}

function initShareCard() {
    if (!getId('shareCard')) return;
    getId('shareCardClose').onclick = hideShareCard;
    getId('shareCardInvite').onclick = shareRoomInvite;
    getId('shareCardCopy').onclick = copyShareCardLink;
    getId('shareCardCopyPassword').onclick = () => copyToClipboard(getInvitePassword(), false);
    getId('shareCardQrToggle').onclick = toggleShareCardQr;
    getId('shareCardEmailInvite').onclick = shareRoomByEmail;
    getId('shareButton')?.setAttribute('aria-controls', 'shareCard');
    getId('shareButton')?.setAttribute('aria-expanded', 'false');
    window.addEventListener('resize', syncShareCardOffset);
    // The bar animates when it moves (horizontal/vertical): measure again once it settles
    bottomButtons.addEventListener('transitionend', syncShareCardOffset);
    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(syncShareCardOffset).observe(bottomButtons);
        shareCardFeedObserver = new ResizeObserver(syncShareCardOffset);
        // Pinning (screen share, whiteboard...) shows and resizes the pin stage
        const pinStage = getId('videoPinMediaContainer');
        if (pinStage) shareCardFeedObserver.observe(pinStage);
        const tileStage = getId('videoMediaContainer');
        if (tileStage) shareCardFeedObserver.observe(tileStage);
    }
    // Tiles are added (and animate in) after the card may already be shown
    const feed = getId('videoMediaContainer');
    if (feed && typeof MutationObserver !== 'undefined') {
        new MutationObserver(syncShareCardOffset).observe(feed, { childList: true });
    }
    feed?.addEventListener('animationend', syncShareCardOffset);
    feed?.addEventListener('transitionend', syncShareCardOffset);
}

// ####################################################
// ROOM UTILITY
// ####################################################

function makeRoomQR() {
    const qr = new QRious({
        element: document.getElementById('qrRoom'),
        value: RoomURL,
    });
    qr.set({
        size: 256,
    });
}

function makeRoomPopupQR() {
    const qr = new QRious({
        element: document.getElementById('qrRoomPopup'),
        value: RoomURL,
    });
    qr.set({
        size: 256,
    });
}

// Password of the locked room, or '' when it is unlocked or this participant doesn't know it
function getInvitePassword() {
    return isRoomLocked ? room_password || rc?.RoomPassword || '' : '';
}

function getInviteText(includeUrl = true) {
    const lines = [`Join my ${BRAND.app.name} meeting: ${room_id}`];
    if (includeUrl) lines.push(RoomURL);
    return lines.join('\n');
}

async function copyTextToClipboard(text) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (err) {
        console.warn('Clipboard API error', err);
    }
    const tmpInput = document.createElement('textarea');
    tmpInput.value = text;
    tmpInput.setAttribute('readonly', '');
    tmpInput.style.position = 'fixed';
    tmpInput.style.opacity = '0';
    document.body.appendChild(tmpInput);
    tmpInput.select();
    tmpInput.setSelectionRange(0, text.length); // For mobile devices
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } catch (err) {
        console.warn('execCommand copy error', err);
    }
    document.body.removeChild(tmpInput);
    return copied;
}

async function copyRoomURL() {
    if (await copyTextToClipboard(RoomURL)) {
        userLog('info', 'Meeting URL copied to clipboard', 'top-end');
    } else {
        showShareCard();
    }
}

async function copyRoomInvite() {
    (await copyTextToClipboard(getInviteText()))
        ? userLog('info', 'Invite copied to clipboard', 'top-end')
        : userLog('warning', 'Unable to copy the invite, please copy the URL manually', 'top-end');
}

async function copyToClipboard(txt, showTxt = true) {
    if (!(await copyTextToClipboard(txt))) {
        return userLog('error', 'Unable to copy to clipboard', 'top-end', 6000);
    }
    showTxt
        ? userLog('info', `${txt} copied to clipboard`, 'top-end')
        : userLog('info', `Copied to clipboard`, 'top-end');
}

// ####################################################
// INVITE PEOPLE (link, QR, add to calendar, email)
// ####################################################

const INVITE_DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const INVITE_DEFAULT_DURATION = 60;

function isLocaleHour12() {
    return !!new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
}

function getInviteLocale() {
    return window.i18n?.getLang?.() || undefined;
}

function getDefaultInviteTitle() {
    return `Meeting: ${room_id}`;
}

// The meeting described by the dialog fields, or null while the date or time is incomplete.
function readInviteMeeting(popup) {
    const field = (id) => popup.querySelector(`#${id}`);
    const timeZone = field('invitePeopleTimeZone').value || CalendarInvite.localTimeZone();
    const start = CalendarInvite.zonedTimeToUtc(
        field('invitePeopleDate').value,
        field('invitePeopleTime').value,
        timeZone
    );
    if (!start) return null;
    const minutes = CalendarInvite.parseDuration(field('invitePeopleDuration').value) || INVITE_DEFAULT_DURATION;
    const meeting = {
        title: field('invitePeopleTitle').value.trim() || getDefaultInviteTitle(),
        start,
        end: new Date(start.getTime() + minutes * 60 * 1000),
        timeZone,
        url: RoomURL,
        password: field('invitePeopleIncludePassword').checked ? getInvitePassword() : '',
        hour12: isLocaleHour12(),
        productName: BRAND.app.name,
    };
    meeting.description = CalendarInvite.buildInvitationText(meeting);
    return meeting;
}

function getInviteMeetingError(meeting) {
    if (!meeting)
        return window.i18n?.t('Choose a valid date and start time', 'dialogs') || 'Choose a valid date and start time';
    if (meeting.end.getTime() <= Date.now()) {
        return (
            window.i18n?.t('Choose a date and time in the future', 'dialogs') || 'Choose a date and time in the future'
        );
    }
    return '';
}

// Summary line and calendar links follow the fields; the actions are off while the meeting time is invalid.
function updateInvitePeople(popup) {
    popup.querySelector('#invitePeoplePassword').hidden = !getInvitePassword();
    const meeting = readInviteMeeting(popup);
    const error = getInviteMeetingError(meeting);
    const when = popup.querySelector('#invitePeopleWhen');
    when.classList.toggle('invalid', !!error);
    if (error) {
        when.textContent = error;
    } else {
        let range;
        try {
            range = CalendarInvite.formatMeetingTime(meeting, getInviteLocale());
        } catch {
            range = CalendarInvite.formatMeetingTime(meeting);
        }
        // The time zone is isolated so right-to-left languages don't reorder "Europe/Rome (GMT+01:00)".
        when.textContent = `${range} · \u2068${CalendarInvite.formatTimeZone(meeting.timeZone, meeting.start.getTime())}\u2069`;
    }
    ['invitePeopleDate', 'invitePeopleTime'].forEach((id) =>
        getInvitePickerField(popup.querySelector(`#${id}`)).setAttribute('aria-invalid', String(!!error))
    );
    [
        ['invitePeopleGoogle', CalendarInvite.googleCalendarUrl],
        ['invitePeopleOutlook', CalendarInvite.outlookCalendarUrl],
    ].forEach(([id, build]) => {
        const link = popup.querySelector(`#${id}`);
        error ? link.removeAttribute('href') : (link.href = build(meeting));
        link.setAttribute('aria-disabled', String(!!error));
    });
    ['invitePeopleIcs', 'invitePeopleCopyInvitation', 'invitePeopleSend'].forEach(
        (id) => (popup.querySelector(`#${id}`).disabled = !!error)
    );
    return error ? null : meeting;
}

function fillInvitePeopleDefaults(popup) {
    const timeZone = CalendarInvite.localTimeZone();
    const now = Date.now();
    const zones = popup.querySelector('#invitePeopleTimeZone');
    CalendarInvite.timeZones([timeZone]).forEach((zone) =>
        zones.add(new Option(CalendarInvite.formatTimeZone(zone, now), zone))
    );
    zones.value = timeZone;

    const durations = popup.querySelector('#invitePeopleDuration');
    INVITE_DURATIONS.forEach((minutes) =>
        durations.add(new Option(CalendarInvite.formatMinutes(minutes, getInviteLocale()), String(minutes)))
    );
    durations.value = String(INVITE_DEFAULT_DURATION);

    const { date, time } = CalendarInvite.utcToZonedParts(CalendarInvite.getDefaultStart(), timeZone);
    popup.querySelector('#invitePeopleDate').value = date;
    popup.querySelector('#invitePeopleTime').value = time;
    popup.querySelector('#invitePeopleTitle').value = getDefaultInviteTitle();
}

// The visible field of an input: flatpickr shows an alt input (desktop) or a native one (mobile) instead.
function getInvitePickerField(input) {
    return input?._flatpickr?.mobileInput || input?._flatpickr?.altInput || input;
}

// Clicking the field or its icon again closes the open picker (flatpickr only closes on outside clicks).
function bindInvitePickerToggle(picker) {
    const wrap = picker?.input?.closest('.invite-people-picker');
    if (!wrap || picker.isMobile) return;
    let wasOpen = false;
    // pointerdown runs before flatpickr's own touchstart/mousedown outside-click close.
    wrap.addEventListener('pointerdown', () => (wasOpen = picker.isOpen), true);
    wrap.addEventListener(
        'click',
        (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (wasOpen) return picker.close();
            picker._input.focus();
            picker.open();
        },
        true
    );
}

// Dark flatpickr calendar and clock; the inputs keep 'YYYY-MM-DD' and 'HH:MM' for CalendarInvite.zonedTimeToUtc.
function setupInvitePeoplePickers(popup, onChange) {
    if (typeof flatpickr !== 'function') return [];
    const hour12 = isLocaleHour12();
    const pickers = [
        flatpickr(popup.querySelector('#invitePeopleDate'), {
            dateFormat: 'Y-m-d',
            altInput: true,
            altFormat: 'D, M j, Y',
            minDate: 'today',
            onChange,
        }),
        flatpickr(popup.querySelector('#invitePeopleTime'), {
            enableTime: true,
            noCalendar: true,
            dateFormat: 'H:i',
            altInput: true,
            altFormat: hour12 ? 'h:i K' : 'H:i',
            time_24hr: !hour12,
            minuteIncrement: 5,
            onChange,
        }),
    ];
    pickers.forEach(bindInvitePickerToggle);
    return pickers;
}

function flashInviteCopied(button) {
    const icon = button?.querySelector('i');
    if (!icon) return;
    button.classList.add('copied');
    icon.classList.replace('fa-copy', 'fa-check');
    clearTimeout(button.copiedTimer);
    button.copiedTimer = setTimeout(() => {
        button.classList.remove('copied');
        icon.classList.replace('fa-check', 'fa-copy');
    }, 1500);
}

function toggleInvitePeopleQr(popup) {
    const qr = popup.querySelector('#invitePeopleQr');
    const toggle = popup.querySelector('#invitePeopleQrToggle');
    const open = qr.hidden;
    if (open) {
        try {
            new QRious({ element: popup.querySelector('#invitePeopleQrCanvas'), value: RoomURL, size: 256 });
        } catch (err) {
            return console.warn('QR code unavailable', err);
        }
    }
    qr.hidden = !open;
    toggle.classList.toggle('active', open);
    toggle.setAttribute('aria-expanded', String(open));
}

function downloadInviteIcs(meeting) {
    const ics = CalendarInvite.buildIcs({
        title: meeting.title,
        description: meeting.description,
        url: meeting.url,
        start: meeting.start,
        durationMinutes: Math.round((meeting.end - meeting.start) / 60000),
        // The same meeting gets the same id, so importing the file again updates the event instead of adding one.
        uid: `${CalendarInvite.toUtcStamp(meeting.start)}-${encodeURIComponent(room_id)}@${location.hostname || 'mirotalk'}`,
        productName: BRAND.app.name,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    saveDataToFile(URL.createObjectURL(blob), CalendarInvite.toFileName(meeting.title));
}

function sendInviteEmail(popup, meeting) {
    const input = popup.querySelector('#invitePeopleEmail');
    const { valid, invalid } = CalendarInvite.parseEmails(input.value);
    let error = '';
    if (invalid.length) {
        error = `${window.i18n?.t('Check these email addresses', 'dialogs') || 'Check these email addresses'}: ${invalid.join(', ')}`;
    } else if (!valid.length) {
        error = window.i18n?.t('Enter at least one email address', 'dialogs') || 'Enter at least one email address';
    } else if (valid.length > CalendarInvite.EMAILS_MAX) {
        error = `${window.i18n?.t('Too many email addresses', 'dialogs') || 'Too many email addresses'} (max ${CalendarInvite.EMAILS_MAX})`;
    }
    input.setAttribute('aria-invalid', String(!!error));
    if (error) {
        Swal.showValidationMessage(error);
        return input.focus();
    }
    Swal.resetValidationMessage();
    input.value = valid.join(', ');
    let when;
    try {
        when = CalendarInvite.formatMeetingTime(meeting);
    } catch {
        when = '';
    }
    const subject = when ? `Invitation: ${meeting.title} (${when})` : `Invitation: ${meeting.title}`;
    bypassBeforeUnloadOnce = true;
    setTimeout(() => {
        bypassBeforeUnloadOnce = false;
    }, 1500);
    window.location.href = CalendarInvite.mailtoUrl({ to: valid, subject, body: meeting.description });
}

function setupInvitePeople(popup) {
    const $ = (id) => popup.querySelector(`#${id}`);
    const url = $('invitePeopleUrl');
    url.textContent = RoomURL.replace(/^https?:\/\//, '');
    url.title = RoomURL;
    fillInvitePeopleDefaults(popup);

    const update = () => updateInvitePeople(popup);
    const pickers = setupInvitePeoplePickers(popup, update);
    // Refresh first: the room may have been locked or unlocked since the dialog opened.
    const withMeeting = (action) => () => {
        const meeting = update();
        if (meeting) action(meeting);
    };

    $('invitePeopleCopy').onclick = async () => {
        if (await copyTextToClipboard(RoomURL)) flashInviteCopied($('invitePeopleCopy'));
    };
    $('invitePeopleQrToggle').onclick = () => toggleInvitePeopleQr(popup);
    [
        'invitePeopleTitle',
        'invitePeopleDate',
        'invitePeopleTime',
        'invitePeopleDuration',
        'invitePeopleTimeZone',
        'invitePeopleIncludePassword',
    ].forEach((id) => {
        $(id).addEventListener('input', update);
        $(id).addEventListener('change', update);
    });
    $('invitePeopleIcs').onclick = withMeeting(downloadInviteIcs);
    ['invitePeopleGoogle', 'invitePeopleOutlook'].forEach((id) => {
        $(id).addEventListener('click', (e) => {
            if (!update()) e.preventDefault();
        });
    });
    $('invitePeopleCopyInvitation').onclick = withMeeting(async (meeting) => {
        if (await copyTextToClipboard(meeting.description)) flashInviteCopied($('invitePeopleCopyInvitation'));
    });
    $('invitePeopleEmailForm').addEventListener('submit', (e) => {
        e.preventDefault();
        withMeeting((meeting) => sendInviteEmail(popup, meeting))();
    });
    $('invitePeopleEmail').addEventListener('input', () => {
        $('invitePeopleEmail').removeAttribute('aria-invalid');
        Swal.resetValidationMessage();
    });
    update();
    return pickers;
}

function shareRoomByEmail() {
    let pickers = [];
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: true,
        background: swalBackground,
        position: 'center',
        title: 'Invite people',
        html: renderRoomTemplate('popupInvitePeopleTemplate'),
        showConfirmButton: false,
        showCloseButton: true,
        customClass: { popup: 'invite-people-popup' },
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        didOpen: (popup) => {
            pickers = setupInvitePeople(popup);
            popup.querySelector('#invitePeopleCopy')?.focus();
        },
        // After the close animation, so the fields don't flash their raw values while fading out.
        didDestroy: () => pickers.forEach((picker) => picker.destroy()),
    });
}

// ####################################################
// JOIN ROOM
// ####################################################

function setMyPeerName(name) {
    peer_name = name;
    userName.innerText = name;
}

function joinRoom(peer_name, room_id) {
    if (rc && rc.isConnected()) {
        console.log('Already connected to a room');
    } else {
        console.log('05 ----> join Room ' + room_id);
        roomId.innerText = room_id;
        userName.innerText = peer_name;
        isUserPresenter.dataset.presenter = String(!!isPresenter);
        rc = new RoomClient(
            localAudio,
            remoteAudios,
            videoMediaContainer,
            videoPinMediaContainer,
            window.mediasoupClient,
            socket,
            room_id,
            peer_name,
            peer_uuid,
            peer_info,
            isAudioAllowed,
            isVideoAllowed,
            isScreenAllowed,
            joinRoomWithScreen,
            isSpeechSynthesisSupported,
            transcription,
            roomIsReady
        );
        handleRoomClientEvents();
    }
}

function roomIsReady() {
    startRoomSession();

    makeRoomPopupQR();

    if (peer_avatar && isValidAvatarURL(peer_avatar)) {
        myProfileAvatar.setAttribute('src', peer_avatar);
    } else if (rc.isValidEmail(peer_name)) {
        myProfileAvatar.style.borderRadius = `50px`;
        myProfileAvatar.setAttribute('src', rc.genGravatar(peer_name));
    } else {
        myProfileAvatar.setAttribute('src', rc.genAvatarSvg(peer_name, 64));
    }

    updateMyAvatarResetButtonVisibility();

    BUTTONS.main.exitButton && show(exitButton);
    BUTTONS.main.shareButton && show(shareButton);
    BUTTONS.main.hideMeButton && show(hideMeButton);
    show(keepControlsVisibleButton);
    if (BUTTONS.settings.tabRecording) {
        show(startRecButton);
        // A server-side recording may already be running when joining
        refreshServerRecordingButtons();
    } else {
        hide(startRecButton);
        hide(tabRecordingBtn);
    }
    BUTTONS.main.chatButton && show(chatButton);
    BUTTONS.main.participantsButton && show(participantsSplit);
    BUTTONS.main.pollButton && show(pollButton);
    BUTTONS.main.editorButton && show(editorButton);
    if (BUTTONS.main.raiseHandButton) {
        show(raiseHandSplit);
        show(raiseHandButton);
    }
    BUTTONS.main.emojiRoomButton && show(emojiRoomButton);
    // Desktop only: on mobile the chevron is too small to tap and the picker covers the screen
    const showRoomReactions = BUTTONS.main.raiseHandButton && BUTTONS.main.emojiRoomButton;
    const showGestureHandRaise = isGestureHandRaiseAvailable();
    const showHandMenu = isDesktopDevice && (showRoomReactions || showGestureHandRaise);
    raiseHandRoomReactionsBtn.classList.toggle('hidden', !showRoomReactions);
    raiseHandGestureRow.classList.toggle('hidden', !showGestureHandRaise);
    raiseHandReactionsDropdown.classList.toggle('hidden', !showHandMenu);
    raiseHandSplit.classList.toggle('no-toggle', !showHandMenu);
    show(shareMediaExtraButton);
    show(fileShareExtraButton);
    rc.updateChatSaveButton();
    BUTTONS.chat.chatEmojiButton && show(chatEmojiButton);
    show(chatShowParticipantsListBtn);
    BUTTONS.chat.chatMarkdownButton && show(chatMarkdownButton);
    show(fileShareChatButton);

    !BUTTONS.poll.pollSaveButton && hide(pollSaveButton);

    speechRecognition && BUTTONS.chat.chatSpeechStartButton
        ? show(chatSpeechStartButton)
        : (BUTTONS.chat.chatSpeechStartButton = false);

    speechRecognition && BUTTONS.main.speechRecButton ? show(speechRecButton) : (BUTTONS.main.speechRecButton = false);

    isTranscriptionEnabled = BUTTONS.main.transcriptionButton;
    transcription.isSupported() && BUTTONS.main.transcriptionButton
        ? show(transcriptionButton)
        : (BUTTONS.main.transcriptionButton = false);

    show(chatCleanTextButton);
    show(chatPasteButton);
    show(chatSendButton);
    if (isDesktopDevice) {
        show(whiteboardGridBtn);
    }
    // Same rule as the pre-join button: available wherever the browser supports screen capture
    if (BUTTONS.main.startScreenButton && (navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia)) {
        show(screen ? stopScreenButton : startScreenButton);
    }
    if (isMobileDevice) {
        hide(initVideoAudioRefreshButton);
        BUTTONS.main.swapCameraButton && show(swapCameraButton);
        rc.chatMaximize();
        hide(chatTogglePin);
        hide(chatMaxButton);
        hide(chatMinButton);
        rc.pollMaximize();
        hide(pollTogglePin);
        hide(editorRoom__pin);
        whiteboard.classList.add('whiteboard-fullscreen');
        hide(breakoutTogglePin);
        hide(pollMaxButton);
        hide(pollMinButton);
        transcription.maximize();
        hide(transcriptionTogglePinBtn);
        hide(transcriptionMaxBtn);
        hide(transcriptionMinBtn);
    } else {
        //rc.makeDraggable(emojiPickerContainer, emojiPickerHeader);
        rc.makeDraggable(chatRoom, chatHeader);
        rc.makeDraggable(pollRoom, pollHeader);
        rc.makeDraggable(editorRoom, editorHeader);
        editorRoom.classList.add('editor-window');
        rc.makeDraggable(mySettings, mySettingsHeader);
        rc.makeDraggable(whiteboard, whiteboardHeader);
        rc.makeDraggable(whiteboard, whiteboardBottomDragHandle);
        rc.makeDraggable(whiteboard, whiteboardBottomLeftDragHandle);
        rc.makeDraggable(sendFileDiv, sendFileDragHandle);
        rc.makeDraggable(receiveFileDiv, receiveFileDragHandle);
        rc.makeDraggable(lobby, lobbyHeader);
        rc.makeDraggable(transcriptionRoom, transcriptionHeader);
        rc.makeDraggable(breakoutToolbar, breakoutToolbarHandle);
        rc.makeDraggable(breakoutPanel, breakoutPanelHeader);
        if (navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia) {
            BUTTONS.main.snapshotRoomButton && show(snapshotRoomButton);
        }
        BUTTONS.chat.chatPinButton && !isMobileDevice && show(chatTogglePin);
        BUTTONS.chat.chatMaxButton && show(chatMaxButton);
        BUTTONS.poll.pollPinButton && show(pollTogglePin);
        show(editorRoom__pin);
        show(breakoutTogglePin);
        BUTTONS.poll.pollMaxButton && show(pollMaxButton);
        if (BUTTONS.settings.pushToTalk) {
            show(audioFocusControlsDiv);
            show(pushToTalkDiv);
        }
        BUTTONS.settings.tabRTMPStreamingBtn &&
            show(tabRTMPStreamingBtn) &&
            show(startRtmpButton) &&
            show(startRtmpURLButton) &&
            show(streamerRtmpButton);
    }
    if (BUTTONS.main.fullScreenButton && !parserResult.browser.name.toLowerCase().includes('safari')) {
        document.onfullscreenchange = () => {
            if (!document.fullscreenElement) rc.isDocumentOnFullScreen = false;
        };
        show(fullScreenButton);
    } else {
        hide(fullScreenButton);
    }
    BUTTONS.main.whiteboardButton && show(whiteboardButton);
    if (BUTTONS.main.documentPiPButton && showDocumentPipBtn) show(documentPiPButton);
    BUTTONS.main.settingsButton && show(settingsButton);
    updateParticipantViewButtonVisibility();
    isAudioAllowed ? show(stopAudioButton) : BUTTONS.main.startAudioButton && show(startAudioButton);
    isVideoAllowed ? show(stopVideoButton) : BUTTONS.main.startVideoButton && show(startVideoButton);
    // Hide device tabs when disabled by config or when mic/camera permission was denied/unavailable
    updateDeviceSettingsVisibility();
    initRoomBackground();
    BUTTONS.settings.activeRooms && show(activeRoomsButton);
    BUTTONS.settings.fileSharing && show(fileShareButton);
    BUTTONS.settings.lockRoomButton && show(lockRoomButton);
    BUTTONS.settings.broadcastingButton && show(broadcastingButton);
    BUTTONS.settings.lobbyButton && show(lobbyButton);
    updateJoinLockButtons();
    BUTTONS.settings.sendEmailInvitation && show(sendEmailInvitation);
    BUTTONS.settings.sendEmailInvitation && show(participantsEmailInviteBtn);
    !BUTTONS.settings.customNoiseSuppression && hide(noiseSuppressionButton);
    !BUTTONS.settings.customNoiseSuppression && hide(everyoneNoiseSuppressionBtn);
    BUTTONS.settings.tabNotificationsBtn && show(tabNotificationsBtn);
    (BUTTONS.settings.tabSipPhoneBtn !== undefined ? BUTTONS.settings.tabSipPhoneBtn : true) && show(tabSipPhoneBtn);
    BUTTONS.settings.tabWhipBtn !== false && show(tabWhipBtn);
    BUTTONS.settings.tabIpCameraBtn !== false && rc.ipCameraEnabled && show(tabIpCameraBtn);
    const showNetworkTab = BUTTONS.settings.tabNetworkBtn !== false;
    showNetworkTab ? show(tabNetworkBtn) : hide(tabNetworkBtn);
    if (BUTTONS.main.settingsButton && showNetworkTab) {
        show(openNetworkSettingsButton);
    } else {
        hide(openNetworkSettingsButton);
    }
    if (rc.recording.recSyncServerRecording) show(roomRecordingServer);
    BUTTONS.main.aboutButton && show(aboutButton);
    if (!isMobileDevice) show(pinUnpinGridDiv);
    if (!isSpeechSynthesisSupported) hide(speechMsgDiv);
    showVirtualBackgroundTab();
    showVideoEffectsTab();
    updateDevicesNavLabel();
    handleButtons();
    handleSelects();
    handleInputs();
    handleChatEmojiPicker();
    handleChatGifPicker();
    handleChatTranslatePicker();
    handleRoomEmojiPicker();
    handleEditor();
    rc.updateEditorAccess();
    loadSettingsFromLocalStorage();
    startSessionTimer();
    initTileControls();
    handleButtonsBar();
    anchorSplitMenus();
    handleDropdownHover();
    setupSettingsExtraDropdown();
    setupQuickDeviceSwitchDropdowns();
    checkButtonsBar();
    checkBreakoutRoom();
    if (room_password) {
        lockRoomButton.click();
    }
    advisePersistedCameraOffSetting();
    //show(restartICEButton); // TEST
}

// ####################################################
// LOCK/UNLOCK ROOM FOR NEW PARTICIPANTS
// ####################################################

function updateJoinLockButtons() {
    const canLock = BUTTONS.settings.joinLockButton;
    canLock && !isJoinLocked ? show(joinLockButton) : hide(joinLockButton);
    canLock && isJoinLocked ? show(joinUnlockButton) : hide(joinUnlockButton);
}

function confirmJoinLock(lock) {
    Swal.fire({
        background: swalBackground,
        imageUrl: image.locked,
        title: lock ? 'Lock room?' : 'Unlock room?',
        text: lock
            ? 'Are you sure you want to lock the room? No new participants will be able to join from now on.'
            : 'Are you sure you want to unlock the room? New participants will be able to join again.',
        showCancelButton: true,
        confirmButtonText: lock ? 'Lock room' : 'Unlock room',
        cancelButtonText: 'Cancel',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) rc.roomAction(lock ? 'joinLockOn' : 'joinLockOff');
    });
}

// ####################################################
// PROFILE AVATAR URL
// ####################################################

async function updateMyPeerAvatarByUrl() {
    const result = await Swal.fire({
        background: swalBackground,
        title: 'Set avatar URL',
        input: 'url',
        inputLabel: 'Public image URL',
        inputPlaceholder: 'https://example.com/avatar.jpg',
        confirmButtonText: 'Apply',
        showCancelButton: true,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        inputValidator: (value) => {
            if (!value) return 'Please enter an image URL';
            if (value.startsWith('data:')) return 'Base64 avatars are not supported';
            if (!isValidAvatarURL(value)) return 'Only http/https URLs are supported';
            return null;
        },
        preConfirm: (url) =>
            new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve(url);
                img.onerror = () => {
                    Swal.showValidationMessage(
                        'Could not load the image, the URL may be invalid, restricted, or not an image'
                    );
                    resolve(false);
                };
                img.src = url;
            }),
        didOpen: () => {
            const input = document.querySelector('.swal2-input');
            if (!input) return;

            // Preview image
            const preview = document.createElement('img');
            preview.style.cssText =
                'display:none;width:72px;height:72px;border-radius:50%;object-fit:cover;border:2px solid var(--state-on);margin:8px auto 4px;';
            input.parentNode.insertBefore(preview, input);

            function updatePreview(url) {
                if (!url) {
                    preview.style.display = 'none';
                    return;
                }
                preview.src = url;
                preview.style.display = 'block';
            }

            input.addEventListener('input', () => updatePreview(input.value.trim()));

            function makeAvatarImg(url) {
                const img = document.createElement('img');
                img.src = url;
                img.title = 'Click to use this avatar';
                img.style.cssText =
                    'width:48px;height:48px;border-radius:50%;cursor:pointer;border:2px solid transparent;transition:border-color 0.2s;object-fit:cover;background:#222;flex-shrink:0;';
                img.addEventListener('mouseover', () => (img.style.borderColor = 'var(--state-on)'));
                img.addEventListener('mouseout', () => (img.style.borderColor = 'transparent'));
                img.addEventListener('click', () => {
                    input.value = url;
                    input.dispatchEvent(new Event('input'));
                    updatePreview(url);
                });
                return img;
            }

            // Self-hosted avatars
            const localLabel = document.createElement('p');
            localLabel.textContent = 'Pick an avatar:';
            localLabel.style.cssText = 'color:var(--fg-3);font-size:12px;margin:10px 0 6px;text-align:center;';

            const localGrid = document.createElement('div');
            localGrid.className = 'avatar-picker-grid';
            localGrid.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });

            for (let i = 1; i <= 25; i++) {
                const url = `${window.location.origin}/images/avatars/avatar_${String(i).padStart(2, '0')}.png`;
                localGrid.appendChild(makeAvatarImg(url));
            }

            // DiceBear random avatars
            const randomAvatarLabel = document.createElement('p');
            randomAvatarLabel.textContent = 'Or pick a random avatar:';
            randomAvatarLabel.style.cssText = 'color:var(--fg-3);font-size:12px;margin:10px 0 6px;text-align:center;';

            const randomAvatarGrid = document.createElement('div');
            randomAvatarGrid.style.cssText =
                'display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:4px;';
            const dicebearStyles = [
                'bottts-neutral',
                'adventurer-neutral',
                'thumbs',
                'initials',
                'identicon',
                'shapes',
            ];

            for (let i = 0; i < 6; i++) {
                const seed = Math.random().toString(36).substring(2, 10);
                const style = dicebearStyles[i % dicebearStyles.length];
                const url = `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(seed)}`;
                randomAvatarGrid.appendChild(makeAvatarImg(url));
            }

            let insertAfter = input;
            for (const el of [localLabel, localGrid, randomAvatarLabel, randomAvatarGrid]) {
                insertAfter.parentNode.insertBefore(el, insertAfter.nextSibling);
                insertAfter = el;
            }
        },
    });

    if (!result.isConfirmed || !result.value) return;

    applyPeerAvatar(result.value);
}

function applyPeerAvatar(avatarSrc) {
    try {
        const currentPeerId = rc?.peer_id || socket?.id;
        if (!currentPeerId) throw new Error('Missing peer id while applying avatar');

        peer_avatar = avatarSrc;
        hasTemporaryAvatar = true;

        localStorageSettings.peer_avatar = peer_avatar;
        lS.setSettings(localStorageSettings);

        myProfileAvatar.setAttribute('src', peer_avatar);
        rc.setVideoAvatarImgName(currentPeerId + '__img', peer_name, peer_avatar);
        rc.setMsgAvatar('left', peer_name, peer_avatar);
        updateMyAvatarResetButtonVisibility();

        rc.peer_avatar = peer_avatar;
        rc.peer_info.peer_avatar = peer_avatar;
        rc.updatePeerInfo(peer_name, currentPeerId, 'avatar', peer_avatar);

        userLog('info', 'Avatar applied and saved for future sessions');
    } catch (err) {
        console.error('Failed to set avatar URL', err);
        userLog('error', 'Unable to apply avatar URL');
    }
}

function resetMyPeerAvatarInMemory() {
    const currentPeerId = rc?.peer_id || socket?.id;
    if (!currentPeerId) {
        console.error('Missing peer id while resetting avatar');
        userLog('error', 'Unable to apply avatar URL');
        return;
    }

    peer_avatar = false;
    hasTemporaryAvatar = false;
    localStorageSettings.peer_avatar = '';
    lS.setSettings(localStorageSettings);

    if (rc.isValidEmail(peer_name)) {
        myProfileAvatar.style.borderRadius = '50px';
        myProfileAvatar.setAttribute('src', rc.genGravatar(peer_name));
    } else {
        myProfileAvatar.setAttribute('src', rc.genAvatarSvg(peer_name, 64));
    }

    rc.setVideoAvatarImgName(currentPeerId + '__img', peer_name, false);
    rc.setMsgAvatar('left', peer_name, false);
    updateMyAvatarResetButtonVisibility();

    rc.peer_avatar = false;
    rc.peer_info.peer_avatar = false;
    rc.updatePeerInfo(peer_name, currentPeerId, 'avatar', false);

    userLog('info', 'Avatar reset to default');
}

function updateMyAvatarResetButtonVisibility() {
    if (!myProfileAvatarResetBtn) return;
    myProfileAvatarResetBtn.classList.toggle('hidden', !hasTemporaryAvatar);
    if (myProfileAvatarUploadBtn) myProfileAvatarUploadBtn.classList.toggle('hidden', hasTemporaryAvatar);
}

// ####################################################
// UTILS
// ####################################################

// renderRoomTemplate is defined in RoomTemplate.js

function updateChatConversationsCount() {
    const el = getId('chatConversationsCount');
    if (!el) return;
    const list = getId('participantsList');
    const count = list
        ? Array.from(list.querySelectorAll(':scope > li:not(.participant-whip, .ai-filtered-out)')).filter(
              (li) => li.style.display !== 'none'
          ).length
        : 0;
    el.textContent = count > 0 ? `${count} conversation${count !== 1 ? 's' : ''}` : '';
}

function updateChatCharCount() {
    const el = getId('chatCharCount');
    if (!el) return;
    const max = rc?.chatMessageLength || 4000;
    const len = chatMessage ? chatMessage.value.length : 0;
    // Only surface the counter when approaching the limit, to keep the composer compact
    el.textContent = len >= max * 0.8 ? `${len} / ${max}` : '';
    el.classList.toggle('is-limit', len >= max);
}

function updateChatEmptyNotice() {
    const chatLists = [
        getId('chatGPTMessages'),
        getId('deepSeekMessages'),
        getId('chatPublicMessages'),
        getId('chatPrivateMessages'),
    ].filter(Boolean);
    const emptyNotice = getId('chatEmptyNotice');
    if (!emptyNotice) return;
    const hasMessages = chatLists.some((ul) => ul.children.length > 0);
    hasMessages ? emptyNotice.classList.add('hidden') : emptyNotice.classList.remove('hidden');
}

// ####################################################
// RTMP LIVE STREAM SETTINGS (source tabs + live status)
// ####################################################

const RTMP_MODE_STORAGE_KEY = 'rtmpMode';
const rtmpLiveLabels = { file: 'Server video file', url: 'Online media URL' };
let rtmpLiveMode = null;

function getRtmpModeTabs() {
    return Array.from(document.querySelectorAll('.rtmp-mode-tab'));
}

function selectRtmpMode(mode) {
    getRtmpModeTabs().forEach((tab) => {
        const selected = tab.dataset.mode === mode;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
        getId(tab.dataset.target).classList.toggle('rtmp-source-inactive', !selected);
    });
    try {
        localStorage.setItem(RTMP_MODE_STORAGE_KEY, mode);
    } catch (err) {
        console.warn('Unable to store the RTMP mode', err);
    }
}

function initRtmpModeTabs({ fromFile, fromUrl, fromStream }) {
    const enabledModes = { file: fromFile, url: fromUrl, stream: fromStream };
    const tabs = getRtmpModeTabs();
    const available = tabs.filter((tab) => enabledModes[tab.dataset.mode]);

    tabs.forEach((tab) => {
        elemDisplay(tab, enabledModes[tab.dataset.mode], 'inline-flex');
        if (tab.dataset.bound) return;
        tab.dataset.bound = 'true';
        tab.onclick = () => {
            if (rtmpLiveMode && tab.dataset.mode !== rtmpLiveMode) {
                return userLog('info', 'Stop the current stream before switching source', 'top-end');
            }
            selectRtmpMode(tab.dataset.mode);
        };
        tab.onkeydown = (e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            const usable = getRtmpModeTabs().filter(
                (t) => enabledModes[t.dataset.mode] && t.getAttribute('aria-disabled') !== 'true'
            );
            const index = usable.indexOf(tab);
            if (index === -1) return;
            e.preventDefault();
            const next = usable[(index + (e.key === 'ArrowRight' ? 1 : -1) + usable.length) % usable.length];
            next.focus();
            next.click();
        };
    });

    // A single source needs no tab bar
    elemDisplay(document.querySelector('.rtmp-mode-tabs'), available.length > 1, 'flex');

    if (!available.length) return;
    let stored = null;
    try {
        stored = localStorage.getItem(RTMP_MODE_STORAGE_KEY);
    } catch (err) {
        console.warn('Unable to read the RTMP mode', err);
    }
    const initial = available.find((tab) => tab.dataset.mode === stored) || available[0];
    selectRtmpMode(initial.dataset.mode);
}

function setRtmpLive(mode) {
    rtmpLiveMode = mode;
    const live = Boolean(mode);

    if (live) {
        const destination = getId('rtmpDestinationName').textContent;
        getId('rtmpLiveStatusSource').textContent = `${rtmpLiveLabels[mode]} → ${destination}`;
        selectRtmpMode(mode);
        show('rtmpLiveStatus');
    } else {
        hide('rtmpLiveStatus');
    }

    getRtmpModeTabs().forEach((tab) => {
        const locked = live && tab.dataset.mode !== mode;
        tab.setAttribute('aria-disabled', locked ? 'true' : 'false');
        tab.title = locked ? 'Stop the current stream first' : '';
    });
}

function elemDisplay(elem, display, mode = 'block') {
    elem = typeof elem === 'string' ? getId(elem) : elem;
    if (!elem) {
        elementNotFound(elem);
        return;
    }
    elem.style.display = display ? mode : 'none';
}

function hide(elem) {
    elem = typeof elem === 'string' ? getId(elem) : elem;
    if (!elem || !elem.classList) {
        elementNotFound(elem);
        return;
    }
    if (!elem.classList.contains('hidden')) elem.classList.toggle('hidden');
}

function show(elem) {
    elem = typeof elem === 'string' ? getId(elem) : elem;
    if (!elem || !elem.classList) {
        elementNotFound(elem);
        return;
    }
    if (elem.classList.contains('hidden')) elem.classList.toggle('hidden');
}

function disable(elem, disabled) {
    elem = typeof elem === 'string' ? getId(elem) : elem;
    if (!elem) {
        elementNotFound(elem);
        return;
    }
    elem.disabled = disabled;
}

/**
 * Sync the extra menu "Keep controls visible" button with the settings switch
 */
function syncKeepControlsVisibleButton() {
    const active = switchKeepButtonsVisible.checked;
    keepControlsVisibleButton.setAttribute('aria-pressed', String(active));
    setColor(keepControlsVisibleIcon, active ? 'var(--state-on)' : 'var(--ink)');
}

function setColor(elem, color) {
    elem = typeof elem === 'string' ? getId(elem) : elem;
    if (!elem) {
        elementNotFound(elem);
        return;
    }
    elem.style.color = color;
}

function getColor(elem) {
    elem = typeof elem === 'string' ? getId(elem) : elem;
    if (!elem) {
        elementNotFound(elem);
        return undefined;
    }
    return elem.style.color;
}

function elementNotFound(element) {
    console.error('Element Not Found', element);
    return false;
}

// ####################################################
// SESSION TIMER
// ####################################################

function startSessionTimer() {
    sessionTime.style.display = 'inline';
    let callStartTime = Date.now();
    setInterval(function printTime() {
        const callElapsedTime = getTimeToString(Date.now() - callStartTime);
        sessionTime.innerText = callElapsedTime;
        document.querySelectorAll('.current-session-time').forEach((el) => {
            el.innerText = callElapsedTime;
        });
    }, 1000);
}

function getTimeToString(time) {
    let diffInHrs = time / 3600000;
    let hh = Math.floor(diffInHrs);
    let diffInMin = (diffInHrs - hh) * 60;
    let mm = Math.floor(diffInMin);
    let diffInSec = (diffInMin - mm) * 60;
    let ss = Math.floor(diffInSec);
    let formattedHH = hh.toString().padStart(2, '0');
    let formattedMM = mm.toString().padStart(2, '0');
    let formattedSS = ss.toString().padStart(2, '0');
    return `${formattedHH}:${formattedMM}:${formattedSS}`;
}

// ####################################################
// RECORDING TIMER
// ####################################################

function secondsToHms(d) {
    d = Number(d);
    let h = Math.floor(d / 3600);
    let m = Math.floor((d % 3600) / 60);
    let s = Math.floor((d % 3600) % 60);
    let hDisplay = h > 0 ? h + 'h' : '';
    let mDisplay = m > 0 ? m + 'm' : '';
    let sDisplay = s > 0 ? s + 's' : '';
    return hDisplay + ' ' + mDisplay + ' ' + sDisplay;
}

function startRecordingTimer(initialSeconds = 0) {
    recElapsedTime = initialSeconds;
    recTimer = setInterval(function printTime() {
        if (rc.isRecording() || rc.isServerRecording()) {
            recElapsedTime++;
            recordingStatus.innerText = secondsToHms(recElapsedTime);
            // The local tile may be created after a server-side recording was already running
            if (rc.isServerRecording()) rc.showRecordingIndicator();
            rc._getRecIndicators().forEach((el) => {
                el.innerHTML = '🔴 ' + (recordingStatus.innerText !== '0s' ? recordingStatus.innerText : 'REC');
            });
        }
    }, 1000);
}
function stopRecordingTimer() {
    clearInterval(recTimer);
    recordingStatus.innerText = '0s';
}

// Pure server-side recording: one room-wide recording, shown to everyone and managed by who may record
function canManageServerRecording() {
    // Same rule as the server: with host-only recording, only presenters manage it
    return !!BUTTONS.settings.tabRecording && (!hostOnlyRecording || isPresenter);
}

function refreshServerRecordingButtons(client = rc) {
    if (!client?.recording?.recServerSide) return;
    const active = client.isServerRecording();
    hide(pauseRecButton);
    hide(resumeRecButton);
    if (!canManageServerRecording()) {
        hide(startRecButton);
        hide(stopRecButton);
        return;
    }
    active ? hide(startRecButton) : show(startRecButton);
    active ? show(stopRecButton) : hide(stopRecButton);
}

function handleServerRecordingUi(client, active, elapsedSeconds = 0) {
    refreshServerRecordingButtons(client);
    if (!client.recording?.recServerSide) return;
    active ? show(recordingTime) : hide(recordingTime);
    recordingActionButton.querySelector('p').textContent = active ? 'Stop recording' : 'Start recording';
    recordingActionButton.classList.toggle('recording-active', active);
    stopRecordingTimer();
    if (active) startRecordingTimer(elapsedSeconds);
    isRecording = active;
    active ? client.showRecordingIndicator() : client.hideRecordingIndicator();
}

// ####################################################
// HTML BUTTONS
// ####################################################

function handleButtons() {
    // Lobby...
    document.getElementById('lobbyUsers').addEventListener('click', function (event) {
        switch (event.target.id) {
            case 'lobbyAcceptAllBtn':
                rc.lobbyAcceptAll();
                break;
            case 'lobbyRejectAllBtn':
                rc.lobbyRejectAll();
                break;
            default:
                break;
        }
    });
    bottomButtons.onmouseover = () => {
        isButtonsBarOver = true;
    };
    bottomButtons.onmouseout = () => {
        isButtonsBarOver = false;
    };
    exitButton.onclick = (e) => {
        if (e && e.shiftKey) return leaveRoom();
        // Hover opens the menu on desktop, so a click means "leave room"
        if (isDesktopDevice && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
            setExitMenuOpen(false);
            return leaveRoom();
        }
        toggleExitMenu();
    };
    if (exitLeaveBtn) exitLeaveBtn.onclick = handleExitLeave;
    if (exitLeaveAllBtn) exitLeaveAllBtn.onclick = handleExitLeaveForAll;
    document.addEventListener('click', handleExitMenuOutsideClick);
    setupExitMenuHover();

    shareButton.onclick = () => {
        toggleShareCard();
    };
    initShareCard();
    shareButton.onmouseenter = () => {
        if (isMobileDevice || !BUTTONS.popup.shareRoomQrOnHover) return;
        show(qrRoomPopupContainer);
    };
    shareButton.onmouseleave = () => {
        if (isMobileDevice || !BUTTONS.popup.shareRoomQrOnHover) return;
        hide(qrRoomPopupContainer);
    };
    hideMeButton.onclick = (e) => {
        if (isHideALLVideosActive) {
            return userLog('warning', 'To use this feature, please toggle video focus mode', 'top-end', 6000);
        }
        isHideMeActive = !isHideMeActive;
        rc.handleHideMe();
        hideClassElements('videoMenuBar');
    };
    settingsButton.onclick = () => {
        rc.toggleMySettings();
    };
    setupParticipantViewDropdown();
    mySettingsCloseBtn.onclick = () => {
        rc.toggleMySettings();
    };
    if (mySettingsNavToggleBtn) {
        mySettingsNavToggleBtn.onclick = () => {
            rc.toggleMobileSettingsNav();
        };
    }
    if (mySettingsNavBackdrop) {
        mySettingsNavBackdrop.onclick = () => {
            rc.closeMobileSettingsNav();
        };
    }
    initSettingsNav();
    myProfileAvatarUploadBtn.onclick = async () => {
        await updateMyPeerAvatarByUrl();
    };
    myProfileAvatarResetBtn.onclick = () => {
        resetMyPeerAvatarInMemory();
    };
    tabVideoDevicesBtn.onclick = (e) => {
        rc.openTab(e, 'tabVideoDevices');
    };
    tabVirtualBackgroundBtn.onclick = (e) => {
        rc.openTab(e, 'tabVirtualBackground');
    };
    tabVideoEffectsBtn.onclick = (e) => {
        rc.openTab(e, 'tabVideoEffects');
        mountVideoEffectsPanel();
        getVideoEffectsPanel()?.refreshSnapshot();
    };
    tabAudioDevicesBtn.onclick = (e) => {
        rc.openTab(e, 'tabAudioDevices');
    };
    tabRecordingBtn.onclick = (e) => {
        rc.openTab(e, 'tabRecording');
    };
    tabRoomBtn.onclick = (e) => {
        rc.openTab(e, 'tabRoom');
    };
    tabVideoShareBtn.onclick = (e) => {
        rc.openTab(e, 'tabVideoShare');
        rc.prefillShareMediaUrlFromClipboard();
    };
    tabRTMPStreamingBtn.onclick = (e) => {
        rc.getRTMP();
        rc.openTab(e, 'tabRTMPStreaming');
    };
    refreshVideoFiles.onclick = () => {
        rc.getRTMP();
        userLog('info', 'Refreshed video files', 'top-end');
    };
    tabAspectBtn.onclick = (e) => {
        rc.openTab(e, 'tabAspect');
    };
    tabNotificationsBtn.onclick = (e) => {
        rc.openTab(e, 'tabNotifications');
    };
    tabModeratorBtn.onclick = (e) => {
        rc.openTab(e, 'tabModerator');
    };
    tabProfileBtn.onclick = (e) => {
        rc.openTab(e, 'tabProfile');
    };
    tabSoundsBtn.onclick = (e) => {
        refreshSoundEventSwitches();
        rc.openTab(e, 'tabSounds');
    };
    tabShortcutsBtn.onclick = (e) => {
        rc.openTab(e, 'tabShortcuts');
    };
    tabNetworkBtn.onclick = (e) => {
        rc.openTab(e, 'tabNetwork');
    };
    tabStylingBtn.onclick = (e) => {
        rc.openTab(e, 'tabStyling');
    };
    tabLanguagesBtn.onclick = (e) => {
        rc.openTab(e, 'tabLanguages');
    };
    notifyEmailCleanBtn.onclick = () => {
        rc.cleanNotifications();
        rc.saveNotifications(false);
    };
    saveNotificationsBtn.onclick = () => {
        rc.saveNotifications();
    };
    tabVideoAIBtn.onclick = (e) => {
        rc.openTab(e, 'tabVideoAI');
        rc.loadVideoAIProviderData();
    };
    avatarVideoAIStart.onclick = async (e) => {
        rc.stopSession();
        await rc.handleVideoAI();
        if (VideoAI.active && rc.getId('videoAIContainer')) {
            rc.toggleMySettings();
        }
    };
    avatarProvider.onchange = (e) => {
        VideoAI.provider = e.target.value;
        rc.loadVideoAIProviderData();
    };
    avatarQuality.selectedIndex = 1;
    avatarQuality.onchange = (e) => {
        VideoAI.quality = e.target.value;
    };
    speakerTestBtn.onclick = () => {
        playSpeaker(speakerSelect?.value, 'speaker');
    };
    copyRoomUrlBtn.onclick = () => {
        navigator.share ? shareRoomInvite() : copyRoomURL();
    };
    roomSendEmail.onclick = () => {
        shareRoomByEmail();
    };
    chatButton.onclick = () => {
        rc.toggleChat();
    };
    participantsButton.onclick = async () => {
        rc.toggleParticipants();
    };
    participantsInviteBtn.onclick = () => {
        shareRoom(true);
    };
    participantsCopyInviteLinkBtn.onclick = () => {
        copyRoomURL();
    };
    participantsEmailInviteBtn.onclick = () => {
        shareRoomByEmail();
    };
    // Voice Commands
    speechRecButton.onclick = () => {
        if (recognition) {
            isSpeechRecRunning ? stopSpeech() : startSpeech();
        }
    };
    // Polls
    pollButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('polls')) return;
        rc.togglePoll();
    };
    pollMaxButton.onclick = () => {
        rc.pollMaximize();
    };
    pollMinButton.onclick = () => {
        rc.pollMinimize();
    };
    pollCloseBtn.onclick = () => {
        rc.togglePoll();
    };
    pollTogglePin.onclick = () => {
        rc.togglePollPin();
    };
    pollSaveButton.onclick = () => {
        rc.pollSaveResults();
    };
    pollAddOptionBtn.onclick = () => {
        rc.pollAddOptions();
    };
    pollDelOptionBtn.onclick = () => {
        rc.pollDeleteOptions();
    };
    pollCreateForm.onsubmit = (e) => {
        rc.pollCreateNewForm(e);
    };
    // Quizzes (Quiz tab of the polls panel)
    rc.initQuizzes();
    rc.setPollTab('polls');
    const pollTabs = [getId('pollTabPolls'), getId('pollTabQuiz')];
    pollTabs[0].onclick = () => rc.setPollTab('polls');
    pollTabs[1].onclick = () => rc.setPollTab('quiz');
    pollTabs.forEach((tab) => {
        tab.onkeydown = (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            rc.setPollTab(rc.pollActiveTab === 'quiz' ? 'polls' : 'quiz');
            pollTabs[rc.pollActiveTab === 'quiz' ? 1 : 0].focus();
        };
    });
    getId('quizNewBtn').onclick = () => rc.newQuiz();
    getId('quizEmptyNewBtn').onclick = () => rc.newQuiz();
    // Breakout Rooms
    breakoutRoomButton.onclick = () => {
        toggleBreakoutPanel();
    };
    breakoutReturnBtn.onclick = () => {
        returnToMainRoom();
    };
    breakoutHelpBtn.onclick = () => {
        askBreakoutHelp();
    };
    breakoutPanelCloseBtn.onclick = () => {
        toggleBreakoutPanel();
    };
    breakoutAddRoomBtn.onclick = () => {
        addBreakoutRoom();
    };
    breakoutRefreshBtn.onclick = () => {
        refreshBreakoutPanel();
    };
    breakoutTogglePin.onclick = () => {
        rc.toggleBreakoutPin();
    };
    breakoutMaxButton.onclick = () => {
        rc.breakoutMaximize();
    };
    breakoutMinButton.onclick = () => {
        rc.breakoutMinimize();
    };
    breakoutLaunchBtn.onclick = () => {
        launchBreakoutRooms();
    };
    breakoutDeleteAllBtn.onclick = () => {
        deleteAllBreakoutRooms();
    };
    breakoutBroadcastAllBtn.onclick = () => {
        broadcastToBreakoutRooms();
    };
    breakoutBroadcastInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') broadcastToBreakoutRooms();
    });
    breakoutEndAllBtn.onclick = () => {
        endAllBreakoutSessions();
    };
    breakoutAutoAssignBtn.onclick = () => {
        autoAssignBreakoutRooms();
    };
    breakoutParticipantSearch.addEventListener('input', () => {
        filterBreakoutParticipants();
    });
    editorButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('editor')) return;
        // Hidden behind the whiteboard: bring it back to the stage instead of closing it
        rc.parkedStagePanel === editorRoom ? rc.toggleEditorPin() : rc.toggleEditor();
        if (isPresenter && !rc.editorIsLocked()) {
            rc.editorSendAction('open');
        }
    };
    editorCloseBtn.onclick = () => {
        rc.toggleEditor();
        if (isPresenter && !rc.editorIsLocked()) {
            rc.editorSendAction('close');
        }
    };
    editorRoom__pin.onclick = () => {
        rc.toggleEditorPin();
    };
    editorLockBtn.onclick = () => {
        rc.toggleLockUnlockEditor();
    };
    editorUnlockBtn.onclick = () => {
        rc.toggleLockUnlockEditor();
    };
    editorCollabBtn.onclick = () => {
        rc.toggleEditorPrivate();
    };
    editorPrivateBtn.onclick = () => {
        rc.toggleEditorPrivate();
    };
    editorCleanBtn.onclick = () => {
        rc.editorClean();
    };
    editorCopyBtn.onclick = () => {
        rc.editorCopy();
    };
    editorSaveBtn.onclick = () => {
        rc.editorSave();
    };
    editorUndoBtn.onclick = () => {
        rc.editorUndo();
    };
    editorRedoBtn.onclick = () => {
        rc.editorRedo();
    };
    transcriptionButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('transcription')) return;
        transcription.toggle();
    };
    transcriptionCloseBtn.onclick = () => {
        transcription.toggle();
    };
    transcriptionTogglePinBtn.onclick = () => {
        transcription.togglePinUnpin();
    };
    transcriptionMaxBtn.onclick = () => {
        transcription.maximize();
    };
    transcriptionMinBtn.onclick = () => {
        transcription.minimize();
    };
    transcriptionAllBtn.onclick = () => {
        transcription.startAll();
    };
    transcriptionGhostBtn.onclick = () => {
        transcription.toggleBg();
    };
    transcriptionSaveBtn.onclick = () => {
        transcription.save();
    };
    transcriptionCleanBtn.onclick = () => {
        transcription.delete();
    };
    chatHideParticipantsList.onclick = (e) => {
        rc.toggleShowParticipants(true);
    };
    chatShowParticipantsListBtn.onclick = (e) => {
        rc.toggleShowParticipants(true);
    };
    chatBackBtn.onclick = () => {
        rc.chatBack();
    };
    chatShareRoomBtn.onclick = (e) => {
        // On small screens the chat panel covers the card: close it first
        const chatRect = getId('chatRoom')?.getBoundingClientRect();
        if (chatRect && chatRect.left < 400) rc.toggleChat();
        showShareCard();
    };
    chatGhostButton.onclick = (e) => {
        rc.chatToggleBg();
    };
    chatCleanButton.onclick = () => {
        rc.chatClean();
    };
    chatSaveButton.onclick = () => {
        rc.chatSave();
    };
    chatCloseButton.onclick = () => {
        rc.toggleChat();
    };
    chatTogglePin.onclick = () => {
        rc.toggleChatPin();
    };
    chatMaxButton.onclick = () => {
        rc.chatMaximize();
    };
    chatMinButton.onclick = () => {
        rc.chatMinimize();
    };
    chatCleanTextButton.onclick = () => {
        isChatPasteTxt = false;
        rc.cleanMessage();
        if (!isMobileDevice) chatMessage.focus();
    };
    chatPasteButton.onclick = () => {
        rc.pasteMessage();
    };
    chatSendButton.onclick = () => {
        rc.sendMessage();
    };
    chatEmojiButton.onclick = (event) => {
        if (!isMobileDevice && event.detail > 0) {
            // Mouse: hover already opens the picker, the click pins it against mouseleave (click again to close)
            if (rc.isChatEmojiLocked) {
                rc.setChatEmojiOpen(false);
            } else {
                rc.setChatEmojiOpen(true);
                rc.setChatEmojiLocked(true);
            }
            return;
        }
        rc.toggleChatEmoji();
    };
    chatMarkdownButton.onclick = () => {
        isChatMarkdownOn = !isChatMarkdownOn;
        chatMarkdownButton.classList.toggle('is-active', isChatMarkdownOn);
        chatMarkdownButton.setAttribute('aria-pressed', String(isChatMarkdownOn));
    };
    chatSpeechStartButton.onclick = () => {
        startSpeech();
    };
    chatSpeechStopButton.onclick = () => {
        stopSpeech();
    };
    chatStopSpeakingButton.onclick = () => {
        rc.stopSpeaking();
    };
    transcriptionSpeechStart.onclick = () => {
        transcription.start(true);
    };
    transcriptionSpeechStop.onclick = () => {
        transcription.stop();
    };
    fullScreenButton.onclick = () => {
        rc.toggleRoomFullScreen();
    };
    if (isMobileDevice) {
        recordingTypeSelect.value = 'camera';
        recordingScreenOption.disabled = true;
    }
    recordingActionButton.onclick = () => {
        isRecording ? stopRecButton.click() : startRecButton.click();
    };
    startRecButton.onclick = () => {
        // Hidden, but voice commands still get here
        if (!canManageServerRecording()) return userLog('warning', 'Recording is not allowed', 'top-end');
        rc.startRecording();
    };
    stopRecButton.onclick = () => {
        rc.stopRecording();
    };
    pauseRecButton.onclick = () => {
        rc.pauseRecording();
    };
    resumeRecButton.onclick = () => {
        rc.resumeRecording();
    };
    swapCameraButton.onclick = () => {
        if (isHideMeActive) rc.handleHideMe();
        rc.closeThenProduce(RoomClient.mediaType.video, null, true);
    };
    raiseHandButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('hand')) return;
        rc.updatePeerInfo(peer_name, socket.id, 'hand', true);
        hideClassElements('videoMenuBar');
    };
    lowerHandButton.onclick = () => {
        rc.updatePeerInfo(peer_name, socket.id, 'hand', false);
    };
    startAudioButton.onclick = async () => {
        if (rc.isAudioLockedByModerator()) {
            return userLog('warning', 'The moderator does not allow you to unmute', 'top-end', 6000);
        }
        if (isPushToTalkActive) return;
        if (isMediaUnavailable('audio')) return showMediaUnavailable('audio');
        setAudioButtonsDisabled(true);
        if (!isEnumerateAudioDevices) await initEnumerateAudioDevices();

        const producerExist = rc.producerExist(RoomClient.mediaType.audio);
        console.log('START AUDIO producerExist --->', producerExist);

        producerExist
            ? await rc.resumeProducer(RoomClient.mediaType.audio)
            : await rc.produce(RoomClient.mediaType.audio, microphoneSelect.value);

        rc.updatePeerInfo(peer_name, socket.id, 'audio', true);
    };
    stopAudioButton.onclick = async () => {
        if (isPushToTalkActive) return;
        setAudioButtonsDisabled(true);

        const producerExist = rc.producerExist(RoomClient.mediaType.audio);
        console.log('STOP AUDIO producerExist --->', producerExist);

        await rc.muteMicrophone();

        rc.updatePeerInfo(peer_name, socket.id, 'audio', false);
    };

    [startAudioButton, stopAudioButton].forEach((button) => {
        button.addEventListener('pointerdown', (e) => {
            if (!isPushToTalkActive) return;
            button.setPointerCapture(e.pointerId);
            setPushToTalkPressed(true);
        });
        button.addEventListener('pointerup', () => setPushToTalkPressed(false));
        button.addEventListener('pointercancel', () => setPushToTalkPressed(false));
    });

    startVideoButton.onclick = async () => {
        if (rc.isVideoLockedByModerator()) {
            return userLog('warning', 'The moderator does not allow you to unhide', 'top-end', 6000);
        }
        if (isMediaUnavailable('video')) return showMediaUnavailable('video');
        setVideoButtonsDisabled(true);
        if (!isEnumerateVideoDevices) {
            await initEnumerateVideoDevices();
            showVirtualBackgroundTab();
            showVideoEffectsTab();
        }
        await rc.produce(RoomClient.mediaType.video, videoSelect.value);
        // await rc.resumeProducer(RoomClient.mediaType.video);
    };
    stopVideoButton.onclick = () => {
        setVideoButtonsDisabled(true);
        rc.closeProducer(RoomClient.mediaType.video);
        // await rc.pauseProducer(RoomClient.mediaType.video);
    };
    startScreenButton.onclick = async () => {
        if (rc.isGuestFeatureOff('screen')) {
            return userLog('warning', 'The moderator does not allow you to share the screen', 'top-end', 6000);
        }
        await rc.produce(RoomClient.mediaType.screen);
    };
    stopScreenButton.onclick = () => {
        rc.closeProducer(RoomClient.mediaType.screen);
    };
    copyRtmpUrlButton.onclick = () => {
        rc.copyRTMPUrl(rtmpLiveUrl.value);
    };
    startRtmpButton.onclick = () => {
        if (rc.selectedRtmpFilename == '') {
            userLog('warning', 'Please select the Video file to stream', 'top-end', 6000);
            return;
        }
        rc.startRTMP();
    };
    stopRtmpButton.onclick = () => {
        rc.stopRTMP();
    };
    streamerRtmpButton.onclick = () => {
        rc.openRTMPStreamer();
    };
    startRtmpURLButton.onclick = () => {
        rc.startRTMPfromURL(rtmpStreamURL.value);
    };
    stopRtmpURLButton.onclick = () => {
        rc.stopRTMPfromURL();
    };
    rtmpStopAllButton.onclick = () => {
        if (rtmpLiveMode === 'file') rc.stopRTMP();
        else if (rtmpLiveMode === 'url') rc.stopRTMPfromURL();
    };
    activeRoomsButton.onclick = () => {
        rc.showActiveRooms();
    };
    fileShareButton.onclick = () => {
        rc.selectFileToShare(socket.id, true);
    };
    shareMediaExtraButton.onclick = () => {
        rc.shareVideo('all');
    };
    fileShareExtraButton.onclick = () => {
        fileShareButton.click();
    };
    openNetworkSettingsButton.onclick = () => {
        if (!rc.isMySettingsOpen) {
            rc.toggleMySettings();
        }
        rc.openTab({ currentTarget: tabNetworkBtn }, 'tabNetwork');
    };
    fileShareChatButton.onclick = () => {
        rc.chatPeerId === 'all' ? fileShareButton.click() : rc.selectFileToShare(rc.chatPeerId, false, rc.chatPeerName);
    };
    videoShareButton.onclick = () => {
        rc.shareVideoFromSettings();
    };
    shareMediaFileButton.onclick = () => {
        rc.selectLocalMediaFile();
    };
    if (!rc.isLocalFileShareSupported()) hide(shareMediaFileCard);
    shareMediaUrlInput.onkeyup = (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            rc.shareVideoFromSettings();
        }
    };
    videoCloseBtn.onclick = () => {
        if (rc.isShareMediaViewer()) return;
        if (rc.isGuestFeatureOff('media')) {
            return userLog('warning', 'The moderator does not allow you close this media', 'top-end', 6000);
        }
        if (!rc.canControlShareMedia()) return rc.warnShareMediaLocked();
        rc.closeVideo(true);
    };
    sendAbortBtn.onclick = () => {
        rc.abortFileTransfer();
    };
    receiveAbortBtn.onclick = () => {
        rc.abortReceiveFileTransfer();
    };
    receiveHideBtn.onclick = () => {
        rc.hideFileTransfer();
    };
    whiteboardButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('whiteboard')) return;
        // Hidden behind the editor: bring it back to the stage instead of closing it
        rc.parkedStagePanel === whiteboard ? pinWhiteboard() : toggleWhiteboard();
    };
    documentPiPButton.onclick = () => {
        rc.toggleDocumentPIP();
    };
    snapshotRoomButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('snapshot')) return;
        rc.snapshotRoom();
    };
    whiteboardPencilBtn.onclick = () => {
        whiteboardResetAllMode();
        whiteboardIsPencilMode(true);
    };
    whiteboardVanishingBtn.onclick = () => {
        whiteboardResetAllMode();
        whiteboardIsVanishingMode(true);
    };
    whiteboardObjectBtn.onclick = () => {
        whiteboardResetAllMode();
        whiteboardIsObjectMode(true);
    };
    whiteboardUndoBtn.onclick = () => {
        whiteboardAction(getWhiteboardAction('undo'));
    };
    whiteboardRedoBtn.onclick = () => {
        whiteboardAction(getWhiteboardAction('redo'));
    };
    whiteboardSaveBtn.onclick = () => {
        wbCanvasSaveImg();
    };
    whiteboardImgFileBtn.onclick = () => {
        whiteboardAddObj('imgFile');
    };
    whiteboardPdfFileBtn.onclick = () => {
        whiteboardAddObj('pdfFile');
    };
    whiteboardImgUrlBtn.onclick = () => {
        whiteboardAddObj('imgUrl');
    };
    whiteboardTextBtn.onclick = () => {
        whiteboardAddObj('text');
    };
    whiteboardStickyNoteBtn.onclick = () => {
        whiteboardAddObj('stickyNote');
    };
    whiteboardLineBtn.onclick = () => {
        whiteboardAddObj('line');
    };
    whiteboardArrowBtn.onclick = () => {
        whiteboardAddObj('arrow');
    };
    whiteboardRectBtn.onclick = () => {
        whiteboardAddObj('rect');
    };
    whiteboardDiamondBtn.onclick = () => {
        whiteboardAddObj('diamond');
    };
    whiteboardTriangleBtn.onclick = () => {
        whiteboardAddObj('triangle');
    };
    whiteboardCircleBtn.onclick = () => {
        whiteboardAddObj('circle');
    };
    whiteboardFrameBtn.onclick = () => {
        whiteboardAddObj('frame');
    };
    whiteboardGroupBtn.onclick = () => {
        whiteboardGroupSelection();
    };
    whiteboardUngroupBtn.onclick = () => {
        whiteboardUngroupSelection();
    };
    whiteboardEraserBtn.onclick = () => {
        whiteboardResetAllMode();
        whiteboardIsEraserMode(true);
    };
    whiteboardCleanBtn.onclick = () => {
        confirmClearBoard();
    };
    // Switching something on or off keeps the menu open, also when clicking its label
    document.querySelectorAll('.menu-switch-row').forEach((row) => {
        row.onclick = (event) => event.stopPropagation();
    });
    whiteboardParticipantNamesSwitch.onchange = (event) => {
        if (!isPresenter) return setWhiteboardParticipantNames(wbShowParticipantNames);
        const status = event.currentTarget.checked;
        setWhiteboardParticipantNames(status);
        whiteboardAction({ ...getWhiteboardAction('participantNames'), status });
        rc.userLog(status ? 'success' : 'info', `Participants names ${status ? 'ON' : 'OFF'}`, 'top-end', 1800);
    };
    whiteboardShortcutsBtn.onclick = () => {
        showWhiteboardShortcuts();
    };
    whiteboardCloseBtn.onclick = () => {
        whiteboardAction(getWhiteboardAction('close'));
    };
    whiteboardLockBtn.onclick = () => {
        toggleLockUnlockWhiteboard();
    };
    whiteboardUnlockBtn.onclick = () => {
        toggleLockUnlockWhiteboard();
    };
    document.querySelectorAll('[data-panel-action-target]').forEach((button) => {
        button.onclick = () => {
            document.getElementById(button.dataset.panelActionTarget)?.click();
        };
    });
    participantsSaveBtn.onclick = () => {
        saveRoomPeers();
    };
    participantsUnreadMessagesBtn.onclick = () => {
        rc.toggleUnreadMsg();
    };
    participantsRaiseHandBtn.onclick = () => {
        rc.toggleRaiseHands();
    };
    participantsWithAIBtn.onclick = () => {
        toggleParticipantsAIFilter('with');
    };
    participantsWithoutAIBtn.onclick = () => {
        toggleParticipantsAIFilter('without');
    };
    participantsHiddenViewBtn.onclick = () => {
        toggleHiddenParticipantsFilter();
    };
    participantsHiddenShowAllBtn.onclick = () => {
        showAllHiddenParticipants();
    };
    searchParticipantsFromList.onkeyup = () => {
        rc.searchPeer();
    };
    lockRoomButton.onclick = () => {
        rc.roomAction('lock');
    };
    unlockRoomButton.onclick = () => {
        rc.roomAction('unlock');
    };
    joinLockButton.onclick = () => {
        confirmJoinLock(true);
    };
    joinUnlockButton.onclick = () => {
        confirmJoinLock(false);
    };
    aboutButton.onclick = () => {
        showAbout();
    };
    restartICEButton.onclick = async () => {
        await rc.restartIce();
    };
}

// ####################################################
// HANDLE INIT USER
// ####################################################

function setButtonsInit() {
    if (!isMobileDevice) {
        setTippy('initAudioButton', 'Toggle the audio', 'top');
        setTippy('initVideoButton', 'Toggle the video', 'top');
        setTippy('initStartScreenButton', 'Toggle screen sharing', 'top');
        setTippy('initStopScreenButton', 'Toggle screen sharing', 'top');
        setTippy('initVideoMirrorButton', 'Toggle video mirror', 'top');
        setTippy('initVirtualBackgroundButton', 'Set Virtual Background or Blur', 'top');
        setTippy('initVideoEffectsButton', 'Visual effects', 'top');
        setTippy('initUsernameEmojiButton', 'Toggle username emoji', 'top');
        setTippy('initExitButton', 'Leave meeting', 'top');
    }
    if (!isAudioAllowed && !isMediaUnavailable('audio')) hide(initAudioButton);
    if (!isVideoAllowed && !isMediaUnavailable('video')) hide(initVideoButton);
    if ((!isAudioAllowed && !isVideoAllowed) || isMobileDevice) hide(initVideoAudioRefreshButton);
}

function handleSelectsInit() {
    // devices init options
    initVideoSelect.onchange = async () => {
        await changeCamera(initVideoSelect.value);
        if (!isEnumerateVideoDevices) return;
        videoSelect.selectedIndex = initVideoSelect.selectedIndex;
        refreshLsDevices();
    };
    initMicrophoneSelect.onchange = () => {
        microphoneSelect.selectedIndex = initMicrophoneSelect.selectedIndex;
        refreshLsDevices();
    };
    initSpeakerSelect.onchange = () => {
        speakerSelect.selectedIndex = initSpeakerSelect.selectedIndex;
        refreshLsDevices();
    };
}

async function setSelectsInit() {
    if (localStorageDevices) {
        console.log('04.0 ----> Get Local Storage Devices before', localStorageDevices);
        // Enumeration selected the device that actually opened
        const openedMicrophone = microphoneSelect.value;
        const openedVideo = videoSelect.value;
        //
        const initMicrophoneExist = selectOptionByValueExist(initMicrophoneSelect, localStorageDevices.audio.select);
        const initSpeakerExist = selectOptionByValueExist(initSpeakerSelect, localStorageDevices.speaker.select);
        const initVideoExist = selectOptionByValueExist(initVideoSelect, localStorageDevices.video.select);
        //
        const microphoneExist = selectOptionByValueExist(microphoneSelect, localStorageDevices.audio.select);
        const speakerExist = selectOptionByValueExist(speakerSelect, localStorageDevices.speaker.select);
        const videoExist = selectOptionByValueExist(videoSelect, localStorageDevices.video.select);

        console.log('Check for audio changes', {
            previous: localStorageDevices.audio.select,
            current: microphoneSelect.value,
        });

        if (!initMicrophoneExist || !microphoneExist) {
            // Enumeration may have selected a working fallback because the default device was busy.
            console.log('04.1 ----> Keep enumerated microphone');
            refreshLsDevices();
        }

        console.log('Check for speaker changes', {
            previous: localStorageDevices.speaker.select,
            current: speakerSelect.value,
        });

        if (!initSpeakerExist || !speakerExist) {
            console.log('04.2 ----> Speaker devices seems changed, use default index 0');
            initSpeakerSelect.selectedIndex = 0;
            speakerSelect.selectedIndex = 0;
            refreshLsDevices();
        }

        console.log('Check for video changes', {
            previous: localStorageDevices.video.select,
            current: videoSelect.value,
        });

        if (!initVideoExist || !videoExist) {
            console.log('04.3 ----> Keep enumerated camera');
            refreshLsDevices();
        }

        // A saved device that is busy stays the preference (it is tried first next time), but the working one is used now
        if (initMicrophoneExist && microphoneExist && unusableSavedDevices.audio && openedMicrophone) {
            console.log('04.3.1 ----> Saved microphone not usable, keep the working one', openedMicrophone);
            restoreSelectValue(initMicrophoneSelect, openedMicrophone);
            restoreSelectValue(microphoneSelect, openedMicrophone);
        }
        if (initVideoExist && videoExist && unusableSavedDevices.video && openedVideo) {
            console.log('04.3.2 ----> Saved camera not usable, keep the working one', openedVideo);
            restoreSelectValue(initVideoSelect, openedVideo);
            restoreSelectValue(videoSelect, openedVideo);
        }

        //
        console.log('04.4 ----> Get Local Storage Devices after', lS.getLocalStorageDevices());
    }
    // The lobby preview camera is only needed when the lobby is shown
    if (initVideoSelect.value && !isDirectJoin) await changeCamera(initVideoSelect.value);
}

function selectOptionByValueExist(selectElement, value) {
    let foundValue = false;
    for (let i = 0; i < selectElement.options.length; i++) {
        if (selectElement.options[i].value === value) {
            selectElement.selectedIndex = i;
            foundValue = true;
            break;
        }
    }
    return foundValue;
}

function refreshLsDevices() {
    lS.setLocalStorageDevices(lS.MEDIA_TYPE.video, videoSelect.selectedIndex, videoSelect.value);
    lS.setLocalStorageDevices(lS.MEDIA_TYPE.audio, microphoneSelect.selectedIndex, microphoneSelect.value);
    lS.setLocalStorageDevices(lS.MEDIA_TYPE.speaker, speakerSelect.selectedIndex, speakerSelect.value);
}

async function changeCamera(deviceId) {
    // An active pre-join screen share owns initStream: never stop or replace it with the camera
    if (joinRoomWithScreen) return;
    initVideoOffShow(false);
    if (initStream) {
        await stopTracks(initStream);
        elemDisplay('initVideo', true);
        elemDisplay('initVideoLoader', true, 'flex');
        initVideoContainerShow();
    }
    const videoConstraints = {
        audio: false,
        video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            deviceId: { exact: deviceId },
            aspectRatio: 1.777,
        },
    };
    await navigator.mediaDevices
        .getUserMedia(videoConstraints)
        .then(async (camStream) => {
            // Screen sharing started while the camera was still opening (slow on mobile)
            if (joinRoomWithScreen) return stopTracks(camStream);
            initStream = camStream;
            setInitVideoStream(camStream);
            console.log(
                '04.5 ----> Success attached init cam video stream',
                initStream.getVideoTracks()[0].getSettings()
            );
            checkInitConfig();
            camera = detectCameraFacingMode(camStream);
            handleCameraMirror(initVideo);
            elemDisplay('initVideoLoader', false);
            isInitVideoLoaded = true;
        })
        .catch((error) => {
            console.error('[Error] changeCamera', error);
            if (joinRoomWithScreen) return;
            // The camera can become unavailable between enumeration and preview. Allow joining or retrying.
            mediaErrors.video = error?.name || 'Error';
            isVideoAllowed = false;
            isEnumerateVideoDevices = false;
            isInitVideoLoaded = true;
            initVideoSelect.disabled = true;
            hide(initVideoSelect);
            elemDisplay('initVideo', false);
            elemDisplay('initVideoLoader', false);
            initVideoOffShow();
            updateMediaUnavailableUI();
        });

    if (isVideoAllowed) {
        await loadVirtualBackgroundSettings().catch((error) => {
            console.warn('Unable to restore the virtual background', error);
        });
    }
}

function detectCameraFacingMode(stream) {
    if (!stream || !stream.getVideoTracks().length) {
        console.warn("No video track found in the stream. Defaulting to 'user'.");
        return 'user';
    }
    const videoTrack = stream.getVideoTracks()[0];
    const settings = videoTrack.getSettings();
    const capabilities = videoTrack.getCapabilities?.() || {};
    const facingMode = settings.facingMode || capabilities.facingMode?.[0] || 'user';
    return facingMode === 'environment' ? 'environment' : 'user';
}

// ####################################################
// HANDLE MEDIA ERROR
// ####################################################

function handleMediaError(mediaType, err, redirectURL = false) {
    sound('alert');

    let errMessage = err;
    let getUserMediaError = true;

    switch (err.name) {
        case 'NotFoundError':
        case 'DevicesNotFoundError':
            errMessage = 'Required track is missing';
            break;
        case 'NotReadableError':
        case 'TrackStartError':
            errMessage = 'Already in use';
            break;
        case 'OverconstrainedError':
        case 'ConstraintNotSatisfiedError':
            errMessage = 'Constraints cannot be satisfied by available devices';
            if (videoQuality.selectedIndex != 0) {
                videoQuality.selectedIndex = rc.videoQualitySelectedIndex;
            }
            break;
        case 'NotAllowedError':
        case 'PermissionDeniedError':
            errMessage = 'Permission denied in browser';
            break;
        case 'TypeError':
            errMessage = 'Empty constraints object';
            break;
        default:
            getUserMediaError = false;
            break;
    }

    if (mediaType === 'screenType' && err.name === 'NotAllowedError') {
        console.warn('User cancelled the screen sharing prompt');
        return;
    }

    let html = `
    <ul style="text-align: left">
        <li>Media type: ${mediaType}</li>
        <li>Error name: ${err.name}</li>
        <li>
            <p>Error message:</p>
            <p style="color: red">${errMessage}</p>
        </li>`;

    if (getUserMediaError) {
        html += `
        <li>Common: <a href="https://blog.addpipe.com/common-getusermedia-errors" target="_blank">getUserMedia errors</a></li>`;
    }
    html += `
        </ul>
    `;

    if (isPrejoinDialogVisible()) {
        userLog('error', `Access denied for ${mediaType}: ${errMessage}`, 'top-end', 6000);
    } else {
        popupHtmlMessage(null, image.forbidden, 'Access denied', html, 'center', redirectURL);
    }

    const errorOutput = getUserMediaError
        ? `Access denied for ${mediaType} device [${err.name}]: ${errMessage} check the common getUserMedia errors: https://blog.addpipe.com/common-getusermedia-errors/`
        : `${err.message}`;

    throw new Error(errorOutput);
}

function isPrejoinDialogVisible() {
    if (!Swal.isVisible?.()) return false;
    const popup = Swal.getPopup?.();
    return !!popup && !!popup.querySelector('#usernameInput');
}

function popupHtmlMessage(icon, imageUrl, title, html, position, redirectURL = false, reloadPage = false) {
    Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        background: swalBackground,
        position: position,
        icon: icon,
        imageUrl: imageUrl,
        title: title,
        html: html,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            if (redirectURL) {
                return openURL(redirectURL);
            }
            if (reloadPage) {
                location.href = location.href;
            }
        }
    });
}

async function toggleScreenSharing() {
    if (initStream) {
        await stopTracks(initStream);
        stopInitVideoEffects();
        elemDisplay('initVideo', true);
        elemDisplay('initVideoLoader', true, 'flex');
        initVideoContainerShow();
    }
    joinRoomWithScreen = !joinRoomWithScreen;
    if (joinRoomWithScreen) {
        initVideoOffShow(false);
        elemDisplay('initVideo', true);
        initVideoContainerShow();
        const defaultFrameRate = { ideal: 30 };
        const selectedValue = getId('videoFps').options[localStorageSettings.screen_fps].value;
        const customFrameRate = parseInt(selectedValue, 10);
        const frameRate = selectedValue == 'max' ? defaultFrameRate : customFrameRate;
        await navigator.mediaDevices
            .getDisplayMedia({ audio: true, video: { frameRate: frameRate } })
            .then((screenStream) => {
                if (initVideo.classList.contains('mirror')) {
                    initVideo.classList.toggle('mirror');
                }
                initVideo.srcObject = screenStream;
                initStream = screenStream;
                isInitVideoLoaded = true;
                // Ended from the browser/OS (e.g. mobile system UI) before joining: go back to the camera
                screenStream.getVideoTracks()[0]?.addEventListener(
                    'ended',
                    () => {
                        if (!rc && joinRoomWithScreen && initStream === screenStream) toggleScreenSharing();
                    },
                    { once: true }
                );
                console.log('04.6 ----> Success attached init screen video stream', initStream);
                elemDisplay('initVideoLoader', false);
                show(initStopScreenButton);
                hide(initStartScreenButton);
                disable(initVideoSelect, true);
                disable(initVideoButton, true);
                disable(initVideoAudioRefreshButton, true);
                disable(initVirtualBackgroundButton, true);
                disable(initVideoEffectsButton, true);
                hideInitVideoEffects();
            })
            .catch((error) => {
                console.error('[Error] toggleScreenSharing', error);
                joinRoomWithScreen = false;
                return checkInitVideo(isVideoAllowed);
            });
    } else {
        checkInitVideo(isVideoAllowed);
        hide(initStopScreenButton);
        show(initStartScreenButton);
        disable(initVideoSelect, false);
        disable(initVideoButton, false);
        disable(initVideoAudioRefreshButton, false);
        disable(initVirtualBackgroundButton, false);
        disable(initVideoEffectsButton, false);
    }
}

function handleCameraMirror(video) {
    // Keep rear camera unmirrored and apply current session preference to front camera only.
    if (camera === 'environment') {
        video.classList.remove('mirror');
        return;
    }

    video.classList.toggle('mirror', !!sessionVideoMirror);
}

function setupParticipantViewDropdown() {
    let isSelectingParticipantView = false;

    participantViewButton.addEventListener('hide.bs.dropdown', (e) => {
        // Layout changes can trigger pin/unpin clicks outside this dropdown.
        if (isSelectingParticipantView) e.preventDefault();
    });

    participantViewMenu.onclick = (e) => {
        e.stopPropagation();
        const camLayoutButton = e.target.closest('[data-screen-cam-layout]');
        if (camLayoutButton) {
            rc.sound('click');
            setScreenCameraLayout(camLayoutButton.dataset.screenCamLayout);
            return;
        }
        const viewButton = e.target.closest('[data-participant-view]');
        if (!viewButton) return;
        isSelectingParticipantView = true;
        try {
            setParticipantViewMode(viewButton.dataset.participantView);
        } finally {
            isSelectingParticipantView = false;
        }
    };
}

function updateParticipantViewButtonVisibility() {
    !isBroadcastingEnabled && !conferenceProfile.lockView
        ? show(participantViewDropdown)
        : hide(participantViewDropdown);
}

// Phones only get the stacked layouts: side-by-side and Livestream views don't fit a portrait screen
const MOBILE_PARTICIPANT_VIEW_MODES = ['grid', 'speaker-top', 'speaker-bottom', 'speaker-1:1'];

/**
 * Show the selected option's layout icon (option data-icon -> pv-icon-<name>) next to a .select-with-icon select
 * @param {HTMLSelectElement} select
 */
function updateSelectValueIcon(select) {
    const icon = select?.parentElement?.querySelector(':scope > .select-value-icon');
    if (!icon) return;
    const name = select.selectedOptions[0]?.dataset.icon;
    icon.className = `pv-icon select-value-icon${name ? ` pv-icon-${name}` : ''}`;
}

function removeUnsupportedMobileParticipantViews() {
    participantViewMode.querySelectorAll('option').forEach((option) => {
        if (!MOBILE_PARTICIPANT_VIEW_MODES.includes(option.value)) option.remove();
    });
    document.querySelectorAll('#participantViewMenu [data-participant-view]').forEach((button) => {
        if (!MOBILE_PARTICIPANT_VIEW_MODES.includes(button.dataset.participantView)) button.remove();
    });
}

function setParticipantViewMode(requestedMode, persist = true, notify = true) {
    // User-initiated change: play one click for every view, silencing the incidental pin/unpin clicks
    if (!notify) return applyParticipantViewMode(requestedMode, persist, notify);
    rc.sound('click');
    // The user picked a view: the server default view no longer applies to them
    localStorageSettings.participant_view_user_set = true;
    const wasPinSoundMuted = rc.isPinSoundMuted;
    rc.isPinSoundMuted = true;
    try {
        applyParticipantViewMode(requestedMode, persist, notify);
    } finally {
        rc.isPinSoundMuted = wasPinSoundMuted;
    }
}

function applyParticipantViewMode(requestedMode, persist, notify) {
    const supportedModes = new Set([
        'grid',
        'speaker-top',
        'speaker-bottom',
        'speaker-left',
        'speaker-right',
        'speaker-1:1',
        'livestream',
    ]);
    const migratedMode = requestedMode === 'default' ? 'grid' : requestedMode;
    let mode = supportedModes.has(migratedMode) ? migratedMode : 'grid';

    // Server locked layout: everyone stays on the configured view (Livestream keeps its own)
    if (conferenceProfile.lockView && mode !== 'livestream') mode = conferenceProfile.defaultView;

    if (isMobileDevice && !MOBILE_PARTICIPANT_VIEW_MODES.includes(mode)) mode = 'grid';

    if (mode === 'livestream' && !isBroadcastingEnabled) {
        if (notify) rc.userLog('info', 'Enable broadcasting before using Livestream view', 'top-end');
        mode = 'grid';
    }

    participantViewMode.value = mode;
    document.querySelectorAll('#participantViewMenu [data-participant-view]').forEach((button) => {
        const active = button.dataset.participantView === mode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active);
    });

    const pinPosition = mode === 'livestream' ? 'speaker-1:1' : mode;
    const isSpeakerView = pinPosition.startsWith('speaker-');

    // A newly selected view replaces focus mode (and the speaker view focus mode would bring back)
    rc.clearVideoFocusMode(false);

    if (isSpeakerView) {
        pinVideoPosition.value = pinPosition;
        localStorageSettings.pin_grid = pinVideoPosition.selectedIndex;
        rc.autoPinVideoForLayout();
        rc.toggleVideoPin(pinPosition);
        if (notify && !rc.isVideoPinned) {
            rc.userLog('info', 'No participant video is available for this speaker view', 'top-end');
        }
    } else {
        pinVideoPosition.value = 'speaker-left';
        localStorageSettings.pin_grid = pinVideoPosition.selectedIndex;
        clearTimeout(rc.participantViewRestoreTimer);
        rc.participantViewRestoreTimer = null;
    }
    updateSelectValueIcon(participantViewMode);
    updateSelectValueIcon(pinVideoPosition);

    if (!isSpeakerView && rc.isVideoPinned && rc.pinnedVideoPlayerId) {
        const pinButton = getId(`${rc.pinnedVideoPlayerId}__pin`);
        if (pinButton) {
            rc.isApplyingParticipantViewMode = true;
            try {
                pinButton.click();
            } finally {
                rc.isApplyingParticipantViewMode = false;
            }
        }
    }

    if (persist) {
        localStorageSettings.participant_view = mode;
        lS.setSettings(localStorageSettings);
    }
    if (!isSpeakerView) resizeVideoMedia();
}

function playPushToTalkBlip(pressed) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    try {
        if (!pushToTalkAudioContext || pushToTalkAudioContext.state === 'closed') {
            pushToTalkAudioContext = new AudioContextClass();
        }
        if (pushToTalkAudioContext.state === 'suspended') {
            pushToTalkAudioContext.resume().catch((err) => console.warn('Push-to-talk AudioContext resume', err));
        }

        const oscillator = pushToTalkAudioContext.createOscillator();
        const gain = pushToTalkAudioContext.createGain();
        const now = pushToTalkAudioContext.currentTime;
        const duration = 0.08;

        oscillator.connect(gain);
        gain.connect(pushToTalkAudioContext.destination);
        oscillator.frequency.setValueAtTime(pressed ? 880 : 800, now);
        oscillator.frequency.linearRampToValueAtTime(pressed ? 1200 : 500, now + duration);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        oscillator.start(now);
        oscillator.stop(now + duration);
    } catch (err) {
        console.warn('Unable to play push-to-talk blip', err);
    }
}

function updatePushToTalkUi(enabled, transmitting = false) {
    const audioSplit = getId('startAudioSplit');
    const status = getId('pushToTalkStatus');
    const startIcon = startAudioButton.querySelector('i');
    const stopIcon = stopAudioButton.querySelector('i');

    audioSplit.classList.toggle('ptt-enabled', enabled);
    audioSplit.classList.toggle('ptt-transmitting', enabled && transmitting);
    status.classList.toggle('hidden', !enabled || !transmitting);
    startIcon.className = enabled ? 'fas fa-microphone-lines' : 'fas fa-microphone-slash';
    stopIcon.className = enabled ? 'fas fa-microphone-lines' : 'fas fa-microphone';
}

async function setPushToTalkPressed(pressed) {
    if (!isPushToTalkActive || pressed === isPushToTalkPressed) return;

    isPushToTalkPressed = pressed;
    updatePushToTalkUi(true, pressed);
    playPushToTalkBlip(pressed);

    if (pressed) {
        await rc.resumeProducer(RoomClient.mediaType.audio);
        rc.updatePeerInfo(peer_name, socket.id, 'audio', true);
        console.log('Push-to-talk: audio resumed');
    } else {
        await rc.pauseProducer(RoomClient.mediaType.audio);
        rc.updatePeerInfo(peer_name, socket.id, 'audio', false);
        console.log('Push-to-talk: audio paused');
    }
}

function handleSelects() {
    // devices options
    videoSelect.onchange = (e) => {
        // Only reset the selected video quality on a genuine user-initiated device change.
        // A new camera may not support the previously chosen resolution, so fall back to default.
        // Programmatic calls (e.g. applyVirtualBackground) pass no event and must keep the quality.
        if (e && e.isTrusted) videoQuality.selectedIndex = 0;
        // If video is currently OFF, just update selection for the next start.
        if (video) rc.closeThenProduce(RoomClient.mediaType.video, videoSelect.value);
        refreshLsDevices();
    };
    videoQuality.onchange = () => {
        rc.closeThenProduce(RoomClient.mediaType.video, videoSelect.value);
    };
    screenQuality.onchange = () => {
        rc.closeThenProduce(RoomClient.mediaType.screen);
    };
    screenOptimization.onchange = () => {
        rc.closeThenProduce(RoomClient.mediaType.screen);
        localStorageSettings.screen_optimization = screenOptimization.selectedIndex;
        lS.setSettings(localStorageSettings);
    };
    videoFps.onchange = () => {
        rc.closeThenProduce(RoomClient.mediaType.video, videoSelect.value);
        localStorageSettings.video_fps = videoFps.selectedIndex;
        lS.setSettings(localStorageSettings);
    };
    screenFps.onchange = () => {
        rc.closeThenProduce(RoomClient.mediaType.screen);
        localStorageSettings.screen_fps = screenFps.selectedIndex;
        lS.setSettings(localStorageSettings);
    };
    microphoneSelect.onchange = () => {
        // If audio is currently OFF, just update selection for the next start.
        if (audio) rc.closeThenProduce(RoomClient.mediaType.audio, microphoneSelect.value);
        refreshLsDevices();
    };
    speakerSelect.onchange = () => {
        rc.changeAudioDestination();
        refreshLsDevices();
    };
    speakerVolume.oninput = () => {
        setSpeakerVolume(speakerVolume.value);
    };
    speakerVolume.onchange = () => {
        localStorageSettings.speaker_volume = Number(speakerVolume.value);
        lS.setSettings(localStorageSettings);
    };
    switchDominantSpeakerFocus.onchange = async (e) => {
        localStorageSettings.dominant_speaker_focus = e.currentTarget.checked;
        localStorageSettings.dominant_speaker_focus_user_set = true;
        lS.setSettings(localStorageSettings);
        rc.userLog(
            e.currentTarget.checked ? 'success' : 'info',
            `Speaker Focus ${e.currentTarget.checked ? 'ON' : 'OFF'}`,
            'top-end',
            1800
        );
        e.target.blur();
    };

    switchNoiseSuppression.onchange = (e) => {
        const enabled = e.currentTarget.checked;
        localStorageSettings.mic_noise_suppression = enabled;
        localStorageSettings.mic_noise_suppression_user_set = true;
        lS.setSettings(localStorageSettings);
        rc.setNoiseSuppression(enabled);
        userLog(enabled ? 'success' : 'info', `Noise suppression ${enabled ? 'enabled' : 'disabled'}`, 'top-end', 1800);
        e.target.blur();
    };

    switchPushToTalk.onchange = async (e) => {
        const producerExist = rc.producerExist(RoomClient.mediaType.audio);
        const enablePushToTalk = e.currentTarget.checked;
        if (!producerExist && enablePushToTalk) {
            console.log('Push-to-talk: start audio producer');
            setAudioButtonsDisabled(true);
            if (!isEnumerateAudioDevices) initEnumerateAudioDevices();
            await rc.produce(RoomClient.mediaType.audio, microphoneSelect.value);
            setTimeout(async function () {
                await rc.pauseProducer(RoomClient.mediaType.audio);
                rc.updatePeerInfo(peer_name, socket.id, 'audio', false);
            }, 1000);
        }
        isPushToTalkActive = enablePushToTalk;
        isPushToTalkPressed = false;
        updatePushToTalkUi(isPushToTalkActive);
        if (producerExist && !isPushToTalkActive) {
            console.log('Push-to-talk: resume audio producer');
            await rc.resumeProducer(RoomClient.mediaType.audio);
            rc.updatePeerInfo(peer_name, socket.id, 'audio', true);
        }
        e.target.blur(); // Removes focus from the element
        rc.roomMessage('ptt', isPushToTalkActive);
        console.log(`Push-to-talk enabled: ${isPushToTalkActive}`);
    };
    document.addEventListener('keydown', (e) => {
        if (isPushToTalkActive && e.code === 'Space') setPushToTalkPressed(true);
    });
    document.addEventListener('keyup', (e) => {
        if (isPushToTalkActive && e.code === 'Space') setPushToTalkPressed(false);
    });
    // room
    switchBroadcasting.onchange = (e) => {
        isBroadcastingEnabled = e.currentTarget.checked;
        updateParticipantViewButtonVisibility();
        rc.roomAction('broadcasting');
        localStorageSettings.broadcasting = isBroadcastingEnabled;
        lS.setSettings(localStorageSettings);
        refreshSoundEventSwitches();
        e.target.blur();
    };
    switchLobby.onchange = (e) => {
        isLobbyEnabled = e.currentTarget.checked;
        rc.roomAction(isLobbyEnabled ? 'lobbyOn' : 'lobbyOff');
        rc.lobbyToggle();
        localStorageSettings.lobby = isLobbyEnabled;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchPitchBar.onchange = (e) => {
        isPitchBarEnabled = e.currentTarget.checked;
        rc.roomMessage('pitchBar', isPitchBarEnabled);
        localStorageSettings.pitch_bar = isPitchBarEnabled;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchSpeakingHighlight.onchange = (e) => {
        isSpeakingHighlightEnabled = e.currentTarget.checked;
        if (!isSpeakingHighlightEnabled) rc.clearSpeakingTiles();
        rc.roomMessage('speakingHighlight', isSpeakingHighlightEnabled);
        localStorageSettings.speaking_highlight = isSpeakingHighlightEnabled;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchGestureHandRaise.onchange = (e) => {
        setGestureHandRaise(e.currentTarget.checked);
        e.target.blur();
    };
    raiseHandGestureSwitch.onchange = (e) => {
        setGestureHandRaise(e.currentTarget.checked);
        e.target.blur();
    };
    switchSounds.onchange = (e) => {
        isSoundEnabled = e.currentTarget.checked;
        rc.roomMessage('sounds', isSoundEnabled);
        localStorageSettings.sounds = isSoundEnabled;
        lS.setSettings(localStorageSettings);
        refreshSoundEventSwitches();
        e.target.blur();
    };
    getSoundEventSwitches().forEach((input) => {
        input.onchange = (e) => {
            setSoundEventChoices({
                ...localStorageSettings.sound_events,
                [input.dataset.soundEvent]: e.currentTarget.checked,
            });
            e.target.blur();
        };
    });
    soundEventsResetBtn.onclick = () => {
        setSoundEventChoices({});
    };
    switchShowCameraOffParticipants.onchange = (e) => {
        toggleCameraOffParticipantsVisibility(e.currentTarget.checked);
        localStorageSettings.show_camera_off_participants = showCameraOffParticipants;
        lS.setSettings(localStorageSettings);
        rc.userLog(
            showCameraOffParticipants ? 'success' : 'info',
            `Camera-off participants ${showCameraOffParticipants ? 'ON' : 'OFF'}`,
            'top-end',
            1800
        );
        e.target.blur();
    };
    switchShare.onchange = (e) => {
        notify = e.currentTarget.checked;
        rc.roomMessage('notify', notify);
        localStorageSettings.share_on_join = notify;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchKeepButtonsVisible.onchange = (e) => {
        isButtonsBarOver = isKeepButtonsVisible = e.currentTarget.checked;
        localStorageSettings.keep_buttons_visible = isButtonsBarOver;
        lS.setSettings(localStorageSettings);
        // Don't wait for the next auto-hide check: a hidden bar would otherwise stay hidden for up to 10s
        if (isButtonsBarOver) setButtonsBarVisible(true);
        syncKeepControlsVisibleButton();
        syncButtonsBarReserve();
        const status = isButtonsBarOver ? 'enabled' : 'disabled';
        userLog(isButtonsBarOver ? 'success' : 'info', `Buttons always visible ${status}`, 'top-end', 1800);
        e.target.blur();
    };

    keepControlsVisibleButton.onclick = () => {
        switchKeepButtonsVisible.checked = !switchKeepButtonsVisible.checked;
        switchKeepButtonsVisible.dispatchEvent(new Event('change'));
    };

    switchKeepVideoButtonsVisible.onchange = (e) => {
        const keep = e.currentTarget.checked;
        localStorageSettings.keep_video_buttons_visible = keep;
        lS.setSettings(localStorageSettings);
        document.body.classList.toggle('keep-video-buttons-visible', keep);
        userLog(
            keep ? 'success' : 'info',
            `Video buttons always visible ${keep ? 'enabled' : 'disabled'}`,
            'top-end',
            1800
        );
        e.target.blur();
    };

    // Wake Lock for mobile/tablet
    if (!isDesktopDevice && isWakeLockSupported()) {
        switchKeepAwake.onchange = async (e) => {
            e.target.blur();
            applyKeepAwake(e.currentTarget.checked, true);
        };
    } else {
        hide(keepAwakeButton);
    }

    switchChatPin.onchange = (e) => {
        isChatPinEnabled = e.currentTarget.checked;
        localStorageSettings.chat_pin = isChatPinEnabled;
        lS.setSettings(localStorageSettings);
        const status = isChatPinEnabled ? 'enabled' : 'disabled';
        userLog(isChatPinEnabled ? 'success' : 'info', `Chat auto pin ${status}`, 'top-end', 1800);
        e.target.blur();
    };

    // recording
    switchHostOnlyRecording.onchange = (e) => {
        hostOnlyRecording = e.currentTarget.checked;
        rc.roomAction(hostOnlyRecording ? 'hostOnlyRecordingOn' : 'hostOnlyRecordingOff');
        localStorageSettings.host_only_recording = hostOnlyRecording;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchServerRecording.onchange = (e) => {
        rc.recording.recSyncServerRecording = e.currentTarget.checked;
        rc.roomMessage('recSyncServer', rc.recording.recSyncServerRecording);
        localStorageSettings.rec_server = rc.recording.recSyncServerRecording;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    // styling
    keepCustomTheme.onchange = (e) => {
        themeCustom.keep = e.currentTarget.checked;
        selectTheme.disabled = themeCustom.keep;
        updateThemeCardsDisabled();
        rc.roomMessage('customThemeKeep', themeCustom.keep);
        localStorageSettings.theme_custom = themeCustom.keep;
        localStorageSettings.theme_color = themeCustom.color;
        lS.setSettings(localStorageSettings);
        setTheme();
        e.target.blur();
    };
    BtnAspectRatio.onchange = () => {
        adaptAspectRatio(videoMediaContainer.childElementCount);
        localStorageSettings.aspect_ratio = BtnAspectRatio.selectedIndex;
        lS.setSettings(localStorageSettings);
    };
    participantViewMode.onchange = () => {
        setParticipantViewMode(participantViewMode.value);
    };
    screenCamLayoutSelect.onchange = () => {
        rc.sound('click');
        setScreenCameraLayout(screenCamLayoutSelect.value);
    };
    BtnVideoObjectFit.onchange = () => {
        rc.handleVideoObjectFit(BtnVideoObjectFit.value);
        localStorageSettings.video_obj_fit = BtnVideoObjectFit.selectedIndex;
        lS.setSettings(localStorageSettings);
    }; // cover
    BtnVideoControls.onchange = () => {
        rc.handleVideoControls(BtnVideoControls.value);
        localStorageSettings.video_controls = BtnVideoControls.selectedIndex;
        lS.setSettings(localStorageSettings);
    };
    selectTheme.onchange = () => {
        localStorageSettings.theme = selectTheme.selectedIndex;
        lS.setSettings(localStorageSettings);
        setTheme();
    };
    document.querySelectorAll('.theme-card').forEach((card) => {
        card.onclick = () => {
            if (card.classList.contains('disabled')) return;
            const index = parseInt(card.dataset.index);
            selectTheme.selectedIndex = index;
            selectTheme.onchange();
        };
    });
    BtnsBarPosition.onchange = () => {
        rc.changeBtnsBarPosition(BtnsBarPosition.value);
        localStorageSettings.buttons_bar = BtnsBarPosition.selectedIndex;
        lS.setSettings(localStorageSettings);
        refreshMainButtonsToolTipPlacement();
    };
    pinVideoPosition.onchange = () => {
        setParticipantViewMode(pinVideoPosition.value);
    };
    // chat
    showChatOnMsg.onchange = (e) => {
        rc.showChatOnMessage = e.currentTarget.checked;
        rc.roomMessage('showChat', rc.showChatOnMessage);
        localStorageSettings.show_chat_on_msg = rc.showChatOnMessage;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    chatOnVideoOptions.onclick = (e) => {
        e.stopPropagation(); // keep the menu open
        const option = e.target.closest('[data-chat-on-video]');
        if (!option) return;
        setChatOnVideo(option.dataset.chatOnVideo);
        localStorageSettings.chat_on_video = rc.chatOnVideo.position;
        lS.setSettings(localStorageSettings);
    };
    speechIncomingMsg.onchange = (e) => {
        rc.speechInMessages = e.currentTarget.checked;
        if (!rc.speechInMessages) rc.stopSpeaking();
        rc.roomMessage('speechMessages', rc.speechInMessages);
        localStorageSettings.speech_in_msg = rc.speechInMessages;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    chatTime12h.onchange = (e) => {
        rc.setChatTime12h(e.currentTarget.checked);
        localStorageSettings.chat_time_12h = rc.chatTime12h;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    transcriptShowOnMsg.onchange = (e) => {
        transcription.showOnMessage = e.currentTarget.checked;
        rc.roomMessage('transcriptShowOnMsg', transcription.showOnMessage);
        localStorageSettings.transcript_show_on_msg = transcription.showOnMessage;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    transcriptSendToAll.onchange = (e) => {
        transcription.sendToAll = e.currentTarget.checked;
        rc.roomMessage('transcriptSendToAll', transcription.sendToAll);
        localStorageSettings.transcript_send_to_all = transcription.sendToAll;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    transcriptWhisperMode.onchange = (e) => {
        const requested = e.currentTarget.checked;
        const enabled = transcription.whisper.toggleMode(requested);
        e.currentTarget.checked = enabled;
        transcription.updateSelectorsVisibility();
        if (!transcription.transcriptionRunning && enabled === requested) {
            rc.userLog(enabled ? 'success' : 'info', `Whisper mode ${enabled ? 'ON' : 'OFF'}`, 'top-end', 1800);
        }
        e.target.blur();
    };
    // whiteboard options
    wbDrawingColorEl.onchange = () => {
        wbCanvas.freeDrawingBrush.color = wbDrawingColorEl.value;
        whiteboardResetAllMode();
        whiteboardIsPencilMode(true);
    };
    wbBackgroundColorEl.onchange = () => {
        setWhiteboardBgColor(wbBackgroundColorEl.value);
    };
    whiteboardGhostButton.onclick = (e) => {
        wbIsBgTransparent = !wbIsBgTransparent;
        setWhiteboardControlState(whiteboardGhostButton, wbIsBgTransparent);
        wbIsBgTransparent ? wbCanvasBackgroundColor('rgba(0, 0, 0, 0.100)') : setTheme();
    };
    whiteboardGridBtn.onclick = (e) => {
        toggleCanvasGrid();
    };
    whiteboardZoomInBtn.onclick = () => wbZoomBy(1.2);
    whiteboardZoomOutBtn.onclick = () => wbZoomBy(1 / 1.2);
    whiteboardZoomResetBtn.onclick = () => wbFitBoard();
    whiteboardZoomFitBtn.onclick = () => wbZoomToContent();
    // room moderator rules
    switchEveryonePrivacy.onchange = (e) => {
        const videoStartPrivacy = e.currentTarget.checked;
        isVideoPrivacyActive = !videoStartPrivacy;
        rc.toggleVideoPrivacyMode();
        rc.updateRoomModerator({ type: 'video_start_privacy', status: videoStartPrivacy });
        rc.roomMessage('video_start_privacy', videoStartPrivacy);
        localStorageSettings.moderator_video_start_privacy = videoStartPrivacy;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneMute.onchange = (e) => {
        const audioStartMuted = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'audio_start_muted', status: audioStartMuted });
        rc.roomMessage('audio_start_muted', audioStartMuted);
        localStorageSettings.moderator_audio_start_muted = audioStartMuted;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneHidden.onchange = (e) => {
        const videoStartHidden = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'video_start_hidden', status: videoStartHidden });
        rc.roomMessage('video_start_hidden', videoStartHidden);
        localStorageSettings.moderator_video_start_hidden = videoStartHidden;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneNoiseSuppressionOff.onchange = (e) => {
        const noiseSuppressionStartOff = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'noise_suppression_start_off', status: noiseSuppressionStartOff });
        rc.roomMessage('noise_suppression_start_off', noiseSuppressionStartOff);
        localStorageSettings.moderator_noise_suppression_start_off = noiseSuppressionStartOff;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantUnmute.onchange = (e) => {
        const audioCantUnmute = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'audio_cant_unmute', status: audioCantUnmute });
        rc.roomMessage('audio_cant_unmute', audioCantUnmute);
        localStorageSettings.moderator_audio_cant_unmute = audioCantUnmute;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantUnhide.onchange = (e) => {
        const videoCantUnhide = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'video_cant_unhide', status: videoCantUnhide });
        rc.roomMessage('video_cant_unhide', videoCantUnhide);
        localStorageSettings.moderator_video_cant_unhide = videoCantUnhide;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantDrawScreenAnnotations.onchange = (e) => {
        const screenAnnotationsCantDraw = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'screen_annotations_cant_draw', status: screenAnnotationsCantDraw });
        rc.roomMessage('screen_annotations_cant_draw', screenAnnotationsCantDraw);
        localStorageSettings.moderator_screen_annotations_cant_draw = screenAnnotationsCantDraw;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantChatPrivately.onchange = (e) => {
        const chatCantPrivately = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'chat_cant_privately', status: chatCantPrivately });
        rc.roomMessage('chat_cant_privately', chatCantPrivately);
        localStorageSettings.moderator_chat_cant_privately = chatCantPrivately;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantChatPublicly.onchange = (e) => {
        const chatCantPublicly = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'chat_cant_publicly', status: chatCantPublicly });
        rc.roomMessage('chat_cant_publicly', chatCantPublicly);
        localStorageSettings.moderator_chat_cant_publicly = chatCantPublicly;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantSaveChat.onchange = (e) => {
        const chatCantSave = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'chat_cant_save', status: chatCantSave });
        rc.roomMessage('chat_cant_save', chatCantSave);
        localStorageSettings.moderator_chat_cant_save = chatCantSave;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    chatGPTAccessSelect.onchange = (e) => {
        rc.setAIAccessMode('chatGPT', e.currentTarget.value);
        e.target.blur();
    };
    deepSeekAccessSelect.onchange = (e) => {
        rc.setAIAccessMode('deepSeek', e.currentTarget.value);
        e.target.blur();
    };
    switchEveryoneCantSaveEditor.onchange = (e) => {
        const editorCantSave = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'editor_cant_save', status: editorCantSave });
        rc.roomMessage('editor_cant_save', editorCantSave);
        localStorageSettings.moderator_editor_cant_save = editorCantSave;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantSaveWhiteboard.onchange = (e) => {
        const whiteboardCantSave = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'whiteboard_cant_save', status: whiteboardCantSave });
        rc.roomMessage('whiteboard_cant_save', whiteboardCantSave);
        localStorageSettings.moderator_whiteboard_cant_save = whiteboardCantSave;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantMediaControl.onchange = (e) => {
        const mediaCantControl = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'media_cant_control', status: mediaCantControl });
        rc.roomMessage('media_cant_control', mediaCantControl);
        localStorageSettings.moderator_media_cant_control = mediaCantControl;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneCantPolls.onchange = (e) => {
        const pollsCantCreate = e.currentTarget.checked;
        rc.updateRoomModerator({ type: 'polls_cant_create', status: pollsCantCreate });
        rc.roomMessage('polls_cant_create', pollsCantCreate);
        localStorageSettings.moderator_polls_cant_create = pollsCantCreate;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    handleGuestPermissions();
    switchDisconnectAllOnLeave.onchange = (e) => {
        const disconnectAll = e.currentTarget.checked;
        rc.roomMessage('disconnect_all_on_leave', disconnectAll);
        localStorageSettings.moderator_disconnect_all_on_leave = disconnectAll;
        lS.setSettings(localStorageSettings);
        e.target.blur();
    };
    switchEveryoneFollowMe.onchange = (e) => {
        const followMe = e.currentTarget.checked;
        rc.toggleFollowMe(followMe);
        rc.roomMessage('everyone_follows_me', followMe);
        e.target.blur();
    };

    // handle Shortcuts
    handleKeyboardShortcuts();
}

// ####################################################
// KEYBOARD SHORTCUTS
// ####################################################

function handleKeyboardShortcuts() {
    if (!isDesktopDevice || !BUTTONS.settings.keyboardShortcuts) {
        elemDisplay('tabShortcutsBtn', false);
        setKeyboardShortcuts(false);
    } else {
        switchShortcuts.onchange = (e) => {
            const status = setKeyboardShortcuts(e.currentTarget.checked);
            userLog(e.currentTarget.checked ? 'success' : 'info', `Keyboard shortcuts ${status}`, 'top-end', 1800);
            e.target.blur();
        };

        document.addEventListener('keydown', (event) => {
            if (
                !isShortcutsEnabled ||
                rc.isChatOpen ||
                wbIsOpen ||
                rc.isEditorOpen ||
                (!isPresenter && isBroadcastingEnabled)
            )
                return;

            if (isTextEntryTarget(event.target)) return;

            const key = event.key.toLowerCase(); // Convert to lowercase for simplicity
            console.log(`Detected shortcut: ${key}`);

            const { audio_cant_unmute, video_cant_unhide, screen_cant_share } = rc._moderator;
            const notPresenter = isRulesActive && !isPresenter;

            switch (key) {
                case 'a':
                    if (notPresenter && !audio && (audio_cant_unmute || !BUTTONS.main.startAudioButton)) {
                        userLog('warning', 'The presenter has disabled your ability to enable audio', 'top-end');
                        break;
                    }
                    audio ? stopAudioButton.click() : startAudioButton.click();
                    break;
                case 'v':
                    if (notPresenter && !video && (video_cant_unhide || !BUTTONS.main.startVideoButton)) {
                        userLog('warning', 'The presenter has disabled your ability to enable video', 'top-end');
                        break;
                    }
                    video ? stopVideoButton.click() : startVideoButton.click();
                    break;
                case 's':
                    if (notPresenter && !screen && (screen_cant_share || !BUTTONS.main.startScreenButton)) {
                        userLog('warning', 'The presenter has disabled your ability to share the screen', 'top-end');
                        break;
                    }
                    screen ? stopScreenButton.click() : startScreenButton.click();
                    break;
                case 'h':
                    if (notPresenter && !BUTTONS.main.raiseHandButton) {
                        userLog('warning', 'The presenter has disabled your ability to raise your hand', 'top-end');
                        break;
                    }
                    hand ? lowerHandButton.click() : raiseHandButton.click();
                    break;
                case 'c':
                    if (notPresenter && !rc.isChatAvailable()) {
                        userLog('warning', 'The presenter has disabled your ability to open the chat', 'top-end');
                        break;
                    }
                    chatButton.click();
                    break;
                case 'o':
                    if (notPresenter && !BUTTONS.main.settingsButton) {
                        userLog('warning', 'The presenter has disabled your ability to open the settings', 'top-end');
                        break;
                    }
                    settingsButton.click();
                    break;
                case 'x':
                    if (notPresenter && !BUTTONS.main.hideMeButton) {
                        userLog('warning', 'The presenter has disabled your ability to hide yourself', 'top-end');
                        break;
                    }
                    hideMeButton.click();
                    break;
                case 'r':
                    if (notPresenter && (hostOnlyRecording || !BUTTONS.settings.tabRecording)) {
                        userLog('warning', 'The presenter has disabled your ability to start recording', 'top-end');
                        break;
                    }
                    isRecording ? stopRecButton.click() : startRecButton.click();
                    break;
                case 'j':
                    if (notPresenter && !BUTTONS.main.emojiRoomButton) {
                        userLog(
                            'warning',
                            'The presenter has disabled your ability to open the room reactions',
                            'top-end'
                        );
                        break;
                    }
                    emojiRoomButton.click();
                    break;
                case 'k':
                    if (notPresenter && !BUTTONS.main.transcriptionButton) {
                        userLog('warning', 'The presenter has disabled your ability to start transcription', 'top-end');
                        break;
                    }
                    transcriptionButton.click();
                    break;
                case 'p':
                    if (notPresenter && !BUTTONS.main.pollButton) {
                        userLog('warning', 'The presenter has disabled your ability to start a poll', 'top-end');
                        break;
                    }
                    pollButton.click();
                    break;
                case 'e':
                    if (notPresenter && !BUTTONS.main.editorButton) {
                        userLog('warning', 'The presenter has disabled your ability to open the editor', 'top-end');
                        break;
                    }
                    editorButton.click();
                    break;
                case 'w':
                    if (notPresenter && !BUTTONS.main.whiteboardButton) {
                        userLog('warning', 'The presenter has disabled your ability to open the whiteboard', 'top-end');
                        break;
                    }
                    whiteboardButton.click();
                    break;
                case 'd':
                    if (!showDocumentPipBtn) {
                        userLog('warning', 'The document PIP is not supported in this browser', 'top-end');
                        break;
                    }
                    if (notPresenter && !BUTTONS.main.documentPiPButton) {
                        userLog(
                            'warning',
                            'The presenter has disabled your ability to open the document PIP',
                            'top-end'
                        );
                        break;
                    }
                    documentPiPButton.click();
                    break;
                case 't':
                    if (notPresenter && !BUTTONS.main.snapshotRoomButton) {
                        userLog('warning', 'The presenter has disabled your ability to take a snapshot', 'top-end');
                        break;
                    }
                    snapshotRoomButton.click();
                    break;
                case 'f':
                    if (notPresenter && !BUTTONS.settings.fileSharing) {
                        userLog('warning', 'The presenter has disabled your ability to share files', 'top-end');
                        break;
                    }
                    fileShareButton.click();
                    break;
                case 'm':
                    shareMediaExtraButton.click();
                    break;
                //...
                default:
                    console.log(`Unhandled shortcut key: ${key}`);
            }
        });
    }
}

function setKeyboardShortcuts(enabled) {
    isShortcutsEnabled = enabled;
    localStorageSettings.keyboard_shortcuts = isShortcutsEnabled;
    lS.setSettings(localStorageSettings);
    return isShortcutsEnabled ? 'enabled' : 'disabled';
}

// ####################################################
// HTML INPUTS
// ####################################################

const chatInputEmoji = {
    '<3': '❤️',
    '</3': '💔',
    ':D': '😀',
    ':)': '😃',
    ';)': '😉',
    ':(': '😒',
    ':p': '😛',
    ';p': '😜',
    ":'(": '😢',
    ':+1:': '👍',
    ':*': '😘',
    ':O': '😲',
    ':|': '😐',
    ':*(': '😭',
    XD: '😆',
    ':B': '😎',
    ':P': '😜',
    '<(': '👎',
    '>:(': '😡',
    ':S': '😟',
    ':X': '🤐',
    ';(': '😥',
    ':T': '😖',
    ':@': '😠',
    ':$': '🤑',
    ':&': '🤗',
    ':#': '🤔',
    ':!': '😵',
    ':W': '😷',
    ':%': '🤒',
    ':*!': '🤩',
    ':G': '😬',
    ':R': '😋',
    ':M': '🤮',
    ':L': '🥴',
    ':C': '🥺',
    ':F': '🥳',
    ':Z': '🤢',
    ':^': '🤓',
    ':K': '🤫',
    ':D!': '🤯',
    ':H': '🧐',
    ':U': '🤥',
    ':V': '🤪',
    ':N': '🥶',
    ':J': '🥴',
};

// Right after a word the shortcuts that can be plain text are kept, e.g. "Agenda:Demo" or "price:$5"
function replaceEmojiShortcuts(text) {
    const regexPattern = new RegExp(
        Object.keys(chatInputEmoji)
            .map((key) => key.replace(/([()[{*+.$^\\|?])/g, '\\$1'))
            .join('|'),
        'gim'
    );
    return text.replace(regexPattern, (match, offset) => {
        const canBeText = /^[:;]?[a-z$#%&@]/i.test(match);
        if (canBeText && /[\p{L}\p{N}]/u.test(text.charAt(offset - 1))) return match;
        return chatInputEmoji[match] ?? match;
    });
}

function handleInputs() {
    chatMessage.onkeydown = (e) => {
        if (e.key === 'Enter' && (isMobileDevice || !e.shiftKey)) {
            e.preventDefault();
            chatSendButton.click();
        }
    };
    chatMessage.oninput = function () {
        rc.emitChatTyping();
        if (!isChatPasteTxt) this.value = replaceEmojiShortcuts(this.value);
        rc.checkLineBreaks();
        updateChatCharCount();
    };

    chatMessage.onpaste = () => {
        isChatPasteTxt = true;
        rc.checkLineBreaks();
    };

    // The text wraps differently when the chat is opened, pinned or resized
    if (typeof ResizeObserver !== 'undefined') {
        let inputWidth = 0;
        new ResizeObserver(() => {
            if (chatMessage.offsetWidth === inputWidth) return;
            inputWidth = chatMessage.offsetWidth;
            requestAnimationFrame(() => rc.checkLineBreaks());
        }).observe(chatMessage);
    }
}

// ####################################################
// EMOJI PIKER
// ####################################################

function toggleUsernameEmoji() {
    getId('usernameEmoji').classList.toggle('hidden');
}

function handleUsernameEmojiPicker() {
    const pickerOptions = {
        theme: getColorScheme(),
        onEmojiSelect: addEmojiToUsername,
    };
    const emojiUsernamePicker = new EmojiMart.Picker(pickerOptions);
    getId('usernameEmoji').appendChild(emojiUsernamePicker);

    function addEmojiToUsername(data) {
        const input = getId('usernameInput');
        input.setRangeText(data.native, input.selectionStart, input.selectionEnd, 'end');
        updateInitVideoOffAvatar();
        toggleUsernameEmoji();
        // On phones it would open the keyboard
        if (!isMobileDevice) input.focus();
    }

    const initUsernameEmojiButton = getId('initUsernameEmojiButton');
    const usernameEmoji = getId('usernameEmoji');
    handleClickOutside(emojiUsernamePicker, initUsernameEmojiButton, () => {
        if (usernameEmoji && !usernameEmoji.classList.contains('hidden')) {
            usernameEmoji.classList.add('hidden');
        }
    });
}

function handleChatEmojiPicker() {
    const pickerOptions = {
        theme: getColorScheme(),
        dynamicWidth: true, // as many emoji per row as the docked or floating chat can fit
        onEmojiSelect: addEmojiToMsg,
    };
    const emojiPicker = new EmojiMart.Picker(pickerOptions);
    rc.getId('chatEmoji').appendChild(emojiPicker);

    // One pick closes the picker (Zoom/Teams style); Shift+click keeps it open to add several
    function addEmojiToMsg(data, event) {
        chatMessage.value += data.native;
        rc.checkLineBreaks();
        if (event?.shiftKey) return;
        rc.setChatEmojiOpen(false);
        if (!isMobileDevice) chatMessage.focus();
    }

    const chatEmojiButton = getId('chatEmojiButton');
    const chatEmoji = getId('chatEmoji');

    const closeOnEscape = (e) => {
        if (e.key !== 'Escape' || !rc.isChatEmojiOpen) return;
        e.stopPropagation();
        rc.setChatEmojiOpen(false);
        chatEmojiButton.focus();
    };
    // Document level so Esc works even when focus is not inside the picker (e.g. opened by hover)
    document.addEventListener('keydown', closeOnEscape);

    if (!isMobileDevice) {
        let closeTimer;
        const cancelClose = () => clearTimeout(closeTimer);
        const openPicker = () => {
            cancelClose();
            if (!rc.isChatEmojiOpen) rc.setChatEmojiOpen(true);
        };
        const scheduleClose = () => {
            cancelClose();
            closeTimer = setTimeout(() => {
                if (!rc.isChatEmojiLocked) rc.setChatEmojiOpen(false);
            }, 300);
        };

        chatEmojiButton.addEventListener('mouseenter', openPicker);
        chatEmojiButton.addEventListener('mouseleave', scheduleClose);
        chatEmoji.addEventListener('mouseenter', cancelClose);
        chatEmoji.addEventListener('mouseleave', scheduleClose);
    }

    handleClickOutside(emojiPicker, chatEmojiButton, () => {
        if (chatEmoji && chatEmoji.classList.contains('show')) {
            rc.setChatEmojiOpen(false);
        }
    });
}

function handleChatGifPicker() {
    const chatGifButton = getId('chatGifButton');
    const chatGif = getId('chatGif');
    if (!chatGifButton || !chatGif) return;

    chatGifButton.onclick = () => rc.toggleChatGif();
    getId('chatGifSearchInput').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            rc.setChatGifOpen(false);
            chatGifButton.focus();
        }
    });

    handleClickOutside(chatGif, chatGifButton, () => {
        if (rc.isChatGifOpen) rc.setChatGifOpen(false);
    });

    rc.initChatGif();
}

function handleChatTranslatePicker() {
    const chatTranslateButton = getId('chatTranslateButton');
    const chatTranslate = getId('chatTranslate');
    if (!chatTranslateButton || !chatTranslate) return;

    chatTranslateButton.onclick = () => rc.toggleChatTranslate();

    chatTranslate.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            rc.setChatTranslateOpen(false);
            chatTranslateButton.focus();
        }
    });

    chatTranslate.addEventListener('click', (e) => {
        const item = e.target.closest('.chat-translate-item');
        if (!item) return;
        rc.selectChatTranslateLang(item.dataset.lang || '');
        rc.setChatTranslateOpen(false);
        chatMessage.focus();
    });

    handleClickOutside(chatTranslate, chatTranslateButton, () => {
        if (rc.isChatTranslateOpen) rc.setChatTranslateOpen(false);
    });

    rc.initChatTranslate();
}

function handleRoomEmojiPicker() {
    const soundEmojis = [
        { emoji: '👍', shortcodes: ':+1:' },
        { emoji: '👎', shortcodes: ':-1:' },
        { emoji: '👌', shortcodes: ':ok_hand:' },
        { emoji: '😀', shortcodes: ':grinning:' },
        { emoji: '😃', shortcodes: ':smiley:' },
        { emoji: '😂', shortcodes: ':joy:' },
        { emoji: '😘', shortcodes: ':kissing_heart:' },
        { emoji: '❤️', shortcodes: ':heart:' },
        { emoji: '🎺', shortcodes: ':trumpet:' },
        { emoji: '🎉', shortcodes: ':tada:' },
        { emoji: '😮', shortcodes: ':open_mouth:' },
        { emoji: '👏', shortcodes: ':clap:' },
        { emoji: '✨', shortcodes: ':sparkles:' },
        { emoji: '⭐', shortcodes: ':star:' },
        { emoji: '🌟', shortcodes: ':star2:' },
        { emoji: '💫', shortcodes: ':dizzy:' },
        { emoji: '🚀', shortcodes: ':rocket:' },
    ];

    const header = document.createElement('div');
    header.className = 'room-emoji-header';

    const title = document.createElement('div');
    title.className = 'room-emoji-title';

    const titleMark = document.createElement('span');
    titleMark.className = 'room-emoji-title-mark';
    titleMark.innerHTML = '<i class="fas fa-face-smile" aria-hidden="true"></i>';

    const titleText = document.createElement('span');
    titleText.className = 'room-emoji-title-text';
    titleText.textContent = 'Room Reactions';

    title.appendChild(titleMark);
    title.appendChild(titleText);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'room-emoji-close-btn';
    closeBtn.setAttribute('aria-label', 'Close room reactions');
    closeBtn.innerHTML = '<i class="fa fa-times" aria-hidden="true"></i>';

    header.appendChild(title);
    closeBtn.id = 'roomEmojiCloseBtn';
    header.appendChild(closeBtn);

    const tabContainer = document.createElement('div');
    tabContainer.className = 'room-emoji-tab-container';
    tabContainer.setAttribute('role', 'tablist');
    tabContainer.setAttribute('aria-label', 'Room reactions categories');

    function createRoomEmojiTab(id, iconClass, label, panelId) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.id = id;
        tab.innerHTML = `<i class="${iconClass}" aria-hidden="true"></i><span>${label}</span>`;
        tab.className = 'room-emoji-tab';
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', 'false');
        tab.setAttribute('aria-controls', panelId);
        tabContainer.appendChild(tab);
        return tab;
    }

    const allTab = createRoomEmojiTab('roomEmojiAllTab', 'fas fa-face-smile', 'All', 'roomEmojiMart');
    const soundTab = createRoomEmojiTab('roomEmojiSoundsTab', 'fas fa-volume-high', 'Sounds', 'roomEmojiSounds');
    const gifTab = createRoomEmojiTab('roomEmojiGifTab', 'fas fa-film', 'GIF', 'roomEmojiGif');
    hide(gifTab); // shown by rc.initRoomGif() once KLIPY GIF search is available

    const emojiMartDiv = document.createElement('div');
    emojiMartDiv.id = 'roomEmojiMart';
    emojiMartDiv.className = 'room-emoji-mart';
    emojiMartDiv.setAttribute('role', 'tabpanel');
    const pickerRoomOptions = {
        theme: getColorScheme(),
        onEmojiSelect: sendEmojiToRoom,
    };
    const emojiRoomPicker = new EmojiMart.Picker(pickerRoomOptions);
    emojiMartDiv.appendChild(emojiRoomPicker);

    const emojiGrid = document.createElement('div');
    emojiGrid.id = 'roomEmojiSounds';
    emojiGrid.className = 'room-emoji-grid';
    emojiGrid.setAttribute('role', 'tabpanel');

    soundEmojis.forEach(({ emoji, shortcodes }) => {
        const btn = document.createElement('button');
        btn.textContent = emoji;
        btn.className = 'room-emoji-btn';
        btn.onclick = () => sendEmojiToRoom({ native: emoji, shortcodes });
        emojiGrid.appendChild(btn);
    });

    // GIF tab: same KLIPY picker used in chat (GifSearch), wired up by rc.initRoomGif()
    const gifPanel = document.createElement('div');
    gifPanel.id = 'roomEmojiGif';
    gifPanel.className = 'room-emoji-gif';
    gifPanel.setAttribute('role', 'tabpanel');

    const gifSearchInput = document.createElement('input');
    gifSearchInput.id = 'roomGifSearchInput';
    gifSearchInput.className = 'chat-gif-search';
    gifSearchInput.type = 'search';
    gifSearchInput.autocomplete = 'off';
    gifSearchInput.setAttribute('aria-label', 'Search GIFs');

    const gifResults = document.createElement('div');
    gifResults.id = 'roomGifResults';
    gifResults.className = 'chat-gif-results';

    const gifStatus = document.createElement('div');
    gifStatus.id = 'roomGifStatus';
    gifStatus.className = 'chat-gif-status hidden';
    gifStatus.setAttribute('aria-live', 'polite');

    const gifAttribution = document.createElement('a');
    gifAttribution.className = 'chat-gif-attribution';
    gifAttribution.href = 'https://klipy.com';
    gifAttribution.target = '_blank';
    gifAttribution.rel = 'noopener noreferrer';
    gifAttribution.setAttribute('translate', 'no');
    gifAttribution.textContent = 'Powered by KLIPY';

    gifPanel.appendChild(gifSearchInput);
    gifPanel.appendChild(gifResults);
    gifPanel.appendChild(gifStatus);
    gifPanel.appendChild(gifAttribution);

    gifSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            toggleEmojiPicker();
            emojiRoomButton.focus();
        }
    });

    const roomEmojiTabs = [
        { tab: allTab, panel: emojiMartDiv },
        { tab: soundTab, panel: emojiGrid },
        { tab: gifTab, panel: gifPanel },
    ];

    function setActiveRoomEmojiTab(activeTab) {
        roomEmojiTabs.forEach(({ tab, panel }) => {
            const isActive = tab === activeTab;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', String(isActive));
            panel.classList.toggle('visible', isActive);
        });
        if (activeTab === gifTab) rc.openRoomGif();
    }

    roomEmojiTabs.forEach(({ tab }) => {
        tab.onclick = () => setActiveRoomEmojiTab(tab);
    });
    setActiveRoomEmojiTab(allTab);

    emojiPickerContainer.innerHTML = '';
    emojiPickerContainer.appendChild(header);
    emojiPickerContainer.appendChild(tabContainer);
    emojiPickerContainer.appendChild(emojiMartDiv);
    emojiPickerContainer.appendChild(emojiGrid);
    emojiPickerContainer.appendChild(gifPanel);
    emojiPickerContainer.style.display = 'none';

    rc.initRoomGif();

    if (!isMobileDevice) {
        rc.makeDraggable(emojiPickerContainer, header);
    }

    emojiRoomButton.onclick = () => {
        if (rc.isGuestFeatureBlocked('reactions')) return;
        toggleEmojiPicker();
    };
    raiseHandRoomReactionsBtn.onclick = () => {
        // The menu stays open for its switch (auto-close outside), so close it when opening the picker
        bootstrap.Dropdown.getInstance(getId('raiseHandReactionsButton'))?.hide();
        toggleEmojiPicker();
    };
    closeBtn.addEventListener('click', (e) => {
        toggleEmojiPicker();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || emojiPickerContainer.style.display !== 'block') return;
        e.stopPropagation();
        toggleEmojiPicker();
        emojiRoomButton.focus();
    });

    function sendEmojiToRoom(data) {
        console.log('Selected Emoji', data.native);
        const cmd = {
            type: 'roomEmoji',
            peer_name: peer_name,
            emoji: data.native,
            shortcodes: data.shortcodes,
            broadcast: true,
        };
        if (rc.thereAreParticipants()) {
            rc.emitCmd(cmd);
        }
        rc.handleCmd(cmd);
        // toggleEmojiPicker();
    }

    function toggleEmojiPicker() {
        const emojiRoomIcon = emojiRoomButton.querySelector('i');
        const isOpen = emojiPickerContainer.style.display !== 'block';
        emojiPickerContainer.style.display = isOpen ? 'block' : 'none';
        emojiRoomButton.classList.toggle('is-active', isOpen);
        emojiRoomButton.setAttribute('aria-pressed', String(isOpen));
        raiseHandRoomReactionsBtn.classList.toggle('is-active', isOpen);
        raiseHandRoomReactionsBtn.setAttribute('aria-pressed', String(isOpen));
        setColor(emojiRoomIcon, isOpen ? 'var(--icon-lit, #FFD600)' : 'var(--ink)');
        setColor(raiseHandRoomReactionsBtn.querySelector('i'), isOpen ? 'var(--icon-lit, #FFD600)' : '');
    }
}

// ####################################################
// ROOM EDITOR
// ####################################################

function handleEditor() {
    const toolbarOptions = [
        [{ header: [1, 2, 3, false] }, { align: [] }, { background: [] }],
        ['bold', 'italic', 'underline', 'strike', 'link', 'image', 'code-block'],
        [{ list: 'ordered' }, { list: 'bullet' }, { list: 'check' }],
        [{ indent: '+1' }, { indent: '-1' }],
        ['clean'], // Custom button to clear formatting
        //...
    ];

    quill = new Quill('#editor', {
        modules: {
            toolbar: {
                container: toolbarOptions,
            },
            syntax: true,
        },
        theme: 'snow',
    });

    applySyntaxHighlighting();

    // In Private Note mode strip media/embeds pasted from the clipboard so notes stay
    // lightweight (text-only) and fit safely in localStorage.
    const QuillDelta = Quill.import('delta');
    const stripIfPrivate = (node, delta) => (rc && rc.isEditorPrivate ? new QuillDelta() : delta);
    quill.clipboard.addMatcher('IMG', stripIfPrivate);
    quill.clipboard.addMatcher('VIDEO', stripIfPrivate);
    quill.clipboard.addMatcher('IFRAME', stripIfPrivate);

    // Capture phase, to run before Quill's own clipboard handlers
    ['copy', 'cut', 'dragstart'].forEach((type) => {
        document.addEventListener(type, (e) => rc?.handleEditorCopyEvent(e), true);
    });

    quill.on('text-change', (delta, oldDelta, source) => {
        if (!isPresenter && rc.editorIsLocked() && !rc.isEditorPrivate) {
            return;
        }
        // console.log('text-change', { delta, oldDelta, source });
        applySyntaxHighlighting();
        if (rc.isEditorPrivate) {
            // Private mode: never broadcast, never persist
            return;
        }
        if (rc.thereAreParticipants() && source === 'user') {
            socket.emit('editorChange', delta);
        }
    });
}

function applySyntaxHighlighting() {
    const codeBlocks = document.querySelectorAll('.ql-syntax');
    codeBlocks.forEach((block) => {
        hljs.highlightElement(block);
    });
}

// ####################################################
// MEETING SOUNDS SETTINGS
// ####################################################

function getSoundEventSwitches() {
    return document.querySelectorAll('#tabSounds [data-sound-event]');
}

function setSoundEventChoices(choices) {
    localStorageSettings.sound_events = choices;
    lS.setSettings(localStorageSettings);
    refreshSoundEventSwitches();
}

function refreshSoundEventSwitches() {
    const state = getSoundEventsState();
    const isLocked = state.config?.locked === true;
    getSoundEventSwitches().forEach((input) => {
        input.checked = SoundEvents.isEnabled(input.dataset.soundEvent, state);
        input.disabled = isLocked || !isSoundEnabled;
    });
    soundEventsLockedHint.classList.toggle('hidden', !isLocked);
    soundEventsBroadcastHint.classList.toggle('hidden', isLocked || !isBroadcastingEnabled);
    soundEventsResetBtn.classList.toggle('hidden', isLocked || !Object.keys(state.choices || {}).length);
}

function setChatOnVideo(position) {
    rc.chatOnVideo.setPosition(position);
    chatOnVideoOptions.querySelectorAll('[data-chat-on-video]').forEach((option) => {
        option.setAttribute('aria-pressed', String(option.dataset.chatOnVideo === rc.chatOnVideo.position));
    });
    showChatOnMsg.disabled = rc.chatOnVideo.isOn(); // the messages on the video replace it
}

// ####################################################
// LOAD SETTINGS FROM LOCAL STORAGE
// ####################################################

function loadSettingsFromLocalStorage() {
    rc.showChatOnMessage = localStorageSettings.show_chat_on_msg;
    transcription.showOnMessage = localStorageSettings.transcript_show_on_msg;
    transcription.sendToAll =
        localStorageSettings.transcript_send_to_all !== undefined ? localStorageSettings.transcript_send_to_all : true;
    rc.speechInMessages = localStorageSettings.speech_in_msg;
    rc.setChatTime12h(
        typeof localStorageSettings.chat_time_12h === 'boolean'
            ? localStorageSettings.chat_time_12h
            : BUTTONS.chat?.chatTimeFormat === '12h'
    );
    isPitchBarEnabled = localStorageSettings.pitch_bar;
    isSpeakingHighlightEnabled = localStorageSettings.speaking_highlight !== false;
    isSoundEnabled = localStorageSettings.sounds;
    isKeepButtonsVisible = localStorageSettings.keep_buttons_visible;
    isChatPinEnabled = localStorageSettings.chat_pin !== undefined ? localStorageSettings.chat_pin : true;
    isShortcutsEnabled = localStorageSettings.keyboard_shortcuts;
    isBroadcastingEnabled = localStorageSettings.broadcasting;
    showChatOnMsg.checked = rc.showChatOnMessage;
    setChatOnVideo(localStorageSettings.chat_on_video);
    transcriptShowOnMsg.checked = transcription.showOnMessage;
    transcriptSendToAll.checked = transcription.sendToAll;
    speechIncomingMsg.checked = rc.speechInMessages;
    chatTime12h.checked = rc.chatTime12h;
    switchPitchBar.checked = isPitchBarEnabled;
    switchSpeakingHighlight.checked = isSpeakingHighlightEnabled;
    gestureHandRaiseEnabled = localStorageSettings.gesture_hand_raise === true;
    refreshGestureHandRaiseSwitches();
    syncGestureHandRaise();
    switchSounds.checked = isSoundEnabled;
    refreshSoundEventSwitches();
    switchShowCameraOffParticipants.checked = showCameraOffParticipants;
    switchShare.checked = notify;
    switchKeepButtonsVisible.checked = isKeepButtonsVisible;
    switchKeepVideoButtonsVisible.checked = localStorageSettings.keep_video_buttons_visible === true;
    document.body.classList.toggle('keep-video-buttons-visible', switchKeepVideoButtonsVisible.checked);
    syncKeepControlsVisibleButton();
    switchChatPin.checked = isChatPinEnabled;
    switchShortcuts.checked = isShortcutsEnabled;
    switchBroadcasting.checked = isBroadcastingEnabled;

    switchServerRecording.checked = localStorageSettings.rec_server;

    keepCustomTheme.checked = themeCustom.keep;
    selectTheme.disabled = themeCustom.keep;
    updateThemeCardsDisabled();
    themeCustom.input.value = themeCustom.color;

    switchDominantSpeakerFocus.checked =
        conferenceProfile.dominantSpeakerFocus && !localStorageSettings.dominant_speaker_focus_user_set
            ? true
            : localStorageSettings.dominant_speaker_focus;
    // A locked view that follows the speaker can't have speaker focus turned off
    if (conferenceProfile.lockView && conferenceProfile.dominantSpeakerFocus) {
        switchDominantSpeakerFocus.checked = true;
        switchDominantSpeakerFocus.disabled = true;
    }
    switchNoiseSuppression.checked = localStorageSettings.mic_noise_suppression;

    setSpeakerVolume(localStorageSettings.speaker_volume !== undefined ? localStorageSettings.speaker_volume : 100);

    screenOptimization.selectedIndex = localStorageSettings.screen_optimization;
    videoFps.selectedIndex = conferenceProfile.lockVideoQuality ? 0 : localStorageSettings.video_fps;
    if (conferenceProfile.lockVideoQuality) {
        videoQuality.selectedIndex = 0;
        [videoQuality, videoFps].forEach((select) => select.closest('.settings-field')?.classList.add('hidden'));
    }
    screenFps.selectedIndex = localStorageSettings.screen_fps;
    BtnAspectRatio.selectedIndex = localStorageSettings.aspect_ratio;
    BtnVideoObjectFit.selectedIndex = localStorageSettings.video_obj_fit;
    BtnVideoControls.selectedIndex = localStorageSettings.video_controls;
    BtnsBarPosition.selectedIndex = localStorageSettings.buttons_bar;
    pinVideoPosition.selectedIndex = localStorageSettings.pin_grid;
    if (isMobileDevice) removeUnsupportedMobileParticipantViews();
    const useDefaultView =
        conferenceProfile.defaultView &&
        (conferenceProfile.lockView || !localStorageSettings.participant_view_user_set);
    participantViewMode.value = useDefaultView
        ? conferenceProfile.defaultView
        : localStorageSettings.participant_view || 'grid';
    // Restores after unpins (speaker left, camera toggled...) follow the effective view
    if (useDefaultView) localStorageSettings.participant_view = conferenceProfile.defaultView;
    if (conferenceProfile.lockView) {
        participantViewMode.disabled = true;
        pinVideoPosition.disabled = true;
    }
    if (isMobileDevice) {
        screenCamLayoutSelect.querySelector('option[value="split"]')?.remove();
        participantViewMenu.querySelector('[data-screen-cam-layout="split"]')?.remove();
    }
    ScreenCameraLayout.setSnapToCorners(isMobileDevice);
    updateScreenCameraLayoutUI(
        ScreenCameraLayout.setMode(mobileScreenCameraLayout(localStorageSettings.screen_cam_layout))
    );
    rc.handleVideoObjectFit(BtnVideoObjectFit.value);
    rc.handleVideoControls(BtnVideoControls.value);
    rc.changeBtnsBarPosition(BtnsBarPosition.value);
    setParticipantViewMode(participantViewMode.value, false, false);
    refreshMainButtonsToolTipPlacement();
}

// ####################################################
// ROOM CLIENT EVENT LISTNERS
// ####################################################

function handleRoomClientEvents() {
    rc.on(RoomClient.EVENTS.startRec, () => {
        console.log('Room event: Client start recoding');
        hide(startRecButton);
        show(stopRecButton);
        show(pauseRecButton);
        show(recordingTime);
        recordingActionButton.querySelector('p').textContent = 'Stop recording';
        recordingActionButton.classList.add('recording-active');
        startRecordingTimer();
        isRecording = true;
        rc.updatePeerInfo(peer_name, socket.id, 'recording', true);
        rc.showRecordingIndicator();
    });
    rc.on(RoomClient.EVENTS.pauseRec, () => {
        console.log('Room event: Client pause recoding');
        hide(pauseRecButton);
        show(resumeRecButton);
        rc.pauseRecordingIndicator();
    });
    rc.on(RoomClient.EVENTS.resumeRec, () => {
        console.log('Room event: Client resume recoding');
        hide(resumeRecButton);
        show(pauseRecButton);
        rc.resumeRecordingIndicator();
    });
    rc.on(RoomClient.EVENTS.stopRec, () => {
        console.log('Room event: Client stop recoding');
        hide(stopRecButton);
        hide(pauseRecButton);
        hide(resumeRecButton);
        hide(recordingTime);
        show(startRecButton);
        recordingActionButton.querySelector('p').textContent = 'Start recording';
        recordingActionButton.classList.remove('recording-active');
        stopRecordingTimer();
        isRecording = false;
        rc.updatePeerInfo(peer_name, socket.id, 'recording', false);
        rc.hideRecordingIndicator();
    });
    rc.on(RoomClient.EVENTS.raiseHand, () => {
        console.log('Room event: Client raise hand');
        hide(raiseHandButton);
        show(lowerHandButton);
        show(raiseHandSplit);
        setColor(lowerHandIcon, 'var(--icon-lit, #FFD700)');
        hand = true;
    });
    rc.on(RoomClient.EVENTS.lowerHand, () => {
        console.log('Room event: Client lower hand');
        hide(lowerHandButton);
        show(raiseHandButton);
        setColor(lowerHandIcon, 'var(--ink)');
        hand = false;
    });
    rc.on(RoomClient.EVENTS.startAudio, () => {
        console.log('Room event: Client start audio');
        hide(startAudioButton);
        show(stopAudioButton);
        setColor(startAudioButton, 'red');
        setAudioButtonsDisabled(false);
        audio = true;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.pauseAudio, () => {
        console.log('Room event: Client pause audio');
        hide(stopAudioButton);
        BUTTONS.main.startAudioButton && show(startAudioButton);
        setColor(startAudioButton, 'red');
        setAudioButtonsDisabled(false);
        audio = false;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.resumeAudio, () => {
        console.log('Room event: Client resume audio');
        hide(startAudioButton);
        BUTTONS.main.startAudioButton && show(stopAudioButton);
        setAudioButtonsDisabled(false);
        audio = true;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.stopAudio, () => {
        console.log('Room event: Client stop audio');
        hide(stopAudioButton);
        show(startAudioButton);
        setAudioButtonsDisabled(false);
        stopMicrophoneProcessing();
        audio = false;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.startVideo, () => {
        console.log('Room event: Client start video');
        hide(startVideoButton);
        show(stopVideoButton);
        setColor(startVideoButton, 'red');
        setVideoButtonsDisabled(false);
        hideClassElements('videoMenuBar');
        // if (isParticipantsListOpen) getRoomParticipants();
        video = true;
        syncWakeLockDebounced();
        syncGestureHandRaise();
    });
    rc.on(RoomClient.EVENTS.pauseVideo, () => {
        console.log('Room event: Client pause video');
        hide(stopVideoButton);
        BUTTONS.main.startVideoButton && show(startVideoButton);
        setColor(startVideoButton, 'red');
        setVideoButtonsDisabled(false);
        hideClassElements('videoMenuBar');
        video = false;
        syncWakeLockDebounced();
        syncGestureHandRaise();
    });
    rc.on(RoomClient.EVENTS.resumeVideo, () => {
        console.log('Room event: Client resume video');
        hide(startVideoButton);
        BUTTONS.main.startVideoButton && show(stopVideoButton);
        setVideoButtonsDisabled(false);
        isVideoPrivacyActive = false;
        hideClassElements('videoMenuBar');
        video = true;
        syncWakeLockDebounced();
        syncGestureHandRaise();
    });
    rc.on(RoomClient.EVENTS.stopVideo, () => {
        console.log('Room event: Client stop video');
        hide(stopVideoButton);
        show(startVideoButton);
        setVideoButtonsDisabled(false);
        isVideoPrivacyActive = false;
        hideClassElements('videoMenuBar');
        // if (isParticipantsListOpen) getRoomParticipants();
        video = false;
        syncWakeLockDebounced();
        syncGestureHandRaise();
    });
    rc.on(RoomClient.EVENTS.startScreen, () => {
        console.log('Room event: Client start screen');
        hide(startScreenButton);
        show(stopScreenButton);
        hideClassElements('videoMenuBar');
        // if (isParticipantsListOpen) getRoomParticipants();
        screen = true;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.pauseScreen, () => {
        console.log('Room event: Client pause screen');
        hide(startScreenButton);
        show(stopScreenButton);
        hideClassElements('videoMenuBar');
        screen = false;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.resumeScreen, () => {
        console.log('Room event: Client resume screen');
        hide(stopScreenButton);
        show(startScreenButton);
        hideClassElements('videoMenuBar');
        screen = true;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.stopScreen, () => {
        console.log('Room event: Client stop screen');
        hide(stopScreenButton);
        show(startScreenButton);
        hideClassElements('videoMenuBar');
        // if (isParticipantsListOpen) getRoomParticipants();
        screen = false;
        syncWakeLockDebounced();
    });
    rc.on(RoomClient.EVENTS.roomLock, () => {
        console.log('Room event: Client lock room');
        hide(lockRoomButton);
        show(unlockRoomButton);
        isRoomLocked = true;
        syncShareCardPassword();
    });
    rc.on(RoomClient.EVENTS.roomUnlock, () => {
        console.log('Room event: Client unlock room');
        hide(unlockRoomButton);
        show(lockRoomButton);
        isRoomLocked = false;
        syncShareCardPassword();
    });
    rc.on(RoomClient.EVENTS.lobbyOn, () => {
        console.log('Room event: Client room lobby enabled');
        if (isRulesActive && !isPresenter) {
            hide(lobbyButton);
        }
        sound('lobby');
        isLobbyEnabled = true;
    });
    rc.on(RoomClient.EVENTS.lobbyOff, () => {
        console.log('Room event: Client room lobby disabled');
        isLobbyEnabled = false;
    });
    rc.on(RoomClient.EVENTS.joinLockOn, () => {
        console.log('Room event: Client room locked for new participants');
        isJoinLocked = true;
        updateJoinLockButtons();
    });
    rc.on(RoomClient.EVENTS.joinLockOff, () => {
        console.log('Room event: Client room unlocked for new participants');
        isJoinLocked = false;
        updateJoinLockButtons();
    });
    rc.on(RoomClient.EVENTS.hostOnlyRecordingOn, () => {
        if (isRulesActive && !isPresenter) {
            console.log('Room event: host only recording enabled');
            // Stop recording ...
            if (rc.isRecording() || rc.hasActiveRecorder()) {
                rc.saveRecording('Room event: host only recording enabled, going to stop recording');
            }
            hide(startRecButton);
            hide(recordingActionButton);
            hide(recordingTypeField);
            hide(roomHostOnlyRecording);
            hide(roomRecordingOptions);
            hide(roomRecordingServer);
            show(recordingMessage);
            hostOnlyRecording = true;
            refreshServerRecordingButtons();
        }
    });
    rc.on(RoomClient.EVENTS.hostOnlyRecordingOff, () => {
        if (isRulesActive && !isPresenter) {
            console.log('Room event: host only recording disabled');
            show(startRecButton);
            show(recordingActionButton);
            if (!rc.recording?.recServerSide) show(recordingTypeField);
            hide(roomHostOnlyRecording);
            hide(recordingMessage);
            hostOnlyRecording = false;
            refreshServerRecordingButtons();
        }
    });
    rc.on(RoomClient.EVENTS.startRTMP, () => {
        console.log('Room event: RTMP started');
        hide(startRtmpButton);
        show(stopRtmpButton);
        setRtmpLive('file');
    });
    rc.on(RoomClient.EVENTS.stopRTMP, () => {
        console.log('Room event: RTMP stopped');
        hide(stopRtmpButton);
        show(startRtmpButton);
        setRtmpLive(null);
    });
    rc.on(RoomClient.EVENTS.endRTMP, () => {
        console.log('Room event: RTMP ended');
        hide(stopRtmpButton);
        show(startRtmpButton);
        setRtmpLive(null);
    });
    rc.on(RoomClient.EVENTS.startRTMPfromURL, () => {
        console.log('Room event: RTMP from URL started');
        hide(startRtmpURLButton);
        show(stopRtmpURLButton);
        setRtmpLive('url');
    });
    rc.on(RoomClient.EVENTS.stopRTMPfromURL, () => {
        console.log('Room event: RTMP from URL stopped');
        hide(stopRtmpURLButton);
        show(startRtmpURLButton);
        setRtmpLive(null);
    });
    rc.on(RoomClient.EVENTS.endRTMPfromURL, () => {
        console.log('Room event: RTMP from URL ended');
        hide(stopRtmpURLButton);
        show(startRtmpURLButton);
        setRtmpLive(null);
    });
    rc.on(RoomClient.EVENTS.exitRoom, () => {
        if (isExiting) return;

        console.log('Room event: Client leave room');

        handGestureManager?.dispose();
        leaveRoom(false); // Don't touch :)
    });
}

// ####################################################
// HAND GESTURE (open palm held for 2s raises/lowers the hand)
// ####################################################

function createGestureHandProgress(parentWrap) {
    if (!parentWrap) return null;
    const existing = parentWrap.querySelector('.gesture-hand-progress');
    if (existing) return { container: existing, fillCircle: existing.querySelector('.gesture-hand-circle-fill') };

    const container = document.createElement('div');
    container.className = 'gesture-hand-progress';
    container.setAttribute('hidden', '');
    container.setAttribute('aria-hidden', 'true');

    const icon = document.createElement('div');
    icon.className = 'gesture-hand-icon';
    icon.innerText = '✋';

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'gesture-hand-svg');
    svg.setAttribute('viewBox', '0 0 36 36');

    const createCircle = (className) => {
        const circle = document.createElementNS(svgNS, 'circle');
        circle.setAttribute('class', className);
        circle.setAttribute('cx', '18');
        circle.setAttribute('cy', '18');
        circle.setAttribute('r', '15.9155');
        svg.appendChild(circle);
        return circle;
    };
    createCircle('gesture-hand-circle-bg');
    const fillCircle = createCircle('gesture-hand-circle-fill');

    container.appendChild(icon);
    container.appendChild(svg);
    parentWrap.appendChild(container);

    return { container, fillCircle };
}

function setGestureHandRaise(enabled) {
    gestureHandRaiseEnabled = Boolean(enabled);
    localStorageSettings.gesture_hand_raise = gestureHandRaiseEnabled;
    lS.setSettings(localStorageSettings);
    refreshGestureHandRaiseSwitches();
    syncGestureHandRaise();
}

// Quick switches in the raise hand and camera menus (desktop), the setting itself lives in Settings > Video
function isGestureHandRaiseAvailable() {
    return typeof HandGesture !== 'undefined' && !!BUTTONS.main.raiseHandButton && !rc?.isGuestFeatureOff?.('hand');
}

function refreshGestureHandRaiseSwitches() {
    switchGestureHandRaise.checked = gestureHandRaiseEnabled;
    document.querySelectorAll('.gesture-hand-raise-switch').forEach((el) => (el.checked = gestureHandRaiseEnabled));
}

function onGestureHandRaiseTrigger() {
    if (isRulesActive && !isPresenter && !BUTTONS.main.raiseHandButton) {
        userLog('warning', 'The presenter has disabled your ability to raise your hand', 'top-end');
        return;
    }
    hand ? lowerHandButton.click() : raiseHandButton.click();
}

function syncGestureHandRaise() {
    if (typeof HandGesture === 'undefined') return;

    if (!gestureHandRaiseEnabled || rc?.isGuestFeatureOff?.('hand')) {
        // Setting turned off: also free the worker and the model
        handGestureManager?.dispose();
        return;
    }

    const myVideoEl = rc?.localVideoElement;
    if (!video || !myVideoEl || !myVideoEl.isConnected) {
        handGestureManager?.stop();
        return;
    }

    if (!handGestureManager) {
        handGestureManager = new HandGesture.HandGestureManager();
    }

    // The camera tile is rebuilt on every (re)produce, so bind to the current one
    const progressUI = createGestureHandProgress(myVideoEl.parentElement);
    handGestureManager.attachElements({
        video: myVideoEl,
        progressContainer: progressUI?.container || null,
        progressFill: progressUI?.fillCircle || null,
        onTrigger: onGestureHandRaiseTrigger,
    });

    handGestureManager.start();
}

// ####################################################
// UTILITY
// ####################################################

function initLeaveMeeting() {
    if (!rc) return openURL('/newroom');
    return completeRoomExit(false, false, '/newroom');
}

async function leaveRoom(allowCancel = true, disconnectAll = false, ejectReason = '') {
    if (isLeavingRoom || isExiting) return;
    // Already confirmed: the others must not wait for the rating question or for the recording to be saved
    if (disconnectAll && isPresenter) rc.ejectAllOnLeave(ejectReason);
    return survey && survey.enabled
        ? leaveFeedback(allowCancel, disconnectAll, ejectReason)
        : completeRoomExit(disconnectAll, false, null, ejectReason);
}

async function runRoomExit(onReady) {
    if (isLeavingRoom || isExiting) return;
    isLeavingRoom = true;
    const previousRecShowInfo = recShowInfo;
    const showProgress = rc.isRecording() || rc.hasActiveRecorder() || rc.hasPendingRecordingSave();
    try {
        recShowInfo = false;
        if (showProgress && !rc.isAwaitingRecordingDownload()) rc.popupRecordingOnLeaveRoom();
        try {
            await rc.saveRecording('Saving recording before leaving the room');
        } catch (error) {
            console.error('Cannot leave before recording is saved:', error);
            const result = await Swal.fire({
                background: swalBackground,
                icon: 'error',
                title: 'Recording save failed',
                text: 'Your recording could not be saved. Stay in the meeting or leave without saving?',
                showDenyButton: true,
                confirmButtonText: 'Stay in meeting',
                denyButtonText: 'Leave without saving',
                allowOutsideClick: false,
                allowEscapeKey: false,
            });
            if (!result.isDenied) return;
        }
        if (showProgress) Swal.close();
        return await onReady();
    } finally {
        recShowInfo = previousRecShowInfo;
        isLeavingRoom = false;
    }
}

function completeRoomExit(disconnectAll = false, rateExperience = false, exitUrl = null, ejectReason = '') {
    return runRoomExit(() => {
        if (rateExperience || exitUrl) {
            isExiting = true;
            endRoomSession();
            rc.exitRoom(disconnectAll, ejectReason);
            openURL(exitUrl || survey.url);
        } else {
            redirectOnLeave(disconnectAll, ejectReason);
        }
    });
}

function leaveFeedback(allowCancel, disconnectAll = false, ejectReason = '') {
    return Swal.fire({
        allowOutsideClick: false,
        allowEscapeKey: false,
        showDenyButton: true,
        showCancelButton: allowCancel,
        reverseButtons: true,
        focusConfirm: !allowCancel,
        focusCancel: allowCancel,
        background: swalBackground,
        imageUrl: image.feedback,
        position: 'center',
        title: 'Leave the meeting?',
        text: 'You can optionally rate your MiroTalk experience before you go.',
        confirmButtonText: 'Leave without rating',
        denyButtonText: 'Leave & rate',
        cancelButtonText: 'Stay in meeting',
        customClass: {
            popup: 'mirotalk-leave-feedback-popup',
        },
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            return completeRoomExit(disconnectAll, false, null, ejectReason);
        } else if (result.isDenied) {
            return completeRoomExit(disconnectAll, true, null, ejectReason);
        }
    });
}

function redirectOnLeave(disconnectAll = false, ejectReason = '') {
    isExiting = true;
    endRoomSession();
    rc.exitRoom(disconnectAll, ejectReason);

    const url = new URL(redirect && redirect.enabled ? redirect.url : '/newroom', window.location.href).href;
    const target = isEmbedded
        ? window.parent
        : getQueryParam('mirotalk_widget') === '1' && window.opener && !window.opener.closed
          ? window.opener
          : null;

    if (target) {
        const requestId = `${Date.now()}-${Math.random()}`;
        let acknowledged = false;
        const handleAcknowledgment = (event) => {
            if (event.source !== target || event.data?.type !== 'mirotalk:redirect-ack' || event.data.id !== requestId)
                return;

            acknowledged = true;
            window.removeEventListener('message', handleAcknowledgment);
            if (!isEmbedded) window.close();
        };

        window.addEventListener('message', handleAcknowledgment);
        target.postMessage({ type: 'mirotalk:redirect', url, id: requestId }, '*');
        setTimeout(() => {
            window.removeEventListener('message', handleAcknowledgment);
            // Host did not ack: stay inside the frame and load the destination there
            if (!acknowledged) openURL(url);
        }, 500);
        return;
    }

    openURL(url);
}

function userLog(icon, message, position = 'top-end', timer = 3000) {
    return showSwalToast({
        background: swalBackground,
        position: position,
        timer: timer,
        timerProgressBar: timer > 1800,
        pauseOnHover: timer > 1800,
        queue: timer > 1800,
        icon: icon,
        title: message,
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
}

function saveDataToFile(dataURL, fileName) {
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = dataURL;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        window.URL.revokeObjectURL(dataURL);
    }, 100);
}

function saveObjToJsonFile(dataObj, name) {
    console.log('Save data', { dataObj: dataObj, name: name });
    const dataTime = getDataTimeString();
    let a = document.createElement('a');
    a.href = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(dataObj, null, 1));
    a.download = `${dataTime}-${name}.txt`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
    }, 100);
    sound('download');
}

function getDataTimeString() {
    const d = new Date();
    const date = d.toISOString().split('T')[0];
    const time = d.toTimeString().split(' ')[0];
    return `${date}-${time}`;
}

function getDataTimeStringFormat() {
    const d = new Date();
    const date = d.toISOString().split('T')[0].replace(/-/g, '_');
    const time = d.toTimeString().split(' ')[0].replace(/:/g, '_');
    return `${date}_${time}`;
}

function getUUID() {
    const uuid4 = ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
        (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
    );
    if (window.localStorage.uuid) {
        return window.localStorage.uuid;
    }
    window.localStorage.uuid = uuid4;
    return uuid4;
}

function handleButtonsBar() {
    const showButtonsHandler = () => showButtons();
    // Touch: show on tap, not on touchstart, so pinch/pan gestures (screen share zoom) never resize the grid mid-gesture
    isDesktopDevice
        ? document.body.addEventListener('mousemove', showButtonsHandler)
        : document.body.addEventListener('click', showButtonsHandler);
    window.addEventListener('resize', syncButtonsBarSize);
    // Show/hide, buttons added or removed, wrapping and position changes all resize the bar
    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => {
            syncButtonsBarReserve();
            requestAnimationFrame(syncButtonsBarSize);
        }).observe(bottomButtons);
    }
}

// Sizes of the buttons bar, biggest first. minButton: how far its buttons may shrink before trying the next size.
const BUTTONS_BAR_SIZES = [
    { name: 'full' },
    { name: 'small', minButton: 38 },
    { name: 'compact', minButton: 28 }, // Secondary buttons move into the settings extra menu
];
const BUTTONS_BAR_MARGIN = 8;
const PHONE_MAX_WIDTH = 500;

// Fit the bar in the free space: window width (minus a pinned side panel), or height when the bar is vertical
function syncButtonsBarSize() {
    if (!bottomButtons.offsetWidth) return; // Hidden: synced again when shown
    const isVertical = bottomButtons.dataset.position === 'vertical';
    const space = getButtonsBarSpace(isVertical);
    const buttonSize = isVertical ? '--toolbar-btn-height' : '--toolbar-btn-width';
    const sizes = window.innerWidth <= PHONE_MAX_WIDTH ? BUTTONS_BAR_SIZES.slice(-1) : BUTTONS_BAR_SIZES;

    bottomButtons.style.setProperty('--toolbar-space', `${space}px`);
    delete bottomButtons.dataset.wrap;

    for (const { name, minButton } of sizes) {
        bottomButtons.dataset.size = name;
        bottomButtons.style.removeProperty('--toolbar-btn-width');
        bottomButtons.style.removeProperty('--toolbar-btn-height');
        placeToolbarOverflow(name === 'compact');

        const excess = (isVertical ? bottomButtons.offsetHeight : bottomButtons.offsetWidth) - space;
        if (excess <= 0) return;
        if (!minButton) continue;

        const button = parseFloat(getComputedStyle(bottomButtons).getPropertyValue(buttonSize));
        const fitted = Math.floor(button - excess / countButtonsBarButtons());
        bottomButtons.style.setProperty(buttonSize, `${Math.max(fitted, minButton)}px`);
        if (fitted >= minButton) return;
    }
    bottomButtons.dataset.wrap = '';
}

function getButtonsBarSpace(isVertical) {
    if (isVertical) return window.innerHeight - BUTTONS_BAR_MARGIN * 2;
    // From the variable, not from the computed left: that one is animated while a panel is pinned
    const left = getComputedStyle(document.documentElement).getPropertyValue('--bottom-btns-left');
    const center = (window.innerWidth * (parseFloat(left) || 50)) / 100;
    return Math.floor(Math.min(center, window.innerWidth - center) * 2) - BUTTONS_BAR_MARGIN * 2;
}

// Main buttons only: the chevrons, the menus and the effects badge keep their size
function countButtonsBarButtons() {
    const buttons = bottomButtons.querySelectorAll(':scope > button, :scope > div > button:not(.vfx-toolbar-off-btn)');
    return [...buttons].filter((btn) => btn.offsetWidth).length || 1;
}

// Reserve room under the video grid only while the bottom bar is kept visible ("Buttons always visible"),
// so tiles never sit behind it. When the bar auto-hides on mouse move, the grid stays still.
let buttonsBarReserve = 0;

function syncButtonsBarReserve() {
    const isBottomBar = bottomButtons.dataset.position !== 'vertical';
    const barHeight = isBottomBar && localStorageSettings.keep_buttons_visible ? bottomButtons.offsetHeight : 0;
    const reserve = barHeight ? Math.ceil(barHeight + parseFloat(getComputedStyle(bottomButtons).marginBottom) + 6) : 0;
    if (reserve === buttonsBarReserve) return;
    buttonsBarReserve = reserve;
    animateVideoLayout();
    document.documentElement.style.setProperty('--buttons-bar-reserve', `${reserve}px`);
    if (prefersReducedMotion()) resizeVideoMedia();
}

// Position the toolbar menus against the whole split button, not only its chevron, so they line up with
// the main button and flip only when they really don't fit. Must run before the instances are created.
function anchorSplitMenus() {
    bottomButtons.querySelectorAll('.split-btn').forEach((split) => {
        const toggle = split.querySelector('.device-dropdown-toggle');
        if (toggle) new bootstrap.Dropdown(toggle, { reference: split });
    });
}

function handleDropdownHover(dropdownElement = null) {
    const supportsHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!supportsHover) return;

    const dropdowns = dropdownElement ? dropdownElement : document.querySelectorAll('.dropdown');
    console.log(`Dropdown found: ${dropdowns.length}`);

    dropdowns.forEach((dropdown) => {
        const toggle = dropdown.querySelector('.dropdown-toggle');
        const menu = dropdown.querySelector('.dropdown-menu');

        if (!toggle || !menu) return;

        let timeoutId;

        // The menu may be portaled to <body> while open (participants list), so it is not always inside the dropdown.
        // Only schedule a close when the pointer really leaves both, e.g. not when moving from the menu back onto the toggle (#282).
        const isInside = (node) => !!node && (dropdown.contains(node) || menu.contains(node));

        const hideDropdown = (e) => {
            if (isInside(e.relatedTarget)) return;
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => {
                const bsDropdown = bootstrap.Dropdown.getInstance(toggle);
                if (bsDropdown) {
                    bsDropdown.hide();
                }
            }, 200);
        };

        dropdown.addEventListener('mouseenter', () => {
            clearTimeout(timeoutId);
            const bsDropdown = bootstrap.Dropdown.getInstance(toggle) || new bootstrap.Dropdown(toggle);
            bsDropdown.show();
        });

        dropdown.addEventListener('mouseleave', hideDropdown);

        menu.addEventListener('mouseenter', () => {
            clearTimeout(timeoutId);
        });

        menu.addEventListener('mouseleave', hideDropdown);

        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
        });
    });
}

function showButtons() {
    if (
        wbIsBgTransparent ||
        isButtonsBarOver ||
        isButtonsVisible ||
        rc.isVideoBarDropDownOpen ||
        (isMobileDevice && rc.isChatOpen) ||
        (isMobileDevice && rc.isMySettingsOpen)
    )
        return;
    setButtonsBarVisible(true);
}

function setButtonsBarVisible(visible) {
    const isShowing = visible && bottomButtons.style.display !== 'flex';
    bottomButtons.style.display = visible ? 'flex' : 'none';
    if (isShowing) syncButtonsBarSize();
    toggleClassElements('username', visible ? 'flex' : 'none');
    toggleVideoEffectsBadges(visible);
    isButtonsVisible = visible;
}

function checkButtonsBar() {
    if (localStorageSettings.keep_buttons_visible) {
        setButtonsBarVisible(true);
    } else if (!isButtonsBarOver) {
        setButtonsBarVisible(false);
    }
    setTimeout(() => {
        checkButtonsBar();
    }, 10000);
}

function toggleClassElements(className, displayState) {
    const elements = rc.getEcN(className);
    for (let i = 0; i < elements.length; i++) {
        elements[i].style.display = displayState;
    }
}

// The "Effects on" badge sits above the peer name and follows its visibility
function toggleVideoEffectsBadges(visible) {
    document.querySelectorAll('.vfx-on-badge').forEach((badge) => {
        badge.style.display = visible ? '' : 'none';
    });
}

function hideClassElements(className) {
    const elements = rc.getEcN(className);
    for (let i = 0; i < elements.length; i++) {
        hide(elements[i]);
    }
    setCamerasBorderNone();
}

function setCamerasBorderNone() {
    const cameras = rc.getEcN('Camera');
    for (let i = 0; i < cameras.length; i++) {
        cameras[i].style.setProperty('border', 'none', 'important');
    }
}

function hideVideoMenuBar(videoBarId) {
    const videoMenuBar = rc.getEcN('videoMenuBar');
    for (let i = 0; i < videoMenuBar.length; i++) {
        const menuBar = videoMenuBar[i];
        if (menuBar.id != videoBarId) {
            // Drop an unfinished entrance so it doesn't replay when the bar is shown again (or kept visible)
            menuBar.classList.remove('animate__animated', 'animate__fadeInDown', 'animate__fadeIn');
            hide(menuBar);
        }
    }
}

// Camera tile controls hide when the pointer rests: without a mouse, a tap on the tile shows them again
function initTileControls() {
    const hideTapped = () => {
        document.querySelectorAll('.tile-center-bar:not(.hidden)').forEach((bar) => hide(bar));
        setCamerasBorderNone();
    };
    new TileControls(rc.isDesktopDevice ? undefined : hideTapped);
}

// https://animate.style

function animateCSS(element, animation, prefix = 'animate__') {
    return new Promise((resolve, reject) => {
        const animationName = `${prefix}${animation}`;
        element.classList.add(`${prefix}animated`, animationName);
        function handleAnimationEnd(event) {
            event.stopPropagation();
            element.classList.remove(`${prefix}animated`, animationName);
            resolve('Animation ended');
        }
        element.addEventListener('animationend', handleAnimationEnd, { once: true });
    });
}

function setAudioButtonsDisabled(disabled) {
    startAudioButton.disabled = disabled;
    stopAudioButton.disabled = disabled;
}

function setVideoButtonsDisabled(disabled) {
    startVideoButton.disabled = disabled;
    stopVideoButton.disabled = disabled;
}

function setSpeakerVolume(value) {
    const volume = Math.min(100, Math.max(0, Number(value) || 0));

    if (speakerVolume) speakerVolume.value = volume;
    if (speakerVolumeValue) speakerVolumeValue.textContent = `${volume}%`;

    const menuSlider = getId('deviceMenuSpeakerVolume');
    if (menuSlider) menuSlider.value = volume;
    const menuValue = getId('deviceMenuSpeakerVolumeValue');
    if (menuValue) menuValue.textContent = `${volume}%`;

    if (rc) rc.setMasterOutputVolume(volume / 100);
}

async function playSpeaker(deviceId = null, name, path = '../sounds/') {
    const selectedDeviceId = deviceId || audioOutputSelect?.value;
    if (selectedDeviceId) {
        const sound = path + name + '.wav';
        const audioToPlay = new Audio(sound);
        try {
            if (typeof audioToPlay.setSinkId === 'function') {
                await audioToPlay.setSinkId(selectedDeviceId);
            }
            audioToPlay.volume = 0.5 * (rc ? rc.masterOutputVolume : 1);
            await audioToPlay.play();
        } catch (err) {
            console.error('Cannot play test sound:', err);
        }
    } else {
        sound(name, { force: true });
    }
}

function getSoundEventsState() {
    return {
        config: BUTTONS.sounds,
        choices: localStorageSettings.sound_events,
        isBroadcasting: isBroadcastingEnabled,
    };
}

/**
 * Play a meeting sound, if the user wants to hear it
 * @param {string} name sound file name
 * @param {object} options
 * @param {string} options.event SoundEvents event, when the file name alone does not identify it
 * @param {boolean} options.force play it whatever the sound settings are
 */
async function sound(name, { event, force = false, path = '../sounds/', ext = '.wav' } = {}) {
    if (!force && (!isSoundEnabled || !SoundEvents.shouldPlay(name, event, getSoundEventsState()))) return;
    const sound = path + name + ext;
    if (window.NotificationSounds?.play(sound)) return;
    const audio = new Audio(sound);
    try {
        audio.volume = 0.5;
        await audio.play();
    } catch (err) {
        return false;
    }
}

function isValidEmail(email) {
    const emailRegex = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
    return emailRegex.test(email);
}

function isValidAvatarURL(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

async function isImageURL(url) {
    if (!url) return false;
    try {
        const response = await fetch(url, { method: 'HEAD' });
        const contentType = response.headers.get('content-type');
        return contentType && contentType.startsWith('image/');
    } catch {
        return false;
    }
}

function isMobile(userAgent) {
    return !!/Android|webOS|iPhone|iPad|iPod|BB10|BlackBerry|IEMobile|Opera Mini|Mobile|mobile/i.test(userAgent || '');
}

function isTablet(userAgent) {
    return /(ipad|tablet|(android(?!.*mobile))|(windows(?!.*phone)(.*touch))|kindle|playbook|silk|(puffin(?!.*(IP|AP|WP))))/.test(
        userAgent
    );
}

function isIpad(userAgent) {
    return /macintosh/.test(userAgent) && 'ontouchend' in document;
}

function isDesktop() {
    return !isMobileDevice && !isTabletDevice && !isIPadDevice;
}

function openURL(url, blank = false) {
    blank ? window.open(url, '_blank') : (window.location.href = url);
}

function bytesToSize(bytes) {
    let sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes == 0) return '0 Byte';
    let i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
    return Math.round(bytes / Math.pow(1024, i), 2) + ' ' + sizes[i];
}

function setCookie(name, value, expDays) {
    let date = new Date();
    date.setTime(date.getTime() + expDays * 24 * 60 * 60 * 1000);
    const expires = 'expires=' + date.toUTCString();
    document.cookie = name + '=' + value + '; ' + expires + '; path=/';
}

function getCookie(cName) {
    const name = cName + '=';
    let cDecoded = document.cookie;
    try {
        cDecoded = decodeURIComponent(document.cookie);
    } catch (error) {
        console.warn('Malformed cookie encoding detected, using raw cookie string', error);
    }
    const cArr = cDecoded.split('; ');
    let res;
    cArr.forEach((val) => {
        if (val.indexOf(name) === 0) res = val.substring(name.length);
    });
    return res;
}

function isHtml(str) {
    var a = document.createElement('div');
    a.innerHTML = str;
    for (var c = a.childNodes, i = c.length; i--;) {
        if (c[i].nodeType == 1) return true;
    }
    return false;
}

function handleClickOutside(targetElement, triggerElement, callback, minWidth = 0) {
    document.addEventListener('click', (e) => {
        if (minWidth && window.innerWidth > minWidth) return;
        let el = e.target;
        let shouldExclude = false;
        while (el) {
            if (el instanceof HTMLElement && (el === targetElement || el === triggerElement)) {
                shouldExclude = true;
                break;
            }
            el = el.parentElement;
        }
        if (!shouldExclude) callback();
    });
}

function getId(id) {
    return document.getElementById(id);
}

// ####################################################
// SETTINGS EXTRA (buttons dropdown)
// ####################################################

function setupSettingsExtraDropdown() {
    if (!settingsSplit || !settingsExtraDropdown || !settingsExtraToggle || !settingsExtraMenu) return;

    // TODO improve me.....
    if (BUTTONS.main.extraButton) {
        show(settingsExtraDropdown);
        show(settingsExtraMenu);
    } else {
        hide(settingsExtraDropdown);
        hide(settingsExtraMenu);
        elemDisplay(noExtraButtons, true);
        settingsButton.style.borderRadius = '10px';
    }

    let showTimeout;
    let hideTimeout;

    function showMenu() {
        clearTimeout(hideTimeout);
        show(settingsExtraMenu);
    }
    function hideMenu() {
        clearTimeout(showTimeout);
        hide(settingsExtraMenu);
    }

    settingsExtraToggle.addEventListener('click', function (e) {
        e.stopPropagation();
        !settingsExtraMenu.classList.contains('hidden') ? hideMenu() : showMenu();
    });

    const supportsHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (supportsHover) {
        let closeTimeout;
        const cancelClose = () => {
            if (!closeTimeout) return;
            clearTimeout(closeTimeout);
            closeTimeout = null;
        };
        const scheduleClose = () => {
            cancelClose();
            closeTimeout = setTimeout(() => hideMenu(), 180);
        };
        settingsExtraToggle.addEventListener('mouseenter', () => {
            cancelClose();
            showMenu();
        });
        settingsExtraToggle.addEventListener('mouseleave', scheduleClose);
        settingsExtraMenu.addEventListener('mouseenter', cancelClose);
        settingsExtraMenu.addEventListener('mouseleave', scheduleClose);
    }

    // Prevent closing when clicking inside the menu
    settingsExtraMenu.addEventListener('click', function (e) {
        e.stopPropagation();
    });

    document.addEventListener('click', function (e) {
        if (!settingsExtraToggle.contains(e.target) && !settingsExtraMenu.contains(e.target)) {
            hideMenu();
        }
    });

    // Auto-hide group headers/dividers when all their buttons are hidden
    setupToolbarOverflow();
    updateSettingsExtraGroups();
    const observer = new MutationObserver(updateSettingsExtraGroups);
    [...settingsExtraMenu.querySelectorAll('button'), ...TOOLBAR_OVERFLOW_BUTTONS()].forEach((btn) => {
        observer.observe(btn, { attributes: true, attributeFilter: ['class', 'style'] });
    });
    // The moderator hides buttons to the guests with classes on the body
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

// When the buttons bar is compact these leave the toolbar for the top of the settings extra menu, so the bar fits one row.
const TOOLBAR_OVERFLOW_BUTTONS = () => [swapCameraButton, startScreenButton, stopScreenButton].filter(Boolean);

let toolbarOverflowHomes = null;

function setupToolbarOverflow() {
    if (!getId('toolbarOverflowGroup') || !BUTTONS.main.extraButton) return;
    toolbarOverflowHomes = TOOLBAR_OVERFLOW_BUTTONS().map((btn) => {
        const home = document.createComment(btn.id);
        btn.before(home);
        return { btn, home };
    });
    syncButtonsBarSize();
}

function placeToolbarOverflow(isCompact) {
    if (!toolbarOverflowHomes?.length) return;
    if (settingsExtraMenu.contains(toolbarOverflowHomes[0].btn) === isCompact) return;
    if (isCompact) getId('toolbarOverflowGroup').after(...toolbarOverflowHomes.map(({ btn }) => btn));
    else toolbarOverflowHomes.forEach(({ btn, home }) => home.after(btn));
    updateSettingsExtraGroups();
}

function updateSettingsExtraGroups() {
    settingsExtraMenu.querySelectorAll('.extra-menu-group').forEach((header) => {
        const ids = (header.dataset.buttons || '').split(',');
        const anyVisible = ids.some((id) => {
            const btn = document.getElementById(id.trim());
            return btn && settingsExtraMenu.contains(btn) && getComputedStyle(btn).display !== 'none';
        });
        header.style.display = anyVisible ? '' : 'none';
    });
    settingsExtraMenu.querySelectorAll('.extra-menu-divider').forEach((div) => {
        let prev = div.previousElementSibling;
        while (prev && !prev.classList.contains('extra-menu-group')) {
            prev = prev.previousElementSibling;
        }
        let next = div.nextElementSibling;
        while (next && !next.classList.contains('extra-menu-group')) {
            next = next.nextElementSibling;
        }
        const prevVisible = prev && prev.style.display !== 'none';
        const nextVisible = next && next.style.display !== 'none';
        div.style.display = prevVisible && nextVisible ? '' : 'none';
    });
}

// ####################################################
// QUICK DEVICE SWITCH (Start Audio/Video dropdowns)
// ####################################################

function restoreSplitButtonsBorderRadius() {
    // On mobile the device chevrons are hidden, so round only the mic/camera splits.
    // Other splits (participants, settings) keep their visible chevron and split shape.
    document.querySelectorAll('#bottomButtons #startAudioSplit, #bottomButtons #startVideoSplit').forEach((group) => {
        group.querySelectorAll('button').forEach((button) => {
            button.style.setProperty('border-radius', '10px', 'important');
        });
        const toggle = group.querySelector('.device-dropdown-toggle');
        if (toggle) toggle.style.setProperty('border-left', 'none', 'important');
    });
}

function setupQuickDeviceSwitchDropdowns() {
    // For now keep this feature only for desktop devices
    if (!isDesktopDevice) {
        restoreSplitButtonsBorderRadius();
        return;
    }

    if (
        !startVideoBtn ||
        !startAudioBtn ||
        !stopVideoBtn ||
        !stopAudioBtn ||
        !videoDropdown ||
        !audioDropdown ||
        !videoToggle ||
        !audioToggle
    ) {
        return;
    }

    function syncVisibility() {
        // Keep dropdown visible while either Start or Stop button is visible and the devices are usable
        const showVideo =
            isEnumerateVideoDevices &&
            (!startVideoBtn.classList.contains('hidden') || !stopVideoBtn.classList.contains('hidden'));
        const showAudio =
            isEnumerateAudioDevices &&
            (!startAudioBtn.classList.contains('hidden') || !stopAudioBtn.classList.contains('hidden'));
        videoDropdown.classList.toggle('hidden', !showVideo);
        audioDropdown.classList.toggle('hidden', !showAudio);
    }

    function createDeviceAudioMeter() {
        const meter = document.createElement('span');
        meter.className = 'device-menu-audio-meter';
        const barEls = [];
        for (let i = 0; i < 8; i++) {
            const bar = document.createElement('span');
            bar.className = 'device-meter-bar';
            meter.appendChild(bar);
            barEls.push(bar);
        }
        return { meter, barEls };
    }

    // Live audio input level meters shown next to each microphone in the audio device menu.
    // Uses a single AudioContext and one analyser per device; runs only while the menu is open.
    // The selected microphone is metered from the live mic track: Chrome (macOS) can't open a device
    // that is already capturing with different audio processing (NotReadableError), and a second open
    // capture would also pin the processing of the next mic re-capture.
    const audioMeterManager = {
        active: false,
        rafId: null,
        audioContext: null,
        meters: new Map(), // deviceId -> { stream, track, shared, source, analyser, dataArray }
        barTargets: new Map(), // deviceId -> [barEl, ...]
        failed: new Set(), // devices that could not be opened, not retried until the menu reopens
        pending: new Set(),
        groupIds: new Map(),
        holdSelected: false, // a mic switch is in progress: never open the selected device
        lastRefresh: 0,

        async ensureContext() {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            if (!this.audioContext || this.audioContext.state === 'closed') {
                this.audioContext = new AC();
            }
            if (this.audioContext.state === 'suspended') {
                try {
                    await this.audioContext.resume();
                } catch (err) {
                    /* ignore */
                }
            }
            return this.audioContext;
        },

        setBarTargets(entries) {
            this.barTargets.clear();
            entries.forEach(({ deviceId, barEls }) => {
                if (deviceId) this.barTargets.set(deviceId, barEls);
            });
        },

        async loadGroupIds() {
            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                this.groupIds.clear();
                devices
                    .filter((d) => d.kind === 'audioinput' && d.deviceId)
                    .forEach((d) => this.groupIds.set(d.deviceId, d.groupId));
            } catch (err) {
                /* ignore */
            }
        },

        // The selected microphone, or the default/communications alias pointing to the same device
        isSelectedMicrophone(deviceId) {
            const selected = microphoneSelect?.value;
            if (!selected) return false;
            if (deviceId === selected) return true;
            const aliases = ['default', 'communications'];
            if (!aliases.includes(deviceId) && !aliases.includes(selected)) return false;
            const groupId = this.groupIds.get(deviceId);
            return !!groupId && groupId === this.groupIds.get(selected);
        },

        isMicrophoneOpen() {
            return audio || this.holdSelected || rc.producerExist(RoomClient.mediaType.audio);
        },

        async start(entries) {
            if (!isAudioContextSupported()) return;
            this.active = true;
            this.setBarTargets(entries);
            await this.loadGroupIds();
            await this.refresh();
            if (this.active && !this.rafId) {
                this.rafId = requestAnimationFrame(() => this.tick());
            }
        },

        async refresh() {
            this.lastRefresh = Date.now();
            for (const deviceId of Array.from(this.barTargets.keys())) {
                if (!this.active) return;
                await this.syncMeter(deviceId);
            }
        },

        async syncMeter(deviceId) {
            if (this.pending.has(deviceId)) return;
            const selected = this.isSelectedMicrophone(deviceId);
            const liveTrack = selected ? rc.getMicrophoneInputTrack() : null;
            const meter = this.meters.get(deviceId);
            if (meter) {
                const stale =
                    meter.track.readyState === 'ended' ||
                    (meter.shared ? meter.track !== liveTrack : selected && this.isMicrophoneOpen());
                if (!stale) return;
                this.release(deviceId);
            }
            if (selected && this.isMicrophoneOpen()) {
                if (liveTrack) await this.addMeter(deviceId, new MediaStream([liveTrack]), liveTrack, true);
                return;
            }
            if (this.failed.has(deviceId)) return;
            this.pending.add(deviceId);
            try {
                await this.createMeter(deviceId);
            } finally {
                this.pending.delete(deviceId);
            }
        },

        async createMeter(deviceId) {
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        deviceId: { exact: deviceId },
                        echoCancellation: false,
                        noiseSuppression: false,
                        autoGainControl: false,
                    },
                });
            } catch (err) {
                this.failed.add(deviceId);
                console.warn('Audio meter init failed for device', deviceId, err);
                return;
            }
            // The menu closed, or this device became the open microphone, while the capture was starting
            if (!this.active || (this.isSelectedMicrophone(deviceId) && this.isMicrophoneOpen())) {
                stream.getTracks().forEach((t) => t.stop());
                return;
            }
            const added = await this.addMeter(deviceId, stream, stream.getAudioTracks()[0], false);
            if (!added) stream.getTracks().forEach((t) => t.stop());
        },

        async addMeter(deviceId, stream, track, shared) {
            const ctx = await this.ensureContext();
            if (!ctx || !this.active || !track || this.meters.has(deviceId)) return false;
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.6;
            source.connect(analyser);
            const dataArray = new Uint8Array(analyser.fftSize);
            this.meters.set(deviceId, { stream, track, shared, source, analyser, dataArray });
            return true;
        },

        // Shared meters only tap the live mic track: never stop it
        release(deviceId) {
            const meter = this.meters.get(deviceId);
            if (!meter) return;
            this.meters.delete(deviceId);
            try {
                meter.source.disconnect();
            } catch (err) {
                /* ignore */
            }
            if (!meter.shared) {
                try {
                    meter.stream.getTracks().forEach((t) => t.stop());
                } catch (err) {
                    /* ignore */
                }
            }
        },

        // Called before switching microphone from the menu, so the new mic is never already open for the meter
        prepareMicrophoneSwitch(deviceId) {
            if (audio || rc.producerExist(RoomClient.mediaType.audio)) this.holdSelected = true;
            this.release(deviceId);
        },

        tick() {
            if (!this.active) return;
            // The live mic track changes on device switches and noise suppression re-captures
            if (Date.now() - this.lastRefresh > 500) this.refresh();
            this.barTargets.forEach((barEls, deviceId) => {
                if (!this.meters.has(deviceId)) barEls.forEach((bar) => bar.classList.remove('active'));
            });
            this.meters.forEach((meter, deviceId) => {
                const barEls = this.barTargets.get(deviceId);
                if (!barEls || !barEls.length) return;
                meter.analyser.getByteTimeDomainData(meter.dataArray);
                let sum = 0;
                for (let i = 0; i < meter.dataArray.length; i++) {
                    const v = (meter.dataArray[i] - 128) / 128;
                    sum += v * v;
                }
                const rms = Math.sqrt(sum / meter.dataArray.length);
                const level = Math.min(1, rms * 3.5);
                const activeBars = Math.round(level * barEls.length);
                barEls.forEach((bar, i) => bar.classList.toggle('active', i < activeBars));
            });
            this.rafId = requestAnimationFrame(() => this.tick());
        },

        stop() {
            this.active = false;
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            Array.from(this.meters.keys()).forEach((deviceId) => this.release(deviceId));
            this.barTargets.clear();
            this.failed.clear();
            this.holdSelected = false;
            if (this.audioContext && this.audioContext.state !== 'closed') {
                try {
                    this.audioContext.close();
                } catch (err) {
                    /* ignore */
                }
            }
            this.audioContext = null;
        },
    };

    function appendMenuHeader(menuEl, iconClass, title) {
        const header = document.createElement('div');
        header.className = 'device-menu-header';

        const icon = document.createElement('i');
        icon.className = iconClass;

        const text = document.createElement('span');
        text.textContent = title;

        header.appendChild(icon);
        header.appendChild(text);
        menuEl.appendChild(header);
    }

    function appendMenuDivider(menuEl) {
        const divider = document.createElement('div');
        divider.className = 'device-menu-divider';
        menuEl.appendChild(divider);
    }

    function appendMenuToggle(menuEl, id, labelText, iconClass, sourceControl, changeHandler = null) {
        const toggleRow = document.createElement('div');
        toggleRow.className = 'menu-switch-row';

        const icon = document.createElement('i');
        icon.className = iconClass;
        icon.setAttribute('aria-hidden', 'true');

        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = labelText;

        const switchDiv = document.createElement('div');
        switchDiv.className = 'form-check form-switch form-switch-md';

        const checkbox = document.createElement('input');
        checkbox.id = id;
        checkbox.type = 'checkbox';
        checkbox.className = 'form-check-input';
        checkbox.checked = typeof sourceControl === 'boolean' ? sourceControl : sourceControl.checked;
        checkbox.addEventListener('change', async () => {
            if (changeHandler) {
                await changeHandler(checkbox.checked);
                return;
            }
            sourceControl.checked = checkbox.checked;
            sourceControl.dispatchEvent(new Event('change'));
        });

        switchDiv.appendChild(checkbox);
        toggleRow.appendChild(icon);
        toggleRow.appendChild(label);
        toggleRow.appendChild(switchDiv);
        menuEl.appendChild(toggleRow);
    }

    // The menus stay open after picking a device; actions that open another panel close them explicitly
    function hideDeviceMenu(toggleEl) {
        bootstrap.Dropdown.getInstance(toggleEl)?.hide();
    }

    // Quick "for all" moderation shortcut, same action and permission as the participants list
    function appendMenuModerationAction(menuEl, toggleEl, action, iconClass, label) {
        if (isRulesActive && !isPresenter) return;

        appendMenuDivider(menuEl);
        appendMenuHeader(menuEl, 'fas fa-user-shield', 'Moderation');

        const btn = document.createElement('button');
        btn.type = 'button';
        const icon = document.createElement('i');
        icon.className = iconClass;
        btn.appendChild(icon);
        btn.appendChild(document.createTextNode(` ${label}`));
        btn.addEventListener('click', () => {
            hideDeviceMenu(toggleEl);
            rc.peerAction('me', socket.id, action, true, true);
        });
        menuEl.appendChild(btn);
    }

    function appendSelectOptions(menuEl, selectEl, emptyLabel, rebuildFn, meterCollector) {
        if (!selectEl) return;

        const options = Array.from(selectEl.options || []).filter((o) => o && o.value);
        if (options.length === 0) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.disabled = true;
            btn.textContent = emptyLabel;
            menuEl.appendChild(btn);
            return;
        }

        options.forEach((opt) => {
            const btn = document.createElement('button');
            btn.type = 'button';

            const isSelected = opt.value === selectEl.value;
            const label = opt.textContent || opt.label || opt.value;

            btn.replaceChildren();
            if (isSelected) {
                const icon = document.createElement('i');
                icon.className = 'fas fa-check';
                btn.appendChild(icon);
            } else {
                const spacer = document.createElement('span');
                spacer.className = 'menu-icon-space';
                btn.appendChild(spacer);
            }

            const labelSpan = document.createElement('span');
            labelSpan.className = 'device-menu-label';
            labelSpan.textContent = label;
            btn.appendChild(labelSpan);

            // Live audio input level meter (microphones only)
            if (meterCollector) {
                const { meter, barEls } = createDeviceAudioMeter();
                btn.appendChild(meter);
                meterCollector.push({ deviceId: opt.value, barEls });
            }

            btn.addEventListener('click', () => {
                if (selectEl.value === opt.value) return;
                if (meterCollector) audioMeterManager.prepareMicrophoneSwitch(opt.value);
                selectEl.value = opt.value;
                selectEl.dispatchEvent(new Event('change'));
            });

            menuEl.appendChild(btn);
        });
    }

    // Background picker in the video dropdown: Off / Blur / Image, plus a thumbnail grid while Image is active
    let videoMenuBackgroundBusy = false;
    let videoMenuBackgroundFileInput = null;
    // "Image" was chosen: show the image grid without applying any image until one is picked
    let videoMenuBackgroundImagePicker = false;

    function getVideoMenuBackgroundMode() {
        if (videoMenuBackgroundImagePicker) return 'image';
        if (virtualBackgroundBlurLevel) return 'blur';
        if (virtualBackgroundSelectedImage) return 'image';
        if (virtualBackgroundTransparent) return 'transparent';
        return 'off';
    }

    async function setVideoMenuBackground(blurLevel = null, imageUrl = null) {
        if (videoMenuBackgroundBusy) return;
        videoMenuBackgroundBusy = true;
        if (!imageUrl) videoMenuBackgroundImagePicker = false;
        buildVideoMenu();
        try {
            await rc.applyVirtualBackground(blurLevel, imageUrl, null);
        } catch (error) {
            console.error('Unable to change camera background', error);
        } finally {
            videoMenuBackgroundBusy = false;
            buildVideoMenu();
        }
    }

    function getVideoMenuBackgroundFileInput() {
        if (videoMenuBackgroundFileInput) return videoMenuBackgroundFileInput;
        // Kept outside the menu so rebuilding the menu while the file picker is open does not drop the selection
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*,video/*';
        fileInput.style.display = 'none';
        fileInput.addEventListener('change', async () => {
            const files = Array.from(fileInput.files || []);
            fileInput.value = '';
            await uploadVideoMenuBackground(files);
        });
        document.body.appendChild(fileInput);
        videoMenuBackgroundFileInput = fileInput;
        return fileInput;
    }

    async function uploadVideoMenuBackground(files) {
        if (typeof rc.uploadVirtualBackgroundImages !== 'function') return;
        const images = await rc.uploadVirtualBackgroundImages(files);
        const lastImage = images?.[images.length - 1];
        if (lastImage) await setVideoMenuBackground(null, lastImage);
    }

    function appendVideoMenuBackgroundOption(groupEl, label, selected, clickHandler) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-segment';
        btn.disabled = videoMenuBackgroundBusy;
        btn.setAttribute('aria-pressed', String(selected));
        btn.textContent = label;
        btn.addEventListener('click', () => {
            if (!selected) clickHandler();
        });
        groupEl.appendChild(btn);
    }

    function appendVideoMenuBackgroundGrid(sectionEl) {
        const grid = document.createElement('div');
        grid.className = 'device-menu-bg-grid';
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', 'Background image');

        const createCard = (selected, clickHandler) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'device-menu-bg-card';
            card.disabled = videoMenuBackgroundBusy;
            card.classList.toggle('active', selected);
            card.setAttribute('aria-pressed', String(selected));
            card.addEventListener('click', () => {
                if (!selected) clickHandler();
            });
            grid.appendChild(card);
            return card;
        };

        const createIconCard = (iconClass, label, selected, clickHandler) => {
            const card = createCard(selected, clickHandler);
            const icon = document.createElement('i');
            icon.className = iconClass;
            icon.setAttribute('aria-hidden', 'true');
            const span = document.createElement('span');
            span.textContent = label;
            card.append(icon, span);
            return card;
        };

        const createImageCard = (imageUrl) => {
            const card = createCard(imageUrl === virtualBackgroundSelectedImage, () =>
                setVideoMenuBackground(null, imageUrl)
            );
            const isVideo = VirtualBackground.isVideoUrl(imageUrl);
            card.setAttribute('aria-label', isVideo ? 'Background video' : 'Background image');
            const img = document.createElement('img');
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            VirtualBackground.setThumbnail(img, imageUrl);
            card.appendChild(img);
            if (isVideo) {
                const play = document.createElement('i');
                play.className = 'fas fa-play device-menu-bg-play';
                play.setAttribute('aria-hidden', 'true');
                card.appendChild(play);
            }
        };

        createIconCard('fas fa-ban', 'None', false, () => setVideoMenuBackground());

        if (typeof rc.uploadVirtualBackgroundImages === 'function') {
            createIconCard('fas fa-upload', 'Upload', false, () => getVideoMenuBackgroundFileInput().click());
        }

        // Same images as Settings > Background: presets, then uploaded images
        const customImages = rc.virtualBackgroundCustomImages || [];
        const images = [...new Set([...getVirtualBackgroundPresets(), ...customImages])];
        // The active image may be missing from both lists (e.g. restored from a previous session)
        const currentImage = virtualBackgroundSelectedImage;
        if (currentImage && !images.includes(currentImage)) images.unshift(currentImage);
        images.forEach(createImageCard);

        grid.addEventListener('dragover', (event) => {
            event.preventDefault();
            grid.classList.add('drag-over');
        });
        grid.addEventListener('dragleave', () => grid.classList.remove('drag-over'));
        grid.addEventListener('drop', (event) => {
            event.preventDefault();
            grid.classList.remove('drag-over');
            if (!videoMenuBackgroundBusy) uploadVideoMenuBackground(Array.from(event.dataTransfer?.files || []));
        });

        sectionEl.appendChild(grid);
    }

    function appendVideoMenuBackground(menuEl) {
        const section = document.createElement('div');
        section.id = 'deviceMenuBackground';
        section.setAttribute('aria-busy', String(videoMenuBackgroundBusy));
        // Keep the dropdown open while picking a background
        section.addEventListener('click', (event) => event.stopPropagation());

        const mode = getVideoMenuBackgroundMode();

        appendMenuHeader(section, 'fas fa-image', 'Background');
        const options = document.createElement('div');
        options.className = 'menu-segments';
        options.setAttribute('role', 'group');
        options.setAttribute('aria-label', 'Background');
        appendVideoMenuBackgroundOption(options, 'Off', mode === 'off', () => setVideoMenuBackground());
        appendVideoMenuBackgroundOption(options, 'Blur', mode === 'blur', () => setVideoMenuBackground(20));
        appendVideoMenuBackgroundOption(options, 'Image', mode === 'image', () => {
            videoMenuBackgroundImagePicker = true;
            buildVideoMenu();
        });
        section.appendChild(options);

        if (mode === 'image') appendVideoMenuBackgroundGrid(section);

        menuEl.appendChild(section);
    }

    function buildVideoMenu() {
        if (!videoMenu || !videoSelect) return;
        // Rebuilding (e.g. after each background pick) would otherwise jump the open menu back to the top
        const menuScrollTop = videoMenu.scrollTop;
        videoMenu.innerHTML = '';

        appendMenuHeader(videoMenu, 'fas fa-video', 'Cameras');
        appendSelectOptions(videoMenu, videoSelect, 'No cameras found', buildVideoMenu);
        appendMenuDivider(videoMenu);

        // Quick switches, also in Settings (Visual effects / Video)
        const showAutoFraming = isVideoEffectsAvailable() && !rc.isVideoLockedByModerator();
        const showGestureHandRaise = isGestureHandRaiseAvailable();
        if (showAutoFraming) {
            appendMenuToggle(
                videoMenu,
                'deviceMenuAutoFraming',
                'Auto framing',
                'fas fa-expand icon-auto-framing',
                !!videoEffects.autoFraming,
                async (enabled) => {
                    await getVideoEffectsPanel()?.setAutoFraming(enabled);
                    const menuSwitch = getId('deviceMenuAutoFraming');
                    if (menuSwitch) menuSwitch.checked = !!videoEffects.autoFraming;
                }
            );
        }
        if (showGestureHandRaise) {
            appendMenuToggle(
                videoMenu,
                'deviceMenuGestureHandRaise',
                'Hand raise gesture',
                'fas fa-hand-paper',
                gestureHandRaiseEnabled,
                (enabled) => setGestureHandRaise(enabled)
            );
            getId('deviceMenuGestureHandRaise')?.classList.add('gesture-hand-raise-switch');
        }
        if (showAutoFraming || showGestureHandRaise) appendMenuDivider(videoMenu);

        const visualEffectsMerged = isVisualEffectsMerged() && isVideoEffectsAvailable();

        if (isVirtualBackgroundAvailable()) {
            appendVideoMenuBackground(videoMenu);
            appendMenuDivider(videoMenu);
        }

        // Full picker: low blur, transparent, image from URL and managing uploaded images
        if (isVirtualBackgroundAvailable() && !visualEffectsMerged) {
            const virtualBgBtn = document.createElement('button');
            virtualBgBtn.type = 'button';
            const virtualBgIcon = document.createElement('i');
            virtualBgIcon.className = 'fas fa-image';
            virtualBgBtn.appendChild(virtualBgIcon);
            virtualBgBtn.appendChild(document.createTextNode(' Choose Background...'));
            virtualBgBtn.addEventListener('click', () => {
                hideDeviceMenu(videoToggle);
                rc.toggleMySettings();
                setTimeout(() => {
                    tabVirtualBackgroundBtn.click();
                }, 100);
            });
            videoMenu.appendChild(virtualBgBtn);
        }

        if (isVideoEffectsAvailable() && !rc.isVideoLockedByModerator()) {
            const effectsBtn = document.createElement('button');
            effectsBtn.type = 'button';
            const effectsIcon = document.createElement('i');
            effectsIcon.className = 'fas fa-wand-magic-sparkles';
            effectsBtn.appendChild(effectsIcon);
            effectsBtn.appendChild(document.createTextNode(' Visual effects...'));
            effectsBtn.addEventListener('click', () => {
                hideDeviceMenu(videoToggle);
                openVideoEffectsSettings();
            });
            videoMenu.appendChild(effectsBtn);
        }

        // Add settings button
        const settingsBtn = document.createElement('button');
        settingsBtn.type = 'button';
        const settingsIcon = document.createElement('i');
        settingsIcon.className = 'fas fa-cog';
        settingsBtn.appendChild(settingsIcon);
        settingsBtn.appendChild(document.createTextNode(' Open Video Settings'));
        settingsBtn.addEventListener('click', () => {
            hideDeviceMenu(videoToggle);
            rc.toggleMySettings();
            // Simulate tab click to open video devices tab
            setTimeout(() => {
                tabVideoDevicesBtn.click();
            }, 100);
        });
        videoMenu.appendChild(settingsBtn);

        // Video AI button (mirror the Video AI settings tab: show only when that tab is visible)
        const videoAITabBtn = getId('tabVideoAIBtn');
        const videoAITabVisible =
            VideoAI.enabled &&
            videoAITabBtn &&
            !videoAITabBtn.classList.contains('hidden') &&
            videoAITabBtn.style.display !== 'none';
        if (videoAITabVisible) {
            appendMenuDivider(videoMenu);
            const videoAIBtn = document.createElement('button');
            videoAIBtn.type = 'button';
            const videoAIIcon = document.createElement('i');
            videoAIIcon.className = 'fas fa-robot';
            videoAIBtn.appendChild(videoAIIcon);
            videoAIBtn.appendChild(document.createTextNode(' Open Video AI'));
            videoAIBtn.addEventListener('click', () => {
                hideDeviceMenu(videoToggle);
                rc.toggleMySettings();
                // Simulate tab click to open video AI tab
                setTimeout(() => {
                    tabVideoAIBtn.click();
                }, 100);
            });
            videoMenu.appendChild(videoAIBtn);
        }

        appendMenuModerationAction(videoMenu, videoToggle, 'hide', 'fas fa-video-slash', 'Hide all participants');
        videoMenu.scrollTop = menuScrollTop;
    }

    function buildAudioMenu() {
        if (!audioMenu) return;

        audioMenu.innerHTML = '';

        appendMenuHeader(audioMenu, 'fas fa-microphone', 'Microphones');
        const audioMeterEntries = [];
        appendSelectOptions(audioMenu, microphoneSelect, 'No microphones found', buildAudioMenu, audioMeterEntries);
        if (audioMeterManager.active) audioMeterManager.start(audioMeterEntries);

        const showNoiseSuppression = BUTTONS.settings.customNoiseSuppression && rc.isRNNoiseSupported;
        const showPushToTalk = BUTTONS.settings.pushToTalk;
        const showDominantSpeakerFocus = rc.dominantSpeaker;

        if (showNoiseSuppression || showPushToTalk || showDominantSpeakerFocus) {
            appendMenuDivider(audioMenu);
            appendMenuHeader(audioMenu, 'fas fa-sliders', 'Microphone Controls');

            if (showNoiseSuppression) {
                appendMenuToggle(
                    audioMenu,
                    'deviceMenuNoiseSuppression',
                    'Noise cancellation',
                    'fas fa-ear-listen',
                    switchNoiseSuppression
                );
            }
            if (showPushToTalk) {
                appendMenuToggle(
                    audioMenu,
                    'deviceMenuPushToTalk',
                    'Push to talk',
                    'fas fa-hand-pointer',
                    switchPushToTalk
                );
            }
            if (showDominantSpeakerFocus) {
                appendMenuToggle(
                    audioMenu,
                    'deviceMenuDominantSpeakerFocus',
                    'Speaker Focus',
                    'fas fa-eye',
                    switchDominantSpeakerFocus
                );
            }
        }

        appendMenuDivider(audioMenu);

        appendMenuHeader(audioMenu, 'fas fa-volume-high', 'Speakers');
        if (!speakerSelect || speakerSelect.disabled) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.disabled = true;
            btn.textContent = 'Speaker selection not supported';
            audioMenu.appendChild(btn);
        } else {
            appendSelectOptions(audioMenu, speakerSelect, 'No speakers found', buildAudioMenu);
        }

        // Master output volume
        const volumeRow = document.createElement('div');
        volumeRow.className = 'device-menu-volume-row';

        const volumeIcon = document.createElement('i');
        volumeIcon.className = 'fas fa-volume-high';
        volumeRow.appendChild(volumeIcon);

        const volumeSlider = document.createElement('input');
        volumeSlider.id = 'deviceMenuSpeakerVolume';
        volumeSlider.className = 'output-volume-slider';
        volumeSlider.type = 'range';
        volumeSlider.min = '0';
        volumeSlider.max = '100';
        volumeSlider.step = '1';
        volumeSlider.value = speakerVolume ? speakerVolume.value : 100;
        volumeRow.appendChild(volumeSlider);

        const volumeValue = document.createElement('span');
        volumeValue.id = 'deviceMenuSpeakerVolumeValue';
        volumeValue.className = 'output-volume-value';
        volumeValue.textContent = `${volumeSlider.value}%`;
        volumeRow.appendChild(volumeValue);

        volumeSlider.addEventListener('input', () => {
            setSpeakerVolume(volumeSlider.value);
        });
        volumeSlider.addEventListener('change', () => {
            localStorageSettings.speaker_volume = Number(volumeSlider.value);
            lS.setSettings(localStorageSettings);
        });

        audioMenu.appendChild(volumeRow);

        // Add action buttons
        appendMenuDivider(audioMenu);

        // Test speaker button
        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        const testIcon = document.createElement('i');
        testIcon.className = 'fa-solid fa-circle-play';
        testBtn.appendChild(testIcon);
        testBtn.appendChild(document.createTextNode(' Test Speaker'));
        testBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            playSpeaker(speakerSelect?.value, 'speaker');
        });
        audioMenu.appendChild(testBtn);

        // Settings button
        const settingsBtn = document.createElement('button');
        settingsBtn.type = 'button';
        const settingsIcon = document.createElement('i');
        settingsIcon.className = 'fas fa-cog';
        settingsBtn.appendChild(settingsIcon);
        settingsBtn.appendChild(document.createTextNode(' Open Audio Settings'));
        settingsBtn.addEventListener('click', () => {
            hideDeviceMenu(audioToggle);
            rc.toggleMySettings();
            // Simulate tab click to open audio devices tab
            setTimeout(() => {
                tabAudioDevicesBtn.click();
            }, 100);
        });
        audioMenu.appendChild(settingsBtn);

        appendMenuModerationAction(audioMenu, audioToggle, 'mute', 'fas fa-microphone-slash', 'Mute all participants');
    }

    function rebuildVideoMenu() {
        // Debounce rebuilds to prevent interference with selection
        clearTimeout(rebuildVideoMenu.timeoutId);
        rebuildVideoMenu.timeoutId = setTimeout(() => {
            buildVideoMenu();
        }, 10);
    }

    function rebuildAudioMenu() {
        // Debounce rebuilds to prevent interference with selection
        clearTimeout(rebuildAudioMenu.timeoutId);
        rebuildAudioMenu.timeoutId = setTimeout(() => {
            buildAudioMenu();
        }, 10);
    }

    // Build menus when opening (click or hover)
    videoDropdown.addEventListener('click', rebuildVideoMenu);
    audioDropdown.addEventListener('click', rebuildAudioMenu);
    videoToggle.addEventListener('mouseenter', rebuildVideoMenu);
    audioToggle.addEventListener('mouseenter', rebuildAudioMenu);

    // Closing the menu without picking an image drops the pending "Image" choice
    videoDropdown.addEventListener('hidden.bs.dropdown', () => {
        if (!videoMenuBackgroundImagePicker) return;
        videoMenuBackgroundImagePicker = false;
        rebuildVideoMenu();
    });

    // Live audio input level meters: run only while the audio menu is open
    audioDropdown.addEventListener('shown.bs.dropdown', () => {
        audioMeterManager.active = true;
        buildAudioMenu();
    });
    audioDropdown.addEventListener('hidden.bs.dropdown', () => {
        audioMeterManager.stop();
    });

    // Keep UI synced when settings panel changes device
    if (videoSelect) videoSelect.addEventListener('change', rebuildVideoMenu);
    if (microphoneSelect) microphoneSelect.addEventListener('change', rebuildAudioMenu);
    if (speakerSelect) speakerSelect.addEventListener('change', rebuildAudioMenu);
    [
        [switchNoiseSuppression, 'deviceMenuNoiseSuppression'],
        [switchPushToTalk, 'deviceMenuPushToTalk'],
        [switchDominantSpeakerFocus, 'deviceMenuDominantSpeakerFocus'],
    ].forEach(([settingsSwitch, menuSwitchId]) => {
        settingsSwitch.addEventListener('change', () => {
            const menuSwitch = getId(menuSwitchId);
            if (menuSwitch) menuSwitch.checked = settingsSwitch.checked;
        });
    });

    // Keep arrow buttons visible only when Start buttons are visible
    syncVisibility();
    const observer = new MutationObserver(syncVisibility);
    observer.observe(startVideoBtn, { attributes: true, attributeFilter: ['class', 'data-media-unavailable'] });
    observer.observe(startAudioBtn, { attributes: true, attributeFilter: ['class', 'data-media-unavailable'] });
    observer.observe(stopVideoBtn, { attributes: true, attributeFilter: ['class'] });
    observer.observe(stopAudioBtn, { attributes: true, attributeFilter: ['class'] });

    // Re-enumerate & refresh lists on hardware changes
    if (navigator.mediaDevices) {
        let deviceChangeFrame;
        let lastChangeTime = 0;

        navigator.mediaDevices.addEventListener('devicechange', async () => {
            const now = Date.now();

            // Debounce: ignore rapid-fire changes
            if (now - lastChangeTime < 1000) return;
            lastChangeTime = now;

            if (deviceChangeFrame) cancelAnimationFrame(deviceChangeFrame);

            deviceChangeFrame = requestAnimationFrame(async () => {
                console.log('🔄 Audio devices changed - refreshing...');
                // Give OS time to finish routing (especially important on mobile)
                await new Promise((resolve) => setTimeout(resolve, isMobileDevice ? 1500 : 500));
                try {
                    await refreshMyAudioVideoDevices();
                } catch (err) {
                    console.warn('Device refresh failed:', err);
                }
                setTimeout(() => {
                    rebuildVideoMenu();
                    rebuildAudioMenu();
                }, 50);
            });
        });
    }
}

// ####################################################
// HANDLE WHITEBOARD
// ####################################################

function toggleWhiteboard() {
    if (!wbIsOpen) rc.sound('open');
    // A pinned board leaves the video layout before closing. Closing is not a layout choice:
    // don't fall back to grid, bring the selected participant view back instead
    if (wbIsOpen && wbIsPinned) {
        rc.isApplyingParticipantViewMode = true;
        try {
            unpinWhiteboard();
        } finally {
            rc.isApplyingParticipantViewMode = false;
        }
        rc.scheduleParticipantViewRestore();
    }
    whiteboardCenter();
    whiteboard.classList.toggle('show');
    wbIsOpen = !wbIsOpen;
    wbIsKeptClosed = false;
    // Window resizes are ignored while the board is closed: fit it to the current viewport on open
    if (wbIsOpen) setupWhiteboardCanvasSize();
    // Desktop opens the board pinned (videos stay visible beside it); phones keep the floating popup
    if (wbIsOpen && !isMobileDevice && !wbIsPinned) pinWhiteboard(true);
    if (!wbIsOpen) rc.releaseStagePanel(whiteboard);
}

function whiteboardCenter() {
    whiteboard.style.top = '50%';
    whiteboard.style.left = '50%';
    whiteboard.style.transform = 'translate(-50%, -50%)';
}

function setupWhiteboard() {
    setupWhiteboardCanvas();
    setupWhiteboardCanvasSize();
    setupWhiteboardLocalListeners();
    setupWhiteboardShortcuts();
    setupWhiteboardViewport();
    setupWhiteboardDragAndDrop();
    setupWhiteboardResizeListener();
    setupWhiteboardPin();
}

function setupWhiteboardCanvas() {
    // Sync sends toObject(), which rounds numbers to NUM_FRACTION_DIGITS (2 by default):
    // a scale like 0.6667 would arrive as 0.67 and objects would drift in size between peers
    fabric.Object.NUM_FRACTION_DIGITS = 4;
    wbCanvas = new fabric.Canvas('wbCanvas');
    wbCanvas.freeDrawingBrush.color = '#FFFFFF';
    wbCanvas.freeDrawingBrush.width = 3;
    // The grid is a screen-space background: drawn after the background color, never a board object
    const renderBackground = wbCanvas._renderBackground.bind(wbCanvas);
    wbCanvas._renderBackground = (ctx) => {
        renderBackground(ctx);
        if (wbGridVisible && !wbIsExporting) wbDrawGrid(ctx);
    };
    whiteboardIsPencilMode(true);
}

// Space the popup needs around the canvas (padding, border, header), measured so it follows the CSS breakpoints
function getWhiteboardChromeSize() {
    const px = (value) => parseFloat(value) || 0;
    const style = getComputedStyle(whiteboard);
    const width =
        px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth);
    let height =
        px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
    const canvasArea = wbCanvas.wrapperEl?.parentElement;
    if (wbIsOpen && canvasArea?.offsetTop > 0) {
        height += canvasArea.offsetTop - px(style.paddingTop);
    } else {
        // Hidden: nothing to measure yet, it is measured again when the board opens
        height += isMobileDevice ? 40 : 60;
    }
    return { width, height };
}

// The popup fills the viewport (or the pinned area) and the canvas fills the popup; the view (zoom/pan) is per user
function setupWhiteboardCanvasSize() {
    const chrome = getWhiteboardChromeSize();
    const margin = isMobileDevice ? 0 : 20; // phones: full screen
    const host = wbGetPinnedHostSize();
    const popupWidth = Math.max(chrome.width + 1, host ? host.width : window.innerWidth - margin);
    const popupHeight = Math.max(chrome.height + 1, host ? host.height : window.innerHeight - margin);
    const canvasWidth = Math.floor(popupWidth - chrome.width);
    const canvasHeight = Math.floor(popupHeight - chrome.height);
    const prevWidth = wbCanvas.getWidth();
    const prevHeight = wbCanvas.getHeight();

    wbCanvas.setDimensions({ width: canvasWidth, height: canvasHeight });
    setWhiteboardSize(canvasWidth + chrome.width, canvasHeight + chrome.height);
    whiteboardCenter();
    wbCanvas.calcOffset();

    if (wbIsViewportCustom) {
        // Keep what is at the center of the view where it is, at the same zoom
        const vpt = wbCanvas.viewportTransform.slice();
        vpt[4] += (canvasWidth - prevWidth) / 2;
        vpt[5] += (canvasHeight - prevHeight) / 2;
        wbSetViewport(vpt);
    } else {
        wbFitBoard();
    }
}

function setWhiteboardSize(w, h) {
    document.documentElement.style.setProperty('--wb-width', `${w}px`);
    document.documentElement.style.setProperty('--wb-height', `${h}px`);
}

// ####################################################
// HANDLE WHITEBOARD PIN (VIDEO LAYOUT)
// ####################################################

// Content size of the pinned area, or null when the board floats
function wbGetPinnedHostSize() {
    const host = wbIsPinned ? whiteboard.parentElement : null;
    if (!host) return null;
    const style = getComputedStyle(host);
    const px = (value) => parseFloat(value) || 0;
    return {
        width: host.clientWidth - px(style.paddingLeft) - px(style.paddingRight),
        height: host.clientHeight - px(style.paddingTop) - px(style.paddingBottom),
    };
}

function setupWhiteboardPin() {
    getId('whiteboard__pin').onclick = () => (wbIsPinned ? unpinWhiteboard() : pinWhiteboard());

    let resizeFrame;
    new ResizeObserver(() => {
        if (!wbIsPinned) return;
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => wbIsPinned && setupWhiteboardCanvasSize());
    }).observe(getId('videoPinMediaContainer'));
}

function pinWhiteboard(silent = false) {
    if (!silent && !rc.isPinSoundMuted) rc.sound('click');
    if (!wbIsOpen) toggleWhiteboard();
    wbHome = { parent: whiteboard.parentNode, next: whiteboard.nextSibling };
    rc.pinStagePanel(whiteboard, restoreWhiteboardHome);
    wbIsPinned = true;
    whiteboard.classList.add('whiteboard-pinned');
    setWhiteboardControlState(getId('whiteboard__pin'), true);
    handleAspectRatio();
    setupWhiteboardCanvasSize();
}

function unpinWhiteboard() {
    if (!rc.isPinSoundMuted) rc.sound('click');
    restoreWhiteboardHome();
    rc.unpinStagePanel();
}

// Back to a floating popup, still open
function restoreWhiteboardHome() {
    if (!wbIsPinned) return;
    wbIsPinned = false;
    whiteboard.classList.remove('whiteboard-pinned');
    if (wbHome?.parent) wbHome.parent.insertBefore(whiteboard, wbHome.next);
    wbHome = null;
    setWhiteboardControlState(getId('whiteboard__pin'), false);
    whiteboardCenter();
    if (wbIsOpen) setupWhiteboardCanvasSize();
}

// ####################################################
// HANDLE WHITEBOARD VIEWPORT (ZOOM / PAN)
// ####################################################

function wbClampZoom(zoom) {
    return Math.min(wbMaxZoom, Math.max(wbMinZoom, zoom));
}

// Viewport transform that fits a scene rect, centered, into a canvas of the given size
function wbGetFitTransform(rect, width, height, padding = 0, maxZoom = wbMaxZoom) {
    const zoom = wbClampZoom(
        Math.min(maxZoom, (width - padding * 2) / rect.width, (height - padding * 2) / rect.height)
    );
    return [
        zoom,
        0,
        0,
        zoom,
        (width - rect.width * zoom) / 2 - rect.left * zoom,
        (height - rect.height * zoom) / 2 - rect.top * zoom,
    ];
}

// Viewport transform at a new zoom, keeping the scene point under the given canvas point fixed
function wbGetZoomTransform(vpt, point, zoom) {
    const sceneX = (point.x - vpt[4]) / vpt[0];
    const sceneY = (point.y - vpt[5]) / vpt[3];
    return [zoom, 0, 0, zoom, point.x - sceneX * zoom, point.y - sceneY * zoom];
}

function wbGetBoardRect() {
    return { left: 0, top: 0, width: wbReferenceWidth, height: wbReferenceHeight };
}

// Scene bounds of all board objects, or null when the board is empty
function wbGetContentRect() {
    const objects = wbCanvas.getObjects().filter((obj) => obj.visible !== false);
    if (!objects.length) return null;
    const bounds = objects.map((obj) => obj.getBoundingRect(true, true));
    const left = Math.min(...bounds.map((b) => b.left));
    const top = Math.min(...bounds.map((b) => b.top));
    const right = Math.max(...bounds.map((b) => b.left + b.width));
    const bottom = Math.max(...bounds.map((b) => b.top + b.height));
    return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

function wbSetViewport(vpt, isCustom = true) {
    wbCanvas.setViewportTransform(vpt);
    wbIsViewportCustom = isCustom;
    wbRepositionParticipantLabels();
    const active = wbCanvas.getActiveObject();
    active ? wbShowAuthorLabel(active) : wbHideAuthorLabel();
    wbUpdateZoomLabel();
}

// 100% = the whole reference board fits the view, on every device
function wbUpdateZoomLabel() {
    const label = getId('whiteboardZoomResetBtn');
    if (!label) return;
    const fitZoom = wbGetFitTransform(wbGetBoardRect(), wbCanvas.getWidth(), wbCanvas.getHeight())[0];
    label.textContent = `${Math.round((wbCanvas.getZoom() / fitZoom) * 100)}%`;
}

function wbFitBoard() {
    wbSetViewport(wbGetFitTransform(wbGetBoardRect(), wbCanvas.getWidth(), wbCanvas.getHeight()), false);
}

function wbZoomToContent() {
    const content = wbGetContentRect();
    if (!content) return wbFitBoard();
    // Never magnify small content beyond its real size
    wbSetViewport(wbGetFitTransform(content, wbCanvas.getWidth(), wbCanvas.getHeight(), 40, 1));
}

function wbZoomBy(factor, point) {
    const vpt = wbCanvas.viewportTransform;
    const center = point || { x: wbCanvas.getWidth() / 2, y: wbCanvas.getHeight() / 2 };
    wbSetViewport(wbGetZoomTransform(vpt, center, wbClampZoom(vpt[0] * factor)));
}

function wbPanBy(dx, dy) {
    const vpt = wbCanvas.viewportTransform.slice();
    vpt[4] += dx;
    vpt[5] += dy;
    wbSetViewport(vpt);
}

function wbGetCanvasPointFromClient(clientX, clientY) {
    const rect = wbCanvas.upperCanvasEl.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
}

function wbIsTyping() {
    const el = document.activeElement;
    return (
        Boolean(wbCanvas?.getActiveObject()?.isEditing) ||
        Boolean(el?.isContentEditable) ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName)
    );
}

// A second finger turns a touch into a pinch/pan: drop what the first finger started (stroke, drag, rubber band)
function wbCancelCanvasInteraction() {
    if (wbCanvas._isCurrentlyDrawing) {
        wbCanvas._isCurrentlyDrawing = false;
        wbCanvas.freeDrawingBrush._reset?.();
    }
    const transform = wbCanvas._currentTransform;
    if (transform?.target && transform.original) {
        const { left, top, scaleX, scaleY, angle, skewX, skewY, flipX, flipY } = transform.original;
        transform.target.set({ left, top, scaleX, scaleY, angle, skewX, skewY, flipX, flipY });
        transform.target.setCoords();
    }
    wbCanvas._currentTransform = null;
    wbCanvas._groupSelector = null;
    wbCanvas.clearContext(wbCanvas.contextTop);
    wbIsDrawing = false;
    wbCanvas.requestRenderAll();
}

function setupWhiteboardViewport() {
    const area = wbCanvas.wrapperEl;

    // Wheel pans, Ctrl/Cmd + wheel (and trackpad pinch) zooms at the pointer
    area.addEventListener(
        'wheel',
        (e) => {
            e.preventDefault();
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? wbCanvas.getHeight() : 1;
            const dx = e.deltaX * unit;
            const dy = e.deltaY * unit;
            if (e.ctrlKey || e.metaKey) {
                const step = Math.max(-50, Math.min(50, dy));
                return wbZoomBy(Math.exp(-step * 0.005), wbGetCanvasPointFromClient(e.clientX, e.clientY));
            }
            if (e.shiftKey && !dx) return wbPanBy(-dy, 0);
            wbPanBy(-dx, -dy);
        },
        { passive: false }
    );

    // Middle button or Space + drag pans (captured before fabric starts drawing/selecting)
    let pan = null;
    area.addEventListener(
        'mousedown',
        (e) => {
            if (e.button !== 1 && !(e.button === 0 && wbSpacePanState)) return;
            e.preventDefault();
            e.stopPropagation();
            pan = { x: e.clientX, y: e.clientY };
            wbCanvas.setCursor('grabbing');
        },
        true
    );
    window.addEventListener('mousemove', (e) => {
        if (!pan) return;
        wbPanBy(e.clientX - pan.x, e.clientY - pan.y);
        pan = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mouseup', () => {
        if (!pan) return;
        pan = null;
        wbCanvas.setCursor(wbSpacePanState ? 'grab' : wbCanvas.defaultCursor);
    });

    const endSpacePan = () => {
        if (!wbSpacePanState) return;
        wbCanvas.set(wbSpacePanState);
        wbSpacePanState = null;
        wbCanvas.setCursor(wbCanvas.defaultCursor);
    };
    document.addEventListener('keydown', (e) => {
        if (!wbIsOpen || wbIsTyping()) return;
        const isCmdOrCtrl = (e.ctrlKey || e.metaKey) && !e.altKey;
        if (e.code === 'Space' && !isPushToTalkActive) {
            // Push-to-talk owns Space when enabled (wheel and middle-drag still pan)
            e.preventDefault();
            if (wbSpacePanState) return;
            const { isDrawingMode, selection, skipTargetFind, defaultCursor, hoverCursor } = wbCanvas;
            wbSpacePanState = { isDrawingMode, selection, skipTargetFind, defaultCursor, hoverCursor };
            wbCanvas.set({
                isDrawingMode: false,
                selection: false,
                skipTargetFind: true,
                defaultCursor: 'grab',
                hoverCursor: 'grab',
            });
            wbCanvas.setCursor('grab');
        } else if (isCmdOrCtrl && ['=', '+'].includes(e.key)) {
            e.preventDefault();
            wbZoomBy(1.2);
        } else if (isCmdOrCtrl && ['-', '_'].includes(e.key)) {
            e.preventDefault();
            wbZoomBy(1 / 1.2);
        } else if (isCmdOrCtrl && e.key === '0') {
            e.preventDefault();
            wbFitBoard();
        } else if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'Digit1') {
            e.preventDefault();
            wbZoomToContent();
        }
    });
    document.addEventListener('keyup', (e) => {
        if (e.code !== 'Space' || !wbSpacePanState) return;
        e.preventDefault();
        endSpacePan();
    });
    window.addEventListener('blur', endSpacePan);

    // Two fingers: pinch to zoom and drag to pan, never drawing
    let gesture = null;
    const readGesture = (e) => {
        const [a, b] = [e.touches[0], e.touches[1]].map((t) => wbGetCanvasPointFromClient(t.clientX, t.clientY));
        return {
            center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
            distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
            vpt: wbCanvas.viewportTransform.slice(),
        };
    };
    const onTouchStart = (e) => {
        if (e.touches.length < 2) return;
        e.preventDefault();
        e.stopPropagation();
        if (!gesture) wbCancelCanvasInteraction();
        gesture = readGesture(e);
    };
    const onTouchMove = (e) => {
        if (!gesture) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.touches.length < 2) return;
        const { center, distance } = readGesture(e);
        const zoom = wbClampZoom((gesture.vpt[0] * distance) / gesture.distance);
        const vpt = wbGetZoomTransform(gesture.vpt, gesture.center, zoom);
        vpt[4] += center.x - gesture.center.x;
        vpt[5] += center.y - gesture.center.y;
        wbSetViewport(vpt);
    };
    const onTouchEnd = (e) => {
        if (!gesture) return;
        if (e.touches.length >= 2) {
            gesture = readGesture(e);
            e.stopPropagation();
        } else if (e.touches.length === 1) {
            // Keep the remaining finger from drawing until every finger is lifted
            e.stopPropagation();
        } else {
            // The last touchend reaches fabric so it resets its own touch state
            gesture = null;
        }
    };
    area.addEventListener('touchstart', onTouchStart, { capture: true, passive: false });
    area.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    area.addEventListener('touchend', onTouchEnd, true);
    area.addEventListener('touchcancel', onTouchEnd, true);
}

function setupWhiteboardResizeListener() {
    let resizeFrame;
    let lastWidth = window.innerWidth;
    let isResizePending = false;
    window.addEventListener('resize', () => {
        if (resizeFrame) cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
            const isWidthChanged = window.innerWidth !== lastWidth;
            lastWidth = window.innerWidth;
            if (!wbCanvas || !wbIsOpen) return;
            // The on-screen keyboard only changes the height: keep the board steady while typing on it
            if (!isWidthChanged && wbCanvas.getActiveObject()?.isEditing) {
                isResizePending = true;
                return;
            }
            isResizePending = false;
            setupWhiteboardCanvasSize();
        });
    });
    wbCanvas?.on('text:editing:exited', () => {
        if (!isResizePending) return;
        isResizePending = false;
        if (wbIsOpen) setupWhiteboardCanvasSize();
    });
    window.addEventListener('orientationchange', () => {
        setTimeout(() => {
            if (wbCanvas && wbIsOpen) {
                setupWhiteboardCanvasSize();
            }
        }, 300);
    });
}

// Grid lines every wbGridSize scene units (coarser when zoomed out), 1px on screen whatever the zoom
function wbDrawGrid(ctx) {
    const vpt = wbCanvas.viewportTransform;
    let step = wbGridSize;
    while (step * vpt[0] < 10) step *= 5;
    const size = step * vpt[0];
    const width = wbCanvas.getWidth();
    const height = wbCanvas.getHeight();
    const startX = ((vpt[4] % size) + size) % size;
    const startY = ((vpt[5] % size) + size) % size;

    ctx.save();
    ctx.strokeStyle = wbStroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= width; x += size) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, height);
    }
    for (let y = startY; y <= height; y += size) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(width, Math.round(y) + 0.5);
    }
    ctx.stroke();
    ctx.restore();
}

// Local view preference, like zoom: not synced and not part of the board
function toggleCanvasGrid() {
    wbGridVisible = !wbGridVisible;
    setWhiteboardControlState(whiteboardGridBtn, wbGridVisible);
    wbCanvas.requestRenderAll();
}

function setWhiteboardBgColor(color) {
    let data = {
        peer_name: peer_name,
        action: 'bgcolor',
        color: color,
    };
    whiteboardAction(data);
}

function whiteboardResetAllMode() {
    whiteboardIsPencilMode(false);
    whiteboardIsVanishingMode(false);
    whiteboardIsObjectMode(false);
    whiteboardIsEraserMode(false);
}

function setWhiteboardControlState(button, isActive) {
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
}

function whiteboardIsPencilMode(status) {
    wbCanvas.isDrawingMode = status;
    wbIsPencil = status;
    setWhiteboardControlState(whiteboardPencilBtn, wbIsPencil);
}

function whiteboardIsVanishingMode(status) {
    wbCanvas.isDrawingMode = status;
    wbIsVanishing = status;
    wbCanvas.freeDrawingBrush.color = wbIsVanishing ? 'yellow' : wbDrawingColorEl.value;
    setWhiteboardControlState(whiteboardVanishingBtn, wbIsVanishing);
}

function whiteboardIsObjectMode(status) {
    wbIsObject = status;
    setWhiteboardControlState(whiteboardObjectBtn, status);
}

function whiteboardIsEraserMode(status) {
    wbIsEraser = status;
    setWhiteboardControlState(whiteboardEraserBtn, wbIsEraser);
}

function whiteboardAddObj(type) {
    wbCanvas.freeDrawingBrush.color = wbDrawingColorEl.value;

    switch (type) {
        case 'imgUrl':
            Swal.fire({
                background: swalBackground,
                title: 'Image URL',
                input: 'text',
                showCancelButton: true,
                confirmButtonText: 'OK',
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (result.isConfirmed) {
                    let wbCanvasImgURL = result.value;
                    if (isImageURL(wbCanvasImgURL)) {
                        fabric.Image.fromURL(wbCanvasImgURL, function (myImg) {
                            wbFitImage(myImg);
                            addWbCanvasObj(myImg);
                        });
                    } else {
                        userLog('error', 'The URL is not a valid image', 'top-end');
                    }
                }
            });
            break;
        case 'imgFile':
            setupFileSelection({
                title: 'Select the image',
                accept: wbImageInput,
                renderToCanvas: renderImageToCanvas,
            });
            break;
        case 'pdfFile':
            setupFileSelection({ title: 'Select the PDF', accept: wbPdfInput, renderToCanvas: renderPdfToCanvas });
            break;
        case 'text':
            const text = new fabric.IText('Lorem Ipsum', {
                top: 0,
                left: 0,
                fontFamily: 'Montserrat',
                fill: wbCanvas.freeDrawingBrush.color,
                strokeWidth: wbCanvas.freeDrawingBrush.width,
                stroke: wbCanvas.freeDrawingBrush.color,
            });
            addWbCanvasObj(text);
            break;
        case 'stickyNote':
            createStickyNote();
            break;
        case 'line':
            const line = new fabric.Line([50, 100, 200, 200], {
                top: 0,
                left: 0,
                fill: wbCanvas.freeDrawingBrush.color,
                strokeWidth: wbCanvas.freeDrawingBrush.width,
                stroke: wbCanvas.freeDrawingBrush.color,
            });
            addWbCanvasObj(line);
            break;
        case 'arrow':
            const arrowColor = wbCanvas.freeDrawingBrush.color;
            const arrow = new fabric.Group(
                [
                    new fabric.Line([0, 30, 180, 30], {
                        stroke: arrowColor,
                        strokeWidth: wbCanvas.freeDrawingBrush.width,
                    }),
                    new fabric.Triangle({
                        left: 180,
                        top: 30,
                        width: 24,
                        height: 28,
                        fill: arrowColor,
                        originX: 'center',
                        originY: 'center',
                        angle: 90,
                    }),
                ],
                { left: 100, top: 100 }
            );
            addWbCanvasObj(arrow);
            break;
        case 'circle':
            const circle = new fabric.Circle({
                radius: 50,
                fill: 'transparent',
                stroke: wbCanvas.freeDrawingBrush.color,
                strokeWidth: wbCanvas.freeDrawingBrush.width,
            });
            addWbCanvasObj(circle);
            break;
        case 'rect':
            const rect = new fabric.Rect({
                top: 0,
                left: 0,
                width: 150,
                height: 100,
                fill: 'transparent',
                stroke: wbCanvas.freeDrawingBrush.color,
                strokeWidth: wbCanvas.freeDrawingBrush.width,
            });
            addWbCanvasObj(rect);
            break;
        case 'diamond':
            const diamond = new fabric.Polygon(
                [
                    { x: 75, y: 0 },
                    { x: 150, y: 55 },
                    { x: 75, y: 110 },
                    { x: 0, y: 55 },
                ],
                {
                    left: 100,
                    top: 100,
                    fill: 'transparent',
                    stroke: wbCanvas.freeDrawingBrush.color,
                    strokeWidth: wbCanvas.freeDrawingBrush.width,
                    strokeUniform: true,
                }
            );
            addWbCanvasObj(diamond);
            break;
        case 'triangle':
            const triangle = new fabric.Triangle({
                top: 0,
                left: 0,
                width: 150,
                height: 100,
                fill: 'transparent',
                stroke: wbCanvas.freeDrawingBrush.color,
                strokeWidth: wbCanvas.freeDrawingBrush.width,
            });
            addWbCanvasObj(triangle);
            break;
        case 'frame':
            const frameColor = wbCanvas.freeDrawingBrush.color;
            const frame = new fabric.Group(
                [
                    new fabric.Rect({
                        width: 360,
                        height: 220,
                        fill: 'transparent',
                        stroke: frameColor,
                        strokeWidth: 2,
                        strokeDashArray: [10, 6],
                        strokeUniform: true,
                    }),
                    new fabric.Textbox(window.i18n?.t('Frame title', 'labels') || 'Frame title', {
                        left: 12,
                        top: 10,
                        width: 320,
                        fontSize: 20,
                        fontFamily: 'Montserrat',
                        fill: frameColor,
                    }),
                ],
                { left: 100, top: 100 }
            );
            addWbCanvasObj(frame);
            break;
        default:
            break;
    }
}

function whiteboardDeleteObject() {
    const obj = wbCanvas?.getActiveObject?.();
    if (!obj) return;
    const tag = document.activeElement?.tagName;
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && !obj.isEditing) return;
    if (obj.isEditing && obj.exitEditing) obj.exitEditing();
    whiteboardEraseObject();
    return;
}

function whiteboardEraseObject() {
    if (wbCanvas && typeof wbCanvas.getActiveObjects === 'function') {
        const activeObjects = wbCanvas.getActiveObjects();
        if (activeObjects && activeObjects.length > 0) {
            // Remove all selected objects
            activeObjects.forEach((obj) => {
                wbCanvas.remove(obj);
            });
            wbCanvas.discardActiveObject();
            wbCanvas.requestRenderAll();
        }
    }
}

function whiteboardCloneObject() {
    if (wbCanvas && typeof wbCanvas.getActiveObjects === 'function') {
        const activeObjects = wbCanvas.getActiveObjects();
        if (activeObjects && activeObjects.length > 0) {
            activeObjects.forEach((obj, idx) => {
                // Scene coordinates, even when obj belongs to a multi-selection
                const { wbId, wbAuthor, wbAuthorId, ...data } = wbSerializeObject(obj);
                fabric.util.enlivenObjects([data], ([cloned]) => {
                    if (!cloned) return;
                    // Offset each clone for visibility
                    cloned.set({
                        left: cloned.left + 30 + idx * 10,
                        top: cloned.top + 30 + idx * 10,
                        evented: true,
                    });
                    wbCanvas.add(cloned);
                    wbCanvas.setActiveObject(cloned);
                });
            });
            wbCanvas.requestRenderAll();
        }
    }
}

function whiteboardGroupSelection() {
    const selection = wbCanvas?.getActiveObject?.();
    if (!selection || selection.type !== 'activeSelection' || selection.size() < 2) {
        return userLog('info', 'Select two or more objects to group.', 'top-end');
    }
    const group = selection.toGroup();
    wbCanvas.setActiveObject(group);
    wbCanvas.requestRenderAll();
}

function whiteboardUngroupSelection() {
    const group = wbCanvas?.getActiveObject?.();
    if (!group || group.type !== 'group') {
        return userLog('info', 'Select a grouped object to ungroup.', 'top-end');
    }
    group.toActiveSelection();
    wbCanvas.requestRenderAll();
}

function wbHandleVanishingObjects() {
    if (wbIsVanishing && wbCanvas._objects.length > 0) {
        const obj = wbCanvas._objects[wbCanvas._objects.length - 1];
        if (obj && obj.type === 'path') {
            wbVanishingObjects.push(obj);
            const fadeDuration = 1000,
                vanishTimeout = 5000;
            setTimeout(() => {
                const start = performance.now();
                function fade(ts) {
                    const p = Math.min((ts - start) / fadeDuration, 1);
                    obj.set('opacity', 1 - p);
                    wbCanvas.requestRenderAll();
                    if (p < 1) requestAnimationFrame(fade);
                }
                requestAnimationFrame(fade);
            }, vanishTimeout - fadeDuration);
            setTimeout(() => {
                wbCanvas.remove(obj);
                wbCanvas.renderAll();
                wbVanishingObjects.splice(wbVanishingObjects.indexOf(obj), 1);
            }, vanishTimeout);
        }
    }
}

function createStickyNote() {
    Swal.fire({
        background: swalBackground,
        title: 'Create Sticky Note',
        html: renderRoomTemplate('popupStickyNoteTemplate'),
        showCancelButton: true,
        confirmButtonText: 'Create',
        cancelButtonText: 'Cancel',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        preConfirm: () => {
            return {
                text: getId('stickyNoteText').value,
                color: getId('stickyNoteColor').value,
                textColor: getId('stickyNoteTextColor').value,
            };
        },
        didOpen: () => {
            // Focus textarea for quick typing
            setTimeout(() => {
                getId('stickyNoteText').focus();
            }, 100);
        },
    }).then((result) => {
        if (result.isConfirmed) {
            const noteData = result.value;

            // Create sticky note background (rectangle)
            const noteRect = new fabric.Rect({
                left: 100,
                top: 100,
                width: 220,
                height: 160,
                fill: noteData.color,
                shadow: 'rgba(0,0,0,0.18) 0px 4px 12px',
                rx: 14,
                ry: 14,
            });

            // Create text for sticky note
            const noteText = new fabric.Textbox(noteData.text, {
                left: 110,
                top: 110,
                width: 200,
                fontSize: 18,
                fontFamily: 'Segoe UI, Arial, sans-serif',
                fill: noteData.textColor,
                textAlign: 'left',
                editable: true,
                fontWeight: 'bold',
                shadow: new fabric.Shadow({
                    color: 'rgba(255,255,255,0.18)',
                    blur: 2,
                    offsetX: 1,
                    offsetY: 1,
                }),
                padding: 8,
                cornerSize: 8,
            });

            // Group rectangle and text together
            const stickyNoteGroup = new fabric.Group([noteRect, noteText], {
                left: 100,
                top: 100,
                selectable: true,
                hasControls: true,
                hoverCursor: 'pointer',
            });

            // Make the text editable by handling double-click events
            stickyNoteGroup.on('mousedblclick', function () {
                noteText.enterEditing();
                noteText.hiddenTextarea && noteText.hiddenTextarea.focus();
                wbEditingNoteText = noteText;
            });

            addWbCanvasObj(stickyNoteGroup);
        }
    });
}

async function setupFileSelection({ title, accept, renderToCanvas }) {
    const file = await rc.openFilePickerModal({
        title,
        accept,
        confirmButtonText: 'Add to board',
    });
    if (file) renderToCanvas(file);
}

function renderImageToCanvas(wbCanvasImg, point) {
    if (wbCanvasImg && wbCanvasImg.size > 0) {
        let reader = new FileReader();
        reader.onload = function (event) {
            let imgObj = new Image();
            imgObj.src = event.target.result;
            imgObj.onload = function () {
                let image = new fabric.Image(imgObj);
                wbFitImage(image);
                addWbCanvasObj(image, point);
            };
        };
        reader.readAsDataURL(wbCanvasImg);
    }
}

async function renderPdfToCanvas(wbCanvasPdf, point) {
    if (!wbCanvasPdf || wbCanvasPdf.size === 0) return;
    try {
        const pages = await wbLoadPdfPages(wbCanvasPdf);
        wbAddPdfPages(pages, point);
    } catch (error) {
        console.error('Error converting PDF to images', error?.message || error);
    }
}

// Pages as images sized in PDF points: the same on every device, whatever its pixel density
async function wbLoadPdfPages(file) {
    const pdfjsLib = window['pdfjs-dist/build/pdf'];
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
    const pages = [];
    // One page at a time keeps memory flat and the order deterministic
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const { dataUrl, scale } = await wbRenderPdfPage(page);
        const image = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = dataUrl;
        });
        pages.push(new fabric.Image(image, { scaleX: 1 / scale, scaleY: 1 / scale }));
    }
    return pages;
}

// Compact JPEG of a page, stepping down until it fits a per-page budget well under the server's message cap
async function wbRenderPdfPage(page) {
    const attempts = [
        { scale: 1.5, quality: 0.8 },
        { scale: 1.25, quality: 0.7 },
        { scale: 1, quality: 0.6 },
    ];
    let result;
    for (const { scale, quality } of attempts) {
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport }).promise;
        result = { dataUrl: canvas.toDataURL('image/jpeg', quality), scale };
        if (result.dataUrl.length <= wbPdfMaxPageChars) break;
    }
    return result;
}

// Page 1 centered on the point (or the visible board), the next pages stacked below it in order
function wbAddPdfPages(pages, point) {
    if (!pages.length) return;
    const gap = 40;
    const [first, ...rest] = pages;
    wbPlaceObject(first, point);
    let previous = first;
    rest.forEach((page) => {
        const center = previous.getCenterPoint();
        const top = center.y + previous.getScaledHeight() / 2 + gap;
        page.setPositionByOrigin(new fabric.Point(center.x, top + page.getScaledHeight() / 2), 'center', 'center');
        page.setCoords();
        previous = page;
    });
    pages.forEach((page) => wbCanvas.add(page));
    wbCanvas.setActiveObject(pages.length > 1 ? new fabric.ActiveSelection(pages, { canvas: wbCanvas }) : first);
    wbCanvas.requestRenderAll();
    whiteboardResetAllMode();
    whiteboardIsObjectMode(true);
}

function addWbCanvasObj(obj, point) {
    if (obj) {
        wbPlaceObject(obj, point);
        wbCanvas.add(obj).setActiveObject(obj);
        whiteboardResetAllMode();
        whiteboardIsObjectMode(true);
    } else {
        console.error('Invalid input. Expected an obj of canvas elements');
    }
}

// Part of the board currently on screen, in scene coordinates
function wbGetVisibleSceneRect() {
    const zoom = wbCanvas.getZoom() || 1;
    const vpt = wbCanvas.viewportTransform;
    return {
        left: -vpt[4] / zoom,
        top: -vpt[5] / zoom,
        width: wbCanvas.getWidth() / zoom,
        height: wbCanvas.getHeight() / zoom,
    };
}

function wbGetScenePointFromClient(clientX, clientY) {
    const rect = wbCanvas.upperCanvasEl.getBoundingClientRect();
    const point = new fabric.Point(clientX - rect.left, clientY - rect.top);
    return fabric.util.transformPoint(point, fabric.util.invertTransform(wbCanvas.viewportTransform));
}

// Fit an image into half of the visible board, never upscaling it
function wbFitImage(image) {
    if (!image?.width || !image?.height) return;
    const view = wbGetVisibleSceneRect();
    image.scale(Math.min(1, (view.width * 0.5) / image.width, (view.height * 0.5) / image.height));
}

// Center a new object on the given point (or the visible board), kept on screen and off identical spots
function wbPlaceObject(obj, point) {
    const view = wbGetVisibleSceneRect();
    const width = obj.getScaledWidth();
    const height = obj.getScaledHeight();
    const clamp = (value, start, size, objSize) =>
        objSize >= size ? start + size / 2 : Math.max(start + objSize / 2, Math.min(start + size - objSize / 2, value));
    const isTaken = (x, y) =>
        wbCanvas.getObjects().some((other) => {
            if (other === obj || other.evented === false) return false;
            const center = other.getCenterPoint();
            return Math.abs(center.x - x) < 1 && Math.abs(center.y - y) < 1;
        });

    let x = Number.isFinite(point?.x) ? point.x : view.left + view.width / 2;
    let y = Number.isFinite(point?.y) ? point.y : view.top + view.height / 2;
    for (let i = 0; i < 20; i++) {
        x = clamp(x, view.left, view.width, width);
        y = clamp(y, view.top, view.height, height);
        if (!isTaken(x, y)) break;
        x += 24;
        y += 24;
    }
    obj.setPositionByOrigin(new fabric.Point(x, y), 'center', 'center');
    obj.setCoords();
}

function setupWhiteboardLocalListeners() {
    let lastTapTarget = null;
    let lastTapAt = 0;

    wbCanvas.on('mouse:down', function (e) {
        mouseDown(e);

        // Exit sticky note editing when clicking outside its text
        if (wbEditingNoteText?.isEditing && e.target !== wbEditingNoteText) {
            wbEditingNoteText.exitEditing();
            wbEditingNoteText = null;
        }

        if (isMobileDevice) {
            const tappedAt = Date.now();
            const isDoubleTap = e.target && e.target === lastTapTarget && tappedAt - lastTapAt < 500;

            lastTapTarget = e.target;
            lastTapAt = tappedAt;

            if (isDoubleTap) {
                lastTapTarget = null;
                lastTapAt = 0;
                editWhiteboardGroupedText(e);
            }
        }
    });
    wbCanvas.on('mouse:dblclick', function (e) {
        if (!isMobileDevice) editWhiteboardGroupedText(e);
    });
    wbCanvas.on('mouse:up', function (event) {
        mouseUp(event);
    });
    wbCanvas.on('mouse:move', function (event) {
        mouseMove(event);
    });
    wbCanvas.on('object:added', function (event) {
        objectAdded(event.target);
    });
    wbCanvas.on('object:modified', function (event) {
        const target = event.target;
        // A moved/scaled multi-selection is not a board object: sync each of its objects
        if (target?.type === 'activeSelection') return target.getObjects().forEach(wbEmitObjectUpsert);
        wbEmitObjectUpsert(target);
    });
    wbCanvas.on('object:removed', function (event) {
        wbEmitObjectRemove(event.target);
    });
    wbCanvas.on('text:changed', function (event) {
        wbScheduleTextSync(event.target);
    });
    wbCanvas.on('mouse:over', function (event) {
        wbShowAuthorLabel(event.target);
    });
    wbCanvas.on('mouse:out', function () {
        if (!wbCanvas.getActiveObject()) wbHideAuthorLabel();
    });
    wbCanvas.on('selection:created', function (event) {
        wbShowAuthorLabel(event.selected?.[0]);
    });
    wbCanvas.on('selection:updated', function (event) {
        wbShowAuthorLabel(event.selected?.[0]);
    });
    wbCanvas.on('selection:cleared', wbHideAuthorLabel);
    wbCanvas.on('object:moving', function (event) {
        wbShowAuthorLabel(event.target);
    });
    wbCanvas.on('object:scaling', function (event) {
        wbShowAuthorLabel(event.target);
    });
    wbCanvas.on('object:rotating', function (event) {
        wbShowAuthorLabel(event.target);
    });
}

async function editWhiteboardGroupedText(e) {
    const group = e.target;
    if (!group || group.type !== 'group' || typeof group.getObjects !== 'function') return;

    const objects = group.getObjects();
    const frameBorder = objects.find((obj) => obj.type === 'rect' && obj.strokeDashArray?.length);
    const frameTitle = objects.find((obj) => obj.type === 'textbox');
    if (!frameBorder || !frameTitle) return;

    const result = await Swal.fire({
        background: swalBackground,
        title: 'Edit frame title',
        input: 'text',
        inputValue: frameTitle.text,
        inputAttributes: { maxlength: 120 },
        showCancelButton: true,
        confirmButtonText: 'Save',
        inputValidator: (value) =>
            !value.trim() ? window.i18n?.t('Enter a frame title', 'dialogs') || 'Enter a frame title' : undefined,
    });
    if (!result.isConfirmed) return;

    frameTitle.set('text', result.value.trim());
    group.addWithUpdate();
    group.setCoords();
    wbCanvas.requestRenderAll();
    wbEmitObjectUpsert(group);
}

function mouseDown(e) {
    wbIsDrawing = true;
    wbSyncParticipantPointer(e, true);
    if (wbIsEraser && e.target) {
        if (!wbVanishingObjects.includes(e.target)) {
            wbPop.push(e.target); // To allow redo
        }
        wbCanvas.remove(e.target);
        return;
    }
}

function mouseUp(e) {
    wbSyncParticipantPointer(e, false, true);
    wbIsDrawing = false;
}

function mouseMove(e) {
    if (wbIsEraser) {
        wbCanvas.hoverCursor = 'not-allowed';
    } else {
        wbCanvas.hoverCursor = 'move';
    }
    if (!wbIsDrawing) return;
    wbSyncParticipantPointer(e, true);
}

function objectAdded(obj) {
    if (wbIsApplyingRemote) return;
    if (!wbIsRedoing) wbPop = [];
    wbIsRedoing = false;
    wbHandleVanishingObjects();
    const duplicateId =
        obj?.wbId && wbCanvas.getObjects().some((candidate) => candidate !== obj && candidate.wbId === obj.wbId);
    if (duplicateId) obj.set({ wbId: null, wbAuthor: null, wbAuthorId: null });
    wbEmitObjectUpsert(obj);
}

function wbGetObjectId(obj) {
    if (!obj) return null;
    if (!obj.wbId) {
        const randomId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${++wbObjectIdCounter}`;
        obj.set('wbId', `${rc.peer_id}-${randomId}`);
    }
    return obj.wbId;
}

function wbCanSyncObjects() {
    return !wbIsApplyingRemote && !isWhiteboardReadOnly() && rc.thereAreParticipants();
}

function wbGetEventPointer(event) {
    const pointer = event?.absolutePointer || event?.pointer;
    if (!pointer || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return null;
    // The board is unbounded; stay within what the server relays
    const limit = 100_000;
    return {
        x: Math.max(-limit, Math.min(limit, pointer.x)),
        y: Math.max(-limit, Math.min(limit, pointer.y)),
    };
}

function wbSyncParticipantPointer(event, active, force = false) {
    const pointer = wbGetEventPointer(event);
    if (!pointer || !wbShowParticipantNames || wbIsApplyingRemote || isWhiteboardReadOnly()) return;

    const now = Date.now();
    if (!force && now - wbLastPointerEmitAt < 50) return;
    wbLastPointerEmitAt = now;

    const data = {
        peer_id: rc.peer_id,
        peer_name,
        x: pointer.x,
        y: pointer.y,
        active,
    };
    wbUpdateParticipantLabel(data);
    if (rc.thereAreParticipants()) rc.socket.emit('whiteboardPointer', data);
}

function wbUpdateParticipantLabel(data) {
    const labelsContainer = getId('whiteboardParticipantLabels');
    if (
        !wbShowParticipantNames ||
        !labelsContainer ||
        !data?.peer_id ||
        !Number.isFinite(data.x) ||
        !Number.isFinite(data.y)
    )
        return;

    let entry = wbParticipantLabels.get(data.peer_id);
    if (!entry) {
        const element = document.createElement('div');
        element.className = 'whiteboard-participant-label';
        labelsContainer.appendChild(element);
        entry = { element, x: data.x, y: data.y, hideTimer: null, fadeTimer: null };
        wbParticipantLabels.set(data.peer_id, entry);
    }

    clearTimeout(entry.hideTimer);
    clearTimeout(entry.fadeTimer);
    entry.x = data.x;
    entry.y = data.y;
    entry.element.textContent = String(data.peer_name || 'Participant')
        .trim()
        .slice(0, 40);
    entry.element.classList.remove('hidden', 'is-hiding');
    entry.element.classList.toggle('is-active', Boolean(data.active));
    wbPositionParticipantLabel(entry);

    if (!data.active) {
        entry.hideTimer = setTimeout(() => {
            entry.element.classList.add('is-hiding');
            entry.fadeTimer = setTimeout(() => entry.element.classList.add('hidden'), 180);
        }, 2000);
    }
}

function wbPositionParticipantLabel(entry) {
    if (!entry?.element || !wbCanvas?.upperCanvasEl) return;
    const labelsContainer = getId('whiteboardParticipantLabels');
    const canvasRect = wbCanvas.upperCanvasEl.getBoundingClientRect();
    const containerRect = labelsContainer.getBoundingClientRect();
    const point = fabric.util.transformPoint(new fabric.Point(entry.x, entry.y), wbCanvas.viewportTransform);
    const left = canvasRect.left - containerRect.left + point.x;
    const top = canvasRect.top - containerRect.top + point.y;

    entry.element.style.left = `${Math.max(12, Math.min(labelsContainer.clientWidth - 12, left))}px`;
    entry.element.style.top = `${Math.max(24, Math.min(labelsContainer.clientHeight, top))}px`;
}

function wbRepositionParticipantLabels() {
    wbParticipantLabels.forEach(wbPositionParticipantLabel);
}

function wbUpdateParticipantLabelFromObject(obj) {
    if (!obj?.wbAuthorId || !obj.wbAuthor) return;
    const bounds = obj.getBoundingRect(true, true);
    wbUpdateParticipantLabel({
        peer_id: obj.wbAuthorId,
        peer_name: obj.wbAuthor,
        x: bounds.left + bounds.width / 2,
        y: bounds.top + bounds.height,
        active: false,
    });
}

function wbClearParticipantLabels() {
    wbParticipantLabels.forEach(({ element, hideTimer, fadeTimer }) => {
        clearTimeout(hideTimer);
        clearTimeout(fadeTimer);
        element.remove();
    });
    wbParticipantLabels.clear();
    wbHideAuthorLabel();
}

function setWhiteboardParticipantNames(status) {
    wbShowParticipantNames = Boolean(status);
    const toggle = getId('whiteboardParticipantNamesSwitch');
    if (toggle) {
        toggle.checked = wbShowParticipantNames;
        toggle.setAttribute('aria-checked', String(wbShowParticipantNames));
    }
    if (!wbShowParticipantNames) wbClearParticipantLabels();
}

// Someone draws: show the board, unless it would hide the editor of who is writing.
// The drawings are applied anyway and show when the board opens
function showWhiteboardForDrawing() {
    if (wbIsOpen) return;
    if (rc.isEditorVisible()) wbIsKeptClosed = true;
    else toggleWhiteboard();
}

// Open and not hidden behind the editor
function isWhiteboardVisible() {
    return wbIsOpen && rc.parkedStagePanel !== whiteboard;
}

function handleWhiteboardPointer(data) {
    if (!data || !wbCanvas) return;
    showWhiteboardForDrawing();
    wbUpdateParticipantLabel(data);
}

function wbShowAuthorLabel(obj) {
    const label = getId('whiteboardAuthorLabel');
    if (!wbShowParticipantNames || !label || !obj?.wbAuthor || obj.type === 'activeSelection')
        return wbHideAuthorLabel();

    const canvasArea = label.parentElement;
    const canvasRect = wbCanvas.upperCanvasEl.getBoundingClientRect();
    const areaRect = canvasArea.getBoundingClientRect();
    // Canvas pixels (zoom applied), not scene coordinates
    const bounds = obj.getBoundingRect(false, true);
    const canvasLeft = canvasRect.left - areaRect.left;
    const canvasTop = canvasRect.top - areaRect.top;
    const left = canvasLeft + bounds.left + bounds.width / 2;
    const top = canvasTop + bounds.top;

    label.textContent = String(obj.wbAuthor).trim().slice(0, 40);
    label.style.left = `${Math.max(canvasLeft + 12, Math.min(canvasLeft + canvasRect.width - 12, left))}px`;
    label.style.top = `${Math.max(canvasTop + 24, top)}px`;
    label.classList.remove('hidden');
}

function wbHideAuthorLabel() {
    getId('whiteboardAuthorLabel')?.classList.add('hidden');
}

function wbEmitObjectUpsert(obj) {
    if (!obj || !wbCanSyncObjects()) return;
    obj.set({ wbAuthor: peer_name, wbAuthorId: rc.peer_id });
    wbUpdateParticipantLabelFromObject(obj);
    rc.socket.emit('whiteboardObject', {
        action: 'upsert',
        object_id: wbGetObjectId(obj),
        object: wbSerializeObject(obj),
    });
}

// Objects inside an active selection keep coordinates relative to it: serialize them in scene coordinates
function wbSerializeObject(obj) {
    const props = ['wbId', 'wbAuthor', 'wbAuthorId'];
    const selection = obj.group?.type === 'activeSelection' ? obj.group : null;
    if (!selection) return obj.toObject(props);

    const keys = ['flipX', 'flipY', 'scaleX', 'scaleY', 'skewX', 'skewY', 'angle', 'left', 'top'];
    const relative = Object.fromEntries(keys.map((key) => [key, obj[key]]));
    const matrix = fabric.util.multiplyTransformMatrices(selection.calcTransformMatrix(), obj.calcOwnMatrix());
    fabric.util.applyTransformToObject(obj, matrix);
    const data = obj.toObject(props);
    obj.set(relative);
    obj.setCoords();
    return data;
}

function wbEmitObjectRemove(obj) {
    if (!obj || !wbCanSyncObjects()) return;
    rc.socket.emit('whiteboardObject', {
        action: 'remove',
        object_id: wbGetObjectId(obj),
    });
}

function wbScheduleTextSync(obj) {
    if (!obj || wbIsApplyingRemote) return;
    const objectId = wbGetObjectId(obj);
    clearTimeout(wbTextSyncTimers.get(objectId));
    wbTextSyncTimers.set(
        objectId,
        setTimeout(() => {
            wbTextSyncTimers.delete(objectId);
            wbEmitObjectUpsert(obj);
        }, 100)
    );
}

function handleWhiteboardObject(data) {
    if (!data || !wbCanvas) return;
    showWhiteboardForDrawing();

    if (data.action === 'remove') {
        const existing = wbCanvas.getObjects().find((obj) => obj.wbId === data.object_id);
        wbIsApplyingRemote = true;
        if (existing) wbCanvas.remove(existing);
        wbCanvas.requestRenderAll();
        wbIsApplyingRemote = false;
        return;
    }

    if (data.action !== 'upsert' || !data.object) {
        return;
    }

    fabric.util.enlivenObjects([data.object], (objects) => {
        const updated = objects[0];
        if (updated) {
            const existing = wbCanvas.getObjects().find((obj) => obj.wbId === data.object_id);
            wbIsApplyingRemote = true;
            updated.set({
                wbId: data.object_id,
                wbAuthor: data.object.wbAuthor,
                wbAuthorId: data.object.wbAuthorId,
            });
            if (existing) {
                const index = wbCanvas.getObjects().indexOf(existing);
                wbCanvas.remove(existing);
                wbCanvas.insertAt(updated, index, false);
            } else {
                wbCanvas.add(updated);
            }
            wbCanvas.requestRenderAll();
            wbIsApplyingRemote = false;
            wbUpdateParticipantLabelFromObject(updated);
        }
    });
}

function wbCanvasBackgroundColor(color) {
    document.documentElement.style.setProperty('--wb-bg', color);
    wbBackgroundColorEl.value = color;
    wbCanvas.setBackgroundColor(color);
    wbCanvas.renderAll();
}

function wbCanvasUndo() {
    if (wbCanvas._objects.length > 0) {
        const obj = wbCanvas._objects.pop();
        if (!wbVanishingObjects.includes(obj)) {
            wbPop.push(obj);
        }
        wbCanvas.renderAll();
    }
}

function wbCanvasRedo() {
    if (wbPop.length > 0) {
        wbIsRedoing = true;
        wbCanvas.add(wbPop.pop());
    }
}

function wbCanvasClear() {
    wbCanvas.clear();
    wbClearParticipantLabels();
    wbCanvas.renderAll();
}

function wbCanvasSaveImg() {
    if (rc.isWhiteboardSaveBlocked()) return rc.warnWhiteboardSaveBlocked();
    // Export the board area plus any content outside it, at scene scale, whatever the current view
    const board = wbGetBoardRect();
    const content = wbGetContentRect() || board;
    const left = Math.min(board.left, content.left);
    const top = Math.min(board.top, content.top);
    const width = Math.max(board.left + board.width, content.left + content.width) - left;
    const height = Math.max(board.top + board.height, content.top + content.height) - top;
    const scale = Math.min(1, 8192 / Math.max(width, height));
    const zoom = wbCanvas.getZoom();
    const vpt = wbCanvas.viewportTransform;

    wbIsExporting = true;
    let dataURL;
    try {
        dataURL = wbCanvas.toDataURL({
            format: 'png',
            left: left * zoom + vpt[4],
            top: top * zoom + vpt[5],
            width: width * zoom,
            height: height * zoom,
            multiplier: scale / zoom,
        });
    } finally {
        wbIsExporting = false;
    }
    const dataNow = getDataTimeString();
    const fileName = `whiteboard-${dataNow}.png`;
    saveDataToFile(dataURL, fileName);
}

function wbUpdate() {
    if ((wbIsOpen || wbIsKeptClosed) && (!isRulesActive || isPresenter)) {
        console.log('IsPresenter: update whiteboard canvas to the participants in the room');
        wbCanvasToJson();
        whiteboardAction(getWhiteboardAction(wbIsLock ? 'lock' : 'unlock'));
        whiteboardAction({ ...getWhiteboardAction('participantNames'), status: wbShowParticipantNames });
    }
}

function wbCanvasToJson() {
    console.log('wbCanvasToJson called');
    if (isWhiteboardReadOnly()) {
        console.log('Not presenter and whiteboard is locked. Exiting');
        return;
    }
    if (!rc.thereAreParticipants()) {
        console.log('No participants. Exiting');
        return;
    }
    wbCanvas.getObjects().forEach((obj) => {
        wbGetObjectId(obj);
        if (!obj.wbAuthor) obj.set('wbAuthor', peer_name);
        if (!obj.wbAuthorId) obj.set('wbAuthorId', rc.peer_id);
    });
    let wbCanvasJson = JSON.stringify(wbCanvas.toJSON(['wbId', 'wbAuthor', 'wbAuthorId']));
    console.log('Emitting wbCanvasToJson');
    rc.socket.emit('wbCanvasToJson', wbCanvasJson);
}

function JsonToWbCanvas(json) {
    showWhiteboardForDrawing();
    wbIsRedoing = true;
    wbIsApplyingRemote = true;
    wbCanvas.loadFromJSON(json, function () {
        setupWhiteboardCanvasSize();
        wbIsRedoing = false;
        wbIsApplyingRemote = false;
    });
    if (!wbCanvas.isDrawingMode && isWhiteboardReadOnly()) {
        wbDrawing(false);
    }
}

function getWhiteboardAction(action) {
    return {
        peer_name: peer_name,
        action: action,
    };
}

function confirmClearBoard() {
    Swal.fire({
        background: swalBackground,
        imageUrl: image.delete,
        position: 'center',
        title: 'Clear the board',
        text: 'Are you sure you want to clear the board?',
        ...swalDestructiveOptions(),
        confirmButtonText: 'Clear board',
        cancelButtonText: 'Cancel',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            whiteboardAction(getWhiteboardAction('clear'));
            sound('delete');
        }
    });
}

function showWhiteboardShortcuts() {
    const whiteboardShortcutsContent = getId('whiteboardShortcutsContent');
    if (!whiteboardShortcutsContent) {
        console.error('Whiteboard shortcuts content not found');
        return;
    }
    Swal.fire({
        background: swalBackground,
        position: 'center',
        title: 'Whiteboard Shortcuts',
        html: whiteboardShortcutsContent.innerHTML,
        confirmButtonText: 'Got it!',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
}

function toggleLockUnlockWhiteboard() {
    wbIsLock = !wbIsLock;

    const btnToShow = wbIsLock ? whiteboardLockBtn : whiteboardUnlockBtn;
    const btnToHide = wbIsLock ? whiteboardUnlockBtn : whiteboardLockBtn;
    const btnColor = wbIsLock ? 'red' : 'var(--ink)';
    const action = wbIsLock ? 'lock' : 'unlock';

    show(btnToShow);
    hide(btnToHide);
    setColor(whiteboardLockBtn, btnColor);

    whiteboardAction(getWhiteboardAction(action));

    if (wbIsLock) {
        userLog('success', 'The whiteboard is locked. \n The participants cannot interact with it.', 'top-end', 1800);
        sound('locked');
    } else {
        userLog('info', 'The whiteboard is unlocked. \n The participants can interact with it.', 'top-end', 1800);
    }
}

function whiteboardAction(data, emit = true) {
    if (emit) {
        if (rc.thereAreParticipants()) {
            rc.socket.emit('whiteboardAction', data);
        }
    } else {
        // Security: peer_name is attacker-controllable in upstream payloads and the
        // Swal toast renders the title as HTML. Escape angle brackets / quotes so a
        // crafted name like `<img src=//attacker/track>` can't trigger outbound
        // requests in every recipient's browser.
        const safePeerName = String(data.peer_name || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const safeAction = String(data.action || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        if (data.action !== 'participantNames') {
            userLog(
                'info',
                `${safePeerName} <i class="fas fa-chalkboard-teacher"></i> whiteboard action: ${safeAction}`,
                'top-end'
            );
        }
    }

    switch (data.action) {
        case 'bgcolor':
            wbCanvasBackgroundColor(data.color);
            break;
        case 'undo':
            wbCanvasUndo();
            break;
        case 'redo':
            wbCanvasRedo();
            break;
        case 'clear':
            wbCanvasClear();
            break;
        case 'participantNames':
            setWhiteboardParticipantNames(data.status);
            break;
        case 'lock':
            if (!isPresenter) {
                wbIsLock = true;
                updateWhiteboardAccess();
            }
            break;
        case 'unlock':
            if (!isPresenter) {
                wbIsLock = false;
                updateWhiteboardAccess();
            }
            break;
        case 'close':
            wbIsKeptClosed = false;
            if (wbIsOpen) toggleWhiteboard();
            if (wbIsBgTransparent) setTheme();
            break;
        default:
            break;
        //...
    }
}

// Locked by a presenter, or left to the presenters by the moderator
function isWhiteboardReadOnly() {
    return (!isPresenter && wbIsLock) || rc.isGuestFeatureOff('whiteboard');
}

function updateWhiteboardAccess() {
    const canDraw = !isWhiteboardReadOnly();
    elemDisplay('whiteboardTitle', canDraw, 'flex');
    elemDisplay('whiteboardOptions', canDraw, 'flex');
    elemDisplay('whiteboardButton', canDraw && BUTTONS.main.whiteboardButton, 'flex');
    wbDrawing(canDraw);
}

function wbDrawing(status) {
    wbCanvas.isDrawingMode = status; // Disable free drawing
    wbCanvas.selection = status; // Disable object selection
    wbCanvas.forEachObject(function (obj) {
        obj.selectable = status; // Make all objects unselectable
    });
}

// ####################################################
// HANDLE WHITEBOARD DRAG AND DROP
// ####################################################

function setupWhiteboardDragAndDrop() {
    if (!wbCanvas) return;

    // Prevent default drag behaviors
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((eventName) => {
        wbCanvas.upperCanvasEl.addEventListener(eventName, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    // Highlight drop area
    ['dragenter', 'dragover'].forEach((eventName) => {
        wbCanvas.upperCanvasEl.addEventListener(
            eventName,
            () => {
                wbCanvas.upperCanvasEl.style.border = '1px dashed #fff';
            },
            false
        );
    });

    ['dragleave', 'drop'].forEach((eventName) => {
        wbCanvas.upperCanvasEl.addEventListener(
            eventName,
            () => {
                wbCanvas.upperCanvasEl.style.border = '';
            },
            false
        );
    });

    // Handle dropped files
    wbCanvas.upperCanvasEl.addEventListener('drop', handleWhiteboardDrop, false);
}

function handleWhiteboardDrop(e) {
    const dt = e.dataTransfer;
    const files = dt.files;

    if (files.length === 0) return;

    const file = files[0];
    const fileType = file.type;

    switch (true) {
        case fileType.startsWith('image/'):
            renderImageToCanvas(file, wbGetScenePointFromClient(e.clientX, e.clientY));
            break;
        case fileType === 'application/pdf':
            renderPdfToCanvas(file, wbGetScenePointFromClient(e.clientX, e.clientY));
            break;
        default:
            userLog('warning', `Unsupported file type: ${fileType}. Please drop an image or PDF file.`, 'top-end');
            break;
    }
}

// ####################################################
// HANDLE WHITEBOARD SHORTCUTS
// ####################################################

function setupWhiteboardShortcuts() {
    document.addEventListener('keydown', (event) => {
        if (!wbIsOpen) return;

        // Alt+Ctrl/Cmd combos create objects (handled below), so the general shortcuts must exclude Alt
        const isCmdOrCtrl = (event.ctrlKey || event.metaKey) && !event.altKey;

        // Whiteboard clone shortcut: Cmd+C/Ctrl+C
        if ((event.key === 'c' || event.key === 'C') && isCmdOrCtrl) {
            whiteboardCloneObject();
            event.preventDefault();
            return;
        }
        // Whiteboard erase shortcut: Cmd+X/Ctrl+X
        if ((event.key === 'x' || event.key === 'X') && isCmdOrCtrl) {
            whiteboardEraseObject();
            event.preventDefault();
            return;
        }

        // Whiteboard undo shortcuts: Cmd+Z/Ctrl+Z
        if ((event.key === 'z' || event.key === 'Z') && isCmdOrCtrl && !event.shiftKey) {
            whiteboardAction(getWhiteboardAction('undo'));
            event.preventDefault();
            return;
        }
        // Whiteboard Redo shortcuts: Cmd+Shift+Z/Ctrl+Shift+Z or Cmd+Y/Ctrl+Y
        if (
            ((event.key === 'z' || event.key === 'Z') && isCmdOrCtrl && event.shiftKey) ||
            ((event.key === 'y' || event.key === 'Y') && isCmdOrCtrl)
        ) {
            whiteboardAction(getWhiteboardAction('redo'));
            event.preventDefault();
            return;
        }
        // Whiteboard delete shortcut: Delete / Backspace
        if (event.key === 'Delete' || event.key === 'Backspace') {
            whiteboardDeleteObject();
            event.preventDefault();
            return;
        }

        // Use event.code and check for Alt+Meta (Mac) or Alt+Ctrl (Windows/Linux)
        if (event.code && event.altKey && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
            switch (event.code) {
                case 'KeyT': // Text
                    whiteboardAddObj('text');
                    event.preventDefault();
                    break;
                case 'KeyL': // Line
                    whiteboardAddObj('line');
                    event.preventDefault();
                    break;
                case 'KeyA': // Arrow
                    whiteboardAddObj('arrow');
                    event.preventDefault();
                    break;
                case 'KeyC': // Circle
                    whiteboardAddObj('circle');
                    event.preventDefault();
                    break;
                case 'KeyR': // Rectangle
                    whiteboardAddObj('rect');
                    event.preventDefault();
                    break;
                case 'KeyK': // Triangle (Alt+Ctrl+G is reserved by Chrome on Windows for Gemini)
                    whiteboardAddObj('triangle');
                    event.preventDefault();
                    break;
                case 'KeyD': // Diamond
                    whiteboardAddObj('diamond');
                    event.preventDefault();
                    break;
                case 'KeyF': // Frame
                    whiteboardAddObj('frame');
                    event.preventDefault();
                    break;
                case 'KeyN': // Sticky Note
                    whiteboardAddObj('stickyNote');
                    event.preventDefault();
                    break;
                case 'KeyU': // Image (from URL)
                    whiteboardAddObj('imgUrl');
                    event.preventDefault();
                    break;
                case 'KeyV': // Vanishing Pen
                    whiteboardResetAllMode();
                    whiteboardIsVanishingMode(!wbIsVanishing);
                    event.preventDefault();
                    break;
                case 'KeyI': // Image (from file)
                    whiteboardAddObj('imgFile');
                    event.preventDefault();
                    break;
                case 'KeyP': // PDF (from file)
                    whiteboardAddObj('pdfFile');
                    event.preventDefault();
                    break;
                case 'KeyQ': // Clear Board
                    confirmClearBoard();
                    event.preventDefault();
                    break;
                default:
                    break;
            }
        }
    });
}

// ####################################################
// HANDLE PARTICIPANTS
// ####################################################

async function getRemotePeerInfo(peer_id) {
    const peers = await getRoomPeers();
    for (let peer of Array.from(peers.keys()).filter((id) => id === peer_id)) {
        return peers.get(peer).peer_info;
    }
    return false;
}

async function getRoomPeers() {
    let room_info = await rc.getRoomInfo();
    return new Map(JSON.parse(room_info.peers));
}

async function saveRoomPeers() {
    const peers = await getRoomPeers();
    let peersToSave = [];
    for (let peer of Array.from(peers.keys())) {
        peersToSave.push(peers.get(peer).peer_info);
    }
    saveObjToJsonFile(peersToSave, 'PARTICIPANTS');
}

async function getRoomParticipants() {
    const room_info = await rc.getRoomInfo();
    const peers = new Map(JSON.parse(room_info.peers));
    prunePeersLeftFromHiddenIds(peers);
    // Broadcast guests only receive the presenters, but the count is always the whole room
    participantsCount = room_info.peersCount;
    const lists = getParticipantsList(peers);
    dropParticipantMenuPortals();
    participantsList.innerHTML = lists;
    const dropdowns = participantsList.querySelectorAll('.dropdown');
    handleParticipantDropdownPortal(dropdowns);
    handleDropdownHover(dropdowns);
    rc.refreshSpeakingParticipants();
    rc.refreshUnreadParticipants();
    refreshParticipantsCount(participantsCount, false);
    setParticipantsTippy(peers);
    rc.updateChatAIGrants(peers);
    refreshParticipantsAIFilter();
    refreshHiddenParticipantsButton();
    if (isHiddenParticipantsFilterActive) applyHiddenParticipantsFilter();
    if (isBreakoutPanelOpen) refreshBreakoutPanel();
    console.log('*** Refresh Chat participant lists ***');
}

function dropParticipantMenuPortals() {
    document.querySelectorAll('body > .participant-list-dropdown-menu').forEach((menu) => menu.remove());
}

/**
 * The participants list scrolls (overflow) and the chat panel is transformed when centered,
 * which clips the absolutely positioned menu. Move it to <body> while open so it can overflow.
 * @param {NodeList} dropdowns
 */
function handleParticipantDropdownPortal(dropdowns) {
    dropdowns.forEach((dropdown) => {
        const toggle = dropdown.querySelector('.dropdown-toggle');
        const menu = dropdown.querySelector('.dropdown-menu');

        if (!toggle || !menu) return;

        let placeholder = null;

        toggle.addEventListener('show.bs.dropdown', () => {
            if (placeholder) return;
            placeholder = document.createComment('participant-menu');
            menu.replaceWith(placeholder);
            document.body.appendChild(menu);
        });

        toggle.addEventListener('shown.bs.dropdown', () => fitParticipantMenuToViewport(toggle, menu));

        toggle.addEventListener('hidden.bs.dropdown', () => {
            menu.style.removeProperty('max-height');
            if (!placeholder) return;
            placeholder.replaceWith(menu);
            placeholder = null;
        });
    });
}

/**
 * Cap the menu height to the free space above/below the toggle, so it is never taller than
 * the viewport (otherwise its bottom is unreachable even when scrolling) and Popper can flip it.
 * @param {HTMLElement} toggle
 * @param {HTMLElement} menu
 */
function fitParticipantMenuToViewport(toggle, menu) {
    const margin = 12;
    const maxMenuHeight = 520;
    menu.style.removeProperty('max-height');
    const naturalHeight = Math.min(menu.scrollHeight + 2, maxMenuHeight);
    const toggleRect = toggle.getBoundingClientRect();
    const spaceBelow = window.innerHeight - toggleRect.bottom - margin;
    const spaceAbove = toggleRect.top - margin;
    const available = Math.max(spaceBelow, spaceAbove);
    const height = Math.max(Math.min(naturalHeight, available), 120);
    menu.style.setProperty('max-height', `${Math.floor(height)}px`, 'important');
    const dropdown = bootstrap.Dropdown.getInstance(toggle);
    if (dropdown) dropdown.update();
}

function getParticipantsList(peers) {
    let li = '';

    function renderParticipantStatus(statusText) {
        return renderRoomTemplate('participantListStatusTemplate', {
            text: { statusText },
        });
    }

    function renderParticipantActionButton({ buttonClass = 'ml5', buttonId, onClick, iconHtml, label = '' }) {
        return renderRoomTemplate('participantListActionButtonTemplate', {
            text: { label },
            html: { iconHtml },
            attrs: {
                buttonClass,
                buttonId,
                onClick,
            },
        });
    }

    function renderParticipantMenuItem(buttonHtml) {
        return renderRoomTemplate('participantListMenuItemTemplate', {
            html: { buttonHtml },
        });
    }

    function renderParticipantMenuHeader(title, avatarSrc) {
        return renderRoomTemplate('participantListMenuHeaderTemplate', {
            text: { title },
            attrs: { avatarSrc },
        });
    }

    function renderParticipantMenuGroup(label) {
        return renderRoomTemplate('participantListMenuGroupTemplate', {
            text: { label },
        });
    }

    function renderParticipantDropdown(menuId, menuItems, ariaLabel = 'Participant actions') {
        return renderRoomTemplate('participantListDropdownTemplate', {
            html: { menuItems },
            attrs: { menuId, ariaLabel },
        });
    }

    function renderParticipantButtons(buttons) {
        return renderRoomTemplate('participantListActionButtonsTemplate', {
            html: { buttons },
        });
    }

    function renderParticipantItem({
        itemId,
        toId,
        toName,
        itemClass,
        onClick,
        avatarSrc,
        name,
        nameSuffix = '',
        statusHtml,
        dropdownHtml = '',
        buttonsHtml = '',
    }) {
        return renderRoomTemplate('participantListItemTemplate', {
            text: { name },
            html: { nameSuffix, statusHtml, dropdownHtml, buttonsHtml },
            attrs: {
                itemId,
                toId,
                toName,
                itemClass,
                onClick,
                avatarSrc,
            },
        });
    }

    // Not allowed: hidden, or marked as disabled to who can enable it again
    const canModerateChats = !isRulesActive || isPresenter;
    const isChatGPTDisabled = rc.isAIChatDisabled('ChatGPT');
    const isDeepSeekDisabled = rc.isAIChatDisabled('DeepSeek');
    const isPublicChatDisabled = !!rc._moderator.chat_cant_publicly;
    const isChatOff = rc.isGuestFeatureOff('chat');

    function renderAssistantStatus(isDisabled) {
        return isDisabled
            ? renderParticipantStatus('Disabled for everyone')
            : renderParticipantStatus('Only visible to you');
    }

    const chatGPT = BUTTONS.chat.chatGPT !== undefined ? BUTTONS.chat.chatGPT : true;

    // CHAT-GPT
    if (chatGPT && !isChatOff && (!isChatGPTDisabled || rc.canManageAIChat('ChatGPT'))) {
        const chatgpt_active = rc.chatPeerName === 'ChatGPT' ? ' active' : '';

        li = renderParticipantItem({
            itemId: 'ChatGPT',
            toId: 'ChatGPT',
            toName: 'ChatGPT',
            itemClass: `clearfix${chatgpt_active}${isChatGPTDisabled ? ' assistant-disabled' : ''}`,
            onClick: "rc.showPeerAboutAndMessages(this.id, 'ChatGPT', '', event)",
            avatarSrc: image.chatgpt,
            name: 'ChatGPT',
            nameSuffix: ' <span class="chat-peer-badge assistant-green">Assistant</span>',
            statusHtml: renderAssistantStatus(isChatGPTDisabled),
        });
    }

    const deepSeek = BUTTONS.chat.deepSeek !== undefined ? BUTTONS.chat.deepSeek : true;

    // DEEP-SEEK
    if (deepSeek && !isChatOff && (!isDeepSeekDisabled || rc.canManageAIChat('DeepSeek'))) {
        const deepSeek_active = rc.chatPeerName === 'DeepSeek' ? ' active' : '';

        li += renderParticipantItem({
            itemId: 'DeepSeek',
            toId: 'DeepSeek',
            toName: 'DeepSeek',
            itemClass: `clearfix${deepSeek_active}${isDeepSeekDisabled ? ' assistant-disabled' : ''}`,
            onClick: "rc.showPeerAboutAndMessages(this.id, 'DeepSeek', '', event)",
            avatarSrc: image.deepSeek,
            name: 'DeepSeek',
            nameSuffix: ' <span class="chat-peer-badge assistant">Assistant</span>',
            statusHtml: renderAssistantStatus(isDeepSeekDisabled),
        });
    }

    const public_chat_active = rc.chatPeerName === 'all' ? ' active' : '';

    // ALL
    let publicDropdownHtml = '';
    let publicButtonsHtml = '';
    let publicMenuItems = '';

    // ONLY PRESENTER CAN EXECUTE THIS CMD
    if (!isRulesActive || isPresenter) {
        publicMenuItems += renderParticipantMenuGroup('Moderation');

        publicMenuItems += renderParticipantMenuItem(
            renderParticipantActionButton({
                buttonId: 'muteAllParticipantsButton',
                onClick: `rc.peerAction('me','${socket.id}','mute',true,true)`,
                iconHtml: _PEER.audioOff,
                label: 'Mute all participants',
            })
        );
        publicMenuItems += renderParticipantMenuItem(
            renderParticipantActionButton({
                buttonId: 'hideAllParticipantsButton',
                onClick: `rc.peerAction('me','${socket.id}','hide',true,true)`,
                iconHtml: _PEER.videoOff,
                label: 'Hide all participants',
            })
        );
        publicMenuItems += renderParticipantMenuItem(
            renderParticipantActionButton({
                buttonId: 'stopAllParticipantsButton',
                onClick: `rc.peerAction('me','${socket.id}','stop',true,true)`,
                iconHtml: _PEER.screenOff,
                label: 'Stop all screens sharing',
            })
        );

        if (BUTTONS.settings.customNoiseSuppression) {
            publicMenuItems += renderParticipantMenuItem(
                renderParticipantActionButton({
                    buttonId: 'noiseOnAllParticipantsButton',
                    onClick: `rc.peerAction('me','${socket.id}','noiseOn',true,true)`,
                    iconHtml: _PEER.noiseSuppressionOn,
                    label: 'Enable noise suppression for all',
                })
            );
            publicMenuItems += renderParticipantMenuItem(
                renderParticipantActionButton({
                    buttonId: 'noiseOffAllParticipantsButton',
                    onClick: `rc.peerAction('me','${socket.id}','noiseOff',true,true)`,
                    iconHtml: _PEER.noiseSuppressionOff,
                    label: 'Disable noise suppression for all',
                })
            );
        }

        const canSendFileToAll = BUTTONS.participantsList.sendFileAllButton && !rc.isFileSharingBlocked?.();
        const canShareMediaToAll = !rc.isGuestFeatureOff('media');

        if (canSendFileToAll || canShareMediaToAll) publicMenuItems += renderParticipantMenuGroup('Share');

        if (canSendFileToAll) {
            publicMenuItems += renderParticipantMenuItem(
                renderParticipantActionButton({
                    buttonClass: 'btn-sm ml5',
                    buttonId: 'sendAllButton',
                    onClick: `rc.selectFileToShare('${socket.id}', true)`,
                    iconHtml: _PEER.sendFile,
                    label: 'Share file to all',
                })
            );
        }

        if (canShareMediaToAll) {
            publicMenuItems += renderParticipantMenuItem(
                renderParticipantActionButton({
                    buttonClass: 'btn-sm ml5',
                    buttonId: 'sendVideoToAll',
                    onClick: `rc.shareVideo('all');`,
                    iconHtml: _PEER.sendVideo,
                    label: 'Share audio/video to all',
                })
            );
        }

        if (BUTTONS.participantsList.ejectAllButton) {
            publicMenuItems += renderParticipantMenuGroup('Danger zone');
            publicMenuItems += renderParticipantMenuItem(
                renderParticipantActionButton({
                    buttonClass: 'btn-sm ml5 menu-danger',
                    buttonId: 'ejectAllButton',
                    onClick: `rc.peerAction('me','${socket.id}','eject',true,true)`,
                    iconHtml: _PEER.ejectPeer,
                    label: 'Eject all participants',
                })
            );
        }

        publicButtonsHtml = renderParticipantButtons(
            renderParticipantActionButton({
                buttonId: 'muteAllButton',
                onClick: `rc.peerAction('me','${socket.id}','mute',true,true)`,
                iconHtml: _PEER.audioOff,
            }) +
                renderParticipantActionButton({
                    buttonId: 'hideAllButton',
                    onClick: `rc.peerAction('me','${socket.id}','hide',true,true)`,
                    iconHtml: _PEER.videoOff,
                }) +
                renderParticipantActionButton({
                    buttonId: 'stopAllButton',
                    onClick: `rc.peerAction('me','${socket.id}','stop',true,true)`,
                    iconHtml: _PEER.screenOff,
                })
        );
    }

    if (publicMenuItems) {
        publicDropdownHtml = renderParticipantDropdown(
            `${socket.id}-chatDropDownMenu`,
            renderParticipantMenuHeader('Public chat', image.all) + publicMenuItems,
            'Actions for all participants'
        );
    }

    // Presenters keep it: it also holds the actions for all participants
    if (canModerateChats || (!isChatOff && !isPublicChatDisabled)) {
        li += renderParticipantItem({
            itemId: 'all',
            toId: 'all',
            toName: 'all',
            itemClass: `clearfix${public_chat_active}`,
            onClick: "rc.showPeerAboutAndMessages(this.id, 'all', '', event)",
            avatarSrc: image.all,
            name: 'Public chat',
            nameSuffix: ' <span id="all-unread-count" class="unread-count hidden"></span>',
            statusHtml: renderParticipantStatus(`Everyone in room ${participantsCount}`),
            dropdownHtml: publicDropdownHtml,
            buttonsHtml: publicButtonsHtml,
        });
    }

    // Peer currently pinned in the video grid (if any)
    const pinnedPeerId =
        rc.isVideoPinned && rc.pinnedVideoPlayerId
            ? rc.getId(rc.pinnedVideoPlayerId)?.getAttribute('name') || null
            : null;

    // PEERS IN THE CURRENT ROOM
    for (const peer of Array.from(peers.keys())) {
        const peer_info = peers.get(peer).peer_info;
        // peer_id is concatenated into ids and inline handlers below: only accept server-style ids
        if (!/^[\w-]+$/.test(peer_info?.peer_id || '')) continue;
        console.log('PEER-INFO------->', peer_info);
        const peer_name = peer_info.peer_name;
        const peer_avatar = peer_info.peer_avatar;
        //const peer_presenter = peer_info.peer_presenter ? _PEER.presenter : _PEER.guest;
        const peer_audio = peer_info.peer_audio ? _PEER.audioOn : _PEER.audioOff;
        const peer_video = peer_info.peer_video ? _PEER.videoOn : _PEER.videoOff;
        const peer_screen = peer_info.peer_screen ? _PEER.screenOn : _PEER.screenOff;
        const peer_hand = peer_info.peer_hand ? _PEER.raiseHand : _PEER.lowerHand;
        const peer_ban = _PEER.banPeer;
        const peer_eject = _PEER.ejectPeer;
        const peer_geoLocation = _PEER.geoLocation;
        const peer_sendFile = _PEER.sendFile;
        const peer_id = peer_info.peer_id;
        const avatarImg = getParticipantAvatar(peer_name, peer_avatar);

        const peer_chat_active = rc.chatPeerId === peer_id ? ' active' : '';

        const peer_pinned = pinnedPeerId === peer_id;
        const peer_is_presenter = !!peer_info.peer_presenter;
        const peer_hidden = locallyHiddenPeerIds.has(peer_id);
        const peer_hidden_badge = peer_hidden
            ? ` <span id="${peer_id}___pHiddenBadge" class="hidden-peer-badge" role="button" tabindex="0" onclick="event.stopPropagation(); toggleParticipantGridVisibility('${peer_id}')"><i class="fas fa-eye-slash"></i></span>`
            : '';
        // Presenter status badge; clickable to remove the role when the viewer is a presenter
        const peer_presenter_badge = peer_is_presenter
            ? ` <span id="${peer_id}___pPresenterBadge" class="presenter-peer-badge"${
                  isPresenter
                      ? ` role="button" tabindex="0" onclick="event.stopPropagation(); rc.setPresenterRole('${peer_id}', false)"`
                      : ''
              }>${_PEER.presenter}</span>`
            : '';
        const peer_ai_badge = rc.getAIBadgeLabel(peer_id, peer_is_presenter)
            ? ` <span id="${peer_id}___pAIBadge" class="chat-peer-badge assistant-green">AI</span>`
            : '';

        const pinMenuItem = renderParticipantMenuItem(
            renderParticipantActionButton({
                buttonClass: 'btn-sm ml5',
                buttonId: `${peer_id}___pPin`,
                onClick: `rc.togglePinPeer('${peer_id}')`,
                iconHtml: _PEER.pinPeer,
                label: peer_pinned ? 'Unpin video' : 'Pin video',
            })
        );
        const hideFromGridMenuItem = renderParticipantMenuItem(
            renderParticipantActionButton({
                buttonClass: 'btn-sm ml5',
                buttonId: `${peer_id}___pGridVisibility`,
                onClick: `toggleParticipantGridVisibility('${peer_id}')`,
                iconHtml: peer_hidden ? _PEER.gridShow : _PEER.gridHide,
                label: peer_hidden ? 'Show in grid' : 'Hide from grid',
            })
        );
        const roleMenuItem = BUTTONS.participantsList.presenterRoleButton
            ? renderParticipantMenuItem(
                  renderParticipantActionButton({
                      buttonClass: 'btn-sm ml5',
                      buttonId: `${peer_id}___pRole`,
                      onClick: `rc.setPresenterRole('${peer_id}', ${!peer_is_presenter})`,
                      iconHtml: peer_is_presenter ? _PEER.presenterActive : _PEER.presenter,
                      label: peer_is_presenter ? 'Remove presenter role' : 'Set as presenter',
                  })
              )
            : '';

        // NOT ME
        if (socket.id !== peer_id && (peer_info.peer_whip || peer_info.peer_ipcam)) {
            // WHIP INGEST (OBS, FFmpeg...) / IP CAMERA (RTSP): media only, no chat, files or remote peer actions
            const isIpCamera = !!peer_info.peer_ipcam;
            let menuItems = renderParticipantMenuHeader(peer_name, avatarImg);

            menuItems += renderParticipantMenuGroup('View');
            menuItems += pinMenuItem;
            menuItems += hideFromGridMenuItem;

            const canModerate = isRulesActive && isPresenter;
            if (canModerate && (BUTTONS.participantsList.banButton || BUTTONS.participantsList.ejectButton)) {
                menuItems += renderParticipantMenuGroup('Danger zone');
            }
            if (canModerate && BUTTONS.participantsList.ejectButton) {
                menuItems += renderParticipantMenuItem(
                    renderParticipantActionButton({
                        buttonClass: 'btn-sm ml5 menu-danger',
                        buttonId: `${peer_id}___pEject`,
                        onClick: `rc.peerAction('me','${peer_id}','eject')`,
                        iconHtml: peer_eject,
                        label: isIpCamera ? 'Stop camera' : 'Eject participant',
                    })
                );
            }
            if (canModerate && BUTTONS.participantsList.banButton) {
                menuItems += renderParticipantMenuItem(
                    renderParticipantActionButton({
                        buttonClass: 'btn-sm ml5 menu-danger',
                        buttonId: `${peer_id}___pBan`,
                        onClick: `rc.peerAction('me','${peer_id}','ban')`,
                        iconHtml: peer_ban,
                        label: isIpCamera ? 'Remove camera' : 'Ban participant',
                    })
                );
            }

            li += renderParticipantItem({
                itemId: peer_id,
                toId: peer_id,
                toName: peer_name,
                itemClass: isIpCamera ? 'clearfix participant-whip participant-ipcam' : 'clearfix participant-whip',
                avatarSrc: avatarImg,
                name: peer_name,
                nameSuffix: isIpCamera
                    ? ' <span class="chat-peer-badge whip">CAM</span>'
                    : ' <span class="chat-peer-badge whip">WHIP</span>',
                statusHtml: renderParticipantStatus(isIpCamera ? 'IP camera' : 'Live stream'),
                dropdownHtml: renderParticipantDropdown(
                    `${peer_id}-chatDropDownMenu`,
                    menuItems,
                    `Actions for ${peer_name}`
                ),
                buttonsHtml: renderParticipantButtons(peer_hidden_badge),
            });
        } else if (socket.id !== peer_id) {
            // PRESENTER HAS MORE OPTIONS
            if (isRulesActive && isPresenter) {
                let menuItems = renderParticipantMenuHeader(peer_name, avatarImg);

                if (roleMenuItem) {
                    menuItems += renderParticipantMenuGroup('Role');
                    menuItems += roleMenuItem;
                }

                menuItems += renderParticipantMenuGroup('View');
                menuItems += pinMenuItem;
                menuItems += hideFromGridMenuItem;

                menuItems += renderParticipantMenuGroup('Moderation');

                menuItems += renderParticipantMenuItem(
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pAudioMute`,
                        onClick: `rc.peerAction('me','${peer_id}','mute')`,
                        iconHtml: _PEER.audioOn,
                        label: 'Toggle audio',
                    })
                );
                menuItems += renderParticipantMenuItem(
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pVideoHide`,
                        onClick: `rc.peerAction('me','${peer_id}','hide')`,
                        iconHtml: _PEER.videoOn,
                        label: 'Toggle video',
                    })
                );
                menuItems += renderParticipantMenuItem(
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pScreenStop`,
                        onClick: `rc.peerAction('me','${peer_id}','stop')`,
                        iconHtml: _PEER.screenOn,
                        label: 'Toggle screen',
                    })
                );
                if (BUTTONS.settings.customNoiseSuppression) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonId: `${peer_id}___pNoiseToggle`,
                            onClick: `rc.peerAction('me','${peer_id}','noiseToggle')`,
                            iconHtml: _PEER.noiseSuppressionOn,
                            label: 'Toggle noise suppression',
                        })
                    );
                }

                // Presenters already have access
                const aiGrants = peer_is_presenter ? [] : rc.getAIGrants(peer_id);
                for (const { provider, label, isAllowed } of aiGrants) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___${provider}Access`,
                            onClick: `rc.setPeerAIAccess('${provider}', '${peer_id}', ${!isAllowed})`,
                            iconHtml: isAllowed ? _PEER.aiAllowed : _PEER.ai,
                            label,
                        })
                    );
                }

                menuItems += renderParticipantMenuGroup('Share');

                if (BUTTONS.participantsList.sendFileButton && !rc.isFileSharingBlocked()) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___shareFile`,
                            onClick: `rc.selectFileToShare('${peer_id}', false, ${JSON.stringify(peer_name)})`,
                            iconHtml: peer_sendFile,
                            label: 'Share file',
                        })
                    );
                }

                if (!rc.isGuestFeatureOff('media')) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___sendVideoTo`,
                            onClick: `rc.shareVideo('${peer_id}', ${JSON.stringify(peer_name)});`,
                            iconHtml: _PEER.sendVideo,
                            label: 'Share audio/video',
                        })
                    );
                }

                if (BUTTONS.participantsList.geoLocationButton) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___geoLocation`,
                            onClick: `rc.askPeerGeoLocation('${peer_id}')`,
                            iconHtml: peer_geoLocation,
                            label: rc.isCountryOnly() ? 'Get country' : 'Get geolocation',
                        })
                    );
                }
                if (rc.remoteControlEnabled) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___remoteControl`,
                            onClick: `rc.askPeerRemoteControl('${peer_id}')`,
                            iconHtml: _PEER.remoteControl,
                            label: 'Remote control',
                        })
                    );
                }
                if (BUTTONS.participantsList.banButton || BUTTONS.participantsList.ejectButton) {
                    menuItems += renderParticipantMenuGroup('Danger zone');
                }
                if (BUTTONS.participantsList.ejectButton) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5 menu-danger',
                            buttonId: `${peer_id}___pEject`,
                            onClick: `rc.peerAction('me','${peer_id}','eject')`,
                            iconHtml: peer_eject,
                            label: 'Eject participant',
                        })
                    );
                }
                if (BUTTONS.participantsList.banButton) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5 menu-danger',
                            buttonId: `${peer_id}___pBan`,
                            onClick: `rc.peerAction('me','${peer_id}','ban')`,
                            iconHtml: peer_ban,
                            label: 'Ban participant',
                        })
                    );
                }
                const dropdownHtml = renderParticipantDropdown(
                    `${peer_id}-chatDropDownMenu`,
                    menuItems,
                    `Actions for ${peer_name}`
                );

                let buttons =
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pAudio`,
                        onClick: `rc.peerAction('me','${peer_id}','mute')`,
                        iconHtml: peer_audio,
                    }) +
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pVideo`,
                        onClick: `rc.peerAction('me','${peer_id}','hide')`,
                        iconHtml: peer_video,
                    }) +
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pScreen`,
                        onClick: `rc.peerAction('me','${peer_id}','stop')`,
                        iconHtml: peer_screen,
                    });

                if (peer_info.peer_hand) {
                    buttons += renderParticipantActionButton({ iconHtml: peer_hand });
                }

                buttons += peer_hidden_badge;
                buttons += peer_presenter_badge;

                li += renderParticipantItem({
                    itemId: peer_id,
                    toId: peer_id,
                    toName: peer_name,
                    itemClass: `clearfix${peer_chat_active}`,
                    onClick: `rc.showPeerAboutAndMessages(this.id, ${JSON.stringify(peer_name)}, ${JSON.stringify(peer_avatar || '')}, event)`,
                    avatarSrc: avatarImg,
                    name: peer_name,
                    nameSuffix: `${peer_ai_badge} <span id="${peer_id}-unread-count" class="unread-count hidden"></span>`,
                    statusHtml: isChatOff ? '' : renderParticipantStatus('Private messages'),
                    dropdownHtml,
                    buttonsHtml: renderParticipantButtons(buttons),
                });
            } else {
                // GUEST USER
                let menuItems = renderParticipantMenuHeader(peer_name, avatarImg);

                menuItems += renderParticipantMenuGroup('View');
                menuItems += pinMenuItem;
                menuItems += hideFromGridMenuItem;

                const canSendFile = BUTTONS.participantsList.sendFileButton && !rc.isFileSharingBlocked();

                const canShareMedia = !isBroadcastingEnabled && !rc.isGuestFeatureOff('media');

                if (canSendFile || canShareMedia) {
                    menuItems += renderParticipantMenuGroup('Share');
                }

                // Broadcast guests only see the presenters here, so they can send files to them
                if (canSendFile) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___shareFile`,
                            onClick: `rc.selectFileToShare('${peer_id}', false, ${JSON.stringify(peer_name)})`,
                            iconHtml: peer_sendFile,
                            label: 'Share file',
                        })
                    );
                }

                // NO ROOM BROADCASTING
                if (canShareMedia) {
                    menuItems += renderParticipantMenuItem(
                        renderParticipantActionButton({
                            buttonClass: 'btn-sm ml5',
                            buttonId: `${peer_id}___sendVideoTo`,
                            onClick: `rc.shareVideo('${peer_id}', ${JSON.stringify(peer_name)});`,
                            iconHtml: _PEER.sendVideo,
                            label: 'Share Audio/Video',
                        })
                    );
                }

                const dropdownHtml = renderParticipantDropdown(
                    `${peer_id}-chatDropDownMenu`,
                    menuItems,
                    `Actions for ${peer_name}`
                );

                let buttons =
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pAudio`,
                        onClick: `rc.peerGuestNotAllowed('audio')`,
                        iconHtml: peer_audio,
                    }) +
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pVideo`,
                        onClick: `rc.peerGuestNotAllowed('video')`,
                        iconHtml: peer_video,
                    }) +
                    renderParticipantActionButton({
                        buttonId: `${peer_id}___pScreen`,
                        onClick: `rc.peerGuestNotAllowed('screen')`,
                        iconHtml: peer_screen,
                    });

                if (peer_info.peer_hand) {
                    buttons += renderParticipantActionButton({ iconHtml: peer_hand });
                }

                buttons += peer_hidden_badge;
                buttons += peer_presenter_badge;

                li += renderParticipantItem({
                    itemId: peer_id,
                    toId: peer_id,
                    toName: peer_name,
                    itemClass: `clearfix${peer_chat_active}`,
                    onClick: `rc.showPeerAboutAndMessages(this.id, ${JSON.stringify(peer_name)}, ${JSON.stringify(peer_avatar || '')}, event)`,
                    avatarSrc: avatarImg,
                    name: peer_name,
                    nameSuffix: ` <span id="${peer_id}-unread-count" class="unread-count hidden"></span>`,
                    statusHtml: isChatOff ? '' : renderParticipantStatus('Private messages'),
                    dropdownHtml,
                    buttonsHtml: renderParticipantButtons(buttons),
                });
            }
        }
    }
    return li;
}

function setParticipantsTippy(peers) {
    //
    if (!isMobileDevice) {
        setTippy('muteAllButton', 'Mute all participants', 'top');
        setTippy('hideAllButton', 'Hide all participants', 'top');
        setTippy('stopAllButton', 'Stop screen share to all participants', 'top');
        //
        for (let peer of Array.from(peers.keys())) {
            const peer_info = peers.get(peer).peer_info;
            const peer_id = peer_info.peer_id;

            const peerAudioBtn = rc.getId(peer_id + '___pAudio');
            const peerVideoBtn = rc.getId(peer_id + '___pVideo');
            const peerScreenBtn = rc.getId(peer_id + '___pScreen');

            if (peerAudioBtn) setTippy(peerAudioBtn.id, 'Mute', 'top');
            if (peerVideoBtn) setTippy(peerVideoBtn.id, 'Hide', 'top');
            if (peerScreenBtn) setTippy(peerScreenBtn.id, 'Stop', 'top');

            const peerHiddenBadge = rc.getId(peer_id + '___pHiddenBadge');
            if (peerHiddenBadge) setTippy(peerHiddenBadge.id, 'Show in grid', 'top');

            const peerPresenterBadge = rc.getId(peer_id + '___pPresenterBadge');
            if (peerPresenterBadge) {
                setTippy(peerPresenterBadge.id, isPresenter ? 'Remove presenter role' : 'Presenter', 'top');
            }

            const peerAIBadge = rc.getId(peer_id + '___pAIBadge');
            if (peerAIBadge) {
                setTippy(peerAIBadge.id, rc.getAIBadgeLabel(peer_id, !!peer_info.peer_presenter), 'top');
            }
        }
    }
}

function refreshParticipantsCount(count, adapt = true) {
    if (adapt) adaptAspectRatio(count);
    refreshParticipantsCountBadge();
    refreshExitButtonTooltip();
}

function toggleParticipantGridVisibility(peerId) {
    const shouldHide = !locallyHiddenPeerIds.has(peerId);

    if (shouldHide) {
        // Hidden first, so leaving focus mode doesn't bring this peer back as the speaker
        locallyHiddenPeerIds.add(peerId);

        const focusedTile = Array.from(videoMediaContainer.querySelectorAll('.Camera[focus-mode]')).find(
            (camera) => camera.dataset.peerId === peerId
        );
        if (focusedTile) rc.toggleFocusMode(focusedTile.id);

        const pinnedVideo = rc.isVideoPinned && rc.pinnedVideoPlayerId ? rc.getId(rc.pinnedVideoPlayerId) : null;
        if (pinnedVideo?.getAttribute('name') === peerId) {
            rc.getId(`${pinnedVideo.id}__pin`)?.click();
        }
    } else {
        locallyHiddenPeerIds.delete(peerId);
    }

    applyParticipantGridVisibility();
    getRoomParticipants();
}

function toggleHiddenParticipantsFilter() {
    if (!isHiddenParticipantsFilterActive && locallyHiddenPeerIds.size === 0) {
        return userLog('info', 'No hidden participants', 'top-end');
    }

    setHiddenParticipantsFilter(!isHiddenParticipantsFilterActive);
}

// Peers that left keep their id in the set, which would leave the filter showing an empty list.
function prunePeersLeftFromHiddenIds(peers) {
    // Broadcast guests don't receive every peer: a missing one has not necessarily left
    if (isBroadcastingEnabled && !isPresenter) return;
    for (const peerId of locallyHiddenPeerIds) {
        if (!peers.has(peerId)) locallyHiddenPeerIds.delete(peerId);
    }
    if (isHiddenParticipantsFilterActive && locallyHiddenPeerIds.size === 0) {
        setHiddenParticipantsFilter(false);
    }
}

function setHiddenParticipantsFilter(active) {
    isHiddenParticipantsFilterActive = active;
    applyHiddenParticipantsFilter();
    refreshHiddenParticipantsButton();
}

// White like the other header buttons; turns yellow (badge color) only while filtering.
function refreshHiddenParticipantsButton() {
    participantsHiddenBtn.classList.toggle('is-filtering', isHiddenParticipantsFilterActive);
}

function applyHiddenParticipantsFilter() {
    for (const li of participantsList.children) {
        if (li.tagName !== 'LI') continue;
        const showItem = !isHiddenParticipantsFilterActive || locallyHiddenPeerIds.has(li.id);
        li.style.display = showItem ? '' : 'none';
    }
    updateChatConversationsCount();
}

function showAllHiddenParticipants() {
    if (locallyHiddenPeerIds.size === 0) {
        return userLog('info', 'No hidden participants', 'top-end');
    }

    locallyHiddenPeerIds.clear();
    applyParticipantGridVisibility();
    setHiddenParticipantsFilter(false);
    getRoomParticipants();
}

// People only: no public chat, AI assistants or media ingests
function getParticipantsByAIAccess(filter) {
    return Array.from(participantsList.children).filter((li) => {
        const isPerson = !['all', 'ChatGPT', 'DeepSeek'].includes(li.id) && !li.classList.contains('participant-whip');
        const hasAccess = !!li.querySelector('[id$="___pAIBadge"]');
        return isPerson && hasAccess === (filter === 'with');
    });
}

function toggleParticipantsAIFilter(filter) {
    const isActive = participantsAIFilter === filter;
    if (!isActive && getParticipantsByAIAccess(filter).length === 0) {
        return filter === 'with'
            ? userLog('info', 'No participants with AI access', 'top-end')
            : userLog('info', 'No participants without AI access', 'top-end');
    }
    participantsAIFilter = isActive ? '' : filter;
    applyParticipantsAIFilter();
}

// The list or the access changed: never leave the filter on an empty list, or on without its button
function refreshParticipantsAIFilter() {
    const isAvailable = isRulesActive && isPresenter && rc.canSelectAIPeople();
    participantsAIDropdown.classList.toggle('hidden', !isAvailable);
    if (!isAvailable || getParticipantsByAIAccess(participantsAIFilter).length === 0) participantsAIFilter = '';
    applyParticipantsAIFilter();
}

// A class, not the inline display of the other filters, so it works together with them and the search
// The public chat always stays, to get back to it while filtering
function applyParticipantsAIFilter() {
    const matches = participantsAIFilter ? getParticipantsByAIAccess(participantsAIFilter) : null;
    for (const li of participantsList.children) {
        li.classList.toggle('ai-filtered-out', !!matches && li.id !== 'all' && !matches.includes(li));
    }
    participantsAIBtn.classList.toggle('is-filtering', !!participantsAIFilter);
    for (const [button, filter] of [
        [participantsWithAIBtn, 'with'],
        [participantsWithoutAIBtn, 'without'],
    ]) {
        const isActive = participantsAIFilter === filter;
        button.classList.toggle('active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    }
    updateChatConversationsCount();
}

function toggleCameraOffParticipantsVisibility(showCameraOff) {
    showCameraOffParticipants = showCameraOff;
    applyParticipantGridVisibility();
}

// Saved across rooms; on join, remind the user their grid hides camera-off participants.
function advisePersistedCameraOffSetting() {
    if (showCameraOffParticipants) return;
    Swal.fire({
        background: swalBackground,
        position: 'center',
        imageUrl: image.hide,
        title: 'Hide camera-off participants?',
        html: 'Your saved preference keeps participants with their camera off hidden from the grid in every room. Keep it here?',
        showDenyButton: true,
        confirmButtonText: 'Keep hidden',
        denyButtonText: 'Show them',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isDenied) {
            switchShowCameraOffParticipants.checked = true;
            toggleCameraOffParticipantsVisibility(true);
            localStorageSettings.show_camera_off_participants = true;
            lS.setSettings(localStorageSettings);
        }
    });
}

function applyParticipantGridVisibility() {
    const focusModeTile = isHideALLVideosActive ? videoMediaContainer.querySelector('[focus-mode]') : null;
    // Cameras shown inside a screen share tile (ScreenCameraLayout) follow the same visibility rules
    const tiles = [
        ...videoMediaContainer.querySelectorAll('.Camera'),
        ...document.querySelectorAll('.screen-cam-overlay[data-peer-id]'),
    ];

    tiles.forEach((camera) => {
        const peerId = camera.dataset.peerId;
        const isCameraOff = camera.dataset.cameraOff === 'true';
        const hiddenBySelfView = isHideMeActive && peerId === rc.peer_id;
        const hiddenByPreference = locallyHiddenPeerIds.has(peerId) || (!showCameraOffParticipants && isCameraOff);
        const gridTile = camera.closest('#videoMediaContainer > *');
        const hiddenByFocusMode = focusModeTile && gridTile && gridTile !== focusModeTile;
        camera.style.display = hiddenBySelfView || hiddenByPreference || hiddenByFocusMode ? 'none' : 'block';
    });

    applyMaxVisibleTiles(tiles);
    handleAspectRatio();
}

// Server tile limit (config.media.conference.maxVisibleTiles): remote cameras over it are collapsed into a
// "+N" badge. Cameras that are on come first, then recent speakers, then join order. Collapsed tiles are
// hidden, so VideoVisibility pauses their video.
function applyMaxVisibleTiles(tiles) {
    const max = conferenceProfile.maxVisibleTiles;
    if (!max) return;
    watchGridTilesForLimit();

    const candidates = tiles.filter(
        (camera) =>
            camera.parentElement === videoMediaContainer &&
            camera.dataset.peerId &&
            camera.dataset.peerId !== rc.peer_id &&
            camera.dataset.mediaType !== 'screen' &&
            camera.style.display !== 'none'
    );
    const cameraOn = (camera) => (camera.dataset.cameraOff === 'true' ? 0 : 1);
    const lastSpokeAt = (camera) => rc.lastSpokeAt?.get(camera.dataset.peerId) || 0;
    const ranked = candidates
        .map((camera, index) => ({ camera, index }))
        .sort(
            (a, b) =>
                cameraOn(b.camera) - cameraOn(a.camera) ||
                lastSpokeAt(b.camera) - lastSpokeAt(a.camera) ||
                a.index - b.index
        );

    // A pinned remote speaker (speaker views) is on screen too, so it takes one of the slots
    const pinnedRemote = [...(rc.videoPinMediaContainer?.querySelectorAll(':scope > [data-peer-id]') || [])].filter(
        (camera) => camera.dataset.peerId !== rc.peer_id && camera.dataset.mediaType !== 'screen'
    ).length;
    const slots = Math.max(max - pinnedRemote, 0);

    // A collapsed tile moved out of the grid (pinned as speaker) must show again
    document.querySelectorAll('[data-over-limit="true"]').forEach((camera) => {
        if (camera.parentElement === videoMediaContainer) return;
        delete camera.dataset.overLimit;
        camera.style.display = 'block';
    });
    tiles.forEach((camera) => delete camera.dataset.overLimit);
    const overLimit = ranked.slice(slots).map(({ camera }) => camera);
    overLimit.forEach((camera) => {
        camera.dataset.overLimit = 'true';
        camera.style.display = 'none';
    });
    updateHiddenTilesBadge(new Set(overLimit.map((camera) => camera.dataset.peerId)).size);
}

function updateHiddenTilesBadge(count) {
    let badge = getId('hiddenTilesBadge');
    if (!count) return badge?.remove();
    if (!badge) {
        badge = document.createElement('button');
        badge.id = 'hiddenTilesBadge';
        badge.type = 'button';
        badge.className = 'hidden-tiles-badge';
        badge.title = window.i18n?.t('More participants', 'tooltips') || 'More participants';
        badge.onclick = () => getId('participantsButton')?.click();
        document.body.appendChild(badge);
    }
    badge.innerHTML = `<i class="fas fa-users"></i> +${count}`;
}

// Tiles come and go through many paths (join, leave, camera on/off, pin): recompute the limit on any change.
// A timer, not requestAnimationFrame: rAF doesn't run in background tabs, leaving a stale limit behind.
let gridTilesLimitObserver = null;
function watchGridTilesForLimit() {
    if (gridTilesLimitObserver || typeof MutationObserver === 'undefined') return;
    let scheduled = false;
    gridTilesLimitObserver = new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        setTimeout(() => {
            scheduled = false;
            applyParticipantGridVisibility();
        }, 50);
    });
    gridTilesLimitObserver.observe(videoMediaContainer, { childList: true });
}

// A collapsed participant started speaking: bring their tile back (throttled)
let lastTilesLimitRefresh = 0;
function refreshTilesLimitForSpeaker(peerId) {
    if (!conferenceProfile.maxVisibleTiles) return;
    const collapsed = videoMediaContainer.querySelector(
        `.Camera[data-over-limit][data-peer-id="${CSS.escape(peerId)}"]`
    );
    if (!collapsed || Date.now() - lastTilesLimitRefresh < 1000) return;
    lastTilesLimitRefresh = Date.now();
    applyParticipantGridVisibility();
}

function getParticipantAvatar(peerName, peerAvatar = false) {
    if (peerAvatar && isValidAvatarURL(peerAvatar)) {
        return peerAvatar;
    }
    if (rc.isValidEmail(peerName)) {
        return rc.genGravatar(peerName);
    }
    return rc.genAvatarSvg(peerName, 32);
}

// ####################################################
// SET THEME
// ####################################################

/**
 * Get Themes config from server side and merge with built-in defaults
 */
async function getThemes() {
    try {
        const response = await axios.get('/themes', {
            timeout: 5000,
        });
        const serverThemes = response.data.message;
        if (serverThemes) {
            // Deep merge each theme: server overrides take precedence
            for (const [name, vars] of Object.entries(serverThemes)) {
                themeMap[name] = themeMap[name] ? { ...themeMap[name], ...vars } : vars;
            }
            renderDynamicThemeCards();
            console.log('AXIOS ROOM THEMES SETTINGS', {
                serverThemes: serverThemes,
                clientThemes: Object.keys(themeMap),
            });
        }
    } catch (error) {
        console.error('AXIOS GET THEMES ERROR', error.message);
    }
}

/**
 * Dynamically add theme cards & dropdown options for server-defined themes
 * that are not part of the built-in defaults.
 */
function renderDynamicThemeCards() {
    const grid = getId('themeCardsGrid');
    if (!grid) return;

    const builtInThemes = new Set(Array.from(selectTheme.options).map((opt) => opt.value));

    const iconPool = [
        'fa-solid fa-wand-magic-sparkles',
        'fa-solid fa-palette',
        'fa-solid fa-paint-roller',
        'fa-solid fa-swatchbook',
        'fa-solid fa-brush',
        'fa-solid fa-eye-dropper',
        'fa-solid fa-fill-drip',
        'fa-solid fa-circle-half-stroke',
    ];
    let iconIndex = 0;

    for (const [name, vars] of Object.entries(themeMap)) {
        if (builtInThemes.has(name)) continue;

        // Add <option> to the hidden select
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name.charAt(0).toUpperCase() + name.slice(1);
        selectTheme.appendChild(option);

        const index = selectTheme.options.length - 1;

        // Pick an icon and a color from the theme's --dd-color
        const iconClass = iconPool[iconIndex % iconPool.length];
        iconIndex++;
        const iconColor = vars['--dd-color'] || '#c0c0c0';

        // Create the card
        const card = document.createElement('div');
        card.className = 'theme-card';
        card.dataset.theme = name;
        card.dataset.index = index;
        card.innerHTML = renderRoomTemplate('themeCardTemplate', {
            text: { label: option.textContent },
            attrs: { iconClass },
        });

        // Apply dynamic icon color via inline style
        const icon = card.querySelector('i');
        icon.style.color = iconColor;

        // Set dynamic active border color
        card.style.setProperty('--dynamic-theme-color', iconColor);

        // Click handler (same logic as built-in cards)
        card.onclick = () => {
            if (card.classList.contains('disabled')) return;
            selectTheme.selectedIndex = index;
            selectTheme.onchange();
        };

        grid.appendChild(card);
    }
}

let themeMap = {
    default: {
        '--body-bg': 'linear-gradient(135deg, #0e0e14, #1e1e28)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#141420',
        '--right-msg-bg': '#1a1a26',
        '--select-bg': '#161622',
        '--select-focus-color': 'rgba(102, 190, 255, 0.5)',
        '--tab-btn-active': '#1e1e28',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(10, 10, 16, 0.8)',
        '--dd-color': '#E8E8EC',
        '--room-switch-accent': '#4678F9',
        '--room-switch-ink': '#FFFFFF',
    },
    dark: {
        '--body-bg': 'linear-gradient(135deg, #0d0d12, #181820)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#111118',
        '--right-msg-bg': '#1a1a22',
        '--select-bg': '#14141c',
        '--select-focus-color': 'rgba(154, 186, 255, 0.42)',
        '--tab-btn-active': '#181820',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(10, 10, 16, 0.85)',
        '--dd-color': '#E0E0E6',
        '--room-switch-accent': '#4678F9',
        '--room-switch-ink': '#FFFFFF',
    },
    grey: {
        '--body-bg': 'linear-gradient(135deg, #1c1c24, #3a3a46)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#24242e',
        '--right-msg-bg': '#32323e',
        '--select-bg': '#222230',
        '--select-focus-color': 'rgba(196, 204, 224, 0.38)',
        '--tab-btn-active': '#3a3a46',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(22, 22, 30, 0.75)',
        '--dd-color': '#E4E4EA',
        '--room-switch-accent': '#4678F9',
        '--room-switch-ink': '#FFFFFF',
    },
    green: {
        '--body-bg': 'linear-gradient(135deg, #0f1d1a, #1a3830)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#0d1816',
        '--right-msg-bg': '#1e2e2a',
        '--select-bg': '#122420',
        '--select-focus-color': 'rgba(111, 207, 151, 0.42)',
        '--tab-btn-active': '#1a3830',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(12, 24, 20, 0.75)',
        '--dd-color': '#6FCF97',
    },
    blue: {
        '--body-bg': 'linear-gradient(135deg, #111827, #1e3050)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#0e1420',
        '--right-msg-bg': '#1a2840',
        '--select-bg': '#131c30',
        '--select-focus-color': 'rgba(107, 163, 214, 0.45)',
        '--tab-btn-active': '#1e3050',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(14, 20, 34, 0.75)',
        '--dd-color': '#6BA3D6',
    },
    red: {
        '--body-bg': 'linear-gradient(135deg, #1c1015, #332028)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#180e12',
        '--right-msg-bg': '#2a1c22',
        '--select-bg': '#20141a',
        '--select-focus-color': 'rgba(224, 112, 112, 0.42)',
        '--tab-btn-active': '#332028',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(22, 12, 16, 0.75)',
        '--dd-color': '#E07070',
    },
    purple: {
        '--body-bg': 'linear-gradient(135deg, #18102a, #2e2045)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#140e22',
        '--right-msg-bg': '#261c3a',
        '--select-bg': '#1c1430',
        '--select-focus-color': 'rgba(176, 124, 200, 0.42)',
        '--tab-btn-active': '#2e2045',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(18, 12, 34, 0.75)',
        '--dd-color': '#B07CC8',
    },
    orange: {
        '--body-bg': 'linear-gradient(135deg, #1c1510, #3a2a1a)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#18120e',
        '--right-msg-bg': '#302218',
        '--select-bg': '#221a12',
        '--select-focus-color': 'rgba(232, 165, 96, 0.45)',
        '--tab-btn-active': '#3a2a1a',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(22, 16, 12, 0.75)',
        '--dd-color': '#E8A560',
    },
    pink: {
        '--body-bg': 'linear-gradient(135deg, #1c1018, #382030)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#180e14',
        '--right-msg-bg': '#2e1c28',
        '--select-bg': '#201420',
        '--select-focus-color': 'rgba(216, 139, 160, 0.42)',
        '--tab-btn-active': '#382030',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(22, 12, 18, 0.75)',
        '--dd-color': '#D88BA0',
    },
    yellow: {
        '--body-bg': 'linear-gradient(135deg, #1a1810, #36321a)',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#16140e',
        '--right-msg-bg': '#2c2a18',
        '--select-bg': '#201e12',
        '--select-focus-color': 'rgba(212, 184, 92, 0.44)',
        '--tab-btn-active': '#36321a',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(20, 18, 12, 0.75)',
        '--dd-color': '#D4B85C',
    },
    // Text and icon colors come from Light.css
    light: {
        'color-scheme': 'light',
        '--body-bg': '#ffffff',
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': '#f1f1f3',
        '--right-msg-bg': '#e6e6ea',
        '--select-bg': '#f4f4f6',
        '--select-focus-color': 'rgba(0, 0, 0, 0.45)',
        '--tab-btn-active': '#e6e6ea',
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': '#1f1f2b', // dark: the drawings are shared with the dark themes, the default pen is white
        '--btns-bg-color': 'rgba(255, 255, 255, 0.9)',
        '--dd-color': '#1A1A1A',
        '--room-switch-accent': '#1A1A1A',
        '--room-switch-ink': '#FFFFFF',
        '--surface-bg': '#ffffff',
        '--menu-bg': '#ffffff',
        '--state-on': '#2452cc',
    },
};

function getColorScheme() {
    return document.documentElement.dataset.scheme === 'light' ? 'light' : 'dark';
}

function applyTheme(props) {
    const root = document.documentElement.style;
    for (const [key, value] of Object.entries(props)) {
        root.setProperty(key, value);
    }
    root.setProperty('--room-switch-accent', props['--room-switch-accent'] || props['--dd-color']);
    root.setProperty('--room-switch-ink', props['--room-switch-ink'] || '#101314');
    // Empty: back to the default in Root.css
    for (const name of ['--surface-bg', '--menu-bg', '--state-on', '--tile-bar-bg', '--camera-off-bg']) {
        root.setProperty(name, props[name] || '');
    }
    root.setProperty('color-scheme', props['color-scheme'] || '');
    document.documentElement.dataset.scheme = props['color-scheme'] === 'light' ? 'light' : 'dark';
    document.querySelectorAll('em-emoji-picker').forEach((picker) => picker.setAttribute('theme', getColorScheme()));
    setSwalTheme(props);
    document.body.style.background = props['--body-bg'];
}

/**
 * Panel color for the custom theme: the chosen color, darkened only as much as white and dimmed text need
 * @param {string} color #rrggbb
 * @returns {string}
 */
function getCustomSurfaceColor(color) {
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    if (rgb.some(Number.isNaN)) return `color-mix(in srgb, ${color} 28%, black)`;
    const whiteContrast = (scale) => {
        const [r, g, b] = rgb.map((channel) => {
            const value = (channel * scale) / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
    };
    let percent = 100;
    while (percent > 20 && whiteContrast(percent / 100) < 12) percent -= 2;
    return `rgb(${rgb.map((channel) => Math.round((channel * percent) / 100)).join(', ')})`;
}

function setCustomTheme() {
    const color = themeCustom.color;
    const surface = getCustomSurfaceColor(color);
    const grad = `radial-gradient(${color}, ${color})`;
    applyTheme({
        '--body-bg': grad,
        '--trx-bg': 'var(--surface-bg)',
        '--msger-bg': 'var(--surface-bg)',
        '--left-msg-bg': color,
        '--right-msg-bg': color,
        '--select-bg': `color-mix(in srgb, ${surface} 85%, black)`,
        '--select-focus-color': `color-mix(in srgb, ${color} 58%, white)`,
        '--tab-btn-active': color,
        '--settings-bg': 'var(--surface-bg)',
        '--wb-bg': 'var(--surface-bg)',
        '--btns-bg-color': 'rgba(0, 0, 0, 0.7)',
        '--dd-color': '#FFFFFF',
        '--room-switch-accent': `color-mix(in srgb, ${color} 45%, white)`,
        '--room-switch-ink': '#101314',
        '--swal-neutral-bg': `color-mix(in srgb, ${color} 55%, black)`,
        '--swal-focus-bg': color,
        // Dark enough for white text and lighter "on" marks, whatever the color
        '--surface-bg': surface,
        '--menu-bg': `color-mix(in srgb, ${surface} 92%, white)`,
        '--state-on': '#ccd8ff',
        '--tile-bar-bg': 'rgba(0, 0, 0, 0.6)',
        '--camera-off-bg': 'var(--surface-bg)', // the name is white: not on a bright page color
    });
}

function setTheme() {
    if (themeCustom.keep) return setCustomTheme();

    selectTheme.selectedIndex = localStorageSettings.theme;
    const theme = selectTheme.value;
    const themeNames = Object.keys(themeMap);
    const themeIndex = themeNames.indexOf(theme);

    if (themeIndex !== -1) {
        applyTheme(themeMap[theme]);
        selectTheme.selectedIndex = themeIndex;
    }

    wbIsBgTransparent = false;
    if (rc) rc.isChatBgTransparent = false;
    updateThemeCardsActive();
}

function updateThemeCardsActive() {
    const cards = document.querySelectorAll('.theme-card');
    cards.forEach((card) => {
        const isActive = parseInt(card.dataset.index) === selectTheme.selectedIndex;
        card.classList.toggle('active', isActive);
        // For dynamic (server-added) cards, apply active border/shadow via inline style
        const dynamicColor = card.style.getPropertyValue('--dynamic-theme-color');
        if (dynamicColor) {
            card.style.borderColor = isActive ? dynamicColor : '';
            card.style.boxShadow = isActive ? `0 0 12px ${dynamicColor}33` : '';
        }
    });
}

function updateThemeCardsDisabled() {
    const cards = document.querySelectorAll('.theme-card');
    cards.forEach((card) => {
        card.classList.toggle('disabled', selectTheme.disabled);
    });
}

// ####################################################
// ROOM BACKGROUND (browser-only, see RoomBackground.js)
// ####################################################

let roomBackground = null;

function initRoomBackground() {
    if (roomBackground || BUTTONS.settings.roomBackground === false || typeof RoomBackground === 'undefined') return;
    roomBackground = new RoomBackground({
        roomId: room_id,
        getPresets: () => virtualBackgrounds,
        userLog: (icon, message) => userLog(icon, message),
    });
    show(getId('roomBackgroundSection'));
    roomBackground.init();
}

// ####################################################
// HANDLE ASPECT RATIO
// ####################################################

/**
 * Get every camera (or camera-off avatar) tile paired with the screen share tile of the same participant
 * @returns {Array<{cameraWrap: HTMLElement|null, screenWrap: HTMLElement|null}>}
 */
function getScreenCameraPairs() {
    const screens = new Map();
    const cameras = [];
    document
        .querySelectorAll('div[data-peer-id][data-media-type], div[data-peer-id][data-camera-off="true"]')
        .forEach((tile) => {
            tile.dataset.mediaType === mediaType.screen ? screens.set(tile.dataset.peerId, tile) : cameras.push(tile);
        });
    // One camera per screen tile: keep the one already shown inside it, any other goes back to the grid
    cameras.sort((a, b) => ScreenCameraLayout.isOverlaid(b) - ScreenCameraLayout.isOverlaid(a));
    const paired = new Set();
    const pairs = cameras.map((cameraWrap) => {
        const screenWrap = screens.get(cameraWrap.dataset.peerId);
        if (!screenWrap || paired.has(screenWrap)) return { cameraWrap, screenWrap: null };
        paired.add(screenWrap);
        return { cameraWrap, screenWrap };
    });
    screens.forEach((screenWrap) => {
        if (!paired.has(screenWrap)) pairs.push({ cameraWrap: null, screenWrap });
    });
    return pairs;
}

/**
 * Show cameras inside screen share tiles (picture-in-picture / split) or as separate tiles
 */
function syncScreenCameraLayout() {
    if (typeof ScreenCameraLayout === 'undefined' || !videoMediaContainer) return;
    const pairs = getScreenCameraPairs();
    const changed = ScreenCameraLayout.sync(pairs, videoMediaContainer);
    // The camera tile already shows who is muted: keep that badge off the shared content
    pairs.forEach(({ cameraWrap, screenWrap }) => {
        screenWrap?.toggleAttribute('data-has-camera', !!cameraWrap && cameraWrap.style.display !== 'none');
    });
    // Split mode resizes the screen video inside an unchanged tile, so realign the drawing canvas
    if (changed && typeof VideoDrawingOverlay !== 'undefined') VideoDrawingOverlay.resizeAll();
}

/**
 * Reflect the screen share + camera layout in settings and the participant view menu
 * @param {string} mode separate | pip | split
 */
function updateScreenCameraLayoutUI(mode) {
    if (screenCamLayoutSelect) screenCamLayoutSelect.value = mode;
    updateSelectValueIcon(screenCamLayoutSelect);
    document.querySelectorAll('#participantViewMenu [data-screen-cam-layout]').forEach((button) => {
        const active = button.dataset.screenCamLayout === mode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active);
    });
}

/**
 * Split screen needs a wide tile: mobile viewers get picture in picture instead
 * @param {string} mode separate | pip | split
 * @returns {string}
 */
function mobileScreenCameraLayout(mode) {
    return isMobileDevice && mode === 'split' ? 'pip' : mode;
}

/**
 * Set the screen share + camera layout
 * @param {string} requestedMode separate | pip | split
 * @param {boolean} persist save to local storage
 * @returns {string} applied mode
 */
function setScreenCameraLayout(requestedMode, persist = true) {
    const mode = ScreenCameraLayout.setMode(mobileScreenCameraLayout(requestedMode));
    updateScreenCameraLayoutUI(mode);
    if (persist) {
        localStorageSettings.screen_cam_layout = mode;
        lS.setSettings(localStorageSettings);
    }
    handleAspectRatio();
    return mode;
}

function handleAspectRatio() {
    syncScreenCameraLayout();
    const visibleTileCount = getVisibleCameraElements().length;
    if (visibleTileCount > 1) {
        adaptAspectRatio(visibleTileCount);
    } else {
        resizeVideoMedia();
    }
}

// The badge always reflects the real room size, not the tile count passed to adaptAspectRatio
// (tiles can be capped by MAX_VISIBLE_TILES, hidden locally, or include screen shares)
function refreshParticipantsCountBadge() {
    if (!participantsCountBadge) return;
    participantsCountBadge.textContent = participantsCount;
    participantsCount > 1
        ? elemDisplay('participantsCountBadge', true, 'flex')
        : elemDisplay('participantsCountBadge', false);
}

function adaptAspectRatio(participantsCount) {
    refreshParticipantsCountBadge();

    if (BtnAspectRatio.selectedIndex !== 0) {
        // User preferred aspect ratio
        setAspectRatio(BtnAspectRatio.selectedIndex);
        return;
    }

    /* 
        ['0:0', '4:3', '16:9', '1:1', '1:2'];
    */
    let desktop,
        mobile = 1;
    // desktop aspect ratio
    switch (participantsCount) {
        case 1:
        //case 2:
        case 3:
        case 4:
        case 7:
        case 9:
            desktop = 2; // (16:9)
            break;
        case 5:
        case 6:
        case 10:
        case 11:
            desktop = 1; // (4:3)
            break;
        case 2:
        case 8:
            desktop = 3; // (1:1)
            break;
        default:
            desktop = 0; // (0:0)
    }
    // mobile aspect ratio
    switch (participantsCount) {
        case 3:
        case 9:
        case 10:
            mobile = 2; // (16:9)
            break;
        case 2:
        case 7:
        case 8:
        case 11:
            mobile = 1; // (4:3)
            break;
        case 1:
        case 4:
        case 5:
        case 6:
            mobile = 3; // (1:1)
            break;
        default:
            mobile = 3; // (1:1)
    }
    if (participantsCount > 11) {
        desktop = 1; // (4:3)
        mobile = 3; // (1:1)
    }

    const aspectRatio = isMobileDevice ? mobile : desktop;
    setAspectRatio(aspectRatio);
}

// ####################################################
// HANDLE INIT VIRTUAL BACKGROUND AND BLUR
// ####################################################

// Two columns: action buttons stay under the video (left), background images move next to the devices (right)
// Same breakpoints as the pre-join card in Room.css
const initImageGridColumnsQuery = window.matchMedia('(min-width: 769px), (min-width: 560px) and (max-height: 540px)');

function placeInitImageGrid() {
    const imageGrid = getId('imageGrid');
    const controlsGrid = getId('initImageGridControls');
    const devices = initUser.querySelector('.initComands');
    if (!imageGrid || !controlsGrid || !devices) return;
    if (initImageGridColumnsQuery.matches) {
        if (imageGrid.parentElement !== devices) devices.appendChild(imageGrid);
    } else if (imageGrid.previousElementSibling !== controlsGrid) {
        controlsGrid.after(imageGrid);
    }
}

initImageGridColumnsQuery.addEventListener('change', placeInitImageGrid);
placeInitImageGrid();

function hideInitImageGrids() {
    elemDisplay('initImageGridControls', false);
    elemDisplay('imageGrid', false);
}

function showImageSelector() {
    elemDisplay('initImageGridControls', true, 'grid');
    elemDisplay('imageGrid', true, 'grid');
    if (imageGrid.innerHTML !== '') return;

    imageGrid.innerHTML = ''; // Clear previous images
    initImageGridControls.innerHTML = '';

    function createImage(id, src, tooltip, index, clickHandler, target = imageGrid) {
        const img = document.createElement('img');
        img.id = id;
        VirtualBackground.setThumbnail(img, src);
        img.dataset.index = index;
        img.addEventListener('click', clickHandler);
        target.appendChild(img);
        if (tooltip) {
            setTippy(img.id, tooltip, 'top');
        }
    }

    // Common function to handle virtual background changes
    async function handleVirtualBackground(blurLevel = null, imgSrc = null, bgTransparent = null) {
        if (!blurLevel && !imgSrc && !bgTransparent) {
            virtualBackgroundBlurLevel = null;
            virtualBackgroundSelectedImage = null;
            virtualBackgroundTransparent = null;
            hideInitImageGrids();
        }
        await applyVirtualBackground(initVideo, initStream, blurLevel, imgSrc, bgTransparent);
    }

    // Create clean virtual bg Image
    createImage(
        'initCleanVbImg',
        image.user,
        'Original video (no virtual background)',
        'cleanVb',
        () => handleVirtualBackground(null, null),
        initImageGridControls
    );

    // Create High Blur Image
    createImage(
        'initHighBlurImg',
        image.blurHigh,
        'High Blur',
        'high',
        () => handleVirtualBackground(20),
        initImageGridControls
    );

    // Create Low Blur Image
    createImage(
        'initLowBlurImg',
        image.blurLow,
        'Low Blur',
        'low',
        () => handleVirtualBackground(10),
        initImageGridControls
    );

    // Create transparent virtual bg Image
    createImage(
        'initTransparentBg',
        image.transparentBg,
        'Transparent Virtual background',
        'transparentVb',
        () => handleVirtualBackground(null, null, true),
        initImageGridControls
    );

    // Handle file upload (common logic for file selection)
    function setupFileUploadButton(buttonId, sourceImg, tooltip, handler) {
        const imgButton = document.createElement('img');
        imgButton.id = buttonId;
        imgButton.src = sourceImg;
        imgButton.addEventListener('click', handler);
        initImageGridControls.appendChild(imgButton);
        setTippy(imgButton.id, tooltip, 'top');
    }

    async function handleFileUpload(files) {
        const backgrounds = await saveVirtualBackgroundFiles(files);
        backgrounds.forEach(addImageToUI);
    }

    function createUploadImageButton() {
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*,video/*';
        fileInput.multiple = true;
        fileInput.style.display = 'none';
        fileInput.addEventListener('change', async (event) => {
            await handleFileUpload(event.target.files);
        });

        setupFileUploadButton('initUploadImg', image.upload, 'Upload your custom image or video', () =>
            fileInput.click()
        );

        return fileInput;
    }

    // Function to add an image (or a video poster) to UI
    function addImageToUI(imgData) {
        const imageContainer = document.createElement('div');
        imageContainer.className = 'image-wrapper';

        const customImg = document.createElement('img');
        VirtualBackground.setThumbnail(customImg, imgData);
        customImg.addEventListener('click', () => handleVirtualBackground(null, imgData));

        const deleteBtn = document.createElement('span');
        deleteBtn.className = 'delete-icon fas fa-times';
        deleteBtn.addEventListener('click', async (event) => {
            event.stopPropagation();
            await indexedDBHelper.removeImage(imgData);
            imageContainer.remove();
        });

        imageContainer.appendChild(customImg);
        imageContainer.appendChild(deleteBtn);
        imageGrid.appendChild(imageContainer);
    }

    // Function to fetch and store an image or video from URL
    async function fetchAndStoreImage(url) {
        try {
            const response = await fetch(url);
            const blob = await response.blob();
            const [background] = await saveVirtualBackgroundFiles([typeBackgroundBlob(blob, url)]);
            if (background) addImageToUI(background);
        } catch (error) {
            console.error('Error fetching image:', error);
            // Detect CORS issue and provide a clearer error message
            error.message.includes('Failed to fetch')
                ? showError(initErrorMessage, 'Error: Unable to fetch image. CORS policy may be blocking the request.')
                : showError(initErrorMessage, `Error fetching image: ${error.message}`);
        }
    }

    // Paste image or video from URL
    function askForImageURL() {
        elemDisplay(initImageUrlModal.id, true);
        navigator.clipboard
            .readText()
            .then((clipboardText) => {
                if (isValidBackgroundURL(filterXSS(clipboardText))) {
                    initImageUrlInput.value = clipboardText;
                }
            })
            .catch(() => {});
    }

    initSaveImageUrlBtn.addEventListener('click', async () => {
        elemDisplay(initImageUrlModal.id, false);
        if (isValidBackgroundURL(initImageUrlInput.value)) {
            await fetchAndStoreImage(initImageUrlInput.value);
            initImageUrlInput.value = '';
        }
    });

    initCancelImageUrlBtn.addEventListener('click', () => {
        elemDisplay(initImageUrlModal.id, false);
        initImageUrlInput.value = '';
    });

    // Upload from file button
    createUploadImageButton();

    // Upload from URL button
    setupFileUploadButton('initLinkImage', image.link, 'Upload Image or Video from URL', askForImageURL);

    // Load default virtual backgrounds
    getVirtualBackgroundPresets().forEach((imageUrl, index) => {
        createImage(`initVirtualBg${index}`, imageUrl, null, index + 1, () => handleVirtualBackground(null, imageUrl));
    });

    // Load stored images and add to image grid UI
    indexedDBHelper.getAllImages().then((images) => images.forEach(addImageToUI));

    // Upload image with drag and drop
    [imageGrid, initImageGridControls].forEach((grid) => {
        grid.addEventListener('dragover', (event) => {
            event.preventDefault();
            grid.classList.add('drag-over');
        });

        grid.addEventListener('dragleave', () => {
            grid.classList.remove('drag-over');
        });

        grid.addEventListener('drop', (event) => {
            event.preventDefault();
            grid.classList.remove('drag-over');
            if (event.dataTransfer.files.length > 0) {
                handleFileUpload(event.dataTransfer.files);
            }
        });
    });
}

// ####################################################
// VIRTUAL BACKGROUND HELPER
// ####################################################

async function applyVirtualBackground(videoElement, stream, blurLevel, backgroundImage, backgroundTransparent) {
    const videoTrack = stream.getVideoTracks()[0];

    if (blurLevel) {
        setPreviewStream(videoElement, await virtualBackground.applyBlurToWebRTCStream(videoTrack, blurLevel));
        virtualBackgroundBlurLevel = blurLevel;
        virtualBackgroundSelectedImage = null;
        virtualBackgroundTransparent = null;
    } else if (backgroundImage) {
        setPreviewStream(
            videoElement,
            await virtualBackground.applyVirtualBackgroundToWebRTCStream(videoTrack, backgroundImage)
        );
        virtualBackgroundSelectedImage = backgroundImage;
        virtualBackgroundBlurLevel = null;
        virtualBackgroundTransparent = null;
    } else if (backgroundTransparent) {
        setPreviewStream(
            videoElement,
            await virtualBackground.applyTransparentVirtualBackgroundToWebRTCStream(videoTrack)
        );
        virtualBackgroundBlurLevel = null;
        virtualBackgroundSelectedImage = null;
        virtualBackgroundTransparent = true;
    } else {
        await virtualBackground.stopCurrentProcessor();
        setPreviewStream(videoElement, stream); // Default case, use original stream
        virtualBackgroundBlurLevel = null;
        virtualBackgroundSelectedImage = null;
        virtualBackgroundTransparent = null;
    }

    saveVirtualBackgroundSettings(blurLevel, backgroundImage, backgroundTransparent);
    refreshVisualEffectsUi();
}

function isValidImageURL(url) {
    return (
        url.match(/\.(jpeg|jpg|png|gif|webp|bmp|svg|apng|avif|heif|heic|tiff?|ico|cur|jfif|pjpeg|pjp|raw)$/i) !== null
    );
}

function isValidVideoURL(url) {
    return /\.(mp4|webm|ogv|mov|m4v)$/i.test(url);
}

function isValidBackgroundURL(url) {
    return isValidImageURL(url) || isValidVideoURL(url);
}

function isVirtualBackgroundFile(file) {
    return !!file?.type?.startsWith('image/') || VirtualBackground.isVideoFile(file);
}

function readFileAsDataURL(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
    });
}

// Stores an uploaded background and resolves its URL: images as data URLs, videos as Blobs played
// through object URLs (base64 copies of a video would be huge in memory, the DOM and localStorage)
async function saveVirtualBackgroundFile(file) {
    try {
        if (VirtualBackground.isVideoFile(file)) return await indexedDBHelper.saveVideo(file);
        if (!file?.type?.startsWith('image/')) return null;
        const imgData = await readFileAsDataURL(file);
        if (imgData) await indexedDBHelper.saveImage(imgData);
        return imgData;
    } catch (error) {
        console.error('Unable to save the background', error);
        return null;
    }
}

async function saveVirtualBackgroundFiles(files) {
    const saved = [];
    for (const file of Array.from(files || []).filter(isVirtualBackgroundFile)) {
        const url = await saveVirtualBackgroundFile(file);
        if (url) saved.push(url);
    }
    return saved;
}

// A background fetched from a link: servers may not label it as an image or video
function typeBackgroundBlob(blob, url) {
    if (isVirtualBackgroundFile(blob)) return blob;
    return new Blob([blob], { type: VirtualBackground.videoTypeFromUrl(url) || 'image/png' });
}

// ####################################################
// VIRTUAL BACKGROUND INDEXDB HELPER
// ####################################################

// Images are stored as { imgData: dataURL }, videos as { video: Blob }; both are listed as URLs
const indexedDBHelper = {
    videoUrls: new Map(), // id -> object URL
    videoIds: new Map(), // object URL -> id
    async openDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('customImageDB', 1);
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains('images')) {
                    db.createObjectStore('images', { keyPath: 'id', autoIncrement: true });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },
    async saveImage(imgData) {
        const db = await this.openDB();
        const transaction = db.transaction('images', 'readwrite');
        transaction.objectStore('images').add({ imgData });
    },
    async saveVideo(blob) {
        const db = await this.openDB();
        const id = await new Promise((resolve, reject) => {
            const transaction = db.transaction('images', 'readwrite');
            const request = transaction.objectStore('images').add({ video: blob });
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            transaction.onabort = () => reject(transaction.error || request.error);
        });
        return this.getVideoUrlFor(id, blob);
    },
    getVideoUrlFor(id, blob) {
        let url = this.videoUrls.get(id);
        if (!url) {
            url = URL.createObjectURL(blob);
            this.videoUrls.set(id, url);
            this.videoIds.set(url, id);
            VirtualBackground.registerVideoUrl(url);
        }
        return url;
    },
    getVideoId(url) {
        return this.videoIds.get(url) ?? null;
    },
    async getVideoUrl(id) {
        await this.getAllImages();
        return this.videoUrls.get(id) || null;
    },
    async getAllImages() {
        const db = await this.openDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction('images', 'readonly');
            const store = transaction.objectStore('images');
            const request = store.getAll();
            request.onsuccess = () =>
                resolve(
                    request.result
                        .map((item) => (item.video ? this.getVideoUrlFor(item.id, item.video) : item.imgData))
                        .filter(Boolean)
                );
            request.onerror = () => reject(request.error);
        });
    },
    async removeImage(imgData) {
        const db = await this.openDB();
        const transaction = db.transaction('images', 'readwrite');
        const store = transaction.objectStore('images');

        const videoId = this.getVideoId(imgData);
        if (videoId !== null) {
            // The object URL stays valid: it may still be playing until another background is chosen
            store.delete(videoId);
            return;
        }

        const request = store.getAll();
        request.onsuccess = () => {
            const item = request.result.find((item) => item.imgData === imgData);
            if (item) store.delete(item.id);
        };
    },
};

// ####################################################
// VIRTUAL BACKGROUND LOCAL STORAGE SETTINGS
// ####################################################

function saveVirtualBackgroundSettings(blurLevel, imageUrl, transparent) {
    if (imageUrl) virtualBackgroundLastImage = imageUrl;
    // Uploaded videos are object URLs that do not survive a reload: keep their IndexedDB id
    const videoId = imageUrl ? indexedDBHelper.getVideoId(imageUrl) : null;
    const settings = {
        blurLevel: blurLevel || null,
        imageUrl: videoId === null ? imageUrl || null : null,
        videoId,
        transparent: transparent || null,
    };
    try {
        localStorage.setItem('virtualBackgroundSettings', JSON.stringify(settings));
    } catch (error) {
        console.warn('Unable to save the virtual background settings', error);
    }
}

// The saved background URL: a stored video is looked up by its IndexedDB id
async function resolveSavedVirtualBackgroundUrl(saved) {
    if (!saved || saved.blurLevel) return null;
    if (saved.videoId === null || saved.videoId === undefined) return saved.imageUrl || null;
    try {
        return await indexedDBHelper.getVideoUrl(saved.videoId);
    } catch (error) {
        console.warn('Unable to restore the background video', error);
        return null;
    }
}

// Requires browser support, config enabled, and a camera that was actually granted/enumerated
function isVirtualBackgroundAvailable() {
    return (
        isMediaStreamTrackAndTransformerSupported &&
        (BUTTONS.settings.virtualBackground !== undefined ? BUTTONS.settings.virtualBackground : true) &&
        BUTTONS.main.startVideoButton &&
        isEnumerateVideoDevices
    );
}

function showVirtualBackgroundTab() {
    if (!isVirtualBackgroundAvailable()) return;
    show(tabVirtualBackgroundBtn);
    rc.showVideoImageSelector();
    updateDevicesNavLabel();
}

// ####################################################
// VIDEO EFFECTS (face accessories, filters)
// ####################################################

// Requires browser support (canvas capture), config enabled, and a camera that was granted/enumerated
function isVideoEffectsAvailable() {
    return (
        !!videoEffects &&
        !videoEffects.destroyed &&
        BUTTONS.settings.videoEffects !== false &&
        BUTTONS.main.startVideoButton &&
        isEnumerateVideoDevices
    );
}

// Visual effects merge Background into the effects panel (one place for "how I look on camera")
function isVisualEffectsMerged() {
    return !!videoEffects && !videoEffects.destroyed && BUTTONS.settings.videoEffects !== false;
}

function applyVisualEffectsMerge() {
    const merged = isVisualEffectsMerged();
    [tabVirtualBackgroundBtn, initVirtualBackgroundButton].forEach((el) => el?.classList.toggle('vfx-merged', merged));
    if (merged) hideInitImageGrids();
    updateDevicesNavLabel();
}

// Background adapter for the effects panel: room (RoomClient) or pre-join lobby
function createVisualBackgroundAdapter() {
    let lobbyImages = null;
    const posters = new Map();
    const inRoom = () => !!rc;
    return {
        isAvailable: () => isVirtualBackgroundAvailable(),
        supportsTransparent: () => true,
        isValidImageUrl: (url) => isValidBackgroundURL(filterXSS(url)),
        isVideo: (url) => VirtualBackground.isVideoUrl(url),
        videoTypeFromUrl: (url) => VirtualBackground.videoTypeFromUrl(url),
        // Video backgrounds show a poster: null until it is ready, then the panel is refreshed
        getThumbnail(url) {
            if (!VirtualBackground.isVideoUrl(url)) return url;
            const preset = VirtualBackground.getPresetVideoPoster(url);
            if (preset) return preset;
            if (!posters.has(url)) {
                posters.set(url, null);
                VirtualBackground.getVideoPoster(url).then((poster) => {
                    posters.set(url, poster);
                    if (poster) refreshVisualEffectsUi();
                });
            }
            return posters.get(url);
        },
        getSelection: () => ({
            blurLevel: virtualBackgroundBlurLevel || null,
            imageUrl: virtualBackgroundSelectedImage || null,
            transparent: virtualBackgroundTransparent || null,
        }),
        getPresetImages: () => getVirtualBackgroundPresets(),
        getCustomImages() {
            if (inRoom()) return rc.virtualBackgroundCustomImages || [];
            if (!lobbyImages) {
                lobbyImages = [];
                indexedDBHelper
                    .getAllImages()
                    .then((images) => {
                        lobbyImages = [...new Set(images)];
                        videoEffectsPanel?.sync();
                    })
                    .catch((error) => console.warn('Unable to load the uploaded backgrounds', error));
            }
            return lobbyImages;
        },
        async apply(blurLevel = null, imageUrl = null, transparent = null) {
            if (inRoom()) return rc.applyVirtualBackground(blurLevel, imageUrl, transparent);
            const track = initStream?.getVideoTracks()[0];
            if (track && track.readyState === 'live' && !joinRoomWithScreen) {
                return applyVirtualBackground(initVideo, initStream, blurLevel, imageUrl, transparent);
            }
            // Camera off: remember the choice, it is applied when the camera starts
            virtualBackgroundBlurLevel = blurLevel || null;
            virtualBackgroundSelectedImage = blurLevel ? null : imageUrl || null;
            virtualBackgroundTransparent = !blurLevel && !imageUrl && transparent ? true : null;
            saveVirtualBackgroundSettings(blurLevel, imageUrl, transparent);
            refreshVisualEffectsUi();
        },
        async upload(files) {
            if (inRoom() && typeof rc.uploadVirtualBackgroundImages === 'function') {
                return rc.uploadVirtualBackgroundImages(files);
            }
            const images = await saveVirtualBackgroundFiles(files);
            images.forEach((imageData) => {
                if (lobbyImages && !lobbyImages.includes(imageData)) lobbyImages.push(imageData);
            });
            return images;
        },
        async removeCustom(imageData) {
            await indexedDBHelper.removeImage(imageData);
            if (inRoom()) {
                const list = rc.virtualBackgroundCustomImages || [];
                const index = list.indexOf(imageData);
                if (index !== -1) list.splice(index, 1);
                // Keep the legacy background grid (used by other pickers) in sync
                document.querySelectorAll('#imageGridVideo .image-wrapper img').forEach((img) => {
                    if ((img.dataset.background || img.getAttribute('src')) === imageData) {
                        img.closest('.image-wrapper')?.remove();
                    }
                });
            } else if (lobbyImages) {
                lobbyImages = lobbyImages.filter((image) => image !== imageData);
            }
        },
    };
}

function getVideoEffectsPanel() {
    if (videoEffectsPanel || !videoEffects || typeof VideoEffectsPanel === 'undefined') return videoEffectsPanel;
    videoEffectsPanel = new VideoEffectsPanel(videoEffects, {
        onChange: () => refreshVideoEffectsOutput(),
        onStateChange: (active) => updateVideoEffectsIndicators(active),
        background: createVisualBackgroundAdapter(),
        camera: {
            isOn: () =>
                rc ? rc.producerLabel.has(RoomClient.mediaType.video) : isVideoAllowed && !!initStream?.active,
            turnOn: () => {
                if (rc) return startVideoButton.click();
                if (!isVideoAllowed) initVideoButton.click();
            },
        },
        preview: {
            getStream: () => (rc?.producerLabel.has(RoomClient.mediaType.video) ? rc.localVideoStream : null),
            isMirrored: () => !!rc?.localVideoElement?.classList.contains('mirror'),
            getAvatar: () => rc?.getMyAvatarUrl(176) || null,
        },
        snapshotSource: () => (rc ? rc.localVideoElement : initVideo),
    });
    // Camera unplugged or permission revoked while the effects were processing it
    videoEffects.on('sourceended', () => rc?.handleVideoEffectsSourceEnded());
    // Keep the camera menu switch in sync when auto framing changes elsewhere (panel, chips, turn off all)
    videoEffects.on('state', ({ autoFraming }) => {
        const menuSwitch = getId('deviceMenuAutoFraming');
        if (menuSwitch && menuSwitch.checked !== autoFraming) menuSwitch.checked = autoFraming;
    });
    return videoEffectsPanel;
}

function refreshVisualEffectsUi() {
    if (videoEffectsPanel) videoEffectsPanel.sync();
    else updateVideoEffectsIndicators();
}

function isAnyVisualEffectOn() {
    if (videoEffectsPanel) return videoEffectsPanel.isAnythingActive();
    return !!(virtualBackgroundBlurLevel || virtualBackgroundSelectedImage || virtualBackgroundTransparent);
}

/**
 * "Effects on" indicators in the room: a badge on the own camera tile (open the panel), a close
 * button above the main video control. Effects are remembered
 * between meetings.
 */
function updateVideoEffectsIndicators(active = isAnyVisualEffectOn()) {
    if (!rc || !isVisualEffectsMerged()) return;
    const cameraOn = rc.producerLabel.has(RoomClient.mediaType.video);
    const videoSplit = getId('startVideoSplit');
    let toolbarOff = videoSplit?.querySelector('.vfx-toolbar-off-btn');
    if (videoSplit && !toolbarOff) {
        toolbarOff = document.createElement('button');
        toolbarOff.type = 'button';
        // setTippy looks the element up by id
        toolbarOff.id = 'videoEffectsOffButton';
        toolbarOff.className = 'vfx-toolbar-off-btn hidden';
        // Effects wand (green while effects are on, red on hover), so it doesn't read as "turn off the camera"
        const toolbarOffIcon = document.createElement('i');
        toolbarOffIcon.className = 'fas fa-wand-magic-sparkles';
        toolbarOff.appendChild(toolbarOffIcon);
        toolbarOff.setAttribute(
            'aria-label',
            window.i18n?.t('Turn off all effects', 'labels') || 'Turn off all effects'
        );
        toolbarOff.addEventListener('click', (event) => {
            event.stopPropagation();
            getVideoEffectsPanel()?.turnOffAll();
        });
        videoSplit.appendChild(toolbarOff);
        if (!isMobileDevice) setTippy(toolbarOff.id, 'Turn off all effects', 'top');
    }
    toolbarOff?.classList.toggle('hidden', !(active && cameraOn));
    const tile = cameraOn ? getId(`${rc.videoProducerId}__video`) : null;
    document.querySelectorAll('.vfx-on-badge').forEach((badge) => {
        if (badge.parentElement !== tile) badge.remove();
    });
    if (!tile) return;
    let badge = tile.querySelector('.vfx-on-badge');
    if (!active) {
        badge?.remove();
        return;
    }
    if (badge) return;
    badge = document.createElement('div');
    badge.className = 'vfx-on-badge';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'vfx-on-badge-open';
    const icon = document.createElement('i');
    icon.className = 'fas fa-wand-magic-sparkles';
    open.appendChild(icon);
    open.appendChild(document.createTextNode(' Effects on'));
    open.setAttribute('aria-label', window.i18n?.t('Open visual effects', 'labels') || 'Open visual effects');
    open.addEventListener('click', (event) => {
        event.stopPropagation();
        openVideoEffectsSettings();
    });
    badge.appendChild(open);
    if (bottomButtons.style.display === 'none') badge.style.display = 'none';
    tile.appendChild(badge);
}

async function initVideoEffects() {
    if (!videoEffects || BUTTONS.settings.videoEffects === false) return;
    const panel = getVideoEffectsPanel();
    if (!panel) return;
    mountInitVideoEffectsChips();
    await panel.restoreSettings();
    // The camera may already be on (direct join): apply the restored selection to it
    await refreshVideoEffectsOutput();
}

// Apply the current selection to whatever is showing the camera: the room producer or the lobby preview
function refreshVideoEffectsOutput() {
    if (rc) return rc.updateVideoEffectsTrack();
    return applyInitVideoEffects();
}

function showVideoEffectsTab() {
    if (!isVideoEffectsAvailable() || rc?.isVideoLockedByModerator?.()) return;
    show(tabVideoEffectsBtn);
    updateDevicesNavLabel();
}

function mountVideoEffectsPanel() {
    const panel = getVideoEffectsPanel();
    const container = getId('videoEffectsPanel');
    if (!panel || !container) return;
    if (!container.firstChild) {
        panel.mount(container, { preview: true });
    } else {
        panel.sync();
    }
}

function openVideoEffectsSettings(tab = null) {
    if (!rc.isMySettingsOpen) rc.toggleMySettings();
    setTimeout(() => {
        tabVideoEffectsBtn.click();
        if (tab) getVideoEffectsPanel()?.openTab(tab);
    }, 100);
}

// Lobby preview: the camera (or its virtual background) goes through the effects engine when needed
function setPreviewStream(videoElement, stream) {
    // A background swap keeps the same processed stream: re-assigning it would reload the element
    if (videoElement === initVideo) return stream === initVideoBaseStream ? undefined : setInitVideoStream(stream);
    if (videoElement.srcObject !== stream) videoElement.srcObject = stream;
}

function setInitVideoStream(stream) {
    initVideoBaseStream = stream;
    if (!isInitVideoEffectsRunning) initVideo.srcObject = stream;
    refreshVisualEffectsUi();
    return applyInitVideoEffects();
}

async function applyInitVideoEffects() {
    if (!videoEffects || rc) return;
    const base = initVideoBaseStream;
    const baseTrack = base?.getVideoTracks()[0];
    const wanted = videoEffects.isActive() && !joinRoomWithScreen && baseTrack?.readyState === 'live';
    if (!wanted) {
        stopInitVideoEffects();
        return;
    }
    try {
        const track = await videoEffects.setSourceTrack(baseTrack);
        // Preview changed meanwhile (camera switch, join): the newer call wins
        if (initVideoBaseStream !== base || rc) return;
        isInitVideoEffectsRunning = true;
        if (initVideo.srcObject?.getVideoTracks()[0] !== track) initVideo.srcObject = new MediaStream([track]);
    } catch (error) {
        console.warn('Video effects preview unavailable', error);
        stopInitVideoEffects();
    }
}

function stopInitVideoEffects() {
    if (!isInitVideoEffectsRunning) return;
    isInitVideoEffectsRunning = false;
    if (videoEffects && !rc) videoEffects.stop();
    if (initVideoBaseStream && initVideoBaseStream.active) initVideo.srcObject = initVideoBaseStream;
}

// Pre-join: the panel opens as a drawer over the device controls, the preview stays visible
function toggleInitVideoEffects(tab = null) {
    const drawer = getId('initVideoEffectsGrid');
    if (!drawer) return;
    if (!drawer.classList.contains('hidden') && !tab) return hideInitVideoEffects();
    openInitVideoEffects(tab);
}

function openInitVideoEffects(tab = null) {
    const drawer = getId('initVideoEffectsGrid');
    const panel = getVideoEffectsPanel();
    if (!drawer || !panel) return;
    hideInitImageGrids();
    if (!drawer.firstChild) {
        panel.mount(drawer, { compact: true, title: 'Visual effects', onClose: hideInitVideoEffects });
    }
    if (tab) panel.openTab(tab);
    drawer.classList.remove('hidden');
    drawer.parentElement?.classList.add('vfx-drawer-open');
    // The drawer lists what is on: hide the reminder chips under the preview meanwhile
    initUser.classList.add('vfx-drawer-open');
    initVideoEffectsButton.classList.add('active');
    initVideoEffectsButton.setAttribute('aria-expanded', 'true');
    panel.refreshSnapshot();
    drawer.querySelector('.vfx-tab.active')?.focus({ preventScroll: true });
}

function hideInitVideoEffects() {
    const drawer = getId('initVideoEffectsGrid');
    if (drawer) drawer.classList.add('hidden');
    drawer?.parentElement?.classList.remove('vfx-drawer-open');
    initUser.classList.remove('vfx-drawer-open');
    initVideoEffectsButton?.classList.remove('active');
    // Back to the button that opened the drawer
    if (drawer?.contains(document.activeElement)) initVideoEffectsButton?.focus({ preventScroll: true });
    initVideoEffectsButton?.setAttribute('aria-expanded', 'false');
}

// Removable chips under the pre-join preview: what is on is always visible before joining
function mountInitVideoEffectsChips() {
    const panel = getVideoEffectsPanel();
    const container = getId('initVideoEffectsChips');
    if (!panel || !container) return;
    panel.mountActiveBar(container, { onOpen: (tab) => openInitVideoEffects(tab) });
}

/**
 * Camera/mic specific controls follow device availability, while screen sharing and
 * speaker/output controls stay reachable even when the camera or microphone is unavailable.
 */
function updateDeviceSettingsVisibility() {
    const cameraAvailable = BUTTONS.main.startVideoButton && isEnumerateVideoDevices;
    const screenAvailable =
        BUTTONS.main.startScreenButton && !!(navigator.getDisplayMedia || navigator.mediaDevices?.getDisplayMedia);
    const micAvailable = BUTTONS.main.startAudioButton && isEnumerateAudioDevices;

    const setVisible = (id, visible) => {
        const el = getId(id);
        if (!el) return;
        el.style.display = '';
        el.classList.toggle('hidden', !visible);
    };

    setVisible('cameraSettingsDiv', cameraAvailable);
    setVisible('ScreenSettingsDiv', screenAvailable);
    setVisible('tabVideoDevicesBtn', cameraAvailable || screenAvailable);
    if (!cameraAvailable && !screenAvailable) elemDisplay('tabVideoDevices', false);
    if (!cameraAvailable) {
        elemDisplay('tabVirtualBackgroundBtn', false);
        elemDisplay('tabVirtualBackground', false);
        elemDisplay('tabVideoEffectsBtn', false);
        elemDisplay('tabVideoEffects', false);
    } else {
        tabVirtualBackgroundBtn.style.display = '';
        tabVideoEffectsBtn.style.display = '';
    }

    setVisible('micSettingsDiv', micAvailable);
    setVisible(
        'speakerSelectDiv',
        isEnumerateAudioDevices && sinkId && speakerSelect && speakerSelect.options.length > 0
    );
    if (BUTTONS.settings.pushToTalk) setVisible('pushToTalkDiv', micAvailable);

    updateDevicesNavLabel();
}

// Hide the "Devices" settings nav label when none of its tabs are visible
function updateDevicesNavLabel() {
    const label = getId('settingsNavDevicesLabel');
    if (!label) return;
    const isTabVisible = (btn) => btn && !btn.classList.contains('hidden') && btn.style.display !== 'none';
    const anyVisible = [tabVideoDevicesBtn, tabVirtualBackgroundBtn, tabVideoEffectsBtn, tabAudioDevicesBtn].some(
        isTabVisible
    );
    elemDisplay(label, anyVisible, '');
}

// ####################################################
// SETTINGS NAV: search + keyboard navigation
// ####################################################

const SETTINGS_SEARCH_TEXT_SELECTOR =
    '.settings-section-intro, .title p, label, .settings-option-copy, .profile-card-header, summary, h4';
const SETTINGS_NAV_FILTERED_CLASS = 'settings-nav-filtered';

function isTextEntryTarget(target) {
    if (!target || !target.tagName) return false;
    if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
    if (target.tagName !== 'INPUT') return false;
    const nonTextTypes = ['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file', 'image'];
    return !nonTextTypes.includes((target.type || 'text').toLowerCase());
}

function getSettingsNavTabs() {
    const nav = getId('mySettingsNav');
    return nav ? [...nav.querySelectorAll('.tablinks')] : [];
}

function isSettingsNavTabAvailable(btn) {
    return !btn.classList.contains('hidden') && btn.style.display !== 'none' && !btn.disabled;
}

function getNavigableSettingsTabs() {
    return getSettingsNavTabs().filter(
        (btn) => isSettingsNavTabAvailable(btn) && !btn.classList.contains(SETTINGS_NAV_FILTERED_CLASS)
    );
}

function isHiddenWithin(el, root) {
    for (let node = el; node && node !== root; node = node.parentElement) {
        if (node.classList.contains('hidden') || node.style.display === 'none') return true;
    }
    return false;
}

function getSettingsTabSearchText(btn) {
    const parts = [btn.textContent];
    const panel = getId(btn.getAttribute('aria-controls'));
    if (panel) {
        panel.querySelectorAll(SETTINGS_SEARCH_TEXT_SELECTOR).forEach((el) => {
            if (!isHiddenWithin(el, panel)) parts.push(el.textContent);
        });
    }
    return parts.join(' ').replace(/\s+/g, ' ').toLowerCase();
}

function updateSettingsNavTabStops() {
    const tabs = getNavigableSettingsTabs();
    const current = tabs.find((btn) => btn.classList.contains('active')) || tabs[0];
    getSettingsNavTabs().forEach((btn) => {
        btn.tabIndex = btn === current ? 0 : -1;
    });
}

function filterSettingsNav(query) {
    const nav = getId('mySettingsNav');
    if (!nav) return;
    const terms = String(query || '')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

    let matches = 0;
    getSettingsNavTabs().forEach((btn) => {
        const text = terms.length ? getSettingsTabSearchText(btn) : '';
        const isMatch = terms.every((term) => text.includes(term));
        btn.classList.toggle(SETTINGS_NAV_FILTERED_CLASS, !isMatch);
        if (isMatch && isSettingsNavTabAvailable(btn)) matches++;
    });

    // Hide group labels whose tabs are all filtered out
    nav.querySelectorAll('.settings-nav-label').forEach((label) => {
        let hasMatch = false;
        for (let el = label.nextElementSibling; el && !el.classList.contains('settings-nav-label');) {
            if (
                el.classList.contains('tablinks') &&
                isSettingsNavTabAvailable(el) &&
                !el.classList.contains(SETTINGS_NAV_FILTERED_CLASS)
            ) {
                hasMatch = true;
                break;
            }
            el = el.nextElementSibling;
        }
        label.classList.toggle(SETTINGS_NAV_FILTERED_CLASS, terms.length > 0 && !hasMatch);
    });

    const empty = getId('settingsNavEmpty');
    if (empty) empty.classList.toggle('hidden', matches > 0);
    updateSettingsNavTabStops();
}

function resetSettingsNavSearch() {
    const search = getId('settingsNavSearch');
    if (!search || !search.value) return;
    search.value = '';
    filterSettingsNav('');
}

function initSettingsNav() {
    const nav = getId('mySettingsNav');
    const search = getId('settingsNavSearch');
    if (!nav || nav.dataset.navReady) return;
    nav.dataset.navReady = 'true';

    getSettingsNavTabs().forEach((btn) => {
        const panel = getId(btn.id.replace(/Btn$/, ''));
        const isActive = btn.classList.contains('active');
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(isActive));
        if (panel) {
            btn.setAttribute('aria-controls', panel.id);
            panel.setAttribute('role', 'tabpanel');
            panel.setAttribute('aria-labelledby', btn.id);
        }
    });
    updateSettingsNavTabStops();

    if (search) {
        search.addEventListener('input', () => filterSettingsNav(search.value));
        search.addEventListener('keydown', (e) => {
            const tabs = getNavigableSettingsTabs();
            if (e.key === 'ArrowDown' && tabs.length) {
                e.preventDefault();
                tabs[0].focus();
            } else if (e.key === 'Enter' && tabs.length) {
                e.preventDefault();
                tabs[0].click();
                tabs[0].focus();
            } else if (e.key === 'Escape' && search.value) {
                e.preventDefault();
                e.stopPropagation();
                resetSettingsNavSearch();
            }
        });
    }

    // Arrow keys move focus between tabs; Enter/Space activates (native button behavior)
    nav.addEventListener('keydown', (e) => {
        if (!e.target.classList || !e.target.classList.contains('tablinks')) return;
        const tabs = getNavigableSettingsTabs();
        const index = tabs.indexOf(e.target);
        if (index === -1 || !tabs.length) return;
        let next;
        switch (e.key) {
            case 'ArrowDown':
                next = tabs[(index + 1) % tabs.length];
                break;
            case 'ArrowUp':
                next = index === 0 && search ? search : tabs[(index - 1 + tabs.length) % tabs.length];
                break;
            case 'Home':
                next = tabs[0];
                break;
            case 'End':
                next = tabs[tabs.length - 1];
                break;
            default:
                return;
        }
        e.preventDefault();
        next.focus();
    });
}

// Sets the blur/virtual background state from the saved settings without processing a stream, so the
// in-room camera producer applies it. Used on direct rejoin, where loadVirtualBackgroundSettings() runs too late.
async function restoreVirtualBackgroundState() {
    if (!isVirtualBackgroundAvailable()) return;
    try {
        const saved = JSON.parse(localStorage.getItem('virtualBackgroundSettings') || 'null');
        if (!saved) return;
        const imageUrl = await resolveSavedVirtualBackgroundUrl(saved);
        virtualBackgroundBlurLevel = saved.blurLevel || null;
        virtualBackgroundSelectedImage = virtualBackgroundBlurLevel ? null : imageUrl || null;
        if (imageUrl) virtualBackgroundLastImage = imageUrl;
        virtualBackgroundTransparent =
            !virtualBackgroundBlurLevel && !virtualBackgroundSelectedImage && saved.transparent ? true : null;
    } catch (error) {
        console.warn('Unable to restore virtual background settings', error);
    }
}

async function loadVirtualBackgroundSettings() {
    if (!isMediaStreamTrackAndTransformerSupported) return;

    const savedSettings = localStorage.getItem('virtualBackgroundSettings');

    if (!savedSettings) return;

    const saved = JSON.parse(savedSettings);
    const { blurLevel, transparent } = saved;
    const imageUrl = await resolveSavedVirtualBackgroundUrl(saved);

    if (blurLevel) {
        await applyVirtualBackground(initVideo, initStream, blurLevel);
    } else if (imageUrl) {
        await applyVirtualBackground(initVideo, initStream, null, imageUrl);
    } else if (transparent) {
        await applyVirtualBackground(initVideo, initStream, null, null, true);
    }

    if (
        !isVisualEffectsMerged() &&
        (virtualBackgroundBlurLevel || virtualBackgroundSelectedImage || virtualBackgroundTransparent)
    ) {
        initVirtualBackgroundButton.click();
    }
}

// ####################################################
// HANDLE ERRORS
// ####################################################

function showError(errorElement, message, delay = 5000) {
    errorElement.innerText = message;

    elemDisplay(errorElement.id, true);

    setTimeout(() => {
        errorElement.classList.add('fade-in');
        errorElement.classList.remove('fade-out');
    }, 100);

    setTimeout(() => {
        errorElement.classList.remove('fade-in');
        errorElement.classList.add('fade-out');
    }, delay);

    setTimeout(() => {
        if (errorElement.classList.contains('fade-out')) {
            elemDisplay(errorElement.id, false);
        }
    }, delay + 500);
}

// ####################################################
// HANDLE SESSION EXIT
// ####################################################

// Call this when the session starts (e.g., after joining a room)
function startRoomSession() {
    preventExit = true;
    // Push a new state so the back button can be intercepted
    history.pushState({ sessionActive: true }, '', location.href);
}

// Call this when the session ends (e.g., after leaving a room)
function endRoomSession() {
    preventExit = false;
}

// Intercept browser BACK button
window.addEventListener('popstate', (event) => {
    if (!preventExit) return;
    // Show a custom confirmation dialog
    Swal.fire({
        background: swalBackground,
        position: 'center',
        title: 'Leave session?',
        text: 'Are you sure you want to exit this session?',
        icon: 'warning',
        ...swalDestructiveOptions(),
        confirmButtonText: 'Leave session',
        cancelButtonText: 'Stay in meeting',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (result.isConfirmed) {
            return runRoomExit(() => {
                isExiting = true;
                endRoomSession();
                rc.exitRoom();
                history.back();
            }).then(() => {
                if (preventExit) history.pushState({ sessionActive: true }, '', location.href);
            });
        } else {
            // Stay in session: push state again to prevent exit
            history.pushState({ sessionActive: true }, '', location.href);
        }
    });
});

// Leaving the page is not a lost connection: tell it to the server
window.addEventListener('pagehide', () => {
    socket.off('disconnect');
    socket.disconnect();
});
window.addEventListener('pageshow', (event) => {
    // Restored from the back/forward cache, after leaving the room
    if (event.persisted) window.location.reload();
});

// Intercept tab close, refresh, or direct URL navigation
window.addEventListener('beforeunload', (e) => {
    // Save recording if in progress
    if (rc && (rc.isRecording() || rc.hasActiveRecorder())) {
        recShowInfo = false;
        rc.saveRecording('User is closing the tab, refreshing, or navigating away');
    }

    if (
        bypassBeforeUnloadOnce ||
        ((!preventExit || window.localStorage.isReconnected === 'true') && !rc?.hasPendingRecordingSave())
    )
        return;
    // Modern browsers ignore custom messages, but this triggers the prompt
    e.preventDefault();
    e.returnValue = '';
});

// ####################################################
// ABOUT
// ####################################################

function showAbout() {
    sound('open');

    Swal.fire({
        background: swalBackground,
        position: 'center',
        imageUrl: BRAND.about?.imageUrl && BRAND.about.imageUrl.trim() !== '' ? BRAND.about.imageUrl : image.about,
        customClass: { image: 'img-about' },
        title: BRAND.about?.title && BRAND.about.title.trim() !== '' ? BRAND.about.title : 'WebRTC SFU v3.2.15',
        html: renderRoomTemplate('popupAboutTemplate', {
            html: {
                aboutContent: BRAND.about.html,
            },
        }),
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });
}

// ####################################################
// BREAKOUT ROOMS
// ####################################################

async function getBreakoutRoomsInfo() {
    try {
        return await rc.socket.request('getBreakoutRoomsInfo', { mainRoom: room_id });
    } catch (e) {
        console.warn('Failed to get breakout rooms info', e);
        return [];
    }
}

function parseDurationToSeconds(duration) {
    if (!duration || duration === 'unlimited') return 0;
    const match = duration.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if (!match) return 0;
    return parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseInt(match[3], 10);
}

function navigateToRoom(room, extraParams = {}) {
    const baseUrl = `${window.location.origin}/join`;
    const queryParams = new URLSearchParams({
        room: room,
        name: peer_name,
        audio: rc.peer_info.peer_audio ? '1' : '0',
        video: rc.peer_info.peer_video ? '1' : '0',
        notify: '0',
        ...extraParams,
    });
    if (peer_token) queryParams.set('token', peer_token);

    return runRoomExit(() => {
        isExiting = true;
        endRoomSession();
        rc.exit(true);
        openURL(`${baseUrl}?${queryParams.toString()}`);
    });
}

function checkBreakoutRoom() {
    const breakoutMain = getQueryParam('breakoutMain');
    if (breakoutMain) {
        const toolbar = getId('breakoutToolbar');
        const roomLabel = getId('breakoutToolbarRoomName');
        if (toolbar && roomLabel) {
            roomLabel.textContent = getQueryParam('breakoutName') || room_id;
            toolbar.classList.remove('hidden');
            toolbar.dataset.mainRoom = breakoutMain;
        }
        checkBreakoutTimer();
    }
}

function returnToMainRoom() {
    const toolbar = getId('breakoutToolbar');
    const mainRoom = toolbar ? toolbar.dataset.mainRoom : null;
    if (!mainRoom || !rc) return;
    navigateToRoom(mainRoom);
}

function askBreakoutHelp() {
    const toolbar = getId('breakoutToolbar');
    const mainRoom = toolbar ? toolbar.dataset.mainRoom : null;
    if (!mainRoom || !rc) return;

    rc.socket.emit('breakoutRoomHelp', {
        peer_name: peer_name,
        mainRoom: mainRoom,
        breakoutRoom: room_id,
    });

    rc.userLog('info', 'Help request sent to presenter', 'top-end', 3000);
    sound('notify');
}

function toggleBreakoutPanel() {
    // Not a presenter anymore: the open panel can still be closed
    if (!rc || (!isPresenter && !isBreakoutPanelOpen)) return;
    const panel = getId('breakoutPanel');
    if (!panel) return;

    isBreakoutPanelOpen = !isBreakoutPanelOpen;
    rc.clearAutoUnpinnedPanel('breakout');

    if (isBreakoutPanelOpen) {
        rc.isMobileDevice ? rc.breakoutMaximize() : rc.breakoutMinimize();
        show(panel);
        refreshBreakoutPanel();
        if (!rc.isRestoringSidePanel) sound('open');

        if (!rc.isMobileDevice && rc.canBePinned()) {
            rc.breakoutPin();
        }
    } else {
        if (rc.isBreakoutPinned) rc.breakoutUnpin();
        if (rc.isBreakoutMaximized) rc.breakoutMinimize();
        hide(panel);
        rc.releaseSidePanel('breakout');
    }
}

function addBreakoutRoom() {
    const index = breakoutRooms.length + 1;
    breakoutRooms.push({ id: `${room_id}_breakout_${index}`, duration: 'unlimited', name: `Room ${index}` });
    refreshBreakoutPanel();
}

async function deleteAllBreakoutRooms() {
    if (breakoutRooms.length === 0) return;

    const breakoutInfo = await getBreakoutRoomsInfo();
    const activeRoomIds = new Set(breakoutInfo.filter((room) => room.peers > 0).map((room) => room.room));
    const inactiveRooms = breakoutRooms.filter((room) => !activeRoomIds.has(room.id));
    const activeRooms = breakoutRooms.filter((room) => activeRoomIds.has(room.id));

    if (inactiveRooms.length === 0) {
        return rc.userLog(
            'warning',
            'No inactive breakout rooms available to delete. Active breakout rooms must be ended first.',
            'top-end',
            5000
        );
    }

    const deletingAllRooms = activeRooms.length === 0;
    const confirmed = await Swal.fire({
        background: swalBackground,
        position: 'center',
        title: deletingAllRooms ? 'Delete All Breakout Rooms?' : 'Delete Inactive Breakout Rooms?',
        html: `
            <div class="popup-template-copy popup-template-copy--left">
                <b>${deletingAllRooms ? 'This will remove every breakout room.' : `This will remove ${inactiveRooms.length} inactive breakout room${inactiveRooms.length !== 1 ? 's' : ''}.`}</b><br /><br />
                ${
                    activeRooms.length > 0
                        ? `${activeRooms.length} active breakout room${activeRooms.length !== 1 ? 's will remain open because participant' : ' will remain open because a participant is'} still inside.`
                        : 'Participants will no longer be able to join these rooms until you create them again.'
                }
            </div>
        `,
        ...swalDestructiveOptions(),
        confirmButtonText: '<i class="fas fa-trash"></i> Delete',
        cancelButtonText: 'Cancel',
        customClass: {
            popup: 'breakout-swal breakout-swal--end',
            htmlContainer: 'breakout-swal-html',
            confirmButton: 'breakout-swal-confirm breakout-swal-confirm--end swal-destructive',
            cancelButton: 'breakout-swal-deny',
        },
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });

    if (!confirmed.isConfirmed) return;

    breakoutRooms = activeRooms;
    refreshBreakoutPanel();

    return rc.userLog(
        'info',
        deletingAllRooms
            ? 'All breakout rooms deleted'
            : `Deleted ${inactiveRooms.length} inactive breakout room${inactiveRooms.length !== 1 ? 's' : ''}`,
        'top-end',
        3000
    );
}

async function removeBreakoutRoom(index) {
    const room = breakoutRooms[index];
    if (!room) return;

    const breakoutInfo = await getBreakoutRoomsInfo();
    const info = breakoutInfo.find((r) => r.room === room.id);
    if (info && info.peers > 0) {
        return rc.userLog(
            'warning',
            `Cannot remove room with ${info.peers} active peer(s). Wait for them to return or broadcast a message first.`,
            'top-end',
            5000
        );
    }

    breakoutRooms.splice(index, 1);
    refreshBreakoutPanel();
}

async function refreshBreakoutPanel() {
    if (!isBreakoutPanelOpen || !rc) return;

    // Get current room peers
    const peers = await getRoomPeers();
    const peerList = [];
    for (const [id, data] of peers) {
        if (id === rc.peer_id) continue;
        if (data.peer_info.peer_whip || data.peer_info.peer_ipcam) continue; // WHIP ingest and IP cameras can't be moved
        const avatar = getParticipantAvatar(data.peer_info.peer_name, data.peer_info.peer_avatar);
        peerList.push({ id, name: data.peer_info.peer_name, avatar });
    }

    // Save current select values before re-render
    const savedAssignments = {};
    document.querySelectorAll('.breakout-room-select').forEach((sel) => {
        if (sel.value) savedAssignments[sel.dataset.peerId] = sel.value;
    });

    // Get breakout room info from server (which rooms actually exist and peer counts)
    const breakoutInfo = await getBreakoutRoomsInfo();

    // Ensure rooms discovered on server are in our local list
    for (const info of breakoutInfo) {
        if (!breakoutRooms.some((r) => r.id === info.room)) {
            breakoutRooms.push({
                id: info.room,
                duration: 'unlimited',
                name: info.name || info.room.split('_breakout_').pop() || 'Room',
            });
        }
    }

    // Update rooms section label
    const roomsLabel = getId('breakoutRoomsLabel');
    roomsLabel.textContent = breakoutRooms.length > 0 ? `Rooms (${breakoutRooms.length})` : 'Rooms';

    // Build rooms list
    const roomsList = getId('breakoutRoomsList');
    const emptyState = getId('breakoutEmptyState');
    let roomsHtml = '';
    const roomTooltips = [];
    breakoutRooms.forEach((room, idx) => {
        const displayName = room.name || `Room ${idx + 1}`;
        const info = breakoutInfo.find((r) => r.room === room.id);
        const peerCount = info ? info.peers : 0;
        const peerNames = info && info.peerNames ? info.peerNames : [];
        const durationDisplay =
            room.duration === 'unlimited'
                ? '<i class="fas fa-infinity"></i>'
                : `<i class="fas fa-clock"></i> ${room.duration}`;
        const activeClass = peerCount > 0 ? ' breakout-room-active' : '';
        const countId = `breakoutRoomCount-${idx}`;
        const nameId = `breakoutRoomName-${idx}`;
        const durationId = `breakoutRoomDuration-${idx}`;
        roomsHtml += renderRoomTemplate('breakoutRoomCardTemplate', {
            text: {
                displayName,
                peerCountLabel: `${peerCount} peer${peerCount !== 1 ? 's' : ''}`,
            },
            html: {
                durationDisplay,
            },
            attrs: {
                cardClass: `breakout-room-card${activeClass}`,
                nameId,
                nameOnClick: `renameBreakoutRoom(${idx})`,
                nameTitle: 'Click to rename',
                countId,
                durationId,
                durationOnClick: `editBreakoutDuration(${idx})`,
                durationTitle: 'Click to change duration',
                roomId: room.id,
                removeOnClick: `removeBreakoutRoom(${idx})`,
            },
        });
        if (peerNames.length > 0) {
            const namesHtml = peerNames
                .map((n) => `<i class="fas fa-user breakout-room-peer-icon"></i>${n}`)
                .join('<br>');
            roomTooltips.push({ id: countId, content: namesHtml });
        }
    });
    roomsList.innerHTML = roomsHtml;

    // Apply tooltips to peer count spans (appendTo body to avoid overflow clipping)
    roomTooltips.forEach((t) => {
        const el = getId(t.id);
        if (!el) return;
        if (el._tippy) el._tippy.destroy();
        tippy(el, {
            content: t.content,
            placement: 'top',
            allowHTML: true,
            appendTo: document.body,
        });
    });

    // Toggle empty state vs rooms list
    const hasRooms = breakoutRooms.length > 0;
    hasRooms ? hide(emptyState) : show(emptyState);
    hasRooms ? show(roomsList) : hide(roomsList);

    // Show/hide launch button and header actions
    const launchBtn = getId('breakoutLaunchBtn');
    const deleteAllBtn = getId('breakoutDeleteAllBtn');
    hasRooms ? show(launchBtn) : hide(launchBtn);
    hasRooms ? show(deleteAllBtn) : hide(deleteAllBtn);

    // Show/hide actions bar when rooms exist
    const actionsBar = getId('breakoutActionsBar');
    const endAllBtn = getId('breakoutEndAllBtn');
    const broadcastAllBtn = getId('breakoutBroadcastAllBtn');
    const hasActivePeers = breakoutInfo.some((r) => r.peers > 0);

    hasRooms ? show(actionsBar) : hide(actionsBar);
    hasActivePeers ? show(endAllBtn) : hide(endAllBtn);

    syncPinnedBreakoutPanelLayout(hasRooms);

    broadcastAllBtn.disabled = !hasRooms;

    // Show/hide auto-assign button when rooms and participants exist
    const autoAssignBtn = getId('breakoutAutoAssignBtn');
    hasRooms && peerList.length > 0 ? show(autoAssignBtn) : hide(autoAssignBtn);

    // Update participants section label
    const participantsLabel = getId('breakoutParticipantsLabel');
    participantsLabel.textContent = peerList.length > 0 ? `Participants (${peerList.length})` : 'Participants';

    // Build participants list with room assignment dropdowns
    const bpList = getId('breakoutParticipantsList');
    const roomOptions = breakoutRooms
        .map((room, idx) =>
            renderRoomTemplate('breakoutRoomOptionTemplate', {
                text: { label: room.name || `Room ${idx + 1}` },
                attrs: { value: room.id },
            })
        )
        .join('');
    const breakoutParticipantOptions =
        renderRoomTemplate('breakoutRoomOptionTemplate', {
            text: { label: 'Not assigned' },
            attrs: { value: '' },
        }) + roomOptions;

    let participantsHtml = '';
    for (const p of peerList) {
        participantsHtml += renderRoomTemplate('breakoutParticipantRowTemplate', {
            text: {
                peerName: p.name,
            },
            html: {
                roomOptions: breakoutParticipantOptions,
            },
            attrs: {
                avatarSrc: p.avatar,
                peerId: p.id,
                peerNameAttr: p.name,
            },
        });
    }

    if (peerList.length === 0) {
        participantsHtml = renderRoomTemplate('breakoutNoParticipantsTemplate');
    }
    bpList.innerHTML = participantsHtml;

    // Restore saved select values
    document.querySelectorAll('.breakout-room-select').forEach((sel) => {
        const saved = savedAssignments[sel.dataset.peerId];
        if (saved && Array.from(sel.options).some((o) => o.value === saved)) {
            sel.value = saved;
        }
    });
}

function syncPinnedBreakoutPanelLayout(hasRooms) {
    if (!rc || !rc.isBreakoutPinned) return;

    const body = getId('breakoutPanel')?.querySelector('.breakout-panel-body');
    const sections = document.querySelectorAll('#breakoutPanel .breakout-section');
    const roomsSection = sections[0];

    if (!body || !roomsSection) return;

    if (hasRooms) {
        roomsSection.style.display = 'flex';
        roomsSection.style.flexDirection = 'column';
        roomsSection.style.minHeight = '0';
        roomsSection.style.overflow = 'hidden';
        body.style.gridTemplateRows = 'auto minmax(0, 1fr) auto minmax(0, 1fr)';
        return;
    }

    roomsSection.style.display = 'none';
    roomsSection.style.flexDirection = '';
    roomsSection.style.minHeight = '';
    roomsSection.style.overflow = '';
    body.style.gridTemplateRows = 'auto minmax(220px, 1fr)';
}

async function launchBreakoutRooms() {
    const selects = document.querySelectorAll('.breakout-room-select');
    const assignments = [];

    selects.forEach((select) => {
        if (select.value) {
            assignments.push({
                peerId: select.dataset.peerId,
                peerName: select.dataset.peerName,
                breakoutRoom: select.value,
            });
        }
    });

    if (assignments.length === 0) {
        return rc.userLog('warning', 'Please assign at least one participant to a room', 'top-end', 4000);
    }

    // Group assignments by room for summary
    const roomCounts = {};
    assignments.forEach((a) => {
        const idx = breakoutRooms.findIndex((r) => r.id === a.breakoutRoom);
        const room = breakoutRooms[idx];
        const name = room ? room.name || `Room ${idx + 1}` : `Room ${idx + 1}`;
        roomCounts[name] = (roomCounts[name] || 0) + 1;
    });
    const summary = Object.entries(roomCounts)
        .map(([name, count]) =>
            renderRoomTemplate('popupBreakoutSummaryRowTemplate', {
                text: {
                    roomName: name,
                    countValue: String(count),
                },
                attrs: {
                    roomIconClass: 'fas fa-door-open',
                    countIconClass: `fas fa-user${count > 1 ? 's' : ''}`,
                },
            })
        )
        .join('');

    const confirmed = await Swal.fire({
        background: swalBackground,
        position: 'center',
        title: 'Launch Breakout Rooms',
        html: renderRoomTemplate('popupBreakoutLaunchTemplate', {
            text: {
                participantCount: String(assignments.length),
                participantLabel: `participant${assignments.length !== 1 ? 's' : ''}`,
            },
            html: {
                summary,
            },
        }),
        showCancelButton: true,
        confirmButtonText: '<i class="fas fa-rocket"></i> Launch',
        cancelButtonText: 'Cancel',
        customClass: {
            popup: 'breakout-swal breakout-swal--launch',
            htmlContainer: 'breakout-swal-html',
            confirmButton: 'breakout-swal-confirm breakout-swal-confirm--launch',
            cancelButton: 'breakout-swal-deny',
        },
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });

    if (!confirmed.isConfirmed) return;

    // Use per-room durations and names from assignments
    const assignmentsWithDuration = assignments.map((a) => {
        const idx = breakoutRooms.findIndex((r) => r.id === a.breakoutRoom);
        const room = idx !== -1 ? breakoutRooms[idx] : null;
        return {
            ...a,
            duration: room ? room.duration : 'unlimited',
            roomName: room ? room.name || `Room ${idx + 1}` : a.breakoutRoom,
        };
    });

    rc.socket.emit('breakoutRoom', {
        peer_name: peer_name,
        peer_uuid: peer_uuid,
        mainRoom: room_id,
        assignments: assignmentsWithDuration,
        duration: 'per-room',
    });

    rc.userLog('info', `Breakout rooms launched! ${assignments.length} participant(s) assigned`, 'top-end', 4000);

    // Staggered refresh to show updated counts as participants join their rooms
    setTimeout(() => refreshBreakoutPanel(), 2000);
    setTimeout(() => refreshBreakoutPanel(), 5000);
    setTimeout(() => refreshBreakoutPanel(), 10000);
}

async function presenterJoinBreakoutRoom(breakoutRoom) {
    if (!rc) return;

    const breakoutInfo = await getBreakoutRoomsInfo();
    const info = breakoutInfo.find((r) => r.room === breakoutRoom);
    if (!info || info.peers === 0) {
        return rc.userLog('warning', 'No peers in this room yet', 'top-end', 3000);
    }

    const room = breakoutRooms.find((r) => r.id === breakoutRoom);
    const duration = room ? room.duration : getBreakoutDuration();
    const breakoutName = room ? room.name || breakoutRoom : breakoutRoom;

    const params = { breakoutMain: room_id, duration: duration, breakoutName: breakoutName };
    try {
        const { breakoutPass } = (await rc.socket.request('getBreakoutPass', { breakoutRoom })) || {};
        if (breakoutPass) params.breakoutPass = breakoutPass;
    } catch (e) {
        console.warn('Failed to get breakout pass', e);
    }

    navigateToRoom(breakoutRoom, params);
}

function broadcastToBreakoutRooms(targetRoom = null) {
    if (!rc || !isPresenter) return;

    const input = getId('breakoutBroadcastInput');
    const message = input.value.trim();
    if (!message) {
        return rc.userLog('warning', 'Please type a message to broadcast', 'top-end', 3000);
    }

    rc.socket.emit('breakoutRoomBroadcast', {
        peer_name: peer_name,
        peer_uuid: peer_uuid,
        mainRoom: room_id,
        targetRoom: targetRoom,
        message: message,
    });

    const logMsg = targetRoom ? 'Message sent to room' : 'Message broadcast to all breakout rooms';
    rc.userLog('info', logMsg, 'top-end', 3000);
    input.value = '';
}

function filterBreakoutParticipants() {
    const query = getId('breakoutParticipantSearch').value.toLowerCase().trim();
    const rows = document.querySelectorAll('.breakout-participant-row');
    rows.forEach((row) => {
        const name = row.querySelector('.breakout-peer-name');
        if (!name) return;
        row.style.display = name.textContent.toLowerCase().includes(query) ? '' : 'none';
    });
}

function renameBreakoutRoom(index) {
    const room = breakoutRooms[index];
    if (!room) return;

    const nameEl = getId(`breakoutRoomName-${index}`);
    if (!nameEl) return;

    const currentName = room.name || `Room ${index + 1}`;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'breakout-room-name-input';
    input.value = currentName;
    input.maxLength = 30;

    nameEl.replaceWith(input);
    input.focus();
    input.select();

    function saveName() {
        const newName = input.value.trim() || `Room ${index + 1}`;
        room.name = newName;
        if (newName !== currentName) {
            rc.socket.emit('breakoutRoomName', {
                peer_name: peer_name,
                peer_uuid: peer_uuid,
                breakoutRoom: room.id,
                roomName: newName,
            });
        }
        refreshBreakoutPanel();
    }

    input.addEventListener('blur', saveName);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
        if (e.key === 'Escape') {
            input.value = currentName;
            input.blur();
        }
    });
}

function editBreakoutDuration(index) {
    const room = breakoutRooms[index];
    if (!room) return;

    const currentValue = room.duration === 'unlimited' ? '' : room.duration;

    Swal.fire({
        background: swalBackground,
        position: 'center',
        title: 'Set Room Duration',
        html: renderRoomTemplate('popupBreakoutDurationPickerTemplate'),
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: 'Set',
        denyButtonText: 'Unlimited',
        cancelButtonText: 'Cancel',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        didOpen: () => {
            flatpickr('#breakoutDurationPicker', {
                enableTime: true,
                noCalendar: true,
                dateFormat: 'H:i:S',
                enableSeconds: true,
                time_24hr: true,
                defaultHour: 0,
                defaultMinute: 30,
                defaultSeconds: 0,
                defaultDate: currentValue || '0:30:00',
                inline: true,
                disableMobile: true,
            });
        },
        preConfirm: () => {
            const val = document.getElementById('breakoutDurationPicker').value.trim();
            if (!val) return null;
            return val;
        },
    }).then((result) => {
        if (result.isDenied) {
            room.duration = 'unlimited';
            refreshBreakoutPanel();
        } else if (result.isConfirmed) {
            const val = result.value;
            if (!val) {
                room.duration = 'unlimited';
            } else {
                const validated = validateBreakoutDuration(val);
                room.duration = validated === null ? 'unlimited' : validated;
            }
            refreshBreakoutPanel();
        }
    });
}

function autoAssignBreakoutRooms() {
    if (breakoutRooms.length === 0) {
        return rc.userLog('warning', 'Add at least one room first', 'top-end', 3000);
    }

    const selects = Array.from(document.querySelectorAll('.breakout-room-select'));
    if (selects.length === 0) {
        return rc.userLog('warning', 'No participants to assign', 'top-end', 3000);
    }

    // Only assign unassigned participants
    const unassigned = selects.filter((sel) => !sel.value);
    if (unassigned.length === 0) {
        return rc.userLog('info', 'All participants are already assigned', 'top-end', 3000);
    }

    // Shuffle unassigned participants randomly
    for (let i = unassigned.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [unassigned[i], unassigned[j]] = [unassigned[j], unassigned[i]];
    }

    // Round-robin assignment across rooms
    unassigned.forEach((sel, i) => {
        const roomIndex = i % breakoutRooms.length;
        sel.value = breakoutRooms[roomIndex].id;
    });

    rc.userLog(
        'info',
        `${unassigned.length} participant(s) auto-assigned to ${breakoutRooms.length} room(s)`,
        'top-end',
        3000
    );
}

async function endAllBreakoutSessions() {
    if (!rc || !isPresenter) return;

    const breakoutInfo = await getBreakoutRoomsInfo();
    const totalPeers = breakoutInfo.reduce((sum, r) => sum + r.peers, 0);

    if (totalPeers === 0) {
        breakoutRooms = [];
        refreshBreakoutPanel();
        return rc.userLog('info', 'All breakout rooms cleared', 'top-end', 3000);
    }

    const confirmed = await Swal.fire({
        background: swalBackground,
        position: 'center',
        title: 'End All Breakout Sessions?',
        html: renderRoomTemplate('popupBreakoutEndTemplate', {
            text: {
                participantCount: String(totalPeers),
                participantLabel: `participant${totalPeers !== 1 ? 's' : ''}`,
            },
        }),
        ...swalDestructiveOptions(),
        confirmButtonText: '<i class="fas fa-door-open"></i> End All',
        cancelButtonText: 'Cancel',
        customClass: {
            popup: 'breakout-swal breakout-swal--end',
            htmlContainer: 'breakout-swal-html',
            confirmButton: 'breakout-swal-confirm breakout-swal-confirm--end swal-destructive',
            cancelButton: 'breakout-swal-deny',
        },
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    });

    if (!confirmed.isConfirmed) return;

    const countdownEl = document.getElementById('breakoutEndCountdown');
    const countdown = countdownEl ? parseInt(countdownEl.value) : 0;

    if (countdown > 0) {
        rc.socket.emit('breakoutRoomCountdown', {
            peer_name: peer_name,
            peer_uuid: peer_uuid,
            mainRoom: room_id,
            countdown: countdown,
        });
        rc.userLog('info', `Breakout sessions ending in ${countdown} seconds...`, 'top-end', 3000);
    } else {
        rc.socket.emit('breakoutRoomEnd', {
            peer_name: peer_name,
            peer_uuid: peer_uuid,
            mainRoom: room_id,
        });
        rc.userLog('info', 'Ending all breakout sessions...', 'top-end', 3000);
    }

    setTimeout(
        () => {
            breakoutRooms = [];
            refreshBreakoutPanel();
        },
        (countdown + 3) * 1000
    );
}

function validateBreakoutDuration(input) {
    if (!input || input.toLowerCase() === 'unlimited') return 'unlimited';
    const total = parseDurationToSeconds(input);
    if (total === 0) {
        const match = input.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
        if (!match) {
            rc.userLog('warning', 'Invalid duration format. Use the time picker or set unlimited', 'top-end', 4000);
            return null;
        }
        const minutes = parseInt(match[2], 10);
        const seconds = parseInt(match[3], 10);
        if (minutes > 59 || seconds > 59) {
            rc.userLog('warning', 'Invalid duration. Minutes and seconds must be 0-59', 'top-end', 4000);
            return null;
        }
        rc.userLog('warning', 'Duration must be greater than 0', 'top-end', 4000);
        return null;
    }
    return input;
}

let breakoutTimerInterval = null;

function checkBreakoutTimer() {
    const duration = getQueryParam('duration');
    if (!duration || duration === 'unlimited') return;

    const seconds = parseDurationToSeconds(duration);
    if (seconds <= 0) return;

    startBreakoutCountdown(seconds, { warn: false });
}

function startBreakoutEndCountdown(seconds) {
    if (!rc || seconds <= 0) return;
    startBreakoutCountdown(seconds, { warn: true });
}

function startBreakoutCountdown(seconds, { warn = false } = {}) {
    if (breakoutTimerInterval) {
        clearInterval(breakoutTimerInterval);
        breakoutTimerInterval = null;
    }

    let remaining = seconds;

    const timerEl = getId('breakoutTimer');
    const displayEl = getId('breakoutTimerDisplay');
    if (!timerEl || !displayEl) return;

    timerEl.classList.remove('hidden');
    if (warn) timerEl.parentElement.classList.add('breakout-timer-warning');
    updateTimerDisplay(displayEl, remaining);

    if (warn && rc) {
        rc.userLog('warning', `Breakout session closing in ${remaining} seconds`, 'top-end', 5000);
    }

    breakoutTimerInterval = setInterval(() => {
        remaining--;
        updateTimerDisplay(displayEl, remaining);

        if (warn) {
            if ((remaining === 30 || remaining === 10 || remaining === 5) && rc) {
                rc.userLog('warning', `Returning to main room in ${remaining} seconds`, 'top-end', 3000);
                sound('notify');
            }
        } else {
            if (remaining <= 30 && remaining > 0 && remaining % 10 === 0 && rc) {
                rc.userLog('warning', `Breakout session ends in ${remaining} seconds`, 'top-end', 3000);
            }
        }

        if (remaining <= 0) {
            clearInterval(breakoutTimerInterval);
            breakoutTimerInterval = null;
            if (rc) rc.userLog('info', 'Breakout session ended. Returning to main room...', 'top-end', 4000);
            setTimeout(() => returnToMainRoom(), 2000);
        }
    }, 1000);
}

function updateTimerDisplay(el, seconds) {
    const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
    const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
    const s = String(seconds % 60).padStart(2, '0');
    el.textContent = `${h}:${m}:${s}`;
    if (seconds <= 30) {
        el.parentElement.classList.add('breakout-timer-warning');
    }
}

// ####################################################
// EXIT MENU
// ####################################################

function toggleExitMenu() {
    if (!exitMenu) return leaveRoom();
    // Only presenters with other participants need the end-for-all choice.
    if (!isPresenter || participantsCount <= 1) {
        setExitMenuOpen(false);
        return leaveRoom();
    }
    if (exitLeaveAllBtn) show(exitLeaveAllBtn);
    setExitMenuOpen(exitMenu.classList.contains('hidden'));
}

function setExitMenuOpen(isOpen) {
    if (!exitMenu) return;
    isOpen ? show(exitMenu) : hide(exitMenu);
    exitButton?.setAttribute('aria-expanded', String(isOpen));
}

function handleExitLeave() {
    setExitMenuOpen(false);
    leaveRoom();
}

function handleExitLeaveForAll() {
    setExitMenuOpen(false);
    Swal.fire({
        background: swalBackground,
        position: 'center',
        imageUrl: image.users,
        title: 'End meeting for everyone?',
        text: 'All participants will be disconnected. The reason, if any, will be shown to them.',
        input: 'text',
        inputPlaceholder: 'Reason (optional)',
        inputAttributes: { maxlength: 200 },
        ...swalDestructiveOptions(),
        confirmButtonText: 'End for everyone',
        cancelButtonText: 'Cancel',
        showClass: { popup: 'animate__animated animate__fadeInDown' },
        hideClass: { popup: 'animate__animated animate__fadeOutUp' },
    }).then((result) => {
        if (!result.isConfirmed) return;
        const reason = typeof result.value === 'string' ? result.value.trim() : '';
        return leaveRoom(false, true, reason);
    });
}

function handleExitMenuOutsideClick(e) {
    if (!exitDropdown || !exitMenu) return;
    if (exitMenu.classList.contains('hidden')) return;
    if (!exitDropdown.contains(e.target)) setExitMenuOpen(false);
}

function setupExitMenuHover() {
    if (!exitDropdown || !exitMenu) return;
    exitDropdown.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || exitMenu.classList.contains('hidden')) return;
        setExitMenuOpen(false);
        exitButton.focus();
    });
    if (!isDesktopDevice) return;
    let closeTimeout;
    const cancelClose = () => {
        if (!closeTimeout) return;
        clearTimeout(closeTimeout);
        closeTimeout = null;
    };
    const scheduleClose = () => {
        cancelClose();
        closeTimeout = setTimeout(() => setExitMenuOpen(false), 400);
    };
    exitDropdown.addEventListener('mouseenter', () => {
        if (!isPresenter || participantsCount <= 1) return;
        cancelClose();
        if (exitLeaveAllBtn) show(exitLeaveAllBtn);
        setExitMenuOpen(true);
    });
    exitDropdown.addEventListener('mouseleave', scheduleClose);
}
