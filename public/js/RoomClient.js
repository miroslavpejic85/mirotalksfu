'use strict';

/**
 * MiroTalk SFU - Client component
 *
 * @link    GitHub: https://github.com/miroslavpejic85/mirotalksfu
 * @link    Official Live demo: https://sfu.mirotalk.com
 * @license Open source: AGPLv3 | Commercial/closed source (official channel): https://docs.mirotalk.com/sites/sfu/
 * @author  Miroslav Pejic - miroslav.pejic.85@gmail.com
 * @version 3.2.30
 *
 */

const cfg = {
    useAvatarSvg: true,
};

// Gravatar URL -> initials avatar, used when the email has no Gravatar (see genGravatar)
const gravatarFallbacks = new Map();

const PANEL_SLIDE_OUT_MS = 200; // keep in sync with .panel-slide-out in Room.css

// Features the moderator can leave to the presenters only, with their rule. Files have their own check
const guestFeatureRules = Object.freeze({
    screen: 'screen_cant_share',
    chat: 'chat_cant_use',
    media: 'media_cant_sharing',
    polls: 'polls_cant_use',
    whiteboard: 'whiteboard_cant_use',
    editor: 'editor_cant_use',
    snapshot: 'snapshot_cant_take',
    reactions: 'reactions_cant_send',
    hand: 'hand_cant_raise',
    transcription: 'transcription_cant_use',
});

// Same bounds as the server (app/src/RoomPolls.js LIMITS)
const POLL_LIMITS = Object.freeze({
    MAX_POLLS_PER_ROOM: 20,
    MAX_OPTIONS: 10,
    MAX_QUESTION_LENGTH: 300,
    MAX_OPTION_LENGTH: 120,
});

// Lazily installed on the first Gravatar URL, so loading this file has no side effects on document
function installGravatarFallback() {
    if (installGravatarFallback.done) return;
    installGravatarFallback.done = true;
    document.addEventListener(
        'error',
        (e) => {
            const img = e.target;
            if (!(img instanceof HTMLImageElement)) return;
            const fallback = gravatarFallbacks.get(img.src);
            if (fallback) img.src = fallback;
        },
        true
    );
}

const html = {
    newline: '\n', //'<br />',
    hideMeOn: 'fas fa-user-slash',
    hideMeOff: 'fas fa-user',
    audioOn: 'fas fa-microphone',
    audioOff: 'fas fa-microphone-slash',
    videoOn: 'fas fa-video',
    videoOff: 'fas fa-video-slash',
    userName: 'username notranslate fadein',
    userHand: 'fas fa-hand-paper user-hand pulsate',
    pip: 'fas fa-images',
    fullScreen: 'fas fa-expand',
    fullScreenOn: 'fas fa-compress-alt',
    fullScreenOff: 'fas fa-expand-alt',
    snapshot: 'fas fa-camera-retro',
    sendFile: 'fas fa-upload',
    sendMsg: 'fas fa-paper-plane',
    sendVideo: 'fab fa-youtube',
    geolocation: 'fas fa-location-dot',
    remoteControl: 'fas fa-computer-mouse',
    ban: 'fas fa-ban',
    kickOut: 'fas fa-times',
    presenterRole: 'fa-solid fa-user-shield',
    presenterRoleRemove: 'fa-solid fa-user-shield',
    ghost: 'fas fa-ghost',
    undo: 'fas fa-undo',
    bg: 'fas fa-circle-half-stroke',
    pin: 'fas fa-map-pin',
    videoPrivacy: 'far fa-circle',
    expand: 'fas fa-ellipsis-vertical',
    hideALL: 'fas fa-eye',
    hideFromGrid: 'fas fa-eye-slash',
    mirror: 'fas fa-arrow-right-arrow-left',
    draw: 'fas fa-pencil-alt',
    camLayout: 'fas fa-clone',
    text: 'fas fa-font',
    close: 'fas fa-times',
    stop: 'fas fa-circle-stop',
    share: 'fas fa-share-alt',
    robot: 'fas fa-robot',
    volume: 'fas fa-volume-mute',
};

const icons = {
    room: '<i class="fas fa-home"></i>',
    chat: '<i class="fas fa-comments"></i>',
    user: '<i class="fas fa-user"></i>',
    transcript: '<i class="fas fa-closed-captioning"></i>',
    speech: '<i class="fas fa-volume-high"></i>',
    speechStop: '<i class="fas fa-circle-stop"></i>',
    share: '<i class="fas fa-share-alt"></i>',
    ptt: '<i class="fa-solid fa-hand-pointer"></i>',
    lobby: '<i class="fas fa-shield-halved"></i>',
    lock: '<i class="fa-solid fa-lock"></i>',
    unlock: '<i class="fa-solid fa-lock-open"></i>',
    pitchBar: '<i class="fas fa-microphone-lines"></i>',
    speakingHighlight: '<i class="fas fa-user-check"></i>',
    mirror: '<i class="fas fa-arrow-right-arrow-left"></i>',
    sounds: '<i class="fas fa-music"></i>',
    fileSend: '<i class="fa-solid fa-file-export"></i>',
    fileReceive: '<i class="fa-solid fa-file-import"></i>',
    recording: '<i class="fas fa-record-vinyl"></i>',
    moderator: '<i class="fas fa-user-shield"></i>',
    broadcaster: '<i class="fa-solid fa-wifi"></i>',
    codecs: '<i class="fa-solid fa-film"></i>',
    theme: '<i class="fas fa-fill-drip"></i>',
    recSync: '<i class="fa-solid fa-cloud-arrow-up"></i>',
    refresh: '<i class="fas fa-rotate"></i>',
    editor: '<i class="fas fa-pen-to-square"></i>',
    up: '<i class="fas fa-chevron-up"></i>',
    down: '<i class="fas fa-chevron-down"></i>',
    infoBrowser: '<i class="fa-solid fa-globe"></i>',
    infoCpu: '<i class="fa-solid fa-microchip"></i>',
    infoDevice: '<i class="fa-solid fa-laptop"></i>',
    infoEngine: '<i class="fa-solid fa-gear"></i>',
    infoOs: '<i class="fa-solid fa-layer-group"></i>',
    infoDefault: '<i class="fa-solid fa-circle-info"></i>',
    signIn: '<i class="fas fa-sign-in-alt"></i>',
    clock: '<i class="fas fa-clock"></i>',
    infinity: '<i class="fas fa-infinity"></i>',
    arrowRight: '<i class="fas fa-arrow-right"></i>',
    paste: '<i class="fas fa-paste"></i>',
    smile: '<i class="fas fa-face-smile"></i>',
    trash: '<i class="fas fa-trash"></i>',
    pen: '<i class="fas fa-pen"></i>',
    youtube: '<i class="fab fa-youtube"></i>',
    times: '<i class="fas fa-times"></i>',
    robot: '<i class="fas fa-robot"></i>',
};

const image = {
    about: '../images/mirotalk-logo.gif',
    avatar: '../images/mirotalksfu-logo.png',
    audio: '../images/audio.gif',
    noiseSuppression: '../images/noise-suppression.svg',
    rec: '../images/rec.png',
    recording: '../images/recording.png',
    delete: '../images/delete.png',
    locked: '../images/locked.png',
    mute: '../images/mute.png',
    hide: '../images/hide.png',
    stop: '../images/stop.png',
    unmute: '../images/unmute.png',
    unhide: '../images/unhide.png',
    start: '../images/start.png',
    users: '../images/participants.png',
    user: '../images/participant.png',
    username: '../images/user.png',
    videoShare: '../images/video-share.png',
    message: '../images/message.png',
    share: '../images/share.png',
    exit: '../images/exit.png',
    feedback: '../images/feedback.png',
    lobby: '../images/lobby.png',
    email: '../images/email.png',
    chatgpt: '../images/chatgpt.png',
    deepSeek: '../images/deepSeek.png',
    all: '../images/all.png',
    forbidden: '../images/forbidden.png',
    banned: '../images/banned.svg',
    broadcasting: '../images/broadcasting.png',
    geolocation: '../images/geolocation.png',
    network: '../images/network.gif',
    rtmp: '../images/rtmp.png',
    save: '../images/save.png',
    transcription: '../images/transcription.png',
    back: '../images/back.png',
    blur: '../images/blur.png',
    blurLow: '../images/blur-low.png',
    blurHigh: '../images/blur-high.png',
    transparentBg: '../images/transparentBg.png',
    link: '../images/link.png',
    upload: '../images/upload.png',
    virtualBackground: {
        one: '../images/virtual-background/default/background-1.jpg',
        two: '../images/virtual-background/default/background-2.webp',
        three: '../images/virtual-background/default/background-3.jpg',
        four: '../images/virtual-background/default/background-4.jpg',
        five: '../images/virtual-background/default/background-5.jpg',
        six: '../images/virtual-background/default/background-6.jpg',
        seven: '../images/virtual-background/default/background-7.jpg',
        eight: '../images/virtual-background/default/background-8.jpg',
        nine: '../images/virtual-background/default/background-9.jpg',
        ten: '../images/virtual-background/default/background-10.jpg',
        eleven: '../images/virtual-background/default/background-11.gif',
    },
};

const mediaType = {
    audio: 'audioType',
    audioTab: 'audioTab',
    video: 'videoType',
    camera: 'cameraType',
    screen: 'screenType',
    speaker: 'speakerType',
};

const _EVENTS = {
    openRoom: 'openRoom',
    exitRoom: 'exitRoom',
    startRec: 'startRec',
    pauseRec: 'pauseRec',
    resumeRec: 'resumeRec',
    stopRec: 'stopRec',
    raiseHand: 'raiseHand',
    lowerHand: 'lowerHand',
    startVideo: 'startVideo',
    pauseVideo: 'pauseVideo',
    resumeVideo: 'resumeVideo',
    stopVideo: 'stopVideo',
    startAudio: 'startAudio',
    pauseAudio: 'pauseAudio',
    resumeAudio: 'resumeAudio',
    stopAudio: 'stopAudio',
    startScreen: 'startScreen',
    pauseScreen: 'pauseScreen',
    resumeScreen: 'resumeScreen',
    stopScreen: 'stopScreen',
    roomLock: 'roomLock',
    lobbyOn: 'lobbyOn',
    lobbyOff: 'lobbyOff',
    joinLockOn: 'joinLockOn',
    joinLockOff: 'joinLockOff',
    roomUnlock: 'roomUnlock',
    hostOnlyRecordingOn: 'hostOnlyRecordingOn',
    hostOnlyRecordingOff: 'hostOnlyRecordingOff',
    startRTMP: 'startRTMP',
    stopRTMP: 'stopRTMP',
    endRTMP: 'endRTMP',
    startRTMPfromURL: 'startRTMPfromURL',
    stopRTMPfromURL: 'stopRTMPfromURL',
    endRTMPfromURL: 'endRTMPfromURL',
};

// Enums
const enums = {
    recording: {
        started: 'Started conference recording',
        start: 'Start conference recording',
        stop: 'Stop conference recording',
        serverStart: 'Server recording started',
        serverActive: 'Server recording in progress',
        serverStop: 'Server recording stopped',
    },
    //...
};

// LiveAvatar config
const VideoAI = {
    enabled: true,
    active: false,
    provider: 'liveavatar',
    providers: {
        available: {
            liveavatar: true,
            anam: false,
        },
        defaultProvider: 'liveavatar',
    },
    info: {},
    avatarId: null,
    avatarName: '',
    avatarModel: null,
    avatarVoice: null,
    quality: 'medium',
    sessionToken: null,
    livekitRoom: null,
    anamClient: null,
    anamSessionId: null,
    sessionTimeLimit: 0,
    sessionCountdown: null,
    avatarProducers: [],
    shareToRoom: false,
    useChatGPT: true,
    mediaParticipantIdentity: null,
    muteAvatarAudio: false,
};

// Recording
let recordedBlobs = [];

class RoomClient {
    constructor(
        localAudioEl,
        remoteAudioEl,
        videoMediaContainer,
        videoPinMediaContainer,
        mediasoupClient,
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
        successCallback
    ) {
        this.room_id = room_id;
        this.peer_id = socket.id;
        this.peer_name = peer_name;
        this.peer_uuid = peer_uuid;
        this.peer_info = peer_info;
        this.peer_avatar = peer_info.peer_avatar;

        // Device type
        this.isDesktopDevice = peer_info.is_desktop_device;
        this.isMobileDevice = peer_info.is_mobile_device;
        this.isMobileSafari = this.isMobileDevice && peer_info.browser_name.toLowerCase().includes('safari');
        // UAParser: every iOS/iPadOS browser is WebKit, and an iPad in desktop mode is still detected as iPad
        this.isIOSDevice = peer_info.os_name === 'iOS' || !!peer_info.is_ipad_pro_device;
        this.isMicReleasedOnMute = false;

        this.pendingSinkId = null; // store desired sink id until next user gesture

        // Remote <audio> elements whose playback was blocked by the browser autoplay policy (e.g. Safari)
        this.blockedAudioElements = new Set();
        this.audioUnlockPrompt = null;
        this.audioUnlockListening = false;
        this.onAudioUnlockGesture = () => this.unlockBlockedAudio();
        this.onAudioVisibilityChange = () => {
            if (!document.hidden) this.resumeInterruptedAudio();
        };
        document.addEventListener('visibilitychange', this.onAudioVisibilityChange);

        this.localAudioEl = localAudioEl;
        this.remoteAudioEl = remoteAudioEl;
        this.videoMediaContainer = videoMediaContainer;
        this.videoPinMediaContainer = videoPinMediaContainer;
        this.mediasoupClient = mediasoupClient;

        // Handle Socket
        this.socket = socket;
        this.reconnectAlert = null;
        this.reconnectBanner = null;
        this.reconnectBannerHideTimer = null;
        this.maxReconnectAttempts = Number(this.socket?.io?.opts?.reconnectionAttempts) || 10;
        this.reconnectInterval = Number(this.socket?.io?.opts?.reconnectionDelay) || 3000;
        this.maxReconnectInterval = Number(this.socket?.io?.opts?.reconnectionDelayMax) || 15000;
        this.serverAwayShown = false;
        this.serverRestarting = false; // Set when the server announces a planned shutdown (e.g. update/redeploy)
        this.serverRestartReconnectAttempts = 120; // ~30 min at the 15s max backoff
        this.reloadPending = false; // Set once the socket is back and the page is about to reload
        this.reconnectMediaState = null; // Audio/video/screen state captured when the connection was lost
        this.reconnectFileShare = null; // File shared from the device when the connection was lost
        this.silentReconnect = false; // If true, no popup will be shown on reconnect
        this.resumePending = false; // Connection lost: the server keeps my place in the room for a short time
        this.mediaPathStale = false; // The device changed network: the media needs a new path
        this.checkingConnection = false;
        this.networkChangeTimer = null;

        this.cacheReconnectBannerElements();

        // Handle ICE
        this.iceRestarting = false;
        this.iceProducerRestarting = false;
        this.iceConsumerRestarting = false;

        // RTMP selected file name
        this.selectedRtmpFilename = '';

        // Moderator
        this._moderator = {
            video_start_privacy: false,
            audio_start_muted: false,
            video_start_hidden: false,
            noise_suppression_start_off: false,
            audio_cant_unmute: false,
            video_cant_unhide: false,
            screen_cant_share: false,
            screen_annotations_cant_draw: false,
            chat_cant_privately: false,
            chat_cant_publicly: false,
            chat_cant_save: false,
            files_cant_share: false,
            editor_cant_save: false,
            whiteboard_cant_save: false,
            media_cant_sharing: false,
            media_cant_control: false,
            polls_cant_create: false,
            chat_cant_use: false,
            polls_cant_use: false,
            whiteboard_cant_use: false,
            editor_cant_use: false,
            snapshot_cant_take: false,
            reactions_cant_send: false,
            hand_cant_raise: false,
            transcription_cant_use: false,
        };

        // Rules locked by the server owner (POLICY_*), they win over the moderator
        this.featurePolicy = { rules: {}, recording: 'host' };

        // Who can use the AI assistants, as decided by the server for this peer
        this.aiAccess = {
            chatGPT: { mode: 'everyone', canUse: true, canManage: false },
            deepSeek: { mode: 'everyone', canUse: true, canManage: false },
        };

        // Chat messages
        this.chatMessageLengthCheck = false;
        this.chatMessageLength = 4000; // chars
        this.chatMessageTimeLast = 0;
        this.chatMessageTimeBetween = 1000; // ms
        this.chatMessageNotifyDelay = 10000; // ms
        this.chatMessageSpamCount = 0;
        this.chatMessageSpamCountToBan = 10;
        this.chatPeerId = 'all';
        this.chatPeerName = 'all';
        this.chatPeerAvatar = '';
        this.chatDrafts = new Map(); // unsent text of the other conversations
        this.chatDraftPeerId = 'all'; // conversation the text in the message box belongs to
        this.chatParticipants = new Map(); // people in the last participants list, who joined later included
        this.unreadMessageCounts = {};
        this.privateNoticeShown = null; // senders in the notice on screen
        this.privateNoticeWaiting = new Map(); // senders for the next one
        this.chatMessageRaw = new Map(); // msg_id -> original text of my own messages (for editing)
        this.chatRecipientsCount = 0; // other participants able to read the chat (no lobby, no virtual peers)
        this.waitingMessages = new WaitingMessages(this.room_id, filterXSS(this.peer_name));
        this.chatOnVideo = new ChatOnVideo(({ id, name, avatar }) => this.openPrivateChat(id, name, avatar));
        this.waitingMessagesReceived = Promise.resolve();

        // Chat typing indicator
        this.chatTypingIndicator = typeof BUTTONS !== 'undefined' ? BUTTONS.chat?.chatTyping !== false : true;
        this.chatTime12h = typeof BUTTONS !== 'undefined' && BUTTONS.chat?.chatTimeFormat === '12h';
        this.chatTypingEmitInterval = 2000; // ms
        this.chatTypingIdleTimeout = 3000; // ms
        this.chatTypingExpire = 5000; // ms
        this.chatTypingActive = false;
        this.chatTypingTo = null;
        this.chatTypingLastEmit = 0;
        this.chatTypingStopTimer = null;
        this.chatTypingPeers = new Map();
        this.videoAIContainer = null;
        this.videoAIElement = null;
        this.videoAIRecognitionPersistent = false;

        this.dominantSpeaker = false;
        this.isAudioAllowed = isAudioAllowed;
        this.isVideoAllowed = isVideoAllowed;
        this.isScreenAllowed = isScreenAllowed;
        this.joinRoomWithScreen = joinRoomWithScreen;
        this.producerTransport = null;
        this.consumerTransport = null;
        this.device = null;

        // DataChannel chat
        this.chatDataProducer = null;
        this.chatDataConsumers = new Map();
        this.chatDataConsumersPending = new Set(); // `${transportId}:${dataProducerId}` consume requests in flight
        this.iceRestartingTransports = new WeakSet();
        this.useDataChannel = true; // prefer DataChannel for chat

        this.isScreenShareSupported =
            navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia ? true : false;

        this.isMySettingsOpen = false;
        this.networkStats = new NetworkStats({
            getId: (id) => this.getId(id),
            isActive: () => {
                const tabNetwork = this.getId('tabNetwork');
                return this.isMySettingsOpen && tabNetwork && tabNetwork.style.display === 'block';
            },
            getTransports: () => ({
                producerTransport: this.producerTransport,
                consumerTransport: this.consumerTransport,
            }),
        });

        this._isConnected = false;
        this.isVideoBarDropDownOpen = false;
        this.isDocumentOnFullScreen = false;
        this.isVideoOnFullScreen = false;
        this.isVideoFullScreenSupported = this.isFullScreenSupported();
        this.isVideoPictureInPictureSupported = document.pictureInPictureEnabled;
        this.isZoomCenterMode = false;
        this.isChatOpen = false;
        this.isChatEmojiOpen = false;
        this.isChatEmojiLocked = false;
        this.isChatGifOpen = false;
        this.gifSearch = null; // KLIPY client config from joinRoom
        this.chatGifSearch = null; // GifSearch instance
        this.roomGifSearch = null; // GifSearch instance for the Room Reactions GIF tab
        this.chatTranslation = null; // chat translation config (capability flag, limits, languages)
        this.chatTranslateLang = ''; // language picked for my outgoing messages ('' = off)
        this.isChatTranslating = false;
        this.isChatTranslateOpen = false;
        this.isPollOpen = false;
        this.isPollPinned = false;
        this.isPollMaximized = false;
        // Room quizzes (Quiz tab of the polls panel, state kept by the server)
        this.roomQuizzes = null;
        this.pollActiveTab = 'polls'; // 'polls' | 'quiz'
        this.isEditorOpen = false;
        this.isEditorKeptClosed = false; // others wrote in it while the whiteboard was in use: closed, but with text to share
        this.isEditorLocked = false;
        this.isEditorPinned = false; // pinned into the video layout; editorHome restores it
        this.editorHome = null;
        this.isEditorPrivate = false;
        this.collabEditorDelta = null;
        this._privatePersistTimer = null;
        this.isBreakoutPinned = false;
        this.isBreakoutMaximized = false;
        this.isSpeechSynthesisSupported = isSpeechSynthesisSupported;
        this.isParticipantsOpen = false;
        this.isChatOpenedByParticipantsBtn = false;
        this.isChatPickedFromList = false; // the open conversation was picked in the participants list
        this.isChatBackBtnToList = false;
        this.speechInMessages = false;
        this.speechUtterances = new Map(); // queued TTS => id of the chat text being read, the mic stays silenced while not empty
        this.speechWatchdog = null;
        this.showChatOnMessage = true;
        this.isChatBgTransparent = false;
        this.isVideoPinned = false;
        this.isApplyingParticipantViewMode = false;
        this.isPinSoundMuted = false;
        this.participantViewRestoreTimer = null;
        this.autoPinnedSelfId = null; // my own tile, on the stage only because nobody else was there
        this.isFollowMeActive = false;
        this.isChatPinned = false;
        this.autoUnpinnedPanel = null; // panel switched to full size because the window got too narrow
        this.sidePanelsBehind = []; // panels replaced in the side panel, the last one comes back first
        this.isSwappingSidePanel = false;
        this.isRestoringSidePanel = false;
        this.chatSlideOutTimer = null;
        this.isChatMaximized = false;
        this.isToggleUnreadMsg = false;
        this.isToggleRaiseHand = false;
        this.roomEmojiBurstState = {
            startedAt: 0,
            anchorX: 0,
            anchorY: 0,
            count: 0,
        };
        this.pinnedVideoPlayerId = null;
        this.parkedStagePanel = null; // whiteboard or editor hidden while the other one is on the stage
        this.camVideo = false;
        this.videoQualitySelectedIndex = 0;

        this.pollSelectedOptions = {};
        this.pollsCount = 0;
        this.chatGPTContext = [];
        this.deepSeekContext = [];
        this.chatGPTEnabled = false;
        this.chatGPTTimeout = 120000;
        this.deepSeekTimeout = 120000;
        this.chatMessages = [];
        this.chatStore = null; // copy of chatMessages in this tab, restored after a page reload
        this.leftMsgAvatar = null;
        this.rightMsgAvatar = null;

        this.localVideoElement = null;
        this.localVideoStream = null;
        // Camera track feeding the video effects engine while the producer sends the processed track
        this.videoEffectsSourceTrack = null;
        // Camera track feeding the virtual background while the producer sends the processed track
        this.videoBackgroundSourceTrack = null;
        this.videoEffectsQueue = Promise.resolve();
        this.localAudioStream = null;
        this.localScreenStream = null;
        this.localFileShare = null;
        this.whipIngestEnabled = false;
        this.ipCameraEnabled = false;

        // Room Password
        this.RoomIsLocked = false;
        this.RoomPassword = false;
        this.RoomPasswordValid = false;

        // Room Lobby
        this.RoomIsLobby = false;
        this.RoomLobbyAccepted = false;
        this.lobbyPears = {};

        this.transcription = transcription;

        // RTMP Streamer
        this.rtmpFileStreamer = false;
        this.rtmpUrltSreamer = false;

        // File transfer settings
        this.fileToSend = null;
        this.fileReader = null;
        this.receiveBuffer = [];
        this.receivedSize = 0;
        this.incomingFileInfo = null;
        this.incomingFileData = null;
        this.sendInProgress = false;
        this.receiveInProgress = false;
        this.fileSharingInput = '*';
        this.chunkSize = 1024 * 16; // 16kb/s

        // Recording
        this._isRecording = false;
        this._recStartTs = null;
        this.mediaRecorder = null;
        this._recordingSave = null;
        this._forcedExitPending = false;
        this.audioRecorder = null;
        this._serverRecording = null; // pure server-side recording state of the room
        this.screenAudioRecorder = null; // mixes participant audio with system/tab audio
        this.recScreenStream = null;
        this.recScreenAudioTracks = []; // raw system/tab audio tracks to stop on recording end
        this.recording = {
            recSyncServerRecording: false,
            recSyncServerToS3: false,
            recSyncServerEndpoint: '',
        };
        this.recSyncTime = 4000; // 4 sec
        this.recSyncChunkSize = 1000000; // 1MB
        this.recUploadToken = ''; // Per-recording token authorizing /recSync* uploads of recServerFileName
        this.rtmpStreamToken = ''; // Per-session token authorizing the /rtmp streamer page (issued on join)
        this.sessionId = ''; // Server-side unique conference-instance ID (issued on join)

        // Encodings
        // Opt-in RTP header extensions (mediasoup-client 3.23.0+), currently honored only by Chrome.
        // Example: { 'http://www.webrtc.org/experiments/rtp-hdrext/abs-capture-time': true }
        this.forcedRtpExtensions = null;
        this.preferLocalCodecsOrder = false; // Prefer local codecs order
        this.forceVP8 = false; // Force VP8 codec for webcam and screen sharing
        this.forceVP9 = false; // Force VP9 codec for webcam and screen sharing
        this.forceH264 = false; // Force H264 codec for webcam and screen sharing
        this.forceAV1 = false; // Force AV1 codec for webcam and screen sharing
        this.enableWebcamLayers = true; // Enable simulcast or SVC for webcam
        this.enableSharingLayers = true; // Enable simulcast or SVC for screen sharing
        this.numSimulcastStreamsWebcam = 3; // Number of streams for simulcast in webcam
        this.numSimulcastStreamsSharing = 1; // Number of streams for simulcast in screen sharing
        this.webcamScalabilityMode = 'L3T3'; // Scalability Mode for webcam | 'L1T3' for VP8/H264 (in each simulcast encoding), 'L3T3_KEY' for VP9
        this.sharingScalabilityMode = 'L1T3'; // Scalability Mode for screen sharing | 'L1T3' for VP8/H264 (in each simulcast encoding), 'L3T3' for VP9

        // Mobile webcam profile: phones that encode 720p30 x3 simulcast layers while decoding remote
        // videos get CPU/thermal throttled and saturate their uplink, causing remote audio drops and frozen video.
        // Camera defaults when Quality/FPS are "Default"/"Maximum" come from the server (config.media.conference)
        const profile = typeof conferenceProfile !== 'undefined' ? conferenceProfile : null;
        this.defaultVideoQuality = profile?.videoResolution || (this.isMobileDevice ? 'vga' : 'hd');
        this.defaultVideoFps = profile?.videoFps || (this.isMobileDevice ? 20 : 30);
        this.opusDtx = profile ? profile.opusDtx : !this.isMobileDevice;
        this.opusStereo = profile?.opusStereo ?? true;
        this.opusFec = profile?.opusFec ?? true;
        this.opusMaxAverageBitrate = profile?.opusMaxAverageBitrate || 0;
        this.numSimulcastStreamsWebcamMobile = 2; // Number of streams for simulcast in webcam on mobile
        this.mobileWebcamMaxBitrate = 700000; // Top layer max bitrate on mobile (SD)
        this.mobileWebcamMaxBitrateHD = 1500000; // Top layer max bitrate on mobile when HD or higher is selected
        this.mobileWebcamLowMaxBitrate = 150000; // Low layer max bitrate on mobile

        this.myVideoEl = null;
        this.myAudioEl = null;
        this.showPeerInfo = false; // on peerName mouse hover show additional info

        // Noise Suppression
        this.RNNoiseProcessor = null;
        this.noiseSuppressionRequest = 0;
        this.microphoneRequest = 0;
        this.isRNNoiseSupported = true; // Will be set to false if AudioWorklet/WASM not available

        this.videoProducerId = null;
        this.screenProducerId = null;
        this.audioProducerId = null;
        this.audioConsumers = new Map();

        this.masterOutputVolume = 1; // 0..1 master speaker volume, multiplied with each per-peer volume

        this.peers = new Map();
        this.consumers = new Map();
        this.consumersProducer = new Map(); // producer_id -> consumer_id (reconcile/dedup)
        this.consumingProducers = new Set(); // producer_ids with an in-flight consume() (dedup)
        this.resumedConsumers = new Set(); // consumer_ids confirmed resumed (skip redundant reconcile)
        this.producers = new Map();
        this.producerLabel = new Map();
        this.eventListeners = new Map();
        this.consumerReconcileInterval = null;
        this.consumerReconcileInProgress = false;

        // Pause remote videos that aren't visible and receive only the layer each tile needs
        this.videoVisibility =
            profile?.pauseHiddenVideo !== false && typeof VideoVisibility !== 'undefined'
                ? new VideoVisibility({
                      send: (consumer_id, { visible, quality }) =>
                          this.socket.request('setConsumerView', { consumer_id, visible, quality }, 10000),
                      isForcedVisible: (element) => this.isVideoTileForcedVisible(element),
                  })
                : null;
        if (this.videoVisibility) {
            ['enterpictureinpicture', 'leavepictureinpicture'].forEach((event) =>
                document.addEventListener(event, () => this.videoVisibility.refresh(), true)
            );
        }

        this.debug = false;
        this.debug ? window.localStorage.setItem('debug', 'mediasoup*') : window.localStorage.removeItem('debug');

        // TEST PURPOSES
        this.test = {
            device: {
                enabled: false,
                handlerName: 'Chrome111', // |Chrome74|Firefox120|Safari12|ReactNative106|
            },
        };

        console.log('06 ----> Load MediaSoup Client v', mediasoupClient.version);
        console.log('06.1 ----> PEER_ID', this.peer_id);

        Object.keys(_EVENTS).forEach((evt) => {
            this.eventListeners.set(evt, []);
        });

        this.socket.request = function request(type, data = {}, timeout = 20000) {
            return new Promise((resolve, reject) => {
                let settled = false;
                const finish = (fn, arg) => {
                    if (settled) return;
                    settled = true;
                    fn(arg);
                };
                const handleResponse = (response) => {
                    if (response && response.error) {
                        if (response.code || typeof response.error === 'object') {
                            const error = new Error(
                                typeof response.error === 'string'
                                    ? response.error
                                    : response.error.message || 'Request failed'
                            );
                            error.code = response.code || response.error.code;
                            error.retryable = response.retryable ?? response.error.retryable;
                            finish(reject, error);
                        } else {
                            finish(reject, response.error);
                        }
                    } else {
                        finish(resolve, response);
                    }
                };
                if (!(timeout > 0)) return socket.emit(type, data, handleResponse);
                // Fails also when the connection is lost. A request given up while offline is not sent later
                socket.timeout(timeout).emit(type, data, (error, response) => {
                    if (!error) return handleResponse(response);
                    const reason = socket.connected ? `timed out after ${timeout}ms` : 'failed, connection lost';
                    finish(reject, new Error(`Request '${type}' ${reason}`));
                });
            });
        };

        this.socket.requestWithRetry = async function requestWithRetry(
            type,
            data = {},
            { attempts = 3, timeout = 5000, delay = 500 } = {}
        ) {
            let lastError;
            for (let attempt = 1; attempt <= attempts; attempt++) {
                try {
                    return await socket.request(type, data, timeout);
                } catch (error) {
                    lastError = error;
                    if (error.retryable === false) break;
                    if (attempt < attempts) {
                        console.warn(`Retrying '${type}' request`, { attempt, error });
                        await new Promise((resolve) => setTimeout(resolve, delay * attempt));
                    }
                }
            }
            throw lastError;
        };

        // ####################################################
        // CREATE ROOM AND JOIN
        // ####################################################

        this.createRoom(this.room_id).then(async (proceed) => {
            // Login required, or cluster: the page is being moved to the server node hosting this room
            if (proceed === false) return;
            const data = {
                room_id: this.room_id,
                peer_info: this.peer_info,
            };
            // Room-wide time limit request, applied by the server only for presenters
            if (typeof room_duration !== 'undefined' && room_duration !== 'unlimited') {
                data.room_duration = room_duration;
            }
            // Breakout room pass issued by the main room presenter (needed when the main room is protected)
            const breakoutPass = new URLSearchParams(window.location.search).get('breakoutPass');
            if (breakoutPass) data.breakout_pass = breakoutPass;
            await this.join(data);
            this.initSockets();
            this._isConnected = true;
            successCallback();
        });
    }

    // ####################################################
    // GET STARTED
    // ####################################################

    // Short-lived token proving the HTTP room creation policy (OIDC / host protection) allows this user to create the room
    async getCreateRoomToken(room_id) {
        try {
            const headers = {};
            if (this.peer_info?.peer_token) headers.Authorization = `Bearer ${this.peer_info.peer_token}`;
            const query = new URLSearchParams({ room: room_id });
            if (!this.peer_info?.peer_token && this.peer_info?.peer_name) query.set('name', this.peer_info.peer_name);
            const response = await fetch(`/createRoomToken?${query}`, {
                headers,
                credentials: 'same-origin',
            });
            if (!response.ok) return null;
            const data = await response.json();
            return data?.token || null;
        } catch (err) {
            console.warn('Create room token not available', err);
            return null;
        }
    }

    async createRoom(room_id) {
        const [token, { oidc_identity_token }] = await Promise.all([
            this.getCreateRoomToken(room_id),
            this.getOidcTokens(room_id),
        ]);
        let unauthorized = false;
        const response = await this.socket
            .request('createRoom', {
                room_id,
                token,
                ...(oidc_identity_token && { oidc_identity_token }),
            })
            .catch((err) => {
                console.log('Create room:', err);
                unauthorized = err === 'unauthorized';
            });
        // OIDC session missing or expired: opening this page again goes through the login and comes back here
        if (unauthorized) {
            this.userUnauthorized(window.location.href);
            return false;
        }
        // Horizontal scaling: another server node hosts this room, reload the same page there
        if (response?.redirect) {
            try {
                const target = new URL(window.location.pathname + window.location.search, response.redirect);
                if (target.origin !== window.location.origin) {
                    console.log('Create room: hosted by another server node', target.origin);
                    window.location.replace(target.toString());
                    return false;
                }
            } catch (err) {
                console.warn('Create room: invalid redirect', err);
            }
        }
        return true;
    }

    // Short-lived tokens of the OIDC session: the logged-in user, and whether it is a configured presenter (presenters.list)
    async getOidcTokens(room_id) {
        try {
            const query = new URLSearchParams({ room: room_id });
            const response = await fetch(`/oidcPresenterToken?${query}`, { credentials: 'same-origin' });
            if (!response.ok) return {};
            const { token, identityToken } = (await response.json()) || {};
            return {
                ...(token && { oidc_presenter_token: token }),
                ...(identityToken && { oidc_identity_token: identityToken }),
            };
        } catch (err) {
            console.warn('OIDC tokens not available', err);
            return {};
        }
    }

    async join(data) {
        this.joinData = data;
        const oidcTokens = await this.getOidcTokens(data.room_id);
        this.socket
            .request('join', { ...data, ...oidcTokens })
            .then(async (room) => {
                console.log('##### JOIN ROOM #####', room);

                if (room?.maxParticipantsReached) {
                    console.warn('00-WARNING ----> Room is full, maximum participants reached!');
                    endRoomSession();
                    return popupHtmlMessage(
                        null,
                        image.forbidden,
                        'Join Room',
                        `Room is full, maximum participants${room?.maxParticipants ? ` (${room.maxParticipants})` : ''} reached!`,
                        'center',
                        '/',
                        false
                    );
                }

                if (room === 'invalid') {
                    console.warn('00-WARNING ----> Invalid Room name! Path traversal pattern detected!');
                    return this.roomInvalid();
                }

                if (room === 'notAllowed') {
                    console.warn(
                        '00-WARNING ----> Room is Unauthorized for current user, please provide a valid room name for this user'
                    );
                    return this.userRoomNotAllowed();
                }

                if (room === 'unauthorized') {
                    console.warn(
                        '00-WARNING ----> Room is Unauthorized for current user, please provide a valid username and password'
                    );
                    return this.userUnauthorized();
                }

                if (room === 'isJoinLocked') {
                    console.warn('00-WARNING ----> Room is Locked for new participants');
                    return this.roomJoinLocked();
                }

                if (room === 'isTimeLimitReached') {
                    console.warn('00-WARNING ----> Room has reached its time limit');
                    return this.roomTimeLimitReached();
                }

                if (room === 'isLocked') {
                    this.RoomIsLocked = true;
                    this.event(_EVENTS.roomLock);
                    console.warn('00-WARNING ----> Room is Locked, Try to unlock by the password');
                    return this.unlockTheRoom();
                }

                if (room === 'isLobby') {
                    this.RoomIsLobby = true;
                    this.event(_EVENTS.lobbyOn);
                    console.warn('00-WARNING ----> Room Lobby Enabled, Wait to confirm my join');
                    return this.waitJoinConfirm();
                }

                if (room === 'isBanned') {
                    console.warn('00-WARNING ----> You are Banned from the Room!');
                    return this.isBanned();
                }

                if (room === 'isNameInUse') {
                    console.warn('00-WARNING ----> Username already in use');
                    return this.userNameAlreadyInRoom();
                }

                // ##########################################
                this.peers = new Map(JSON.parse(room.peers));
                // ##########################################

                // Store the per-session token used to authorize the RTMP streamer page
                if (room.rtmpStreamToken) this.rtmpStreamToken = room.rtmpStreamToken;

                // Store the server-side unique conference-instance ID for this room instance
                if (room.sessionId) this.sessionId = room.sessionId;

                await this.joinAllowed(room);
            })
            .catch((error) => {
                console.error('Join error:', error);
                //
                popupHtmlMessage(null, image.network, 'Join Room', error, 'center', false, true);
            });
    }

    async joinAllowed(room) {
        console.log('07 ----> Join Room allowed');

        await this.handleRoomInfo(room);

        this.loadGifSearchConfig();
        this.loadChatTranslationConfig();

        if (typeof RtcStatsMonitor !== 'undefined') RtcStatsMonitor.connect(this.socket);

        await this.loadDeviceAndInitTransports();

        // ###############################################
        this.socket.emit('getProducers'); // newProducers
        // ###############################################

        // Periodically reconcile consumers so a missed newProducers broadcast or a failed
        // resume can't leave a peer permanently silent for one participant.
        this.startConsumerReconcile();

        // Initialize chat DataChannel
        await this.initChatDataProducer();

        // Request existing data producers from other peers
        this.socket.emit('getDataProducers');

        if (isBroadcastingEnabled) {
            isPresenter ? await this.startLocalMedia() : this.handleRoomBroadcasting();
        } else {
            await this.startLocalMedia();
        }

        // Ensure my own tile shows the presenter shield once media/tile exists,
        // regardless of the order in which the local video tile was built.
        this.updatePeerPresenterBadge(this.peer_id, isPresenter);
    }

    async loadDeviceAndInitTransports() {
        // Get Router Capabilities
        const routerRtpCapabilities = await this.socket.request('getRouterRtpCapabilities');
        routerRtpCapabilities.headerExtensions = routerRtpCapabilities.headerExtensions.filter(
            (ext) => ext.uri !== 'urn:3gpp:video-orientation'
        );

        // Load device
        this.device = await this.loadDevice(routerRtpCapabilities);
        console.log('07.3 ----> Get Router Rtp Capabilities codecs: ', this.device.rtpCapabilities.codecs);

        // Init Send/Receive Transports
        await this.initTransports(this.device);
    }

    // A login with its own display name replaces the typed one: the server checks who I am with the name it knows
    adoptServerName(name) {
        if (!name || name === this.peer_name) return;
        console.log('07.1 ----> Name assigned by the server', { typed: this.peer_name, assigned: name });
        this.peer_name = name;
        this.peer_info.peer_name = name;
        this.waitingMessages = new WaitingMessages(this.room_id, filterXSS(name));
        setMyPeerName(name);
    }

    async handleRoomInfo(room) {
        // ##########################################
        this.peers = new Map(JSON.parse(room.peers));
        // ##########################################

        console.log('07.0 ----> Room Survey', room.survey);
        survey = room.survey;

        console.log('07.0 ----> Room Leave Redirect', room.redirect);
        redirect = room.redirect;

        // Counted by the server: broadcast guests only receive the presenters in room.peers
        participantsCount = room.peersCount;
        this.chatRecipientsCount = room.chatRecipientsCount;
        setWhiteboardParticipantNames(room.config?.whiteboardParticipantNames === true);

        console.log('07.0 ----> Room Time Limit', room.timeLimit);
        initRoomTimeLimit(room.timeLimit);

        // ME
        for (let peer of Array.from(this.peers.keys()).filter((id) => id == this.peer_id)) {
            let my_peer_info = this.peers.get(peer).peer_info;
            console.log('07.1 ----> My Peer info', my_peer_info);
            this.adoptServerName(my_peer_info.peer_name);
            isPresenter = my_peer_info.peer_presenter;
            this.peer_info.peer_presenter = isPresenter;
            this.getId('isUserPresenter').dataset.presenter = String(!!isPresenter);
            window.localStorage.isReconnected = false;

            // GLOBAL LOBBY ENABLED
            if (room?.globalLobby) {
                if (isPresenter) {
                    localStorageSettings.lobby = true;
                    lS.setSettings(localStorageSettings);
                    console.warn('7.1-WARNING ----> GLOBAL Room Lobby detected, save the config');
                }
                rc.roomAction('globalLobbyOn', true, false);
                console.warn('7.1-WARNING ----> GLOBAL Room Lobby detected');
            }

            // Room-level VideoAI availability, kept so handleRules can gate the tab correctly
            // both at join and when a peer is promoted/demoted mid-session.
            this.videoAIEnabled = room.videoAIEnabled || false;
            this.videoAIProviders = room.videoAIProviders || null;
            VideoAI.providers = room.videoAIProviders || VideoAI.providers;
            // RTSP IP cameras on this server: handleRules shows the IP cameras tab to presenters
            this.ipCameraEnabled = room.ipCamera?.enabled === true;

            // Before the rules: a presenter applies its saved choice only where it can manage it
            if (room.aiAccess) this.handleAIAccess({ access: room.aiAccess, silent: true });

            // Before the rules: a presenter that joins keeps the recording limit of the room
            this.isRoomHostOnlyRecording = room.config.hostOnlyRecording === true;
            this.isRoomModeratorSet = room.config.isModeratorSet === true;

            if (room.featurePolicy) this.featurePolicy = room.featurePolicy;

            handleRules(isPresenter);

            // ###################################################################################################
            isBroadcastingEnabled = isPresenter && !room.broadcasting ? isBroadcastingEnabled : room.broadcasting;
            console.log('07.1 ----> ROOM BROADCASTING', isBroadcastingEnabled);
            this.updateBroadcastGuestTools();
            // ###################################################################################################

            if (BUTTONS.settings.tabRecording) {
                room.config.hostOnlyRecording
                    ? (console.log('07.1 ----> WARNING Room Host only recording enabled'),
                      this.event(_EVENTS.hostOnlyRecordingOn))
                    : this.event(_EVENTS.hostOnlyRecordingOff);
            }

            this.event(room.config.isJoinLocked ? _EVENTS.joinLockOn : _EVENTS.joinLockOff);

            // ###################################################################################################
            if (room.recording) this.recording = room.recording;
            if (room.recording && room.recording.recSyncServerRecording) {
                console.log('07.1 WARNING ----> SERVER SYNC RECORDING ENABLED!', this.recording);
                this.recording.recSyncServerRecording = localStorageSettings.rec_server;
                if (BUTTONS.settings.tabRecording && !room.config.hostOnlyRecording) {
                    show(roomRecordingServer);
                }
                switchServerRecording.checked = this.recording.recSyncServerRecording;
            }
            if (this.recording?.recServerSide) {
                // The server records the room itself: browser recording type and upload options do not apply
                console.log('07.1 ----> PURE SERVER-SIDE RECORDING ENABLED', room.serverRecording);
                this.recording.recSyncServerRecording = false;
                hide(roomRecordingServer);
                hide(recordingTypeField);
                show(recordingServerSideField);
                this.setServerRecordingState(room.serverRecording, true, true);
            }
            console.log('07.1 ----> SERVER SYNC RECORDING', this.recording);
            // ###################################################################################################

            // Off for everyone on this server: presenters included
            if (isPresenter && Object.values(this.featurePolicy.rules).includes('off')) {
                this.updateChatSaveButton();
                this.updateFileSharingTools();
                this.updateEditorSaveTools();
                this.updateWhiteboardSaveButton();
                this.updateGuestPermissions();
            }

            // Handle Room moderator rules
            if (room.moderator && (!isRulesActive || !isPresenter)) {
                console.log('07.2 ----> ROOM MODERATOR', room.moderator);

                // Update `this._moderator` with properties from `room.moderator`, keeping existing ones.
                this._moderator = { ...this._moderator, ...room.moderator };
                this.updateChatSaveButton();
                this.updateFileSharingTools();
                this.updateEditorSaveTools();
                this.updateWhiteboardSaveButton();

                if (this._moderator.video_start_privacy || localStorageSettings.moderator_video_start_privacy) {
                    this.peer_info.peer_video_privacy = true;
                    this.emitCmd({
                        type: 'privacy',
                        peer_id: this.peer_id,
                        active: true,
                        broadcast: true,
                    });
                    this.userLog('warning', 'The Moderator starts your video in privacy mode', 'top-end');
                }
                if (this._moderator.audio_start_muted && this._moderator.video_start_hidden) {
                    this.userLog('warning', 'The Moderator disabled your audio and video', 'top-end');
                } else {
                    if (this._moderator.audio_start_muted && !this._moderator.video_start_hidden) {
                        this.userLog('warning', 'The Moderator disabled your audio', 'top-end');
                    }
                    if (!this._moderator.audio_start_muted && this._moderator.video_start_hidden) {
                        this.userLog('warning', 'The Moderator disabled your video', 'top-end');
                    }
                }
                if (this._moderator.noise_suppression_start_off) {
                    this.applyPeerNoiseSuppression(false, 'The Moderator starts your noise suppression off');
                }
                //
                this.updateDeviceTabs();
                this.updateGuestPermissions();
                if (isParticipantsListOpen) getRoomParticipants();
            }
            // Handle Follow Me state for late joiners
            if (room.followMe && room.followMe.enabled && !isPresenter) {
                this._pendingFollowMe = room.followMe;
            }
            // Store ChatGPT enabled state for VideoAI fallback
            this.chatGPTEnabled = room.chatGPTEnabled || false;
            this.chatGPTTimeout = room.chatGPTTimeout || 120000;
            this.deepSeekTimeout = room.deepSeekTimeout || 120000;
            this.geoLocationMode = room.geoLocationMode;
            this.remoteControlEnabled = room.remoteControlEnabled || false;
            this.remoteControlDownloadUrl = room.remoteControlDownloadUrl;
            // Whisper server-side transcription
            this.whisperEnabled = room.whisperEnabled || false;
            if (typeof transcription !== 'undefined' && transcription) {
                transcription.whisper.isEnabled = this.whisperEnabled;
                transcription.whisper.segmentMs = (room.whisperSegmentSeconds || 5) * 1000;
                this.whisperEnabled ? show('transcriptWhisperLi') : hide('transcriptWhisperLi');
            }
            const preferredProvider = VideoAI.providers?.defaultProvider || 'liveavatar';
            const available = VideoAI.providers?.available || {};
            if (preferredProvider === 'anam' && available.anam) {
                VideoAI.provider = 'anam';
            } else if (available.liveavatar) {
                VideoAI.provider = 'liveavatar';
            } else if (available.anam) {
                VideoAI.provider = 'anam';
            }
            // Check if VideoAI is enabled and hide to guests by default
            if (!isPresenter || !this.videoAIEnabled) {
                VideoAI.enabled = false;
                elemDisplay('tabVideoAIBtn', false);
            }
            if (room.videoAISessionTimeLimit > 0) {
                VideoAI.sessionTimeLimit = room.videoAISessionTimeLimit;
            }
            // Check che RTMP config
            if (room.rtmp) {
                console.log('RTMP config', room.rtmp);
                const { enabled, fromFile, fromUrl, fromStream, allowCustomUrl } = room.rtmp;
                this.initRtmpQualitySelect(room.rtmp);
                elemDisplay('tabRTMPStreamingBtn', enabled, 'flex');
                elemDisplay('rtmpFromFile', fromFile);
                elemDisplay('rtmpFromUrl', fromUrl);
                elemDisplay('rtmpFromStream', fromStream);
                elemDisplay('rtmpCustomDestination', allowCustomUrl);
                elemDisplay('rtmpDestinationToggle', allowCustomUrl, 'inline-flex');
                initRtmpModeTabs({ fromFile, fromUrl, fromStream });
                if (allowCustomUrl) this.initRtmpCustomDestination();
                if (!fromFile && !fromUrl && !fromStream) {
                    elemDisplay('tabRTMPStreamingBtn', false);
                }
            }
            // WHIP ingest on this server: lets the WHIP publish tab target this room
            this.whipIngestEnabled = room.whip?.enabled === true;
            // There is polls
            if (room.thereIsPolls) {
                this.socket.emit('updatePoll');
            }
            // Room quizzes snapshot, serialized for me by the server
            this.socket.emit('quiz', { action: 'list' });
            // Host protected enabled in the server side
            if (room.hostProtected) {
                RoomURL = window.location.origin + getJoinRoomPath(room_id);
            }

            // Share Media Data on Join
            if (
                room.shareMediaData &&
                Object.keys(room.shareMediaData).length !== 0 &&
                room.shareMediaData.action === 'open'
            ) {
                this.shareVideoAction(room.shareMediaData);
            }

            // Dominant Speaker
            this.dominantSpeaker = room.dominantSpeaker || false;
            if (this.dominantSpeaker) {
                show('audioFocusControlsDiv');
                show('dominantSpeakerFocusDiv');
            }

            // Open Chat on Join
            if (chat) {
                const chatButton = getId('chatButton');
                if (chatButton) {
                    chatButton.click();
                }
            }
        }

        // PARTICIPANTS
        for (let peer of Array.from(this.peers.keys()).filter((id) => id !== this.peer_id)) {
            let peer_info = this.peers.get(peer).peer_info;
            // console.log('07.1 ----> Remote Peer info', peer_info);
            const { peer_id, peer_name, peer_avatar, peer_presenter, peer_video, peer_lobby } = peer_info;

            if (peer_lobby) {
                this.lobbyAddPear({ peer_id, peer_avatar, peer_name });
                continue;
            }

            const canSetVideoOff = !isBroadcastingEnabled || (isBroadcastingEnabled && peer_presenter);

            if (!peer_video && canSetVideoOff) {
                console.log('Detected peer video off ' + peer_name);
                this.setVideoOff(peer_info, true);
            }
        }

        for (const { peer_id, peer_name, peer_avatar } of room.recordingPeers || []) {
            if (peer_id === this.peer_id) continue;
            this.handleRecordingAction({ peer_id, peer_name, peer_avatar, action: enums.recording.started });
        }

        this.refreshParticipantsCount();
        this.restoreChatHistory(room.sessionId);
        this.restoreWaitingMessages();

        console.log('07.2 Participants Count ---->', participantsCount);

        // First in the room: show the "Your meeting's ready" card (non-blocking, unlike the old modal)
        BUTTONS.popup.shareRoomPopup && notify && participantsCount == 1
            ? showShareCardWhenReady()
            : sound('joined', { event: 'participants' });

        const fileShare = this.takeReconnectFileShare();
        if (fileShare) {
            this.askToShareFileAgain(fileShare);
        } else if (this.isScreenAllowed) {
            this.shareScreen();
        }
    }

    async loadDevice(routerRtpCapabilities) {
        if (!routerRtpCapabilities) {
            console.error('Router RTP Capabilities are required to load the device.');
            this.userLog('error', 'Router RTP Capabilities are missing.', 'center', 6000);
            return null;
        }

        let device;
        try {
            const deviceOptions = {};
            if (this.test.device.enabled) deviceOptions.handlerName = this.test.device.handlerName;
            if (this.forcedRtpExtensions) deviceOptions.forcedRtpExtensions = this.forcedRtpExtensions;

            device = await this.mediasoupClient.Device.factory(deviceOptions);

            console.log('Device created successfully:', device.handlerName);
        } catch (error) {
            if (error.name === 'UnsupportedError') {
                console.error('Browser not supported:', error);
                this.userLog('error', 'Browser not supported. Please try a different browser.', 'center', 6000);
            } else {
                console.error('Error creating device:', error);
                this.userLog('error', `Failed to create device: ${error.message}`, 'center', 6000);
            }
            return null;
        }

        try {
            await device.load({
                routerRtpCapabilities,
                preferLocalCodecsOrder: !!this.preferLocalCodecsOrder,
            });
            console.log(
                `Device loaded successfully with router RTP capabilities (preferLocalCodecsOrder: ${!!this.preferLocalCodecsOrder})`,
                device.rtpCapabilities
            );
        } catch (error) {
            console.error('Error loading device with router RTP capabilities:', error);
            this.userLog('error', `Failed to load device: ${error.message}`, 'center', 6000);
            return null;
        }

        return device;
    }

    // ####################################################
    // TRANSPORTS
    // ####################################################

    async initTransports(device) {
        await this.initProducerTransport(device);
        await this.initConsumerTransport(device);
    }

    // ####################################################
    // PRODUCER TRANSPORT
    // ####################################################

    async initProducerTransport(device) {
        const producerTransportData = await this.socket.request('createWebRtcTransport', {
            forceTcp: false,
            rtpCapabilities: device.rtpCapabilities,
        });

        if (producerTransportData.error) {
            console.error('Producer Transport creation failed', producerTransportData.error);
            return null;
        }

        this.producerTransport = device.createSendTransport(producerTransportData);
        this.setupProducerTransportHandlers();
        return this.producerTransport;
    }

    setupProducerTransportHandlers() {
        // Bind every handler to this specific transport: after a recovery `this.producerTransport`
        // points to a new instance and late events from the old one must not act on it.
        const transport = this.producerTransport;
        const isCurrent = () => transport === this.producerTransport;

        transport.on('connect', async ({ dtlsParameters }, callback, errback) => {
            try {
                await this.socket.request('connectTransport', {
                    transport_id: transport.id,
                    dtlsParameters,
                });
                callback();
            } catch (err) {
                console.error('Producer Transport connection error', err);
                errback(err);
            }
        });

        transport.on('produce', async ({ kind, appData, rtpParameters }, callback, errback) => {
            try {
                const { producer_id } = await this.socket.request('produce', {
                    producerTransportId: transport.id,
                    kind,
                    appData,
                    rtpParameters,
                });
                callback({ id: producer_id });
            } catch (err) {
                errback(err);
            }
        });

        transport.on('producedata', async ({ sctpStreamParameters, label, protocol, appData }, callback, errback) => {
            try {
                const { id } = await this.socket.request('produceData', {
                    transportId: transport.id,
                    sctpStreamParameters,
                    label,
                    protocol,
                    appData,
                });
                callback({ id });
            } catch (err) {
                errback(err);
            }
        });

        transport.on('connectionstatechange', async (state) => {
            console.log(`Producer Transport state changed to: ${state}`, { id: transport.id });

            if (!isCurrent()) {
                console.log('Ignoring state change of a replaced Producer Transport', { id: transport.id, state });
                return;
            }

            switch (state) {
                case 'connecting':
                    console.log('Producer Transport connecting...');
                    break;
                case 'connected':
                    console.log('✅ Producer Transport connected', { id: transport.id });
                    if (this.resumePending) this.showReconnectAlert();
                    break;
                case 'disconnected':
                    console.warn('⚠️ Producer Transport disconnected', { id: transport.id });
                    console.warn('⚠️ Producer Attempting ICE restart...');
                    this.handleMediaInterrupted();
                    try {
                        await this.restartTransportWithRetry(transport, 'Producer');
                    } catch (error) {
                        console.error('❌ Producer ICE restart failed', error.message);
                    }
                    break;
                case 'failed':
                    console.warn('❌ Producer Transport failed', { id: transport.id });
                    this.handleMediaInterrupted();
                    this.handleTransportLost('producer');
                    break;
                default:
                    console.log('Producer transport connection state changed', { state, id: transport.id });
                    break;
            }
        });

        transport.on('icegatheringstatechange', (state) => {
            const normalStates = new Set(['new', 'gathering', 'complete']);
            normalStates.has(state)
                ? console.log('Producer ICE gathering state', { state, id: transport.id })
                : console.warn('Unexpected Producer ICE gathering state', { state, id: transport.id });
        });

        transport.on('icecandidateerror', (error) => {
            console.error('❌ Producer ICE candidate error', { error: error, id: transport.id });
        });
    }

    // ####################################################
    // CONSUMER TRANSPORT
    // ####################################################

    async initConsumerTransport(device) {
        const consumerTransportData = await this.socket.request('createWebRtcTransport', {
            forceTcp: false,
        });

        if (consumerTransportData.error) {
            console.error('Consumer Transport creation failed', consumerTransportData.error);
            return null;
        }

        this.consumerTransport = device.createRecvTransport(consumerTransportData);
        this.setupConsumerTransportHandlers();
        return this.consumerTransport;
    }

    setupConsumerTransportHandlers() {
        // See setupProducerTransportHandlers: handlers are bound to this specific transport.
        const transport = this.consumerTransport;
        const isCurrent = () => transport === this.consumerTransport;

        transport.on('connect', async ({ dtlsParameters }, callback, errback) => {
            try {
                await this.socket.request('connectTransport', {
                    transport_id: transport.id,
                    dtlsParameters,
                });
                callback();
            } catch (err) {
                console.error('Consumer Transport connection error', err);
                errback(err);
            }
        });

        transport.on('connectionstatechange', async (state) => {
            console.log(`Consumer Transport state changed to: ${state}`, { id: transport.id });

            if (!isCurrent()) {
                console.log('Ignoring state change of a replaced Consumer Transport', { id: transport.id, state });
                return;
            }

            switch (state) {
                case 'connecting':
                    console.log('Consumer Transport connecting...');
                    break;
                case 'connected':
                    console.log('✅ Consumer Transport connected', { id: transport.id });
                    if (this.resumePending) this.showReconnectAlert();
                    break;
                case 'disconnected':
                    console.warn('⚠️ Consumer Transport disconnected', { id: transport.id });
                    console.warn('⚠️ Consumer Attempting ICE restart...');
                    this.handleMediaInterrupted();
                    try {
                        await this.restartTransportWithRetry(transport, 'Consumer');
                    } catch (error) {
                        console.error('❌ Consumer ICE restart failed', error.message);
                    }
                    break;
                case 'failed':
                    console.warn('❌ Consumer Transport failed', { id: transport.id });
                    this.handleMediaInterrupted();
                    this.handleTransportLost('consumer');
                    break;
                default:
                    console.log('Consumer transport connection state changed', { state, id: transport.id });
                    break;
            }
        });

        transport.on('icegatheringstatechange', (state) => {
            const normalStates = new Set(['new', 'gathering', 'complete']);
            normalStates.has(state)
                ? console.log('Consumer ICE gathering state', { state, id: transport.id })
                : console.warn('Unexpected Consumer ICE gathering state', { state, id: transport.id });
        });

        transport.on('icecandidateerror', (error) => {
            console.error('❌ Consumer ICE candidate error', { error: error, id: transport.id });
        });
    }

    // ####################################################
    // HANDLE ICE
    // ####################################################

    async restartTransportIce(transport, type) {
        if (!transport || typeof transport !== 'object' || transport.closed) return false;
        // The media can come back by itself, otherwise resumeMedia restarts it once reconnected
        if (this.resumePending) return false;

        try {
            console.warn(`🔄 ${type} Restarting ICE...`, {
                id: transport.id,
                state: transport.connectionState,
            });

            const iceParameters = await this.socket.request('restartIce', {
                transport_id: transport.id,
            });

            if (!iceParameters) {
                console.warn(`⚠️ No ${type} ICE Parameters received`);
                return false;
            }

            console.info(`🚀 ${type} Restarting transport ICE`, iceParameters);

            await transport.restartIce({ iceParameters });

            console.info(`✅ Successfully restarted ${type} ICE`);
            return true;
        } catch (error) {
            console.error(`🔥 ${type} Restart ICE error`, {
                id: transport?.id,
                error: error,
            });
            return false;
        }
    }

    async restartTransportWithRetry(transport, transportType, maxRetries = 5, initialDelay = 1000) {
        const kind = transportType === 'Producer' ? 'producer' : 'consumer';
        const isCurrent = () =>
            transport &&
            !transport.closed &&
            !this.serverRestarting &&
            !this.reloadPending &&
            transport === (kind === 'producer' ? this.producerTransport : this.consumerTransport);

        if (!isCurrent()) return false;

        // 'disconnected' may fire repeatedly: never run two restart loops for the same transport
        if (this.iceRestartingTransports.has(transport)) return false;
        this.iceRestartingTransports.add(transport);

        try {
            let delay = initialDelay;

            for (let attempt = 1; attempt <= maxRetries; attempt++) {
                // Stop if the transport was closed or replaced by a recovery in the meantime
                if (!isCurrent()) return false;

                const reconnected = await this.restartTransportIce(transport, transportType);

                if (reconnected) {
                    console.info(`✅ ${transportType} reconnected successfully on attempt ${attempt}.`);
                    return true;
                }

                if (attempt < maxRetries) {
                    console.warn(
                        `🌀 ${transportType} reconnection attempt ${attempt} failed. Retrying in ${delay}ms...`
                    );
                    await new Promise((resolve) => setTimeout(resolve, delay));
                    delay *= 2; // Exponential backoff: 1s -> 2s -> 4s -> 8s -> 16s
                } else {
                    console.error(`❌ ${transportType} failed to reconnect after ${maxRetries} attempts.`);
                }
            }

            if (!isCurrent()) return false;

            // The recovery closes the dead transport itself, after snapshotting what it carried.
            console.error('❌ Failed to reconnect after multiple attempts, escalating to transport recovery.');
            this.handleTransportLost(kind);

            return false;
        } finally {
            this.iceRestartingTransports.delete(transport);
        }
    }

    async restartProducerIce(retries = 5, delay = 1000) {
        return this.restartTransportWithRetry(this.producerTransport, 'Producer', retries, delay);
    }

    async restartConsumerIce(retries = 5, delay = 1000) {
        return this.restartTransportWithRetry(this.consumerTransport, 'Consumer', retries, delay);
    }

    async restartIce() {
        if (this.iceRestarting) return;

        console.warn('Restart ICE...', {
            producerTransportConnectionState: this.producerTransport.connectionState,
            consumerTransportConnectionState: this.consumerTransport.connectionState,
        });

        try {
            this.iceRestarting = true;
            await this.restartProducerIce();
            await this.restartConsumerIce();
            console.log('✅ Restart ICE done');
        } catch (error) {
            console.error('❌ Restart ICE error', error);
        } finally {
            this.iceRestarting = false;
        }
    }

    // ####################################################
    // TRANSPORT RECOVERY (after DTLS close / ICE consent timeout)
    //
    // When mediasoup closes a transport server-side (dtlsState 'closed' or ICE consent
    // timeout after a connectivity gap), the socket connection may still be alive while
    // the media path is permanently dead: the participant looks connected but no audio
    // or video flows, until a manual page reload. Instead of leaving the client in this
    // zombie state, rebuild the transport and re-establish producers/consumers.
    // ####################################################

    handleTransportClosed = (data) => this.onTransportClosed(data);

    async onTransportClosed({ transport_id } = {}) {
        const kind =
            this.producerTransport?.id === transport_id
                ? 'producer'
                : this.consumerTransport?.id === transport_id
                  ? 'consumer'
                  : null;

        // Already replaced by a previous recovery (or unknown): nothing to do
        if (!kind) return;

        console.warn('SocketOn transport closed by the server', { transport_id, kind });

        if (!this._isConnected || this.serverRestarting || this.reloadPending) {
            const transport = kind === 'producer' ? this.producerTransport : this.consumerTransport;
            if (!transport.closed) transport.close();
            return;
        }

        // Do NOT close the client transport here: mediasoup-client would close its producers and fire
        // 'transportclose', tearing down the local media the recovery is about to re-send. The recovery
        // snapshots the media first and then closes the dead transport itself.
        await this.handleTransportLost(kind);
    }

    async handleTransportLost(kind, maxAttempts = 3, initialDelay = 1000) {
        if (kind !== 'producer' && kind !== 'consumer') return;

        // Never recover when we are leaving the room or the server closed it (e.g. meeting
        // ended via API, server shutdown): the socket is gone and recovery attempts would
        // only end in a pointless "Unable to restore media connection" popup.
        // Same while the server restarts or the page is about to reload after a reconnect: it would
        // only show "Media connection lost" toasts (one per producer/consumer transport).
        if (!this._isConnected || this.serverRestarting || this.reloadPending) {
            console.warn(`↩️ ${kind} transport lost while not connected, skipping recovery`);
            return;
        }

        const recoveringFlag = kind === 'producer' ? 'recoveringProducer' : 'recoveringConsumer';
        if (this[recoveringFlag]) return;
        this[recoveringFlag] = true;

        // Local tracks kept alive for re-producing must be released if the recovery is abandoned
        const releaseProducerSnapshot = () => {
            if (kind !== 'producer' || !this.producerRecoverySnapshot) return;
            for (const { track } of this.producerRecoverySnapshot) {
                try {
                    track.stop();
                } catch (error) {
                    console.warn('Error stopping recovery track', error);
                }
            }
            this.producerRecoverySnapshot = null;
            // The processed camera track is gone: release the camera that fed the effects/background
            if (!this.producerLabel.has(mediaType.video)) {
                this.releaseVideoEffectsSource();
                this.releaseVideoBackgroundSource();
            }
        };

        console.warn(`🔄 ${kind} transport lost, attempting recovery...`);

        // On a server stop the media can die a few ms before 'serverShutdown' arrives (e.g. Ctrl+C also
        // signals the mediasoup workers, which close their transports at once): wait briefly, then re-check
        // so a planned restart is not reported as a media failure.
        await new Promise((resolve) => setTimeout(resolve, initialDelay));
        if (!this._isConnected || this.serverRestarting || this.reloadPending) {
            console.warn(`↩️ ${kind} recovery skipped: server restarting or no longer connected`);
            this[recoveringFlag] = false;
            return;
        }

        this.userLog('warning', `${icons.refresh} Media connection lost, reconnecting...`, 'top-end', 8000);

        let delay = initialDelay;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            // abort if the room was exited / closed / the socket dropped while recovering
            if (!this._isConnected || this.serverRestarting || this.reloadPending) {
                console.warn(`↩️ ${kind} recovery aborted: no longer connected`);
                // Keep the media to send: resumeMedia recovers the transport once reconnected
                if (!this.resumePending) releaseProducerSnapshot();
                this[recoveringFlag] = false;
                return;
            }
            try {
                if (kind === 'producer') {
                    await this.recoverProducerTransport();
                } else {
                    await this.recoverConsumerTransport();
                }
                console.info(`✅ ${kind} transport recovered on attempt ${attempt}`);
                this.userLog('info', 'Media reconnected', 'top-end', 4000);
                this[recoveringFlag] = false;
                return;
            } catch (error) {
                console.error(`❌ ${kind} transport recovery attempt ${attempt} failed`, error);
                if (attempt < maxAttempts) {
                    await new Promise((resolve) => setTimeout(resolve, delay));
                    delay *= 2; // exponential backoff: 1s -> 2s -> 4s
                }
            }
        }

        releaseProducerSnapshot();
        this[recoveringFlag] = false;
        if (!this._isConnected) return;
        popupHtmlMessage(
            null,
            image.network,
            'Media connection',
            'Unable to restore media connection. Please reload the page to rejoin.',
            'center',
            false,
            true
        );
    }

    closeDeadTransport(transport) {
        if (!transport || transport.closed) return;
        transport.close();
        // When the transport died on the client side only ('failed' / ICE restart exhausted), the server-side
        // transport and its producers/consumers would otherwise linger until the ICE consent timeout, showing
        // frozen duplicate tiles to the other participants. A "not found" reply is expected and ignored.
        this.socket
            ?.request('closeTransport', { transport_id: transport.id })
            .catch((error) => console.debug('closeTransport', { transport_id: transport.id, error: error.message }));
    }

    detachProducersForRecovery() {
        // Producers are created with stopTracks: false, so closing them keeps the local tracks
        // (already processed by virtual background / noise suppression) alive for re-producing.
        const snapshot = [];
        for (const [type, producer_id] of [...this.producerLabel]) {
            const producer = this.producers.get(producer_id);
            const track = producer?.track;
            const elem = this.getId(producer_id);

            if (track && track.readyState !== 'ended') {
                const elemStream = elem?.srcObject;
                const stream =
                    typeof elemStream?.getTracks === 'function' && elemStream.getTracks().includes(track)
                        ? elemStream
                        : new MediaStream([track]);
                snapshot.push({ type, paused: !!producer.paused, stream, track });
            }

            // close() only emits '@close' (no app-level 'transportclose'), so closeProducer() is not triggered:
            // the server-side producers are gone/going and their tracks must not be stopped.
            if (producer && !producer.closed) producer.close();
            this.producers.delete(producer_id);
            this.producerLabel.delete(type);

            if (elem) {
                // detach the element without stopping the shared stream/track
                elem.srcObject = null;
                elem.parentNode?.removeChild(elem);
                if (type === mediaType.video || type === mediaType.screen) {
                    if (this.isVideoPinned && this.pinnedVideoPlayerId == producer_id) {
                        this.removeVideoPinMediaContainer();
                    }
                    const d = this.getId(producer_id + '__video');
                    const vb = this.getId(producer_id + '__vb');
                    this.releaseScreenCamera(d);
                    d?.parentNode?.removeChild(d);
                    vb?.parentNode?.removeChild(vb);
                    handleAspectRatio();
                }
            }
        }
        // Re-produce the tab audio after the screen it belongs to
        return snapshot.sort((a, b) => (a.type === mediaType.audioTab) - (b.type === mediaType.audioTab));
    }

    async recoverProducerTransport() {
        // Detach once and keep the snapshot across retry attempts, so a failed attempt
        // (e.g. transport creation timeout) can't lose the media that must be re-sent.
        if (!this.producerRecoverySnapshot) {
            this.producerRecoverySnapshot = this.detachProducersForRecovery();
        }

        const deadTransport = this.producerTransport;
        this.closeDeadTransport(deadTransport);

        const transport = await this.initProducerTransport(this.device);
        if (!transport || transport === deadTransport || transport.id === deadTransport?.id) {
            throw new Error('Producer transport creation failed');
        }

        const snapshot = this.producerRecoverySnapshot;
        this.producerRecoverySnapshot = null;

        // Re-establish the media we had before the transport died, including muted state
        for (const item of snapshot) {
            if (item.track.readyState === 'ended') continue;
            try {
                if (item.type === mediaType.audioTab) {
                    await this.produceScreenAudio(item.stream);
                } else {
                    await this.produce(item.type, null, false, false, item);
                }
                if (item.paused && this.producerLabel.has(item.type)) {
                    await this.pauseProducer(item.type);
                    if (item.type === mediaType.audio) {
                        this.updatePeerInfo(this.peer_name, this.peer_id, 'audio', false);
                    }
                }
            } catch (error) {
                console.error(`Producer recovery failed for type ${item.type}`, error);
            }
        }

        // A finished shared file has no live video to re-send: end that share cleanly
        if (this.localFileShare && !this.producerLabel.has(mediaType.screen)) this.stopLocalFileShare();

        // The chat DataProducer lived on the dead transport too
        if (!this.chatDataProducer || this.chatDataProducer.closed) {
            await this.initChatDataProducer();
        }

        console.log('[recoverProducerTransport] - PRODUCER LABEL', this.producerLabel);
    }

    async recoverConsumerTransport() {
        if (this.consumerReconcileInProgress) {
            // let handleTransportLost retry with backoff instead of racing the in-flight run
            throw new Error('Consumer reconcile already in progress');
        }

        // All consumers belonged to the dead transport: drop stale local state (tiles and
        // dedup maps) so reconcile can re-consume cleanly
        for (const [consumer_id, consumer] of [...this.consumers]) {
            this.removeConsumer(consumer_id, consumer?.kind ?? 'other');
        }

        const deadTransport = this.consumerTransport;
        this.closeDeadTransport(deadTransport);
        // The chat DataConsumers lived on the dead transport too
        for (const dataConsumer of this.chatDataConsumers?.values() ?? []) {
            if (!dataConsumer.closed) dataConsumer.close();
        }
        this.chatDataConsumers?.clear();

        const transport = await this.initConsumerTransport(this.device);
        if (!transport || transport === deadTransport) {
            throw new Error('Consumer transport creation failed');
        }

        // Re-consume everyone using the existing reconcile logic (getProducers +
        // handleNewProducers(reconcile=true)), which also keeps working with the periodic
        // consumer reconcile already in place
        await this.reconcileConsumers();

        // Re-consume the chat DataProducers of the other peers on the new transport
        this.socket.emit('getDataProducers');
    }

    // ####################################################
    // SOCKET ON
    // ####################################################

    initSockets() {
        this.socket.io.on('reconnect_attempt', this.handleSocketReconnectAttempt);
        this.socket.io.on('reconnect', this.handleSocketReconnect);
        this.socket.io.on('reconnect_failed', this.handleSocketReconnectFailed);
        this.socket.on('connect', this.handleSocketConnect);
        this.socket.on('connect_error', this.handleSocketConnectionError);
        this.socket.on('disconnect', this.handleSocketDisconnect);
        this.socket.on('serverShutdown', this.handleServerShutdown);
        this.socket.on('transportClosed', this.handleTransportClosed);
        this.socket.on('consumerClosed', this.handleConsumerClosed);
        this.socket.on('setVideoOff', this.handleSetVideoOff);
        this.socket.on('removeMe', this.handleRemoveMe);
        this.socket.on('refreshParticipantsCount', this.handleRefreshParticipantsCount);
        this.socket.on('ipCameraStatus', this.handleIpCameraStatus);
        this.socket.on('ipCameraList', this.handleIpCameraList);
        // The server sends also the event number, it must not be taken as the reconcile flag
        this.socket.on('newProducers', (data) => this.handleNewProducers(data));
        this.socket.on('newDataProducer', this.handleNewDataProducer);
        this.socket.on('dataConsumerClosed', this.handleDataConsumerClosed);
        this.socket.on('message', this.handleMessage);
        this.socket.on('roomAction', this.handleRoomAction);
        this.socket.on('roomPassword', this.handleRoomPassword);
        this.socket.on('roomLobby', this.handleRoomLobby);
        this.socket.on('cmd', this.handleCmdData);
        this.socket.on('peerAction', this.handlePeerAction);
        this.socket.on('updatePeerInfo', this.handleUpdatePeerInfo);
        this.socket.on('setPresenterRole', this.handleSetPresenterRole);
        this.socket.on('fileInfo', this.handleFileInfoData);
        this.socket.on('file', this.handleFileData);
        this.socket.on('shareVideoAction', this.handleShareVideoAction);
        this.socket.on('fileAbort', this.handleFileAbortData);
        this.socket.on('receiveFileAbort', this.handleReceiveFileAbortData);
        this.socket.on('wbCanvasToJson', this.handleWbCanvasToJson);
        this.socket.on('whiteboardObject', this.handleWhiteboardObject);
        this.socket.on('whiteboardPointer', this.handleWhiteboardPointer);
        this.socket.on('whiteboardAction', this.handleWhiteboardAction);
        this.socket.on('videoDrawing', this.handleVideoDrawingData);
        this.socket.on('audioVolume', this.handleAudioVolumeData);
        this.socket.on('dominantSpeaker', this.handleDominantSpeakerData);
        this.socket.on('updateRoomModerator', this.handleUpdateRoomModeratorData);
        this.socket.on('updateRoomModeratorALL', this.handleUpdateRoomModeratorALLData);
        this.socket.on('aiAccess', this.handleAIAccessData);
        this.socket.on('recordingAction', this.handleRecordingActionData);
        this.socket.on('serverRecording', this.handleServerRecordingData);
        this.socket.on('endRTMP', this.handleEndRTMP);
        this.socket.on('errorRTMP', this.handleErrorRTMP);
        this.socket.on('endRTMPfromURL', this.handleEndRTMPfromURL);
        this.socket.on('errorRTMPfromURL', this.handleErrorRTMPfromURL);
        this.socket.on('updatePolls', this.handleUpdatePolls);
        this.socket.on('quiz', this.handleQuiz);
        this.socket.on('editorChange', this.handleEditorChange);
        this.socket.on('editorActions', this.handleEditorActions);
        this.socket.on('editorUpdate', this.handleEditorUpdate);
        this.socket.on('breakoutRoom', this.handleBreakoutRoom);
        this.socket.on('breakoutRoomCountsChanged', this.handleBreakoutRoomCountsChanged);
        this.socket.on('breakoutRoomMessage', this.handleBreakoutRoomMessage);
        this.socket.on('breakoutRoomEnd', this.handleBreakoutRoomEnd);
        this.socket.on('breakoutRoomCountdown', this.handleBreakoutRoomCountdown);
        this.socket.on('breakoutRoomHelp', this.handleBreakoutRoomHelp);
        this.socket.on('roomTimeLimit', this.handleRoomTimeLimit);
        this.socket.on('followMe', this.handleFollowMeData);
        this.socket.on('chatReaction', this.handleChatReaction);
        this.socket.on('chatTyping', this.handleChatTyping);
        this.socket.on('deleteChatMessage', this.handleDeleteChatMessage);
        this.socket.on('editChatMessage', this.handleEditChatMessage);
        this.initNetworkEvents();
    }

    // ####################################################
    // HANDLE SOCKET DATA
    // ####################################################

    handleSocketConnect = () => {
        console.log('SocketOn Connected to signaling server!');
        if (this.resumePending) return this.resumeSession();
        // Manual reconnect after a planned server restart emits 'connect' instead of 'reconnect'
        if (this.serverRestarting && !this._isConnected) this.handleReconnect();
    };

    handleSocketDisconnect = (reason) => {
        console.log(`SocketOn Disconnect Reason: ${reason}`);
        this.handleDisconnect(reason);
    };

    handleServerShutdown = (data) => {
        console.warn('SocketOn Server shutdown', data);
        this.handleServerRestart();
    };

    handleSocketConnectionError = (err) => {
        console.log(`SocketOn Disconnect Error: ${err.message}`);
    };

    handleSocketReconnectAttempt = (attempt) => {
        console.log(`SocketOn Reconnect Attempt: ${attempt}`);
        this.handleReconnectAttempt(attempt);
    };

    handleSocketReconnect = () => {
        console.log('SocketOn Reconnected to signaling server!');
        // Handled on 'connect', once the server told who I am
        if (this.resumePending) return;
        this.handleReconnect();
    };

    handleSocketReconnectFailed = () => {
        console.error('SocketOn Reconnect failed');
        this.handleReconnectFailed();
    };

    handleConsumerClosed = ({ consumer_id, consumer_kind }) => {
        console.log('SocketOn Closing consumer', { consumer_id, consumer_kind });
        this.removeConsumer(consumer_id, consumer_kind);
    };

    handleSetVideoOff = (data) => {
        if (!isBroadcastingEnabled || (isBroadcastingEnabled && data.peer_presenter)) {
            console.log('SocketOn setVideoOff', {
                peer_name: data.peer_name,
                peer_presenter: data.peer_presenter,
            });
            this.setVideoOff(data, true);
        }
    };

    handleRemoveMe = (data) => {
        console.log('SocketOn Remove me:', data);
        this.removeVideoOff(data.peer_id);
        this.lobbyRemoveMe(data.peer_id);
        participantsCount = data.peer_counts;
        this.updateChatRecipientsCount(data.chat_peer_counts);
        if (!isBroadcastingEnabled) adaptAspectRatio(participantsCount);
        if (isParticipantsListOpen) getRoomParticipants();
        if (isBreakoutPanelOpen) refreshBreakoutPanel();
        if (isBroadcastingEnabled && data.isPresenter) {
            this.userLog('info', `${icons.broadcaster} ${data.peer_name} disconnected`, 'top-end', 6000);
        }
    };

    handleIpCameraStatus = (data) => {
        if (!data || typeof data.peer_id !== 'string') return;
        this.setIpCameraTileStatus(data.peer_id, data.status);
    };

    // Presenters only: the server pushes the camera list on every change
    handleIpCameraList = (data) => {
        if (typeof ipCameraPanel !== 'undefined' && ipCameraPanel) ipCameraPanel.setCameras(data?.cameras);
    };

    handleRefreshParticipantsCount = (data) => {
        console.log('SocketOn Participants Count:', data);
        participantsCount = data.peer_counts;
        this.updateChatRecipientsCount(data.chat_peer_counts);
        if (data.peer_id && data.peer_id !== this.peer_id) this.deliverWaitingMessages(data.peer_id);
        // Someone else joined: no need to keep inviting
        if (participantsCount > 1) hideShareCard();
        this.autoPinLocalScreenShare();
        if (isBroadcastingEnabled) {
            if (isParticipantsListOpen) getRoomParticipants();
            wbUpdate();
            this.editorUpdate();
        } else {
            adaptAspectRatio(participantsCount);
        }
        if (isBreakoutPanelOpen) refreshBreakoutPanel();
    };

    handleNewProducers = async (data, reconcile = false) => {
        // newProducers can arrive while the device/transports are still loading during join;
        // joinAllowed() requests all producers (getProducers) right after that setup completes.
        // Same with a dead transport: its recovery consumes everyone again
        if (!this.device || !this.consumerTransport || this.consumerTransport.closed) {
            console.debug('Device or consumer transport not ready yet, skipping newProducers', data);
            return;
        }
        if (data?.length > 0) {
            if (!reconcile) {
                console.log('SocketOn New producers', {
                    data,
                    password: {
                        roomIsLocked: this.RoomIsLocked,
                        roomPasswordValid: this.RoomPasswordValid,
                    },
                    lobby: {
                        roomIsLobby: this.RoomIsLobby,
                        roomLobbyAccepted: this.RoomLobbyAccepted,
                    },
                });
            }

            if (this.RoomIsLocked && !this.RoomPasswordValid) {
                console.log('Access denied: Room is locked and password has not been validated yet', data);
                return;
            }

            if (this.RoomIsLobby && !this.RoomLobbyAccepted) {
                console.log('Access pending: Lobby mode is active, waiting for approval to join', data);
                return;
            }

            for (let {
                producer_id,
                peer_name,
                peer_info,
                type,
                text_annotations = [],
                drawing_annotations = [],
                annotations_allowed = true,
            } of data) {
                // Skip own producers to prevent echo from self-consumption
                if (peer_info.peer_id === this.peer_id) {
                    console.warn('Skipping own producer to prevent echo', { producer_id, type });
                    continue;
                }
                await this.consume(producer_id, peer_name, peer_info, type);
                if (type === mediaType.screen) {
                    this.handleVideoDrawing({
                        type: 'permissions',
                        producerId: producer_id,
                        allowed: annotations_allowed,
                    });
                }
                for (const annotation of text_annotations) {
                    this.handleVideoDrawing(annotation);
                }
                for (const annotation of drawing_annotations) {
                    this.handleVideoDrawing(annotation);
                }
            }

            this.applyPendingFollowMe();
        }
    };

    handleNewDataProducer = async (data) => {
        console.log('SocketOn New data producer:', data);
        if (data.peer_id === this.peer_id) return;
        await this.consumeData(data.dataProducerId, {
            peer_id: data.peer_id,
            peer_name: data.peer_name,
            peer_avatar: data.peer_info?.peer_avatar,
        });
    };

    handleDataConsumerClosed = (data) => {
        console.log('SocketOn Data consumer closed:', data);
        const { dataConsumer_id } = data;
        const dataConsumer = this.chatDataConsumers.get(dataConsumer_id);
        if (dataConsumer) {
            if (!dataConsumer.closed) dataConsumer.close();
            this.chatDataConsumers.delete(dataConsumer_id);
            console.log('DataConsumer removed', { dataConsumer_id });
        }
    };

    handleMessage = (data) => {
        console.log('SocketOn New message:', data);
        // Drop messages that violate the current moderator restrictions (defense-in-depth
        // in case a peer bypasses the client-side send guards).
        const isPublicMessage = data.to_peer_id === 'all';
        const isAIMessage = ['ChatGPT', 'DeepSeek'].includes(data.to_peer_id);
        if (!isAIMessage) {
            if (this.isGuestFeatureOff('chat')) return;
            if (isPublicMessage && this._moderator.chat_cant_publicly) {
                console.warn('Dropping public message: disabled by moderator', data);
                return;
            }
            if (!isPublicMessage && this._moderator.chat_cant_privately) {
                console.warn('Dropping private message: disabled by moderator', data);
                return;
            }
        }
        if (data.waiting_id) {
            // They arrive in a burst on join: one at a time, or each would toggle the still closed chat
            this.waitingMessagesReceived = this.waitingMessagesReceived
                .then(() => this.receiveWaitingMessage(data))
                .catch((err) => console.error('Failed to show waiting message', err));
            return;
        }
        this.showMessage(data);
    };

    handleRoomAction = (data) => {
        console.log('SocketOn Room action:', data);
        const action = typeof data === 'string' ? data : data.action;
        if (action === 'broadcasting' && typeof data.room_broadcasting === 'boolean') {
            isBroadcastingEnabled = data.room_broadcasting;
            updateParticipantViewButtonVisibility();
            this.updateShareMediaControls();
            this.updateBroadcastGuestTools();
            this.syncBroadcastPeers();
            refreshSoundEventSwitches();
        }
        if (action === 'hostOnlyRecordingOn') this.syncHostOnlyRecording(true);
        if (action === 'hostOnlyRecordingOff') this.syncHostOnlyRecording(false);
        this.roomAction(action, false);
    };

    handleRoomPassword = (data) => {
        console.log('SocketOn Room password:', data.password);
        this.roomPassword(data);
    };

    handleRoomLobby = (data) => {
        console.log('SocketOn Room lobby:', data);
        this.roomLobby(data);
    };

    handleCmdData = (data) => {
        console.log('SocketOn Peer cmd:', data.type === 'remoteControlOK' ? { ...data, data: '[redacted]' } : data);
        this.handleCmd(data);
    };

    handlePeerAction = (data) => {
        console.log('SocketOn Peer action:', data);
        this.peerAction(data.from_peer_name, data.peer_id, data.action, false, data.broadcast, true, data.message);
    };

    handleUpdatePeerInfo = (data) => {
        console.log('SocketOn Peer info update:', data);
        this.updatePeerInfo(data.peer_name, data.peer_id, data.type, data.status, false, data.peer_presenter);
    };

    handleSetPresenterRole = (data) => {
        console.log('SocketOn setPresenterRole:', data);
        this.handlePresenterRole(data);
    };

    handleFileInfoData = (data) => {
        console.log('SocketOn File info:', data);
        this.handleFileInfo(data);
    };

    handleFileData = (data) => {
        // Ignore chunks that do not come from the peer who announced the transfer
        if (!this.incomingFileInfo || data?.sender_id !== this.incomingFileInfo.sender_id) return;
        this.handleFile(data);
    };

    handleShareVideoAction = (data) => {
        this.shareVideoAction(data);
    };

    handleFileAbortData = (data) => {
        // Only the sender of the current transfer can abort it
        if (this.receiveInProgress && data?.sender_id !== this.incomingFileInfo?.sender_id) return;
        this.handleFileAbort(data);
    };

    handleReceiveFileAbortData = (data) => {
        this.handleReceiveFileAbort(data);
    };

    handleWbCanvasToJson = (data) => {
        console.log('SocketOn Received whiteboard canvas JSON');
        JsonToWbCanvas(data);
    };

    handleWhiteboardObject = (data) => {
        handleWhiteboardObject(data);
    };

    handleWhiteboardPointer = (data) => {
        handleWhiteboardPointer(data);
    };

    handleWhiteboardAction = (data) => {
        console.log('Whiteboard action', data);
        whiteboardAction(data, false);
    };

    handleVideoDrawingData = (data) => {
        this.handleVideoDrawing(data);
    };

    handleAudioVolumeData = (data) => {
        this.handleAudioVolume(data);
    };

    handleDominantSpeakerData = (data) => {
        this.handleDominantSpeaker(data);
    };

    handleUpdateRoomModeratorData = (data) => {
        console.log('SocketOn Update room moderator', data);
        this.handleUpdateRoomModerator(data);
    };

    handleUpdateRoomModeratorALLData = (data) => {
        console.log('SocketOn Update room moderator ALL', data);
        this.handleUpdateRoomModeratorALL(data);
    };

    handleAIAccessData = (data) => {
        console.log('SocketOn AI access', data);
        this.handleAIAccess(data);
    };

    handleRecordingActionData = (data) => {
        console.log('SocketOn Recording action:', data);
        this.handleRecordingAction(data);
    };

    handleServerRecordingData = (data) => {
        console.log('SocketOn Server recording:', data);
        this.setServerRecordingState(data, true);
    };

    handleEndRTMP = (data) => {
        this.endRTMP(data);
    };

    handleErrorRTMP = (data) => {
        this.errorRTMP(data);
    };

    handleEndRTMPfromURL = (data) => {
        this.endRTMPfromURL(data);
    };

    handleErrorRTMPfromURL = (data) => {
        this.errorRTMPfromURL(data);
    };

    handleUpdatePolls = (data) => {
        if (this.isGuestFeatureOff('polls')) return;
        this.pollsUpdate(data);
    };

    handleQuiz = (data) => {
        if (this.isGuestFeatureOff('polls')) return;
        // The snapshot can arrive before the buttons are wired
        this.initQuizzes();
        this.roomQuizzes?.handle(data);
    };

    handleEditorChange = (data) => {
        this.handleEditorData(data);
    };

    handleEditorActions = (data) => {
        this.handleEditorActionsData(data);
    };

    handleEditorUpdate = (data) => {
        this.handleEditorUpdateData(data);
    };

    handleBreakoutRoom = (data) => {
        if (data.action === 'assign') {
            this.joinBreakoutRoom(data.breakoutRoom, data.mainRoom, data.duration, data.roomName, data.breakoutPass);
        }
    };

    handleBreakoutRoomCountsChanged = () => {
        if (isBreakoutPanelOpen) refreshBreakoutPanel();
    };

    handleBreakoutRoomMessage = (data) => {
        console.log('SocketOn breakoutRoomMessage', data);
        this.userLog('info', `<b>${data.peer_name}</b>: ${data.message}`, 'top-end', 8000);
        sound('notify');
    };

    handleBreakoutRoomEnd = (data) => {
        console.log('SocketOn breakoutRoomEnd', data);
        this.userLog('info', 'Breakout session ended by presenter. Returning to main room...', 'top-end', 4000);
        sound('notify');
        setTimeout(() => returnToMainRoom(), 2000);
    };

    handleBreakoutRoomCountdown = (data) => {
        console.log('SocketOn breakoutRoomCountdown', data);
        sound('notify');
        startBreakoutEndCountdown(data.countdown);
    };

    handleRoomTimeLimit = (data) => {
        console.log('SocketOn roomTimeLimit', data);
        handleRoomTimeLimit(data);
    };

    handleBreakoutRoomHelp = (data) => {
        console.log('SocketOn breakoutRoomHelp', data);
        if (!isPresenter) return;
        sound('notify');
        const roomIdx = breakoutRooms.findIndex((r) => r.id === data.breakoutRoom);
        const room = roomIdx !== -1 ? breakoutRooms[roomIdx] : null;
        const roomLabel = room ? room.name || `Room ${roomIdx + 1}` : data.breakoutRoom;
        Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Help Requested',
            html: renderRoomTemplate('popupBreakoutHelpTemplate', {
                text: {
                    peerName: data.peer_name,
                    roomLabel,
                },
            }),
            showCancelButton: true,
            confirmButtonText: `${icons.signIn} Join Room`,
            cancelButtonText: 'Dismiss',
            customClass: {
                popup: 'breakout-swal breakout-swal--help',
                htmlContainer: 'breakout-swal-html',
                confirmButton: 'breakout-swal-confirm breakout-swal-confirm--help',
                cancelButton: 'breakout-swal-deny',
            },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                presenterJoinBreakoutRoom(data.breakoutRoom);
            }
        });
    };

    async joinBreakoutRoom(breakoutRoom, mainRoom, duration = 'unlimited', roomName = '', breakoutPass = '') {
        const displayName = roomName || breakoutRoom;
        const durationChip =
            duration && duration !== 'unlimited'
                ? `<div class="breakout-popup-chip">${icons.clock}<span>${duration}</span></div>`
                : `<div class="breakout-popup-chip breakout-popup-chip--open">${icons.infinity}<span>No time limit</span></div>`;
        const confirmResult = await Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            position: 'center',
            title: 'Breakout Room Ready',
            html: renderRoomTemplate('popupBreakoutJoinTemplate', {
                text: {
                    displayName,
                },
                html: {
                    durationChip,
                },
            }),
            showCancelButton: true,
            confirmButtonText: `${icons.arrowRight} Join`,
            cancelButtonText: 'Stay',
            customClass: {
                popup: 'breakout-swal breakout-swal--join',
                htmlContainer: 'breakout-swal-html',
                confirmButton: 'breakout-swal-confirm breakout-swal-confirm--join',
                cancelButton: 'breakout-swal-deny',
            },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });

        if (!confirmResult.isConfirmed) return;

        const baseUrl = `${window.location.origin}/join`;
        const queryParams = new URLSearchParams({
            room: breakoutRoom,
            name: this.peer_name,
            audio: this.peer_info.peer_audio ? '1' : '0',
            video: this.peer_info.peer_video ? '1' : '0',
            notify: '0',
            breakoutMain: mainRoom,
            breakoutName: displayName,
            duration: duration || 'unlimited',
        });
        if (this.peer_info.peer_token) queryParams.set('token', this.peer_info.peer_token);
        if (breakoutPass) queryParams.set('breakoutPass', breakoutPass);

        return runRoomExit(() => {
            isExiting = true;
            endRoomSession();
            this.exit(true);
            openURL(`${baseUrl}?${queryParams.toString()}`);
        });
    }

    // ####################################################
    // SOCKET RECONNECT/DISCONNECT
    // ####################################################

    cacheReconnectBannerElements() {
        this.reconnectBanner = {
            root: this.getId('disconnectBanner'),
            overlay: this.getId('disconnectOverlay'),
            iconWrap: this.getId('disconnectBanner')?.querySelector('.disconnect-banner__icon-wrap'),
            icon: this.getId('disconnectBannerIcon'),
            title: this.getId('disconnectBannerTitle'),
            message: this.getId('disconnectBannerMessage'),
            meta: this.getId('disconnectBannerMeta'),
            action: this.getId('disconnectBannerAction'),
            spinner: this.getId('disconnectBannerSpinner'),
            status: this.getId('disconnectBannerStatus'),
        };
    }

    getReconnectBanner() {
        if (!this.reconnectBanner?.root) {
            this.cacheReconnectBannerElements();
        }
        return this.reconnectBanner;
    }

    renderReconnectBanner({
        title,
        message,
        meta = '',
        icon = 'fa-solid fa-plug',
        state = 'reconnecting',
        showSpinner = true,
        actionLabel = '',
        onAction = null,
        blockUi = state !== 'restored',
    }) {
        if (this.silentReconnect) return;

        const banner = this.getReconnectBanner();
        if (!banner?.root) return;

        if (this.reconnectBannerHideTimer) {
            clearTimeout(this.reconnectBannerHideTimer);
            this.reconnectBannerHideTimer = null;
        }

        banner.root.style.display = 'flex';
        banner.root.setAttribute('aria-hidden', 'false');
        banner.root.classList.remove('is-reconnecting', 'is-restored', 'is-failed', 'is-planned', 'is-interactive');
        banner.root.classList.add('is-visible', `is-${state}`);

        if (banner.overlay) {
            banner.overlay.style.display = blockUi ? 'block' : 'none';
            banner.overlay.setAttribute('aria-hidden', blockUi ? 'false' : 'true');
            banner.overlay.classList.toggle('is-visible', blockUi);
        }

        if (banner.iconWrap) {
            banner.iconWrap.style.display = 'inline-flex';
        }

        if (banner.icon) banner.icon.className = icon;
        if (banner.title) banner.title.textContent = title;
        if (banner.message) banner.message.textContent = message;

        if (banner.meta) {
            banner.meta.textContent = meta;
            banner.meta.style.display = meta ? 'inline-flex' : 'none';
        }

        if (banner.action) {
            banner.action.textContent = actionLabel || 'Join Room';
            banner.action.style.display = actionLabel ? 'inline-flex' : 'none';
            banner.action.onclick = typeof onAction === 'function' ? () => onAction() : null;
        }

        if (banner.spinner) {
            banner.spinner.style.display = showSpinner ? 'inline-flex' : 'none';
        }

        // Collapse the badge/spinner row when there is nothing to show (avoids an empty gap)
        if (banner.status) {
            banner.status.style.display = meta || showSpinner ? 'flex' : 'none';
        }

        if (actionLabel && typeof onAction === 'function') {
            banner.root.classList.add('is-interactive');
        }
    }

    hideReconnectBanner(delay = 0) {
        const banner = this.getReconnectBanner();
        if (!banner?.root) return;

        if (this.reconnectBannerHideTimer) {
            clearTimeout(this.reconnectBannerHideTimer);
        }

        const hide = () => {
            banner.root.classList.remove(
                'is-visible',
                'is-reconnecting',
                'is-restored',
                'is-failed',
                'is-planned',
                'is-interactive'
            );
            banner.root.setAttribute('aria-hidden', 'true');
            banner.root.style.display = 'none';
            if (banner.overlay) {
                banner.overlay.classList.remove('is-visible');
                banner.overlay.setAttribute('aria-hidden', 'true');
                banner.overlay.style.display = 'none';
            }
            if (banner.action) {
                banner.action.style.display = 'none';
                banner.action.onclick = null;
            }
            this.reconnectBannerHideTimer = null;
        };

        if (delay > 0) {
            this.reconnectBannerHideTimer = setTimeout(hide, delay);
            return;
        }

        hide();
    }

    // The call goes on: tell what is happening without covering it
    showCallContinuesAlert() {
        const t = (text, ns) => window.i18n?.t(text, ns) || text;
        this.renderReconnectBanner({
            title: 'Connection interrupted',
            message: t(
                'Connection to the server was interrupted. Your call may continue while we reconnect.',
                'dialogs'
            ),
            icon: 'fa-solid fa-plug',
            state: 'reconnecting',
            showSpinner: true,
            blockUi: false,
        });
    }

    showReconnectAlert(reason) {
        if (this.resumePending && this.isMediaFlowing()) return this.showCallContinuesAlert();

        this.renderReconnectBanner({
            title: 'Connection interrupted',
            message: this.getDisconnectReasonMessage(reason),
            meta: 'Reconnecting automatically',
            icon: 'fa-solid fa-plug',
            state: 'reconnecting',
            showSpinner: true,
        });
    }

    showServerRestartAlert(meta = 'Reconnecting automatically') {
        const t = (text, ns) => window.i18n?.t(text, ns) || text;
        this.renderReconnectBanner({
            title: t('{name} is updating', 'dialogs').replace('{name}', () => BRAND.app?.name || 'MiroTalk SFU'),
            message: [
                t("We're applying improvements, and you'll be reconnected shortly.", 'dialogs'),
                t('Thanks for your understanding!', 'dialogs'),
            ].join('\n\n'),
            meta,
            icon: 'fa-solid fa-arrows-rotate',
            state: 'planned',
            showSpinner: true,
        });
    }

    showMaxAttemptsAlert() {
        this.renderReconnectBanner({
            title: 'Unable to reconnect',
            message: 'Connection could not be restored automatically.',
            meta: 'Please reconnect now.',
            icon: 'fa-solid fa-triangle-exclamation',
            state: 'failed',
            showSpinner: false,
            actionLabel: 'Reconnect now',
            onAction: () => this.refreshBrowser(),
        });
    }

    getDisconnectReasonMessage(reason) {
        switch (reason) {
            case 'ping timeout':
                return 'The network timed out. Trying to reconnect.';
            case 'transport close':
            case 'transport error':
                return 'Your network connection changed. Trying to reconnect.';
            case 'io server disconnect':
                return 'The server closed the connection. Reconnecting now.';
            case 'io client disconnect':
                return 'Connection closed. Reconnecting now.';
            default:
                return 'Network issue detected. Trying to reconnect.';
        }
    }

    showServerAwayMessage() {
        if (this.serverAwayShown) return;
        this.serverAwayShown = true;
        console.warn('Server away or in maintenance, please wait...');
        this.ServerAway();
        this.exit(true);
    }

    attemptReconnect(attempt) {
        if (this._isConnected) return;

        const currentAttempt = Math.min(attempt, this.maxReconnectAttempts);

        const delay = Math.min(this.reconnectInterval * currentAttempt, this.maxReconnectInterval);

        this.updateReconnectAlert(delay, currentAttempt);
    }

    handleDisconnect(reason) {
        this.saveReconnectMediaState();

        if (this.canResumeSession(reason)) {
            console.log('Connection lost, the call goes on while reconnecting', { reason });
            this.resumePending = true;
            this._isConnected = false;
            this.showReconnectAlert(reason);
            return;
        }

        this.endSession(reason);
    }

    // The room has to be joined again, with a page reload
    endSession(reason) {
        this.resumePending = false;
        endRoomSession();

        window.localStorage.isReconnected = true;
        console.log('Disconnected.');

        // Immediately save recording if there is one, a paused one included.
        if (this.isRecording() || this.hasActiveRecorder()) {
            this.saveRecording('Socket disconnected');
        }

        this.serverAwayShown = false;
        this._isConnected = false;

        if (this.serverRestarting) {
            this.showServerRestartAlert();
            // A server-initiated disconnect disables socket.io auto-reconnect, so resume it manually
            if (reason === 'io server disconnect') this.socket.connect();
            return;
        }

        this.showReconnectAlert(reason);
    }

    canResumeSession(reason) {
        return !this.serverRestarting && !['io server disconnect', 'io client disconnect'].includes(reason);
    }

    isMediaFlowing() {
        return [this.producerTransport, this.consumerTransport].some(
            (transport) => transport?.connectionState === 'connected'
        );
    }

    async resumeSession() {
        let session;
        try {
            const transport_ids = [this.producerTransport, this.consumerTransport]
                .filter((transport) => transport && !transport.closed)
                .map(({ id }) => id);
            session = await this.socket.request('resumeSession', { transport_ids }, 10000);
        } catch (error) {
            // Lost again: the next connection takes care of it
            if (!this.socket.connected) return;
            console.warn('The server did not keep my place in the room, join again', error);
            this.endSession('resume failed');
            return this.handleReconnect();
        }

        console.log('Session resumed', session);
        this.resumePending = false;
        this._isConnected = true;
        this.reconnectMediaState = null;
        this.reconnectFileShare = null;
        this.closeReconnectAlert(true, '');

        participantsCount = session.peer_counts;
        this.updateChatRecipientsCount(session.chat_peer_counts);

        // Waiting in the lobby
        if (!this.device) return;

        await this.syncSession(session);
        await this.reconcileConsumers();
        this.socket.emit('getDataProducers');
        await this.resumeMedia();
    }

    // Requests sent while the connection was being lost may not have reached the server
    async syncSession({ producers, peer_audio, peer_hand }) {
        const isMine = (id) => this.producers.has(id) || VideoAI.avatarProducers.some((producer) => producer.id === id);
        for (const { id, paused, type } of producers) {
            if (!isMine(id)) {
                // Being replaced
                if (this.recoveringProducer) continue;
                this.socket.emit('producerClosed', {
                    peer_name: this.peer_name,
                    producer_id: id,
                    type,
                    status: this.producerLabel.has(type),
                });
                continue;
            }
            const producer = this.producers.get(id);
            if (!producer || producer.paused === paused) continue;
            await this.socket
                .request(producer.paused ? 'pauseProducer' : 'resumeProducer', { producer_id: id, type })
                .catch((error) => console.warn('Unable to align the producer', { type, error }));
        }

        const { peer_audio: my_audio, peer_hand: my_hand } = this.peer_info;
        if (!!my_audio !== !!peer_audio) this.sendPeerInfo('audio', !!my_audio);
        if (!!my_hand !== !!peer_hand) this.sendPeerInfo('hand', !!my_hand);
    }

    sendPeerInfo(type, status) {
        this.socket.emit('updatePeerInfo', {
            room_id: this.room_id,
            peer_name: this.peer_name,
            peer_id: this.peer_id,
            type,
            status,
            broadcast: true,
        });
    }

    async resumeMedia() {
        const isStale = this.mediaPathStale;
        this.mediaPathStale = false;
        const restart = async (kind, transport, restartIce) => {
            if (!transport) return;
            // Dead while offline, when no recovery could run
            if (transport.closed || transport.connectionState === 'failed') return this.handleTransportLost(kind);
            if (isStale || transport.connectionState === 'disconnected') return restartIce();
        };
        await Promise.all([
            restart('producer', this.producerTransport, () => this.restartProducerIce()),
            restart('consumer', this.consumerTransport, () => this.restartConsumerIce()),
        ]);
    }

    // A dead connection (e.g. the device changed network) is noticed only after the ping timeout: ask the server for
    // an answer now, and reconnect without it.
    async checkConnection() {
        if (!this.socket?.connected || this.checkingConnection) return false;
        this.checkingConnection = true;
        const socketEngine = this.socket.io.engine;
        const isAlive = await new Promise((resolve) =>
            this.socket.timeout(3000).emit('getPeerCounts', {}, (error) => resolve(!error))
        );
        this.checkingConnection = false;
        if (!isAlive && this.socket.connected && this.socket.io.engine === socketEngine) {
            console.warn('Signaling server not answering, reconnect');
            socketEngine.close();
        }
        return isAlive;
    }

    handleMediaInterrupted() {
        // If my network changed the signaling connection is dead too
        this.resumePending ? this.showReconnectAlert() : this.checkConnection();
    }

    // The media paths in use are gone, even if the browser still shows them as connected for some seconds
    async handleNetworkChange() {
        // Not active: I left, or the server closed my session
        if (!this.socket?.active) return;
        console.log('Network changed');
        this.mediaPathStale = true;
        if (!this.socket.connected) {
            if (this.resumePending) this.reconnectNow();
            return;
        }
        // While resuming, the media is restarted at the end of it
        if ((await this.checkConnection()) && !this.resumePending) await this.resumeMedia();
    }

    // Without waiting for the next attempt
    reconnectNow() {
        this.socket.disconnect().connect();
    }

    initNetworkEvents() {
        // Many events come together for the same change
        const onChange = () => {
            clearTimeout(this.networkChangeTimer);
            this.networkChangeTimer = setTimeout(() => this.handleNetworkChange(), 300);
        };
        window.addEventListener('online', onChange);

        // Its other properties (speed, latency) change all the time on the same network
        const connection = navigator.connection;
        let networkType = connection?.type;
        connection?.addEventListener?.('change', () => {
            if (connection.type === networkType) return;
            networkType = connection.type;
            if (networkType !== 'none') onChange();
        });

        // Back from the background, where the page may have been suspended
        document.addEventListener('visibilitychange', () => {
            if (document.hidden || !this.socket?.active) return;
            if (this.socket.connected) this.checkConnection();
            else if (this.resumePending) this.reconnectNow();
        });
    }

    handleServerRestart() {
        if (this.serverRestarting) return;
        this.saveReconnectMediaState();
        this.serverRestarting = true;
        this.resumePending = false;
        // Stop media recovery flows: the server is going away on purpose, the page reloads once it is back
        this._isConnected = false;
        this.maxReconnectAttempts = this.serverRestartReconnectAttempts;
        this.socket.io.reconnectionAttempts(this.serverRestartReconnectAttempts);
        this.sound('alert');
        this.showServerRestartAlert();
    }

    // Remember the media state at the moment the connection is lost: closing transports afterwards
    // (server restart, transportclose -> closeProducer) flips peer_info to off, and the rejoin must restore it.
    saveReconnectMediaState() {
        if (this.reconnectMediaState || !this.peer_info) return;
        const { peer_audio, peer_video, peer_screen } = this.peer_info;
        // A shared file is published as a screen, but the rejoin must ask for the file, not for the screen
        const share = this.localFileShare;
        this.reconnectMediaState = { peer_audio, peer_video, peer_screen: peer_screen && !share };
        if (share) {
            const { file, source } = share;
            this.reconnectFileShare = {
                name: file.name,
                size: file.size,
                time: source.ended ? 0 : source.currentTime,
                loop: source.loop,
            };
        }
    }

    handleReconnectAttempt(attempt) {
        if (this._isConnected || attempt > this.maxReconnectAttempts) return;
        this.attemptReconnect(attempt);
    }

    handleReconnect() {
        this._isConnected = true;
        this.reloadPending = true;
        this.closeReconnectAlert(true);
        setTimeout(() => this.refreshBrowser(), 1400);
    }

    handleReconnectFailed() {
        if (!this._isConnected) {
            if (this.resumePending) this.endSession('reconnect failed');
            this.closeReconnectAlert();
            this.showMaxAttemptsAlert();
        }
    }

    updateReconnectAlert(delay, attempt = 1) {
        const seconds = Math.max(1, Math.round(delay / 1000));

        if (this.serverRestarting) {
            this.showServerRestartAlert(`Attempt ${attempt}/${this.maxReconnectAttempts} - Retry in ${seconds}s`);
            return;
        }

        if (this.resumePending && this.isMediaFlowing()) return this.showCallContinuesAlert();

        this.renderReconnectBanner({
            title: 'Reconnecting',
            message: 'Trying to restore your room connection.',
            meta: `Retry in ${seconds}s`,
            icon: 'fa-solid fa-rotate-right',
            state: 'reconnecting',
            showSpinner: true,
        });
    }

    closeReconnectAlert(showRestoredState = false, meta = 'Reloading') {
        if (this.reconnectAlert) {
            this.reconnectAlert.close();
            this.reconnectAlert = null;
        }

        if (!showRestoredState) {
            this.hideReconnectBanner();
            return;
        }

        this.renderReconnectBanner({
            title: 'Back online',
            message: 'Connection restored.',
            meta,
            icon: 'fa-solid fa-wifi',
            state: 'restored',
            showSpinner: false,
            blockUi: false,
        });

        this.hideReconnectBanner(1500);
    }

    // ####################################################
    // SERVER AWAY/MAINTENANCE
    // ####################################################

    ServerAway() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            showDenyButton: false,
            showConfirmButton: false,
            background: swalBackground,
            position: 'center',
            icon: 'warning',
            title: 'Server away',
            html: renderRoomTemplate('popupServerAwayTemplate'),
            denyButtonText: `Leave room`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (!result.isConfirmed) {
                this.event(_EVENTS.exitRoom);
            }
        });
    }

    removePeerInfoFromLocalStorage() {
        try {
            localStorage.removeItem('sfu_peer_info');
        } catch (e) {
            console.warn('Unable to remove sfu_peer_info from localStorage:', e);
        }
    }

    updatePeerInfoInLocalStorage(peerInfo = this.peer_info) {
        try {
            localStorage.setItem('sfu_peer_info', JSON.stringify(peerInfo));
        } catch (e) {
            console.warn('Unable to save peer_info to localStorage:', e);
        }
    }

    getPeerInfoFromLocalStorage() {
        try {
            const sfu_peer_info = localStorage.getItem('sfu_peer_info');
            return sfu_peer_info ? JSON.parse(sfu_peer_info) : null;
        } catch (e) {
            console.warn('Unable to get sfu_peer_info from localStorage:', e);
            return null;
        }
    }

    refreshBrowser() {
        this.updatePeerInfoInLocalStorage({ ...this.peer_info, ...this.reconnectMediaState });
        const reconnectDirectJoinURL = this.getReconnectDirectJoinURL();
        this.chatStore?.keepForReconnection();
        this.keepFileShareForReconnection();
        setTimeout(() => {
            runRoomExit(() => {
                isExiting = true;
                endRoomSession();
                this.exit(true);
                openURL(reconnectDirectJoinURL);
                this.removePeerInfoFromLocalStorage();
            });
        }, 100);
    }

    getReconnectDirectJoinURL() {
        const sfu_peer_info = this.getPeerInfoFromLocalStorage();
        const { peer_audio, peer_video, peer_screen, peer_token } = sfu_peer_info ? sfu_peer_info : this.peer_info;
        const baseUrl = `${window.location.origin}/join`;
        const queryParams = {
            room: this.room_id,
            roomPassword: this.RoomPassword,
            name: this.peer_name,
            audio: peer_audio,
            video: peer_video,
            screen: peer_screen,
            notify: 0,
        };
        if (peer_token) queryParams.token = peer_token;
        let url = `${baseUrl}?${Object.entries(queryParams)
            .map(([key, value]) => `${key}=${value}`)
            .join('&')}`;
        // Keep the breakout session (and its pass) across the reload
        const currentParams = new URLSearchParams(window.location.search);
        for (const key of ['breakoutMain', 'breakoutName', 'breakoutPass', 'duration']) {
            const value = currentParams.get(key);
            if (currentParams.get('breakoutMain') && value) url += `&${key}=${encodeURIComponent(value)}`;
        }
        return url;
    }

    // ####################################################
    // CHECK USER
    // ####################################################

    userNameAlreadyInRoom() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            position: 'center',
            title: 'Username already in use',
            html: renderRoomTemplate('popupUsernameInUseTemplate'),
            showDenyButton: false,
            confirmButtonText: `${icons.user} Change username`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                endRoomSession();
                openURL((window.location.href = getJoinRoomPath(this.room_id)));
            }
        });
    }

    // ####################################################
    // HANDLE ROOM BROADCASTING
    // ####################################################

    handleRoomBroadcasting() {
        console.log('07.4 ----> Room Broadcasting is currently active, and you are not the designated presenter');

        this.peer_info.peer_audio = false;
        this.peer_info.peer_video = false;
        this.peer_info.peer_screen = false;

        const mediaTypes = ['audio', 'video', 'screen'];

        mediaTypes.forEach((type) => {
            const data = {
                room_id: this.room_id,
                peer_name: this.peer_name,
                peer_id: this.peer_id,
                peer_presenter: isPresenter,
                type: type,
                status: false,
                broadcast: true,
            };
            this.socket.emit('updatePeerInfo', data);
        });

        handleRulesBroadcasting();
    }

    toggleRoomBroadcasting() {
        Swal.fire({
            background: swalBackground,
            position: 'center',
            imageUrl: image.broadcasting,
            title: 'Room broadcasting Enabled',
            text: 'Would you like to continue the room broadcast?',
            showDenyButton: true,
            confirmButtonText: 'Continue broadcast',
            denyButtonText: 'Stop broadcast',
            customClass: { denyButton: 'swal-destructive' },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isDenied) {
                switchBroadcasting.click();
            }
        });
    }

    // ####################################################
    // START LOCAL AUDIO VIDEO MEDIA
    // ####################################################

    async startLocalMedia() {
        console.log('08 ----> START LOCAL MEDIA...');
        const audioProducerExist = this.producerExist(mediaType.audio);
        // produce() can reject after reporting a device error. Continue with the remaining media.
        const startDevice = async (type, deviceId) => {
            try {
                return !!(await this.produce(type, deviceId));
            } catch (error) {
                console.warn('Failed to start local device', type, error);
                return false;
            }
        };

        if (this.isAudioAllowed) {
            let audioStarted = audioProducerExist;
            if (!audioProducerExist) {
                audioStarted = await startDevice(mediaType.audio, microphoneSelect.value);
                console.log(audioStarted ? '09 ----> START AUDIO MEDIA' : '09 ----> START AUDIO MEDIA FAILED');
            }
            if (!audioStarted) {
                setColor(startAudioButton, 'red');
            } else if (this._moderator.audio_start_muted || this.isAudioLockedByModerator()) {
                await this.sleep(300);
                await this.pauseAudioProducer();
            }
        } else {
            // A muted mic is released on iOS: don't capture it only to release it again
            if (isEnumerateAudioDevices && !audioProducerExist && !this.shouldReleaseMicOnMute()) {
                const audioStarted = await startDevice(mediaType.audio, microphoneSelect.value);
                if (audioStarted) {
                    console.log('09 ----> START AUDIO MEDIA');
                    await this.sleep(300);
                    await this.pauseAudioProducer();
                } else {
                    console.log('09 ----> START AUDIO MEDIA FAILED');
                    setColor(startAudioButton, 'red');
                }
            } else {
                setColor(startAudioButton, 'red');
            }
        }

        let videoStarted = false;
        if (this.isVideoAllowed && !this._moderator.video_start_hidden && !this.isVideoLockedByModerator()) {
            videoStarted = await startDevice(mediaType.video, videoSelect.value);
            console.log(videoStarted ? '10 ----> START VIDEO MEDIA' : '10 ----> START VIDEO MEDIA FAILED');
        }
        if (!videoStarted) {
            setColor(startVideoButton, 'red');
            this.setVideoOff(this.peer_info, false);
            this.sendVideoOff();
            if (BUTTONS.main.startVideoButton) this.event(_EVENTS.stopVideo);
            this.updatePeerInfo(this.peer_name, this.peer_id, 'video', false);
            console.log('10 ----> VIDEO IS OFF');
        }

        // Unavailable devices keep their start button (marked as unavailable) so the user can see why and retry
        if (!isEnumerateAudioDevices) {
            BUTTONS.main.startAudioButton ? show(startAudioButton) : hide(startAudioButton);
            hide(stopAudioButton);
            hide(startAudioDeviceDropdown);
        }

        if (!isEnumerateVideoDevices) {
            BUTTONS.main.startVideoButton ? show(startVideoButton) : hide(startVideoButton);
            hide(stopVideoButton);
            hide(startVideoDeviceDropdown);
        }
        updateMediaUnavailableUI();

        if (this.joinRoomWithScreen && !this.isGuestFeatureOff('screen')) {
            // The pre-join capture may have been ended by the browser/OS meanwhile (mobile)
            if (initStream?.getVideoTracks()[0]?.readyState === 'live') {
                await this.produce(mediaType.screen, null, false, true);
                console.log('11 ----> START SCREEN MEDIA');
            } else {
                console.warn('11 ----> Pre-join screen stream is no longer live, skip sharing');
            }
        }

        console.log('[startLocalMedia] - PRODUCER LABEL', this.producerLabel);
    }

    isAudioLockedByModerator() {
        return !!this._moderator.audio_cant_unmute && !isPresenter;
    }

    isVideoLockedByModerator() {
        return !!this._moderator.video_cant_unhide && !isPresenter;
    }

    updateDeviceTabs() {
        const isVideoLocked = this.isVideoLockedByModerator();
        this.isAudioLockedByModerator() ? hide(tabAudioDevicesBtn) : show(tabAudioDevicesBtn);
        isVideoLocked ? hide(tabVideoDevicesBtn) : show(tabVideoDevicesBtn);
        if (isVideoLocked) hide(tabVirtualBackgroundBtn);
        if (isVideoLocked) hide(tabVideoEffectsBtn);
        updateDevicesNavLabel();
    }

    async pauseAudioProducer() {
        setColor(startAudioButton, 'red');
        this.setIsAudio(this.peer_id, false);
        if (BUTTONS.main.startAudioButton) this.event(_EVENTS.stopAudio);
        await this.muteMicrophone();
        console.log('09 ----> PAUSE AUDIO MEDIA');
        this.updatePeerInfo(this.peer_name, this.peer_id, 'audio', false);
    }

    // iOS keeps the voice-processing audio session while the mic is captured, even when its producer is paused:
    // all other playback (e.g. shared media by URL) gets attenuated, and ducked further whenever the user speaks.
    // So on iOS a mute releases the mic, and unmute captures it again. Push-to-talk keeps it for an instant resume.
    shouldReleaseMicOnMute() {
        return this.isIOSDevice && !isPushToTalkActive;
    }

    async muteMicrophone() {
        if (this.producerExist(mediaType.audio) && !this.shouldReleaseMicOnMute()) {
            return this.pauseProducer(mediaType.audio);
        }
        // Also cancels a microphone capture still in progress
        if (this.producerExist(mediaType.audio)) this.isMicReleasedOnMute = true;
        this.closeProducer(mediaType.audio, 'microphoneMuted');
        this.resumeInterruptedAudio();
    }

    // ####################################################
    // PRODUCER
    // ####################################################

    async produce(type, deviceId = null, swapCamera = false, init = false, recovery = null) {
        let mediaConstraints = {};
        let elem;
        let stream;
        let audio = false;
        let video = false;
        let screen = false;
        let audioRequest;
        let audioProcessor;
        let microphoneStream;
        let cameraStream;

        switch (type) {
            case mediaType.audio:
                if (!BUTTONS.main.startAudioButton) return;
                this.isAudioAllowed = true;
                mediaConstraints = this.getAudioConstraints(deviceId);
                this.peer_info.peer_audio = true;
                audio = true;
                break;
            case mediaType.video:
                if (!BUTTONS.main.startVideoButton) return;
                this.isVideoAllowed = true;
                mediaConstraints = swapCamera ? this.getCameraConstraints() : this.getVideoConstraints(deviceId);
                this.peer_info.peer_video = true;
                video = true;
                break;
            case mediaType.screen:
                if (!BUTTONS.main.startScreenButton) return;
                mediaConstraints = this.getScreenConstraints();
                this.peer_info.peer_screen = true;
                screen = true;
                break;
            default:
                return;
        }

        if (!this.device.canProduce('video') && !audio) {
            return console.error('Cannot produce video');
        }

        if (this.producerLabel.has(type)) {
            return console.warn('Producer already exists for this type ' + type);
        }

        const videoPrivacyBtn = this.getId(this.peer_id + '__vp');
        if (videoPrivacyBtn) videoPrivacyBtn.style.display = screen ? 'none' : 'inline';

        console.log(`Media constraints ${type}:`, mediaConstraints);

        if (audio) audioRequest = ++this.microphoneRequest;
        try {
            if (recovery?.track || recovery?.stream) {
                // Transport recovery or a local file share: reuse the provided stream/track (already
                // processed by virtual background / noise suppression), never re-prompt the devices
                stream =
                    recovery.stream && recovery.stream.active ? recovery.stream : new MediaStream([recovery.track]);
            } else if (init) {
                stream = initStream;
            } else {
                stream = screen
                    ? await navigator.mediaDevices.getDisplayMedia(mediaConstraints)
                    : await navigator.mediaDevices.getUserMedia(mediaConstraints);
                if (video) {
                    cameraStream = stream;
                    await this.limitVideoQualityToCamera(cameraStream);
                }

                // Handle Virtual Background and Blur using MediaPipe
                if (video && isMediaStreamTrackAndTransformerSupported) {
                    const videoTrack = stream.getVideoTracks()[0];
                    stream = await this.applyVideoBackgroundToStream(stream);
                    // The producer sends the processed track: keep the camera to release it with the producer
                    if (stream.getVideoTracks()[0] !== videoTrack) this.videoBackgroundSourceTrack = videoTrack;
                }

                // Face accessories and colour filters, applied on top of the background
                if (video) stream = await this.applyVideoEffectsToStream(stream);
            }

            if (audio) {
                microphoneStream = stream;
                if (audioRequest !== this.microphoneRequest) {
                    stream.getAudioTracks().forEach((track) => track.stop());
                    return;
                }
            }

            if (audio && !recovery && BUTTONS.settings.customNoiseSuppression) {
                /*
                 * Initialize RNNoise Suppression if enabled and supported
                 * This will only apply to audio tracks
                 * and will not affect video tracks.
                 */
                audioProcessor = await this.initRNNoiseSuppression();
                if (audioRequest !== this.microphoneRequest) {
                    microphoneStream.getAudioTracks().forEach((track) => track.stop());
                    return;
                }
                stream = await this.getRNNoiseSuppressionStream(stream, audioProcessor);
            }

            if (audio && (audioRequest !== this.microphoneRequest || !stream)) {
                microphoneStream.getAudioTracks().forEach((track) => track.stop());
                return;
            }

            console.log('Supported Constraints', navigator.mediaDevices.getSupportedConstraints());

            const track = audio ? stream.getAudioTracks()[0] : stream.getVideoTracks()[0];

            if (screen) {
                /*
                 * track.contentHint helps optimize media tracks for specific use cases:
                 * - 'motion': For high frame rate (video playback, game streaming)
                 * - 'detail': For high fidelity (screen sharing with text/graphics)
                 */
                if ('contentHint' in track) {
                    show(ScreenOptimizationDiv);

                    const contentHint = this.localFileShare ? 'motion' : screenOptimization.value;
                    if (contentHint !== 'None') {
                        track.contentHint = contentHint;
                        console.info(`Optimized video track for screen sharing: ${contentHint}`);
                    }
                } else {
                    hide(ScreenOptimizationDiv);
                    console.warn('contentHint is not supported in this browser');
                }
            }

            console.log(`${type} settings ->`, track.getSettings());

            const params = {
                track,
                // Track lifetime is managed by the app (closeProducer stops it explicitly), so a
                // transport recovery can close the dead producer and re-send the very same track.
                stopTracks: false,
                appData: {
                    mediaType: type,
                },
            };

            if (audio) {
                params.codecOptions = {
                    opusStereo: this.opusStereo,
                    opusDtx: this.opusDtx,
                    opusFec: this.opusFec,
                    opusNack: true,
                };
                if (this.opusMaxAverageBitrate) {
                    params.codecOptions.opusMaxAverageBitrate = this.opusMaxAverageBitrate;
                }
                console.log('AUDIO OPUS CODEC OPTIONS', params.codecOptions);
            }

            if (video) {
                const { encodings, codec } = this.getWebCamEncoding();
                console.log('GET WEBCAM ENCODING', {
                    encodings: encodings,
                    codecs: codec,
                });
                params.encodings = encodings;
                params.codec = codec;
                params.codecOptions = {
                    videoGoogleStartBitrate: 1000,
                };
            }

            if (screen) {
                const { encodings, codec } = this.getScreenEncoding();
                console.log('GET SCREEN ENCODING', {
                    encodings: encodings,
                    codecs: codec,
                });
                params.encodings = encodings;
                params.codec = codec;
                params.codecOptions = {
                    videoGoogleStartBitrate: 1000,
                };
            }

            console.log('PRODUCER TYPE AND PARAMS', {
                type: type,
                params: params,
            });

            const producer = await this.producerTransport.produce(params);

            if (!producer) {
                throw new Error('Producer not found!');
            }
            if (audio && audioRequest !== this.microphoneRequest) {
                producer.close();
                track.stop();
                microphoneStream.getAudioTracks().forEach((track) => track.stop());
                return;
            }

            console.log('PRODUCER MEDIA TYPE ----> ' + type);
            console.log('PRODUCER', producer);

            this.producers.set(producer.id, producer);
            this.producerLabel.set(type, producer.id);

            // if screen sharing produce the tab audio + microphone
            if (screen && stream.getAudioTracks()[0]) {
                await this.produceScreenAudio(stream);
            }

            if (!audio) {
                this.localVideoStream = stream;

                elem = await this.handleProducer(producer.id, type, stream);

                if (video) {
                    this.localVideoElement = elem;
                    this.videoProducerId = producer.id;
                    if (typeof updateVideoEffectsIndicators === 'function') updateVideoEffectsIndicators();
                    // Processed tracks (effects, background) do not report the camera facing mode
                    camera = detectCameraFacingMode(cameraStream || stream);
                    handleCameraMirror(elem);
                    this.watchSettingsVideoPreview(elem);
                    this.syncSettingsVideoPreview();
                    // Effects changed while the transport was being recovered
                    if (recovery) this.updateVideoEffectsTrack();
                }

                if (screen) {
                    this.screenProducerId = producer.id;
                    if (elem.classList.contains('mirror')) {
                        elem.classList.remove('mirror');
                    }
                    if (this.localFileShare) this.attachLocalFileShareControls(elem);
                }
            } else {
                this.localAudioStream = stream;

                elem = await this.handleProducer(producer.id, type, stream);

                this.audioProducerId = producer.id;

                getMicrophoneVolumeIndicator(stream);
            }

            if (video) {
                this.handleHideMe();
            }

            producer.on('trackended', () => {
                // A shared file ends its tracks when it finishes; replaying swaps in new ones
                if (type === mediaType.screen && this.localFileShare) return;
                this.closeProducer(type, 'trackended');
            });

            producer.on('transportclose', () => {
                this.closeProducer(type, 'transportclose');
            });

            switch (type) {
                case mediaType.audio:
                    this.setIsAudio(this.peer_id, true);
                    this.event(_EVENTS.startAudio);
                    break;
                case mediaType.video:
                    this.setIsVideo(true);
                    this.event(_EVENTS.startVideo);
                    break;
                case mediaType.screen:
                    this.setIsScreen(true);
                    this.event(_EVENTS.startScreen);
                    break;
                default:
                    break;
            }

            // Unmuting a mic released on mute (iOS) stays as silent as resuming a paused one
            const isMicUnmute = audio && this.isMicReleasedOnMute;
            if (audio) this.isMicReleasedOnMute = false;
            if (!isMicUnmute) this.sound('joined');
            return producer;
        } catch (err) {
            if (audio) {
                if (audioProcessor && this.RNNoiseProcessor === audioProcessor) this.disableRNNoiseSuppression();
                microphoneStream?.getAudioTracks().forEach((track) => track.stop());
                if (audioRequest !== this.microphoneRequest) return;
                // Device busy/unavailable: re-enable the buttons so the user can pick another mic and retry
                this.peer_info.peer_audio = false;
                setAudioButtonsDisabled(false);
            }
            if (video) {
                // Only reset if the producer was never created (a later setup step may have thrown)
                if (!this.producerExist(type)) this.peer_info.peer_video = false;
                setVideoButtonsDisabled(false);
            }
            if (screen) this.peer_info.peer_screen = false;
            // Producers use stopTracks: false, so release the capture if no producer owns it
            if ((video || screen) && !init && !this.producerExist(type)) {
                stream?.getTracks().forEach((track) => track.stop());
                if (video) {
                    this.releaseVideoEffectsSource();
                    this.releaseVideoBackgroundSource();
                }
            }
            console.error('Produce error:', err);
            handleMediaError(type, err);
        }
    }

    // ####################################################
    // HANDLE VIRTUAL BACKGROUND AND BLUR
    // ####################################################

    syncVideoBackgroundSelection() {
        const selectedControl = virtualBackgroundBlurLevel
            ? virtualBackgroundBlurLevel === 20
                ? 'highBlurImg'
                : 'lowBlurImg'
            : virtualBackgroundSelectedImage
              ? null
              : virtualBackgroundTransparent
                ? 'transparentBg'
                : 'cleanVbImg';

        document.querySelectorAll('#imageGridVideoControls img, #imageGridVideo img').forEach((img) => {
            const selected = selectedControl
                ? img.id === selectedControl
                : (img.dataset.background || img.getAttribute('src')) === virtualBackgroundSelectedImage;
            img.classList.toggle('vb-selected', selected);
        });
    }

    showVideoImageSelector() {
        const videoVirtualBackground = document.getElementById('videoVirtualBackground');
        const imageGrid = document.getElementById('imageGrid');
        const imageGridVideo = document.getElementById('imageGridVideo');
        const imageGridVideoControls = document.getElementById('imageGridVideoControls');

        // Grid elements missing: keep the whole section (label + grid) hidden to avoid a lonely label
        if (!imageGrid || !imageGridVideo) {
            if (videoVirtualBackground) hide(videoVirtualBackground);
            return;
        }

        elemDisplay('imageGridVideo', true, 'grid');
        if (imageGridVideoControls) elemDisplay('imageGridVideoControls', true, 'grid');
        // Reveal the section (label + grid) only now that the grid is visible/populated
        if (videoVirtualBackground) show(videoVirtualBackground);
        this.syncVideoBackgroundSelection();
        if (imageGridVideo.innerHTML != '') return;

        imageGrid.innerHTML = ''; // Clear previous init images
        imageGridVideo.innerHTML = ''; // Clear previous images
        if (imageGridVideoControls) imageGridVideoControls.innerHTML = ''; // Clear previous controls

        function createImage(id, src, tooltip, index, clickHandler, target = imageGridVideo) {
            const imageContainer = document.createElement('div');
            imageContainer.className = 'image-wrapper';
            const img = document.createElement('img');
            img.id = id;
            VirtualBackground.setThumbnail(img, src);
            img.dataset.index = index;
            img.addEventListener('click', clickHandler);
            imageContainer.appendChild(img);
            target.appendChild(imageContainer);
            if (tooltip) {
                setTippy(img.id, tooltip, 'top');
            }
        }

        // Highlight the currently selected virtual background / control with a border
        function setSelectedVb(el) {
            document
                .querySelectorAll('#imageGridVideoControls img.vb-selected, #imageGridVideo img.vb-selected')
                .forEach((img) => img.classList.remove('vb-selected'));
            if (el) el.classList.add('vb-selected');
        }

        // Common function to handle virtual background changes
        async function handleVirtualBackground(blurLevel = null, imgSrc = null, transparentBg = null) {
            if (!blurLevel && !imgSrc && !transparentBg) {
                virtualBackgroundBlurLevel = null;
                virtualBackgroundSelectedImage = null;
                virtualBackgroundTransparent = null;
            }
            await rc.applyVirtualBackground(blurLevel, imgSrc, transparentBg);
        }

        // Create clean virtual bg Image
        createImage(
            'cleanVbImg',
            image.user,
            'Original video (no virtual background)',
            'cleanVb',
            (e) => {
                setSelectedVb(e.currentTarget);
                handleVirtualBackground(null, null);
            },
            imageGridVideoControls
        );
        // Create High Blur Image
        createImage(
            'highBlurImg',
            image.blurHigh,
            'High Blur',
            'high',
            (e) => {
                setSelectedVb(e.currentTarget);
                handleVirtualBackground(20);
            },
            imageGridVideoControls
        );

        // Create Low Blur Image
        createImage(
            'lowBlurImg',
            image.blurLow,
            'Low Blur',
            'low',
            (e) => {
                setSelectedVb(e.currentTarget);
                handleVirtualBackground(10);
            },
            imageGridVideoControls
        );

        // Create transparent virtual bg Image
        createImage(
            'transparentBg',
            image.transparentBg,
            'Transparent Virtual background',
            'transparentVb',
            (e) => {
                setSelectedVb(e.currentTarget);
                handleVirtualBackground(null, null, true);
            },
            imageGridVideoControls
        );

        // Handle file upload (common logic for file selection)
        function setupFileUploadButton(buttonId, sourceImg, tooltip, handler) {
            const imgButton = document.createElement('img');
            imgButton.id = buttonId;
            imgButton.src = sourceImg;
            imgButton.addEventListener('click', handler);
            imageGridVideoControls.appendChild(imgButton);
            setTippy(imgButton.id, tooltip, 'top');
        }

        async function handleFileUpload(files) {
            const uploadedImages = await saveVirtualBackgroundFiles(files);
            uploadedImages.forEach(addImageToUI);
            return uploadedImages;
        }

        // Shared with the video dropdown background picker, so uploads also land in this grid
        this.uploadVirtualBackgroundImages = handleFileUpload;
        // Uploaded images listed in this grid, mirrored by the video dropdown background picker
        this.virtualBackgroundCustomImages = [];

        function createUploadImageButton() {
            const fileInput = document.createElement('input');
            fileInput.type = 'file';
            fileInput.accept = 'image/*,video/*';
            fileInput.multiple = true;
            fileInput.style.display = 'none';
            fileInput.addEventListener('change', async (event) => {
                await handleFileUpload(event.target.files);
            });

            setupFileUploadButton('uploadImg', image.upload, 'Upload your custom image or video', () =>
                fileInput.click()
            );

            return fileInput;
        }

        // Function to add an image (or a video poster) to UI
        function addImageToUI(imgData) {
            rc.virtualBackgroundCustomImages.push(imgData);

            const imageContainer = document.createElement('div');
            imageContainer.className = 'image-wrapper';

            const customImg = document.createElement('img');
            VirtualBackground.setThumbnail(customImg, imgData);
            customImg.addEventListener('click', (e) => {
                setSelectedVb(e.currentTarget);
                handleVirtualBackground(null, imgData);
            });

            const deleteBtn = document.createElement('span');
            deleteBtn.className = 'delete-icon fas fa-times';
            deleteBtn.addEventListener('click', async (event) => {
                event.stopPropagation();
                await indexedDBHelper.removeImage(imgData);
                imageContainer.remove();
                const index = rc.virtualBackgroundCustomImages.indexOf(imgData);
                if (index !== -1) rc.virtualBackgroundCustomImages.splice(index, 1);
            });

            imageContainer.appendChild(customImg);
            imageContainer.appendChild(deleteBtn);
            imageGridVideo.appendChild(imageContainer);
            rc.syncVideoBackgroundSelection();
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
                    ? showError(errorMessage, 'Error: Unable to fetch image. CORS policy may be blocking the request.')
                    : showError(errorMessage, `Error fetching image: ${error.message}`);
            }
        }

        // Paste image from URL
        function askForImageURL() {
            elemDisplay(imageUrlModal.id, true);
            navigator.clipboard
                .readText()
                .then((clipboardText) => {
                    if (isValidBackgroundURL(filterXSS(clipboardText))) {
                        imageUrlInput.value = clipboardText;
                    }
                })
                .catch(() => {});
        }

        saveImageUrlBtn.addEventListener('click', async () => {
            elemDisplay(imageUrlModal.id, false);
            if (isValidBackgroundURL(imageUrlInput.value)) {
                await fetchAndStoreImage(imageUrlInput.value);
                imageUrlInput.value = '';
            }
        });

        cancelImageUrlBtn.addEventListener('click', () => {
            elemDisplay(imageUrlModal.id, false);
            imageUrlInput.value = '';
        });

        // Upload from file button
        createUploadImageButton();

        // Upload from URL button
        setupFileUploadButton('linkImage', image.link, 'Upload Image or Video from URL', askForImageURL);

        // Load default virtual backgrounds
        getVirtualBackgroundPresets().forEach((imageUrl, index) => {
            createImage(`virtualBg${index}`, imageUrl, null, index + 1, (e) => {
                setSelectedVb(e.currentTarget);
                handleVirtualBackground(null, imageUrl);
            });
        });
        this.syncVideoBackgroundSelection();

        // Load stored images and add to image grid UI
        indexedDBHelper.getAllImages().then((images) => images.forEach(addImageToUI));

        // Upload image with drag and drop
        imageGridVideo.addEventListener('dragover', (event) => {
            event.preventDefault();
            imageGridVideo.classList.add('drag-over');
        });

        imageGridVideo.addEventListener('dragleave', () => {
            imageGridVideo.classList.remove('drag-over');
        });

        imageGridVideo.addEventListener('drop', (event) => {
            event.preventDefault();
            imageGridVideo.classList.remove('drag-over');
            if (event.dataTransfer.files.length > 0) {
                handleFileUpload(event.dataTransfer.files);
            }
        });
    }

    // ####################################################
    // VIRTUAL BACKGROUND HELPER
    // ####################################################

    async applyVirtualBackground(blurLevel, backgroundImage, backgroundTransparent) {
        if (blurLevel) {
            virtualBackgroundBlurLevel = blurLevel;
            virtualBackgroundSelectedImage = null;
            virtualBackgroundTransparent = null;
        } else if (backgroundImage) {
            virtualBackgroundBlurLevel = null;
            virtualBackgroundSelectedImage = backgroundImage;
            virtualBackgroundTransparent = null;
        } else if (backgroundTransparent) {
            virtualBackgroundBlurLevel = null;
            virtualBackgroundSelectedImage = null;
            virtualBackgroundTransparent = true;
        } else {
            virtualBackgroundBlurLevel = null;
            virtualBackgroundSelectedImage = null;
            virtualBackgroundTransparent = null;
            await virtualBackground.stopCurrentProcessor();
        }

        this.syncVideoBackgroundSelection();
        if (!(await this.swapVideoBackground(blurLevel, backgroundImage, backgroundTransparent))) {
            videoSelect.onchange();
        }
        saveVirtualBackgroundSettings(blurLevel, backgroundImage, backgroundTransparent);
        if (typeof refreshVisualEffectsUi === 'function') refreshVisualEffectsUi();
    }

    // Switch between backgrounds on the running pipeline, keeping the camera and the producer
    async swapVideoBackground(blurLevel, backgroundImage, backgroundTransparent) {
        const sourceTrack = this.videoBackgroundSourceTrack;
        if (!sourceTrack || (!blurLevel && !backgroundImage && !backgroundTransparent)) return false;
        try {
            return await virtualBackground.setBackground(sourceTrack, {
                blurLevel,
                imageUrl: backgroundImage,
                transparent: backgroundTransparent,
            });
        } catch (error) {
            console.warn('Virtual background swap failed, restarting the camera', error);
            return false;
        }
    }

    // The camera with the selected background. If it cannot start (e.g. its model does not download)
    // the plain camera is sent; the saved choice is kept, so the next join tries again
    async applyVideoBackgroundToStream(stream) {
        const videoTrack = stream.getVideoTracks()[0];
        try {
            if (virtualBackgroundBlurLevel) {
                return await virtualBackground.applyBlurToWebRTCStream(videoTrack, virtualBackgroundBlurLevel);
            }
            if (virtualBackgroundSelectedImage) {
                return await virtualBackground.applyVirtualBackgroundToWebRTCStream(
                    videoTrack,
                    virtualBackgroundSelectedImage
                );
            }
            if (virtualBackgroundTransparent) {
                return await virtualBackground.applyTransparentVirtualBackgroundToWebRTCStream(videoTrack);
            }
        } catch (error) {
            console.error('Virtual background could not be started, sending the original camera', error);
            virtualBackgroundBlurLevel = null;
            virtualBackgroundSelectedImage = null;
            virtualBackgroundTransparent = null;
            this.syncVideoBackgroundSelection();
            if (typeof refreshVisualEffectsUi === 'function') refreshVisualEffectsUi();
            userLog('warning', 'The background could not be changed. Please try again.', 'top-end', 6000);
        }
        return stream;
    }

    // Stop the virtual background pipeline and the camera that fed it
    releaseVideoBackgroundSource() {
        const sourceTrack = this.videoBackgroundSourceTrack;
        this.videoBackgroundSourceTrack = null;
        if (!sourceTrack) return;
        if (virtualBackground.isProcessing) {
            virtualBackground.stopCurrentProcessor().catch((error) => {
                console.warn('Error stopping virtual background', error);
            });
        }
        try {
            sourceTrack.stop();
        } catch (error) {
            console.warn('Error stopping virtual background source track', error);
        }
    }

    // ####################################################
    // VIDEO EFFECTS (face accessories and filters)
    // ####################################################

    isVideoEffectsAvailable() {
        return typeof videoEffects !== 'undefined' && !!videoEffects && !videoEffects.destroyed;
    }

    // Wrap a freshly captured camera stream with the effects engine when an effect is selected
    async applyVideoEffectsToStream(stream) {
        if (!this.isVideoEffectsAvailable() || !videoEffects.isActive()) return stream;
        const sourceTrack = stream.getVideoTracks()[0];
        if (!sourceTrack) return stream;
        try {
            const processedTrack = await videoEffects.setSourceTrack(sourceTrack);
            this.videoEffectsSourceTrack = sourceTrack;
            return new MediaStream([processedTrack]);
        } catch (error) {
            console.error('Video effects could not be started, sending the original camera', error);
            this.videoEffectsSourceTrack = null;
            videoEffects.stop();
            userLog(
                'warning',
                'Video effects could not be started. Your camera is sent without effects.',
                'top-end',
                6000
            );
            return stream;
        }
    }

    // Start or stop processing on the live camera after the selection changed (no renegotiation)
    updateVideoEffectsTrack() {
        this.videoEffectsQueue = this.videoEffectsQueue
            .then(() => this.syncVideoEffectsTrack())
            .catch((error) => console.error('Video effects update failed', error));
        return this.videoEffectsQueue;
    }

    async syncVideoEffectsTrack() {
        if (!this.isVideoEffectsAvailable()) return;
        const producerId = this.producerLabel.get(mediaType.video);
        const producer = producerId ? this.producers.get(producerId) : null;
        // No camera producer: the selection is applied by the next produce()
        if (!producer || producer.closed) return;

        const active = videoEffects.isActive();
        const processing = !!this.videoEffectsSourceTrack;
        if (active === processing) return;

        if (active) {
            const sourceTrack = producer.track;
            if (!sourceTrack || sourceTrack.readyState !== 'live') return;
            let processedTrack;
            try {
                processedTrack = await videoEffects.setSourceTrack(sourceTrack);
            } catch (error) {
                videoEffects.stop();
                console.error('Video effects could not be started', error);
                userLog('warning', 'Video effects could not be started on this device.', 'top-end', 6000);
                return;
            }
            if (producer.closed || this.producers.get(producerId) !== producer) {
                videoEffects.stop();
                return;
            }
            try {
                // RTCRtpSender.replaceTrack() under the hood: same sender, no renegotiation
                await producer.replaceTrack({ track: processedTrack });
            } catch (error) {
                videoEffects.stop();
                throw error;
            }
            this.videoEffectsSourceTrack = sourceTrack;
            this.setLocalVideoTrack(producerId, sourceTrack, processedTrack);
        } else {
            const sourceTrack = this.videoEffectsSourceTrack;
            const processedTrack = producer.track;
            this.videoEffectsSourceTrack = null;
            if (sourceTrack.readyState === 'live') {
                await producer.replaceTrack({ track: sourceTrack });
                this.setLocalVideoTrack(producerId, processedTrack, sourceTrack);
            }
            // Ends the processed track only, the camera keeps running
            videoEffects.stop();
        }
    }

    setLocalVideoTrack(producerId, previousTrack, track) {
        const stream = new MediaStream([track]);
        if (!this.localVideoStream || this.localVideoStream.getVideoTracks()[0] === previousTrack) {
            this.localVideoStream = stream;
        }
        const elem = this.getId(producerId);
        if (elem) elem.srcObject = stream;
    }

    // Stop the effects pipeline and the camera that fed it (the processed track is stopped by its owner)
    releaseVideoEffectsSource() {
        const sourceTrack = this.videoEffectsSourceTrack;
        this.videoEffectsSourceTrack = null;
        if (this.isVideoEffectsAvailable() && videoEffects.running) videoEffects.stop();
        if (sourceTrack) {
            try {
                sourceTrack.stop();
            } catch (error) {
                console.warn('Error stopping video effects source track', error);
            }
        }
    }

    // The camera feeding the effects ended (unplugged, revoked): same as a producer 'trackended'
    handleVideoEffectsSourceEnded() {
        if (!this.videoEffectsSourceTrack) return;
        if (this.producerLabel.has(mediaType.video)) {
            this.closeProducer(mediaType.video, 'trackended');
        } else {
            this.releaseVideoEffectsSource();
        }
    }

    destroyVideoEffects() {
        this.releaseVideoEffectsSource();
        if (this.isVideoEffectsAvailable()) {
            videoEffects.destroy().catch((error) => console.warn('Video effects cleanup failed', error));
        }
    }

    // ####################################################
    // NOISE SUPPRESSION
    // ####################################################

    async initRNNoiseSuppression() {
        this.disableRNNoiseSuppression();
        const request = this.noiseSuppressionRequest;
        if (typeof RNNoiseProcessor === 'undefined') {
            console.warn('RNNoiseProcessor is not available.');
            this.handleRNNoiseNotSupported();
            return null;
        }

        if (!RNNoiseProcessor.isSupported()) {
            console.warn('RNNoise: AudioWorklet or WebAssembly not supported on this device, skipping.');
            this.handleRNNoiseNotSupported();
            return null;
        }

        const supports48k = await RNNoiseProcessor.isSampleRateSupported();
        if (request !== this.noiseSuppressionRequest) return null;
        if (!supports48k) {
            console.warn('RNNoise: device does not support 48 kHz sample rate, skipping.');
            this.handleRNNoiseNotSupported();
            return null;
        }

        this.RNNoiseProcessor = new RNNoiseProcessor();
        return this.RNNoiseProcessor;
    }

    handleRNNoiseNotSupported() {
        this.isRNNoiseSupported = false;

        // Uncheck the toggle so localStorage stays consistent
        if (switchNoiseSuppression) switchNoiseSuppression.checked = false;
        localStorageSettings.mic_noise_suppression = false;
        lS.setSettings(localStorageSettings);

        // Hide the custom noise suppression toggle in audio settings
        elemDisplay('noiseSuppressionButton', false);
    }

    async getRNNoiseSuppressionStream(stream, processor = this.RNNoiseProcessor) {
        if (processor !== this.RNNoiseProcessor) return null;
        const request = ++this.noiseSuppressionRequest;
        if (!processor) return this.fallbackRNNoiseSuppression(stream, processor, request);

        try {
            const processedStream = await processor.startProcessing(stream);
            if (request !== this.noiseSuppressionRequest || processor !== this.RNNoiseProcessor) {
                if (processor !== this.RNNoiseProcessor) processor.stopProcessing();
                return null;
            }
            if (!processedStream?.getAudioTracks().length) {
                return this.fallbackRNNoiseSuppression(stream, processor, request);
            }

            processor.setNoiseSuppression(localStorageSettings.mic_noise_suppression);
            switchNoiseSuppression.checked = processor.noiseSuppressionEnabled;
            this.syncNativeNoiseSuppression(processor);
            processor.onError = (error) => {
                console.warn('RNNoise processing failed:', error);
                // The raw mic may have been re-captured to switch browser noise suppression
                this.fallbackRNNoiseSuppression(processor.mediaStream || stream, processor, request).catch((err) => {
                    console.warn('RNNoise fallback failed:', err);
                });
            };

            if (typeof labelNoiseSuppression !== 'undefined') {
                labelNoiseSuppression.style.color = processor.noiseSuppressionEnabled
                    ? 'var(--state-on)'
                    : 'var(--ink)';
            }

            return processedStream;
        } catch (err) {
            console.warn('RNNoiseProcessor failed, using original stream:', err);
            return this.fallbackRNNoiseSuppression(stream, processor, request);
        }
    }

    async fallbackRNNoiseSuppression(stream, processor, request) {
        const isCurrent = () => request === this.noiseSuppressionRequest && processor === this.RNNoiseProcessor;
        if (!isCurrent()) return null;
        const processedStream = processor?.processedStream;
        processor?.stopProcessing();
        this.handleRNNoiseNotSupported();
        if (typeof labelNoiseSuppression !== 'undefined') labelNoiseSuppression.style.color = 'var(--ink)';
        let nativeSuppressionEnabled = false;
        const track = stream.getAudioTracks()[0];
        try {
            await track.applyConstraints({ ...track.getConstraints?.(), noiseSuppression: true });
            nativeSuppressionEnabled = track.getSettings?.().noiseSuppression === true;
        } catch (err) {
            console.warn('Browser noise suppression could not be enabled:', err);
        }
        if (!isCurrent()) return null;

        const producerId = this.producerLabel.get(mediaType.audio);
        const producer = this.producers.get(producerId);
        if (processedStream && this.localAudioStream === processedStream && producer) {
            track.enabled = !producer.paused;
            const processedTrack = producer.track;
            await producer.replaceTrack({ track });
            // Producers use stopTracks: false, so release the replaced processed track explicitly
            if (processedTrack && processedTrack !== track) processedTrack.stop();
            if (!isCurrent()) return null;
            this.localAudioStream = stream;
            const audioElement = this.getId(producerId);
            if (audioElement) audioElement.srcObject = stream;
            this.syncRecordingAudio();
            getMicrophoneVolumeIndicator(stream);
        }
        userLog(
            'warning',
            nativeSuppressionEnabled
                ? 'Noise suppression is not supported on this device. Using default WebRTC noise suppression instead.'
                : 'Noise suppression could not be enabled. Using the microphone without noise suppression.',
            'top-end',
            6000
        );
        return stream;
    }

    isRNNoiseSuppressionSelected() {
        return !!(
            BUTTONS.settings.customNoiseSuppression &&
            this.isRNNoiseSupported &&
            localStorageSettings.mic_noise_suppression
        );
    }

    setNoiseSuppression(enabled) {
        const processor = this.RNNoiseProcessor;
        if (!processor) return;
        processor.setNoiseSuppression(enabled);
        return this.syncNativeNoiseSuppression(processor);
    }

    // RNNoise and browser noise suppression are mutually exclusive on the raw capture track:
    // native suppression is turned off while RNNoise suppresses, and back on when RNNoise is switched off.
    // Updates are chained so rapid toggles always settle on the latest RNNoise state.
    syncNativeNoiseSuppression(processor = this.RNNoiseProcessor) {
        const isCurrent = () => !!processor && processor === this.RNNoiseProcessor && processor.isProcessing !== false;
        const run = async () => {
            if (!isCurrent()) return;
            const track = processor.mediaStream?.getAudioTracks?.()[0];
            if (!track || track.readyState === 'ended' || typeof track.applyConstraints !== 'function') return;
            const wanted = !processor.noiseSuppressionEnabled;
            if (track.getSettings?.().noiseSuppression === wanted) return;
            const supported = track.getCapabilities?.().noiseSuppression;
            if (Array.isArray(supported) && !supported.includes(wanted)) {
                console.warn('Browser noise suppression cannot be changed on this device', { wanted, supported });
                return;
            }
            try {
                await track.applyConstraints({ ...track.getConstraints?.(), noiseSuppression: wanted });
            } catch (err) {
                console.warn('Browser noise suppression could not be updated live:', err);
            }
            if (!isCurrent()) return;
            const applied = track.getSettings?.().noiseSuppression;
            if (applied === undefined || applied === wanted) return;
            // Chromium ignores audio processing changes via applyConstraints (crbug.com/390804131): re-capture the mic
            await this.recaptureNoiseSuppressionInput(processor, track, wanted, isCurrent);
        };
        const sync = async () => {
            await run();
            if (!isCurrent()) return;
            console.log('Noise suppression state', {
                rnnoise: processor.noiseSuppressionEnabled,
                native:
                    processor.mediaStream?.getAudioTracks?.()[0]?.getSettings?.().noiseSuppression ?? 'not reported',
            });
        };
        this.nativeNoiseSuppressionSync = (this.nativeNoiseSuppressionSync || Promise.resolve()).then(sync, sync);
        return this.nativeNoiseSuppressionSync;
    }

    async recaptureNoiseSuppressionInput(processor, track, wanted, isCurrent) {
        const deviceId = track.getSettings?.().deviceId;
        const getMic = (id) => {
            const { audio } = this.getAudioConstraints(id);
            return navigator.mediaDevices.getUserMedia({ audio: { ...audio, noiseSuppression: wanted } });
        };
        // Chromium hands back the already open source (and its processing) while the old track is live: release it first
        track.stop();
        let stream;
        try {
            stream = await getMic(deviceId);
        } catch (err) {
            console.warn('Microphone re-capture failed, retrying without device id:', err);
            try {
                stream = await getMic();
            } catch (retryErr) {
                console.warn('Browser noise suppression could not be updated:', retryErr);
                return;
            }
        }
        if (!isCurrent() || processor.mediaStream?.getAudioTracks?.()[0] !== track || !processor.replaceInput(stream)) {
            stream.getTracks().forEach((t) => t.stop());
            return;
        }
        const applied = stream.getAudioTracks()[0]?.getSettings?.().noiseSuppression;
        if (applied !== undefined && applied !== wanted) {
            console.warn('Browser noise suppression did not change', { wanted, applied });
        }
    }

    disableRNNoiseSuppression(stopInput = true) {
        this.noiseSuppressionRequest++;
        const processor = this.RNNoiseProcessor;
        this.RNNoiseProcessor = null;
        if (processor) {
            try {
                processor.stopProcessing(stopInput);
            } catch (err) {
                // ignore
            }
            console.warn('RNNoiseProcessor already initialized, stopping previous instance.');
        }
    }

    // ####################################################
    // AUDIO/VIDEO/SCREEN CONSTRAINTS
    // ####################################################

    getAudioConstraints(deviceId) {
        // Use built-in WebRTC noise suppression unless RNNoise is available and selected by the user
        const useBuiltInNoiseSuppression = !this.isRNNoiseSuppressionSelected();

        const audioConstraints = {
            echoCancellation: true,
            autoGainControl: true,
            noiseSuppression: useBuiltInNoiseSuppression,
        };
        /* 
        deviceId handling is platform-dependent:
            - iOS Safari: routing is OS-controlled; ignore deviceId.
            - Mobile (Android): best-effort with `ideal`.
            - Desktop: `exact` is reliable.
        */
        if (deviceId) {
            if (this.isMobileSafari) {
                // ignore
            } else if (this.isMobileDevice) {
                audioConstraints.deviceId = { ideal: deviceId };
            } else {
                audioConstraints.deviceId = { exact: deviceId };
            }
        }

        return {
            audio: audioConstraints,
        };
    }

    getCameraConstraints() {
        camera = camera == 'user' ? 'environment' : 'user';
        if (camera != 'user') this.camVideo = { facingMode: { exact: camera } };
        else this.camVideo = true;
        return {
            audio: false,
            video: this.camVideo,
        };
    }

    getResolutionMap() {
        return {
            qvga: [320, 240],
            '360p': [640, 360],
            vga: [640, 480],
            hd: [1280, 720],
            fhd: [1920, 1080],
            '2k': [2560, 1440],
            '4k': [3840, 2160],
            '6k': [6144, 3456],
            '8k': [7680, 4320],
        };
    }

    // Offer only the video qualities the camera supports (all of them when the browser can't tell)
    async limitVideoQualityToCamera(stream) {
        const videoTrack = stream.getVideoTracks()[0];
        const { width, height } = videoTrack?.getCapabilities?.() || {};
        // Width and height can be swapped on mobile: compare the long and the short side
        const maxSides = [width?.max || Infinity, height?.max || Infinity];
        const maxLong = Math.max(...maxSides);
        const maxShort = Math.min(...maxSides);
        const resolutionMap = this.getResolutionMap();

        for (const option of videoQuality.options) {
            const resolution = resolutionMap[option.value];
            const unsupported =
                !!resolution && (Math.max(...resolution) > maxLong || Math.min(...resolution) > maxShort);
            option.hidden = unsupported;
            option.disabled = unsupported; // Safari still lists hidden options
        }

        if (!videoQuality.options[videoQuality.selectedIndex]?.disabled) return;

        // The new camera can't do the selected quality
        videoQuality.value = 'default';
        try {
            await videoTrack.applyConstraints(this.getVideoConstraints().video);
        } catch (err) {
            console.warn('Unable to apply the default video quality', err);
        }
    }

    getVideoConstraints(deviceId) {
        const selectedValue = this.getSelectedIndexValue(videoFps);
        const customFrameRate = parseInt(selectedValue, 10);

        const resolutionMap = this.getResolutionMap();

        // Default to HD on desktop and to a lighter profile on mobile, unless the server sets them
        const defaultResolution = resolutionMap[this.defaultVideoQuality] || [1280, 720];
        const defaultFrameRate = this.defaultVideoFps;

        const [width, height] = resolutionMap[videoQuality.value] || defaultResolution;

        const constraints = {
            width: { ideal: width },
            height: { ideal: height },
            frameRate: { ideal: customFrameRate || defaultFrameRate },
        };

        if (deviceId) {
            constraints.deviceId = { exact: deviceId };
        }

        return {
            audio: false,
            video: constraints,
        };
    }

    getScreenConstraints() {
        const selectedValue = this.getSelectedIndexValue(screenFps);
        const customFrameRate = parseInt(selectedValue, 10);

        const screenResolutionMap = this.getResolutionMap();
        const resolution = screenResolutionMap[screenQuality.value];

        const videoConstraints = {
            frameRate: { ideal: customFrameRate || 30 },
        };

        if (resolution) {
            const [width, height] = resolution;
            videoConstraints.width = { ideal: width };
            videoConstraints.height = { ideal: height };
        }

        return {
            audio: true,
            video: videoConstraints,
        };
    }

    // ####################################################
    // WEBCAM ENCODING
    // ####################################################

    getWebCamEncoding() {
        let encodings;
        let codec;

        console.log('WEBCAM ENCODING', {
            forceVP8: this.forceVP8,
            forceVP9: this.forceVP9,
            forceH264: this.forceH264,
            forceAV1: this.forceAV1,
            numSimulcastStreamsWebcam: this.numSimulcastStreamsWebcam,
            enableWebcamLayers: this.enableWebcamLayers,
            webcamScalabilityMode: this.webcamScalabilityMode,
            rtpCapabilitiesCodecs: this.device.rtpCapabilities.codecs,
        });

        if (this.forceVP8) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/vp8');
            if (!codec) throw new Error('Desired VP8 codec+configuration is not supported');
        } else if (this.forceH264) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/h264');
            if (!codec) throw new Error('Desired H264 codec+configuration is not supported');
        } else if (this.forceVP9) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/vp9');
            if (!codec) throw new Error('Desired VP9 codec+configuration is not supported');
        } else if (this.forceAV1) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/av1');
            if (!codec) throw new Error('Desired AV1 codec+configuration is not supported');
        }

        if (this.enableWebcamLayers) {
            console.log('WEBCAM SIMULCAST/SVC ENABLED');

            const firstVideoCodec = this.device.rtpCapabilities.codecs.find((c) => c.kind === 'video');
            console.log('WEBCAM ENCODING: first codec available', { firstVideoCodec: firstVideoCodec });

            const { topMaxBitrate, midMaxBitrate, lowMaxBitrate, numSimulcastStreams } = this.getWebcamLayersConfig();

            // If VP9 is the only available video codec then use SVC.
            if (
                ((this.forceVP9 || this.forceAV1) && codec) ||
                (firstVideoCodec?.mimeType &&
                    ['video/vp9', 'video/av1'].includes(firstVideoCodec.mimeType.toLowerCase()))
            ) {
                console.log('WEBCAM ENCODING: VP9 or AV1 with SVC');
                encodings = [
                    {
                        maxBitrate: topMaxBitrate,
                        scalabilityMode: this.webcamScalabilityMode || 'L3T3_KEY',
                    },
                ];
            } else {
                console.log('WEBCAM ENCODING: VP8 or H264 with simulcast');
                encodings = [
                    {
                        scaleResolutionDownBy: 1,
                        maxBitrate: topMaxBitrate,
                        scalabilityMode: this.webcamScalabilityMode || 'L1T3',
                    },
                ];
                if (numSimulcastStreams > 1) {
                    encodings.unshift({
                        scaleResolutionDownBy: 2,
                        maxBitrate: midMaxBitrate,
                        scalabilityMode: this.webcamScalabilityMode || 'L1T3',
                    });
                }
                if (numSimulcastStreams > 2) {
                    encodings.unshift({
                        scaleResolutionDownBy: 4,
                        maxBitrate: lowMaxBitrate,
                        scalabilityMode: this.webcamScalabilityMode || 'L1T3',
                    });
                }
            }
        }
        return { encodings, codec };
    }

    getWebcamLayersConfig() {
        if (!this.isMobileDevice) {
            return {
                topMaxBitrate: 5000000,
                midMaxBitrate: 1000000,
                lowMaxBitrate: 500000,
                numSimulcastStreams: this.numSimulcastStreamsWebcam,
            };
        }
        const [width] = this.getResolutionMap()[videoQuality.value] || [];
        const isHdOrHigher = width >= 1280;
        const numSimulcastStreams = this.numSimulcastStreamsWebcamMobile;
        return {
            topMaxBitrate: isHdOrHigher ? this.mobileWebcamMaxBitrateHD : this.mobileWebcamMaxBitrate,
            // With 2 streams the half-resolution layer is the lowest one
            midMaxBitrate: numSimulcastStreams > 2 ? this.mobileWebcamMaxBitrate / 2 : this.mobileWebcamLowMaxBitrate,
            lowMaxBitrate: this.mobileWebcamLowMaxBitrate,
            numSimulcastStreams,
        };
    }

    // ####################################################
    // SCREEN ENCODING
    // ####################################################

    getScreenEncoding() {
        let encodings;
        let codec;

        console.log('SCREEN ENCODING', {
            forceVP8: this.forceVP8,
            forceVP9: this.forceVP9,
            forceH264: this.forceH264,
            forceAV1: this.forceAV1,
            numSimulcastStreamsSharing: this.numSimulcastStreamsSharing,
            enableSharingLayers: this.enableSharingLayers,
            sharingScalabilityMode: this.sharingScalabilityMode,
            rtpCapabilitiesCodecs: this.device.rtpCapabilities.codecs,
        });

        if (this.forceVP8) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/vp8');
            if (!codec) throw new Error('Desired VP8 codec+configuration is not supported');
        } else if (this.forceH264) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/h264');
            if (!codec) throw new Error('Desired H264 codec+configuration is not supported');
        } else if (this.forceVP9) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/vp9');
            if (!codec) throw new Error('Desired VP9 codec+configuration is not supported');
        } else if (this.forceAV1) {
            codec = this.device.rtpCapabilities.codecs.find((c) => c.mimeType.toLowerCase() === 'video/av1');
            if (!codec) throw new Error('Desired AV1 codec+configuration is not supported');
        }

        if (this.enableSharingLayers) {
            console.log('SCREEN SIMULCAST/SVC ENABLED');

            const firstVideoCodec = this.device.rtpCapabilities.codecs.find((c) => c.kind === 'video');
            console.log('SCREEN ENCODING: first codec available', { firstVideoCodec: firstVideoCodec });

            // If VP9 is the only available video codec then use SVC.
            if (
                ((this.forceVP9 || this.forceAV1) && codec) ||
                (firstVideoCodec?.mimeType &&
                    ['video/vp9', 'video/av1'].includes(firstVideoCodec.mimeType.toLowerCase()))
            ) {
                console.log('SCREEN ENCODING: VP9 or AV1 with SVC');
                encodings = [
                    {
                        maxBitrate: 5000000,
                        scalabilityMode: this.sharingScalabilityMode || 'L3T3',
                        dtx: true,
                    },
                ];
            } else {
                console.log('SCREEN ENCODING: VP8 or H264 with simulcast.');
                encodings = [
                    {
                        scaleResolutionDownBy: 1,
                        maxBitrate: 5000000,
                        scalabilityMode: this.sharingScalabilityMode || 'L1T3',
                        dtx: true,
                    },
                ];
                if (this.numSimulcastStreamsSharing > 1) {
                    encodings.unshift({
                        scaleResolutionDownBy: 2,
                        maxBitrate: 1000000,
                        scalabilityMode: this.sharingScalabilityMode || 'L1T3',
                        dtx: true,
                    });
                }
                if (this.numSimulcastStreamsSharing > 2) {
                    encodings.unshift({
                        scaleResolutionDownBy: 4,
                        maxBitrate: 500000,
                        scalabilityMode: this.sharingScalabilityMode || 'L1T3',
                        dtx: true,
                    });
                }
            }
        } else {
            // No simulcast or SVC enabled.
            encodings = [
                {
                    scaleResolutionDownBy: 1,
                    maxBitrate: 5000000,
                    dtx: true,
                },
            ];
        }
        return { encodings, codec };
    }

    // ####################################################
    // HELPERS
    // ####################################################

    createButton(id, className) {
        const button = document.createElement('button');
        button.id = id;
        button.className = className;
        return button;
    }

    // Microphone and raised hand status in the tile corner: unlike the menu bar, visible without hovering.
    // audioBtn is null for sources without a microphone to mute (WHIP, IP cameras)
    createTileBadges(audioBtn, handIcon, canClick) {
        const badges = document.createElement('div');
        badges.className = 'tile-badges';
        badges.addEventListener('click', (e) => e.stopPropagation());
        if (audioBtn) {
            audioBtn.disabled = !canClick;
            badges.appendChild(audioBtn);
        }
        badges.appendChild(handIcon);
        return badges;
    }

    // Same time as in the menu bar, in the tile corner while the controls are centered
    createTileSessionTime() {
        const time = document.createElement('span');
        time.className = 'current-session-time notranslate tile-session-time';
        return time;
    }

    createVideoLoader(id) {
        const loader = document.createElement('div');
        loader.id = id;
        loader.className = 'video-loader';
        loader.innerHTML = renderRoomTemplate('videoLoaderTemplate');
        return loader;
    }

    hideVideoLoader(container) {
        const loader = container.querySelector('.video-loader');
        if (loader) loader.style.display = 'none';
    }

    hideVideoLoaderOnPlay(videoElem) {
        const container = videoElem.parentElement;
        if (!container) return;
        const hide = () => {
            this.hideVideoLoader(container);
            videoElem.removeEventListener('playing', hide);
        };
        videoElem.addEventListener('playing', hide);
    }

    createElement(id, type, className) {
        const element = document.createElement(type);
        element.id = id;
        element.className = className;
        return element;
    }

    getConsumerIdByProducerId(producerId) {
        const mappedConsumerId = this.consumersProducer.get(producerId);
        if (mappedConsumerId) return mappedConsumerId;
        for (let [consumerId, consumer] of this.consumers.entries()) {
            if (consumer.producerId === producerId) {
                return consumerId;
            }
        }
        return null;
    }

    getProducerIdByConsumerId(consumerId) {
        const consumer = this.consumers.get(consumerId);
        if (consumer) {
            return consumer.producerId;
        }
        return null;
    }

    // ####################################################
    // PRODUCER
    // ####################################################

    handleHideMe() {
        const myScreenWrap = this.getId(this.screenProducerId + '__video');
        const myVideoWrap = this.getId(this.videoProducerId + '__video');
        const myVideoWrapOff = this.getId(this.peer_id + '__videoOff');
        const myVideoPinBtn = this.getId(this.videoProducerId + '__pin');
        const myScreenPinBtn = this.getId(this.screenProducerId + '__pin');
        console.log('handleHideMe', {
            isHideMeActive: isHideMeActive,
            myScreenWrap: myScreenWrap ? myScreenWrap.id : null,
            myVideoWrap: myVideoWrap ? myVideoWrap.id : null,
            myVideoWrapOff: myVideoWrapOff ? myVideoWrapOff.id : null,
            myVideoPinBtn: myVideoPinBtn ? myVideoPinBtn.id : null,
            myScreenPinBtn: myScreenPinBtn ? myScreenPinBtn.id : null,
        });
        if (myScreenWrap) myScreenWrap.style.display = isHideMeActive ? 'none' : 'block';
        // Unpin only my own tiles: with someone else on the stage the click would pin me instead
        const isPinned = (id) => this.isVideoPinned && this.pinnedVideoPlayerId === id;
        if (isHideMeActive && myVideoPinBtn && isPinned(this.videoProducerId)) myVideoPinBtn.click();
        if (isHideMeActive && myScreenPinBtn && isPinned(this.screenProducerId)) myScreenPinBtn.click();
        if (myVideoWrap) myVideoWrap.style.display = isHideMeActive ? 'none' : 'block';
        if (myVideoWrapOff) myVideoWrapOff.style.display = isHideMeActive ? 'none' : 'block';
        hideMeIcon.className = isHideMeActive ? html.hideMeOn : html.hideMeOff;
        hideMeIcon.style.color = isHideMeActive ? 'var(--state-on)' : 'var(--ink)';
        isHideMeActive ? this.sound('left') : this.sound('joined');
        typeof applyParticipantGridVisibility === 'function' ? applyParticipantGridVisibility() : resizeVideoMedia();
    }

    producerExist(type) {
        return this.producerLabel.has(type);
    }

    // Raw microphone track (before RNNoise), so other consumers never need to open the device a second time
    getMicrophoneInputTrack() {
        if (!this.producerLabel.has(mediaType.audio)) return null;
        const processor = this.RNNoiseProcessor;
        const stream = processor?.isProcessing ? processor.mediaStream : this.localAudioStream;
        const track = stream?.getAudioTracks?.()[0];
        return track?.readyState === 'live' ? track : null;
    }

    closeThenProduce(type, deviceId = null, swapCamera = false) {
        const previousCamera = camera;
        this.closeProducer(type, 'closeThenProduce');
        setTimeout(async function () {
            try {
                await rc.produce(type, deviceId, swapCamera);
            } catch (err) {
                console.error('closeThenProduce error, restoring previous camera', err);
                if (swapCamera) {
                    camera = previousCamera;
                    try {
                        await rc.produce(type, deviceId, false);
                    } catch (restoreErr) {
                        console.error('Failed to restore previous camera', restoreErr);
                    }
                }
            }
        }, 1000);
    }

    async handleProducer(id, type, stream) {
        let elem, vb, vp, ts, d, p, i, au, pip, ha, fs, pm, pb, pn, pv, mv, st, dw, cl, ri;
        switch (type) {
            case mediaType.video:
            case mediaType.screen:
                let isScreen = type === mediaType.screen;
                this.removeVideoOff(this.peer_id);

                d = document.createElement('div');
                d.className = 'Camera';
                d.id = id + '__video';
                d.dataset.peerId = this.peer_id;
                d.dataset.mediaType = type;
                d.dataset.cameraOff = 'false';

                elem = document.createElement('video');
                elem.setAttribute('id', id);
                elem.setAttribute('volume', this.peer_id + '___pVolume');
                !isScreen && elem.setAttribute('name', this.peer_id);
                elem.setAttribute('playsinline', true);
                elem.controls = isVideoControlsOn;
                elem.autoplay = true;
                elem.muted = true;
                elem.volume = 0;
                elem.style.objectFit = isScreen || isBroadcastingEnabled ? 'contain' : 'var(--videoObjFit)';

                const localVideoLoader = this.createVideoLoader(id + '__loader');

                vb = document.createElement('div');
                vb.id = id + '__vb';
                vb.className = `videoMenuBar ${isScreen ? '' : 'tile-center-bar '}hidden`;

                pip = this.createButton(id + '__pictureInPicture', html.pip);
                ha = this.createButton(id + '__hideALL', html.hideALL + ' focusMode');
                fs = this.createButton(id + '__fullScreen', html.fullScreen);
                ts = this.createButton(id + '__snapshot', html.snapshot);
                mv = this.createButton(id + '__mirror', html.mirror);
                dw = this.createButton(id + '__draw', html.draw);
                cl = this.createButton(id + '__camLayout', html.camLayout);
                pn = this.createButton(id + '__pin', html.pin);
                st = this.createElement(
                    id + '__sessionTime',
                    'span',
                    'current-session-time notranslate navbar-session-time'
                );
                vp = this.createButton(this.peer_id + '__vp', html.videoPrivacy);
                au = this.createButton(
                    this.peer_id + '__audio',
                    this.peer_info.peer_audio ? html.audioOn : html.audioOff
                );
                au.style.cursor = 'default';

                p = document.createElement('p');
                p.id = this.peer_id + '__name';
                p.className = html.userName;
                this.setPeerNameWithPresenter(p, isPresenter, this.peer_name);
                p.appendChild(this.createSelfNameLabel());

                ri = this.createElement(this.peer_id + '__recIndicator', 'span', 'rec-indicator');
                ri.innerHTML = '🔴 ';
                p.appendChild(ri);
                if (this._isRecording) ri.classList.add('active');

                i = document.createElement('i');
                i.id = this.peer_id + '__hand';
                i.className = html.userHand;
                i.style.display = this.peer_info.peer_hand ? 'inline-flex' : 'none';

                pm = document.createElement('div');
                pb = document.createElement('div');
                pm.setAttribute('id', this.peer_id + '_pitchMeter');
                pb.setAttribute('id', this.peer_id + '_pitchBar');
                pm.className = 'speechbar';
                pb.className = 'bar';
                pb.style.height = '1%';
                pm.appendChild(pb);

                pv = document.createElement('input');
                pv.id = this.peer_id + '___pVolume';
                pv.type = 'range';
                pv.min = 0;
                pv.max = 100;
                pv.value = 100;

                BUTTONS.producerVideo.audioVolumeInput && vb.appendChild(pv);
                BUTTONS.producerVideo.videoPrivacyButton && !isScreen && vb.appendChild(vp);
                BUTTONS.producerVideo.snapShotButton && vb.appendChild(ts);
                BUTTONS.producerVideo.videoPictureInPicture &&
                    this.isVideoPictureInPictureSupported &&
                    vb.appendChild(pip);

                // Local dropdown menu
                const myDropdownDiv = document.createElement('div');
                const myDropdownBtn = this.createButton(id + '__dropdownBtn', html.expand);
                const myDropdownContent = document.createElement('div');
                myDropdownDiv.className = 'navbar-dropdown';
                myDropdownContent.className = 'navbar-dropdown-content';

                BUTTONS.producerVideo.pinVideoButton &&
                    !this.isMobileDevice &&
                    myDropdownContent.appendChild(this.createResponsiveDropdownItem(pn, 'Pin Video', 'compact'));
                BUTTONS.producerVideo.focusVideoButton &&
                    myDropdownContent.appendChild(this.createResponsiveDropdownItem(ha, 'Focus Mode'));
                BUTTONS.producerVideo.videoPictureInPicture &&
                    this.isVideoPictureInPictureSupported &&
                    myDropdownContent.appendChild(this.createResponsiveDropdownItem(pip, 'Picture in Picture'));
                BUTTONS.producerVideo.snapShotButton &&
                    myDropdownContent.appendChild(this.createResponsiveDropdownItem(ts, 'Take Snapshot'));
                BUTTONS.producerVideo.videoPrivacyButton &&
                    !isScreen &&
                    myDropdownContent.appendChild(this.createResponsiveDropdownItem(vp, 'Video Privacy'));
                BUTTONS.producerVideo.drawingButton &&
                    isScreen &&
                    myDropdownContent.appendChild(this.createResponsiveDropdownItem(dw, 'Draw', 'main'));
                isScreen && myDropdownContent.appendChild(this.createResponsiveDropdownItem(cl, 'Camera Layout'));
                BUTTONS.producerVideo.audioVolumeInput &&
                    myDropdownContent.appendChild(
                        this.createResponsiveDropdownRangeItem(pv, 'Volume', 'fa-volume-high')
                    );
                BUTTONS.producerVideo.videoMirrorButton &&
                    myDropdownContent.appendChild(
                        this.createDropdownItem(mv, 'Mirror', myDropdownContent, false, () =>
                            elem.classList.contains('mirror')
                        )
                    );
                BUTTONS.producerVideo.fullScreenButton &&
                    this.isVideoFullScreenSupported &&
                    myDropdownContent.appendChild(
                        isScreen
                            ? this.createResponsiveDropdownItem(fs, 'Full Screen', 'main', myDropdownContent)
                            : this.createDropdownItem(fs, 'Full Screen', myDropdownContent)
                    );

                myDropdownDiv.appendChild(myDropdownBtn);
                document.body.appendChild(myDropdownContent);
                myDropdownBtn._dropdownContent = myDropdownContent;
                this.handleDropdownEvents(myDropdownDiv, myDropdownBtn, myDropdownContent);

                vb.appendChild(myDropdownDiv);
                BUTTONS.producerVideo.fullScreenButton &&
                    this.isVideoFullScreenSupported &&
                    isScreen &&
                    vb.appendChild(fs);
                BUTTONS.producerVideo.audioVolumeInput && vb.appendChild(pv);
                BUTTONS.producerVideo.videoPrivacyButton && !isScreen && vb.appendChild(vp);
                BUTTONS.producerVideo.snapShotButton && vb.appendChild(ts);
                BUTTONS.producerVideo.videoPictureInPicture &&
                    this.isVideoPictureInPictureSupported &&
                    vb.appendChild(pip);
                BUTTONS.producerVideo.drawingButton && isScreen && vb.appendChild(dw);
                isScreen && vb.appendChild(cl);
                BUTTONS.producerVideo.focusVideoButton && vb.appendChild(ha);
                if (BUTTONS.producerVideo.pinVideoButton) this.appendPinButton(vb, pn);

                !isScreen && vb.appendChild(st);

                d.appendChild(elem);
                d.appendChild(localVideoLoader);
                d.appendChild(pm);
                d.appendChild(p);

                d.appendChild(vb);
                !isScreen && d.appendChild(this.createTileSessionTime());
                d.appendChild(this.createTileBadges(au, i, BUTTONS.producerVideo.muteAudioButton));
                vb.addEventListener('click', (e) => e.stopPropagation());

                this.videoMediaContainer.appendChild(d);
                if (typeof applyParticipantGridVisibility === 'function') applyParticipantGridVisibility();

                await this.attachMediaStream(elem, stream, type, 'Producer');

                this.myVideoEl = elem;
                this.isVideoPictureInPictureSupported && this.handlePIP(elem.id, pip.id);
                this.isVideoFullScreenSupported && this.handleFS(elem.id, fs.id);
                this.handleVB(d.id, vb.id);
                this.handleDD(elem.id, this.peer_id, true);
                this.handleTS(elem.id, ts.id);
                this.handleMV(elem.id, mv.id);
                this.handleHA(ha.id, d.id);
                BUTTONS.producerVideo.drawingButton && isScreen && this.handleDW(dw.id, d.id);
                isScreen && this.handleCL(cl.id);
                this.handlePN(elem.id, pn.id, d.id, isScreen);
                isScreen && this.autoPinLocalScreenShare(id);
                this.handleZV(elem.id, d.id, this.peer_id);
                this.handlePV(id, pv.id);

                this.setAV(
                    this.audioConsumers.get(this.peer_id + '___pVolume'),
                    this.peer_id + '___pVolume',
                    this.peer_info.peer_audio_volume
                );

                if (!isScreen) this.handleVP(elem.id, vp.id);

                this.popupPeerInfo(p.id, this.peer_info);
                this.checkPeerInfoStatus(this.peer_info);

                this.setTippy(pn.id, 'Toggle Pin', 'bottom');
                this.setTippy(ha.id, 'Toggle Focus mode', 'bottom');
                this.setTippy(pip.id, 'Toggle picture in picture', 'bottom');
                this.setTippy(ts.id, 'Snapshot', 'bottom');
                BUTTONS.producerVideo.drawingButton &&
                    isScreen &&
                    this.setTippy(dw.id, 'Enable screen drawing', 'bottom');
                isScreen && this.setTippy(cl.id, 'Toggle camera layout', 'bottom');
                this.setTippy(vp.id, 'Toggle video privacy', 'bottom');
                this.setTippy(au.id, 'Audio status', 'bottom');

                handleAspectRatio();
                console.log('[addProducer] Video-element-count', this.videoMediaContainer.childElementCount);
                break;
            case mediaType.audio:
                elem = document.createElement('audio');
                elem.setAttribute('id', id);
                elem.setAttribute('name', 'LOCAL-AUDIO');
                elem.setAttribute('volume', this.peer_id + '___pVolume');
                elem.controls = false;
                elem.autoplay = true;
                elem.muted = true;
                elem.volume = 0;
                this.myAudioEl = elem;
                this.localAudioEl.appendChild(elem);

                await this.attachMediaStream(elem, stream, type, 'Producer');

                const audioConsumerId = this.peer_id + '___pVolume';
                this.audioConsumers.set(audioConsumerId, elem.id);

                this.setAV(elem.id, audioConsumerId, this.peer_info.peer_audio_volume);
                this.handlePV(elem.id, audioConsumerId);

                console.log('[addProducer] audio-element-count', this.localAudioEl.childElementCount);
                break;
            case mediaType.audioTab:
                // Local monitor of the shared tab/system audio: always muted (no echo), kept for recording
                elem = document.createElement('audio');
                elem.setAttribute('id', id);
                elem.setAttribute('name', 'LOCAL-AUDIO');
                elem.controls = false;
                elem.autoplay = true;
                elem.muted = true;
                elem.volume = 0;
                this.localAudioEl.appendChild(elem);

                await this.attachMediaStream(elem, stream, type, 'Producer');

                console.log('[addProducer] audio-element-count', this.localAudioEl.childElementCount);
                break;
            default:
                break;
        }
        return elem;
    }

    async pauseProducer(type) {
        if (!this.producerLabel.has(type)) {
            return console.warn('There is no producer for this type ' + type);
        }

        const producer_id = this.producerLabel.get(type);
        this.producers.get(producer_id).pause();

        try {
            const response = await this.socket.request('pauseProducer', { producer_id, type });
            console.log('Producer paused', response);
        } catch (error) {
            console.error('Error pausing producer', error);
        }

        switch (type) {
            case mediaType.audio:
                this.event(_EVENTS.pauseAudio);
                break;
            case mediaType.video:
                this.event(_EVENTS.pauseVideo);
                break;
            case mediaType.screen:
                this.event(_EVENTS.pauseScreen);
                break;
            default:
                return;
        }
    }

    async resumeProducer(type) {
        if (!this.producerLabel.has(type)) {
            return console.warn('There is no producer for this type ' + type);
        }

        const producer_id = this.producerLabel.get(type);
        this.producers.get(producer_id).resume();

        try {
            const response = await this.socket.request('resumeProducer', { producer_id, type });
            console.log('Producer resumed', response);
        } catch (error) {
            console.error('Error resuming producer', error);
        }

        switch (type) {
            case mediaType.audio:
                this.event(_EVENTS.resumeAudio);
                break;
            case mediaType.video:
                this.event(_EVENTS.resumeVideo);
                break;
            case mediaType.screen:
                this.event(_EVENTS.resumeScreen);
                break;
            default:
                return;
        }
    }

    closeProducer(type, event = 'Close Producer') {
        if (type === mediaType.audio) {
            this.microphoneRequest++;
            this.disableRNNoiseSuppression();
        }
        if (!this.producerLabel.has(type)) {
            return console.warn('There is no producer for this type ' + type);
        }

        const producer_id = this.producerLabel.get(type);
        const producer = this.producers.get(producer_id);

        // The producer sends the processed track: also release the camera feeding the effects/background
        if (type === mediaType.video) {
            this.releaseVideoEffectsSource();
            this.releaseVideoBackgroundSource();
        }

        // Stop all tracks of the producer's stream
        if (producer && producer.track) {
            try {
                producer.track.stop();
            } catch (err) {
                console.warn('Error stopping producer track:', err);
            }
        }

        const data = {
            peer_name: this.peer_name,
            producer_id: producer_id,
            type: type,
            status: false,
        };
        console.log(`${event} ${type}`, data);

        this.socket.emit('producerClosed', data);

        this.producers.get(producer_id).close();
        this.producers.delete(producer_id);
        this.producerLabel.delete(type);

        console.log(`[${event}] - PRODUCER LABEL`, this.producerLabel);

        if (type === mediaType.video || type === mediaType.screen) {
            if (this.isVideoPinned && this.pinnedVideoPlayerId == producer_id) {
                this.removeVideoPinMediaContainer();
                this.scheduleParticipantViewRestore();
                console.log('Remove pin container due the Producer close', {
                    producer_id: producer_id,
                    producer_type: type,
                });
            }

            const video = this.getId(producer_id);
            this.removeVideoProducer(video, event);
        }

        if (type === mediaType.audio) {
            const audio = this.getId(producer_id);
            this.removeAudioProducer(audio, event);
        }

        if (type === mediaType.audioTab) {
            const auTab = this.getId(producer_id);
            this.removeAudioProducer(auTab, event);
        }

        switch (type) {
            case mediaType.audioTab:
                console.log('Closed audio tab');
                break;
            case mediaType.audio:
                this.setIsAudio(this.peer_id, false);
                this.event(_EVENTS.stopAudio);
                break;
            case mediaType.video:
                this.setIsVideo(false);
                this.event(_EVENTS.stopVideo);
                this.syncSettingsVideoPreview();
                break;
            case mediaType.screen:
                this.setIsScreen(false);
                this.event(_EVENTS.stopScreen);
                if (this.producerLabel.has(mediaType.audioTab)) {
                    this.closeProducer(mediaType.audioTab, event);
                }
                this.cleanupLocalFileShare();
                break;
            default:
                break;
        }
        if (event !== 'microphoneMuted') this.sound('left');
    }

    async produceScreenAudio(stream) {
        try {
            if (this.producerLabel.has(mediaType.audioTab)) {
                return console.warn('Producer already exists for this type ' + mediaType.audioTab);
            }

            const track = stream.getAudioTracks()[0];
            const params = {
                track,
                stopTracks: false, // see produce()
                appData: {
                    // Kept apart from the mic so receivers can control its volume separately
                    mediaType: mediaType.audioTab,
                },
            };

            const producerSa = await this.producerTransport.produce(params);

            console.log('PRODUCER SCREEN AUDIO', producerSa);

            this.producers.set(producerSa.id, producerSa);
            this.producerLabel.set(mediaType.audioTab, producerSa.id);

            console.log('[produceScreenAudio] - PRODUCER LABEL', this.producerLabel);

            await this.handleProducer(producerSa.id, mediaType.audioTab, stream);

            producerSa.on('trackended', () => {
                if (this.localFileShare) return;
                this.closeProducer(mediaType.audioTab, 'trackended');
            });

            producerSa.on('transportclose', () => {
                this.closeProducer(mediaType.audioTab, 'transportclose');
            });
        } catch (err) {
            console.error('Produce Screen Audio error:', err);
        }
    }

    // ####################################################
    // REMOVE PRODUCER VIDEO/AUDIO
    // ####################################################

    removeVideoProducer(video, event) {
        const d = this.getId(video.id + '__video');
        const vb = this.getId(video.id + '__vb');

        // Destroy drawing overlay if present
        if (d && typeof VideoDrawingOverlay !== 'undefined') {
            VideoDrawingOverlay.destroyById(d.id);
        }

        // Clean up dropdown menus appended to body
        if (vb) {
            const dropdownBtns = vb.querySelectorAll('[id$="_expandBtn"], [id$="__dropdownBtn"]');
            dropdownBtns.forEach((btn) => {
                if (btn._dropdownContent) {
                    btn._dropdownContent.remove();
                }
            });
        }

        video.srcObject.getTracks().forEach(function (track) {
            track.stop();
        });
        video.parentNode.removeChild(video);

        this.releaseScreenCamera(d);
        d.parentNode.removeChild(d);
        vb.parentNode.removeChild(vb);

        handleAspectRatio();

        console.log(`[${event}] Video-element-count`, this.videoMediaContainer.childElementCount);
    }

    removeAudioProducer(audio, event) {
        audio.srcObject.getTracks().forEach(function (track) {
            track.stop();
        });
        audio.parentNode.removeChild(audio);
        this.syncRecordingAudio();

        console.log(`[${event}] audio-element-count`, this.localAudioEl.childElementCount);
    }

    // ####################################################
    // CONSUMER
    // ####################################################

    async consume(producer_id, peer_name, peer_info, type) {
        let createdConsumer = null;
        const existingConsumerId = this.consumersProducer.get(producer_id);
        if (existingConsumerId && this.consumers.has(existingConsumerId)) {
            if (this.resumedConsumers.has(existingConsumerId)) return;
            const resumed = await this.resumeConsumerWithRetry(existingConsumerId, type);
            if (!resumed) {
                console.error('Reconcile: could not resume existing consumer, removing for recreate', {
                    producer_id,
                    consumer_id: existingConsumerId,
                    type,
                });
                this.removeConsumer(existingConsumerId, this.consumers.get(existingConsumerId).kind);
            } else if (this.consumers.get(existingConsumerId).kind === 'video') {
                this.observeVideoVisibility(existingConsumerId);
            }
            return;
        }

        if (this.consumingProducers.has(producer_id)) return;
        this.consumingProducers.add(producer_id);

        try {
            const { consumer, stream, kind } = await this.getConsumeStream(producer_id, peer_info.peer_id, type);
            createdConsumer = consumer;

            console.log('CONSUMER MEDIA TYPE ----> ' + type);
            console.log('CONSUMER', consumer);

            this.consumers.set(consumer.id, consumer);
            this.consumersProducer.set(producer_id, consumer.id);

            await this.handleConsumer(consumer.id, type, stream, peer_name, peer_info);

            // https://mediasoup.discourse.group/t/create-server-side-consumers-with-paused-true/244
            const resumed = await this.resumeConsumerWithRetry(consumer.id, type);
            if (!resumed) {
                console.error('Failed to resume consumer after retries, removing it for later reconcile', {
                    consumer_id: consumer.id,
                    producer_id,
                    type,
                });
                this.removeConsumer(consumer.id, kind);
                return;
            }
            // Only after the resume, so it can't undo a pause of a tile that is already hidden
            if (kind === 'video') this.observeVideoVisibility(consumer.id);

            if (kind === 'video' && isParticipantsListOpen) {
                await getRoomParticipants();
            }

            wbUpdate();

            this.editorUpdate();

            consumer.on('trackended', () => {
                console.log('Consumer track end', { id: consumer.id, type });
                this.removeConsumer(consumer.id, consumer.kind);
            });

            consumer.on('transportclose', () => {
                console.log('Consumer transport close', { id: consumer.id, type });
                this.removeConsumer(consumer.id, consumer.kind);
            });
        } catch (error) {
            if (error.code === 'PRODUCER_NOT_FOUND') {
                console.debug('Consume skipped: producer is no longer available', { producer_id, type });
                return;
            }

            console.error('Error in consume', error);

            if (createdConsumer && this.consumers.has(createdConsumer.id)) {
                this.removeConsumer(createdConsumer.id, createdConsumer.kind);
            }

            // Connection lost meanwhile: consumed again once it is back
            if (this.resumePending) return;

            popupHtmlMessage(null, image.network, 'Consume', error, 'center', false, false);
        } finally {
            this.consumingProducers.delete(producer_id);
        }
    }

    async resumeConsumerWithRetry(consumer_id, type) {
        try {
            const response = await this.socket.requestWithRetry('resumeConsumer', { consumer_id, type });
            this.resumedConsumers.add(consumer_id);
            console.log('Consumer resumed', { consumer_id, type, response });
            return true;
        } catch (error) {
            console.error('Error resuming consumer after retries', { consumer_id, type, error });
            return false;
        }
    }

    observeVideoVisibility(consumer_id) {
        this.videoVisibility?.observe(consumer_id, this.getId(consumer_id + '__video'));
    }

    // Picture-in-Picture windows show videos outside the page layout, keep them flowing
    isVideoTileForcedVisible(element) {
        if (typeof documentPictureInPicture !== 'undefined' && documentPictureInPicture.window) return true;
        const pipElement = document.pictureInPictureElement;
        return !!pipElement && !!element?.contains(pipElement);
    }

    // ####################################################
    // CONSUMER RECONCILIATION
    // ####################################################

    startConsumerReconcile(intervalMs = 30000) {
        if (this.consumerReconcileInterval) return;
        const schedule = () => {
            const delay = Math.round(intervalMs * (0.8 + Math.random() * 0.4));
            this.consumerReconcileInterval = setTimeout(async () => {
                await this.reconcileConsumers();
                if (this.consumerReconcileInterval) schedule();
            }, delay);
        };
        schedule();
        console.log('Consumer reconcile started', { intervalMs });
    }

    stopConsumerReconcile() {
        if (this.consumerReconcileInterval) {
            clearTimeout(this.consumerReconcileInterval);
            this.consumerReconcileInterval = null;
            console.log('Consumer reconcile stopped');
        }
    }

    async reconcileConsumers() {
        if (!this._isConnected || !this.socket || !this.socket.connected) return;
        if (this.RoomIsLocked && !this.RoomPasswordValid) return;
        if (this.RoomIsLobby && !this.RoomLobbyAccepted) return;
        if (this.consumerReconcileInProgress) return;
        this.consumerReconcileInProgress = true;
        try {
            const producers = await this.socket.request(
                'getProducers',
                { knownProducerIds: [...this.consumersProducer.keys()] },
                5000
            );
            await this.handleNewProducers(producers, true);
        } catch (error) {
            console.warn('Consumer reconcile failed', error);
        } finally {
            this.consumerReconcileInProgress = false;
        }
    }

    // ####################################################
    // DATA CHANNEL (Chat via mediasoup DataChannel)
    // ####################################################

    async initChatDataProducer() {
        if (!this.producerTransport) {
            console.warn('Producer transport not available, skipping chat DataProducer creation');
            return;
        }

        try {
            this.chatDataProducer = await this.producerTransport.produceData({
                ordered: true,
                maxRetransmits: 3,
                label: 'chat',
                appData: { type: 'chat' },
            });

            this.chatDataProducer.on('open', () => {
                console.log('✅ Chat DataProducer open');
            });

            this.chatDataProducer.on('close', () => {
                console.log('Chat DataProducer closed');
                this.chatDataProducer = null;
            });

            this.chatDataProducer.on('error', (error) => {
                console.error('Chat DataProducer error', error);
            });

            this.chatDataProducer.on('transportclose', () => {
                console.log('Chat DataProducer transport closed');
                this.chatDataProducer = null;
            });

            console.log('Chat DataProducer created', { id: this.chatDataProducer.id });
        } catch (error) {
            console.error('Failed to create chat DataProducer', error);
            this.chatDataProducer = null;
        }
    }

    async consumeData(dataProducerId, producerIdentity) {
        const transport = this.consumerTransport;
        if (!transport || transport.closed) {
            console.warn('Consumer transport not available, skipping DataConsumer creation');
            return;
        }

        // The sender identity comes from the server-announced DataProducer owner, never from the message body
        if (!producerIdentity?.peer_id || !producerIdentity?.peer_name) {
            console.warn('Missing DataProducer owner identity, skipping DataConsumer creation');
            return;
        }

        // Avoid duplicated chat messages when the same DataProducer is announced twice
        // (e.g. getDataProducers on join/recovery racing a newDataProducer broadcast)
        for (const existing of this.chatDataConsumers.values()) {
            if (existing.dataProducerId === dataProducerId && !existing.closed) return;
        }

        // Both announcements can arrive before the first consume completes: also skip in-flight requests
        const pendingKey = `${transport.id}:${dataProducerId}`;
        if (this.chatDataConsumersPending.has(pendingKey)) return;
        this.chatDataConsumersPending.add(pendingKey);

        try {
            const params = await this.socket.request('consumeData', {
                consumerTransportId: transport.id,
                dataProducerId,
            });

            if (!params || params.error) {
                console.warn('ConsumeData error', params?.error);
                return;
            }

            // The transport was recovered meanwhile: the server-side DataConsumer dies with the old transport,
            // and the getDataProducers sent after recovery re-consumes on the new one
            if (this.consumerTransport !== transport || transport.closed) {
                console.warn('Consumer transport changed while consuming data, skipping', { dataProducerId });
                return;
            }

            const dataConsumer = await transport.consumeData({
                id: params.id,
                dataProducerId: params.dataProducerId,
                sctpStreamParameters: params.sctpStreamParameters,
                label: params.label,
                protocol: params.protocol,
                appData: params.appData,
            });

            dataConsumer.on('message', (data) => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed && parsed.type === 'chat') {
                        // Override any client-supplied sender identity with the real DataProducer owner
                        const msg = {
                            ...parsed,
                            peer_id: producerIdentity.peer_id,
                            peer_name: producerIdentity.peer_name,
                            peer_avatar: producerIdentity.peer_avatar,
                        };
                        console.log('DataChannel chat message received', msg);
                        // The server can't filter this channel: while the chat is left to the presenters they don't use it
                        if (this.isChatForPresenters()) return;
                        // Drop messages that violate current moderator restrictions
                        const isPublicMessage = msg.to_peer_id === 'all';
                        const isAIMessage = ['ChatGPT', 'DeepSeek'].includes(msg.to_peer_id);
                        if (!isAIMessage) {
                            if (isPublicMessage && this._moderator.chat_cant_publicly) {
                                console.warn('Dropping DataChannel public message: disabled by moderator', msg);
                                return;
                            }
                            if (!isPublicMessage && this._moderator.chat_cant_privately) {
                                console.warn('Dropping DataChannel private message: disabled by moderator', msg);
                                return;
                            }
                        }
                        this.showMessage(msg);
                    }
                } catch (error) {
                    console.error('Failed to parse DataChannel message', error);
                }
            });

            dataConsumer.on('close', () => {
                console.log('DataConsumer closed', { id: dataConsumer.id });
                this.chatDataConsumers.delete(dataConsumer.id);
            });

            dataConsumer.on('error', (error) => {
                console.error('DataConsumer error', { id: dataConsumer.id, error });
            });

            dataConsumer.on('transportclose', () => {
                console.log('DataConsumer transport closed', { id: dataConsumer.id });
                this.chatDataConsumers.delete(dataConsumer.id);
            });

            this.chatDataConsumers.set(dataConsumer.id, dataConsumer);

            console.log('DataConsumer created', {
                id: dataConsumer.id,
                dataProducerId: params.dataProducerId,
                label: params.label,
            });
        } catch (error) {
            console.error('Failed to consume data', error);
        } finally {
            this.chatDataConsumersPending.delete(pendingKey);
        }
    }

    isChatDataChannelOpen() {
        return this.chatDataProducer && !this.chatDataProducer.closed && this.chatDataProducer.readyState === 'open';
    }

    sendChatDataChannelMessage(data) {
        if (!this.isChatDataChannelOpen()) return false;

        try {
            const message = JSON.stringify(data);
            this.chatDataProducer.send(message);
            return true;
        } catch (error) {
            console.error('Failed to send DataChannel message', error);
            return false;
        }
    }

    async getConsumeStream(producerId, peer_id, type) {
        if (!this.device) {
            throw new Error('Device not initialized');
        }

        // Use the same transport for the server request and the local consume, even if a
        // recovery swaps this.consumerTransport while the request is in flight
        const transport = this.consumerTransport;
        if (!transport) {
            throw new Error('Consumer transport not initialized');
        }

        const { rtpCapabilities } = this.device;

        const data = await this.socket.requestWithRetry('consume', {
            consumerTransportId: transport.id,
            rtpCapabilities,
            producerId,
            type,
        });

        const { id, kind, rtpParameters } = data;
        const codecOptions = {};
        const isScreenMedia = type == mediaType.screen || type == mediaType.audioTab;
        const streamId = peer_id + (isScreenMedia ? '-screen-sharing' : '-mic-webcam');
        const consumer = await transport.consume({
            id,
            producerId,
            kind,
            rtpParameters,
            codecOptions,
            streamId,
        });

        const stream = new MediaStream();
        stream.addTrack(consumer.track);

        return {
            consumer,
            stream,
            kind,
        };
    }

    async handleConsumer(id, type, stream, peer_name, peer_info) {
        let elem,
            vb,
            d,
            p,
            i,
            cm,
            au,
            pip,
            fs,
            ts,
            sf,
            sm,
            sv,
            gl,
            rcb,
            ban,
            ko,
            pb,
            pm,
            pv,
            pn,
            ha,
            hg,
            mv,
            dw,
            cl,
            role;

        let eDiv, eBtn, eVc; // expand buttons

        console.log('PEER-INFO', peer_info);

        const remotePeerId = peer_info.peer_id;
        const remoteIsScreen = type == mediaType.screen;
        const remotePeerAudio = peer_info.peer_audio;
        const remotePeerAudioVolume = peer_info.peer_audio_volume;
        const remotePrivacyOn = peer_info.peer_video_privacy;
        const remotePeerPresenter = peer_info.peer_presenter;
        // WHIP ingest (OBS, FFmpeg...) and IP cameras have no socket: they can't chat, receive files or obey peer actions
        const remoteIsWhip = this.isMediaOnlyPeer(peer_info);
        const canInteract = !remoteIsWhip;

        switch (type) {
            case mediaType.video:
            case mediaType.screen:
                this.removeVideoOff(remotePeerId);

                d = document.createElement('div');
                d.className = 'Camera';
                d.id = id + '__video';
                d.dataset.peerId = remotePeerId;
                d.dataset.mediaType = type;
                d.dataset.cameraOff = 'false';
                if (remoteIsWhip) d.dataset.whip = 'true';
                if (this.isIpCameraPeer(peer_info)) d.dataset.ipcam = 'true';

                elem = document.createElement('video');
                elem.setAttribute('id', id);
                elem.setAttribute('volumeBar', remotePeerId + '___pVolume');
                !remoteIsScreen && elem.setAttribute('name', remotePeerId);
                elem.setAttribute('playsinline', true);
                elem.controls = isVideoControlsOn;
                elem.autoplay = true;
                elem.muted = true;
                elem.className = '';
                elem.style.objectFit = remoteIsScreen || isBroadcastingEnabled ? 'contain' : 'var(--videoObjFit)';

                const remoteVideoLoader = this.createVideoLoader(id + '__loader');

                vb = document.createElement('div');
                vb.id = id + '__vb';
                vb.className = `videoMenuBar ${remoteIsScreen ? '' : 'tile-center-bar '}hidden`;

                eDiv = document.createElement('div');
                eDiv.className = 'navbar-dropdown';

                eBtn = this.createButton(
                    remotePeerId + (type === mediaType.screen ? '_screen_' : '_video_') + '_expandBtn',
                    html.expand
                );

                eVc = document.createElement('div');
                eVc.className = 'navbar-dropdown-content';
                eVc.id = remotePeerId + (type === mediaType.screen ? '_screen_' : '_video_') + '_videoExpandContent';

                pip = this.createButton(id + '__pictureInPicture', html.pip);
                mv = this.createButton(id + '__videoMirror', html.mirror);
                fs = this.createButton(id + '__fullScreen', html.fullScreen);
                ts = this.createButton(id + '__snapshot', html.snapshot);
                dw = this.createButton(id + '__draw', html.draw);
                cl = this.createButton(id + '__camLayout', html.camLayout);
                pn = this.createButton(id + '__pin', html.pin);
                ha = this.createButton(id + '__hideALL', html.hideALL + ' focusMode');
                hg = this.createButton(id + '___' + remotePeerId + '___hideFromGrid', html.hideFromGrid);
                sf = this.createButton(id + '___' + remotePeerId + '___sendFile', html.sendFile);
                sm = this.createButton(id + '___' + remotePeerId + '___sendMsg', html.sendMsg);
                sv = this.createButton(id + '___' + remotePeerId + '___sendVideo', html.sendVideo);
                cm = this.createButton(id + '___' + remotePeerId + '___video', html.videoOn);
                au = this.createButton(remotePeerId + '__audio', remotePeerAudio ? html.audioOn : html.audioOff);
                gl = this.createButton(id + '___' + remotePeerId + '___geoLocation', html.geolocation);
                rcb = this.createButton(id + '___' + remotePeerId + '___remoteControl', html.remoteControl);
                ban = this.createButton(id + '___' + remotePeerId + '___ban', html.ban);
                ko = this.createButton(id + '___' + remotePeerId + '___kickOut', html.kickOut);
                role = this.createButton(
                    id + '___' + remotePeerId + '___role',
                    remotePeerPresenter ? html.presenterRoleRemove : html.presenterRole
                );
                if (remotePeerPresenter) role.classList.add('presenter-role-active');

                i = document.createElement('i');
                i.id = remotePeerId + '__hand';
                i.className = html.userHand;
                i.style.display = peer_info.peer_hand ? 'inline-flex' : 'none';

                p = document.createElement('p');
                p.id = remotePeerId + '__name';
                p.className = html.userName;
                this.setPeerNameWithPresenter(
                    p,
                    remotePeerPresenter,
                    peer_name,
                    remoteIsWhip && this.getMediaOnlyBadgeLabel(peer_info)
                );

                pm = document.createElement('div');
                pb = document.createElement('div');
                pm.setAttribute('id', remotePeerId + '__pitchMeter');
                pb.setAttribute('id', remotePeerId + '__pitchBar');
                pm.className = 'speechbar';
                pb.className = 'bar';
                pb.style.height = '1%';
                pm.appendChild(pb);

                pv = document.createElement('input');
                pv.id = remotePeerId + '___pVolume';
                pv.type = 'range';
                pv.min = 0;
                pv.max = 100;
                pv.value = 100;

                // Independent volume for the shared tab/system audio, shown only while it is consumed
                const sav =
                    remoteIsScreen && BUTTONS.consumerVideo.audioVolumeInput ? document.createElement('input') : null;
                if (sav) {
                    sav.id = remotePeerId + '___sVolume';
                    sav.type = 'range';
                    sav.min = 0;
                    sav.max = 100;
                    sav.value = 100;
                }

                // Build dropdown items
                BUTTONS.consumerVideo.pinVideoButton &&
                    !this.isMobileDevice &&
                    eVc.appendChild(this.createResponsiveDropdownItem(pn, 'Pin Video', 'compact'));
                BUTTONS.consumerVideo.focusVideoButton &&
                    eVc.appendChild(this.createResponsiveDropdownItem(ha, 'Focus Mode'));
                BUTTONS.consumerVideo.videoPictureInPicture &&
                    this.isVideoPictureInPictureSupported &&
                    eVc.appendChild(this.createResponsiveDropdownItem(pip, 'Picture in Picture'));
                BUTTONS.consumerVideo.snapShotButton &&
                    eVc.appendChild(this.createResponsiveDropdownItem(ts, 'Take Snapshot'));
                BUTTONS.consumerVideo.drawingButton &&
                    remoteIsScreen &&
                    eVc.appendChild(this.createResponsiveDropdownItem(dw, 'Draw', 'main'));
                remoteIsScreen && eVc.appendChild(this.createResponsiveDropdownItem(cl, 'Camera Layout'));
                BUTTONS.consumerVideo.muteVideoButton &&
                    canInteract &&
                    remoteIsScreen &&
                    eVc.appendChild(this.createResponsiveDropdownItem(cm, 'Hide'));
                BUTTONS.consumerVideo.audioVolumeInput &&
                    eVc.appendChild(this.createResponsiveDropdownRangeItem(pv, 'Volume', 'fa-volume-high'));
                if (sav) {
                    sav._dropdownItem = eVc.appendChild(
                        this.createResponsiveDropdownRangeItem(sav, 'Screen audio volume', 'fa-desktop')
                    );
                }
                BUTTONS.consumerVideo.presenterRoleButton &&
                    canInteract &&
                    eVc.appendChild(
                        this.createDropdownItem(
                            role,
                            remotePeerPresenter ? 'Remove presenter role' : 'Set as presenter',
                            eVc
                        )
                    );
                BUTTONS.consumerVideo.hideFromGridButton &&
                    eVc.appendChild(this.createDropdownItem(hg, 'Hide from grid', eVc));
                BUTTONS.consumerVideo.videoMirrorButton &&
                    eVc.appendChild(
                        this.createDropdownItem(mv, 'Mirror', eVc, false, () => elem.classList.contains('mirror'))
                    );
                BUTTONS.consumerVideo.fullScreenButton &&
                    this.isVideoFullScreenSupported &&
                    eVc.appendChild(
                        remoteIsScreen
                            ? this.createResponsiveDropdownItem(fs, 'Full Screen', 'main', eVc)
                            : this.createDropdownItem(fs, 'Full Screen', eVc)
                    );
                BUTTONS.consumerVideo.sendMessageButton &&
                    canInteract &&
                    eVc.appendChild(this.createDropdownItem(sm, 'Private Message', eVc));
                BUTTONS.consumerVideo.geolocationButton &&
                    canInteract &&
                    eVc.appendChild(this.createDropdownItem(gl, 'Geo Location', eVc));
                this.remoteControlEnabled &&
                    isPresenter &&
                    canInteract &&
                    eVc.appendChild(this.createDropdownItem(rcb, 'Remote control', eVc));
                BUTTONS.consumerVideo.sendFileButton &&
                    canInteract &&
                    eVc.appendChild(this.createDropdownItem(sf, 'Send File', eVc));
                BUTTONS.consumerVideo.sendVideoButton &&
                    canInteract &&
                    eVc.appendChild(this.createDropdownItem(sv, 'Send Video/Audio', eVc));
                BUTTONS.consumerVideo.ejectButton &&
                    eVc.appendChild(this.createDropdownItem(ko, 'Eject participant', eVc, true));
                BUTTONS.consumerVideo.banButton &&
                    eVc.appendChild(this.createDropdownItem(ban, 'Ban participant', eVc, true));

                eDiv.appendChild(eBtn);
                document.body.appendChild(eVc);
                eBtn._dropdownContent = eVc;
                this.handleDropdownEvents(eDiv, eBtn, eVc);

                vb.appendChild(eDiv);
                BUTTONS.consumerVideo.fullScreenButton &&
                    this.isVideoFullScreenSupported &&
                    remoteIsScreen &&
                    vb.appendChild(fs);
                BUTTONS.consumerVideo.audioVolumeInput && vb.appendChild(pv);
                if (sav) {
                    // Icon tells it apart from the mic slider; the bar is row-reverse so this lands left of the mic
                    const savIcon = document.createElement('i');
                    savIcon.className = 'fas fa-desktop';
                    sav._barItem = document.createElement('span');
                    sav._barItem.className = 'screen-audio-volume navbar-secondary-action';
                    sav._barItem.append(savIcon, sav);
                    vb.appendChild(sav._barItem);
                }
                BUTTONS.consumerVideo.muteVideoButton && canInteract && vb.appendChild(cm);
                BUTTONS.consumerVideo.snapShotButton && vb.appendChild(ts);
                BUTTONS.consumerVideo.videoPictureInPicture &&
                    this.isVideoPictureInPictureSupported &&
                    vb.appendChild(pip);
                BUTTONS.consumerVideo.drawingButton && remoteIsScreen && vb.appendChild(dw);
                remoteIsScreen && vb.appendChild(cl);
                BUTTONS.consumerVideo.focusVideoButton && vb.appendChild(ha);

                if (BUTTONS.consumerVideo.pinVideoButton) this.appendPinButton(vb, pn);

                d.appendChild(elem);
                d.appendChild(remoteVideoLoader);
                d.appendChild(p);
                d.appendChild(pm);

                d.appendChild(vb);
                d.appendChild(this.createTileBadges(canInteract ? au : null, i, BUTTONS.consumerVideo.muteAudioButton));
                vb.addEventListener('click', (e) => e.stopPropagation());

                this.videoMediaContainer.appendChild(d);

                if (this.isIpCameraPeer(peer_info)) this.setIpCameraTileStatus(remotePeerId, peer_info.ipcam_status);

                await this.attachMediaStream(elem, stream, type, 'Consumer');

                this.isVideoPictureInPictureSupported && this.handlePIP(elem.id, pip.id);
                this.isVideoFullScreenSupported && this.handleFS(elem.id, fs.id);
                this.handleVB(d.id, vb.id);
                canInteract && this.handleDD(elem.id, remotePeerId);
                this.handleTS(elem.id, ts.id);
                this.handleMV(elem.id, mv.id);
                BUTTONS.consumerVideo.drawingButton && remoteIsScreen && this.handleDW(dw.id, d.id);
                remoteIsScreen && this.handleCL(cl.id);
                remoteIsScreen && this.isMobileDevice && ScreenTouchZoom.attach(d);
                this.handleSF(sf.id, peer_name, remotePeerId);
                this.handleHA(ha.id, d.id);
                this.handleHFG(hg.id, remotePeerId);
                this.handleSM(sm.id, peer_name, remotePeerId);
                this.handleSV(sv.id, peer_name, remotePeerId);
                BUTTONS.consumerVideo.muteVideoButton && canInteract && this.handleCM(cm.id, remotePeerId);
                canInteract && this.handleAU(au, remotePeerId);
                this.handleCV(pv.id);
                sav && this.handleScreenAudioVolume(sav);
                this.handleGL(gl.id, remotePeerId);
                this.handleRC(rcb.id, remotePeerId);
                this.handleBAN(ban.id, remotePeerId);
                this.handleKO(ko.id, remotePeerId);
                this.handleRole(role.id, remotePeerId, remotePeerPresenter);
                this.handlePN(elem.id, pn.id, d.id, remoteIsScreen);
                this.handleZV(elem.id, d.id, remotePeerId);
                this.popupPeerInfo(p.id, peer_info);
                this.checkPeerInfoStatus(peer_info);

                if (!remoteIsScreen && remotePrivacyOn) this.setVideoPrivacyStatus(remotePeerId, remotePrivacyOn);

                const wasFocused = isHideALLVideosActive;
                if (remoteIsScreen && !wasFocused) pn.click();

                // A newcomer ends focus mode so the new video is visible
                if (wasFocused) this.clearVideoFocusMode(true, false);

                if (typeof applyParticipantGridVisibility === 'function') applyParticipantGridVisibility();

                this.setTippy(pn.id, 'Toggle Pin', 'bottom');
                this.setTippy(ha.id, 'Toggle Focus mode', 'bottom');
                this.setTippy(pip.id, 'Toggle picture in picture', 'bottom');
                this.setTippy(ts.id, 'Snapshot', 'bottom');
                BUTTONS.consumerVideo.drawingButton &&
                    remoteIsScreen &&
                    this.setTippy(dw.id, 'Enable screen drawing', 'bottom');
                remoteIsScreen && this.setTippy(cl.id, 'Toggle camera layout', 'bottom');
                this.setTippy(cm.id, 'Hide', 'bottom');
                this.setTippy(au.id, 'Mute', 'bottom');
                this.setTippy(pv.id, 'Volume', 'bottom');
                sav && this.setTippy(sav.id, 'Screen audio volume', 'bottom');

                // Use helper function to set audio volume
                this.setAV(
                    this.audioConsumers.get(remotePeerId + '___pVolume'),
                    remotePeerId + '___pVolume',
                    remotePeerAudioVolume,
                    true
                );

                this.setPeerAudio(remotePeerId, remotePeerAudio);

                handleAspectRatio();
                console.log('[addConsumer] Video-element-count', this.videoMediaContainer.childElementCount);

                this.sound('joined', { event: 'participants' });
                break;
            case mediaType.audio:
            case mediaType.audioTab:
                const isScreenAudio = type === mediaType.audioTab;
                // Mic and shared screen audio get distinct keys, so each keeps its own volume control
                const audioConsumerId = remotePeerId + (isScreenAudio ? '___sVolume' : '___pVolume');

                elem = document.createElement('audio');
                elem.setAttribute('id', id);
                elem.setAttribute('volumeBar', audioConsumerId);
                elem.autoplay = true;
                elem.volume = 1.0;

                if (!this.hasAudioTrack(stream)) {
                    elem.muted = true;
                }

                this.remoteAudioEl.appendChild(elem);

                await this.attachMediaStream(elem, stream, type, 'Consumer');

                // Store audio consumer and set volume
                this.audioConsumers.set(audioConsumerId, id);

                if (isScreenAudio) {
                    this.syncScreenAudioVolume(audioConsumerId);
                } else {
                    // Use helper function to set audio volume
                    this.setAV(id, audioConsumerId, remotePeerAudioVolume, true);
                    this.handleCV(audioConsumerId);

                    this.setPeerAudio(remotePeerId, remotePeerAudio);
                }

                if (sinkId && speakerSelect.value) {
                    this.changeAudioDestination(elem, false);
                }

                elem._peerName = peer_name;
                // Remote audio is never paused on purpose, so a pause means the browser interrupted it
                // (iOS call/Siri, autoplay policy). Detaching the element also pauses it: skip that case.
                elem.addEventListener('pause', () => {
                    if (!elem.isConnected || document.hidden || this.blockedAudioElements.has(elem)) return;
                    this.playRemoteAudio(elem);
                });
                // autoplay alone fails silently when blocked (e.g. Safari with no active capture)
                this.playRemoteAudio(elem);

                //elem.addEventListener('play', () => { elem.volume = 0.1 });
                console.log('[Add audioConsumers]', this.audioConsumers);
                break;
            default:
                break;
        }
        return elem;
    }

    removeConsumer(consumer_id, consumer_kind) {
        if (!this.consumers.get(consumer_id)) return;

        console.log('Remove consumer', { consumer_id: consumer_id, consumer_kind: consumer_kind });

        this.videoVisibility?.unobserve(consumer_id);

        const elem = this.getId(consumer_id);
        if (elem) {
            elem.srcObject?.getTracks().forEach((track) => track.stop());
            elem.remove();
            if (this.blockedAudioElements.delete(elem)) this.updateAudioUnlockPrompt();
        }

        if (consumer_kind === 'video') {
            const d = this.getId(consumer_id + '__video');
            const vb = this.getId(consumer_id + '__vb');

            if (d) {
                // Destroy drawing overlay if present
                if (typeof VideoDrawingOverlay !== 'undefined') {
                    VideoDrawingOverlay.destroyById(d.id);
                }

                // Clean up dropdown menus appended to body
                const dropdownBtns = vb ? vb.querySelectorAll('[id$="_expandBtn"], [id$="__dropdownBtn"]') : [];
                dropdownBtns.forEach((btn) => {
                    if (btn._dropdownContent) {
                        btn._dropdownContent.remove();
                    }
                });

                // Check if video is in focus-mode...
                if (d.hasAttribute('focus-mode')) {
                    const dhaBtn = this.getId(consumer_id + '__hideALL');
                    if (dhaBtn) {
                        dhaBtn.click();
                    }
                }
                this.releaseScreenCamera(d);
                d.remove();
                vb?.remove();

                //alert(this.pinnedVideoPlayerId + '==' + consumer_id);
                if (this.isVideoPinned && this.pinnedVideoPlayerId == consumer_id) {
                    this.removeVideoPinMediaContainer();
                    this.scheduleParticipantViewRestore();
                    console.log('Remove pin container due the Consumer close', {
                        consumer_id: consumer_id,
                        consumer_kind: consumer_kind,
                    });
                }
            }

            handleAspectRatio();
            console.log(
                '[removeConsumer - ' + consumer_kind + '] Video-element-count',
                this.videoMediaContainer.childElementCount
            );
        }

        if (consumer_kind === 'audio') {
            const audioConsumerPlayerId = this.getMapKeyByValue(this.audioConsumers, consumer_id);
            if (audioConsumerPlayerId) {
                this.audioConsumers.delete(audioConsumerPlayerId);
                if (audioConsumerPlayerId.endsWith('___sVolume')) {
                    this.syncScreenAudioVolume(audioConsumerPlayerId);
                } else {
                    const inputPv = this.getId(audioConsumerPlayerId);
                    if (inputPv) inputPv.style.display = 'none';
                }
                console.log('Remove audio Consumer', {
                    consumer_id: consumer_id,
                    audioConsumerPlayerId: audioConsumerPlayerId,
                    audioConsumers: this.audioConsumers,
                });
            }
            this.syncRecordingAudio();
        }

        this.consumers.get(consumer_id).close();
        this.consumers.delete(consumer_id);
        this.consumersProducer.forEach((cId, pId) => {
            if (cId === consumer_id) this.consumersProducer.delete(pId);
        });
        this.resumedConsumers.delete(consumer_id);
        // Audio consumers come and go silently (an iOS peer releases its mic on mute)
        if (consumer_kind !== 'audio') this.sound('left', { event: 'participants' });
    }

    // ####################################################
    // HANDLE VIDEO OFF
    // ####################################################

    isWhipPeer(peer_info) {
        return !!peer_info?.peer_whip;
    }

    isIpCameraPeer(peer_info) {
        return !!peer_info?.peer_ipcam;
    }

    // Server-side virtual peers (WHIP ingest, RTSP IP cameras): media only, no chat, files or peer actions
    isMediaOnlyPeer(peer_info) {
        return this.isWhipPeer(peer_info) || this.isIpCameraPeer(peer_info);
    }

    getMediaOnlyBadgeLabel(peer_info) {
        return this.isIpCameraPeer(peer_info) ? 'CAM' : 'WHIP';
    }

    // Connection state of an IP camera tile, the pill is only shown while the camera is not live
    setIpCameraTileStatus(peer_id, status) {
        const tile = this.videoMediaContainer?.querySelector(
            `.Camera[data-peer-id="${CSS.escape(peer_id)}"][data-ipcam="true"]`
        );
        if (!tile) return;
        const t = (text) => (window.i18n?.t ? window.i18n.t(text, 'labels') : text);
        const labels = {
            connecting: t('Connecting'),
            reconnecting: t('Reconnecting'),
            error: t('Camera offline'),
            stopped: t('Camera offline'),
        };
        let pill = tile.querySelector('.ipcam-status');
        if (!labels[status]) {
            pill?.remove();
            tile.dataset.ipcamStatus = 'live';
            return;
        }
        if (!pill) {
            pill = document.createElement('span');
            pill.className = 'ipcam-status';
            pill.setAttribute('role', 'status');
            tile.appendChild(pill);
        }
        tile.dataset.ipcamStatus = status;
        pill.dataset.status = status;
        pill.textContent = labels[status];
    }

    setVideoOff(peer_info, remotePeer = false) {
        //console.log('setVideoOff', peer_info);
        let d, vb, i, h, au, sf, sm, sv, gl, rcb, ban, ko, hg, p, pm, pb, pv, pn, st, ri, role;
        let eDiv, eBtn, eVc;

        const { peer_id, peer_name, peer_avatar, peer_audio, peer_presenter } = peer_info;
        const canInteract = !(remotePeer && this.isMediaOnlyPeer(peer_info));

        this.removeVideoOff(peer_id);

        d = document.createElement('div');
        d.className = 'Camera';
        d.id = peer_id + '__videoOff';
        d.dataset.peerId = peer_id;
        d.dataset.cameraOff = 'true';
        if (!canInteract) d.dataset.whip = 'true';

        vb = document.createElement('div');
        vb.id = peer_id + '__vb';
        vb.className = 'videoMenuBar tile-center-bar hidden';

        eDiv = document.createElement('div');
        eDiv.className = 'navbar-dropdown';
        eBtn = this.createButton(peer_id + '_video_off_expandBtn', html.expand);
        eVc = document.createElement('div');
        eVc.className = 'navbar-dropdown-content';
        eVc.id = peer_id + '_video_off_videoExpandContent';

        au = this.createButton(peer_id + '__audio', peer_audio ? html.audioOn : html.audioOff);
        pn = this.createButton(peer_id + '__img__pin', html.pin);

        pv = document.createElement('input');
        pv.id = peer_id + '___pVolume';
        pv.type = 'range';
        pv.min = 0;
        pv.max = 100;
        pv.value = 100;

        if (remotePeer) {
            sf = this.createButton('remotePeer___' + peer_id + '___sendFile', html.sendFile);
            sm = this.createButton('remotePeer___' + peer_id + '___sendMsg', html.sendMsg);
            sv = this.createButton('remotePeer___' + peer_id + '___sendVideo', html.sendVideo);
            gl = this.createButton('remotePeer___' + peer_id + '___geoLocation', html.geolocation);
            rcb = this.createButton('remotePeer___' + peer_id + '___remoteControl', html.remoteControl);
            ban = this.createButton('remotePeer___' + peer_id + '___ban', html.ban);
            ko = this.createButton('remotePeer___' + peer_id + '___kickOut', html.kickOut);
            hg = this.createButton('remotePeer___' + peer_id + '___hideFromGrid', html.hideFromGrid);
            role = this.createButton(
                'remotePeer___' + peer_id + '___role',
                peer_presenter ? html.presenterRoleRemove : html.presenterRole
            );
            if (peer_presenter) role.classList.add('presenter-role-active');
        } else {
            st = this.createElement(
                peer_id + '__sessionTime',
                'span',
                'current-session-time notranslate navbar-session-time'
            );
        }

        i = document.createElement('img');
        i.className = 'videoAvatarImage center'; // pulsate
        i.id = peer_id + '__img';

        p = document.createElement('p');
        p.id = peer_id + '__name';
        p.className = html.userName;
        this.setPeerNameWithPresenter(
            p,
            peer_presenter,
            peer_name,
            !canInteract && this.getMediaOnlyBadgeLabel(peer_info)
        );

        if (!remotePeer) {
            p.appendChild(this.createSelfNameLabel());
            ri = this.createElement(peer_id + '__recIndicator', 'span', 'rec-indicator');
            ri.innerHTML = '🔴 ';
            p.appendChild(ri);
            if (this._isRecording) ri.classList.add('active');
        }

        h = document.createElement('i');
        h.id = peer_id + '__hand';
        h.className = html.userHand;
        h.style.display = peer_info.peer_hand ? 'inline-flex' : 'none';

        pm = document.createElement('div');
        pb = document.createElement('div');
        pm.setAttribute('id', peer_id + '__pitchMeter');
        pb.setAttribute('id', peer_id + '__pitchBar');
        pm.className = 'speechbar';
        pb.className = 'bar';
        pb.style.height = '1%';
        pm.appendChild(pb);

        BUTTONS.videoOff.audioVolumeInput &&
            eVc.appendChild(this.createResponsiveDropdownRangeItem(pv, 'Volume', 'fa-volume-high'));
        BUTTONS.videoOff.pinVideoButton &&
            !this.isMobileDevice &&
            eVc.appendChild(this.createResponsiveDropdownItem(pn, 'Pin', 'compact'));
        if (remotePeer) {
            BUTTONS.videoOff.presenterRoleButton &&
                canInteract &&
                eVc.appendChild(
                    this.createDropdownItem(role, peer_presenter ? 'Remove presenter role' : 'Set as presenter', eVc)
                );
            BUTTONS.videoOff.hideFromGridButton && eVc.appendChild(this.createDropdownItem(hg, 'Hide from grid', eVc));
            BUTTONS.videoOff.sendMessageButton &&
                canInteract &&
                eVc.appendChild(this.createDropdownItem(sm, 'Private Message', eVc));
            BUTTONS.videoOff.geolocationButton &&
                canInteract &&
                eVc.appendChild(this.createDropdownItem(gl, 'Geo Location', eVc));
            this.remoteControlEnabled &&
                isPresenter &&
                canInteract &&
                eVc.appendChild(this.createDropdownItem(rcb, 'Remote control', eVc));
            BUTTONS.videoOff.sendFileButton &&
                canInteract &&
                eVc.appendChild(this.createDropdownItem(sf, 'Send File', eVc));
            BUTTONS.videoOff.sendVideoButton &&
                canInteract &&
                eVc.appendChild(this.createDropdownItem(sv, 'Send Video/Audio', eVc));
            BUTTONS.videoOff.ejectButton &&
                eVc.appendChild(this.createDropdownItem(ko, 'Eject participant', eVc, true));
            BUTTONS.videoOff.banButton && eVc.appendChild(this.createDropdownItem(ban, 'Ban participant', eVc, true));
        }

        eDiv.appendChild(eBtn);
        document.body.appendChild(eVc);
        eBtn._dropdownContent = eVc;
        this.handleDropdownEvents(eDiv, eBtn, eVc);

        vb.appendChild(eDiv);
        BUTTONS.videoOff.audioVolumeInput && vb.appendChild(pv);
        if (BUTTONS.videoOff.pinVideoButton) this.appendPinButton(vb, pn);
        if (!remotePeer) vb.appendChild(st);

        d.appendChild(i);
        d.appendChild(p);
        d.appendChild(pm);

        d.appendChild(vb);
        if (!remotePeer) d.appendChild(this.createTileSessionTime());
        d.appendChild(this.createTileBadges(canInteract ? au : null, h, BUTTONS.videoOff.muteAudioButton));
        vb.addEventListener('click', (e) => e.stopPropagation());

        this.videoMediaContainer.appendChild(d);
        if (typeof applyParticipantGridVisibility === 'function') applyParticipantGridVisibility();
        canInteract && this.handleAU(au, peer_id);

        if (remotePeer) {
            this.handleCV(pv.id);
            this.handleSM(sm.id, peer_name, peer_id);
            this.handleSF(sf.id, peer_name, peer_id);
            this.handleSV(sv.id, peer_name, peer_id);
            this.handleGL(gl.id, peer_id);
            this.handleRC(rcb.id, peer_id);
            this.handleBAN(ban.id, peer_id);
            this.handleKO(ko.id, peer_id);
            this.handleHFG(hg.id, peer_id);
            this.handleRole(role.id, peer_id, peer_presenter);
        } else {
            this.handlePV(this.audioConsumers.get(pv.id), pv.id);
        }

        this.handleVB(d.id, vb.id);
        canInteract && this.handleDD(d.id, peer_id, !remotePeer);
        this.handlePN(i.id, pn.id, d.id);
        this.popupPeerInfo(p.id, peer_info);
        this.checkPeerInfoStatus(peer_info);
        this.setVideoAvatarImgName(i.id, peer_name, peer_avatar);
        this.getId(i.id).style.display = 'block';

        if (isParticipantsListOpen) getRoomParticipants();

        if (remotePeer) {
            this.setTippy(sm.id, 'Send message', 'bottom');
            this.setTippy(sf.id, 'Send file', 'bottom');
            this.setTippy(sv.id, 'Send video', 'bottom');
            this.setTippy(au.id, 'Mute', 'bottom');
            this.setTippy(pv.id, 'Volume', 'bottom');
            this.setTippy(pn.id, 'Pin', 'bottom');
            this.setTippy(gl.id, 'Geolocation', 'bottom');
            this.setTippy(rcb.id, 'Remote control', 'bottom');
            this.setTippy(ban.id, 'Ban', 'bottom');
            this.setTippy(ko.id, 'Eject', 'bottom');
            this.setTippy(hg.id, 'Hide from grid', 'bottom');
            this.setTippy(role.id, peer_presenter ? 'Remove presenter role' : 'Set as presenter', 'bottom');
        }

        remotePeer ? this.setPeerAudio(peer_id, peer_audio) : this.setIsAudio(peer_id, peer_audio);

        handleAspectRatio();

        console.log('[setVideoOff] Video-element-count', this.videoMediaContainer.childElementCount);

        wbUpdate();

        this.editorUpdate();

        this.handleHideMe();
    }

    removeVideoOff(peer_id) {
        const pvOff = this.getId(peer_id + '__videoOff');
        const vb = this.getId(peer_id + '__vb');

        if (pvOff?.hasAttribute('focus-mode')) this.toggleFocusMode(pvOff.id);
        if (this.isVideoPinned && this.pinnedVideoPlayerId === peer_id + '__img') {
            // Programmatic unpin (e.g. the camera turned back on): don't persist 'grid', re-pin for the saved view
            this.isApplyingParticipantViewMode = true;
            try {
                this.getId(peer_id + '__img__pin')?.click();
            } finally {
                this.isApplyingParticipantViewMode = false;
            }
            this.scheduleParticipantViewRestore();
        }

        if (vb) {
            vb.querySelectorAll('[id$="_expandBtn"], [id$="__dropdownBtn"]').forEach((btn) => {
                btn._dropdownContent?.remove();
            });
            vb.parentNode.removeChild(vb);
        }

        if (pvOff) {
            pvOff.parentNode.removeChild(pvOff);
            handleAspectRatio();
            console.log('[removeVideoOff] Video-element-count', this.videoMediaContainer.childElementCount);
            if (peer_id != this.peer_id) this.sound('left', { event: 'participants' });
        }
    }

    // ####################################################
    // SHARE SCREEN ON JOIN
    // ####################################################

    shareScreen() {
        if (!this.isMobileDevice && (navigator.getDisplayMedia || navigator.mediaDevices.getDisplayMedia)) {
            this.sound('open');
            // startScreenButton.click(); // Chrome - Opera - Edge - Brave
            // handle error: getDisplayMedia requires transient activation from a user gesture on Safari - FireFox
            Swal.fire({
                background: swalBackground,
                position: 'center',
                icon: 'question',
                text: 'Do you want to share your screen?',
                showCancelButton: true,
                confirmButtonText: 'Share screen',
                cancelButtonText: 'Cancel',
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (result.isConfirmed) {
                    startScreenButton.click();
                    console.log('11 ----> Screen is on');
                } else {
                    console.log('11 ----> Screen is on');
                }
            });
        } else {
            console.log('11 ----> Screen is off');
        }
    }

    // ####################################################
    // EXIT ROOM
    // ####################################################

    exit(offline = false) {
        hideShareCard();
        this.saveRecording('Client exiting the room');
        this.microphoneRequest++;
        this.disableRNNoiseSuppression();
        this.destroyVideoEffects();
        this.releaseVideoBackgroundSource();
        if (VideoAI.active) this.stopSession();
        if (this.rtmpFilestreamer) this.stopRTMP();
        if (this.rtmpUrlstreamer) this.stopRTMPfromURL();

        const clean = () => {
            this._isConnected = false;
            this.teardownAudioUnlock();
            this.stopConsumerReconcile();
            this.stopNetworkMonitor(true);
            if (this.consumerTransport) this.consumerTransport.close();
            if (this.producerTransport) this.producerTransport.close();
            if (typeof RtcStatsMonitor !== 'undefined') RtcStatsMonitor.close();
            if (this.socket) {
                this.socket.off('disconnect');
                this.socket.off('serverShutdown');
                this.socket.off('transportClosed');
                this.socket.off('newProducers');
                this.socket.off('consumerClosed');
                this.socket.off('connect');
                this.socket.off('connect_error');
                this.socket.off('setVideoOff');
                this.socket.off('removeMe');
                this.socket.off('refreshParticipantsCount');
                this.socket.off('message');
                this.socket.off('chatTyping');
                this.socket.off('deleteChatMessage');
                this.socket.off('editChatMessage');
                this.socket.off('roomAction');
                this.socket.off('roomPassword');
                this.socket.off('roomLobby');
                this.socket.off('cmd');
                this.socket.off('peerAction');
                this.socket.off('updatePeerInfo');
                this.socket.off('setPresenterRole');
                this.socket.off('fileInfo');
                this.socket.off('file');
                this.socket.off('shareVideoAction');
                this.socket.off('fileAbort');
                this.socket.off('receiveFileAbort');
                this.socket.off('wbCanvasToJson');
                this.socket.off('whiteboardAction');
                this.socket.off('videoDrawing');
                this.socket.off('audioVolume');
                this.socket.off('dominantSpeaker');
                this.socket.off('updateRoomModerator');
                this.socket.off('updateRoomModeratorALL');
                this.socket.off('aiAccess');
                this.socket.off('recordingAction');
                this.socket.off('serverRecording');
                this.socket.off('endRTMP');
                this.socket.off('errorRTMP');
                this.socket.off('endRTMPfromURL');
                this.socket.off('errorRTMPfromURL');
                this.socket.off('updatePolls');
                this.socket.off('editorChange');
                this.socket.off('editorActions');
                this.socket.off('editorUpdate');
                this.socket.off('breakoutRoom');
                this.socket.off('roomTimeLimit');
                this.socket.io.off('reconnect_attempt');
                this.socket.io.off('reconnect');
                this.socket.io.off('reconnect_failed');
                // Not a lost connection: the server must not wait for me
                this.socket.disconnect();
            }
        };

        if (!offline && !this.socket.connected) {
            clean();
            this.event(_EVENTS.exitRoom);
        } else if (!offline) {
            this.socket
                .request('exitRoom')
                .then((e) => console.log('Exit Room', e))
                .catch((e) => console.warn('Exit Room ', e))
                .finally(() => {
                    clean();
                    this.event(_EVENTS.exitRoom);
                });
        } else {
            clean();
        }
    }

    exitRoom(disconnectAll = false, ejectReason = '') {
        const switchDisconnectAllOnLeave = getId('switchDisconnectAllOnLeave');
        if (isPresenter && (disconnectAll || (switchDisconnectAllOnLeave && switchDisconnectAllOnLeave.checked))) {
            this.ejectAllOnLeave(ejectReason);
        }
        this.exit();
    }

    // ####################################################
    // EJECT ALL ON LEAVE ROOM
    // ####################################################

    ejectAllOnLeave(reason = '') {
        const cmd = {
            type: 'ejectAll',
            peer_name: this.peer_name,
            peer_uuid: this.peer_uuid,
            broadcast: true,
        };
        const message = typeof reason === 'string' ? reason.trim() : '';
        if (message) cmd.message = message;
        this.emitCmd(cmd);
    }

    // ####################################################
    // HELPERS
    // ####################################################

    async attachMediaStream(elem, stream, type, who) {
        let track;
        const isAudio = type === mediaType.audio || type === mediaType.audioTab;
        switch (type) {
            case mediaType.audio:
            case mediaType.audioTab:
                track = stream.getAudioTracks()[0];
                break;
            case mediaType.video:
            case mediaType.screen:
                track = stream.getVideoTracks()[0];
                break;
            default:
                break;
        }
        const consumerStream = new MediaStream();
        consumerStream.addTrack(track);
        elem.srcObject = consumerStream;
        if (!isAudio) {
            this.hideVideoLoaderOnPlay(elem);
        } else {
            this.syncRecordingAudio();
        }
        console.log(who + ' Success attached media ' + type);
    }

    hasUserActivation() {
        if (navigator.userActivation) return !!navigator.userActivation.isActive;
        if ('hasTransientUserActivation' in document) return !!document.hasTransientUserActivation;
        return false;
    }

    runOnNextUserActivation(callback) {
        let fired = false;

        const fire = (e) => {
            if (fired) return; // Prevent duplicate calls
            fired = true;

            try {
                // Call synchronously to keep the user-activation
                callback(e);
            } catch (err) {
                console.error('runOnNextUserActivation callback error:', err);
            }
        };

        const cleanup = () => {
            window.removeEventListener('pointerdown', fire, true);
            window.removeEventListener('click', fire, true);
            window.removeEventListener('mousedown', fire, true);
            window.removeEventListener('touchstart', fire, true);
            window.removeEventListener('keydown', fire, true);
        };

        // Note: 'once: true' auto-removes listeners, but we return cleanup for manual removal if needed
        const opts = { capture: true, once: true, passive: true };
        window.addEventListener('pointerdown', fire, opts);
        window.addEventListener('click', fire, opts);
        window.addEventListener('mousedown', fire, opts);
        window.addEventListener('touchstart', fire, opts);
        window.addEventListener('keydown', fire, opts);

        // Return cleanup function for manual removal if needed (e.g., component unmount)
        return cleanup;
    }

    // ####################################################
    // REMOTE AUDIO AUTOPLAY UNLOCK
    // ####################################################

    playRemoteAudio(elem) {
        if (!elem || !elem.isConnected) return Promise.resolve(false);
        let playPromise;
        try {
            playPromise = elem.play();
        } catch (err) {
            playPromise = Promise.reject(err);
        }
        return Promise.resolve(playPromise)
            .then(() => {
                if (this.blockedAudioElements.delete(elem)) this.updateAudioUnlockPrompt();
                return true;
            })
            .catch((err) => {
                if (err?.name === 'NotAllowedError') {
                    console.warn('Remote audio playback blocked by the browser autoplay policy');
                    if (elem.isConnected) {
                        this.blockedAudioElements.add(elem);
                        this.updateAudioUnlockPrompt();
                    }
                } else if (err?.name !== 'AbortError') {
                    console.warn('Remote audio play error', err);
                }
                return false;
            });
    }

    unlockBlockedAudio() {
        // play() must be invoked synchronously inside the user gesture handler
        for (const elem of [...this.blockedAudioElements]) {
            if (!elem.isConnected) {
                this.blockedAudioElements.delete(elem);
                continue;
            }
            this.playRemoteAudio(elem);
        }
        if (this._outputAudioContext?.state === 'suspended') {
            this._outputAudioContext.resume().catch((err) => console.warn('Output AudioContext resume', err));
        }
        this.updateAudioUnlockPrompt();
    }

    resumeInterruptedAudio() {
        const audios = this.remoteAudioEl?.querySelectorAll('audio') || [];
        for (const elem of audios) {
            if (elem.paused && elem.srcObject && !this.blockedAudioElements.has(elem)) {
                this.playRemoteAudio(elem);
            }
        }
    }

    setAudioUnlockListeners(enabled) {
        if (this.audioUnlockListening === enabled) return;
        this.audioUnlockListening = enabled;
        const method = enabled ? 'addEventListener' : 'removeEventListener';
        // Events that grant user activation on desktop and touch devices (touchstart/pointerdown don't on iOS)
        for (const type of ['click', 'touchend', 'pointerup', 'keydown']) {
            window[method](type, this.onAudioUnlockGesture, true);
        }
    }

    updateAudioUnlockPrompt() {
        for (const elem of [...this.blockedAudioElements]) {
            if (!elem.isConnected) this.blockedAudioElements.delete(elem);
        }

        const blocked = this.blockedAudioElements.size > 0;
        this.setAudioUnlockListeners(blocked);

        if (!blocked) {
            this.audioUnlockPrompt?.classList.remove('is-visible');
            return;
        }

        if (!this.audioUnlockPrompt) {
            const btn = document.createElement('button');
            btn.id = 'audioUnlockPrompt';
            btn.type = 'button';
            btn.className = 'audio-unlock-prompt';
            btn.setAttribute('aria-live', 'polite');
            const icon = document.createElement('i');
            icon.className = 'fas fa-volume-high';
            icon.setAttribute('aria-hidden', 'true');
            const text = document.createElement('span');
            btn.append(icon, text);
            // The click is also caught by the capture-phase gesture listener; this keeps the button self-contained
            btn.addEventListener('click', () => this.unlockBlockedAudio());
            document.body.appendChild(btn);
            this.audioUnlockPrompt = btn;
        }

        const names = [...new Set([...this.blockedAudioElements].map((elem) => elem._peerName).filter(Boolean))];
        const label =
            names.length === 1
                ? (window.i18n?.t('Enable audio to hear {name}', 'buttons') || 'Enable audio to hear {name}').replace(
                      '{name}',
                      () => names[0]
                  )
                : window.i18n?.t('Enable audio to hear participants', 'buttons') || 'Enable audio to hear participants';

        this.audioUnlockPrompt.lastChild.textContent = label;
        this.audioUnlockPrompt.setAttribute('aria-label', label);
        this.audioUnlockPrompt.classList.add('is-visible');
    }

    teardownAudioUnlock() {
        this.blockedAudioElements.clear();
        this.setAudioUnlockListeners(false);
        document.removeEventListener('visibilitychange', this.onAudioVisibilityChange);
        this.audioUnlockPrompt?.remove();
        this.audioUnlockPrompt = null;
    }

    async changeAudioDestination(audioElement = false, deferUntilUserActivation = true) {
        const sinkId = speakerSelect?.value;
        if (!sinkId) return;

        const outputElements = [];
        const remoteAudioElements = Array.from(this.remoteAudioEl?.querySelectorAll('audio') || []);

        audioElement ? outputElements.push(audioElement) : outputElements.push(...remoteAudioElements);

        if (this.videoAIElement) outputElements.push(this.videoAIElement);

        const els = [...new Set(outputElements.filter(Boolean))];
        if (!els.length) return;

        // Defer until a user gesture if needed
        if (!this.hasUserActivation()) {
            // Automatic calls (e.g. on new audio consumer) must NOT register a global
            // user-activation listener: applying setSinkId() on an unrelated click resets
            // the audio pipeline and breaks echo cancellation. The selected speaker is
            // re-applied the next time the user explicitly interacts with speakerSelect.
            if (!deferUntilUserActivation) return;

            this.pendingSinkId = sinkId;
            console.warn('Click once to apply the selected speaker');
            this.runOnNextUserActivation(async () => {
                for (const el of els) {
                    await this.attachSinkId(el, this.pendingSinkId);
                }
                // Clear only if all succeeded or if pendingSinkId wasn't changed
                if (this.pendingSinkId === sinkId) {
                    this.pendingSinkId = null;
                }
            });
            return;
        }

        for (const el of els) {
            await this.attachSinkId(el, sinkId);
        }
    }

    async attachSinkId(elem, sinkId) {
        if (typeof elem.setSinkId !== 'function') {
            const error = `Browser doesn't support output device selection.`;
            console.warn(error);
            this.userLog('error', error, 'top-end', 6000);
            return;
        }

        return elem
            .setSinkId(sinkId)
            .then(() => {
                console.log(`Success, audio output device attached: ${sinkId}`);
                // Clear pending sink id after successful attachment
                if (this.pendingSinkId === sinkId) {
                    this.pendingSinkId = null;
                }
            })
            .catch((err) => {
                console.error('Attach SinkId error: ', err);
                const speakerSel = this.getId('speakerSelect');
                if (err?.name === 'SecurityError') {
                    const msg = `Use HTTPS to select audio output device: ${err.message || err}`;
                    console.error('Attach SinkId error: ', msg);
                    this.userLog('error', msg, 'top-end', 6000);
                } else if (err?.name === 'NotAllowedError' || /user gesture/i.test(err?.message || '')) {
                    // Retry on next user gesture
                    this.userLog('info', 'Click once to allow changing the speaker', 'top-end', 4000);
                    this.pendingSinkId = sinkId;
                    this.runOnNextUserActivation(() => {
                        // Check if pendingSinkId is still set before retrying
                        if (this.pendingSinkId === sinkId) {
                            this.attachSinkId(elem, this.pendingSinkId);
                        }
                    });
                } else {
                    this.userLog('warning', 'Attach SinkId error', err, 'top-end', 6000);
                }
                if (speakerSel) speakerSel.selectedIndex = 0;
                refreshLsDevices();
            });
    }

    event(evt) {
        if (this.eventListeners.has(evt)) {
            this.eventListeners.get(evt).forEach((callback) => callback());
        }
    }

    on(evt, callback) {
        this.eventListeners.get(evt).push(callback);
    }

    // ####################################################
    // SET
    // ####################################################

    setTippy(elem, content, placement, allowHTML = false) {
        const element = this.getId(elem);
        if (element && typeof syncTooltipAriaLabel === 'function') {
            syncTooltipAriaLabel(element, content, allowHTML);
        }
        if (this.isMobileDevice) return;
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
        } else {
            console.warn('setTippy element not found with content', content);
        }
    }

    setVideoAvatarImgName(elemId, peer_name, peer_avatar = false) {
        const elem = this.getId(elemId);
        if (!elem) {
            console.warn('setVideoAvatarImgName element not found', { elemId, peer_name });
            return;
        }
        if (peer_avatar && this.isValidAvatarURL(peer_avatar)) {
            elem.setAttribute('src', peer_avatar);
        } else if (cfg.useAvatarSvg) {
            rc.isValidEmail(peer_name)
                ? elem.setAttribute('src', this.genGravatar(peer_name))
                : elem.setAttribute('src', this.genAvatarSvg(peer_name, 250));
        } else {
            elem.setAttribute('src', image.avatar);
        }
    }

    genGravatar(email, size = false) {
        const hash = md5(email.toLowerCase().trim());
        const avatarSize = size || 250;
        const gravatarURL = `https://www.gravatar.com/avatar/${hash}?s=${avatarSize}&d=404`;
        // d=404: no Gravatar for this email -> the image errors and is swapped to the initials avatar
        if (!gravatarFallbacks.has(gravatarURL)) {
            installGravatarFallback();
            gravatarFallbacks.set(gravatarURL, this.genAvatarSvg(email, avatarSize));
        }
        return gravatarURL;
        function md5(input) {
            return CryptoJS.MD5(input).toString();
        }
    }

    isValidEmail(email) {
        const emailRegex = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
        return emailRegex.test(email);
    }

    genAvatarSvg(peerName, avatarImgSize) {
        const charCodeRed = peerName.charCodeAt(0);
        const charCodeGreen = peerName.charCodeAt(1) || charCodeRed;
        const red = Math.pow(charCodeRed, 7) % 200;
        const green = Math.pow(charCodeGreen, 7) % 200;
        const blue = (red + green) % 200;
        const bgColor = `rgb(${red}, ${green}, ${blue})`;
        const textColor = '#ffffff';
        const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" 
        xmlns:xlink="http://www.w3.org/1999/xlink" 
        width="${avatarImgSize}px" 
        height="${avatarImgSize}px" 
        viewBox="0 0 ${avatarImgSize} ${avatarImgSize}" 
        version="1.1">
            <circle 
                fill="${bgColor}" 
                width="${avatarImgSize}" 
                height="${avatarImgSize}" 
                cx="${avatarImgSize / 2}" 
                cy="${avatarImgSize / 2}" 
                r="${avatarImgSize / 2}"
            />
            <text 
                x="50%" 
                y="50%" 
                style="color:${textColor}; 
                line-height:1; 
                font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Oxygen, Ubuntu, Fira Sans, Droid Sans, Helvetica Neue, sans-serif"
                alignment-baseline="middle" 
                text-anchor="middle" 
                font-size="${Math.round(avatarImgSize * 0.4)}" 
                font-weight="normal" 
                dy=".1em" 
                dominant-baseline="middle" 
                fill="${textColor}">${peerName.substring(0, 2).toUpperCase()}
            </text>
        </svg>`;
        return 'data:image/svg+xml,' + svg.replace(/#/g, '%23').replace(/"/g, "'").replace(/&/g, '&amp;');
    }

    setPeerAudio(peer_id, status) {
        console.log('Set peer audio enabled: ' + status);
        const audioVolume = this.getPeerAudioVolumeBar(peer_id); // consumers
        this.setPeerAudioBadges(peer_id, status); // producer, consumers
        if (audioVolume) status ? show(audioVolume) : hide(audioVolume);
    }

    // The camera and the shared screen of a peer have one badge each, with the same id
    setPeerAudioBadges(peer_id, status) {
        document.querySelectorAll(`[id="${CSS.escape(peer_id)}__audio"]`).forEach((badge) => {
            badge.className = status ? html.audioOn : html.audioOff;
        });
    }

    setIsAudio(peer_id, status) {
        if (!isBroadcastingEnabled || (isBroadcastingEnabled && isPresenter)) {
            console.log('Set local audio enabled: ' + status);
            this.peer_info.peer_audio = status;
            const audioVolume = this.getPeerAudioVolumeBar(peer_id); // consumers
            this.setPeerAudioBadges(peer_id, status); // producer, consumers
            if (audioVolume) status ? show(audioVolume) : hide(audioVolume);
        }
    }

    setIsVideo(status) {
        if (!isBroadcastingEnabled || (isBroadcastingEnabled && isPresenter)) {
            this.peer_info.peer_video = status;
            if (!this.peer_info.peer_video) {
                console.log('Set local video enabled: ' + status);
                this.setVideoOff(this.peer_info, false);
                this.sendVideoOff();
            }
        }
    }

    setIsScreen(status) {
        if (!isBroadcastingEnabled || (isBroadcastingEnabled && isPresenter)) {
            this.peer_info.peer_screen = status;
            if (!this.peer_info.peer_screen && !this.peer_info.peer_video) {
                console.log('Set local screen enabled: ' + status);
                this.setVideoOff(this.peer_info, false);
                this.sendVideoOff();
            }
        }
    }

    sendVideoOff() {
        // peer_token is only needed at join, never send it again
        const { peer_token, ...peer_info } = this.peer_info;
        this.socket.emit('setVideoOff', peer_info);
    }

    // ####################################################
    // GET
    // ####################################################

    isConnected() {
        return this._isConnected;
    }

    isRecording() {
        return this._isRecording;
    }

    // ####################################################
    // PURE SERVER-SIDE RECORDING
    // ####################################################

    isServerRecording() {
        return !!this._serverRecording?.active;
    }

    async requestServerRecording(action) {
        try {
            const response = await this.socket.request('serverRecording', { action });
            // The server broadcasts the new state to everyone; apply it now as well for this peer
            if (action === 'start' && response?.active) this.setServerRecordingState(response, false);
        } catch (error) {
            console.error('Server recording request failed', error);
            // socket.request rejects with the server's error string
            const message = typeof error === 'string' ? error : error?.message;
            this.userLog('warning', message || 'Server recording request failed', 'top-end', 6000);
        }
    }

    // joining: the recording was already running when this peer joined (consent notice, no sound)
    setServerRecordingState(data, notify = true, joining = false) {
        const active = !!data?.active;
        const wasActive = this.isServerRecording();
        this._serverRecording = active ? { active, startedAt: data.startedAt } : null;

        // Always refresh the UI: the start broadcast can arrive before the room info enabling this mode
        if (typeof handleServerRecordingUi === 'function') {
            handleServerRecordingUi(this, active, Math.max(0, Math.floor((data?.elapsedMs || 0) / 1000)));
        }
        if (!notify || active === wasActive) return;
        this.handleRecordingAction({
            peer_name: !data?.peer_name || data.peer_name === 'auto' ? 'Server' : data.peer_name,
            peer_avatar: '',
            peer_id: '',
            action: active
                ? joining
                    ? enums.recording.serverActive
                    : enums.recording.serverStart
                : enums.recording.serverStop,
        });
        if (!joining) this.sound(active ? 'recStart' : 'recStop');
    }

    showRecordingIndicator() {
        this._getRecIndicators().forEach((el) => {
            el.classList.add('active');
            el.classList.remove('paused');
        });
    }

    hideRecordingIndicator() {
        this._getRecIndicators().forEach((el) => {
            el.classList.remove('active', 'paused');
            el.innerHTML = '🔴 ';
        });
    }

    pauseRecordingIndicator() {
        this._getRecIndicators().forEach((el) => el.classList.add('paused'));
    }

    resumeRecordingIndicator() {
        this._getRecIndicators().forEach((el) => el.classList.remove('paused'));
    }

    _getRecIndicators() {
        return document.querySelectorAll(`[id^="${this.peer_id}__recIndicator"]`);
    }

    hasActiveRecorder() {
        return this.mediaRecorder !== null;
    }

    hasPendingRecordingSave() {
        return !!this._recordingSave?.pending;
    }

    isAwaitingRecordingDownload() {
        return !!this._recordingSave?.awaitingDownload;
    }

    static get mediaType() {
        return mediaType;
    }

    static get EVENTS() {
        return _EVENTS;
    }

    getTimeNow(date = new Date()) {
        if (this.chatTime12h) {
            return date.toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
            });
        }
        return date.toTimeString().split(' ')[0];
    }

    setChatTime12h(enabled) {
        this.chatTime12h = !!enabled;
        document.querySelectorAll('.msg-time[data-ts]').forEach((el) => {
            const ts = Number(el.dataset.ts);
            if (Number.isFinite(ts)) el.textContent = this.getTimeNow(new Date(ts));
        });
    }

    getId(id) {
        return document.getElementById(id);
    }

    getName(name) {
        return document.getElementsByName(name)[0];
    }

    getEcN(cn) {
        return document.getElementsByClassName(cn);
    }

    async getRoomInfo() {
        let room_info = await this.socket.request('getRoomInfo');
        return room_info;
    }

    refreshParticipantsCount() {
        this.socket.emit('refreshParticipantsCount');
    }

    getPeerAudioVolumeBar(peer_id) {
        return this.getId(peer_id + '___pVolume');
    }

    getPeerHandBtn(peer_id) {
        return this.getId(peer_id + '__hand');
    }

    getMapKeyByValue(map, searchValue) {
        for (let [key, value] of map.entries()) {
            if (value === searchValue) return key;
        }
    }

    getSelectedIndexValue(elem) {
        return elem.options[elem.selectedIndex].value;
    }

    // ####################################################
    // UTILITY
    // ####################################################

    sound(name, options) {
        return sound(name, options);
    }

    userLog(icon, message, position = 'top-end', timer = 5000) {
        return showSwalToast({
            background: swalBackground,
            position: position,
            timer: timer,
            timerProgressBar: timer > 1800,
            pauseOnHover: timer > 1800,
            queue: timer > 1800,
            ...(icon === 'html' ? { html: message } : { icon, title: message }),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
    }

    toast(icon, title, text, position = 'top-end', timer = 5000, sound = false) {
        if (sound) this.sound('alert');

        return showSwalToast({
            position: position,
            showCloseButton: true,
            showConfirmButton: false,
            timer: timer,
            timerProgressBar: true,
            background: swalBackground,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            icon: icon,
            title: title,
            text: text,
        });
    }

    msgPopup(type, message, timer = 3000, position) {
        switch (type) {
            case 'warning':
            case 'error':
            case 'info':
            case 'success':
            case 'toast': {
                if (type === 'warning' || type === 'error') this.sound('alert');
                const icon = type === 'toast' ? 'info' : type;
                const titles = {
                    error: 'Error',
                    info: 'Information',
                    success: 'Success',
                    warning: 'Warning',
                };
                return showSwalToast({
                    background: swalBackground,
                    toast: true,
                    position: position || 'top-end',
                    showCloseButton: true,
                    showConfirmButton: false,
                    timer,
                    timerProgressBar: true,
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                    icon,
                    title: titles[icon],
                    text: message,
                });
            }
            case 'html':
                Swal.fire({
                    background: swalBackground,
                    position: position || 'center',
                    icon: type,
                    html: message,
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                });
                break;
            // ......
            default:
                alert(message);
        }
    }

    msgHTML(data, icon, imageUrl, title, html, position = 'center') {
        switch (data.type) {
            case 'recording':
                switch (data.action) {
                    case enums.recording.started:
                    case enums.recording.start:
                    case enums.recording.serverStart:
                    case enums.recording.serverActive:
                        html = html + '<br/> Your presence implies you agree to being recorded';
                        toastMessage(6000);
                        break;
                    case enums.recording.stop:
                    case enums.recording.serverStop:
                        toastMessage(3000);
                        break;
                    //...
                    default:
                        break;
                }
                if (!this.speechInMessages) this.speechText(`${data.peer_name} ${data.action}`);
                break;
            //...
            default:
                defaultMessage();
                break;
        }
        // TOAST less invasive
        function toastMessage(duration = 3000) {
            return showSwalToast({
                background: swalBackground,
                position: 'top-end',
                icon: icon,
                showCloseButton: true,
                showConfirmButton: false,
                timerProgressBar: true,
                toast: true,
                timer: duration,
                title:
                    title ||
                    ([enums.recording.stop, enums.recording.serverStop].includes(data.action)
                        ? 'Recording stopped'
                        : data.action === enums.recording.serverActive
                          ? 'Recording is ON'
                          : 'Recording started'),
                html: html,
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
        }
        // DEFAULT
        function defaultMessage() {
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
            });
        }
        //...
    }

    thereAreParticipants() {
        // console.log('participantsCount ---->', participantsCount);
        return this.consumers.size > 0 || participantsCount > 1;
    }

    // ####################################################
    // MY SETTINGS
    // ####################################################

    toggleMySettings() {
        let mySettings = this.getId('mySettings');
        mySettings.style.top = '50%';
        mySettings.style.left = '50%';
        if (this.isMobileDevice) {
            mySettings.style.width = '100%';
            mySettings.style.height = '100%';
        }
        if (!this.isMySettingsOpen) {
            this.closeMobileSettingsNav();
        }
        mySettings.classList.toggle('show');
        this.isMySettingsOpen = !this.isMySettingsOpen;
        this.videoMediaContainer.style.opacity = this.isMySettingsOpen ? 0.3 : 1;
        this.syncSettingsVideoPreview();

        if (!this.isMySettingsOpen) {
            this.closeMobileSettingsNav();
            this.stopNetworkMonitor(true);
            if (typeof resetSettingsNavSearch === 'function') resetSettingsNavSearch();
            return;
        }

        const tabNetwork = this.getId('tabNetwork');
        if (tabNetwork && tabNetwork.style.display === 'block') {
            this.startNetworkMonitor();
        }
    }

    // Mirror my camera (with effects/background) above the video source select while settings is open
    syncSettingsVideoPreview() {
        const preview = this.getId('settingsVideoPreview');
        const previewVideo = this.getId('settingsVideoPreviewVideo');
        if (!preview || !previewVideo) return;
        // Also while the camera is off: my avatar, click to turn it on (like the pre-join)
        const show = this.isMySettingsOpen && !!BUTTONS.main.startVideoButton;
        const source = this.localVideoElement;
        const stream = show && source?.isConnected ? source.srcObject : null;
        const videoTrack = stream?.getVideoTracks?.()[0];
        const isLive = !!videoTrack && videoTrack.readyState === 'live';
        preview.hidden = !show;
        if (previewVideo.srcObject !== (isLive ? stream : null)) {
            previewVideo.srcObject = isLive ? stream : null;
            if (isLive) previewVideo.play().catch(() => {});
        }
        if (!show) return;
        previewVideo.classList.toggle('mirror', !!source?.classList.contains('mirror'));
        const isOff = !isLive || !videoTrack.enabled;
        preview.classList.toggle('is-off', isOff);
        if (isOff) this.updateSettingsVideoPreviewOff();
    }

    updateSettingsVideoPreviewOff() {
        const off = this.getId('settingsVideoPreviewOff');
        const img = this.getId('settingsVideoPreviewAvatar');
        if (!off || !img) return;

        const src = this.getMyAvatarUrl(176);
        // Same URL: keep the loaded image (a Gravatar may have been swapped to its initials fallback)
        if (img.dataset.src !== src) {
            img.dataset.src = src;
            img.parentElement.classList.remove('loaded');
            img.onload = () => img.parentElement.classList.add('loaded');
            img.onerror = () => img.parentElement.classList.remove('loaded');
            img.setAttribute('src', src);
        }

        const canTurnOn = !this.producerLabel.has(mediaType.video) && !this.isVideoLockedByModerator();
        off.classList.toggle('clickable', canTurnOn);
        if (canTurnOn) {
            off.setAttribute('role', 'button');
            off.setAttribute('tabindex', '0');
        } else {
            off.removeAttribute('role');
            off.removeAttribute('tabindex');
        }
        if (off.onclick) return;
        const turnOn = () => {
            if (!off.classList.contains('clickable') || startVideoButton.disabled) return;
            startVideoButton.click();
        };
        off.onclick = turnOn;
        off.onkeydown = (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            turnOn();
        };
    }

    // My avatar, same priority as my camera-off tile: custom avatar, Gravatar for emails, initials
    getMyAvatarUrl(size = 250) {
        if (this.peer_avatar && this.isValidAvatarURL(this.peer_avatar)) return this.peer_avatar;
        if (!cfg.useAvatarSvg) return image.avatar;
        return this.isValidEmail(this.peer_name)
            ? this.genGravatar(this.peer_name, size)
            : this.genAvatarSvg(this.peer_name, size);
    }

    watchSettingsVideoPreview(video) {
        // Assigning srcObject (effects, background) fires loadstart; mirroring toggles the class
        video.addEventListener('loadstart', () => this.syncSettingsVideoPreview());
        new MutationObserver(() => this.syncSettingsVideoPreview()).observe(video, {
            attributes: true,
            attributeFilter: ['class'],
        });
    }

    // One shared preview: Video tab (camera card) or the fallback Background tab (Visual effects has its own)
    moveSettingsVideoPreview(tabName) {
        const preview = this.getId('settingsVideoPreview');
        const target =
            tabName === 'tabVideoDevices'
                ? this.getId('cameraSettingsDiv')?.querySelector('.settings-card-title')
                : tabName === 'tabVirtualBackground'
                  ? this.getId('tabVirtualBackground')?.querySelector('.settings-section-intro')
                  : null;
        if (!preview || !target || target.nextElementSibling === preview) return;
        target.after(preview);
        // Detaching a media element pauses it
        const previewVideo = this.getId('settingsVideoPreviewVideo');
        if (previewVideo?.srcObject) previewVideo.play().catch(() => {});
    }

    openTab(evt, tabName) {
        let i, tabcontent, tablinks;
        tabcontent = this.getEcN('tabcontent');
        for (i = 0; i < tabcontent.length; i++) {
            tabcontent[i].style.display = 'none';
        }
        tablinks = this.getEcN('tablinks');
        for (i = 0; i < tablinks.length; i++) {
            tablinks[i].classList.remove('active');
            tablinks[i].setAttribute('aria-selected', 'false');
            tablinks[i].tabIndex = -1;
        }
        const activeTab = this.getId(tabName);
        activeTab.style.display = 'block';
        activeTab.parentElement.scrollTop = 0;
        evt.currentTarget.classList.add('active');
        evt.currentTarget.setAttribute('aria-selected', 'true');
        evt.currentTarget.tabIndex = 0;
        this.closeMobileSettingsNav();
        this.moveSettingsVideoPreview(tabName);

        if (tabName === 'tabNetwork') {
            this.startNetworkMonitor();
        } else {
            this.stopNetworkMonitor();
        }
    }

    setMobileSettingsNavState(open) {
        const mySettings = this.getId('mySettings');
        const mySettingsNavToggleBtn = this.getId('mySettingsNavToggleBtn');
        if (!mySettings) return;
        const compactSettingsLayout = window.matchMedia('(max-width: 830px)').matches;
        const shouldOpen = compactSettingsLayout && open;

        mySettings.classList.toggle('settings-nav-open', shouldOpen);

        if (mySettingsNavToggleBtn) {
            mySettingsNavToggleBtn.setAttribute('aria-expanded', String(shouldOpen));
            mySettingsNavToggleBtn.setAttribute(
                'aria-label',
                shouldOpen ? 'Close settings navigation' : 'Open settings navigation'
            );
        }
    }

    toggleMobileSettingsNav() {
        const mySettings = this.getId('mySettings');
        const mySettingsNav = this.getId('mySettingsNav');
        if (!mySettings || !mySettingsNav || !window.matchMedia('(max-width: 830px)').matches) return;
        const isOpen = mySettings.classList.contains('settings-nav-open');
        this.setMobileSettingsNavState(!isOpen);
    }

    closeMobileSettingsNav() {
        this.setMobileSettingsNavState(false);
    }

    startNetworkMonitor() {
        this.networkStats?.start();
    }

    stopNetworkMonitor(resetValues = false) {
        this.networkStats?.stop(resetValues);
    }

    changeBtnsBarPosition(position) {
        const positions = {
            vertical: {
                '--bottom-btns-top': '50%',
                '--bottom-btns-left': '15px',
                '--bottom-btns-bottom': 'auto',
                '--bottom-btns-translate-X': '0%',
                '--bottom-btns-translate-Y': '-50%',
                '--bottom-btns-margin-bottom': '0',
                '--bottom-btns-flex-direction': 'column',
            },
            horizontal: {
                '--bottom-btns-top': 'auto',
                '--bottom-btns-left': '50%',
                '--bottom-btns-bottom': '0',
                '--bottom-btns-translate-X': '-50%',
                '--bottom-btns-translate-Y': '0%',
                '--bottom-btns-margin-bottom': '16px',
                '--bottom-btns-flex-direction': 'row',
            },
        };
        const props = positions[position];
        if (props) {
            const root = document.documentElement.style;
            Object.entries(props).forEach(([key, value]) => root.setProperty(key, value));
            bottomButtons.querySelectorAll('.split-btn .dropdown').forEach((dropdown) => {
                dropdown.classList.toggle('dropup', position === 'horizontal');
                dropdown.classList.toggle('dropend', position === 'vertical');
            });
            bottomButtons.dataset.position = position;
            this.btnsBarPosition = position;
            this.updateButtonsBarPinnedOffset();
            if (typeof syncButtonsBarReserve === 'function') syncButtonsBarReserve();
        }
    }

    // Center the horizontal buttons bar over the video area when a side panel is pinned
    updateButtonsBarPinnedOffset() {
        if (!this.isMobileDevice && this.btnsBarPosition === 'horizontal') {
            const panelWidth = this.getPinnedSidePanelWidth();
            const left = panelWidth ? `${(100 - panelWidth) / 2}%` : '50%';
            document.documentElement.style.setProperty('--bottom-btns-left', left);
        }
        if (typeof syncButtonsBarSize === 'function') syncButtonsBarSize();
    }

    // ####################################################
    // PICTURE IN PICTURE
    // ####################################################

    handlePIP(elemId, pipId) {
        let videoPlayer = this.getId(elemId);
        let btnPIP = this.getId(pipId);
        if (btnPIP) {
            btnPIP.addEventListener('click', () => {
                if (document.pictureInPictureElement === videoPlayer) {
                    document.exitPictureInPicture().catch((error) => {
                        console.error('Failed to exit Picture-in-Picture mode:', error);
                    });
                } else if (document.pictureInPictureEnabled) {
                    videoPlayer.requestPictureInPicture().catch((error) => {
                        console.error('Failed to enter Picture-in-Picture mode:', error);
                        this.userLog('warning', error.message, 'top-end', 6000);
                        elemDisplay(btnPIP.id, false);
                    });
                }
            });
        }
        if (videoPlayer) {
            videoPlayer.addEventListener('enterpictureinpicture', () => {
                if (btnPIP) setColor(btnPIP, 'var(--state-on)');
            });
            videoPlayer.addEventListener('leavepictureinpicture', (event) => {
                console.log('Exited PiP mode');
                if (btnPIP) setColor(btnPIP, 'var(--ink)');
                if (videoPlayer.paused) {
                    videoPlayer.play().catch((error) => {
                        console.error('Error playing video after exit PIP mode:', error);
                    });
                }
            });
        }
    }

    // ####################################################
    // HANDLE DOCUMENT PIP
    // ####################################################

    async toggleDocumentPIP() {
        if (documentPictureInPicture.window) {
            documentPictureInPicture.window.close();
            console.log('DOCUMENT PIP close');
            return;
        }
        await this.documentPictureInPictureOpen();
    }

    documentPictureInPictureClose() {
        if (!showDocumentPipBtn) return;
        if (documentPictureInPicture.window) {
            documentPictureInPicture.window.close();
            console.log('DOCUMENT PIP close');
        }
    }

    async documentPictureInPictureOpen() {
        if (!showDocumentPipBtn) return;
        try {
            const pipWindow = await documentPictureInPicture.requestWindow({
                width: 300,
                height: 720,
            });

            function updateCustomProperties() {
                const documentStyle = getComputedStyle(document.documentElement);

                pipWindow.document.documentElement.style = `
                    --body-bg: ${documentStyle.getPropertyValue('--body-bg')};
                `;
            }

            updateCustomProperties();

            const pipStylesheet = document.createElement('link');
            const pipVideoContainer = document.createElement('div');

            pipStylesheet.type = 'text/css';
            pipStylesheet.rel = 'stylesheet';
            pipStylesheet.href = '../css/DocumentPiP.css';

            pipVideoContainer.className = 'pipVideoContainer';

            pipWindow.document.head.append(pipStylesheet);

            const fontAwesome = document.querySelector('link[href*="font-awesome"]');
            if (fontAwesome) {
                const pipFontAwesome = document.createElement('link');
                pipFontAwesome.rel = 'stylesheet';
                pipFontAwesome.href = fontAwesome.href;
                pipWindow.document.head.append(pipFontAwesome);
            }

            const pipControls = this.createDocumentPipControls(pipWindow);

            pipWindow.document.body.append(pipVideoContainer, pipControls.element);

            let videoElementObservers = [];

            function disconnectVideoElementObservers() {
                videoElementObservers.forEach((observer) => observer.disconnect());
                videoElementObservers = [];
            }

            function cloneVideoElements() {
                let foundVideo = false;

                disconnectVideoElementObservers();
                pipVideoContainer.innerHTML = '';

                [...document.querySelectorAll('video')].forEach((video) => {
                    console.log('DOCUMENT PIP found video id -----> ' + video.id);

                    // No video stream detected or is video share from URL or the settings preview...
                    if (!video.srcObject || video.id === '__videoShare' || video.id === 'settingsVideoPreviewVideo')
                        return;

                    // Skip hidden helper videos (video effects / virtual background sources) that have no id
                    if (!video.id || video.getAttribute('aria-hidden') === 'true') return;

                    const isPIPAllowed = !video.classList.contains('videoCircle'); // Check if not in privacy mode

                    const logMessage = [rc.videoProducerId, rc.screenProducerId].includes(video.id)
                        ? `DOCUMENT PIP PRODUCER: PiP allowed? -----> ${isPIPAllowed}`
                        : `DOCUMENT PIP CONSUMER: PiP allowed? -----> ${isPIPAllowed}`;

                    console.log(logMessage);

                    if (!isPIPAllowed) return;

                    // Video is ON and not in privacy mode continue....

                    foundVideo = true;

                    const pipVideo = document.createElement('video');

                    pipVideo.classList.add('pipVideo');
                    pipVideo.classList.toggle('mirror', video.classList.contains('mirror'));
                    pipVideo.srcObject = video.srcObject;
                    pipVideo.autoplay = true;
                    pipVideo.muted = true;

                    pipVideoContainer.append(pipVideo);

                    const videoElementObserver = new MutationObserver((mutations) => {
                        mutations.forEach((mutation) => {
                            if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
                                // Handle class changes in video elements
                                console.log(`Video ${mutation.target.id} class changed:`, mutation.target.className);
                                cloneVideoElements();
                            }
                        });
                    });

                    // Start observing for new videos and class changes
                    videoElementObserver.observe(video, { attributes: true, attributeFilter: ['class'] });
                    videoElementObservers.push(videoElementObserver);
                });

                // Keep the window open (the controls stay usable) and show a camera-off placeholder
                if (!foundVideo) {
                    const noVideo = document.createElement('div');
                    noVideo.className = 'pipNoVideo';
                    noVideo.innerHTML = '<i class="fas fa-video-slash" aria-hidden="true"></i>';
                    pipVideoContainer.append(noVideo);
                }

                return foundVideo;
            }

            cloneVideoElements();
            rc.videoVisibility?.refresh();

            const videoObserver = new MutationObserver(() => {
                cloneVideoElements();
            });

            videoObserver.observe(rc.videoMediaContainer, {
                childList: true,
            });

            const documentObserver = new MutationObserver(() => {
                updateCustomProperties();
            });

            documentObserver.observe(document.documentElement, {
                attributeFilter: ['style'],
            });

            pipWindow.addEventListener('unload', () => {
                videoObserver.disconnect();
                documentObserver.disconnect();
                disconnectVideoElementObservers();
                pipControls.destroy();
                // documentPictureInPicture.window is cleared once unload completes
                setTimeout(() => rc.videoVisibility?.refresh(), 0);
            });
        } catch (err) {
            userLog('warning', err.message, 'top-end', 6000);
        }
    }

    createDocumentPipControls(pipWindow) {
        const pipDocument = pipWindow.document;
        const mainButtons = this.getId('bottomButtons');
        const t = (s) => (window.i18n && typeof window.i18n.t === 'function' ? window.i18n.t(s, 'tooltips') : s);

        // Visible in the main toolbar (ignores the toolbar auto-hide on #bottomButtons itself)
        const isShown = (el) => {
            if (!el) return false;
            for (let node = el; node && node !== mainButtons; node = node.parentElement) {
                if (getComputedStyle(node).display === 'none') return false;
            }
            return true;
        };

        // Each PiP button proxies the matching main toolbar button, so all checks
        // (moderator rules, push-to-talk, device errors) stay in one place.
        const controls = [
            {
                id: 'pipAudioButton',
                on: this.getId('stopAudioButton'),
                off: this.getId('startAudioButton'),
                onTitle: 'Stop the audio',
                offTitle: 'Start the audio',
                offClass: 'muted',
                pushToTalk: true,
            },
            {
                id: 'pipVideoButton',
                on: this.getId('stopVideoButton'),
                off: this.getId('startVideoButton'),
                onTitle: 'Stop the video',
                offTitle: 'Start the video',
                offClass: 'muted',
            },
            {
                id: 'pipHandButton',
                on: this.getId('lowerHandButton'),
                off: this.getId('raiseHandButton'),
                onTitle: 'Lower your hand',
                offTitle: 'Raise your hand',
                onClass: 'raised',
            },
            {
                id: 'pipLeaveButton',
                on: this.getId('exitButton'),
                onTitle: 'Leave room',
                onClass: 'leave',
                leave: true,
            },
        ];

        const element = pipDocument.createElement('div');
        element.className = 'pipControls';

        const getTarget = (control) => {
            if (isShown(control.on)) return control.on;
            if (isShown(control.off)) return control.off;
            return null;
        };

        controls.forEach((control) => {
            const button = pipDocument.createElement('button');
            button.id = control.id;
            button.type = 'button';
            button.className = 'pipControlButton';
            button.append(pipDocument.createElement('i'));

            button.addEventListener('click', () => {
                if (control.leave) {
                    pipWindow.close();
                    window.focus();
                    return leaveRoom();
                }
                const target = getTarget(control);
                if (target && !target.disabled) target.click();
            });

            if (control.pushToTalk) {
                button.addEventListener('pointerdown', (e) => {
                    if (!isPushToTalkActive) return;
                    button.setPointerCapture(e.pointerId);
                    setPushToTalkPressed(true);
                });
                button.addEventListener('pointerup', () => setPushToTalkPressed(false));
                button.addEventListener('pointercancel', () => setPushToTalkPressed(false));
            }

            control.button = button;
            element.append(button);
        });

        const sync = () => {
            controls.forEach((control) => {
                const { button } = control;
                const target = getTarget(control);
                button.hidden = !target;
                if (!target) return;

                const isOn = target === control.on;
                const icon = target.querySelector('i');
                const title = t(isOn ? control.onTitle : control.offTitle);

                button.firstChild.className = icon ? icon.className : '';
                button.disabled = !!target.disabled;
                button.title = title;
                button.setAttribute('aria-label', title);
                if (control.onClass) button.classList.toggle(control.onClass, isOn);
                if (control.offClass) button.classList.toggle(control.offClass, !isOn);
            });
        };

        sync();

        const observer = new MutationObserver(sync);
        if (mainButtons) {
            observer.observe(mainButtons, {
                subtree: true,
                attributes: true,
                attributeFilter: ['class', 'style', 'disabled'],
            });
        }

        return { element, destroy: () => observer.disconnect() };
    }

    // ####################################################
    // FULL SCREEN
    // ####################################################

    isFullScreenSupported() {
        const fsSupported =
            document.fullscreenEnabled ||
            document.webkitFullscreenEnabled ||
            document.mozFullScreenEnabled ||
            document.msFullscreenEnabled;

        fsSupported ? this.handleFullScreenEvents() : (this.getId('fullScreenButton').style.display = 'none');

        return fsSupported;
    }

    handleFullScreenEvents() {
        document.addEventListener('fullscreenchange', (e) => {
            const fullscreenElement = document.fullscreenElement;
            if (!fullscreenElement) {
                const fullScreenIcon = this.getId('fullScreenIcon');
                fullScreenIcon.className = html.fullScreenOff;
                this.isDocumentOnFullScreen = false;
            }
        });
    }

    toggleRoomFullScreen() {
        const fullScreenIcon = this.getId('fullScreenIcon');
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
            fullScreenIcon.className = html.fullScreenOn;
            this.isDocumentOnFullScreen = true;
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
                fullScreenIcon.className = html.fullScreenOff;
                this.isDocumentOnFullScreen = false;
            }
        }
    }

    toggleFullScreen(elem = null) {
        if (this.isDocumentOnFullScreen) return;
        const element = elem ? elem : document.documentElement;
        const fullScreen = this.isFullScreen();
        fullScreen ? this.goOutFullscreen() : this.goInFullscreen(element);
        if (elem) this.isVideoOnFullScreen = !fullScreen;
    }

    isFullScreen() {
        const elementFullScreen =
            document.fullscreenElement ||
            document.webkitFullscreenElement ||
            document.mozFullScreenElement ||
            document.msFullscreenElement ||
            null;
        if (elementFullScreen === null) return false;
        return true;
    }

    goInFullscreen(element) {
        if (element.requestFullscreen) return element.requestFullscreen();
        else if (element.mozRequestFullScreen) return element.mozRequestFullScreen();
        else if (element.webkitRequestFullscreen) return element.webkitRequestFullscreen();
        else if (element.msRequestFullscreen) return element.msRequestFullscreen();
        else this.userLog('warning', 'Full screen mode not supported by this browser on this device', 'top-end');
    }

    goOutFullscreen() {
        // exitFullscreen lives on document, not on the fullscreen element
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.mozCancelFullScreen) document.mozCancelFullScreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        else if (document.msExitFullscreen) document.msExitFullscreen();
    }

    handleFS(elemId, fsId) {
        const videoPlayer = this.getId(elemId);
        const btnFs = this.getId(fsId);
        if (!videoPlayer || !btnFs) return;

        this.setTippy(fsId, 'Full screen', 'bottom');

        const videoWrap = this.getId(elemId + '__video');
        const fsTarget = videoWrap || videoPlayer;

        const getFsElement = () =>
            document.fullscreenElement ||
            document.webkitFullscreenElement ||
            document.mozFullScreenElement ||
            document.msFullscreenElement ||
            null;

        const sync = () => {
            const fsEl = getFsElement();
            const isThisVideoFullscreen = fsEl === fsTarget;
            if (isThisVideoFullscreen) {
                this.isVideoOnFullScreen = true;
                videoPlayer.style.pointerEvents = 'none';
                return;
            }

            if (!fsEl) {
                videoPlayer.style.pointerEvents = 'auto';
                this.isVideoOnFullScreen = false;
            }
        };

        if (!videoPlayer.dataset.fsSyncAttached) {
            videoPlayer.dataset.fsSyncAttached = '1';
            document.addEventListener('fullscreenchange', sync);
            document.addEventListener('webkitfullscreenchange', sync);
        }

        btnFs.addEventListener('click', () => {
            if (videoPlayer.classList.contains('videoCircle')) {
                return this.userLog('info', 'Full Screen not allowed if video on privacy mode', 'top-end');
            }
            this.toggleFullScreen(fsTarget);
            setTimeout(sync, 0);
        });
    }

    // ####################################################
    // HANDLE VIDEO | OBJ FIT | CONTROLS | PIN-UNPIN
    // ####################################################

    handleVideoObjectFit(value) {
        document.documentElement.style.setProperty('--videoObjFit', value);
        // Same tile size, different displayed frame: realign the drawing canvases
        if (typeof VideoDrawingOverlay !== 'undefined') VideoDrawingOverlay.resizeAll();
    }

    handleVideoControls(value) {
        isVideoControlsOn = value == 'on' ? true : false;
        let cameras = this.getEcN('Camera');
        for (let i = 0; i < cameras.length; i++) {
            let cameraId = cameras[i].id.replace('__video', '');
            let videoPlayer = this.getId(cameraId);
            videoPlayer.hasAttribute('controls')
                ? videoPlayer.removeAttribute('controls')
                : videoPlayer.setAttribute('controls', isVideoControlsOn);
        }
    }

    handlePN(elemId, pnId, camId, isScreen = false, isAvatar = false) {
        let videoPlayer = this.getId(elemId);
        let btnPn = this.getId(pnId);
        let cam = this.getId(camId);
        if (btnPn && videoPlayer && cam) {
            const restoreToGrid = () => {
                if (!isScreen && !isBroadcastingEnabled) videoPlayer.style.objectFit = 'var(--videoObjFit)';
                if (cam.parentNode === this.videoPinMediaContainer) this.videoPinMediaContainer.removeChild(cam);
                cam.className = 'Camera';
                this.videoMediaContainer.appendChild(cam);
                setColor(btnPn, 'var(--ink)');
            };
            btnPn.addEventListener('click', () => {
                if (!this.isPinSoundMuted) this.sound('click');
                if (!this.isApplyingFocusMode) this.autoPinnedSelfId = null;
                // Switch pin: move the currently pinned tile back to the grid and pin this one instead
                if (this.isVideoPinned && this.pinnedVideoPlayerId && this.pinnedVideoPlayerId !== videoPlayer.id) {
                    if (typeof this.restorePinnedVideoToGrid === 'function') this.restorePinnedVideoToGrid();
                    this.isVideoPinned = false;
                }
                // Pinning ends focus mode: the pinned video and the strip must be visible
                if (!this.isVideoPinned && isHideALLVideosActive && !this.isApplyingFocusMode) {
                    this.clearVideoFocusMode(false);
                }
                this.isVideoPinned = !this.isVideoPinned;
                if (this.isVideoPinned) {
                    if (!videoPlayer.classList.contains('videoCircle')) {
                        videoPlayer.style.objectFit = 'contain';
                    }
                    cam.className = 'pinned-video-container';
                    cam.style.width = '100%';
                    cam.style.height = '100%';
                    this.toggleVideoPin(pinVideoPosition.value);
                    this.videoPinMediaContainer.appendChild(cam);
                    this.videoPinMediaContainer.style.display = 'block';
                    this.pinnedVideoPlayerId = elemId;
                    this.restorePinnedVideoToGrid = restoreToGrid;
                    setColor(btnPn, 'var(--state-on)');
                } else {
                    restoreToGrid();
                    this.removeVideoPinMediaContainer();
                    if (!this.isApplyingParticipantViewMode && typeof setParticipantViewMode === 'function') {
                        clearTimeout(this.participantViewRestoreTimer);
                        this.participantViewRestoreTimer = null;
                        setParticipantViewMode('grid', true, false);
                    }
                }
                handleAspectRatio();
                if (
                    this.isFollowMeActive &&
                    isPresenter &&
                    !this.isApplyingDominantSpeaker &&
                    !this.isApplyingFocusMode
                ) {
                    if (this.isVideoPinned) {
                        const peerId = videoPlayer.getAttribute('name');
                        this.emitFollowMe({ action: 'pin', peerId: peerId });
                    } else {
                        this.emitFollowMe({ action: 'unpin' });
                    }
                }
            });

            if (isAvatar && !this.isMobileDevice && this.videoMediaContainer.childElementCount > 1) btnPn.click();
            this.scheduleParticipantViewRestore();
        }
    }

    autoPinLocalScreenShare(screenProducerId = this.screenProducerId) {
        if (this.isMobileDevice || !screenProducerId) return false;
        if (participantsCount <= 1 && !this.producerLabel.has(mediaType.video)) return false;

        const screenElement = this.getId(screenProducerId);
        const pinButton = this.getId(`${screenProducerId}__pin`);
        if (!screenElement || !pinButton) return false;
        if (this.isVideoPinned && this.pinnedVideoPlayerId === screenElement.id) return true;

        if (this.isVideoPinned && this.pinnedVideoPlayerId) {
            const pinnedButton = this.getId(`${this.pinnedVideoPlayerId}__pin`);
            if (!pinnedButton) return false;
            // Programmatic unpin: the screen takes the stage, the selected participant view must not become grid
            this.isApplyingParticipantViewMode = true;
            try {
                pinnedButton.click();
            } finally {
                this.isApplyingParticipantViewMode = false;
            }
            if (this.isVideoPinned) return false;
        }

        pinButton.click();
        return this.isVideoPinned && this.pinnedVideoPlayerId === screenElement.id;
    }

    // Mobile has no per-tile pin UI, but the hidden button lets the participant view (speaker top/bottom/1:1) pin tiles
    appendPinButton(vb, pn) {
        if (this.isMobileDevice) pn.classList.add('hidden');
        vb.appendChild(pn);
    }

    scheduleParticipantViewRestore() {
        // Focus mode brings back its own speaker view on unfocus
        if (!this.isStageAvailable() || isHideALLVideosActive) return;
        const mode = localStorageSettings?.participant_view;
        if (!mode?.startsWith('speaker-') && mode !== 'livestream') return;

        clearTimeout(this.participantViewRestoreTimer);
        this.participantViewRestoreTimer = setTimeout(() => {
            this.participantViewRestoreTimer = null;
            if (this.isStageAvailable() && !isHideALLVideosActive && typeof setParticipantViewMode === 'function') {
                setParticipantViewMode(mode, false, false);
            }
        }, 250);
    }

    toggleVideoPin(position) {
        if (!this.isVideoPinned) return;
        // Side-by-side layouts are too narrow on phones
        if (this.isMobileDevice && ['speaker-left', 'speaker-right', 'vertical'].includes(position)) {
            position = 'speaker-top';
        }
        const pinnedPanelWidth = this.getPinnedSidePanelWidth();
        const contentWidth = 100 - pinnedPanelWidth;
        // Speaker left/right: bounded column, so wide screens give the extra width to the pinned video
        const thumbnailWidth = `clamp(var(--pinned-column-min, 200px), ${contentWidth * 0.2}%, var(--pinned-column-max, 320px))`;
        const speakerWidth = `calc(${contentWidth}% - ${thumbnailWidth})`;
        // Fixed-size thumbnail strip: consistent tiles for any participant count on all devices,
        // growing by the buttons bar reserve when the strip touches the bottom of the screen
        const stripSize = 'var(--pinned-strip-size, 20vh)';
        const stripWithBar = `calc(${stripSize} + var(--buttons-bar-reserve, 0px))`;
        this.videoPinMediaContainer.style.top = 0;
        this.videoPinMediaContainer.style.left = 0;
        this.videoPinMediaContainer.style.width = contentWidth + '%';
        this.videoPinMediaContainer.style.height = '100%';
        this.videoMediaContainer.style.display = 'flex';
        this.videoMediaContainer.style.top = 0;
        this.videoMediaContainer.style.left = '';
        this.videoMediaContainer.style.right = '';
        this.videoMediaContainer.style.width = contentWidth + '%';
        this.videoMediaContainer.style.height = '100%';
        // Only the container touching the bottom of the screen reserves room for the buttons bar
        this.videoMediaContainer.classList.remove('no-bar-reserve');
        this.videoPinMediaContainer.classList.remove('no-bar-reserve');
        switch (position) {
            case 'speaker-bottom':
            case 'top':
                this.videoPinMediaContainer.style.top = stripSize;
                this.videoPinMediaContainer.style.width = contentWidth + '%';
                this.videoPinMediaContainer.style.height = `calc(100% - ${stripSize})`;
                this.videoMediaContainer.style.height = stripSize;
                this.videoMediaContainer.classList.add('no-bar-reserve');
                break;
            case 'speaker-left':
            case 'vertical':
                this.videoPinMediaContainer.style.width = speakerWidth;
                this.videoMediaContainer.style.width = thumbnailWidth;
                this.videoMediaContainer.style.right = pinnedPanelWidth + '%';
                break;
            case 'speaker-top':
            case 'horizontal':
                this.videoPinMediaContainer.style.height = `calc(100% - ${stripWithBar})`;
                this.videoMediaContainer.style.top = `calc(100% - ${stripWithBar})`;
                this.videoMediaContainer.style.height = stripWithBar;
                this.videoPinMediaContainer.classList.add('no-bar-reserve');
                break;
            case 'speaker-right':
                this.videoPinMediaContainer.style.left = thumbnailWidth;
                this.videoPinMediaContainer.style.width = speakerWidth;
                this.videoMediaContainer.style.width = thumbnailWidth;
                break;
            case 'speaker-1:1':
            case 'livestream':
                this.videoMediaContainer.style.display = 'none';
                break;
            default:
                break;
        }
        if (position !== 'speaker-1:1' && position !== 'livestream') resizeVideoMedia();
    }

    // ####################################################
    // STAGE PANELS (WHITEBOARD, EDITOR)
    // ####################################################

    // They pin like a video tile (pinnedVideoPlayerId is the panel id, button '<id>__pin'), so the room's pin
    // logic (switching pins, view modes, follow-me unpin) moves them in and out of the layout like any pinned video
    pinStagePanel(panel, restoreHome) {
        // Pinning ends focus mode: the pinned panel and the strip must be visible
        if (!this.isApplyingFocusMode) this.clearVideoFocusMode(false);
        // Switch pin: what is currently pinned leaves the stage
        if (this.isVideoPinned && this.pinnedVideoPlayerId) {
            if (typeof this.restorePinnedVideoToGrid === 'function') this.restorePinnedVideoToGrid();
            this.isVideoPinned = false;
        }
        this.parkOtherStagePanel(panel);
        this.isVideoPinned = true;
        this.toggleVideoPin(pinVideoPosition.value);
        this.videoPinMediaContainer.appendChild(panel);
        this.videoPinMediaContainer.style.display = 'block';
        this.pinnedVideoPlayerId = panel.id;
        this.restorePinnedVideoToGrid = restoreHome;
    }

    unpinStagePanel() {
        this.removeVideoPinMediaContainer();
        if (!this.isApplyingParticipantViewMode) {
            clearTimeout(this.participantViewRestoreTimer);
            this.participantViewRestoreTimer = null;
            setParticipantViewMode('grid', true, false);
        }
        handleAspectRatio();
    }

    // Only one of them fits the stage: the other stays open but hidden, instead of floating over the pinned one
    parkOtherStagePanel(panel) {
        const other = panel === whiteboard ? editorRoom : whiteboard;
        panel.classList.remove('stage-parked');
        const isOtherOpen = other.classList.contains('show');
        other.classList.toggle('stage-parked', isOtherOpen);
        this.parkedStagePanel = isOtherOpen ? other : null;
    }

    // A closed panel gives the stage back to the one parked behind it
    releaseStagePanel(panel) {
        panel.classList.remove('stage-parked');
        // Closed during focus mode: leaving focus must not open it again
        if (this.focusRestoreView?.pinnedId === panel.id) this.focusRestoreView.pinnedId = null;
        const parked = this.parkedStagePanel;
        if (parked === panel) this.parkedStagePanel = null;
        else if (parked && !this.isPresentationPinned()) parked === whiteboard ? pinWhiteboard(true) : this.editorPin();
    }

    // A shared screen or video is on the stage
    isPresentationPinned() {
        if (!this.isVideoPinned) return false;
        if (this.pinnedVideoPlayerId === '__videoShare') return true;
        const tile = this.getId(this.pinnedVideoPlayerId)?.closest('[data-media-type]');
        return tile?.dataset.mediaType === mediaType.screen;
    }

    getPinnedSidePanelWidth() {
        if (this.isBreakoutPinned) return 30;
        if (this.isChatPinned || (this.isPollPinned && !this.isPollMaximized) || this.transcription.isPin()) return 25;
        return 0;
    }

    refreshVideoPinLayout() {
        this.updateButtonsBarPinnedOffset();
        document.documentElement.style.setProperty('--side-panel-width', `${this.getPinnedSidePanelWidth()}%`);
        if (this.isVideoPinned) this.toggleVideoPin(pinVideoPosition.value);
    }

    // ####################################################
    // HANDLE VIDEO ZOOM-IN/OUT
    // ####################################################

    handleZV(elemId, divId, peerId) {
        let videoPlayer = this.getId(elemId);
        let videoWrap = this.getId(divId);
        let videoPeerId = peerId;
        if (!videoPlayer || !videoWrap) return;

        const ZOOM_IN_FACTOR = 1.1;
        const ZOOM_OUT_FACTOR = 0.9;
        const MAX_ZOOM = 15;
        const MIN_ZOOM = 1;

        let zoom = 1;
        let pan = { x: 0, y: 0 }; // Fraction of the video size, so it still fits when the tile is resized

        // The zoomed video always covers its tile
        const setPan = (x, y) => {
            const max = (zoom - 1) / 2;
            pan = { x: Math.max(-max, Math.min(max, x)), y: Math.max(-max, Math.min(max, y)) };
            videoPlayer.style.translate = `${pan.x * 100}% ${pan.y * 100}%`;
        };

        // Zoom keeping the point under `focus` (from the center of the video) in place. Via `scale` + `translate`
        // around the center origin, so the .mirror rotateY(180deg) still flips around the center and isn't overridden
        const zoomBy = (factor, focus = { x: 0, y: 0 }) => {
            const previousZoom = zoom;
            zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * factor));
            const ratio = zoom / previousZoom;
            videoPlayer.style.transformOrigin = 'center';
            videoPlayer.style.scale = zoom;
            videoPlayer.style.cursor = zoom === 1 ? 'pointer' : 'grab';
            setPan(focus.x * (1 - ratio) + pan.x * ratio, focus.y * (1 - ratio) + pan.y * ratio);
        };

        const resetZoom = () => {
            zoom = 1;
            pan = { x: 0, y: 0 };
            videoPlayer.style.scale = '';
            videoPlayer.style.translate = '';
            videoPlayer.style.transformOrigin = 'center';
            videoPlayer.style.cursor = 'pointer';
        };

        // Tilt-wheel / horizontal swipe (deltaY 0) must not zoom; leave it to native horizontal scrolling
        const isHorizontalWheel = (e) => e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY);

        videoPlayer.addEventListener('wheel', (e) => {
            if (isHorizontalWheel(e)) return;
            e.preventDefault();
            if (this.isZoomCenterMode) return zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2);
            if (isVideoPrivacyActive) return;
            const rect = videoWrap.getBoundingClientRect();
            const focus = {
                x: (e.clientX - rect.left) / videoPlayer.offsetWidth - 0.5,
                y: (e.clientY - rect.top) / videoPlayer.offsetHeight - 0.5,
            };
            zoomBy(e.deltaY < 0 ? ZOOM_IN_FACTOR : ZOOM_OUT_FACTOR, focus);
        });

        this.handleVideoDrag(
            videoPlayer,
            () => zoom > 1 && !videoPlayer.classList.contains('videoCircle'),
            (dx, dy) => setPan(pan.x + dx / videoPlayer.offsetWidth, pan.y + dy / videoPlayer.offsetHeight)
        );

        videoPlayer.addEventListener('zoomreset', resetZoom);

        if (!this.isZoomCenterMode) {
            videoWrap.addEventListener('mouseleave', () => {
                if (videoPeerId === this.peer_id) resetZoom();
            });
        }
    }

    /**
     * Move a zoomed video around by dragging it with the mouse
     *
     * @param {HTMLVideoElement} video
     * @param {function(): boolean} canDrag
     * @param {function(number, number): void} onDrag called with the distance in px
     */
    handleVideoDrag(video, canDrag, onDrag) {
        const DRAG_MOVE_PX = 4;
        let last = null; // Last position while the button is down
        let isDragged = false;

        video.addEventListener('pointerdown', (e) => {
            isDragged = false;
            if (e.pointerType !== 'mouse' || e.button !== 0 || video.controls || !canDrag()) return;
            last = { x: e.clientX, y: e.clientY };
            video.setPointerCapture(e.pointerId); // Keep dragging outside of the video
        });

        video.addEventListener('pointermove', (e) => {
            if (!last) return;
            const dx = e.clientX - last.x;
            const dy = e.clientY - last.y;
            if (!isDragged && Math.hypot(dx, dy) < DRAG_MOVE_PX) return;
            isDragged = true;
            last = { x: e.clientX, y: e.clientY };
            video.style.cursor = 'grabbing';
            onDrag(dx, dy);
        });

        video.addEventListener('lostpointercapture', () => {
            last = null;
            video.style.cursor = canDrag() ? 'grab' : 'pointer';
        });

        // The end of a drag is not a click: do not toggle the full screen or the menu bar
        video.addEventListener(
            'click',
            (e) => {
                if (isDragged) e.stopPropagation();
                isDragged = false;
            },
            { capture: true }
        );
    }

    // ####################################################
    // DROPDOWN MENU HELPERS
    // ####################################################

    createDropdownItem(btnEl, label, dropdownContent, isDanger = false, isActive = null) {
        const item = document.createElement('div');
        item.className = 'navbar-dropdown-item';
        if (typeof isActive === 'function') item._isActive = isActive;
        item.appendChild(btnEl);
        const span = document.createElement('span');
        const caption = document.createTextNode(window.i18n?.t(label, 'buttons') || label);
        caption.__i18nSrc = label;
        span.appendChild(caption);
        item.appendChild(span);
        item.classList.toggle('menu-danger', isDanger);
        let dispatching = false;
        item.addEventListener('click', (e) => {
            if (dispatching) return;
            e.stopPropagation();
            dispatching = true;
            btnEl.click();
            dispatching = false;
            if (dropdownContent) dropdownContent.classList.remove('show');
        });
        return item;
    }

    // tier: when the menu bar hides the button, 'secondary' always, 'main' on small tiles, 'compact' on tiny ones
    createResponsiveDropdownItem(sourceButton, label, tier = 'secondary', dropdownContent = null) {
        sourceButton.classList.add(`navbar-${tier}-action`);
        const proxyButton = sourceButton.cloneNode(false);
        proxyButton.removeAttribute('id');
        proxyButton.removeAttribute('style');
        proxyButton.addEventListener('click', () => sourceButton.click());
        // Toggle buttons (pin, focus, PiP, privacy) mark their on state by coloring the source button
        const item = this.createDropdownItem(
            proxyButton,
            label,
            dropdownContent,
            false,
            () => sourceButton.style.color === 'var(--state-on)'
        );
        // No duplicate in the menu while the menu bar has room for the button itself
        if (tier === 'compact') item._isInBar = () => sourceButton.getClientRects().length > 0;
        return item;
    }

    refreshDropdownActiveItems(dropdownContent) {
        if (!dropdownContent) return;
        dropdownContent.querySelectorAll('.navbar-dropdown-item').forEach((item) => {
            if (typeof item._isActive === 'function') item.classList.toggle('active', !!item._isActive());
            if (typeof item._isInBar === 'function') item.classList.toggle('in-bar', item._isInBar());
        });
    }

    createResponsiveDropdownRangeItem(sourceRange, label, iconClass) {
        sourceRange.classList.add('navbar-secondary-action');
        const item = document.createElement('div');
        item.className = 'navbar-dropdown-item navbar-dropdown-control';

        const icon = document.createElement('i');
        icon.className = `fas ${iconClass}`;
        const span = document.createElement('span');
        const caption = document.createTextNode(window.i18n?.t(label, 'buttons') || label);
        caption.__i18nSrc = label;
        span.appendChild(caption);
        const proxyRange = sourceRange.cloneNode(false);
        proxyRange.removeAttribute('id');
        proxyRange.removeAttribute('style');

        proxyRange.addEventListener('input', () => {
            sourceRange.value = proxyRange.value;
            sourceRange.dispatchEvent(new Event('input', { bubbles: true }));
        });
        sourceRange.addEventListener('input', () => {
            proxyRange.value = sourceRange.value;
        });

        item.append(icon, span, proxyRange);
        return item;
    }

    handleDropdownEvents(dropdownDiv, dropdownBtn, dropdownContent) {
        let closeTimer = null;
        let openTimer = null;

        const positionDropdown = () => {
            const gap = 2;
            const viewportMargin = 8;
            // Use the whole viewport height; the menu only scrolls when it is taller than the window.
            dropdownContent.style.maxHeight = Math.max(0, window.innerHeight - viewportMargin * 2) + 'px';
            const buttonRect = dropdownBtn.getBoundingClientRect();
            const menuRect = dropdownContent.getBoundingClientRect();
            const spaceBelow = window.innerHeight - buttonRect.bottom - gap - viewportMargin;
            const spaceAbove = buttonRect.top - gap - viewportMargin;
            let top;
            if (menuRect.height <= spaceBelow) {
                top = buttonRect.bottom + gap;
            } else if (menuRect.height <= spaceAbove) {
                top = buttonRect.top - menuRect.height - gap;
            } else {
                // Fits neither side: shift it up just enough to keep the whole menu on screen.
                top = window.innerHeight - viewportMargin - menuRect.height;
            }
            top = Math.max(viewportMargin, top);
            const left = Math.min(
                Math.max(viewportMargin, buttonRect.right - menuRect.width),
                window.innerWidth - menuRect.width - viewportMargin
            );

            dropdownContent.style.top = top + 'px';
            dropdownContent.style.right = 'auto';
            dropdownContent.style.left = Math.max(viewportMargin, left) + 'px';
        };
        dropdownContent._positionDropdown = positionDropdown;

        const showDropdown = () => {
            clearTimeout(openTimer);
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
            document.querySelectorAll('.navbar-dropdown-content.show').forEach((el) => {
                if (el !== dropdownContent) el.classList.remove('show');
            });
            // Only the fullscreen element's subtree is rendered, so host the menu there while a tile is fullscreen.
            const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
            const host = fsEl && !(fsEl instanceof HTMLMediaElement) ? fsEl : document.body;
            if (dropdownContent.parentElement !== host) host.appendChild(dropdownContent);
            this.refreshDropdownActiveItems(dropdownContent);
            dropdownContent.classList.add('show');
            positionDropdown();
        };

        const scheduleClose = () => {
            if (closeTimer) clearTimeout(closeTimer);
            closeTimer = setTimeout(() => {
                dropdownContent.classList.remove('show');
                closeTimer = null;
            }, 200);
        };

        // Desktop: open on hover. In the center of the video, not when the mouse is only crossing the tile
        dropdownDiv.addEventListener('mouseenter', () => {
            if (!dropdownDiv.closest('.tile-center-bar')) return showDropdown();
            clearTimeout(openTimer);
            openTimer = setTimeout(showDropdown, 150);
        });
        dropdownBtn.addEventListener('click', () => showDropdown());

        // Close with delay when mouse leaves both the button and the dropdown content
        dropdownDiv.addEventListener('mouseleave', (e) => {
            clearTimeout(openTimer);
            if (!dropdownContent.contains(e.relatedTarget)) {
                scheduleClose();
            }
        });
        dropdownContent.addEventListener('mouseenter', () => {
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
        });
        dropdownContent.addEventListener('mouseleave', (e) => {
            if (!dropdownDiv.contains(e.relatedTarget)) {
                scheduleClose();
            }
        });

        // Mobile: toggle on tap
        dropdownBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dropdownContent.classList.contains('show')) {
                dropdownContent.classList.remove('show');
            } else {
                showDropdown();
            }
        });
    }

    // ####################################################
    // HANDLE VIDEO AND MENU BAR
    // ####################################################

    handleVB(videoId, videoBarId) {
        const videoPlayer = this.getId(videoId);
        const videoBar = this.getId(videoBarId);
        if (!videoPlayer || !videoBar) return;

        // The ⋮ menu is portaled to <body>, so entering it leaves the tile: keep the bar up while the pointer is in it
        const menus = [...videoBar.querySelectorAll('.navbar-dropdown > button')]
            .map((btn) => btn._dropdownContent)
            .filter(Boolean);
        const isKeptVisible = () => document.body.classList.contains('keep-video-buttons-visible');
        const isInside = (node) => !!node && (videoPlayer.contains(node) || menus.some((menu) => menu.contains(node)));

        let hideTimer = null;
        const cancelHide = () => {
            clearTimeout(hideTimer);
            hideTimer = null;
        };

        const showBar = () => {
            cancelHide();
            hideVideoMenuBar(videoBarId);
            setCamerasBorderNone();
            if (participantsCount > 1) {
                videoPlayer.style.setProperty('border', 'var(--videoBar-active)', 'important');
            }
            if (!videoBar.classList.contains('hidden')) return;
            show(videoBar);
            // A kept-visible bar is already on screen, replaying the entrance would only flicker
            if (isKeptVisible()) return;
            animateCSS(videoBar, videoBar.classList.contains('tile-center-bar') ? 'fadeIn' : 'fadeInDown');
        };

        const hideBar = () => {
            cancelHide();
            menus.forEach((menu) => menu.classList.remove('show'));
            // Another tile took over while this one was waiting to hide: leave its bar alone
            if (videoBar.classList.contains('hidden')) return;
            setCamerasBorderNone();
            hideVideoMenuBar('ALL');
        };

        const onLeave = (e) => {
            if (isInside(e.relatedTarget)) return;
            cancelHide();
            // Short grace period to cross the gap between the ⋮ button and its open menu
            if (menus.some((menu) => menu.classList.contains('show'))) {
                hideTimer = setTimeout(hideBar, 200);
            } else {
                hideBar();
            }
        };

        if (this.isDesktopDevice) {
            videoPlayer.addEventListener('mouseenter', showBar);
        } else {
            videoPlayer.addEventListener('click', () => {
                videoBar.classList.contains('hidden') || isKeptVisible() ? showBar() : hideBar();
            });
        }

        if (!this.isMobileDevice) {
            videoPlayer.addEventListener('mouseleave', onLeave);
            menus.forEach((menu) => {
                menu.addEventListener('mouseenter', cancelHide);
                menu.addEventListener('mouseleave', onLeave);
            });
        }
    }

    // ####################################################
    // REMOVE VIDEO PIN MEDIA CONTAINER
    // ####################################################

    removeVideoPinMediaContainer() {
        this.videoPinMediaContainer.style.display = 'none';
        this.videoMediaContainerUnpin();
        this.pinnedVideoPlayerId = null;
        this.restorePinnedVideoToGrid = null;
        this.isVideoPinned = false;
        if (this.isChatPinned) {
            this.chatPin();
        }
        if (this.isPollPinned) {
            this.pollPin();
        }
        if (this.isBreakoutPinned) {
            this.breakoutPin();
        }
        if (this.transcription.isPin()) {
            this.transcription.pinned();
        }
    }

    videoMediaContainerPin() {
        this.videoMediaContainer.style.top = 0;
        this.videoMediaContainer.style.width = '75%';
        this.videoMediaContainer.style.height = '100%';
    }

    videoMediaContainerUnpin() {
        this.videoMediaContainer.style.display = 'flex';
        this.videoMediaContainer.style.top = 0;
        this.videoMediaContainer.style.left = '';
        this.videoMediaContainer.style.right = '';
        this.videoMediaContainer.style.width = '100%';
        this.videoMediaContainer.style.height = '100%';
        this.videoMediaContainer.classList.remove('no-bar-reserve');
        this.videoPinMediaContainer.classList.remove('no-bar-reserve');
    }

    adaptVideoObjectFit(index) {
        // 1 (cover) 2 (contain)
        BtnVideoObjectFit.selectedIndex = index;
        BtnVideoObjectFit.onchange();
    }

    // ####################################################
    // TAKE SNAPSHOT
    // ####################################################

    handleTS(elemId, tsId) {
        let videoPlayer = this.getId(elemId);
        let btnTs = this.getId(tsId);
        if (btnTs && videoPlayer) {
            btnTs.addEventListener('click', () => {
                if (this.isGuestFeatureBlocked('snapshot')) return;
                if (videoPlayer.classList.contains('videoCircle')) {
                    return this.userLog('info', 'SnapShoot not allowed if video on privacy mode', 'top-end');
                }
                this.sound('snapshot');
                let context, canvas, width, height, dataURL;
                width = videoPlayer.videoWidth;
                height = videoPlayer.videoHeight;
                canvas = canvas || document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                context = canvas.getContext('2d');
                context.drawImage(videoPlayer, 0, 0, width, height);
                dataURL = canvas.toDataURL('image/png');
                // console.log(dataURL);
                saveDataToFile(dataURL, getDataTimeString() + '-SNAPSHOT.png');
            });
        }
    }

    // ####################################################
    // HANDLE VIDEO DRAWING OVERLAY
    // ####################################################

    handleVideoDrawing(data) {
        if (typeof VideoDrawingOverlay === 'undefined') return;
        if (
            !data ||
            !data.producerId ||
            (!['text', 'annotation', 'laser', 'permissions'].includes(data.type) && !data.paths)
        )
            return;
        // Translate the canonical producerId to our local camera div ID.
        // If we are the producer, the div is {producerId}__video.
        // If we are a consumer of that producer, the div is {consumerId}__video.
        let cameraId = data.producerId + '__video';
        if (!document.getElementById(cameraId)) {
            const consumerId = this.getConsumerIdByProducerId(data.producerId);
            if (consumerId) {
                cameraId = consumerId + '__video';
            }
        }
        VideoDrawingOverlay.receiveRemoteDrawing({
            type: data.type || 'pen',
            cameraId,
            producerId: data.producerId,
            paths: data.paths,
            drawerId: data.drawerId,
            peerName: data.peer_name,
            peer_name: data.peer_name,
            action: data.action,
            annotationId: data.annotationId,
            text: data.text,
            x: data.x,
            y: data.y,
            tool: data.tool,
            color: data.color,
            width: data.width,
            points: data.points,
            clearAll: data.clearAll,
            end: data.end,
            allowed: data.allowed,
        });
    }

    handleDW(dwBtnId, camDivId) {
        const btnDw = this.getId(dwBtnId);
        const camDiv = this.getId(camDivId);
        if (!btnDw || !camDiv) return;
        VideoDrawingOverlay.canDraw = () => !this._moderator.screen_annotations_cant_draw || isPresenter;
        // Wire up the global emit callback (once) so VideoDrawingOverlay
        // can send batched strokes through the signaling server.
        // Translates the local cameraId to a canonical producerId so remote
        // peers can resolve it to their own consumer div.
        if (typeof VideoDrawingOverlay !== 'undefined' && !VideoDrawingOverlay.onEmitDrawing) {
            VideoDrawingOverlay.getLocalDrawerId = () => this.socket.id;
            VideoDrawingOverlay.resolveDrawerName = (drawerId) =>
                drawerId === this.socket.id ? this.peer_name : this.peers.get(drawerId)?.peer_name || 'Participant';
            VideoDrawingOverlay.getProducerOwnerId = (producerId) =>
                this.producerLabel.get(mediaType.screen) === producerId ? this.socket.id : null;
            VideoDrawingOverlay.onEmitDrawing = (data) => {
                // Persistent annotations must reach the server even while alone so late joiners can replay them.
                if (!['text', 'annotation', 'permissions'].includes(data.type) && !this.thereAreParticipants()) return;

                // cameraId format: "{id}__video" — extract the base ID
                const baseId = data.cameraId?.replace('__video', '');

                // Determine the canonical producer ID:
                // - If baseId is a producer we own, it's already the producer ID.
                // - If baseId is a consumer ID, look up the producer ID.
                let producerId = data.producerId || baseId;
                const mappedProducerId = baseId && this.getProducerIdByConsumerId(baseId);
                if (mappedProducerId) {
                    producerId = mappedProducerId;
                }

                this.socket.emit('videoDrawing', {
                    ...data,
                    producerId,
                    paths: data.paths,
                });
            };
        }

        const baseId = camDiv.id.replace('__video', '');
        const producerId = this.getProducerIdByConsumerId(baseId) || baseId;
        const overlay = VideoDrawingOverlay.getOrCreate(camDiv, producerId);
        overlay.bindControls(btnDw);
    }

    // ####################################################
    // HANDLE VIDEO MIRROR
    // ####################################################

    handleMV(elemId, tsId) {
        let videoPlayer = this.getId(elemId);
        let btnMv = this.getId(tsId);
        if (btnMv && videoPlayer) {
            btnMv.addEventListener('click', () => {
                videoPlayer.classList.toggle('mirror');
                // Update only current session local webcam mirror preference.
                const isLocalWebcam = videoPlayer.getAttribute('name') === this.peer_id;
                if (isLocalWebcam) {
                    sessionVideoMirror = videoPlayer.classList.contains('mirror');
                }
            });
        }
    }

    // ####################################################
    // VIDEO CIRCLE - PRIVACY MODE
    // ####################################################

    handleVP(elemId, vpId) {
        const startVideoInPrivacyMode =
            this._moderator.video_start_privacy || localStorageSettings.moderator_video_start_privacy;
        let videoPlayer = this.getId(elemId);
        let btnVp = this.getId(vpId);
        if (btnVp && videoPlayer) {
            btnVp.addEventListener('click', () => {
                this.sound('click');
                this.toggleVideoPrivacyMode();
            });

            if (startVideoInPrivacyMode) {
                btnVp.click();
            }
        }
    }

    toggleVideoPrivacyMode() {
        isVideoPrivacyActive = !isVideoPrivacyActive;
        this.setVideoPrivacyStatus(this.peer_id, isVideoPrivacyActive);
        this.emitCmd({
            type: 'privacy',
            peer_id: this.peer_id,
            active: isVideoPrivacyActive,
            broadcast: true,
        });
    }

    setVideoPrivacyStatus(elemName, privacy) {
        if (elemName === this.peer_id) {
            const btnVp = this.getId(this.peer_id + '__vp');
            if (btnVp) setColor(btnVp, privacy ? 'var(--state-on)' : 'var(--ink)');
        }
        let videoPlayer = this.getName(elemName);
        if (!videoPlayer) return;
        if (privacy) {
            videoPlayer.classList.remove('videoDefault');
            videoPlayer.classList.add('videoCircle');
            videoPlayer.style.objectFit = 'cover';
        } else {
            videoPlayer.classList.remove('videoCircle');
            videoPlayer.classList.add('videoDefault');
            videoPlayer.style.objectFit = 'var(--videoObjFit)';
        }
    }

    // ####################################################
    // DRAGGABLE
    // ####################################################

    makeDraggable(elmnt, dragObj) {
        let pos1 = 0,
            pos2 = 0,
            pos3 = 0,
            pos4 = 0;
        if (dragObj) {
            dragObj.onmousedown = dragMouseDown;
        } else {
            elmnt.onmousedown = dragMouseDown;
        }
        function dragMouseDown(e) {
            e = e || window.event;
            e.preventDefault();
            pos3 = e.clientX;
            pos4 = e.clientY;
            document.onmouseup = closeDragElement;
            document.onmousemove = elementDrag;
        }
        function elementDrag(e) {
            e = e || window.event;
            e.preventDefault();
            pos1 = pos3 - e.clientX;
            pos2 = pos4 - e.clientY;
            pos3 = e.clientX;
            pos4 = e.clientY;
            // set the element's new position with top boundary check (min 0px):
            let newTop = elmnt.offsetTop - pos2;
            if (newTop < 0) newTop = 0;
            elmnt.style.top = newTop + 'px';
            elmnt.style.left = elmnt.offsetLeft - pos1 + 'px';
        }
        function closeDragElement() {
            document.onmouseup = null;
            document.onmousemove = null;
        }
    }

    makeUnDraggable(elmnt, dragObj) {
        if (dragObj) {
            dragObj.onmousedown = null;
        } else {
            elmnt.onmousedown = null;
        }
        elmnt.style.top = '';
        elmnt.style.left = '';
    }

    // ####################################################
    // CHAT
    // ####################################################

    handleSM(uid, peer_name, peer_id) {
        let btnSm = this.getId(uid);
        if (btnSm) {
            btnSm.addEventListener('click', () => {
                this.sendMessageTo(peer_id, peer_name);
            });
        }
    }

    isPlistOpen() {
        const plist = this.getId('plist');
        return !plist.classList.contains('hidden');
    }

    async toggleChat(fromParticipants = false, silent = false) {
        if (!fromParticipants && !this.isChatAvailable()) return;
        const chatRoom = this.getId('chatRoom');
        // a pinned chat slides away while the video grid glides back; it is hidden when done
        const slideOut = this.isChatOpen && this.isChatPinned && this.canSidePanelSlideOut();
        if (this.cancelChatSlideOut()) {
            chatRoom.classList.add('show'); // re-opened while closing: it is still visible
        } else if (!slideOut) {
            chatRoom.classList.toggle('show');
        }
        if (!this.isChatOpen) {
            // Back in the side panel with its list ready: don't wait, so the video grid doesn't resize twice
            const isListReady = this.isRestoringSidePanel && !!this.getId(this.chatPeerId);
            const listRefresh = getRoomParticipants();
            if (!isListReady) await listRefresh;
            if (this.isRestoringSidePanel && this.isAnyPanelPinned()) {
                chatRoom.classList.remove('show'); // another panel docked meanwhile
                return;
            }
            hide(chatMinButton);

            if (!this.isMobileDevice) {
                BUTTONS.chat.chatMaxButton && show(chatMaxButton);
            }
            this.chatCenter();
            if (!silent && !this.isRestoringSidePanel) this.sound('open');
            this.showPeerAboutAndMessages(this.chatPeerId, this.chatPeerName, this.chatPeerAvatar);
            if (this.isChatScrollPending) {
                this.isChatScrollPending = false;
                requestAnimationFrame(() => (chatHistory.scrollTop = chatHistory.scrollHeight));
            }
        }
        isParticipantsListOpen = !isParticipantsListOpen;
        this.isChatOpen = !this.isChatOpen;

        if (!this.isChatOpen) {
            this.clearAutoUnpinnedPanel('chat');
            this.isParticipantsOpen = false;
            this.isChatOpenedByParticipantsBtn = false;
            // Reset participants-list layout so the chat opens full size next time (mobile)
            if (this.isMobileDevice) {
                const chat = this.getId('chat');
                const plist = this.getId('plist');
                chat.style.marginLeft = 0;
                chat.style.borderLeft = 'none';
                plist.classList.add('hidden');
                this.updateChatFooterVisibility();
            }
        }
        this.syncChatToolbarButtons();
        this.updateUnreadCountBadge(this.chatPeerId || 'all');

        if (this.isChatPinned) this.chatUnpin(slideOut);

        if (!this.isMobileDevice && this.isChatOpen && this.canChatBePinned() && isChatPinEnabled) {
            this.chatPin();
        }
        if (!this.isChatOpen) this.releaseSidePanel('chat');

        resizeChatRoom(true);
    }

    updateChatFooterVisibility() {
        const chatFooter = document.querySelector('.chat-message');
        const peopleList = document.querySelector('#plist') || document.querySelector('.people-list');
        if (!chatFooter || !peopleList) return;
        const isFullWidth = window.innerWidth <= 600 && peopleList.offsetWidth >= window.innerWidth * 0.98;
        elemDisplay(chatFooter, !isFullWidth);
    }

    toggleShowParticipants(fromUser = false) {
        const plist = this.getId('plist');
        const chat = this.getId('chat');
        plist.classList.toggle('hidden');
        const isParticipantsListHidden = !this.isPlistOpen();
        this.syncParticipantsListButton();

        // Chat was opened only to show participants: close everything instead of leaving the chat visible.
        if (fromUser && isParticipantsListHidden && this.isChatOpenedByParticipantsBtn) {
            this.isChatOpenedByParticipantsBtn = false;
            if (this.isChatOpen) this.toggleChat(true);
            return;
        }

        if (!this.isChatAvailable() && isParticipantsListHidden && fromUser) {
            // User clicked X button: close the entire chat panel
            elemDisplay(chat.id, false);
            this.updateChatFooterVisibility();
            if (this.isChatOpen) this.toggleChat(true);
            return;
        }

        this.applyParticipantsListLayout();
    }

    /**
     * Lay out the participants list and the chat for the current pinned/floating state
     */
    applyParticipantsListLayout() {
        const plist = this.getId('plist');
        const chat = this.getId('chat');
        const isParticipantsListHidden = !this.isPlistOpen();
        if (!this.isChatAvailable()) {
            elemDisplay(chat.id, false);
            if (!isParticipantsListHidden) {
                plist.style.width = '100%';
                plist.style.position = this.isMobileDevice ? 'fixed' : 'absolute';
            }
            this.updateChatFooterVisibility();
            return;
        }
        chat.style.marginLeft = isParticipantsListHidden ? 0 : 'var(--plist-width)';
        chat.style.borderLeft = isParticipantsListHidden ? 'none' : '1px solid rgba(var(--ink-rgb), 0.08)';
        if (this.isChatPinned) elemDisplay(chat.id, isParticipantsListHidden, 'flex');
        if (!this.isChatPinned) elemDisplay(chat.id, true, 'flex');
        this.toggleChatHistorySize(isParticipantsListHidden && (this.isChatPinned || this.isChatMaximized));
        plist.style.width = this.isChatPinned || this.isMobileDevice ? '100%' : 'var(--plist-width)';
        plist.classList.toggle('is-full-screen', this.isMobileDevice);
        plist.style.position = this.isMobileDevice ? 'fixed' : 'absolute';
        this.updateChatFooterVisibility();
    }

    async toggleParticipants() {
        this.isParticipantsOpen = !this.isParticipantsOpen;
        this.syncChatToolbarButtons();
        if (!this.isParticipantsOpen && this.isChatOpen) {
            this.isChatOpenedByParticipantsBtn = false;
            this.toggleChat(true);
            return;
        }
        if (!this.isChatOpen) {
            // Chat is being opened solely to display the participants list
            this.isChatOpenedByParticipantsBtn = true;
            await this.toggleChat(true);
            if (!this.isChatAvailable()) {
                elemDisplay('chat', false);
            }
        }
        if ((isDesktopDevice && this.isChatPinned) || !isDesktopDevice) {
            this.toggleShowParticipants();
        }
    }

    syncChatToolbarButtons() {
        const participantsActive = !!this.isParticipantsOpen && !!this.isChatOpen;
        const chatActive = !!this.isChatOpen && !participantsActive;

        const chatBtn = document.getElementById('chatButton');
        if (chatBtn) {
            chatBtn.classList.toggle('is-active', chatActive);
            chatBtn.setAttribute('aria-pressed', chatActive ? 'true' : 'false');
        }
        const pBtn = document.getElementById('participantsButton');
        if (pBtn) {
            pBtn.classList.toggle('is-active', participantsActive);
            pBtn.setAttribute('aria-pressed', participantsActive ? 'true' : 'false');
        }
        this.syncParticipantsListButton();
    }

    syncParticipantsListButton() {
        const btn = document.getElementById('chatShowParticipantsListBtn');
        if (btn) btn.setAttribute('aria-pressed', this.isPlistOpen() ? 'true' : 'false');
        this.updateChatBackButton();
    }

    // With the list beside the chat (floating) there is nothing to go back to
    isChatBackToList() {
        return this.isChatPickedFromList && !this.isPlistOpen();
    }

    updateChatBackButton() {
        const toList = this.isChatBackToList();
        if (toList === this.isChatBackBtnToList) return;
        this.isChatBackBtnToList = toList;
        this.setTippy('chatBackBtn', toList ? 'Back to participants' : 'Back to everyone', 'bottom');
    }

    chatBack() {
        const toList = this.isChatBackToList();
        toList ? this.toggleShowParticipants() : this.showPeerAboutAndMessages('all', 'all');
        if (!this.isMobileDevice) this.getId(toList ? 'searchParticipantsFromList' : 'chatMessage').focus();
    }

    toggleChatHistorySize(max = true) {
        const chatHistory = this.getId('chatHistory');
        chatHistory.style.minHeight = max ? 'calc(100vh - 270px)' : '430px';
        chatHistory.style.maxHeight = 'none';
    }

    toggleChatPin() {
        this.isChatPinned ? this.chatUnpin() : this.chatPin();
        this.clearAutoUnpinnedPanel('chat');
        if (!this.isChatPinned) this.releaseSidePanel('chat');
        this.sound('click');
    }

    setChatControlState(button, isActive) {
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    }

    chatMaximize() {
        this.isChatMaximized = true;
        hide(chatMaxButton);
        BUTTONS.chat.chatMaxButton && show(chatMinButton);
        this.chatCenter();
        document.documentElement.style.setProperty('--msger-width', '100%');
        document.documentElement.style.setProperty('--msger-height', '100%');
        this.toggleChatHistorySize(true);
        chatRoom.classList.remove('chat-maximize-in');
        void chatRoom.offsetWidth;
        chatRoom.classList.add('chat-maximize-in');
    }

    chatMinimize() {
        this.isChatMaximized = false;
        hide(chatMinButton);
        BUTTONS.chat.chatMaxButton && show(chatMaxButton);
        if (this.isChatPinned) {
            this.chatPin();
            chatRoom.classList.remove('panel-slide-in', 'chat-dock-in');
            void chatRoom.offsetWidth; // force reflow so the animation always restarts
            chatRoom.classList.add('chat-dock-in');
        } else {
            this.chatCenter();
            document.documentElement.style.setProperty('--msger-width', '800px');
            document.documentElement.style.setProperty('--msger-height', '700px');
            this.toggleChatHistorySize(false);
            chatRoom.classList.remove('chat-minimize-in');
            void chatRoom.offsetWidth; // force reflow so the animation always restarts
            chatRoom.classList.add('chat-minimize-in');
        }
    }

    canBePinned() {
        // Pinned panels are full height and 25% wide, so only the width limits them
        return window.innerWidth >= 1024;
    }

    canChatBePinned() {
        // The pinned chat is 25% wide: below ~300px its header and participants list get cramped
        return window.innerWidth >= 1200;
    }

    isAnyPanelPinned() {
        return this.isChatPinned || this.transcription.isPin() || this.isPollPinned || this.isBreakoutPinned;
    }

    clearAutoUnpinnedPanel(panel) {
        if (this.autoUnpinnedPanel === panel) this.autoUnpinnedPanel = null;
    }

    getPinnablePanels() {
        return {
            chat: {
                isOpen: () => this.isChatOpen,
                isPinned: () => this.isChatPinned,
                canPin: () => this.canChatBePinned(),
                unpin: () => {
                    this.chatUnpin();
                    this.chatMaximize();
                },
                pin: () => {
                    const showParticipants = this.isPlistOpen() && (this.isParticipantsOpen || !this.isChatAvailable());
                    this.isChatMaximized = false;
                    hide(chatMinButton);
                    BUTTONS.chat.chatMaxButton && show(chatMaxButton);
                    this.chatPin();
                    if (showParticipants && !this.isPlistOpen()) this.toggleShowParticipants();
                },
                getState: () => ({
                    isPlistOpen: this.isPlistOpen(),
                    isParticipantsOpen: this.isParticipantsOpen,
                    isOpenedByParticipantsBtn: this.isChatOpenedByParticipantsBtn,
                }),
                close: () => this.toggleChat(true),
                reopen: (state) => this.reopenDockedChat(state),
            },
            poll: {
                isOpen: () => this.isPollOpen,
                isPinned: () => this.isPollPinned,
                canPin: () => this.canBePinned(),
                unpin: () => {
                    this.pollUnpin();
                    this.pollMaximize();
                },
                pin: () => this.pollPin(),
                close: () => this.togglePoll(),
                reopen: () => this.togglePoll(),
            },
            breakout: {
                isOpen: () => isBreakoutPanelOpen,
                isPinned: () => this.isBreakoutPinned,
                canPin: () => this.canBePinned(),
                unpin: () => this.breakoutMaximize(),
                pin: () => this.breakoutPin(),
                close: () => toggleBreakoutPanel(),
                reopen: () => toggleBreakoutPanel(),
            },
            transcription: {
                isOpen: () => !this.transcription.isHidden,
                isPinned: () => this.transcription.isPin(),
                canPin: () => this.canBePinned(),
                unpin: () => {
                    this.transcription.unpinned();
                    this.transcription.maximize();
                },
                pin: () => {
                    hide(transcriptionMinBtn);
                    show(transcriptionMaxBtn);
                    this.transcription.pinned();
                },
                close: () => this.transcription.toggle(),
                reopen: () => this.transcription.toggle(),
            },
        };
    }

    // ####################################################
    // SIDE PANEL (CHAT, POLLS, BREAKOUT ROOMS, TRANSCRIPTION)
    // ####################################################

    // They dock on the right one at a time: docking one replaces the other, which comes back
    // once the side panel is free again

    /**
     * Free the side panel for a panel about to dock
     * @param {string} name see getPinnablePanels
     */
    takeSidePanel(name) {
        this.sidePanelsBehind = this.sidePanelsBehind.filter((panel) => panel.name !== name);
        const panels = this.getPinnablePanels();
        const current = Object.keys(panels).find((key) => panels[key].isPinned());
        if (!current || current === name) return;
        const state = panels[current].getState?.();
        this.isSwappingSidePanel = true;
        try {
            panels[current].close();
        } finally {
            this.isSwappingSidePanel = false;
        }
        this.queueSidePanel(current, state, true);
    }

    /**
     * Bring a panel in the side panel once it is free
     * @param {string} name
     * @param {object} state how to show it
     * @param {boolean} isNext before the panels already waiting
     */
    queueSidePanel(name, state = {}, isNext = false) {
        if (!isNext && this.sidePanelsBehind.some((panel) => panel.name === name)) return;
        const others = this.sidePanelsBehind.filter((panel) => panel.name !== name);
        this.sidePanelsBehind = isNext ? [...others, { name, state }] : [{ name, state }, ...others];
    }

    /**
     * A panel was closed or unpinned: bring back the one it replaced
     * @param {string} name
     */
    async releaseSidePanel(name) {
        if (this.isSwappingSidePanel) return;
        this.sidePanelsBehind = this.sidePanelsBehind.filter((panel) => panel.name !== name);
        if (this.isMobileDevice || this.isAnyPanelPinned()) return;
        const panels = this.getPinnablePanels();
        while (this.sidePanelsBehind.length) {
            const { name: previous, state } = this.sidePanelsBehind.pop();
            const panel = panels[previous];
            // Opened meanwhile, no room for it anymore, or not a presenter anymore
            if (panel.isOpen() || !panel.canPin() || (previous === 'breakout' && !isPresenter)) continue;
            this.isRestoringSidePanel = true;
            try {
                await panel.reopen(state);
            } finally {
                this.isRestoringSidePanel = false;
            }
            return;
        }
    }

    async reopenDockedChat(state) {
        const { peer, isPlistOpen, isParticipantsOpen, isOpenedByParticipantsBtn } = state;
        if (peer) {
            this.chatPeerId = peer.id;
            this.chatPeerName = peer.name;
            this.chatPeerAvatar = peer.avatar;
        }
        await this.toggleChat(true);
        if (!this.isChatOpen) return this.queueSidePanel('chat', state, true);
        if (!this.isChatPinned) this.chatPin(); // docked by hand, with the chat auto pin switched off
        if (!isPlistOpen) return;
        if (!this.isPlistOpen()) this.toggleShowParticipants();
        this.isParticipantsOpen = isParticipantsOpen;
        this.isChatOpenedByParticipantsBtn = isOpenedByParticipantsBtn;
        this.syncChatToolbarButtons();
    }

    // Closing it leaves the side panel empty: with another panel coming back there is nothing to slide away for
    canSidePanelSlideOut() {
        return (
            !this.isMobileDevice &&
            !this.isSwappingSidePanel &&
            !this.sidePanelsBehind.length &&
            !prefersReducedMotion()
        );
    }

    /**
     * New messages don't open the chat: switched off, shown over the video, or another panel is docked in its place
     * @returns {boolean}
     */
    isChatKeptClosed() {
        return (
            !this.showChatOnMessage ||
            this.chatOnVideo.isOn() ||
            (!this.isChatOpen && (this.isRestoringSidePanel || this.isAnyPanelPinned()))
        );
    }

    // A message being written in the docked panel: a panel that opens by itself must not take its place
    isWritingInSidePanel() {
        const input = this.isChatPinned ? chatMessage : this.isBreakoutPinned ? breakoutBroadcastInput : null;
        return !!input?.value.trim();
    }

    /**
     * On window resize: a pinned panel that gets too narrow switches to full size,
     * and is pinned again once the window is wide enough.
     */
    fitPinnedPanelsToWindow() {
        if (this.isMobileDevice) return;
        const panels = this.getPinnablePanels();
        for (const [name, panel] of Object.entries(panels)) {
            if (panel.isOpen() && panel.isPinned() && !panel.canPin()) {
                this.autoUnpinnedPanel = name;
                panel.unpin();
                return;
            }
        }
        const panel = panels[this.autoUnpinnedPanel];
        if (!panel) return;
        if (!panel.isOpen()) {
            this.autoUnpinnedPanel = null;
            return;
        }
        if (!panel.canPin()) return;
        this.autoUnpinnedPanel = null;
        if (!this.isAnyPanelPinned()) panel.pin();
    }

    chatPin() {
        this.takeSidePanel('chat');
        animateVideoLayout();
        if (!this.isVideoPinned) {
            this.videoMediaContainerPin();
        }
        if (chatRoom.classList.contains('container')) chatRoom.classList.remove('container');
        this.chatPinned();
        this.isChatPinned = true;
        this.refreshVideoPinLayout();
        this.setChatControlState(chatTogglePin, true);
        resizeVideoMedia();
        chatRoom.style.resize = 'none';
        if (!this.isMobileDevice) this.makeUnDraggable(chatRoom, chatHeader);
        if (this.isPlistOpen()) this.toggleShowParticipants();
    }

    chatUnpin(slideOut = false) {
        animateVideoLayout();
        if (!this.isVideoPinned) {
            this.videoMediaContainerUnpin();
        }
        this.isChatPinned = false;
        this.refreshVideoPinLayout();
        this.setChatControlState(chatTogglePin, false);
        resizeVideoMedia();
        if (slideOut) {
            // keep the pinned look while the panel slides away, then finish (and hide it)
            chatRoom.classList.remove('panel-slide-in');
            chatRoom.classList.add('panel-slide-out');
            this.chatSlideOutTimer = setTimeout(() => {
                this.chatSlideOutTimer = null;
                this.finishChatUnpin();
                if (!this.isChatOpen) chatRoom.classList.remove('show');
            }, PANEL_SLIDE_OUT_MS);
            return;
        }
        this.finishChatUnpin();
    }

    /**
     * Cancel a pending chat slide-out (e.g. chat re-opened while it is closing)
     * @returns {boolean} true if a slide-out was pending
     */
    cancelChatSlideOut() {
        if (!this.chatSlideOutTimer) return false;
        clearTimeout(this.chatSlideOutTimer);
        this.chatSlideOutTimer = null;
        this.finishChatUnpin();
        return true;
    }

    /**
     * Restore the floating (unpinned) chat panel
     */
    finishChatUnpin() {
        chatRoom.classList.remove('panel-slide-in', 'panel-slide-out');
        document.documentElement.style.setProperty('--msger-width', '800px');
        document.documentElement.style.setProperty('--msger-height', '700px');
        hide(chatMinButton);
        BUTTONS.chat.chatMaxButton && show(chatMaxButton);
        this.chatCenter();
        if (!this.isMobileDevice) this.makeDraggable(chatRoom, chatHeader);
        if (!this.isPlistOpen()) this.toggleShowParticipants();
        else this.applyParticipantsListLayout();
        if (!chatRoom.classList.contains('container')) chatRoom.classList.add('container');
        resizeChatRoom(true);
    }

    chatCenter() {
        chatRoom.classList.remove('panel-slide-in', 'chat-maximize-in', 'chat-minimize-in', 'chat-dock-in');
        chatRoom.style.right = null;
        chatRoom.style.position = 'fixed';
        chatRoom.style.transform = 'translate(-50%, -50%)';
        chatRoom.style.top = '50%';
        chatRoom.style.left = '50%';
    }

    chatPinned() {
        chatRoom.style.position = 'absolute';
        chatRoom.style.top = 0;
        chatRoom.style.right = 0;
        chatRoom.style.left = null;
        chatRoom.style.transform = null;
        document.documentElement.style.setProperty('--msger-width', '25%');
        document.documentElement.style.setProperty('--msger-height', '100%');
        chatRoom.classList.remove('panel-slide-in', 'chat-dock-in');
        void chatRoom.offsetWidth; // force reflow so the animation always restarts
        chatRoom.classList.add('panel-slide-in');
    }

    toggleChatEmoji() {
        this.setChatEmojiOpen(!this.isChatEmojiOpen);
    }

    setChatEmojiOpen(isOpen) {
        if (isOpen && this.isChatGifOpen) this.setChatGifOpen(false);
        if (isOpen && this.isChatTranslateOpen) this.setChatTranslateOpen(false);
        this.isChatEmojiOpen = isOpen;
        this.getId('chatEmoji').classList.toggle('show', isOpen);
        const chatEmojiButton = this.getId('chatEmojiButton');
        chatEmojiButton.style.color = isOpen ? 'var(--icon-lit, #FFFF00)' : 'var(--ink)';
        chatEmojiButton.setAttribute('aria-expanded', String(isOpen));
        if (!isOpen) this.setChatEmojiLocked(false);
    }

    // A mouse click locks the hover picker open (shown like an active toolbar button) until clicked again or outside
    setChatEmojiLocked(isLocked) {
        this.isChatEmojiLocked = isLocked;
        this.getId('chatEmojiButton')?.classList.toggle('is-active', isLocked);
    }

    toggleChatGif() {
        this.setChatGifOpen(!this.isChatGifOpen);
    }

    async loadGifSearchConfig() {
        try {
            const cfg = await this.socket.request('getGifSearchConfig');
            this.gifSearch = cfg?.enabled && cfg?.apiKey ? cfg : null;
        } catch (err) {
            console.warn('GIF search config error', err?.message || err);
            this.gifSearch = null;
        }
        this.initChatGif();
        this.initRoomGif();
    }

    // Idempotent: called once the config arrives and again when the room UI is ready (whichever is last wins).
    initChatGif() {
        const chatGifButton = this.getId('chatGifButton');
        if (!chatGifButton || this.chatGifSearch) return;
        if (!BUTTONS.chat.chatGifButton || !this.gifSearch || typeof GifSearch === 'undefined') {
            hide(chatGifButton);
            return;
        }
        try {
            this.chatGifSearch = new GifSearch({
                apiKey: this.gifSearch.apiKey,
                contentFilter: this.gifSearch.contentFilter,
                container: this.getId('chatGif'),
                input: this.getId('chatGifSearchInput'),
                results: this.getId('chatGifResults'),
                status: this.getId('chatGifStatus'),
                onSelect: (url) => {
                    this.setChatGifOpen(false);
                    this.sendGif(url);
                },
            });
            show(chatGifButton);
        } catch (err) {
            console.warn('GIF search init failed', err?.message || err);
            hide(chatGifButton);
        }
    }

    setChatGifOpen(isOpen) {
        const chatGif = this.getId('chatGif');
        const chatGifButton = this.getId('chatGifButton');
        if (!chatGif || !chatGifButton) return;
        if (isOpen && !this.chatGifSearch) return;
        if (isOpen && this.isChatEmojiOpen) this.setChatEmojiOpen(false);
        if (isOpen && this.isChatTranslateOpen) this.setChatTranslateOpen(false);
        this.isChatGifOpen = isOpen;
        chatGif.classList.toggle('show', isOpen);
        chatGifButton.classList.toggle('is-active', isOpen);
        chatGifButton.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) {
            this.chatGifSearch.open();
            if (!this.isMobileDevice) this.getId('chatGifSearchInput')?.focus();
        }
    }

    // Idempotent: called once the config arrives and again when the Room Reactions picker is built.
    initRoomGif() {
        const gifTab = this.getId('roomEmojiGifTab');
        if (!gifTab || this.roomGifSearch) return;
        if (!this.gifSearch || typeof GifSearch === 'undefined') {
            hide(gifTab);
            return;
        }
        try {
            this.roomGifSearch = new GifSearch({
                apiKey: this.gifSearch.apiKey,
                contentFilter: this.gifSearch.contentFilter,
                container: this.getId('roomEmojiGif'),
                input: this.getId('roomGifSearchInput'),
                results: this.getId('roomGifResults'),
                status: this.getId('roomGifStatus'),
                onSelect: (url) => this.sendRoomGif(url),
            });
            show(gifTab);
        } catch (err) {
            console.warn('Room GIF search init failed', err?.message || err);
            hide(gifTab);
        }
    }

    openRoomGif() {
        if (!this.roomGifSearch) return;
        this.roomGifSearch.open();
        if (!this.isMobileDevice) this.getId('roomGifSearchInput')?.focus();
    }

    sendRoomGif(url) {
        if (!this.isValidRoomGifUrl(url)) return;
        const cmd = {
            type: 'roomGif',
            peer_id: this.peer_id,
            peer_name: this.peer_name,
            gif: url,
            broadcast: true,
        };
        if (this.thereAreParticipants()) {
            this.emitCmd(cmd);
        }
        this.handleCmd(cmd);
    }

    // ####################################################
    // BROADCAST GUESTS: LIMITED CHAT AND SHARING TOOLS
    // ####################################################

    isBroadcastGuest() {
        return isBroadcastingEnabled && !isPresenter;
    }

    // Broadcast guests write only plain text and emoji to everyone, the other tools are for the private chats
    isPublicChatLimited(peer_id) {
        return peer_id === 'all' && this.isBroadcastGuest();
    }

    warnPublicShareLimited() {
        this.userLog('warning', 'Only hosts can share files and images with everyone', 'top-end', 6000);
    }

    updateBroadcastGuestTools() {
        const isGuest = this.isBroadcastGuest();
        const isLimited = this.isPublicChatLimited(this.chatPeerId);
        const isPrivateChat = !['all', 'ChatGPT', 'DeepSeek'].includes(this.chatPeerId);
        const limit = (id, limited) => this.getId(id)?.classList.toggle('broadcast-limited', limited);

        limit('fileShareButton', isGuest);
        limit('fileShareExtraButton', isGuest);
        limit('shareMediaExtraButton', isGuest);
        limit('fileShareChatButton', isGuest && !isPrivateChat);
        limit('chatMarkdownButton', isLimited);
        limit('chatGifButton', isLimited);

        if (!isLimited) return;
        if (this.isChatGifOpen) this.setChatGifOpen(false);
        if (isChatMarkdownOn) this.getId('chatMarkdownButton')?.click();
    }

    toggleChatTranslate() {
        this.setChatTranslateOpen(!this.isChatTranslateOpen);
    }

    async loadChatTranslationConfig() {
        try {
            const cfg = await this.socket.request('getChatTranslationConfig');
            this.chatTranslation = cfg?.enabled && Array.isArray(cfg.languages) && cfg.languages.length ? cfg : null;
        } catch (err) {
            console.warn('Chat translation config error', err?.message || err);
            this.chatTranslation = null;
        }
        this.initChatTranslate();
    }

    // Idempotent: called once the config arrives and again when the room UI is ready (whichever is last wins).
    initChatTranslate() {
        const chatTranslateButton = this.getId('chatTranslateButton');
        const chatTranslateList = this.getId('chatTranslateList');
        if (!chatTranslateButton || !chatTranslateList) return;
        if (!BUTTONS.chat.chatTranslateButton || !this.chatTranslation) {
            this.selectChatTranslateLang('');
            this.setChatTranslateOpen(false);
            hide(chatTranslateButton);
            return;
        }
        if (!chatTranslateList.querySelector('[data-lang]:not([data-lang=""])')) {
            this.chatTranslation.languages.forEach(({ code, name }) => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'chat-translate-item';
                item.setAttribute('role', 'option');
                item.setAttribute('translate', 'no');
                item.dataset.lang = code;
                item.textContent = name;
                chatTranslateList.appendChild(item);
            });
        }
        show(chatTranslateButton);
    }

    setChatTranslateOpen(isOpen) {
        const chatTranslate = this.getId('chatTranslate');
        const chatTranslateButton = this.getId('chatTranslateButton');
        if (!chatTranslate || !chatTranslateButton) return;
        if (isOpen && !this.chatTranslation) return;
        if (isOpen && this.isChatEmojiOpen) this.setChatEmojiOpen(false);
        if (isOpen && this.isChatGifOpen) this.setChatGifOpen(false);
        this.isChatTranslateOpen = isOpen;
        chatTranslate.classList.toggle('show', isOpen);
        chatTranslateButton.setAttribute('aria-expanded', String(isOpen));
        this.syncChatTranslateButton();
        if (isOpen) chatTranslate.querySelector('.chat-translate-item.active')?.scrollIntoView({ block: 'nearest' });
    }

    // Highlighted like the other chat toolbar buttons while the picker is open or a language is set
    syncChatTranslateButton() {
        const chatTranslateButton = this.getId('chatTranslateButton');
        if (!chatTranslateButton) return;
        chatTranslateButton.classList.toggle('is-active', !!this.isChatTranslateOpen || !!this.chatTranslateLang);
        chatTranslateButton.classList.toggle('has-lang', !!this.chatTranslateLang);
    }

    /**
     * Set the language of my outgoing messages
     * @param {string} code language code, empty to turn translation off
     */
    selectChatTranslateLang(code) {
        this.chatTranslateLang = code || '';
        this.syncChatTranslateButton();
        const badge = this.getId('chatTranslateBadge');
        if (badge) badge.textContent = this.chatTranslateLang.split('-')[0].toUpperCase();
        this.getId('chatTranslateList')
            ?.querySelectorAll('.chat-translate-item')
            .forEach((item) => {
                item.classList.toggle('active', (item.dataset.lang || '') === this.chatTranslateLang);
            });
    }

    // Sync check so plain sends never yield to the event loop (e.g. sendGif restores the draft right after sending)
    needsChatTranslation() {
        const text = chatMessage.value.trim();
        if (!this.chatTranslateLang || !this.chatTranslation || !text) return false;
        if (isChatGPTOn || isDeepSeekOn || (VideoAI.enabled && VideoAI.active && this.chatPeerId === 'ChatGPT')) {
            return false;
        }
        return !/^https?:\/\/\S+$/i.test(text);
    }

    /**
     * Translate the text typed in the chat input into the picked language.
     * On failure the text is kept in the input and nothing is sent, to never leak the untranslated message by mistake.
     * @returns {Promise<boolean>} true when the message can be sent
     */
    async translateChatInput() {
        const draftPeerId = this.chatDraftPeerId;
        this.isChatTranslating = true;
        chatMessage.readOnly = true;
        chatSendButton.disabled = true;
        try {
            const res = await this.socket.request('translateChatMessage', {
                text: chatMessage.value.trim(),
                language: this.chatTranslateLang,
            });
            if (!res || res.error || !res.text) {
                this.userLog('warning', res?.error || 'Translation failed, message not sent', 'top-end');
                return false;
            }
            // Another conversation was opened meanwhile: the message stays in its own one, not sent
            if (this.chatDraftPeerId !== draftPeerId) {
                this.userLog('warning', 'Translation failed, message not sent', 'top-end');
                return false;
            }
            chatMessage.value = res.text;
            return true;
        } catch (err) {
            console.warn('Chat translation error', err?.message || err);
            this.userLog('warning', 'Translation failed, message not sent', 'top-end');
            return false;
        } finally {
            this.isChatTranslating = false;
            chatMessage.readOnly = false;
            chatSendButton.disabled = false;
            chatMessage.focus();
        }
    }

    /**
     * Each conversation has its own unsent text, so a private message can't be sent to everyone by mistake
     * @param {string} peer_id conversation about to be shown
     */
    switchChatDraft(peer_id) {
        if (peer_id === this.chatDraftPeerId) return;
        this.chatDrafts.set(this.chatDraftPeerId, { text: chatMessage.value, isPasted: isChatPasteTxt });
        const { text = '', isPasted = false } = this.chatDrafts.get(peer_id) || {};
        this.chatDrafts.delete(peer_id);
        this.chatDraftPeerId = peer_id;
        chatMessage.value = text;
        isChatPasteTxt = isPasted;
        this.checkLineBreaks();
        updateChatCharCount();
    }

    sendGif(url) {
        if (!url || !this.isImageURL(url)) return;
        if (isChatGPTOn || isDeepSeekOn) {
            return this.userLog('info', 'GIFs cannot be sent to AI assistants', 'top-end');
        }
        // Reuse the regular chat pipeline (privacy, moderation, spam checks) while keeping any draft text.
        const draft = chatMessage.value;
        chatMessage.value = url;
        isChatPasteTxt = false;
        this.sendMessage();
        chatMessage.value = draft;
        this.checkLineBreaks();
    }

    addEmojiToMsg(data) {
        msgerInput.value += data.native;
        toggleChatEmoji();
    }

    cleanMessage() {
        this.stopChatTyping();
        chatMessage.value = '';
        this.checkLineBreaks();
        const charCount = this.getId('chatCharCount');
        if (charCount) {
            charCount.textContent = '';
            charCount.classList.remove('is-limit');
        }
    }

    pasteMessage() {
        navigator.clipboard
            .readText()
            .then((text) => {
                chatMessage.value += text;
                isChatPasteTxt = true;
                this.checkLineBreaks();
                updateChatCharCount();
                if (!isMobileDevice) chatMessage.focus();
            })
            .catch((err) => {
                console.error('Failed to read clipboard contents: ', err);
            });
    }

    async sendMessage() {
        const isAIChat =
            isChatGPTOn || isDeepSeekOn || (VideoAI.enabled && VideoAI.active && this.chatPeerId === 'ChatGPT');
        // Alone in the room: public messages wait for people to join, private ones have no recipient (keep the text)
        if (!isAIChat && !this.chatRecipientsCount && this.chatPeerId !== 'all') {
            isChatPasteTxt = false;
            return this.userLog('info', 'No participants in the room', 'top-end');
        }

        if (this.isChatTranslating) return;

        // Translate my outgoing message (not for AI assistants)
        if (this.needsChatTranslation() && !(await this.translateChatInput())) return;

        // Prevent long messages
        if (this.chatMessageLengthCheck && chatMessage.value.length > this.chatMessageLength) {
            return this.userLog(
                'warning',
                `The message seems too long, with a maximum of ${this.chatMessageLength} characters allowed`,
                'top-end'
            );
        }

        // Spamming detected ban the user from the room
        if (this.chatMessageSpamCount == this.chatMessageSpamCountToBan) {
            return this.roomAction('isBanned', true);
        }

        // Prevent Spam messages
        const currentTime = Date.now();
        if (chatMessage.value && currentTime - this.chatMessageTimeLast <= this.chatMessageTimeBetween) {
            this.cleanMessage();
            chatMessage.readOnly = true;
            chatSendButton.disabled = true;
            setTimeout(function () {
                chatMessage.readOnly = false;
                chatSendButton.disabled = false;
            }, this.chatMessageNotifyDelay);
            this.chatMessageSpamCount++;
            return this.userLog(
                'warning',
                `Kindly refrain from spamming. Please wait ${this.chatMessageNotifyDelay / 1000} seconds before sending another message`,
                'top-end',
                this.chatMessageNotifyDelay
            );
        }
        this.chatMessageTimeLast = currentTime;

        chatMessage.value = filterXSS(chatMessage.value.trim());
        const peer_msg = this.formatMsg(chatMessage.value);
        if (!peer_msg) {
            return this.cleanMessage();
        }
        if (this.isPublicChatLimited(this.chatPeerId) && this.getChatImageOnlyUrl(peer_msg)) {
            return this.warnPublicShareLimited();
        }
        this.peer_name = filterXSS(this.peer_name);

        const msg_id = `${this.peer_id}_${Date.now()}`;
        const data = {
            room_id: this.room_id,
            peer_name: this.peer_name,
            peer_avatar: this.peer_avatar,
            peer_id: this.peer_id,
            to_peer_id: '',
            to_peer_name: '',
            peer_msg: peer_msg,
            msg_id: msg_id,
        };

        if (isChatGPTOn) {
            if (this.isAIChatDisabled('ChatGPT')) {
                this.cleanMessage();
                return this.warnAIChatDenied('ChatGPT');
            }
            // If VideoAI is active and ChatGPT interaction is off (toggled or disabled), speak via avatar instead
            if (VideoAI.enabled && VideoAI.active && !VideoAI.useChatGPT) {
                this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
                this.appendMessage(
                    'left',
                    this.leftMsgAvatar,
                    this.peer_name,
                    this.peer_id,
                    peer_msg,
                    'ChatGPT',
                    'ChatGPT'
                );
                this.cleanMessage();
                this.streamingTask(peer_msg);
                return;
            }

            data.to_peer_id = 'ChatGPT';
            data.to_peer_name = 'ChatGPT';
            console.log('Send message:', data);
            this.socket.emit('message', data);
            this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
            this.appendMessage(
                'left',
                this.leftMsgAvatar,
                this.peer_name,
                this.peer_id,
                peer_msg,
                data.to_peer_id,
                data.to_peer_name
            );
            this.cleanMessage();

            this.showAITypingIndicator('ChatGPT');

            this.socket
                .request(
                    'getChatGPT',
                    {
                        time: getDataTimeString(),
                        room: this.room_id,
                        name: this.peer_name,
                        prompt: peer_msg,
                        context: this.chatGPTContext,
                    },
                    // Margin so the server's own timeout error reaches the client first
                    this.chatGPTTimeout + 5000
                )
                .then((completion) => {
                    this.hideAITypingIndicator('ChatGPT');
                    if (!completion) return;
                    const { message, context } = completion;
                    this.chatGPTContext = context ? context : [];
                    console.log('Receive message:', message);
                    this.setMsgAvatar('right', 'ChatGPT');
                    const msgEl = this.appendMessage(
                        'right',
                        image.chatgpt,
                        'ChatGPT',
                        this.peer_id,
                        message,
                        'ChatGPT',
                        'ChatGPT'
                    );
                    this.streamingTask(message); // Video AI avatar speak
                    this.speechInMessages && !VideoAI.active
                        ? this.speechMessage(true, 'ChatGPT', message, msgEl)
                        : this.sound('message', { event: 'chatPrivate' });
                })
                .catch((err) => {
                    this.hideAITypingIndicator('ChatGPT');
                    console.log('ChatGPT error:', err);
                    this.setMsgAvatar('right', 'ChatGPT');
                    this.appendMessage(
                        'right',
                        image.chatgpt,
                        'ChatGPT',
                        this.peer_id,
                        `Error: ${err?.message || err}`,
                        'ChatGPT',
                        'ChatGPT'
                    );
                });
        }

        if (isDeepSeekOn) {
            if (this.isAIChatDisabled('DeepSeek')) {
                this.cleanMessage();
                return this.warnAIChatDenied('DeepSeek');
            }
            data.to_peer_id = 'DeepSeek';
            data.to_peer_name = 'DeepSeek';
            console.log('Send message:', data);
            this.socket.emit('message', data);
            this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
            this.appendMessage(
                'left',
                this.leftMsgAvatar,
                this.peer_name,
                this.peer_id,
                peer_msg,
                data.to_peer_id,
                data.to_peer_name
            );
            this.cleanMessage();

            this.showAITypingIndicator('DeepSeek');

            this.socket
                .request(
                    'getDeepSeek',
                    {
                        time: getDataTimeString(),
                        room: this.room_id,
                        name: this.peer_name,
                        prompt: peer_msg,
                        context: this.deepSeekContext,
                    },
                    this.deepSeekTimeout + 5000
                )
                .then((completion) => {
                    this.hideAITypingIndicator('DeepSeek');
                    if (!completion) return;
                    const { message, context } = completion;
                    this.deepSeekContext = context ? context : [];
                    console.log('Receive message:', message);
                    this.setMsgAvatar('right', 'DeepSeek');
                    const msgEl = this.appendMessage(
                        'right',
                        image.deepSeek,
                        'DeepSeek',
                        this.peer_id,
                        message,
                        'DeepSeek',
                        'DeepSeek'
                    );
                    this.streamingTask(message);
                    this.speechInMessages && !VideoAI.active
                        ? this.speechMessage(true, 'DeepSeek', message, msgEl)
                        : this.sound('message', { event: 'chatPrivate' });
                })
                .catch((err) => {
                    this.hideAITypingIndicator('DeepSeek');
                    console.log('DeepSeek error:', err);
                    this.setMsgAvatar('right', 'DeepSeek');
                    this.appendMessage(
                        'right',
                        image.deepSeek,
                        'DeepSeek',
                        this.peer_id,
                        `Error: ${err?.message || err}`,
                        'DeepSeek',
                        'DeepSeek'
                    );
                });
        }

        if (!isChatGPTOn && !isDeepSeekOn && VideoAI.enabled && VideoAI.active && this.chatPeerId === 'ChatGPT') {
            // ChatGPT is off but LiveAvatar is active — speak the message directly via the avatar
            this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
            this.appendMessage(
                'left',
                this.leftMsgAvatar,
                this.peer_name,
                this.peer_id,
                peer_msg,
                'ChatGPT',
                'ChatGPT'
            );
            this.cleanMessage();
            this.streamingTask(peer_msg);
            return;
        }

        if (!isChatGPTOn && !isDeepSeekOn) {
            // Checked before the list: guests have no public chat row while it is disabled
            if (this.chatPeerId === 'all' && this._moderator.chat_cant_publicly) {
                this.cleanMessage();
                return this.userLog('warning', 'The moderator does not allow you to chat publicly', 'top-end', 6000);
            }

            const participantsList = this.getId('participantsList');
            const participantsListItems = participantsList.getElementsByTagName('li');
            for (let i = 0; i < participantsListItems.length; i++) {
                const li = participantsListItems[i];
                if (li.classList.contains('active')) {
                    data.to_peer_id = li.getAttribute('data-to-id');
                    data.to_peer_name = li.getAttribute('data-to-name');

                    const isPublicMessage = data.to_peer_id === 'all';

                    if (!isPublicMessage && this._moderator.chat_cant_privately) {
                        this.cleanMessage();
                        return this.userLog(
                            'warning',
                            'The moderator does not allow you to chat privately',
                            'top-end',
                            6000
                        );
                    }

                    if (isPublicMessage && !this.chatRecipientsCount) {
                        this.showWaitingMessage(this.waitingMessages.add(peer_msg, chatMessage.value));
                        this.cleanMessage();
                        return;
                    }

                    console.log('Send message:', data);

                    // Try DataChannel for public messages, fallback to signaling
                    if (
                        isPublicMessage &&
                        this.useDataChannel &&
                        !this.isChatForPresenters() &&
                        this.isChatDataChannelOpen()
                    ) {
                        const dcMsg = {
                            type: 'chat',
                            room_id: data.room_id,
                            peer_name: data.peer_name,
                            peer_avatar: data.peer_avatar,
                            peer_id: data.peer_id,
                            to_peer_id: data.to_peer_id,
                            to_peer_name: data.to_peer_name,
                            peer_msg: data.peer_msg,
                            msg_id: data.msg_id,
                            timestamp: Date.now(),
                        };
                        const sent = this.sendChatDataChannelMessage(dcMsg);
                        if (!sent) {
                            console.warn('DataChannel send failed, falling back to signaling');
                            this.socket.emit('message', data);
                        } else {
                            console.log('Message sent via DataChannel');
                        }
                    } else {
                        // Private messages or DataChannel unavailable: use signaling
                        this.socket.emit('message', data);
                    }

                    this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
                    this.appendMessage(
                        'left',
                        this.leftMsgAvatar,
                        this.peer_name,
                        this.peer_id,
                        peer_msg,
                        data.to_peer_id,
                        data.to_peer_name,
                        data.msg_id
                    );
                    this.chatMessageRaw.set(data.msg_id, chatMessage.value);
                    this.cleanMessage();
                }
            }
        }
    }

    // ####################################################
    // CHAT MESSAGES WRITTEN WHILE ALONE IN THE ROOM
    // ####################################################

    updateChatRecipientsCount(chatPeersCount) {
        // Not sent for virtual peers (WHIP, IP cameras), which never read the chat
        if (Number.isInteger(chatPeersCount)) this.chatRecipientsCount = Math.max(0, chatPeersCount - 1);
    }

    getChatMessageElement(msgId) {
        return document.querySelector(`li[data-msg-id="${CSS.escape(msgId || '')}"]`);
    }

    // The socket id changes on reload, and edit/delete are only allowed on ids starting with the current one
    getWaitingMessageId(message) {
        return `${this.peer_id}_${message.createdAt}`;
    }

    showWaitingMessage(message) {
        const msgId = this.getWaitingMessageId(message);
        this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
        const msgEl = this.appendMessage(
            'left',
            this.leftMsgAvatar,
            this.peer_name,
            this.peer_id,
            message.msg,
            'all',
            'all',
            msgId,
            message.createdAt
        );
        this.chatMessageRaw.set(msgId, message.raw ?? message.msg);
        this.setWaitingId(msgEl, message.id);
        this.updateWaitingMessageStatus(message);
        return msgEl;
    }

    setWaitingId(msgEl, waitingId) {
        if (!msgEl) return;
        msgEl.setAttribute('data-waiting-id', waitingId);
        const entry = this.getChatMessageEntry(msgEl);
        if (entry) entry.waitingId = waitingId;
        this.saveChatHistory();
    }

    updateWaitingMessageStatus(message) {
        const timeEl = this.getChatMessageElement(this.getWaitingMessageId(message))?.querySelector(
            '.message-data-time'
        );
        if (!timeEl) return;
        let badge = timeEl.querySelector('.msg-waiting-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'msg-waiting-badge';
            timeEl.appendChild(badge);
        }
        badge.textContent = message.delivered
            ? window.i18n?.t('Shared with everyone who joins', 'labels') || 'Shared with everyone who joins'
            : window.i18n?.t('Waiting for people to join', 'labels') || 'Waiting for people to join';
    }

    restoreWaitingMessages() {
        this.waitingMessages
            .list()
            .filter((message) => !this.getChatMessageElement(this.getWaitingMessageId(message)))
            .forEach((message) => this.showWaitingMessage(message));
        if (this.chatRecipientsCount) this.deliverWaitingMessages();
    }

    // To the given peer who just joined, or to everyone in the room (who already got them ignores the copies)
    deliverWaitingMessages(peer_id = '') {
        if (this._moderator.chat_cant_publicly) return;
        this.waitingMessages.list().forEach((message) => {
            this.socket.emit('message', {
                room_id: this.room_id,
                peer_name: filterXSS(this.peer_name),
                peer_avatar: this.peer_avatar,
                peer_id: this.peer_id,
                to_peer_id: 'all',
                to_peer_name: 'all',
                peer_msg: message.msg,
                msg_id: this.getWaitingMessageId(message),
                waiting_id: message.id,
                deliver_to: peer_id,
            });
            this.waitingMessages.update(message.id, { delivered: true });
            this.updateWaitingMessageStatus(message);
        });
    }

    async receiveWaitingMessage(data) {
        const fromName = filterXSS(data.peer_name);
        const msgEl = [...document.querySelectorAll(`li[data-waiting-id="${CSS.escape(data.waiting_id)}"]`)].find(
            (el) => el.getAttribute('data-from-name') === fromName
        );
        if (!msgEl) return this.showMessage(data);

        // Already received, the author reloaded the page: follow the new ids so edit/delete keep working
        const entry = this.getChatMessageEntry(msgEl);
        if (entry) Object.assign(entry, { msgId: data.msg_id, fromId: data.peer_id });
        msgEl.setAttribute('data-msg-id', data.msg_id);
        msgEl.setAttribute('data-from-id', data.peer_id);
        this.saveChatHistory();
        if (entry && entry.msg !== filterXSS(data.peer_msg)) this.applyChatMessageEdit(msgEl, data.peer_msg);
    }

    // ####################################################
    // CHAT HISTORY AFTER A PAGE RELOAD
    // ####################################################

    getChatMessageEntry(msgEl) {
        return this.chatMessages.find((m) => m.elementId === msgEl.id);
    }

    saveChatHistory() {
        if (this.chatStore && !this.isRestoringChat) this.chatStore.save(this.chatMessages);
    }

    // My messages keep the previous peer id: they can no longer be edited, and only presenters can delete them for everyone
    restoreChatHistory(sessionId) {
        this.chatStore = new ChatHistory(this.room_id, filterXSS(this.peer_name), sessionId);
        this.isRestoringChat = true;
        try {
            this.chatStore.load().forEach((message) => this.restoreChatMessage(message));
        } catch (err) {
            console.error('Failed to restore the chat', err);
        }
        this.isRestoringChat = false;
        hljs.highlightAll();
        this.saveChatHistory();
        this.isChatScrollPending = this.chatMessages.length > 0; // can't scroll while the chat is closed
    }

    restoreChatMessage(message) {
        const { side, img, from, fromId, msg, toId, toName, msgId, ts, waitingId, edited, reactions } = message;

        // My message still delivered to who joins: shown with its current id and text
        const waitingMessage = side === 'left' && this.waitingMessages.get(waitingId);

        let msgEl;
        if (waitingMessage) {
            msgEl = this.showWaitingMessage(waitingMessage);
        } else {
            this.setMsgAvatar(side, from);
            const avatar = img || (side === 'left' ? this.leftMsgAvatar : this.rightMsgAvatar);
            msgEl = this.appendMessage(side, avatar, from, fromId, msg, toId, toName, msgId, ts);
            if (waitingId) this.setWaitingId(msgEl, waitingId);
        }

        if (edited) {
            this.getChatMessageEntry(msgEl).edited = edited;
            this.markChatMessageEdited(msgEl, new Date(edited));
        }
        Object.entries(reactions || {}).forEach(([emoji, peers]) =>
            peers.forEach((peerName) => this.applyReactionToElement(msgEl, emoji, peerName))
        );
    }

    async sendMessageTo(to_peer_id, to_peer_name) {
        if (this.isGuestFeatureBlocked('chat')) return;
        if (!this.thereAreParticipants()) {
            isChatPasteTxt = false;
            this.cleanMessage();
            return this.userLog('info', 'No participants in the room except you', 'top-end');
        }
        // Broadcast guests can only write to the presenters
        if (isBroadcastingEnabled && !isPresenter && !(await getRemotePeerInfo(to_peer_id))) {
            return this.userLog('warning', 'The moderator does not allow you to chat privately', 'top-end', 6000);
        }
        // Open chat and switch to the private conversation with this peer
        this.chatPeerId = to_peer_id;
        this.chatPeerName = to_peer_name;
        this.chatPeerAvatar = '';
        !this.isChatOpen ? this.toggleChat() : this.showPeerAboutAndMessages(to_peer_id, to_peer_name);
    }

    /**
     * Broadcast guest reading the public chat: a host writing privately can be shown right away.
     * Not while writing, or with the participants list over the chat.
     */
    canSwitchToHostChat() {
        const isListOverChat = this.isPlistOpen() && (this.isMobileDevice || this.isChatPinned);
        return (
            this.isBroadcastGuest() &&
            this.isChatOpen &&
            this.showChatOnMessage &&
            this.isChatAvailable() &&
            this.chatPeerId === 'all' &&
            !chatMessage.value.trim() &&
            !isListOverChat
        );
    }

    /**
     * Broadcast with the chat open elsewhere: tell who wrote privately.
     * One notice at a time, who writes meanwhile is grouped in the next one.
     */
    notifyPrivateMessage({ peer_id, peer_name, peer_avatar }) {
        if (this.chatOnVideo.isOn()) return;
        if (!isBroadcastingEnabled || !this.isChatOpen || !this.showChatOnMessage || !this.isChatAvailable()) return;
        if (this.privateNoticeShown?.has(peer_id)) return;
        this.privateNoticeWaiting.set(peer_id, { peer_id, peer_name, peer_avatar });
        this.showPrivateMessageNotice();
    }

    showPrivateMessageNotice() {
        if (this.privateNoticeShown) return;
        const isUnread = ({ peer_id }) => this.unreadMessageCounts[peer_id] > 0;
        const senders = [...this.privateNoticeWaiting.values()].filter(isUnread);
        this.privateNoticeWaiting.clear();
        if (!senders.length) return;
        this.privateNoticeShown = new Set(senders.map(({ peer_id }) => peer_id));

        const [{ peer_id, peer_name, peer_avatar }] = senders;
        const isGroup = senders.length > 1;
        const count = senders.reduce((sum, sender) => sum + this.unreadMessageCounts[sender.peer_id], 0);
        const t = (text, ns) => window.i18n?.t(text, ns) || text;

        showSwalToast({
            background: swalBackground,
            titleText: senders.map((sender) => sender.peer_name).join(', '),
            text: `💬 ${isGroup ? t('New private messages: {count}', 'toasts').replace('{count}', count) : t('New private message', 'toasts')}`,
            showConfirmButton: true,
            confirmButtonText: isGroup ? t('Participants', 'labels') : t('Open chat', 'labels'),
            timer: 8000,
            customClass: { container: 'toast-corner', popup: 'private-message-notice' },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            didOpen: (popup) => {
                // Shown late, after other notices: the messages may have been read by now
                if (!senders.some(isUnread)) return Swal.close();
                popup.parentElement.style.setProperty('--toast-panel-width', `${this.getPinnedSidePanelWidth()}%`);
            },
        })
            .then(({ isConfirmed }) => {
                if (!isConfirmed) return;
                isGroup ? this.openParticipantsList() : this.openPrivateChat(peer_id, peer_name, peer_avatar);
            })
            .finally(() => {
                this.privateNoticeShown = null;
                this.showPrivateMessageNotice();
            });
    }

    openParticipantsList() {
        if (!this.isChatOpen) return this.toggleParticipants();
        if (!this.isPlistOpen()) this.toggleShowParticipants();
    }

    openPrivateChat(peer_id, peer_name, peer_avatar) {
        if (this.isChatOpen) return this.showPeerAboutAndMessages(peer_id, peer_name, peer_avatar);
        this.chatPeerId = peer_id;
        this.chatPeerName = peer_name;
        this.chatPeerAvatar = peer_avatar || '';
        this.toggleChat();
    }

    async showMessage(data, toggleChat = true) {
        const isPublicMessage = data.to_peer_id === 'all';
        const messagePeerId = isPublicMessage ? 'all' : data.peer_id;

        this.clearChatTyping(data.peer_id, messagePeerId);

        const isKeptClosed = this.isChatKeptClosed();

        if (toggleChat && !this.isChatOpen && !isKeptClosed) {
            // Auto-switch to the correct tab before opening the chat panel
            if (isPublicMessage) {
                this.chatPeerId = 'all';
                this.chatPeerName = 'all';
                this.chatPeerAvatar = '';
            } else {
                this.chatPeerId = data.peer_id;
                this.chatPeerName = data.peer_name;
                this.chatPeerAvatar = data.peer_avatar || '';
            }
            await this.toggleChat(false, true); // the message plays its own sound
        } else if (toggleChat && !isPublicMessage && this.canSwitchToHostChat()) {
            this.showPeerAboutAndMessages(data.peer_id, data.peer_name, data.peer_avatar);
        }

        this.setMsgAvatar('right', data.peer_name, data.peer_avatar);
        const msgEl = this.appendMessage(
            'right',
            this.rightMsgAvatar,
            data.peer_name,
            data.peer_id,
            data.peer_msg,
            data.to_peer_id,
            data.to_peer_name,
            data.msg_id
        );
        if (data.waiting_id) this.setWaitingId(this.getChatMessageElement(data.msg_id), data.waiting_id);

        const isOnVideo = this.chatOnVideo.isOn();
        if (!isOnVideo && (!this.showChatOnMessage || (toggleChat && isKeptClosed))) {
            this.userLog('info', `💬 New message from: ${data.peer_name}`, 'top-end');
        }
        if (!isOnVideo && toggleChat && isKeptClosed && this.showChatOnMessage) {
            const peer = isPublicMessage
                ? { id: 'all', name: 'all', avatar: '' }
                : { id: data.peer_id, name: data.peer_name, avatar: data.peer_avatar || '' };
            this.queueSidePanel('chat', { peer });
        }

        if (this.speechInMessages) {
            VideoAI.active
                ? this.streamingTask(`New message from: ${data.peer_name}, the message is: ${data.peer_msg}`)
                : this.speechMessage(true, data.peer_name, data.peer_msg, msgEl);
        } else {
            this.sound('message', { event: isPublicMessage ? 'chatPublic' : 'chatPrivate' });
        }

        // Track unread count when message is not currently visible
        const isMessageVisible = this.isChatOpen && this.chatPeerId === messagePeerId;
        if (!isMessageVisible) {
            this.unreadMessageCounts[messagePeerId] = (this.unreadMessageCounts[messagePeerId] || 0) + 1;
            this.updateUnreadCountBadge(messagePeerId);
            if (toggleChat && !isPublicMessage) this.notifyPrivateMessage(data);
            if (toggleChat && isOnVideo) {
                this.chatOnVideo.show({
                    msgId: data.msg_id,
                    peer: { id: data.peer_id, name: data.peer_name, avatar: data.peer_avatar || '' },
                    isPrivate: !isPublicMessage,
                    html: this.processMessage(filterXSS(data.peer_msg)),
                });
            }
        }

        const participantsList = this.getId('participantsList');
        const participantsListItems = participantsList.getElementsByTagName('li');
        for (let i = 0; i < participantsListItems.length; i++) {
            const li = participantsListItems[i];
            // INCOMING PUBLIC MESSAGE
            if (isPublicMessage && li.id === 'all' && !isMessageVisible) {
                li.classList.add('pulsate');
            }
            // INCOMING PRIVATE MESSAGE
            if (li.id === data.peer_id && !isPublicMessage && !isMessageVisible) {
                li.classList.add('pulsate');
                if (!['all', 'ChatGPT', 'DeepSeek'].includes(data.to_peer_id)) {
                    // unread-count badge handled by updateUnreadCountBadge
                }
            }
        }
    }

    // The participants list was rebuilt: mark again who has unread messages
    refreshUnreadParticipants() {
        for (const [peerId, count] of Object.entries(this.unreadMessageCounts)) {
            const participant = count > 0 && this.getId(peerId);
            if (!participant) continue;
            participant.classList.add('pulsate');
            this.updateUnreadCountBadge(peerId);
        }
    }

    updateUnreadCountBadge(peerId) {
        const count = this.unreadMessageCounts[peerId] || 0;
        try {
            const badge = this.getId(`${peerId}-unread-count`);
            if (count > 0) {
                badge.textContent = count;
                badge.classList.remove('hidden');
            } else {
                badge.textContent = '';
                badge.classList.add('hidden');
            }
        } catch (e) {
            // Badge element may not exist yet if participants list hasn't rendered
        }
        try {
            const total = Object.values(this.unreadMessageCounts || {}).reduce(
                (sum, n) => sum + (typeof n === 'number' ? n : 0),
                0
            );
            const toolbarBadge = document.getElementById('chatUnreadBadge');
            if (toolbarBadge) {
                if (total > 0 && !this.isChatOpen) {
                    toolbarBadge.textContent = total > 99 ? '99+' : String(total);
                    toolbarBadge.classList.remove('hidden');
                } else {
                    toolbarBadge.textContent = '';
                    toolbarBadge.classList.add('hidden');
                }
            }
        } catch (e) {
            // ignore
        }
    }

    setMsgAvatar(avatar, peerName, peerAvatar = false) {
        const avatarImg =
            peerAvatar && this.isValidAvatarURL(peerAvatar)
                ? peerAvatar
                : this.isValidEmail(peerName)
                  ? this.genGravatar(peerName)
                  : this.genAvatarSvg(peerName, 32);
        avatar === 'left' ? (this.leftMsgAvatar = avatarImg) : (this.rightMsgAvatar = avatarImg);
    }

    // createdAt: set only for messages shown again after a page reload
    appendMessage(side, img, fromName, fromId, msg, toId, toName, msgId = '', createdAt = 0) {
        const getSide = filterXSS(side);
        // img is always internally computed (isValidAvatarURL / genAvatarSvg / genGravatar) and is
        // set via setAttribute — no XSS risk. filterXSS must NOT be applied here because it encodes
        // '<', '>' and '&' which breaks SVG data URIs produced by genAvatarSvg.
        const getImg =
            this.isValidAvatarURL(img) ||
            (typeof img === 'string' && img.startsWith('data:image/')) ||
            (typeof img === 'string' && (img.startsWith('../') || img.startsWith('/')))
                ? img
                : '';
        const getFromName = filterXSS(fromName);
        const getFromId = filterXSS(fromId);
        const getMsg = filterXSS(msg);
        const getToId = filterXSS(toId);
        const getToName = filterXSS(toName);
        const getMsgId = filterXSS(msgId || '');
        const now = createdAt ? new Date(createdAt) : new Date();
        const time = this.getTimeNow(now);
        const timeSpan = `<span class="msg-time" data-ts="${now.getTime()}">${time}</span>`;

        // Caller side convention is: left = local user, right = remote/assistant.
        // UI convention is: local user on the right, remote on the left.
        const myMessage = getSide === 'left';
        const messageClass = myMessage ? 'my-message float-right' : 'other-message';
        const messageData = myMessage ? 'text-end' : 'text-start';
        const safeFromName = this.sanitizeHtml(getFromName);
        const timeAndName = myMessage
            ? `<span class="message-data-time">${timeSpan}, ${safeFromName}${this.createSelfNameLabel().outerHTML} </span>`
            : `<span class="message-data-time">${timeSpan}, ${safeFromName} </span>`;

        const formatMessage = this.formatMsg(getMsg);
        // Image/GIF-only messages have no text to read or edit; Copy copies the image URL instead.
        const isImageOnly = !!this.getChatImageOnlyUrl(getMsg);
        const speechButton =
            this.isSpeechSynthesisSupported && !isImageOnly
                ? `<button 
                    id="msg-speech-${chatMessagesId}" 
                    class="mr5" 
                    onclick="rc.speechElementText('message-${chatMessagesId}')">
                    ${icons.speech}
                </button>`
                : '';

        const editButton =
            myMessage && !isImageOnly && this.isOwnRelayedChatMessage(getFromId, getToId, getMsgId)
                ? `<button 
                    id="msg-edit-${chatMessagesId}" 
                    class="mr5" 
                    onclick="rc.editMessage('msg-${chatMessagesId}')">
                    ${icons.pen}
                </button>`
                : '';

        // getImg is a user-controlled URL; use a temporary id and setAttribute
        // after insertion to avoid double-decode XSS via insertAdjacentHTML.
        const msgAvatarTmpId = `msg-av-${chatMessagesId}`;
        const positionFirst = myMessage
            ? `${timeAndName}<img id="${msgAvatarTmpId}" alt="avatar" />`
            : `<img id="${msgAvatarTmpId}" alt="avatar" />${timeAndName}`;

        const reactionEmojis = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
        const reactionButtons = reactionEmojis
            .map(
                (e) =>
                    `<button type="button" class="reaction-emoji-btn" aria-label="React with ${e}" onclick="rc.sendChatReaction('msg-${chatMessagesId}', '${e}')">${e}</button>`
            )
            .join('');

        const newMessageHTML = `
            <li id="msg-${chatMessagesId}"  
                data-from-id="${this.sanitizeHtml(getFromId)}" 
                data-from-name="${this.sanitizeHtml(getFromName)}"
                data-to-id="${this.sanitizeHtml(getToId)}" 
                data-to-name="${this.sanitizeHtml(getToName)}"
                data-msg-id="${this.sanitizeHtml(getMsgId)}"
                class="clearfix"
            >
                <div class="message-data ${messageData}">
                    ${positionFirst}
                </div>
                <div class="message ${messageClass}">
                    <span class="text-start" id="message-${chatMessagesId}"></span>
                    <div class="message-reactions"></div>
                    <hr/>
                    <div class="about-buttons mt5">
                        <button 
                            id="msg-copy-${chatMessagesId}" 
                            class="mr5" 
                            onclick="rc.copyToClipboard('message-${chatMessagesId}')">
                            ${icons.paste}
                        </button>
                        ${speechButton}
                        <button 
                            id="msg-react-${chatMessagesId}" 
                            class="mr5" 
                            onclick="rc.toggleReactionPicker('msg-${chatMessagesId}')">
                            ${icons.smile}
                        </button>
                        ${editButton}
                        <button 
                            id="msg-delete-${chatMessagesId}"   
                            class="mr5" 
                            onclick="rc.deleteMessage('msg-${chatMessagesId}')">
                            ${icons.trash}
                        </button>
                    </div>
                    <div id="reaction-picker-${chatMessagesId}" class="reaction-picker" style="display:none">
                        ${reactionButtons}
                    </div>
                </div>
            </li>
        `;

        this.collectMessages({
            elementId: `msg-${chatMessagesId}`,
            ts: now.getTime(),
            time,
            side: getSide,
            img: getImg.startsWith('data:') ? '' : getImg, // generated from the name, no need to keep it
            from: getFromName,
            fromId: getFromId,
            msg: getMsg,
            toId: getToId,
            toName: getToName,
            msgId: getMsgId,
        });

        console.log('Append message to:', { to_id: getToId, to_name: getToName });

        switch (getToId) {
            case 'ChatGPT':
                chatGPTMessages.insertAdjacentHTML('beforeend', newMessageHTML);
                break;
            case 'DeepSeek':
                deepSeekMessages.insertAdjacentHTML('beforeend', newMessageHTML);
                break;
            case 'all':
                chatPublicMessages.insertAdjacentHTML('beforeend', newMessageHTML);
                break;
            default:
                chatPrivateMessages.insertAdjacentHTML('beforeend', newMessageHTML);
                this.filterPrivateMessage(chatPrivateMessages.lastElementChild, this.chatPeerId);
                break;
        }

        const msgAvatarEl = document.getElementById(msgAvatarTmpId);
        if (msgAvatarEl) {
            msgAvatarEl.setAttribute('src', getImg);
            msgAvatarEl.removeAttribute('id');
        }

        const message = getId(`message-${chatMessagesId}`);
        if (message) {
            if (['ChatGPT', 'DeepSeek'].includes(getFromName) && createdAt) {
                message.innerHTML = this.processAIMessage(getMsg);
                this.highlightCodeBlocks(message);
            } else if (['ChatGPT', 'DeepSeek'].includes(getFromName)) {
                // Stream the message for ChatGPT or DeepSeek
                this.streamMessage(message, getMsg, 100);
            } else {
                // Process the message for other senders
                message.innerHTML = this.processMessage(getMsg);
                if (!this.isRestoringChat) hljs.highlightAll();
            }
        }

        if (!this.isRestoringChat) chatHistory.scrollTop += 500;

        this.setTippy('msg-delete-' + chatMessagesId, 'Delete', 'top');
        this.setTippy('msg-edit-' + chatMessagesId, 'Edit', 'top');
        this.setTippy('msg-copy-' + chatMessagesId, 'Copy', 'top');
        this.setTippy('msg-speech-' + chatMessagesId, 'Speech', 'top');
        this.setTippy('msg-react-' + chatMessagesId, 'React', 'top');

        chatMessagesId++;
        // Update empty chat notice after adding a message
        updateChatEmptyNotice();

        const msgEl = message?.closest('li');
        if (msgEl) this.updateChatDeleteButtons([msgEl]);
        return msgEl;
    }

    toggleReactionPicker(msgListId) {
        const id = msgListId.replace('msg-', '');
        const picker = document.getElementById('reaction-picker-' + id);
        if (!picker) return;
        const isVisible = picker.style.display !== 'none';
        document.querySelectorAll('.reaction-picker').forEach((p) => (p.style.display = 'none'));
        if (isVisible) return;
        picker.style.display = 'flex';
        if (!picker.dataset.keys) {
            picker.dataset.keys = '1';
            picker.addEventListener('keydown', (e) => this.handleReactionPickerKeys(e, picker, id));
        }
        picker.querySelector('.reaction-emoji-btn')?.focus();
    }

    // Arrow keys move between emojis, Esc closes the picker and returns focus to the React button
    handleReactionPickerKeys(e, picker, id) {
        const buttons = [...picker.querySelectorAll('.reaction-emoji-btn')];
        const index = buttons.indexOf(document.activeElement);
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            picker.style.display = 'none';
            document.getElementById('msg-react-' + id)?.focus();
        } else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key) && index !== -1) {
            e.preventDefault();
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
            buttons[(index + step + buttons.length) % buttons.length].focus();
        }
    }

    sendChatReaction(msgListId, emoji) {
        const msgEl = document.getElementById(msgListId);
        if (!msgEl) return;
        const msgId = msgEl.getAttribute('data-msg-id') || '';
        // Determine action: toggle remove if already reacted, otherwise add
        const reactionsEl = msgEl.querySelector('.message-reactions');
        const existing = reactionsEl?.querySelector(`[data-emoji="${emoji}"]`);
        const peers = existing ? JSON.parse(existing.getAttribute('data-peers') || '[]') : [];
        const action = peers.includes(this.peer_name) ? 'remove' : 'add';
        this.applyReactionToElement(msgEl, emoji, this.peer_name, action);
        if (msgId) {
            this.socket.emit('chatReaction', {
                msg_id: msgId,
                emoji: emoji,
                peer_name: this.peer_name,
                peer_id: this.peer_id,
                action: action,
            });
        }
        const id = msgListId.replace('msg-', '');
        const picker = document.getElementById('reaction-picker-' + id);
        if (picker) picker.style.display = 'none';
    }

    applyReactionToElement(msgEl, emoji, peerName, action = 'add') {
        const reactionsEl = msgEl.querySelector('.message-reactions');
        if (!reactionsEl) return;
        const existing = reactionsEl.querySelector(`[data-emoji="${emoji}"]`);
        if (action === 'add') {
            if (existing) {
                let peers = JSON.parse(existing.getAttribute('data-peers') || '[]');
                if (!peers.includes(peerName)) {
                    peers.push(peerName);
                    existing.setAttribute('data-peers', JSON.stringify(peers));
                    existing.querySelector('.reaction-count').textContent = peers.length;
                    existing.setAttribute('data-tooltip', peers.join(', '));
                }
                if (peerName === this.peer_name) existing.classList.add('my-reaction');
            } else {
                const badge = document.createElement('span');
                badge.className = 'reaction-badge';
                if (peerName === this.peer_name) badge.classList.add('my-reaction');
                badge.setAttribute('data-emoji', emoji);
                badge.setAttribute('data-peers', JSON.stringify([peerName]));
                badge.setAttribute('data-tooltip', peerName);
                badge.innerHTML = renderRoomTemplate('reactionBadgeTemplate', {
                    text: {
                        emoji,
                        countValue: '1',
                    },
                });
                badge.addEventListener('click', () => this.sendChatReaction(msgEl.id, emoji));
                reactionsEl.appendChild(badge);
            }
        } else if (action === 'remove') {
            if (existing) {
                let peers = JSON.parse(existing.getAttribute('data-peers') || '[]');
                peers = peers.filter((p) => p !== peerName);
                if (peers.length === 0) {
                    existing.remove();
                } else {
                    existing.setAttribute('data-peers', JSON.stringify(peers));
                    existing.querySelector('.reaction-count').textContent = peers.length;
                    existing.setAttribute('data-tooltip', peers.join(', '));
                    if (peerName === this.peer_name) existing.classList.remove('my-reaction');
                }
            }
        }
        const entry = this.getChatMessageEntry(msgEl);
        if (!entry) return;
        entry.reactions = Object.fromEntries(
            [...reactionsEl.querySelectorAll('.reaction-badge')].map((badge) => [
                badge.getAttribute('data-emoji'),
                JSON.parse(badge.getAttribute('data-peers') || '[]'),
            ])
        );
        this.saveChatHistory();
    }

    handleChatReaction = (dataObject) => {
        const msg_id = filterXSS(dataObject.msg_id || '');
        const emoji = filterXSS(dataObject.emoji || '');
        const peer_name = filterXSS(dataObject.peer_name || '');
        const action = dataObject.action === 'remove' ? 'remove' : 'add';
        if (!msg_id || !emoji) return;
        const msgEl = document.querySelector(`li[data-msg-id="${CSS.escape(msg_id)}"]`);
        if (!msgEl) return;
        this.applyReactionToElement(msgEl, emoji, peer_name, action);
    };

    showAITypingIndicator(aiName) {
        const containerId = aiName === 'ChatGPT' ? 'chatGPTMessages' : 'deepSeekMessages';
        const container = this.getId(containerId);
        if (!container) return;
        const existing = this.getId(`ai-typing-${aiName}`);
        if (existing) return;
        const typingHTML = `
            <li id="ai-typing-${aiName}" class="clearfix">
                <div class="ai-typing-indicator">
                    <div class="typing-dots">
                        <span></span>
                        <span></span>
                        <span></span>
                    </div>
                </div>
            </li>
        `;
        container.insertAdjacentHTML('beforeend', typingHTML);
        const chatHistory = this.getId('chatHistory');
        if (chatHistory) chatHistory.scrollTop = chatHistory.scrollHeight;
    }

    hideAITypingIndicator(aiName) {
        const indicator = this.getId(`ai-typing-${aiName}`);
        if (indicator) indicator.remove();
    }

    // ####################################################
    // CHAT TYPING INDICATOR
    // ####################################################

    emitChatTyping() {
        if (!this.chatTypingIndicator || !this.socket) return;
        if (isChatGPTOn || isDeepSeekOn || ['ChatGPT', 'DeepSeek'].includes(this.chatPeerId)) return;

        if (!chatMessage.value.trim()) return this.stopChatTyping();

        const isPublic = this.chatPeerId === 'all';
        if (isPublic ? this._moderator.chat_cant_publicly : this._moderator.chat_cant_privately) return;

        const now = Date.now();
        if (
            !this.chatTypingActive ||
            this.chatTypingTo !== this.chatPeerId ||
            now - this.chatTypingLastEmit >= this.chatTypingEmitInterval
        ) {
            if (this.chatTypingActive && this.chatTypingTo !== this.chatPeerId) this.stopChatTyping();
            this.socket.emit('chatTyping', { to_peer_id: this.chatPeerId, isTyping: true });
            this.chatTypingActive = true;
            this.chatTypingTo = this.chatPeerId;
            this.chatTypingLastEmit = now;
        }

        clearTimeout(this.chatTypingStopTimer);
        this.chatTypingStopTimer = setTimeout(() => this.stopChatTyping(), this.chatTypingIdleTimeout);
    }

    stopChatTyping() {
        clearTimeout(this.chatTypingStopTimer);
        this.chatTypingStopTimer = null;
        if (!this.chatTypingActive) return;
        this.chatTypingActive = false;
        this.chatTypingLastEmit = 0;
        if (this.socket && this.chatTypingTo) {
            this.socket.emit('chatTyping', { to_peer_id: this.chatTypingTo, isTyping: false });
        }
        this.chatTypingTo = null;
    }

    handleChatTyping = (data) => {
        if (!this.chatTypingIndicator || !data) return;
        const peer_id = String(data.peer_id || '');
        const peer_name = String(data.peer_name || '');
        const peer_avatar = typeof data.peer_avatar === 'string' ? data.peer_avatar : false;
        if (!peer_id || peer_id === this.peer_id) return;

        // Private typing is shown in the sender's conversation, public typing in the room one
        const context = data.to_peer_id === 'all' ? 'all' : peer_id;
        const key = `${context}:${peer_id}`;

        const existing = this.chatTypingPeers.get(key);
        if (existing) clearTimeout(existing.timer);

        if (data.isTyping === true) {
            const timer = setTimeout(() => this.clearChatTyping(peer_id, context), this.chatTypingExpire);
            this.chatTypingPeers.set(key, { context, peer_name, peer_avatar, timer });
        } else {
            this.chatTypingPeers.delete(key);
        }
        this.renderChatTyping();
    };

    clearChatTyping(peer_id, context) {
        const key = `${context}:${peer_id}`;
        const existing = this.chatTypingPeers.get(key);
        if (!existing) return;
        clearTimeout(existing.timer);
        this.chatTypingPeers.delete(key);
        this.renderChatTyping();
    }

    renderChatTyping() {
        const el = this.getId('chatTypingIndicator');
        const text = this.getId('chatTypingText');
        const avatars = this.getId('chatTypingAvatars');
        if (!el || !text || !avatars) return;
        const typers = [];
        if (this.isChatOpen) {
            this.chatTypingPeers.forEach((p) => {
                if (p.context === this.chatPeerId) typers.push(p);
            });
        }
        if (!typers.length) {
            el.classList.remove('is-visible');
            return;
        }

        // Rebuild avatars only when the set of typers changes to avoid image flicker
        const signature = typers.map((p) => p.peer_name).join('|');
        if (avatars.dataset.signature !== signature) {
            avatars.dataset.signature = signature;
            avatars.replaceChildren(
                ...typers.slice(0, 3).map((p) => {
                    const img = document.createElement('img');
                    img.className = 'chat-typing-avatar';
                    img.alt = '';
                    img.src = getParticipantAvatar(p.peer_name, p.peer_avatar);
                    return img;
                })
            );
        }

        const names = typers.map((p) => p.peer_name);
        let label;
        if (names.length === 1) {
            label = (window.i18n?.t('{name} is typing', 'labels') || '{name} is typing').replace(
                '{name}',
                () => names[0]
            );
        } else if (names.length === 2) {
            label = (window.i18n?.t('{first} and {second} are typing', 'labels') || '{first} and {second} are typing')
                .replace('{first}', () => names[0])
                .replace('{second}', () => names[1]);
        } else {
            label = window.i18n?.t('Several people are typing', 'labels') || 'Several people are typing';
        }
        text.textContent = label;
        el.classList.add('is-visible');
    }

    streamMessage(element, message, speed = 100) {
        // Cancel any in-progress stream on this element
        if (element._streamInterval) {
            clearInterval(element._streamInterval);
        }

        const safeMessage = this.sanitizeHtml(String(message ?? ''));
        const words = safeMessage.split(' ').filter((w) => w.length > 0);

        let textBuffer = '';
        let wordIndex = 0;

        element._streamInterval = setInterval(() => {
            if (wordIndex < words.length) {
                textBuffer += words[wordIndex] + ' ';
                // Preserve visual line breaks while streaming plain text.
                element.innerHTML = textBuffer.replace(/\n/g, '<br/>');
                wordIndex++;
            } else {
                clearInterval(element._streamInterval);
                element._streamInterval = null;
                element.innerHTML = this.processAIMessage(message);
                this.highlightCodeBlocks(element);
            }
        }, speed);
    }

    highlightCodeBlocks(element) {
        element.querySelectorAll('pre code').forEach((block) => {
            hljs.highlightElement(block);
        });
    }

    processAIMessage(message) {
        const raw = String(message ?? '');
        if (typeof marked !== 'undefined') {
            return filterXSS(marked.parse(raw));
        }
        // Fallback if markdown parser is unavailable.
        return filterXSS(raw).replace(/\n/g, '<br/>');
    }

    processMessage(message) {
        const codeBlockRegex = /```([a-zA-Z0-9]+)?\n([\s\S]*?)```/g;
        let parts = [];
        let lastIndex = 0;

        message.replace(codeBlockRegex, (match, lang, code, offset) => {
            if (offset > lastIndex) {
                parts.push({ type: 'text', value: message.slice(lastIndex, offset) });
            }
            parts.push({ type: 'code', lang, value: code });
            lastIndex = offset + match.length;
        });

        if (lastIndex < message.length) {
            parts.push({ type: 'text', value: message.slice(lastIndex) });
        }

        return parts
            .map((part) => {
                if (part.type === 'text') {
                    return part.value;
                } else if (part.type === 'code') {
                    return `<pre><code class="language-${part.lang || ''}">${part.value}</code></pre>`;
                }
            })
            .join('');
    }

    deleteMessage(id) {
        const msgEl = this.getId(id);
        if (!msgEl) return;

        if (!this.canDeleteChatMessage(msgEl)) return;

        ConfirmPopover.ask(msgEl.querySelector('button[id^="msg-delete-"]'), {
            text: this.isChatMessageOnlyMine(msgEl) ? 'Delete this Message?' : 'Delete this message for everyone?',
            confirmButtonText: 'Delete',
            cancelButtonText: 'Cancel',
        }).then((confirmed) => {
            // Checked again: my role can change, or the message be delivered, while the question is open
            if (!confirmed || !msgEl.isConnected || !this.canDeleteChatMessage(msgEl)) return;

            if (!this.isChatMessageOnlyMine(msgEl)) {
                const toId = msgEl.getAttribute('data-to-id');
                const isPrivateReceived = toId !== 'all' && !this.isMyChatMessage(msgEl);
                this.socket.emit('deleteChatMessage', {
                    msg_id: msgEl.getAttribute('data-msg-id'),
                    // The other person in the private chat
                    to_peer_id: isPrivateReceived ? msgEl.getAttribute('data-from-id') : toId,
                });
            }
            this.removeChatMessageElement(msgEl);
            this.sound('delete');
        });
    }

    // Nobody else has it: chats with the AI assistants, and messages still waiting for people to join
    isChatMessageOnlyMine(msgEl) {
        if (['ChatGPT', 'DeepSeek', 'VideoAI'].includes(msgEl.getAttribute('data-to-id'))) return true;
        const waitingMessage = this.waitingMessages.get(msgEl.getAttribute('data-waiting-id'));
        return !!waitingMessage && !waitingMessage.delivered;
    }

    // Never offer a delete that would leave the message to the others
    canDeleteChatMessage(msgEl) {
        return (
            this.isChatMessageOnlyMine(msgEl) ||
            this.canDeleteRelayedChatMessage(
                msgEl.getAttribute('data-from-id'),
                msgEl.getAttribute('data-to-id'),
                msgEl.getAttribute('data-msg-id')
            )
        );
    }

    updateChatDeleteButtons(msgEls = document.querySelectorAll('li[data-msg-id]')) {
        msgEls.forEach((msgEl) => {
            const deleteBtn = msgEl.querySelector('button[id^="msg-delete-"]');
            if (deleteBtn) deleteBtn.style.display = this.canDeleteChatMessage(msgEl) ? '' : 'none';
        });
    }

    removeChatMessageElement(msgEl) {
        const msgId = msgEl.getAttribute('data-msg-id') || '';
        this.waitingMessages.remove(msgEl.getAttribute('data-waiting-id'));
        msgEl.remove();
        this.chatMessages = this.chatMessages.filter((m) => m.elementId !== msgEl.id);
        this.chatMessageRaw.delete(msgId);
        this.chatOnVideo.delete(msgId);
        this.saveChatHistory();
        updateChatEmptyNotice();
    }

    handleDeleteChatMessage = (data) => {
        if (!data || typeof data.msg_id !== 'string' || typeof data.peer_id !== 'string') return;
        const { msg_id, peer_id } = data;
        const msgEls = document.querySelectorAll(`li[data-msg-id="${CSS.escape(msg_id)}"]`);
        let removed = false;
        msgEls.forEach((msgEl) => {
            // Only the presenters (checked by the server) can remove messages authored by someone else
            if (!data.by_presenter && msgEl.getAttribute('data-from-id') !== peer_id) return;
            // My own messages are never counted as unread
            if (!this.isMyChatMessage(msgEl)) removed = true;
            this.removeChatMessageElement(msgEl);
        });
        if (!removed) return;

        const messagePeerId = data.to_peer_id === 'all' ? 'all' : peer_id;
        const isMessageVisible = this.isChatOpen && this.chatPeerId === messagePeerId;
        if (!isMessageVisible && this.unreadMessageCounts[messagePeerId] > 0) {
            this.unreadMessageCounts[messagePeerId]--;
            this.updateUnreadCountBadge(messagePeerId);
        }
    };

    // By side and not by peer id, which changes on reload
    isMyChatMessage(msgEl) {
        return !!msgEl.querySelector('.my-message');
    }

    canDeleteRelayedChatMessage(fromId, toId, msgId) {
        if (this.isOwnRelayedChatMessage(fromId, toId, msgId)) return true;
        return isPresenter && !!msgId && !!toId && !['ChatGPT', 'DeepSeek'].includes(toId);
    }

    // Own messages relayed to real participants (public or private, not AI) can be edited/deleted for everyone
    isOwnRelayedChatMessage(fromId, toId, msgId) {
        return (
            !!msgId &&
            fromId === this.peer_id &&
            msgId.startsWith(`${this.peer_id}_`) &&
            !!toId &&
            !['ChatGPT', 'DeepSeek'].includes(toId)
        );
    }

    editMessage(id) {
        const msgEl = this.getId(id);
        if (!msgEl) return;

        const msgId = msgEl.getAttribute('data-msg-id') || '';
        const fromId = msgEl.getAttribute('data-from-id') || '';
        const toId = msgEl.getAttribute('data-to-id') || '';

        if (!this.isOwnRelayedChatMessage(fromId, toId, msgId)) return;

        const isPublicMessage = toId === 'all';
        if (isPublicMessage && this._moderator.chat_cant_publicly) {
            return this.userLog('warning', 'The moderator does not allow you to chat publicly', 'top-end', 6000);
        }
        if (!isPublicMessage && this._moderator.chat_cant_privately) {
            return this.userLog('warning', 'The moderator does not allow you to chat privately', 'top-end', 6000);
        }

        const textEl = msgEl.querySelector('.message > span[id^="message-"]');
        const currentText = this.chatMessageRaw.get(msgId) ?? (textEl ? textEl.innerText : '');

        Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Edit message',
            input: 'textarea',
            inputValue: currentText,
            inputAttributes: this.chatMessageLengthCheck ? { maxlength: String(this.chatMessageLength) } : {},
            showCancelButton: true,
            confirmButtonText: 'Save',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            preConfirm: (value) => {
                const text = (value || '').trim();
                if (!text) {
                    Swal.showValidationMessage('The message cannot be empty');
                    return false;
                }
                return text;
            },
        }).then((result) => {
            if (!result.isConfirmed || !msgEl.isConnected) return;

            const newText = filterXSS(result.value);
            if (newText === currentText) return;

            const isLimited = this.isPublicChatLimited(toId);
            const peer_msg = this.formatMsg(newText, isChatMarkdownOn && !isLimited);
            if (!peer_msg) return;
            if (isLimited && this.getChatImageOnlyUrl(peer_msg)) return this.warnPublicShareLimited();

            this.socket.emit('editChatMessage', { msg_id: msgId, to_peer_id: toId, peer_msg });
            this.chatMessageRaw.set(msgId, newText);
            this.waitingMessages.update(msgEl.getAttribute('data-waiting-id'), { msg: peer_msg, raw: newText });
            this.applyChatMessageEdit(msgEl, peer_msg);
        });
    }

    applyChatMessageEdit(msgEl, peerMsg) {
        const textEl = msgEl.querySelector('.message > span[id^="message-"]');
        if (!textEl) return;

        const getMsg = filterXSS(peerMsg);
        textEl.innerHTML = this.processMessage(getMsg);
        hljs.highlightAll();
        this.chatOnVideo.update(msgEl.getAttribute('data-msg-id'), textEl.innerHTML);

        // An edit can turn text into an image URL (or back): keep Speech in sync with the content.
        const speechBtn = msgEl.querySelector('button[id^="msg-speech-"]');
        if (speechBtn) speechBtn.style.display = this.getChatImageOnlyUrl(textEl) ? 'none' : '';

        const entry = this.getChatMessageEntry(msgEl);
        if (entry) {
            entry.msg = getMsg;
            entry.edited = Date.now();
            this.saveChatHistory();
        }

        this.markChatMessageEdited(msgEl);
    }

    markChatMessageEdited(msgEl, date = new Date()) {
        const timeEl = msgEl.querySelector('.message-data-time');
        if (!timeEl) return;
        const label = window.i18n?.t('edited', 'labels') || 'edited';
        let badge = timeEl.querySelector('.msg-edited-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'msg-edited-badge';
            badge.textContent = label;
            timeEl.appendChild(badge);
        }
        badge.title = `${label} ${this.getTimeNow(date)}`;
    }

    handleEditChatMessage = (data) => {
        if (
            !data ||
            typeof data.msg_id !== 'string' ||
            typeof data.peer_id !== 'string' ||
            typeof data.peer_msg !== 'string'
        ) {
            return;
        }
        const { msg_id, peer_id, peer_msg } = data;
        if (!msg_id.startsWith(`${peer_id}_`)) return;

        const msgEls = document.querySelectorAll(`li[data-msg-id="${CSS.escape(msg_id)}"]`);
        msgEls.forEach((msgEl) => {
            // Only edit messages actually authored by the requesting peer
            if (msgEl.getAttribute('data-from-id') !== peer_id) return;
            this.applyChatMessageEdit(msgEl, peer_msg);
        });
    };

    copyToClipboard(id) {
        const el = this.getId(id);
        if (!el) return;
        const text = this.getChatImageOnlyUrl(el) || el.innerText;
        copyTextToClipboard(text).then((copied) =>
            copied
                ? this.userLog('success', 'Message copied!', 'top-end', 1000)
                : this.userLog('error', 'Unable to copy to clipboard', 'top-end', 6000)
        );
    }

    // Returns the image URL when a chat message (HTML string or element) is just an image/GIF, otherwise ''.
    getChatImageOnlyUrl(source) {
        let root = source;
        if (typeof source === 'string') {
            // <template> content is inert, so images are not fetched while inspecting.
            root = document.createElement('template');
            root.innerHTML = source;
            root = root.content;
        }
        if (!root || (root.textContent || '').trim()) return '';
        const images = root.querySelectorAll('img');
        if (images.length !== 1) return '';
        const src = images[0].getAttribute('src') || '';
        return this.isValidHttpURL(src) ? src : '';
    }

    formatMsg(msg, useMarkdown = isChatMarkdownOn) {
        const message = filterXSS(msg);
        if (message.trim().length == 0) return;
        if (this.isHtml(message)) return this.sanitizeHtml(message);
        if (this.isValidHttpURL(message) || /^(mailto|tel):\S+$/i.test(message)) {
            if (this.isImageURL(message)) return this.getImage(message);
            //if (this.isVideoTypeSupported(message)) return this.getIframe(message);
            return this.getLink(message);
        }
        if (useMarkdown) {
            // marked escapes code by itself
            const walkTokens = (token) => {
                if (['code', 'codespan'].includes(token.type)) token.text = this.unescapeTags(token.text);
            };
            return marked.parse(message, { walkTokens });
        }
        if (isChatPasteTxt && this.getLineBreaks(message) > 1) {
            isChatPasteTxt = false;
            return this.getPre(message);
        }
        if (this.getLineBreaks(message) > 1) return this.getPre(message);
        console.log('FormatMsg', message);
        return message;
    }

    sanitizeHtml(input) {
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;',
            '/': '&#x2F;',
            '`': '&#96;',
            '=': '&#61;',
        };
        return input.replace(/[&<>"'/`=]/g, (m) => map[m]);
    }

    isHtml(str) {
        const a = document.createElement('div');
        a.innerHTML = str;
        for (var c = a.childNodes, i = c.length; i--;) {
            if (c[i].nodeType == 1) return true;
        }
        return false;
    }

    // new URL() alone also accepts plain text like "Agenda: intro" (any "word:" is a valid scheme)
    isValidHttpURL(input) {
        if (!/^https?:\/\/\S+$/i.test(input)) return false;
        try {
            new URL(input);
            return true;
        } catch (_) {
            return false;
        }
    }

    isValidAvatarURL(url) {
        if (!url || typeof url !== 'string') return false;
        try {
            const parsed = new URL(url);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
            return false;
        }
    }

    isSafeRedirectURL(url) {
        if (!url || typeof url !== 'string') return false;
        try {
            const parsed = new URL(url, window.location.href);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
            return false;
        }
    }

    isImageURL(input) {
        if (!input || typeof input !== 'string') return false;
        try {
            const url = new URL(input);
            return ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tiff', '.svg'].some((ext) =>
                url.pathname.toLowerCase().endsWith(ext)
            );
        } catch (e) {
            return false;
        }
    }

    getImage(input) {
        const url = filterXSS(input);
        const div = document.createElement('div');
        const img = document.createElement('img');
        img.setAttribute('src', url);
        img.setAttribute('width', '200px');
        img.setAttribute('height', 'auto');
        div.appendChild(img);
        console.log('GetImg', div.firstChild.outerHTML);
        return div.firstChild.outerHTML;
    }

    getLink(input) {
        const url = filterXSS(input);
        const a = document.createElement('a');
        const div = document.createElement('div');
        const linkText = document.createTextNode(url);
        a.setAttribute('href', url);
        a.setAttribute('target', '_blank');
        a.appendChild(linkText);
        div.appendChild(a);
        console.log('GetLink', div.firstChild.outerHTML);
        return div.firstChild.outerHTML;
    }

    // filterXSS escapes < and >: undo it for text that is escaped again when it becomes HTML
    unescapeTags(text) {
        return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    }

    getPre(input) {
        const text = this.unescapeTags(filterXSS(input));
        const pre = document.createElement('pre');
        const div = document.createElement('div');
        pre.textContent = text;
        div.appendChild(pre);
        console.log('GetPre', div.firstChild.outerHTML);
        return div.firstChild.outerHTML;
    }

    getIframe(input) {
        const url = filterXSS(input);
        const iframe = document.createElement('iframe');
        const div = document.createElement('div');
        const is_youtube = this.getVideoType(url) == 'na' ? true : false;
        const video_audio_url = is_youtube ? this.getYoutubeEmbed(url) : url;
        iframe.setAttribute('title', 'Chat-IFrame');
        iframe.setAttribute('src', video_audio_url);
        iframe.setAttribute('width', 'auto');
        iframe.setAttribute('frameborder', '0');
        iframe.setAttribute(
            'allow',
            'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
        );
        iframe.setAttribute('allowfullscreen', 'allowfullscreen');
        div.appendChild(iframe);
        console.log('GetIFrame', div.firstChild.outerHTML);
        return div.firstChild.outerHTML;
    }

    getLineBreaks(message) {
        return (message.match(/\n/g) || []).length;
    }

    // Fit the chat input to its text: one line when empty, then it grows up to the CSS max-height
    checkLineBreaks() {
        chatMessage.style.height = 'auto';
        const height = chatMessage.scrollHeight;
        if (!height) return; // hidden chat: measured once shown
        chatMessage.style.height = `${height}px`;
        // The emoji, GIF and translation pickers open above the input
        this.getId('chatRoom')?.style.setProperty('--chat-input-height', `${chatMessage.offsetHeight}px`);
    }

    collectMessages(message) {
        this.chatMessages.push(message);
        this.saveChatHistory();
    }

    speechMessage(newMsg = true, from, msg, msgEl = null) {
        const elemId = msgEl ? msgEl.id.replace('msg-', 'message-') : '';
        this.speak((newMsg ? 'New' : '') + ' message from:' + from + '. The message is:' + msg, elemId);
    }

    // Speak text locally with the outgoing mic silenced, so speakers never leak it (e.g. private messages) into the call
    speak(text, elemId = '') {
        const speech = new SpeechSynthesisUtterance(text);
        speech.rate = 0.9;
        speech.onend = speech.onerror = () => this.onSpeechDone(speech);
        // Strong reference: Chrome may garbage-collect queued utterances and never fire onend
        this.speechUtterances.set(speech, elemId);
        this.setMicSilenced(true);
        this.updateSpeechControls();
        window.speechSynthesis.speak(speech);
    }

    // Stop the text being read and drop what is queued; new messages are still read aloud if enabled
    stopSpeaking() {
        if (!this.speechUtterances.size) return;
        this.speechUtterances.clear();
        window.speechSynthesis.cancel();
        this.setMicSilenced(false);
        this.updateSpeechControls();
    }

    updateSpeechControls() {
        this.getId('chatStopSpeakingButton')?.classList.toggle('hidden', !this.speechUtterances.size);

        const reading = new Set(this.speechUtterances.values());
        document.querySelectorAll('button[id^="msg-speech-"]').forEach((button) => {
            const isReading = reading.has(button.id.replace('msg-speech-', 'message-'));
            if (button.classList.contains('is-reading') === isReading) return;
            button.classList.toggle('is-reading', isReading);
            button.innerHTML = isReading ? icons.speechStop : icons.speech;
            this.setTippy(button.id, isReading ? 'Stop speech' : 'Speech', 'top');
        });
    }

    onSpeechDone(speech) {
        // Already dropped by stopSpeaking()
        if (!this.speechUtterances.delete(speech)) return;
        if (!this.speechUtterances.size) this.setMicSilenced(false);
        this.updateSpeechControls();
    }

    // Local only: peers see no mute state change, the sent track just carries silence
    setMicSilenced(silenced) {
        clearInterval(this.speechWatchdog);
        if (silenced) {
            // onend is unreliable on some browsers; don't leave the mic silenced once the queue is empty
            this.speechWatchdog = setInterval(() => {
                if (window.speechSynthesis.speaking || window.speechSynthesis.pending) return;
                this.speechUtterances.clear();
                this.setMicSilenced(false);
                this.updateSpeechControls();
            }, 1000);
        }
        const producer = this.producers.get(this.producerLabel.get(mediaType.audio));
        if (producer?.track) producer.track.enabled = !silenced && !producer.paused;
    }

    speechElementText(elemId) {
        if ([...this.speechUtterances.values()].includes(elemId)) return this.stopSpeaking();
        const element = this.getId(elemId);
        const text = element ? element.innerText.trim() : '';
        if (!text) return;
        this.speechText(text, elemId);
    }

    speechText(msg, elemId = '') {
        if (VideoAI.active) {
            this.streamingTask(msg);
        } else {
            this.speak(msg, elemId);
        }
    }

    chatToggleBg() {
        this.isChatBgTransparent = !this.isChatBgTransparent;
        const chatContainer = document.querySelector('.chat-container');
        if (this.isChatBgTransparent) {
            document.documentElement.style.setProperty('--msger-bg', 'rgba(0, 0, 0, 0.200)');
            if (chatContainer) {
                chatContainer.style.backdropFilter = 'blur(12px)';
                chatContainer.style.webkitBackdropFilter = 'blur(12px)';
            }
        } else {
            setTheme();
            if (chatContainer) {
                chatContainer.style.backdropFilter = 'none';
                chatContainer.style.webkitBackdropFilter = 'none';
            }
        }
    }

    chatClean() {
        if (this.chatMessages.length === 0) {
            return userLog('info', 'No chat messages to clean', 'top-end');
        }
        Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Clear all chat messages?',
            imageUrl: image.delete,
            ...swalDestructiveOptions(),
            confirmButtonText: 'Clear chat for me',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                function removeAllChildNodes(parentNode) {
                    while (parentNode.firstChild) {
                        parentNode.removeChild(parentNode.firstChild);
                    }
                }
                // Remove child nodes from different message containers
                removeAllChildNodes(chatGPTMessages);
                removeAllChildNodes(deepSeekMessages);
                removeAllChildNodes(chatPublicMessages);
                removeAllChildNodes(chatPrivateMessages);
                this.chatMessages = [];
                this.saveChatHistory();
                this.chatMessageRaw.clear();
                this.waitingMessages.clear();
                this.chatGPTContext = [];
                this.deepSeekContext = [];
                updateChatEmptyNotice();
                this.sound('delete');
            }
        });
    }

    // Off for everyone from the server config, or for the guests from the moderator rules
    canSaveChat() {
        return !!BUTTONS.chat.chatSaveButton && !this.isRuleActive('chat_cant_save');
    }

    updateChatSaveButton() {
        this.getId('chatSaveButton')?.classList.toggle('hidden', !this.canSaveChat());
    }

    chatSave() {
        // The voice command also gets here with the button hidden
        if (!this.canSaveChat()) {
            return userLog('warning', 'Saving the chat is not allowed', 'top-end');
        }
        if (this.chatMessages.length === 0) {
            return userLog('info', 'No chat messages to save', 'top-end');
        }
        const grouped = {
            room: this.room_id,
            public: [],
            chatGPT: [],
            deepSeek: [],
            private: {},
        };
        for (const msg of this.chatMessages) {
            const entry = { time: msg.time, from: msg.from, msg: msg.msg };
            if (msg.edited) entry.edited = true;
            switch (msg.toId) {
                case 'all':
                    grouped.public.push(entry);
                    break;
                case 'ChatGPT':
                    grouped.chatGPT.push(entry);
                    break;
                case 'DeepSeek':
                    grouped.deepSeek.push(entry);
                    break;
                default:
                    const name = msg.toName || msg.toId;
                    if (!grouped.private[name]) grouped.private[name] = [];
                    grouped.private[name].push(entry);
                    break;
            }
        }
        // Remove empty sections
        if (grouped.public.length === 0) delete grouped.public;
        if (grouped.chatGPT.length === 0) delete grouped.chatGPT;
        if (grouped.deepSeek.length === 0) delete grouped.deepSeek;
        if (Object.keys(grouped.private).length === 0) delete grouped.private;
        saveObjToJsonFile(grouped, 'CHAT');
    }

    // ##############################################
    // POOLS
    // ##############################################

    /**
     * Open or close the polls panel
     * @param {object} options
     * @param {boolean} options.isAutomatic opened by a new poll or quiz, not by the user
     */
    togglePoll({ isAutomatic = false } = {}) {
        this.clearAutoUnpinnedPanel('poll');
        pollRoom.classList.toggle('show');
        if (!this.isPollOpen) {
            this.isPollMaximized = this.isMobileDevice; // phones: always full screen
            pollRoom.classList.toggle('is-maximized', this.isPollMaximized);
            pollRoom.style.maxWidth = '600px';
            pollRoom.style.maxHeight = '700px';
            hide(pollMinButton);
            if (!this.isMobileDevice) {
                BUTTONS.poll.pollMaxButton && show(pollMaxButton);
            }
            this.pollCenter();
            if (!this.isRestoringSidePanel) this.sound('open');
        }
        this.isPollOpen = !this.isPollOpen;

        if (this.isPollPinned) this.pollUnpin();

        const isKeptFloating = isAutomatic && this.isWritingInSidePanel();
        if (!this.isMobileDevice && this.isPollOpen && this.canBePinned() && !isKeptFloating) {
            this.pollPin();
        }
        if (!this.isPollOpen) this.releaseSidePanel('poll');
    }

    togglePollPin() {
        this.isPollPinned ? this.pollUnpin() : this.pollPin();
        this.clearAutoUnpinnedPanel('poll');
        if (!this.isPollPinned) this.releaseSidePanel('poll');
        this.sound('click');
    }

    setPollControlState(button, isActive) {
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    }

    pollPin() {
        this.takeSidePanel('poll');
        animateVideoLayout();
        if (!this.isVideoPinned) {
            this.videoMediaContainerPin();
        }
        this.isPollMaximized = false;
        pollRoom.classList.remove('is-maximized');
        hide(pollMinButton);
        BUTTONS.poll.pollMaxButton && show(pollMaxButton);
        this.pollPinned();
        this.isPollPinned = true;
        this.refreshVideoPinLayout();
        this.setPollControlState(pollTogglePin, true);
        resizeVideoMedia();
        pollRoom.style.resize = 'none';
        if (!this.isMobileDevice) this.makeUnDraggable(pollRoom, pollHeader);
    }

    pollUnpin() {
        animateVideoLayout();
        if (!this.isVideoPinned) {
            this.videoMediaContainerUnpin();
        }
        this.isPollMaximized = false;
        pollRoom.classList.remove('is-maximized');
        pollRoom.classList.remove('panel-slide-in');
        pollRoom.style.maxWidth = '600px';
        pollRoom.style.maxHeight = '700px';
        this.pollCenter();
        this.isPollPinned = false;
        this.refreshVideoPinLayout();
        this.setPollControlState(pollTogglePin, false);
        resizeVideoMedia();
        if (!this.isMobileDevice) this.makeDraggable(pollRoom, pollHeader);
    }

    pollPinned() {
        pollRoom.style.position = 'absolute';
        pollRoom.style.top = 0;
        pollRoom.style.right = 0;
        pollRoom.style.left = null;
        pollRoom.style.transform = null;
        pollRoom.style.maxWidth = '25%';
        pollRoom.style.maxHeight = '100%';
        pollRoom.classList.remove('panel-slide-in');
        void pollRoom.offsetWidth;
        pollRoom.classList.add('panel-slide-in');
    }

    pollCenter() {
        pollRoom.style.position = 'fixed';
        pollRoom.style.transform = 'translate(-50%, -50%)';
        pollRoom.style.top = '50%';
        pollRoom.style.left = '50%';
    }

    pollMaximize() {
        this.isPollMaximized = true;
        pollRoom.classList.remove('panel-slide-in');
        pollRoom.classList.add('is-maximized');
        pollRoom.style.maxHeight = '100vh';
        pollRoom.style.maxWidth = '100vw';
        this.pollCenter();
        this.isVideoPinned ? this.refreshVideoPinLayout() : this.videoMediaContainerUnpin();
        hide(pollMaxButton);
        BUTTONS.poll.pollMaxButton && show(pollMinButton);
    }

    pollMinimize() {
        this.isPollMaximized = false;
        pollRoom.classList.remove('is-maximized');
        this.pollCenter();
        hide(pollMinButton);
        BUTTONS.poll.pollMaxButton && show(pollMaxButton);
        if (this.isPollPinned) {
            this.pollPin();
        } else {
            pollRoom.style.maxWidth = '600px';
            pollRoom.style.maxHeight = '700px';
        }
    }

    // ####################################################
    // BREAKOUT ROOMS PIN
    // ####################################################

    toggleBreakoutPin() {
        this.isBreakoutPinned ? this.breakoutUnpin() : this.breakoutPin();
        this.clearAutoUnpinnedPanel('breakout');
        if (!this.isBreakoutPinned) this.releaseSidePanel('breakout');
        this.sound('click');
    }

    setBreakoutControlState(button, isActive) {
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    }

    breakoutPin() {
        this.takeSidePanel('breakout');
        animateVideoLayout();
        if (!this.isVideoPinned) {
            this.videoMediaContainer.style.top = 0;
            this.videoMediaContainer.style.width = '70%';
            this.videoMediaContainer.style.height = '100%';
        }
        this.isBreakoutMaximized = false;
        breakoutPanel.classList.remove('is-maximized');
        hide(breakoutMinButton);
        show(breakoutMaxButton);
        if (!this.isMobileDevice) this.makeUnDraggable(breakoutPanel, breakoutPanelHeader);
        this.breakoutPinned();
        this.isBreakoutPinned = true;
        this.refreshVideoPinLayout();
        this.setBreakoutControlState(breakoutTogglePin, true);
        resizeVideoMedia();
    }

    breakoutUnpin() {
        animateVideoLayout();
        if (!this.isVideoPinned) {
            this.videoMediaContainerUnpin();
        }
        breakoutPanel.classList.remove('panel-slide-in');
        this.breakoutCenter();
        this.isBreakoutPinned = false;
        this.refreshVideoPinLayout();
        this.setBreakoutControlState(breakoutTogglePin, false);
        resizeVideoMedia();
        if (!this.isMobileDevice) this.makeDraggable(breakoutPanel, breakoutPanelHeader);
    }

    breakoutMaximize() {
        if (this.isBreakoutPinned) this.breakoutUnpin();
        this.isBreakoutMaximized = true;
        breakoutPanel.classList.remove('panel-slide-in');
        breakoutPanel.classList.add('is-maximized');
        breakoutPanel.style.position = 'fixed';
        breakoutPanel.style.inset = '';
        breakoutPanel.style.top = '50%';
        breakoutPanel.style.right = '';
        breakoutPanel.style.left = '50%';
        breakoutPanel.style.transform = 'translate(-50%, -50%)';
        breakoutPanel.style.width = '100%';
        breakoutPanel.style.height = '100%';
        breakoutPanel.style.maxWidth = '100%';
        breakoutPanel.style.maxHeight = '100%';
        breakoutPanel.style.borderRadius = '0';
        hide(breakoutMaxButton);
        show(breakoutMinButton);
        if (!this.isMobileDevice) this.makeUnDraggable(breakoutPanel, breakoutPanelHeader);
    }

    breakoutMinimize() {
        this.isBreakoutMaximized = false;
        breakoutPanel.classList.remove('is-maximized');
        breakoutPanel.style.inset = '';
        hide(breakoutMinButton);
        show(breakoutMaxButton);
        this.breakoutCenter();
        if (!this.isMobileDevice) this.makeDraggable(breakoutPanel, breakoutPanelHeader);
    }

    getBreakoutPanelLayoutElements() {
        const body = breakoutPanel.querySelector('.breakout-panel-body');
        const sections = breakoutPanel.querySelectorAll('.breakout-section');

        return {
            body,
            roomsSection: sections[0],
            participantsSection: sections[1],
            roomsList: breakoutPanel.querySelector('.breakout-rooms-list'),
            participantsList: breakoutPanel.querySelector('.breakout-participants-list'),
        };
    }

    breakoutPinned() {
        const { body, roomsSection, participantsSection, roomsList, participantsList } =
            this.getBreakoutPanelLayoutElements();

        breakoutPanel.style.position = 'absolute';
        breakoutPanel.style.top = '0';
        breakoutPanel.style.right = '0';
        breakoutPanel.style.left = 'auto';
        breakoutPanel.style.transform = null;
        breakoutPanel.style.width = '30%';
        breakoutPanel.style.height = '100%';
        breakoutPanel.style.maxWidth = '30%';
        breakoutPanel.style.maxHeight = '100%';
        breakoutPanel.style.borderRadius = '14px 0 0 14px';

        if (body) {
            body.style.maxHeight = 'calc(100vh - 55px)';
            body.style.height = 'calc(100vh - 55px)';
            body.style.display = 'grid';
            body.style.flex = '1 1 auto';
            body.style.gridTemplateRows = 'auto minmax(0, 1fr) auto minmax(0, 1fr)';
            body.style.gap = '0';
            body.style.minHeight = '0';
            body.style.overflowY = 'hidden';
            body.style.overscrollBehavior = 'contain';
            body.style.scrollbarGutter = '';
        }
        if (roomsSection) {
            roomsSection.style.display = 'flex';
            roomsSection.style.flexDirection = 'column';
            roomsSection.style.minHeight = '0';
            roomsSection.style.overflow = 'hidden';
        }
        if (roomsList) {
            roomsList.style.flex = '1 1 auto';
            roomsList.style.minHeight = '0';
            roomsList.style.maxHeight = 'none';
            roomsList.style.overflowY = 'auto';
            roomsList.style.scrollbarGutter = '';
        }
        if (participantsSection) {
            participantsSection.style.display = 'flex';
            participantsSection.style.flexDirection = 'column';
            participantsSection.style.minHeight = '0';
            participantsSection.style.overflow = 'hidden';
            participantsSection.style.flex = '1 1 auto';
            participantsSection.style.alignSelf = 'stretch';
        }
        if (participantsList) {
            participantsList.style.maxHeight = 'none';
            participantsList.style.flex = '1 1 auto';
            participantsList.style.minHeight = '0';
            participantsList.style.overflowY = 'auto';
            participantsList.style.scrollbarGutter = '';
        }
        breakoutPanel.classList.remove('panel-slide-in');
        void breakoutPanel.offsetWidth;
        breakoutPanel.classList.add('panel-slide-in');
    }

    breakoutCenter() {
        const { body, roomsSection, participantsSection, roomsList, participantsList } =
            this.getBreakoutPanelLayoutElements();

        breakoutPanel.style.position = 'fixed';
        breakoutPanel.style.inset = '';
        breakoutPanel.style.transform = 'translate(-50%, -50%)';
        breakoutPanel.style.top = '50%';
        breakoutPanel.style.left = '50%';
        breakoutPanel.style.right = '';
        breakoutPanel.style.width = '420px';
        breakoutPanel.style.height = '';
        breakoutPanel.style.maxWidth = '95vw';
        breakoutPanel.style.maxHeight = '85vh';
        breakoutPanel.style.borderRadius = '16px';

        if (body) {
            body.style.maxHeight = 'calc(85vh - 55px)';
            body.style.height = '';
            body.style.display = '';
            body.style.flex = '';
            body.style.gridTemplateRows = '';
            body.style.gap = '';
            body.style.minHeight = '';
            body.style.overflowY = '';
            body.style.overscrollBehavior = '';
            body.style.scrollbarGutter = '';
        }
        if (roomsSection) {
            roomsSection.style.display = '';
            roomsSection.style.flexDirection = '';
            roomsSection.style.minHeight = '';
            roomsSection.style.overflow = '';
        }
        if (roomsList) {
            roomsList.style.flex = '';
            roomsList.style.minHeight = '';
            roomsList.style.maxHeight = '';
            roomsList.style.overflowY = '';
            roomsList.style.scrollbarGutter = '';
        }
        if (participantsSection) {
            participantsSection.style.display = '';
            participantsSection.style.flexDirection = '';
            participantsSection.style.minHeight = '';
            participantsSection.style.overflow = '';
            participantsSection.style.flex = '';
            participantsSection.style.alignSelf = '';
        }
        if (participantsList) {
            participantsList.style.maxHeight = '';
            participantsList.style.flex = '';
            participantsList.style.minHeight = '';
            participantsList.style.overflowY = '';
            participantsList.style.scrollbarGutter = '';
        }
    }

    pollsUpdate(polls) {
        this.pollsCount = polls.length;

        if (!this.isPollOpen) {
            this.togglePoll({ isAutomatic: true });
            this.setPollTab('polls');
        }

        pollsContainer.innerHTML = '';
        polls.forEach((poll, index) => {
            const pollDiv = document.createElement('div');
            pollDiv.className = 'poll';

            const question = document.createElement('p');
            question.className = 'poll-question';
            question.textContent = poll.question;
            pollDiv.appendChild(question);

            const options = document.createElement('div');
            options.className = 'options';

            poll.options.forEach((option, optionIndex) => {
                const optionDiv = document.createElement('div');
                optionDiv.className = 'poll-option-row';
                const input = document.createElement('input');
                input.type = 'radio';
                input.name = `poll${index}`;
                input.value = option;
                input.id = `poll-${index}-option-${optionIndex}`;
                if (this.pollSelectedOptions[index] === option) {
                    input.checked = true;
                }

                input.addEventListener('change', () => {
                    this.pollSelectedOptions[index] = option;
                    this.socket.emit('vote', { pollIndex: index, option });
                });

                const label = document.createElement('label');
                label.textContent = option;
                label.htmlFor = input.id;

                optionDiv.appendChild(input);
                optionDiv.appendChild(label);
                options.appendChild(optionDiv);
            });
            pollDiv.appendChild(options);

            // Only the presenters
            // if (isPresenter) {
            const pollButtonsDiv = document.createElement('div');
            pollButtonsDiv.className = 'poll-card-actions';

            // Toggle voters button
            const toggleButton = document.createElement('button');
            const toggleButtonIcon = document.createElement('i');
            toggleButtonIcon.className = 'fas fa-users';
            // Append the icon to the button
            toggleButton.insertBefore(toggleButtonIcon, toggleButton.firstChild);
            toggleButton.addEventListener('click', () => {
                votersList.style.display === 'none'
                    ? (votersList.style.display = 'block')
                    : (votersList.style.display = 'none');
            });
            toggleButton.type = 'button';
            toggleButton.id = `toggleVoters-${index}`;
            toggleButton.className = 'poll-card-action';
            toggleButton.setAttribute('aria-label', 'Toggle voters');
            pollButtonsDiv.appendChild(toggleButton);

            // Edit poll button using swal
            const editPollButton = document.createElement('button');
            const editPollButtonIcon = document.createElement('i');
            editPollButtonIcon.className = 'fas fa-pen-to-square';
            editPollButton.type = 'button';
            editPollButton.id = `editPoll-${index}`;
            editPollButton.className = 'poll-card-action';
            editPollButton.setAttribute('aria-label', 'Edit poll');
            editPollButton.insertBefore(editPollButtonIcon, editPollButton.firstChild);
            editPollButton.addEventListener('click', () => {
                Swal.fire({
                    allowOutsideClick: false,
                    allowEscapeKey: false,
                    background: swalBackground,
                    title: 'Edit Poll',
                    html: this.createPollInputs(poll),
                    focusConfirm: false,
                    showCancelButton: true,
                    confirmButtonText: 'Save',
                    cancelButtonText: 'Cancel',
                    preConfirm: () => {
                        const newQuestion = document.getElementById('swal-input-question').value;
                        const newOptions = this.getPollOptions(poll.options.length);
                        this.socket.emit('editPoll', {
                            index,
                            question: newQuestion,
                            options: newOptions,
                            peer_name: this.peer_name,
                            peer_uuid: this.peer_uuid,
                        });
                    },
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                });
            });
            pollButtonsDiv.appendChild(editPollButton);

            // Delete poll button
            const deletePollButton = document.createElement('button');
            const deletePollButtonIcon = document.createElement('i');
            deletePollButtonIcon.className = 'fas fa-trash';
            deletePollButton.type = 'button';
            deletePollButton.id = `delPoll-${index}`;
            deletePollButton.className = 'poll-card-action poll-card-action-danger';
            deletePollButton.setAttribute('aria-label', 'Delete poll');
            deletePollButton.insertBefore(deletePollButtonIcon, deletePollButton.firstChild);
            deletePollButton.addEventListener('click', () => {
                // confirm before delete poll
                Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    title: 'Delete this poll?',
                    imageUrl: image.delete,
                    ...swalDestructiveOptions(),
                    confirmButtonText: 'Delete poll',
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                }).then((result) => {
                    if (result.isConfirmed) {
                        this.socket.emit('deletePoll', { index, peer_name: this.peer_name, peer_uuid: this.peer_uuid });
                    }
                });
            });
            pollButtonsDiv.appendChild(deletePollButton);

            const pollFooter = document.createElement('div');
            pollFooter.className = 'poll-card-footer';

            // Add thematic break
            const hr = document.createElement('hr');
            pollFooter.appendChild(hr);

            // Append buttons to poll
            pollFooter.appendChild(pollButtonsDiv);
            pollDiv.appendChild(pollFooter);

            // Create voter lists
            const votersList = document.createElement('ul');
            votersList.className = 'poll-voters-list';
            votersList.style.display = 'none';
            for (const [user, vote] of Object.entries(poll.voters)) {
                const voter = document.createElement('li');
                voter.textContent = `${user}: ${vote}`;
                votersList.appendChild(voter);
            }
            pollDiv.appendChild(votersList);
            // }

            pollsContainer.appendChild(pollDiv);

            setTippy(toggleButton.id, 'Toggle voters', 'top');
            setTippy(deletePollButton.id, 'Delete poll', 'top');
            setTippy(editPollButton.id, 'Edit poll', 'top');
        });
    }

    // ####################################################
    // ROOM QUIZZES (Quiz tab of the polls panel)
    // ####################################################

    /**
     * The server keeps the questions, the correct answers and the scores, and only sends to the
     * participants what was revealed: this client sends intents and renders the state it gets.
     */
    initQuizzes() {
        if (this.roomQuizzes || typeof RoomQuizzes === 'undefined') return;
        const el = (id) => document.getElementById(id);
        this.roomQuizzes = new RoomQuizzes({
            elements: {
                list: el('quizList'),
                empty: el('quizEmpty'),
                form: el('quizForm'),
                title: el('quizTitle'),
                modeStep: el('quizModeStep'),
                modeAll: el('quizModeAll'),
                anonymous: el('quizAnonymous'),
                questions: el('quizQuestions'),
                addQuestionBtn: el('quizAddQuestionBtn'),
                cancelBtn: el('quizCancelBtn'),
                count: el('quizCount'),
                loadBtn: el('quizLoadBtn'),
                saveBtn: el('quizSaveBtn'),
                fileInput: el('quizFileInput'),
            },
            send: (action, data) => this.socket.emit('quiz', { action, ...data }),
            getMyPeerId: () => this.peer_id,
            onQuizEvent: (quiz, event, isMine) => this.handleQuizEvent(quiz, event, isMine),
            onError: (message) => this.userLog('warning', message, 'top-end'),
            onLoaded: () => this.userLog('success', 'Quiz loaded: review it, then create it', 'top-end', 4000),
            confirmDelete: () => this.confirmDeleteQuiz(),
            download: (blob, fileName) => this.saveBlobToFile(blob, fileName),
            // Same picture as the video tile: custom avatar, else the Gravatar of an e-mail name, else initials
            resolveAvatar: (name, avatarUrl) => {
                if (avatarUrl && this.isValidAvatarURL(avatarUrl)) return avatarUrl;
                return cfg.useAvatarSvg && this.isValidEmail(name) ? this.genGravatar(name, 64) : null;
            },
        });
    }

    newQuiz() {
        if (this._moderator.polls_cant_create && !isPresenter) {
            return this.userLog(
                'warning',
                'The moderator does not allow non-presenters to create quizzes',
                'top-end',
                6000
            );
        }
        this.roomQuizzes?.showForm();
    }

    /**
     * Switch the polls panel between the polls and the quizzes
     * @param {string} tab 'polls' | 'quiz'
     */
    setPollTab(tab) {
        this.pollActiveTab = tab === 'quiz' ? 'quiz' : 'polls';
        const isQuiz = this.pollActiveTab === 'quiz';
        const pollTabPolls = document.getElementById('pollTabPolls');
        const pollTabQuiz = document.getElementById('pollTabQuiz');
        const pollPanePolls = document.getElementById('pollPanePolls');
        const pollPaneQuiz = document.getElementById('pollPaneQuiz');
        if (!pollTabPolls || !pollTabQuiz || !pollPanePolls || !pollPaneQuiz) return;
        pollTabPolls.classList.toggle('active', !isQuiz);
        pollTabQuiz.classList.toggle('active', isQuiz);
        pollTabPolls.setAttribute('aria-selected', String(!isQuiz));
        pollTabQuiz.setAttribute('aria-selected', String(isQuiz));
        pollTabPolls.tabIndex = isQuiz ? -1 : 0;
        pollTabQuiz.tabIndex = isQuiz ? 0 : -1;
        pollPanePolls.classList.toggle('hidden', isQuiz);
        pollPaneQuiz.classList.toggle('hidden', !isQuiz);
        // Saves the poll results: the quizzes have their own download on each card
        pollSaveButton.classList.toggle('hidden', isQuiz || !BUTTONS.poll.pollSaveButton);
    }

    /**
     * Open the polls panel on a tab
     * @param {string} tab 'polls' | 'quiz'
     */
    showPollPanel(tab) {
        // togglePoll plays the open sound
        this.isPollOpen ? this.sound('message') : this.togglePoll({ isAutomatic: true });
        this.setPollTab(tab);
    }

    /**
     * A quiz moved on: bring it to the participants' attention
     * @param {object} quiz public quiz
     * @param {string} event 'created' | 'start' | 'reveal' | 'next' | 'finish'
     * @param {boolean} isMine action performed by me
     */
    handleQuizEvent(quiz, event, isMine) {
        if (isMine) return;
        switch (event) {
            case 'start':
                this.showPollPanel('quiz');
                this.userLog(
                    'info',
                    (window.i18n?.t('{name} started a quiz', 'toasts') || '{name} started a quiz').replace(
                        '{name}',
                        quiz.creator_name
                    ),
                    'top-end',
                    4000
                );
                break;
            case 'next':
            case 'finish':
                this.showPollPanel('quiz');
                break;
            case 'reveal':
                this.sound('message');
                break;
            default:
                break;
        }
    }

    /**
     * Confirm the deletion of a quiz for everyone
     * @returns {Promise<boolean>} confirmed
     */
    confirmDeleteQuiz() {
        return Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Delete quiz',
            text: 'Are you sure you want to delete this quiz for everyone?',
            imageUrl: image.delete,
            ...swalDestructiveOptions(),
            confirmButtonText: 'Delete quiz',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) this.sound('delete');
            return result.isConfirmed;
        });
    }

    pollCreateNewForm(e) {
        e.preventDefault();

        if (this._moderator.polls_cant_create && !isPresenter) {
            return userLog(
                'warning',
                'The moderator does not allow non-presenters to create or edit polls',
                'top-end',
                6000
            );
        }

        const question = e.target.question.value;
        const optionInputs = document.querySelectorAll('.option-input');
        const options = Array.from(optionInputs).map((input) => input.value.trim());

        if (this.pollsCount >= POLL_LIMITS.MAX_POLLS_PER_ROOM) {
            return userLog('warning', 'The maximum number of polls has been reached', 'top-end', 6000);
        }

        this.socket.emit('createPoll', { question, options });

        e.target.reset();
        optionsContainer.innerHTML = '';
        optionsContainer.appendChild(this.createPollOptionInput(1));
        optionsContainer.appendChild(this.createPollOptionInput(2));
    }

    pollAddOptions() {
        const optionIndex = document.querySelectorAll('.option-input').length + 1;
        if (optionIndex > POLL_LIMITS.MAX_OPTIONS) return;
        optionsContainer.appendChild(this.createPollOptionInput(optionIndex));
    }

    createPollOptionInput(optionIndex) {
        const optionInput = document.createElement('input');
        optionInput.type = 'text';
        optionInput.name = 'option';
        optionInput.className = 'option-input';
        optionInput.placeholder = `Option ${optionIndex}`;
        optionInput.maxLength = POLL_LIMITS.MAX_OPTION_LENGTH;
        optionInput.required = true;
        return optionInput;
    }

    pollDeleteOptions() {
        const optionInputs = document.querySelectorAll('.option-input');
        if (optionInputs.length > 2) {
            optionsContainer.removeChild(optionInputs[optionInputs.length - 1]);
        }
    }

    createPollInputs(poll) {
        const safeQuestion = this.sanitizeHtml(String(poll.question ?? ''));
        const questionInput = `<input id="swal-input-question" class="swal2-input" maxlength="${POLL_LIMITS.MAX_QUESTION_LENGTH}" value="${safeQuestion}">`;
        const optionsInputs = poll.options
            .map((option, i) => {
                const safeOption = this.sanitizeHtml(String(option ?? ''));
                return `<input id="swal-input-option${i}" class="swal2-input" maxlength="${POLL_LIMITS.MAX_OPTION_LENGTH}" value="${safeOption}">`;
            })
            .join('');
        return questionInput + optionsInputs;
    }

    getPollOptions(optionCount) {
        const options = [];
        for (let i = 0; i < optionCount; i++) {
            options.push(document.getElementById(`swal-input-option${i}`).value);
        }
        return options;
    }

    pollSaveResults() {
        const polls = document.querySelectorAll('.poll');
        const results = [];

        polls.forEach((poll, index) => {
            const question = poll.querySelector('.poll-question').textContent;
            const options = poll.querySelectorAll('.options div label');

            const optionsText = Array.from(options).reduce((acc, option, index) => {
                acc[index + 1] = option.textContent.trim();
                return acc;
            }, {});

            const votersList = poll.querySelector('ul');
            const voters = Array.from(votersList.querySelectorAll('li')).reduce((acc, li) => {
                const [name, vote] = li.textContent.split(':').map((item) => item.trim());
                acc[name] = vote;
                return acc;
            }, {});

            results.push({
                Poll: `${index + 1}`,
                question: question,
                options: optionsText,
                voters: voters,
            });
        });

        results.length > 0
            ? saveObjToJsonFile(results, 'Poll')
            : this.userLog('info', 'No polling data available to save', 'top-end');
    }

    getPollFileName() {
        const dateTime = getDataTimeStringFormat();
        const roomName = this.room_id.trim();
        return `Poll_${roomName}_${dateTime}.txt`;
    }

    // ####################################################
    // EDITOR
    // ####################################################

    toggleEditor() {
        if (this.isEditorOpen) {
            if (this.isEditorPinned) {
                // Closing is not a layout choice: bring the selected participant view back instead of grid
                this.isApplyingParticipantViewMode = true;
                try {
                    this.editorUnpin();
                } finally {
                    this.isApplyingParticipantViewMode = false;
                }
                this.scheduleParticipantViewRestore();
            }
        } else {
            this.editorCenter();
            this.sound('open');
        }
        editorRoom.classList.toggle('show');
        this.isEditorOpen = !this.isEditorOpen;
        this.isEditorKeptClosed = false;

        if (!this.isEditorOpen) return this.releaseStagePanel(editorRoom);
        // Desktop opens the editor pinned (videos stay visible beside it), unless that would push away what is
        // being presented; phones keep the floating popup
        if (!this.isMobileDevice && !this.isPresentationPinned()) this.editorPin();
    }

    toggleLockUnlockEditor() {
        this.isEditorLocked = !this.isEditorLocked;

        const btnToShow = this.isEditorLocked ? editorLockBtn : editorUnlockBtn;
        const btnToHide = this.isEditorLocked ? editorUnlockBtn : editorLockBtn;
        const action = this.isEditorLocked ? 'lock' : 'unlock';

        show(btnToShow);
        hide(btnToHide);
        this.setEditorControlState(editorLockBtn, this.isEditorLocked);

        this.editorSendAction(action);

        if (this.isEditorLocked) {
            userLog('info', 'The Editor is locked. \n The participants cannot interact with it.', 'top-right');
            sound('locked');
        }
    }

    editorCenter() {
        editorRoom.style.position = 'fixed';
        editorRoom.style.transform = 'translate(-50%, -50%)';
        editorRoom.style.top = '50%';
        editorRoom.style.left = '50%';
    }

    setEditorControlState(button, isActive) {
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
    }

    toggleEditorPin() {
        if (!this.isPinSoundMuted) this.sound('click');
        this.isEditorPinned ? this.editorUnpin() : this.editorPin();
    }

    editorPin() {
        editorRoom.classList.remove('stage-parked');
        this.moveEditor(() => {
            this.editorHome = { parent: editorRoom.parentNode, next: editorRoom.nextSibling };
            this.pinStagePanel(editorRoom, () => this.restoreEditorHome());
            this.isEditorPinned = true;
            editorRoom.classList.add('editor-pinned');
        });
        this.setEditorControlState(this.getId('editorRoom__pin'), true);
        handleAspectRatio();
    }

    editorUnpin() {
        this.restoreEditorHome();
        this.unpinStagePanel();
    }

    // Back to a floating popup, still open
    restoreEditorHome() {
        if (!this.isEditorPinned) return;
        this.isEditorPinned = false;
        this.moveEditor(() => {
            editorRoom.classList.remove('editor-pinned');
            this.editorHome.parent.insertBefore(editorRoom, this.editorHome.next);
            this.editorCenter();
        });
        this.editorHome = null;
        this.setEditorControlState(this.getId('editorRoom__pin'), false);
    }

    // Moving it in the page, the browser drops its scroll position and the caret of who is typing
    moveEditor(move) {
        const { root } = quill;
        const { scrollTop } = root;
        const isTyping = root.contains(document.activeElement);
        move();
        if (isTyping) quill.focus();
        root.scrollTop = scrollTop;
    }

    // Open and not hidden behind the whiteboard
    isEditorVisible() {
        return this.isEditorOpen && this.parkedStagePanel !== editorRoom;
    }

    editorUpdate() {
        if (this.isEditorPrivate) return;
        if ((this.isEditorOpen || this.isEditorKeptClosed) && (!isRulesActive || isPresenter)) {
            console.log('IsPresenter: update editor content to the participants in the room');
            const content = quill.getContents(); // Get content in Delta format
            this.socket.emit('editorUpdate', content);
            const action = this.isEditorLocked ? 'lock' : 'unlock';
            this.editorSendAction(action);
        }
    }

    handleEditorUpdateData(data) {
        if (this.isEditorPrivate) {
            // In private mode: keep collab buffer up to date but do NOT touch the visible editor
            this.collabEditorDelta = data;
            return;
        }
        this.editorOpen();
        quill.setContents(data);
    }

    handleEditorData(data) {
        if (this.isEditorPrivate) {
            // In private mode: compose incoming delta into the cached collab buffer
            try {
                const Delta = Quill.import('delta');
                const base = new Delta(this.collabEditorDelta || { ops: [] });
                this.collabEditorDelta = base.compose(new Delta(data));
            } catch (e) {
                console.warn('handleEditorData (private) compose failed', e);
            }
            return;
        }
        this.editorOpen();
        quill.updateContents(data);
    }

    // Someone writes: show the editor, unless it would hide the whiteboard of who is drawing.
    // The text is applied anyway and shows when the editor opens
    editorOpen() {
        if (this.isEditorOpen) return;
        if (isWhiteboardVisible()) {
            this.isEditorKeptClosed = true;
            return;
        }
        this.sound('open');
        this.toggleEditor();
    }

    handleEditorActionsData(data) {
        const { peer_name, action } = data;
        switch (action) {
            case 'open':
                if (this.isEditorOpen) return;
                this.toggleEditor();
                this.userLog('info', `${icons.editor} ${peer_name} open editor`, 'top-end', 6000);
                break;
            case 'close':
                this.isEditorKeptClosed = false;
                if (!this.isEditorOpen) return;
                this.toggleEditor();
                this.userLog('info', `${icons.editor} ${peer_name} close editor`, 'top-end', 6000);
                break;
            case 'clean':
                if (this.isEditorPrivate) {
                    // Don't wipe private notes when others clean the collaborative editor
                    this.collabEditorDelta = null;
                    this.userLog('info', `${icons.editor} ${peer_name} cleared editor`, 'top-end', 6000);
                    break;
                }
                quill.setText('');
                this.userLog('info', `${icons.editor} ${peer_name} cleared editor`, 'top-end', 6000);
                break;
            case 'lock':
                if (this.isEditorPrivate) {
                    this.isEditorLocked = true;
                    this.userLog('info', `${icons.editor} ${peer_name} locked the editor`, 'top-end', 6000);
                    break;
                }
                this.isEditorLocked = true;
                quill.enable(false);
                this.userLog('info', `${icons.editor} ${peer_name} locked the editor`, 'top-end', 6000);
                break;
            case 'unlock':
                if (this.isEditorPrivate) {
                    this.isEditorLocked = false;
                    this.userLog('info', `${icons.editor} ${peer_name} unlocked the editor`, 'top-end', 6000);
                    break;
                }
                this.isEditorLocked = false;
                this.updateEditorAccess();
                this.userLog('info', `${icons.editor} ${peer_name} unlocked the editor`, 'top-end', 6000);
                break;
            default:
                break;
        }
    }

    editorIsLocked() {
        return this.isEditorLocked || this.isGuestFeatureOff('editor');
    }

    // Private notes stay editable: they are not shared
    updateEditorAccess() {
        if (!quill) return;
        const isReadOnly = this.isGuestFeatureOff('editor') || (this.isEditorLocked && !isPresenter);
        quill.enable(this.isEditorPrivate || !isReadOnly);
    }

    // ####################################################
    // EDITOR PRIVATE NOTE MODE (local-only, never broadcasted, never persisted)
    // Notes live only in memory for the current session. The user is
    // prompted to Save or Discard when switching back to collaborative mode.
    // ####################################################

    // No-op kept for backward compatibility with existing callers (e.g. quill 'text-change').
    persistPrivateEditor() {
        /* intentionally empty: private notes are not persisted */
    }

    async toggleEditorPrivate() {
        if (this.isEditorPrivate) {
            await this._promptExitEditorPrivateMode();
            return;
        }

        // Entering private mode -> cache collab buffer, start with an empty private buffer
        this.collabEditorDelta = quill.getContents();
        this.isEditorPrivate = true;
        quill.setContents({ ops: [] });
        quill.history.clear(); // or undo would bring the shared text into the private note
        this.updateEditorSaveTools();
        quill.enable(true); // always editable in private mode
        show(editorPrivateBtn);
        hide(editorCollabBtn);
        editorRoom.classList.add('editor-private-mode');
        this.setEditorControlState(editorCollabBtn, false);
        this.setEditorControlState(editorPrivateBtn, true);
        this.userLog(
            'info',
            `${icons.editor} Private Note mode: your edits are NOT shared and NOT saved`,
            'top-end',
            6000
        );
        this.sound('click');
    }

    async _promptExitEditorPrivateMode() {
        // If the buffer is empty there is nothing to lose, exit silently.
        if (quill.getText().trim().length === 0) {
            this._exitEditorPrivateMode();
            return;
        }

        const result = await Swal.fire({
            background: swalBackground,
            position: 'center',
            imageUrl: image.editor || image.delete,
            title: 'Exit Private Note mode?',
            text: 'Your private note will be lost unless you save it to a file.',
            showDenyButton: true,
            showCancelButton: true,
            confirmButtonText: 'Save as Text',
            denyButtonText: 'Save as HTML',
            cancelButtonText: 'Discard',
            customClass: { cancelButton: 'swal-destructive' },
            allowOutsideClick: false,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });

        if (result.isConfirmed) {
            this.saveEditorAsText();
            this._exitEditorPrivateMode();
        } else if (result.isDenied) {
            this.saveEditorAsHtml();
            this._exitEditorPrivateMode();
        } else if (result.dismiss === Swal.DismissReason.cancel) {
            // User chose Discard
            this._exitEditorPrivateMode();
        }
        // Any other dismissal: stay in private mode (no-op)
    }

    _exitEditorPrivateMode() {
        this.isEditorPrivate = false;
        quill.setContents(this.collabEditorDelta || { ops: [] });
        quill.history.clear(); // or undo would send the private note to everyone
        this.updateEditorSaveTools();
        // Re-apply presenter lock state if any
        this.updateEditorAccess();
        show(editorCollabBtn);
        hide(editorPrivateBtn);
        editorRoom.classList.remove('editor-private-mode');
        this.setEditorControlState(editorCollabBtn, false);
        this.setEditorControlState(editorPrivateBtn, false);
        this.userLog('info', `${icons.editor} Collaborative editor restored`, 'top-end', 4000);
        this.sound('click');
    }

    editorUndo() {
        quill.history.undo();
    }

    editorRedo() {
        quill.history.redo();
    }

    // Moderator "editor_cant_save": only presenters can save or copy the shared text.
    // Private notes belong to who writes them, so they are never blocked
    isEditorSaveBlocked() {
        return !this.isEditorPrivate && this.isRuleActive('editor_cant_save');
    }

    warnEditorSaveBlocked() {
        userLog('warning', 'Saving and copying the shared editor is not allowed', 'top-end');
    }

    updateEditorSaveTools() {
        const isBlocked = this.isEditorSaveBlocked();
        for (const id of ['editorCopyBtn', 'editorSaveBtn']) {
            document
                .querySelectorAll(`#${id}, [data-panel-action-target="${id}"]`)
                .forEach((button) => button.classList.toggle('hidden', isBlocked));
        }
    }

    // Keyboard, context menu and drag. A page-wide selection can include the editor from outside of it
    handleEditorCopyEvent(e) {
        if (!this.isEditorOpen || !this.isEditorSaveBlocked()) return;
        // Dragged text has a text node as target: anything else (files, panels) ignores the selection
        const usesSelection = e.type !== 'dragstart' || e.target.nodeType === e.target.TEXT_NODE;
        const selection = window.getSelection();
        const isInEditor =
            quill.root.contains(e.target) ||
            (usesSelection && selection?.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(quill.root));
        if (!isInEditor) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.warnEditorSaveBlocked();
    }

    editorCopy() {
        if (this.isEditorSaveBlocked()) return this.warnEditorSaveBlocked();
        const content = quill.getText();
        if (content.trim().length === 0) {
            return this.userLog('info', 'Nothing to copy', 'top-end');
        }
        copyToClipboard(content, false);
    }

    editorClean() {
        if (!isPresenter && this.editorIsLocked() && !this.isEditorPrivate) {
            userLog('info', 'The Editor is locked. \n You cannot interact with it.', 'top-right');
            return;
        }
        const content = quill.getText();
        if (content.trim().length === 0) {
            return this.userLog('info', 'Nothing to clear', 'top-end');
        }
        Swal.fire({
            background: swalBackground,
            position: 'center',
            title: this.isEditorPrivate ? 'Clear your private note?' : 'Clear the editor content?',
            imageUrl: image.delete,
            ...swalDestructiveOptions(),
            confirmButtonText: 'Clear editor',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                quill.setText('');
                if (!this.isEditorPrivate) {
                    this.editorSendAction('clean');
                }
                this.sound('delete');
            }
        });
    }

    editorSave() {
        if (this.isEditorSaveBlocked()) return this.warnEditorSaveBlocked();
        Swal.fire({
            background: swalBackground,
            position: 'center',
            imageUrl: image.save,
            title: 'Editor save options',
            showDenyButton: true,
            showCancelButton: true,
            confirmButtonText: 'Save as Text',
            denyButtonText: 'Save as HTML',
            cancelButtonText: `Cancel`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            this.handleEditorSaveResult(result);
        });
    }

    handleEditorSaveResult(result) {
        // The rule can be turned on while the save options are open
        if (this.isEditorSaveBlocked()) {
            if (result.isConfirmed || result.isDenied) this.warnEditorSaveBlocked();
            return;
        }
        if (result.isConfirmed) {
            this.saveEditorAsText();
        } else if (result.isDenied) {
            this.saveEditorAsHtml();
        }
    }

    saveEditorAsText() {
        const content = quill.getText().trim();
        if (content.length === 0) {
            return this.userLog('info', 'No data to save!', 'top-end');
        }
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const fileName = this.generateFileName('editor.txt');
        this.saveBlobToFile(blob, fileName);
        this.sound('download');
    }

    saveEditorAsHtml() {
        const content = quill.root.innerHTML.trim();
        if (content === '<p><br></p>') {
            return this.userLog('info', 'No data to save!', 'top-end');
        }
        const fileName = this.generateFileName('editor.html');
        this.saveAsHtml(content, fileName);
        this.sound('download');
    }

    generateFileName(extension) {
        return `Room_${this.room_id}_${getDataTimeString()}_${extension}`;
    }

    saveAsHtml(content, file) {
        const blob = new Blob([content], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        }, 100);
    }

    editorSendAction(action) {
        this.socket.emit('editorActions', { peer_name: this.peer_name, action: action });
    }

    // ####################################################
    // RECORDING
    // ####################################################

    popupRecordingOnLeaveRoom() {
        return Swal.fire({
            background: swalBackground,
            position: 'center',
            imageUrl: image.recording,
            title: 'Saving recording',
            html: renderRoomTemplate('popupRecordingOnLeaveRoomTemplate'),
            showConfirmButton: false,
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => Swal.showLoading(),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
    }

    showRecServerSideAdvice() {
        Swal.fire({
            background: swalBackground,
            position: 'center',
            imageUrl: image.recording,
            title: 'Server Sync Recording Enabled',
            html: renderRoomTemplate('popupRecordingServerAdviceTemplate'),
            showDenyButton: true,
            confirmButtonText: 'OK',
            denyButtonText: 'Switch Off',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isDenied) {
                switchServerRecording.checked = false;
            }
        });
    }

    toggleVideoAudioTabs(disabled = false) {
        tabAudioDevicesBtn.disabled = disabled;
        tabVideoDevicesBtn.disabled = disabled;
    }

    handleRecordingError(error, popupLog = true) {
        this.toggleVideoAudioTabs(false);
        console.error('Recording error', error);
        if (popupLog) this.userLog('error', error, 'top-end', 6000);
    }

    getSupportedMimeTypes() {
        const possibleTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4'];
        console.log('POSSIBLE CODECS', possibleTypes);
        return possibleTypes.filter((mimeType) => {
            return MediaRecorder.isTypeSupported(mimeType);
        });
    }

    startRecording() {
        if (this.recording?.recServerSide) return this.requestServerRecording('start');
        if (
            this._recordingSave?.pending ||
            this._forcedExitPending ||
            this.hasActiveRecorder() ||
            (typeof isLeavingRoom !== 'undefined' && isLeavingRoom) ||
            (typeof isExiting !== 'undefined' && isExiting)
        ) {
            this.userLog('warning', 'Please wait while your recording is saved.', 'top-end', 6000);
            return;
        }
        recordedBlobs = [];

        // Toggle Video/Audio tabs
        this.toggleVideoAudioTabs(true);

        // Get supported MIME types and set options
        const supportedMimeTypes = this.getSupportedMimeTypes();
        console.log('MediaRecorder supported options', supportedMimeTypes);
        const options = { mimeType: supportedMimeTypes[0] };

        recCodecs = supportedMimeTypes[0];

        try {
            this.audioRecorder = new MixedAudioRecorder();
            const audioStreams = this.getAudioStreamFromAudioElements();
            console.log('Audio streams tracks --->', audioStreams.getTracks());

            const audioMixerStreams = this.audioRecorder.getMixedAudioStream(
                audioStreams
                    .getTracks()
                    .filter((track) => track.kind === 'audio')
                    .map((track) => new MediaStream([track]))
            );

            const audioMixerTracks = audioMixerStreams.getTracks();
            console.log('Audio mixer tracks --->', audioMixerTracks);

            const recordingType = this.isMobileDevice ? 'camera' : document.getElementById('recordingTypeSelect').value;
            recordingType === 'screen'
                ? this.startDesktopRecording(options, audioMixerTracks)
                : this.startMobileRecording(options, audioMixerTracks);
        } catch (err) {
            this.releaseRecordingAudioMixer();
            this.handleRecordingError('Exception while creating MediaRecorder: ' + err);
        }
    }

    startMobileRecording(options, audioMixerTracks) {
        try {
            // Combine audioMixerTracks and videoTracks into a single array
            const combinedTracks = [];

            if (Array.isArray(audioMixerTracks)) {
                combinedTracks.push(...audioMixerTracks);
            }

            if (this.localVideoStream !== null) {
                const videoTracks = this.localVideoStream.getVideoTracks();
                console.log('Cam video tracks --->', videoTracks);

                if (Array.isArray(videoTracks)) {
                    combinedTracks.push(...videoTracks);
                }
            }

            const recCamStream = new MediaStream(combinedTracks);
            console.log('New Cam Media Stream tracks  --->', recCamStream.getTracks());

            this.mediaRecorder = new MediaRecorder(recCamStream, options);
            console.log('Created MediaRecorder', this.mediaRecorder, 'with options', options);

            this.getId('swapCameraButton').className = 'hidden';

            this.initRecording();
        } catch (err) {
            this.releaseRecordingAudioMixer();
            this.handleRecordingError('Unable to record the camera + audio: ' + err, false);
        }
    }

    startDesktopRecording(options, audioMixerTracks) {
        // On desktop devices, record camera or screen/window... + all audio tracks
        const constraints = { video: true, audio: true }; // audio: allow capturing system/tab audio when the user shares it
        navigator.mediaDevices
            .getDisplayMedia(constraints)
            .then((screenStream) => {
                const screenTracks = screenStream.getVideoTracks();
                console.log('Screen video tracks --->', screenTracks);

                // Get system/tab audio tracks the user chose to share (if any)
                const screenAudioTracks = screenStream.getAudioTracks();
                console.log('Screen audio tracks --->', screenAudioTracks);

                const combinedTracks = [];

                if (Array.isArray(screenTracks)) {
                    combinedTracks.push(...screenTracks);
                }

                // Determine the audio to record: participant mix, plus system/tab audio if shared
                let recordAudioTracks = [];
                if (Array.isArray(audioMixerTracks)) {
                    recordAudioTracks = [...audioMixerTracks];
                }
                if (screenAudioTracks.length > 0) {
                    // MediaRecorder encodes only one audio track, so mix participant + system/tab audio into one
                    this.screenAudioRecorder = new MixedAudioRecorder();
                    const streamsToMix = [
                        ...recordAudioTracks.map((track) => new MediaStream([track])),
                        ...screenAudioTracks.map((track) => new MediaStream([track])),
                    ];
                    recordAudioTracks = this.screenAudioRecorder.getMixedAudioStream(streamsToMix).getTracks();
                    this.recScreenAudioTracks = screenAudioTracks; // keep raw tracks to stop them on recording end
                }
                combinedTracks.push(...recordAudioTracks);

                const recScreenStream = new MediaStream(combinedTracks);
                console.log('New Screen/Window Media Stream tracks  --->', recScreenStream.getTracks());

                this.recScreenStream = recScreenStream;
                this.mediaRecorder = new MediaRecorder(recScreenStream, options);
                console.log('Created MediaRecorder', this.mediaRecorder, 'with options', options);

                this.initRecording();
            })
            .catch((err) => {
                this.releaseRecordingAudioMixer();
                this.handleRecordingError('Unable to record the screen + audio: ' + err, false);
            });
    }

    initRecording() {
        this._isRecording = true;
        this.handleMediaRecorder();
        this.event(_EVENTS.startRec);
        this.recordingAction(enums.recording.start);
        this.sound('recStart');
    }

    hasAudioTrack(mediaStream) {
        if (!mediaStream) return false;
        const audioTracks = mediaStream.getAudioTracks();
        return audioTracks.length > 0;
    }

    hasVideoTrack(mediaStream) {
        if (!mediaStream) return false;
        const videoTracks = mediaStream.getVideoTracks();
        return videoTracks.length > 0;
    }

    getAudioTracksFromAudioElements() {
        const audioElements = document.querySelectorAll('audio');
        const audioTracks = [];
        audioElements.forEach((audio) => {
            // Exclude avatar Preview Audio and local producer audio (already captured via mic)
            if (audio.id !== 'avatarPreviewAudio' && audio.getAttribute('name') !== 'LOCAL-AUDIO') {
                const audioTrack = audio.srcObject?.getAudioTracks()[0];
                if (audioTrack) {
                    audioTracks.push(audioTrack);
                }
            }
        });
        return audioTracks;
    }

    getAudioStreamFromAudioElements() {
        const audioElements = document.querySelectorAll('audio');
        const audioStream = new MediaStream();
        audioElements.forEach((audio) => {
            // Exclude avatar Preview Audio
            if (audio.id === 'avatarPreviewAudio') return;
            const audioTrack = audio.srcObject?.getAudioTracks()[0];
            if (audioTrack) {
                audioStream.addTrack(audioTrack);
            }
        });
        // Also include the local microphone track so solo recordings have audio
        if (this.localAudioStream) {
            const micTrack = this.localAudioStream.getAudioTracks()[0];
            if (micTrack) {
                audioStream.addTrack(micTrack);
            }
        }
        return audioStream;
    }

    // The recording mix is built at start: keep it in sync with participants who join later,
    // consumers re-created (mic change, screen audio, transport recovery) and local mic replacements.
    syncRecordingAudio() {
        if (!this.audioRecorder?.audioDestination) return;
        try {
            this.audioRecorder.syncTracks(this.getAudioStreamFromAudioElements().getAudioTracks());
        } catch (err) {
            console.warn('Recording audio sync failed', err);
        }
    }

    releaseRecordingAudioMixer() {
        if (!this.audioRecorder) return;
        try {
            this.audioRecorder.stopMixedAudioStream();
        } catch (err) {
            console.warn('Recording audio mixer release failed', err);
        }
        this.audioRecorder = null;
    }

    handleMediaRecorder() {
        if (this.mediaRecorder) {
            const session = {
                pending: true,
                uploadQueue: Promise.resolve(),
                uploadError: null,
            };
            session.promise = new Promise((resolve, reject) => {
                session.resolve = resolve;
                session.reject = reject;
            });
            session.promise.catch((error) => {
                this.handleRecordingError('Recording save failed: ' + error.message);
            });
            this._recordingSave = session;
            if (this.recording.recSyncServerRecording) {
                this.recServerFileName = '';
                this.recUploadToken = '';
                // Chunks queue behind this, so none is sent before the server issued the file name and token
                session.uploadQueue = this.requestServerRecUpload().catch((error) => {
                    session.uploadError = error;
                    console.error('Recording upload authorization failed:', error);
                    if (this._recordingSave === session && this.mediaRecorder) this.stopRecording();
                });
            }
            this.mediaRecorder.addEventListener('start', this.handleMediaRecorderStart);
            this.mediaRecorder.addEventListener('dataavailable', (evt) => this.handleMediaRecorderData(evt, session));
            this.mediaRecorder.addEventListener('stop', (evt) => this.handleMediaRecorderStop(evt, session));
            // Always pass a timeslice so the browser flushes encoded chunks periodically
            // instead of buffering the entire recording in renderer memory.
            // - Server sync: 4 s chunks → fewer HTTP POSTs to /recSync.
            // - Local blob: 1 s chunks → faster internal flush, lighter recorder buffer.
            try {
                this.recording.recSyncServerRecording
                    ? this.mediaRecorder.start(this.recSyncTime)
                    : this.mediaRecorder.start(1000);
            } catch (error) {
                session.pending = false;
                session.reject(error);
                this.mediaRecorder = null;
                this._isRecording = false;
                throw error;
            }
        }
    }

    async requestServerRecUpload() {
        let response;
        try {
            response = await this.socket.request('getRecUploadToken', { dateTime: getDataTimeStringFormat() });
        } catch (error) {
            throw new Error(error?.message || String(error));
        }
        if (!response?.fileName || !response?.token) {
            throw new Error('Recording upload not authorized');
        }
        this.recServerFileName = response.fileName;
        this.recUploadToken = response.token;
    }

    handleMediaRecorderStart(evt) {
        console.log('MediaRecorder started: ', evt);
        rc.cleanLastRecordingInfo();
        rc.disableRecordingOptions();
        rc._recStartTs = performance.now();
    }

    handleMediaRecorderData(evt, session = this._recordingSave) {
        // console.log('MediaRecorder data: ', evt);
        if (evt.data && evt.data.size > 0) {
            if (this.recording.recSyncServerRecording) {
                // Serialize complete blobs as well as their chunks to preserve the encoded byte order.
                session.uploadQueue = session.uploadQueue
                    .then(() => {
                        if (!session.uploadError) return this.syncRecordingInCloud(evt.data);
                    })
                    .catch((error) => {
                        session.uploadError = error;
                        console.error('Recording upload failed:', error);
                        this.stopRecording();
                    });
            } else {
                recordedBlobs.push(evt.data);
            }
        }
    }

    async syncRecordingInCloud(data) {
        const arrayBuffer = await data.arrayBuffer();
        const chunkSize = this.recSyncChunkSize;
        const totalChunks = Math.ceil(arrayBuffer.byteLength / chunkSize);
        for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
            const chunk = arrayBuffer.slice(chunkIndex * chunkSize, (chunkIndex + 1) * chunkSize);
            try {
                const response = await axios.post(
                    `${this.recording.recSyncServerEndpoint}/recSync?fileName=` + this.recServerFileName,
                    chunk,
                    {
                        headers: {
                            'Content-Type': 'application/octet-stream',
                            Authorization: `Bearer ${this.recUploadToken}`,
                        },
                    }
                );
                console.log('Chunk synced successfully:', response.data);
            } catch (error) {
                let errorMessage = 'Recording stopped! ';
                if (error.response) {
                    errorMessage += error.response.data.message;
                    console.error('Error syncing chunk', {
                        status_code: error.response.status,
                        response_data: error.response.data,
                        response_headers: error.response.headers,
                    });
                } else if (error.request) {
                    console.error('Error syncing chunk: No response received', { request_details: error.request });
                } else {
                    errorMessage += error.message;
                    console.error('Error syncing chunk:', error.message);
                }
                userLog('warning', errorMessage, 'top-end', 3000);
                this.saveLastRecordingInfo('<br/><span class="red">' + errorMessage + '.</span>');
                throw error;
            }
        }
    }

    async handleMediaRecorderStop(evt, session = this._recordingSave) {
        try {
            console.log('MediaRecorder stopped: ', evt);
            this.stopRecording();
            await session.uploadQueue;
            if (session.uploadError) throw session.uploadError;

            // If cloud sync is enabled, patch duration on the server
            if (this.recording.recSyncServerRecording) {
                const durationMs = this._lastRecDurationMs;

                // Option S3: pass duration to your existing finalize endpoint (preferred if it uploads to S3)
                if (this.recording.recSyncServerToS3) {
                    await axios.post(`${this.recording.recSyncServerEndpoint}/recSyncFinalize`, null, {
                        params: { fileName: this.recServerFileName, durationMs },
                        headers: { Authorization: `Bearer ${this.recUploadToken}` },
                    });
                    console.log('Finalized (with duration fix) and uploaded to S3');
                    if (recShowInfo) userLog('success', 'Recording successfully uploaded to S3.', 'top-end', 3000);
                } else {
                    // Option Disk: if you don’t use S3 finalize, call a dedicated “fix” endpoint
                    await axios.post(`${this.recording.recSyncServerEndpoint}/recSyncFixWebm`, null, {
                        params: { fileName: this.recServerFileName, durationMs },
                        headers: { Authorization: `Bearer ${this.recUploadToken}` },
                    });
                    console.log('Server-side WEBM duration fixed for', this.recServerFileName);
                }
                this.handleServerRecordingStop();
            } else {
                await this.handleLocalRecordingStop();
            }
            session.resolve();
        } catch (err) {
            session.reject(err);
        } finally {
            this._recStartTs = null;
            session.pending = false;
            this.disableRecordingOptions(false);
        }
    }

    async handleMediaRecorderStopOLD(evt) {
        try {
            console.log('MediaRecorder stopped: ', evt);
            rc.recording.recSyncServerRecording ? rc.handleServerRecordingStop() : rc.handleLocalRecordingStop();
            rc.disableRecordingOptions(false);

            // Only do this if cloud sync was enabled and upload to s3
            if (rc.recording.recSyncServerRecording && rc.recording.recSyncServerToS3) {
                try {
                    const response = await axios.post(
                        `${rc.recording.recSyncServerEndpoint}/recSyncFinalize?fileName=` + rc.recServerFileName
                    );
                    console.log('Finalized and uploaded to S3:', response.data);
                    userLog('success', 'Recording successfully uploaded to S3.', 'top-end', 3000);
                } catch (error) {
                    let errorMessage = 'Finalization failed! ';
                    if (error.response) {
                        errorMessage += error.response.data?.message || 'Server error';
                        console.error('Finalization error response:', error.response);
                    } else if (error.request) {
                        errorMessage += 'No response from server';
                        console.error('Finalization error: No response', error.request);
                    } else {
                        errorMessage += error.message;
                        console.error('Finalization error:', error.message);
                    }
                    userLog('warning', errorMessage, 'top-end', 3000);
                }
            }
        } catch (err) {
            console.error('Recording save failed', err);
        }
    }

    disableRecordingOptions(disabled = true) {
        recordingTypeSelect.disabled = disabled;
        switchServerRecording.disabled = disabled;
        switchHostOnlyRecording.disabled = disabled || this.isRecordingLocked();
    }

    getWebmFixerFn() {
        const fn = window.FixWebmDuration;
        return typeof fn === 'function' ? fn : null;
    }

    async handleLocalRecordingStop() {
        console.log('MediaRecorder Blobs: ', recordedBlobs);
        if (!recordedBlobs.length) throw new Error('No data was recorded');

        const dateTime = getDataTimeString();
        const type = recordedBlobs[0].type.includes('mp4') ? 'mp4' : 'webm';
        const rawBlob = new Blob(recordedBlobs, { type: 'video/' + type });
        const recFileName = `Rec_${dateTime}.${type}`;
        const currentDevice = this.isMobileDevice ? 'MOBILE' : 'PC';
        const blobFileSize = bytesToSize(rawBlob.size);
        const recTimeText = this._lastRecTimeText || '0s';
        const recType = 'Locally';
        const recordingInfo = `
        <br/><br/>
        <ul>
            <li>Stored: ${recType}</li>
            <li>Time: ${recTimeText}</li>
            <li>File: ${recFileName}</li>
            <li>Codecs: ${recCodecs}</li>
            <li>Size: ${blobFileSize}</li>
        </ul>
        <br/>
        `;
        const recordingMsg = `Please wait to be processed, then will be downloaded to your ${currentDevice} device.`;

        this.saveLastRecordingInfo(recordingInfo);
        this.showRecordingInfo(recType, recordingInfo, recordingMsg);

        // Fix WebM duration to make it seekable
        const fixWebmDuration = async (blob) => {
            if (type !== 'webm') return blob;
            try {
                const fix = this.getWebmFixerFn();
                const durationMs = this._recStartTs ? performance.now() - this._recStartTs : undefined;
                const fixed = await fix(blob, durationMs);
                return fixed || blob;
            } catch (e) {
                console.warn('WEBM duration fix failed, saving original blob:', e);
                return blob;
            } finally {
                this._recStartTs = null;
            }
        };

        const finalBlob = await fixWebmDuration(rawBlob);
        await this.saveRecordingInLocalDevice(finalBlob, recFileName);
    }

    handleServerRecordingStop() {
        console.log('MediaRecorder Stop');
        const recTimeText = this._lastRecTimeText || '0s';
        const recType = 'Server';
        const recordingInfo = `
        <br/><br/>
        <ul>
            <li>Stored: ${recType}</li>
            <li>Time: ${recTimeText}</li>
            <li>File: ${this.recServerFileName}</li>
            <li>Codecs: ${recCodecs}</li>
        </ul>
        <br/>
        `;
        this.saveLastRecordingInfo(recordingInfo);
        this.showRecordingInfo(recType, recordingInfo);
    }

    saveLastRecordingInfo(recordingInfo) {
        const lastRecordingInfo = document.getElementById('lastRecordingInfo');
        lastRecordingInfo.style.color = 'var(--ink)';
        lastRecordingInfo.innerHTML = renderRoomTemplate('lastRecordingInfoTemplate', {
            html: {
                recordingInfo,
            },
        });
        show(lastRecordingInfo);
    }

    cleanLastRecordingInfo() {
        const lastRecordingInfo = document.getElementById('lastRecordingInfo');
        lastRecordingInfo.innerHTML = '';
        hide(lastRecordingInfo);
    }

    showRecordingInfo(recType, recordingInfo, recordingMsg = '') {
        if (!recShowInfo) return;
        if (window.localStorage.isReconnected === 'false') {
            Swal.fire({
                background: swalBackground,
                position: 'center',
                title: 'Recording',
                html: renderRoomTemplate('popupRecordingInfoTemplate', {
                    text: {
                        indicator: '🔴',
                        recType: recType,
                        recordingMsg: recordingMsg,
                    },
                    html: {
                        recordingInfo: recordingInfo,
                    },
                }),
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
        }
    }

    async saveRecordingInLocalDevice(blob, recFileName) {
        console.log('MediaRecorder Download Blobs');
        const url = window.URL.createObjectURL(blob);

        const downloadLink = document.createElement('a');
        downloadLink.style.display = 'none';
        downloadLink.href = url;
        downloadLink.download = recFileName;
        document.body.appendChild(downloadLink);
        try {
            if (this.isMobileDevice) {
                // Mobile browsers may require a fresh gesture and an interactive save/share sheet.
                downloadLink.target = '_blank';
                downloadLink.rel = 'noopener';
                this._recordingSave.awaitingDownload = true;
                let downloadRequested = false;
                const leavingRoom = isLeavingRoom || this._forcedExitPending;
                const result = await Swal.fire({
                    background: swalBackground,
                    title: 'Recording',
                    text: leavingRoom
                        ? 'Download your recording, finish saving it, then continue leaving.'
                        : 'Tap Download recording and save the file on your device, then tap Done saving. The meeting will stay open until you are done.',
                    confirmButtonText: 'Download recording',
                    denyButtonText: leavingRoom ? 'Continue leaving' : 'Done saving',
                    showDenyButton: true,
                    allowOutsideClick: false,
                    allowEscapeKey: false,
                    preConfirm: () => {
                        try {
                            downloadLink.click();
                            downloadRequested = true;
                        } catch (error) {
                            console.error('Recording download failed:', error);
                            Swal.showValidationMessage('Recording download failed. Please try again.');
                        }
                        return false;
                    },
                    preDeny: () => {
                        if (downloadRequested) return true;
                        Swal.showValidationMessage('Please download the recording before continuing.');
                        return false;
                    },
                });
                if (!result.isDenied) throw new Error('Recording download was not confirmed');
            } else {
                downloadLink.click();
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
        } finally {
            if (this._recordingSave) this._recordingSave.awaitingDownload = false;
            try {
                document.body.removeChild(downloadLink);
            } finally {
                window.URL.revokeObjectURL(url);
            }
        }
        console.log(`🔴 Recording FILE: ${recFileName} done 👍`);
        recordedBlobs = [];
    }

    pauseRecording() {
        if (this.mediaRecorder) {
            this._isRecording = false;
            this.mediaRecorder.pause();
            this.event(_EVENTS.pauseRec);
            this.recordingAction('Pause recording');
        }
    }

    resumeRecording() {
        if (this.mediaRecorder) {
            this._isRecording = true;
            this.mediaRecorder.resume();
            this.event(_EVENTS.resumeRec);
            this.recordingAction('Resume recording');
        }
    }

    stopRecording() {
        if (this.recording?.recServerSide && !this.mediaRecorder) {
            this.requestServerRecording('stop');
            return this._recordingSave?.promise;
        }
        if (this.mediaRecorder) {
            this.toggleVideoAudioTabs(false);
            // Capture the elapsed time text BEFORE stopRec event resets it to '0s'
            const recTimeEl = document.getElementById('recordingStatus');
            this._lastRecTimeText = recTimeEl ? recTimeEl.innerText : '0s';
            this._lastRecDurationMs = this._recStartTs ? Math.round(performance.now() - this._recStartTs) : undefined;
            this._isRecording = false;
            if (this.mediaRecorder.state !== 'inactive') this.mediaRecorder.stop();
            this.mediaRecorder = null;
            if (this.recScreenStream) {
                this.recScreenStream.getTracks().forEach((track) => {
                    if (track.kind === 'video') track.stop();
                });
            }
            // Stop system/tab audio capture and its mixer, if used
            if (this.recScreenAudioTracks.length) {
                this.recScreenAudioTracks.forEach((track) => track.stop());
                this.recScreenAudioTracks = [];
            }
            if (this.screenAudioRecorder) {
                this.screenAudioRecorder.stopMixedAudioStream();
                this.screenAudioRecorder = null;
            }
            if (this.isMobileDevice) this.getId('swapCameraButton').className = '';
            this.event(_EVENTS.stopRec);
            this.releaseRecordingAudioMixer();
            this.recordingAction(enums.recording.stop);
            this.sound('recStop');
        }
        return this._recordingSave?.promise;
    }

    recordingAction(action) {
        if (!this.thereAreParticipants()) return;
        this.socket.emit('recordingAction', {
            peer_name: this.peer_name,
            peer_id: this.peer_id,
            action: action,
        });
    }

    handleRecordingAction(data) {
        console.log('Handle recording action', data);

        const { peer_name, peer_avatar, peer_id, action } = data;

        const recAction = {
            side: 'left',
            img: this.leftMsgAvatar,
            peer_name: peer_name,
            peer_avatar: peer_avatar,
            peer_id: peer_id,
            peer_msg: `🔴 ${action}`,
            to_peer_id: 'all',
            to_peer_name: 'all',
        };
        this.showMessage(recAction, false);

        const recData = {
            type: 'recording',
            action: action,
            peer_name: peer_name,
        };

        this.msgHTML(
            recData,
            null,
            image.recording,
            null,
            `${icons.user} ${peer_name} 
            <br /><br /> 
            <span>🔴 ${action}</span>
            <br />`
        );
    }

    saveRecording(reason) {
        if (this._isRecording || this.hasActiveRecorder()) {
            console.log(`Save recording: ${reason}`);
            return this.stopRecording();
        }
        return this._recordingSave?.promise;
    }

    // ####################################################
    // ACTIVE ROOMS
    // ####################################################

    // In-room list of the active rooms: switching happens in this tab, like breakout rooms
    async showActiveRooms() {
        let rooms;
        try {
            const { data } = await axios.get('/api/v1/activeRooms', { timeout: 5000 });
            rooms = (data?.activeRooms || []).filter((room) => room?.id && room.id !== this.room_id);
        } catch (error) {
            console.warn('Active rooms', error?.response?.data?.error || error.message);
            if (error?.response?.status === 403) {
                return this.userLog(
                    'warning',
                    'Active rooms have been disabled. Please contact the administrator for further information.',
                    'top-end',
                    6000
                );
            }
            return this.userLog('warning', 'Unable to load the active rooms', 'top-end', 6000);
        }

        const list = document.createElement('div');
        list.className = 'active-rooms-list';
        if (!rooms.length) {
            const empty = document.createElement('p');
            empty.className = 'active-rooms-empty';
            empty.textContent = window.i18n?.t('No other active rooms', 'labels') || 'No other active rooms';
            list.appendChild(empty);
        }
        rooms.forEach((room) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'active-rooms-item';
            const name = document.createElement('span');
            name.className = 'active-rooms-name';
            name.textContent = room.name || room.id;
            const peers = document.createElement('span');
            peers.className = 'active-rooms-peers';
            peers.innerHTML = '<i class="fas fa-users"></i>';
            peers.append(` ${Number(room.peers) || 0}`);
            item.append(name, peers);
            item.onclick = () => this.switchToRoom(room.id);
            list.appendChild(item);
        });

        this.sound('open');
        Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Active rooms',
            html: list,
            showConfirmButton: false,
            showCloseButton: true,
            customClass: { popup: 'active-rooms-swal' },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
    }

    async switchToRoom(roomId) {
        if (!roomId || roomId === this.room_id) return;
        const result = await Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Leave this room and join the selected one?',
            showDenyButton: true,
            confirmButtonText: 'Join',
            denyButtonText: 'Stay',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
        if (!result.isConfirmed) return;

        const queryParams = new URLSearchParams({
            room: roomId,
            name: this.peer_name,
            audio: this.peer_info.peer_audio ? '1' : '0',
            video: this.peer_info.peer_video ? '1' : '0',
            notify: '0',
        });
        if (this.peer_info.peer_token) queryParams.set('token', this.peer_info.peer_token);

        return runRoomExit(() => {
            isExiting = true;
            endRoomSession();
            this.exit(true);
            openURL(`${window.location.origin}/join?${queryParams.toString()}`);
        });
    }

    // ####################################################
    // FILE SHARING
    // ####################################################

    handleSF(uid, peer_name, peer_id) {
        let btnSf = this.getId(uid);
        if (btnSf) {
            btnSf.addEventListener('click', () => {
                this.selectFileToShare(peer_id, false, peer_name);
            });
        }
    }

    handleDD(uid, peer_id, itsMe = false) {
        let videoPlayer = this.getId(uid);
        if (videoPlayer) {
            videoPlayer.addEventListener('dragover', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.target.parentElement.style.outline = `2px dashed var(--dd-color)`;
            });

            videoPlayer.addEventListener('dragleave', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.target.parentElement.style.outline = 'none';
            });

            videoPlayer.addEventListener('drop', function (e) {
                e.preventDefault();
                e.stopPropagation();
                e.target.parentElement.style.outline = 'none';
                if (itsMe) {
                    return userLog('warning', 'You cannot send files to yourself.', 'top-end');
                }
                if (this.sendInProgress) {
                    return userLog('warning', 'Please wait for the previous file to be sent.', 'top-end');
                }
                if (e.dataTransfer.items && e.dataTransfer.items.length > 1) {
                    return userLog('warning', 'Please drag and drop a single file.', 'top-end');
                }
                if (e.dataTransfer.items) {
                    let item = e.dataTransfer.items[0].webkitGetAsEntry();
                    console.log('Drag and drop', item);
                    if (item.isDirectory) {
                        return userLog('warning', 'Please drag and drop a single file not a folder.', 'top-end');
                    }
                    var file = e.dataTransfer.items[0].getAsFile();
                    const peerNameEl = rc.getId(peer_id + '__name');
                    const peerName = peerNameEl ? peerNameEl.innerText : 'all';
                    rc.sendFileInformations(file, peer_id, false, peerName);
                } else {
                    const peerNameEl = rc.getId(peer_id + '__name');
                    const peerName = peerNameEl ? peerNameEl.innerText : 'all';
                    rc.sendFileInformations(e.dataTransfer.files[0], peer_id, false, peerName);
                }
            });
        }
    }

    formatAcceptedFileTypes(accept = '*') {
        // Native (human) translation for dynamically-built strings; falls back to English when inactive.
        const t = (s) => (window.i18n && typeof window.i18n.t === 'function' ? window.i18n.t(s) : s);

        if (!accept || accept === '*') {
            return t('any file type');
        }

        return accept
            .split(',')
            .map((type) => type.trim())
            .filter(Boolean)
            .map((type) => {
                if (type === '*') return t('any file');
                if (type.endsWith('/*')) return `${type.slice(0, -2).toUpperCase()} ${t('files')}`;
                if (type.startsWith('.')) return `${type.slice(1).toUpperCase()} ${t('files')}`;
                if (type.includes('/')) return type.split('/')[1].toUpperCase();
                return type.toUpperCase();
            })
            .join(', ');
    }

    async openFilePickerModal({ title = 'Share file', accept = '*', confirmButtonText = 'Send', imageUrl } = {}) {
        // Native (human) translation for dynamically-set strings; falls back to English when inactive.
        const t = (s) => (window.i18n && typeof window.i18n.t === 'function' ? window.i18n.t(s) : s);

        // Only mention accepted types when restricted; "any file type" adds no information.
        const helperText = !accept || accept === '*' ? '' : `${t('Accepted:')} ${this.formatAcceptedFileTypes(accept)}`;
        // Drag and drop isn't available on touch-only devices (phones/tablets).
        const isTouchOnly = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
        const emptyStateTitle = isTouchOnly ? t('Choose a file to share') : t('Drag and drop a file');
        const emptyStateSubtitle = isTouchOnly
            ? t('Tap to browse from your device')
            : t('or click to browse from your device');
        let selectedFile = null;

        const result = await Swal.fire({
            allowOutsideClick: false,
            background: swalBackground,
            position: 'center',
            title,
            input: 'file',
            html: renderRoomTemplate('popupMirotalkFilePickerTemplate', {
                text: {
                    emptyStateTitle,
                    emptyStateSubtitle,
                    helperText,
                },
            }),
            inputAttributes: {
                accept,
                'aria-label': title,
            },
            customClass: {
                htmlContainer: 'mirotalk-file-picker-html',
            },
            didOpen: () => {
                const input = Swal.getInput();
                const confirmButton = Swal.getConfirmButton();
                const dropzone = document.getElementById('mirotalkFileDropzone');
                const dropzoneTitle = document.getElementById('mirotalkFileDropzoneTitle');
                const dropzoneSubtitle = document.getElementById('mirotalkFileDropzoneSubtitle');
                const browseBtn = document.getElementById('mirotalkFileBrowseBtn');
                const preview = document.getElementById('mirotalkFilePreview');
                const fileName = document.getElementById('mirotalkFileName');
                const fileDetails = document.getElementById('mirotalkFileDetails');
                const removeBtn = document.getElementById('mirotalkFileRemoveBtn');

                if (!input || !dropzone || !confirmButton) return;

                input.classList.add('mirotalk-hidden-file-input');
                confirmButton.disabled = true;

                const resetSelection = () => {
                    selectedFile = null;
                    input.value = '';
                    preview.hidden = true;
                    dropzone.classList.remove('has-file', 'is-dragover');
                    dropzoneTitle.textContent = emptyStateTitle;
                    dropzoneSubtitle.textContent = emptyStateSubtitle;
                    browseBtn.textContent = t('Browse file');
                    fileName.textContent = t('No file selected');
                    fileDetails.textContent = '';
                    confirmButton.disabled = true;
                    Swal.resetValidationMessage();
                };

                const applySelection = (file) => {
                    if (!file) {
                        resetSelection();
                        return;
                    }

                    if (file.size <= 0) {
                        resetSelection();
                        return Swal.showValidationMessage(t('The selected file is empty.'));
                    }

                    selectedFile = file;
                    fileName.textContent = file.name;
                    fileDetails.textContent = `${this.bytesToSize(file.size)}${file.type ? ` • ${file.type}` : ''}`;
                    preview.hidden = false;
                    dropzone.classList.add('has-file');
                    dropzone.classList.remove('is-dragover');
                    dropzoneTitle.textContent = t('File ready');
                    dropzoneSubtitle.textContent = isTouchOnly
                        ? t('Tap to choose another file')
                        : t('Drop another file here or browse to replace it');
                    browseBtn.textContent = t('Browse another file');
                    Swal.resetValidationMessage();
                    confirmButton.disabled = false;
                };

                const openSystemPicker = (event) => {
                    if (event) {
                        event.preventDefault();
                        event.stopPropagation();
                    }
                    input.click();
                };

                const handleDragState = (event, isDragOver) => {
                    event.preventDefault();
                    event.stopPropagation();
                    dropzone.classList.toggle('is-dragover', isDragOver);
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                };

                browseBtn.addEventListener('click', openSystemPicker);
                dropzone.addEventListener('click', openSystemPicker);
                removeBtn.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    resetSelection();
                });

                input.addEventListener('change', () => {
                    applySelection(input.files && input.files.length ? input.files[0] : null);
                });

                dropzone.addEventListener('dragenter', (event) => handleDragState(event, true));
                dropzone.addEventListener('dragover', (event) => handleDragState(event, true));
                dropzone.addEventListener('dragleave', (event) => {
                    if (event.target === dropzone) {
                        handleDragState(event, false);
                    }
                });
                dropzone.addEventListener('drop', (event) => {
                    handleDragState(event, false);

                    const transfer = event.dataTransfer;
                    if (!transfer) return;

                    if (transfer.items && transfer.items.length > 1) {
                        resetSelection();
                        return Swal.showValidationMessage(t('Please choose a single file.'));
                    }

                    const item = transfer.items && transfer.items.length ? transfer.items[0] : null;
                    const entry = item && typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;

                    if (entry && entry.isDirectory) {
                        resetSelection();
                        return Swal.showValidationMessage(t('Folders are not supported.'));
                    }

                    if (item && item.kind && item.kind !== 'file') {
                        resetSelection();
                        return Swal.showValidationMessage(t('Only files can be uploaded here.'));
                    }

                    const file = item && typeof item.getAsFile === 'function' ? item.getAsFile() : transfer.files[0];

                    if (!file) {
                        resetSelection();
                        return Swal.showValidationMessage(t('Could not read the selected file.'));
                    }

                    applySelection(file);
                });
            },
            showCancelButton: true,
            confirmButtonText,
            cancelButtonText: 'Cancel',
            preConfirm: () => {
                if (!selectedFile) {
                    Swal.showValidationMessage(t('Choose a file before continuing.'));
                    return false;
                }
                return selectedFile;
            },
            ...(imageUrl
                ? {
                      imageAlt: 'mirotalksfu-file-sharing',
                      imageUrl,
                  }
                : {}),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });

        return result.isConfirmed ? result.value : null;
    }

    // Moderator "files_cant_share": only presenters can send files, everyone can still receive them
    isFileSharingBlocked() {
        return this.isRuleActive('files_cant_share');
    }

    warnFileSharingBlocked() {
        this.userLog('warning', 'The moderator does not allow you to share files', 'top-end', 6000);
    }

    // A class on the body covers also the video menus created later
    updateFileSharingTools() {
        document.body.classList.toggle('file-sharing-blocked', this.isFileSharingBlocked());
    }

    async selectFileToShare(peer_id, broadcast = false, peer_name = 'all') {
        if (this.isFileSharingBlocked()) return this.warnFileSharingBlocked();

        if (broadcast && this.isBroadcastGuest()) return this.warnPublicShareLimited();

        this.sound('open');

        const file = await this.openFilePickerModal({
            title: 'Share file',
            accept: this.fileSharingInput,
            confirmButtonText: 'Send',
        });

        if (file) {
            this.sendFileInformations(file, peer_id, broadcast, peer_name);
        }
    }

    sendFileInformations(file, peer_id, broadcast = false, peer_name = 'all') {
        if (this.isFileSharingBlocked()) return this.warnFileSharingBlocked();

        if (broadcast && this.isBroadcastGuest()) return this.warnPublicShareLimited();

        if (this.isFileReaderRunning()) {
            return this.userLog('warning', 'File transfer in progress. Please wait until it completes', 'top-end');
        }
        this.fileToSend = file;
        //
        if (this.fileToSend && this.fileToSend.size > 0) {
            if (!this.thereAreParticipants()) {
                return userLog('info', 'No participants detected', 'top-end');
            }
            // prevent XSS injection
            if (this.isHtml(this.fileToSend.name) || !this.isValidFileName(this.fileToSend.name))
                return userLog('warning', 'Invalid file name!', 'top-end', 5000);

            const isPrivate = !broadcast && peer_id !== 'all' && peer_id !== this.peer_id;
            const toId = isPrivate ? peer_id : 'all';
            const toName = isPrivate ? peer_name : 'all';

            const fileInfo = {
                peer_id: peer_id,
                sender_id: this.peer_id,
                broadcast: broadcast,
                peer_name: this.peer_name,
                peer_avatar: this.peer_avatar,
                fileName: this.fileToSend.name,
                fileSize: this.fileToSend.size,
                fileType: this.fileToSend.type,
            };
            this.setMsgAvatar('left', this.peer_name, this.peer_avatar);
            this.appendMessage(
                'left',
                this.leftMsgAvatar,
                this.peer_name,
                this.peer_id,
                `${icons.fileSend} File send:<br>Name: ${this.fileToSend.name}<br>Size: ${this.bytesToSize(this.fileToSend.size)}`,
                toId,
                toName
            );
            // send some metadata about our file to peers in the room
            this.socket.emit('fileInfo', fileInfo);
            setTimeout(() => {
                this.sendFileData(peer_id, broadcast);
            }, 1000);
        } else {
            userLog('error', 'File not selected or empty.', 'top-end');
        }
    }

    handleFileInfo(data) {
        this.incomingFileInfo = data;
        this.incomingFileData = [];
        this.receiveBuffer = [];
        this.receivedSize = 0;
        let fileToReceiveInfo =
            ' From: ' +
            this.incomingFileInfo.peer_name +
            html.newline +
            ' Incoming file: ' +
            this.incomingFileInfo.fileName +
            html.newline +
            ' File type: ' +
            this.incomingFileInfo.fileType +
            html.newline +
            ' File size: ' +
            this.bytesToSize(this.incomingFileInfo.fileSize);
        const isPrivateFile = !this.incomingFileInfo.broadcast;
        const fileSenderId = this.incomingFileInfo.sender_id;
        const fileToId = isPrivateFile ? fileSenderId : 'all';
        const fileToName = isPrivateFile ? this.incomingFileInfo.peer_name : 'all';

        this.setMsgAvatar('right', this.incomingFileInfo.peer_name, this.incomingFileInfo.peer_avatar);
        this.appendMessage(
            'right',
            this.rightMsgAvatar,
            this.incomingFileInfo.peer_name,
            fileSenderId,
            `${icons.fileReceive} File receive:<br>From: ${this.incomingFileInfo.peer_name}<br>Name: ${this.incomingFileInfo.fileName}<br>Size: ${this.bytesToSize(this.incomingFileInfo.fileSize)}`,
            fileToId,
            fileToName
        );
        receiveFileInfo.innerText = fileToReceiveInfo;
        receiveFileDiv.style.display = 'block';
        receiveProgress.max = this.incomingFileInfo.fileSize;
        this.userLog('info', fileToReceiveInfo, 'top-end');
        this.receiveInProgress = true;
    }

    sendFileData(peer_id, broadcast) {
        console.log('Send file ', {
            name: this.fileToSend.name,
            size: this.bytesToSize(this.fileToSend.size),
            type: this.fileToSend.type,
        });

        this.sendInProgress = true;

        sendFileInfo.innerText =
            'File name: ' +
            this.fileToSend.name +
            html.newline +
            'File type: ' +
            this.fileToSend.type +
            html.newline +
            'File size: ' +
            this.bytesToSize(this.fileToSend.size) +
            html.newline;

        sendFileDiv.style.display = 'block';
        sendProgress.max = this.fileToSend.size;

        this.fileReader = new FileReader();
        let offset = 0;

        this.fileReader.addEventListener('error', (err) => console.error('fileReader error', err));
        this.fileReader.addEventListener('abort', (e) => console.log('fileReader aborted', e));
        this.fileReader.addEventListener('load', (e) => {
            if (!this.sendInProgress) return;

            // The moderator blocked file sharing during the transfer: the server refuses the remaining chunks
            if (this.isFileSharingBlocked()) {
                this.stopSendingFile();
                return this.warnFileSharingBlocked();
            }

            // The host switched to broadcast during the transfer: the server refuses the remaining chunks
            if (broadcast && this.isBroadcastGuest()) {
                this.stopSendingFile();
                return this.warnPublicShareLimited();
            }

            let data = {
                peer_id: peer_id,
                broadcast: broadcast,
                fileData: e.target.result,
            };
            this.sendFSData(data);
            offset += data.fileData.byteLength;

            sendProgress.value = offset;
            sendFilePercentage.innerText = 'Send progress: ' + ((offset / this.fileToSend.size) * 100).toFixed(2) + '%';

            // send file completed
            if (offset === this.fileToSend.size) {
                this.sendInProgress = false;
                sendFileDiv.style.display = 'none';
                userLog('success', 'The file ' + this.fileToSend.name + ' was sent successfully.', 'top-end');
            }

            if (offset < this.fileToSend.size) readSlice(offset);
        });
        const readSlice = (o) => {
            const slice = this.fileToSend.slice(offset, o + this.chunkSize);
            this.fileReader.readAsArrayBuffer(slice);
        };
        readSlice(0);
    }

    sendFSData(data) {
        if (data) this.socket.emit('file', data);
    }

    abortFileTransfer() {
        if (this.isFileReaderRunning()) {
            this.fileReader.abort();
            this.stopSendingFile();
        }
    }

    stopSendingFile() {
        sendFileDiv.style.display = 'none';
        this.sendInProgress = false;
        this.socket.emit('fileAbort', { peer_name: this.peer_name });
    }

    abortReceiveFileTransfer() {
        const data = { peer_name: this.peer_name };
        this.socket.emit('receiveFileAbort', data);
        setTimeout(() => {
            this.handleFileAbort(data);
        }, 1000);
    }

    hideFileTransfer() {
        receiveFileDiv.style.display = 'none';
    }

    isFileReaderRunning() {
        return this.fileReader && this.fileReader.readyState === 1;
    }

    handleReceiveFileAbort(data) {
        if (this.isFileReaderRunning()) {
            this.userLog('info', data.peer_name + ' ⚠️ aborted file transfer', 'top-end');
            this.fileReader.abort();
            sendFileDiv.style.display = 'none';
            this.sendInProgress = false;
        } else {
            this.handleFileAbort(data);
        }
    }

    handleFileAbort(data) {
        this.receiveBuffer = [];
        this.incomingFileData = [];
        this.receivedSize = 0;
        this.receiveInProgress = false;
        receiveFileDiv.style.display = 'none';
        console.log(data.peer_name + ' aborted the file transfer');
        this.userLog('info', data.peer_name + ' ⚠️ aborted the file transfer', 'top-end');
    }

    handleFile(data) {
        if (!this.receiveInProgress) return;
        this.receiveBuffer.push(data.fileData);
        this.receivedSize += data.fileData.byteLength;
        receiveProgress.value = this.receivedSize;
        receiveFilePercentage.innerText =
            'Receive progress: ' + ((this.receivedSize / this.incomingFileInfo.fileSize) * 100).toFixed(2) + '%';
        if (this.receivedSize === this.incomingFileInfo.fileSize) {
            receiveFileDiv.style.display = 'none';
            this.incomingFileData = this.receiveBuffer;
            this.receiveBuffer = [];
            this.endFileDownload();
        }
    }

    endFileDownload() {
        this.sound('download', { event: 'fileReceived' });

        // save received file into Blob
        const blob = new Blob(this.incomingFileData);
        const file = this.incomingFileInfo.fileName;

        this.incomingFileData = [];

        // if file is image, show the preview
        if (isImageURL(this.incomingFileInfo.fileName)) {
            const reader = new FileReader();
            reader.onload = (e) => {
                Swal.fire({
                    allowOutsideClick: false,
                    background: swalBackground,
                    position: 'center',
                    title: 'Received file',
                    text: this.incomingFileInfo.fileName + ' size ' + this.bytesToSize(this.incomingFileInfo.fileSize),
                    imageUrl: e.target.result,
                    imageAlt: 'mirotalksfu-file-img-download',
                    customClass: { image: 'swal-file-preview-image' },
                    showCancelButton: true,
                    confirmButtonText: `Save`,
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                }).then((result) => {
                    if (result.isConfirmed) this.saveBlobToFile(blob, file);
                });
            };
            // blob where is stored downloaded file
            reader.readAsDataURL(blob);
        } else {
            // not img file
            Swal.fire({
                allowOutsideClick: false,
                background: swalBackground,
                position: 'center',
                title: 'Received file',
                text: this.incomingFileInfo.fileName + ' size ' + this.bytesToSize(this.incomingFileInfo.fileSize),
                showCancelButton: true,
                confirmButtonText: `Save`,
                cancelButtonText: 'Cancel',
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (result.isConfirmed) this.saveBlobToFile(blob, file);
            });
        }
    }

    saveBlobToFile(blob, file) {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = file;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        }, 100);
    }

    bytesToSize(bytes) {
        let sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        if (bytes == 0) return '0 Byte';
        let i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
        return Math.round(bytes / Math.pow(1024, i), 2) + ' ' + sizes[i];
    }

    toHtmlJson(obj) {
        return '<pre>' + JSON.stringify(obj, null, 4) + '</pre>';
    }

    isValidFileName(fileName) {
        const invalidChars = /[\\\/\?\*\|:"<>]/;
        return !invalidChars.test(fileName);
    }

    // ####################################################
    // SHARE VIDEO YOUTUBE - MP4 - WEBM - OGG or AUDIO mp3
    // ####################################################

    handleSV(uid, peer_name, peer_id) {
        let btnSv = this.getId(uid);
        if (btnSv) {
            btnSv.addEventListener('click', () => {
                this.shareVideo(peer_id, peer_name);
            });
        }
    }

    shareVideo(peer_id = 'all', peer_name = 'all') {
        if (this.isGuestFeatureOff('media')) {
            return userLog('warning', 'The moderator does not allow you to share any media', 'top-end', 6000);
        }

        this.sound('open');

        // Native (human) translation for dynamically-set strings; falls back to English when inactive.
        const t = (s, ns) => (window.i18n && typeof window.i18n.t === 'function' ? window.i18n.t(s, ns) : s);

        const isEveryone = peer_id === 'all';
        const canShareFile = isEveryone && this.isLocalFileShareSupported();
        const intro = isEveryone
            ? 'Play a video or audio source for everyone in the room.'
            : t('Play a video or audio source for {name}.', 'dialogs').replace('{name}', peer_name);

        // Assigned in didOpen; returns the URL when it can be shared, otherwise '' (status shown inline).
        let validateUrl = () => '';

        Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Share a Video or Audio',
            html: renderRoomTemplate('popupShareMediaTemplate', { text: { intro } }),
            showCancelButton: true,
            confirmButtonText: 'Share',
            cancelButtonText: 'Cancel',
            focusConfirm: false,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            didOpen: (popup) => {
                const input = popup.querySelector('#shareMediaPopupUrl');
                const field = popup.querySelector('#shareMediaPopupField');
                const status = popup.querySelector('#shareMediaPopupStatus');
                const statusIcon = popup.querySelector('#shareMediaPopupStatusIcon');
                const statusText = popup.querySelector('#shareMediaPopupStatusText');
                const fileCard = popup.querySelector('#shareMediaPopupFile');
                if (!input) return;

                const setStatus = (state, message) => {
                    field.classList.toggle('is-valid', state === 'valid');
                    field.classList.toggle('is-invalid', state === 'invalid');
                    status.hidden = !state;
                    status.className = `share-media-popup__status${state ? ` is-${state}` : ''}`;
                    statusIcon.className = state === 'valid' ? 'fas fa-circle-check' : 'fas fa-triangle-exclamation';
                    statusText.textContent = message || '';
                };

                const validate = (source = 'input') => {
                    const value = input.value.trim();
                    if (!value) {
                        if (source !== 'submit') setStatus(null);
                        else setStatus('invalid', t('Please paste a Video or audio URL to share', 'dialogs'));
                        return '';
                    }
                    if (!this.isVideoTypeSupported(value)) {
                        setStatus('invalid', t('This link is not supported', 'dialogs'));
                        return '';
                    }
                    setStatus(
                        'valid',
                        source === 'clipboard'
                            ? t('Pasted from your clipboard', 'dialogs')
                            : t('Ready to share', 'dialogs')
                    );
                    return value;
                };
                validateUrl = () => {
                    const value = validate('submit');
                    if (!value) input.focus();
                    return value;
                };

                input.addEventListener('input', () => validate());
                input.addEventListener('keydown', (e) => {
                    if (e.key !== 'Enter' || e.isComposing) return;
                    e.preventDefault();
                    Swal.clickConfirm();
                });
                input.focus();

                // Prefill a supported link from the clipboard, e.g. https://www.youtube.com/watch?v=1ZYbU82GVz4
                navigator.clipboard
                    ?.readText?.()
                    .then((clipboardText) => {
                        const sanitizedText = filterXSS((clipboardText || '').trim());
                        if (!sanitizedText || input.value.trim() || !this.isVideoTypeSupported(sanitizedText)) return;
                        input.value = sanitizedText;
                        validate('clipboard');
                    })
                    .catch(() => {});

                if (!fileCard) return;
                if (!canShareFile) return fileCard.remove();

                fileCard.addEventListener('click', () => {
                    Swal.close();
                    this.selectLocalMediaFile();
                });
                const setDragOver = (active) => fileCard.classList.toggle('is-dragover', active);
                fileCard.addEventListener('dragenter', (e) => {
                    e.preventDefault();
                    setDragOver(true);
                });
                fileCard.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    setDragOver(true);
                });
                fileCard.addEventListener('dragleave', (e) => {
                    if (!fileCard.contains(e.relatedTarget)) setDragOver(false);
                });
                fileCard.addEventListener('drop', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOver(false);
                    const file = e.dataTransfer?.files?.[0];
                    if (!file) return;
                    Swal.close();
                    this.shareLocalMediaFile(file);
                });
            },
            preConfirm: () => validateUrl() || false,
        }).then((result) => {
            if (result.isConfirmed && result.value) {
                this.shareVideoUrl(result.value, peer_id, peer_name);
            }
        });
    }

    prefillShareMediaUrlFromClipboard() {
        if (shareMediaUrlInput.value.trim() || !navigator.clipboard?.readText) return;
        navigator.clipboard
            .readText()
            .then((clipboardText) => {
                if (!clipboardText) return;
                const sanitizedText = filterXSS(clipboardText.trim());
                if (this.isVideoTypeSupported(sanitizedText)) shareMediaUrlInput.value = sanitizedText;
            })
            .catch(() => {});
    }

    shareVideoFromSettings() {
        if (this.isGuestFeatureOff('media')) {
            return userLog('warning', 'The moderator does not allow you to share any media', 'top-end', 6000);
        }
        const mediaUrl = shareMediaUrlInput.value.trim();
        if (!mediaUrl) return userLog('warning', 'Please paste a Video or audio URL to share');
        if (this.shareVideoUrl(mediaUrl, 'all')) shareMediaUrlInput.value = '';
    }

    shareVideoUrl(url, peer_id = 'all', peer_name = 'all') {
        if (this.isShareMediaViewer()) {
            userLog('warning', 'Only the presenter can share media in broadcast mode', 'top-end', 6000);
            return false;
        }
        if (this.getId('__shareVideo') && !this.canControlShareMedia()) {
            this.warnShareMediaLocked();
            return false;
        }
        const mediaUrl = filterXSS(url.trim());
        if (!mediaUrl) return false;
        // if (!this.thereAreParticipants()) {
        //     return userLog('info', 'No participants detected', 'top-end');
        // }
        if (!this.isVideoTypeSupported(mediaUrl)) {
            userLog('warning', 'Something wrong, try with another Video or audio URL');
            return false;
        }
        const is_youtube = this.getVideoType(mediaUrl) == 'na';
        const video_url = is_youtube ? this.getYoutubeEmbed(mediaUrl) : mediaUrl;
        if (!video_url) {
            this.userLog('error', 'Not valid video URL', 'top-end', 6000);
            return false;
        }
        const data = {
            peer_id: peer_id,
            peer_name: this.peer_name,
            video_url: video_url,
            is_youtube: is_youtube,
            action: 'open',
        };
        console.log('Video URL: ', video_url, peer_name);
        this.socket.emit('shareVideoAction', data);
        this.openVideo(data);
        return true;
    }

    getVideoType(url) {
        if (url.endsWith('.mp4')) return 'video/mp4';
        if (url.endsWith('.mp3')) return 'audio/mpeg';
        if (url.endsWith('.webm')) return 'video/webm';
        if (url.endsWith('.ogg')) return 'video/ogg';
        return 'na';
    }

    isVideoTypeSupported(url) {
        if (
            url.endsWith('.mp4') ||
            url.endsWith('.mp3') ||
            url.endsWith('.webm') ||
            url.endsWith('.ogg') ||
            url.includes('youtube.com') ||
            url.includes('youtu.be/')
        )
            return true;
        return false;
    }

    getYoutubeEmbed(url) {
        let regExp = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
        let match = url.match(regExp);
        return match && match[7].length == 11 ? 'https://www.youtube.com/embed/' + match[7] + '?autoplay=1' : false;
    }

    shareVideoAction(data) {
        const { peer_name, action } = data;

        switch (action) {
            case 'open':
                this.userLog('info', `${peer_name} ${icons.youtube} opened the video`, 'top-end');
                this.openVideo(data);
                break;
            case 'close':
                this.userLog('info', `${peer_name} ${icons.youtube} closed the video`, 'top-end');
                this.closeVideo();
                break;
            case 'sync':
                this.applyShareMediaSync(data);
                break;
            default:
                break;
        }
    }

    openVideo(data) {
        let d, vb, e, video, pn, fsBtn;
        let peer_name = data.peer_name;
        let is_youtube = data.is_youtube;
        // Safari mobile requires YouTube player API + muted autoplay, but this must not be
        // appended to direct media files (.mp4/.mp3/.webm/.ogg) or they can fail to load.
        let video_url =
            this.isMobileSafari && is_youtube
                ? data.video_url + (data.video_url.includes('?') ? '&' : '?') + 'enablejsapi=1&mute=1'
                : data.video_url;
        let video_type = this.getVideoType(video_url);
        const is_audio_share = video_type === 'audio/mpeg';
        const playback = !is_youtube && data.playback ? data.playback : null;
        this.closeVideo();
        // Received shares carry the sharer's socket id; a missing one means this peer opened it
        this.shareMediaOwnerId = data.from_peer_id || this.peer_id;
        show(videoCloseBtn);
        d = document.createElement('div');
        d.className = 'Camera';
        d.id = '__shareVideo';
        vb = document.createElement('div');
        vb.setAttribute('id', '__videoBar');
        vb.className = 'videoMenuBarShare fadein';
        e = this.createButton('__videoExit', 'fas fa-times');
        pn = this.createButton('__pinUnpin', html.pin);
        fsBtn = this.createButton('__videoFS', html.fullScreen);

        if (is_youtube) {
            video = document.createElement('iframe');
            video.setAttribute('title', peer_name);
            video.setAttribute(
                'allow',
                'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
            );
            video.setAttribute('frameborder', '0');
            video.setAttribute('allowfullscreen', true);

            // Safari on Mobile needs user interaction to unmute video
            if (this.isMobileSafari) {
                Swal.fire({
                    allowOutsideClick: false,
                    allowEscapeKey: false,
                    background: swalBackground,
                    position: 'center',
                    imageUrl: image.videoShare,
                    title: 'Unmute Video',
                    text: 'Tap the button below to unmute and play the video with sound.',
                    confirmButtonText: 'Unmute',
                    didOpen: () => {
                        const unmuteButton = Swal.getConfirmButton();
                        if (unmuteButton) unmuteButton.focus();
                    },
                }).then((result) => {
                    if (result.isConfirmed) {
                        if (video && video.contentWindow) {
                            video.contentWindow.postMessage('{"event":"command","func":"unMute","args":""}', '*');
                            video.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
                        }
                    }
                });
            }
        } else {
            // Audio files also use <video>, with the waveform visual layered above its native controls
            video = document.createElement('video');
            video.type = video_type;
            video.autoplay = !playback?.paused;
            video.controls = true;
            video.playsInline = true;
            video.setAttribute('playsinline', 'true');
            video.setAttribute('webkit-playsinline', 'true');
            if (is_audio_share) {
                video.preload = 'metadata';
                video.style.background = '#000';
                video.setAttribute('aria-label', 'Shared audio');
            }
        }
        video.setAttribute('id', '__videoShare');
        video.setAttribute('src', video_url);
        video.setAttribute('width', '100%');
        video.setAttribute('height', '100%');
        if (!is_youtube) this.initShareMediaSync(video, data, playback);
        vb.appendChild(e);
        BUTTONS.videoShare.fullScreenButton && !is_audio_share && vb.appendChild(fsBtn);
        if (BUTTONS.videoShare.pinVideoButton) this.appendPinButton(vb, pn);
        d.appendChild(video);
        if (is_audio_share) d.appendChild(this.createShareAudioVisual(video));
        d.appendChild(vb);
        this.videoMediaContainer.appendChild(d);

        if (!is_youtube && !playback?.paused) {
            const tryPlay = video.play?.();
            if (tryPlay && typeof tryPlay.catch === 'function') {
                tryPlay.catch((err) => {
                    console.warn('[openVideo] Media autoplay blocked, waiting for user interaction', err);
                    Swal.fire({
                        allowOutsideClick: false,
                        allowEscapeKey: false,
                        background: swalBackground,
                        position: 'center',
                        imageUrl: image.videoShare,
                        title: 'Play shared media',
                        text: 'Autoplay is blocked on this device/browser. Tap Play to start the shared audio/video.',
                        confirmButtonText: 'Play',
                    }).then((result) => {
                        if (result.isConfirmed) {
                            // Join where the others are now, so this late play doesn't rewind everyone
                            const expected = data.from_peer_id ? this.getShareMediaExpectedState() : null;
                            if (expected && Math.abs(video.currentTime - expected.time) > 1) {
                                video.currentTime = expected.time;
                            }
                            if (expected?.paused) return;
                            video.play().catch((playErr) => {
                                console.warn('[openVideo] User-triggered media play failed', playErr);
                            });
                        }
                    });
                });
            }
        }

        fsBtn.addEventListener('click', () => {
            // iPhone Safari exposes webkitRequestFullscreen on elements but it does nothing there,
            // so maximize the tile over the page when fullscreen is unavailable or doesn't kick in.
            const maximize = () => this.toggleShareMediaMaximize(d, fsBtn, true);
            if (d.classList.contains('share-media-maximized')) return this.toggleShareMediaMaximize(d, fsBtn, false);
            if (!this.isVideoFullScreenSupported) return maximize();
            if (this.isFullScreen()) return this.goOutFullscreen();
            try {
                const request = this.goInFullscreen(video);
                if (request && typeof request.catch === 'function') request.catch(maximize);
            } catch (err) {
                return maximize();
            }
            setTimeout(() => !this.isFullScreen() && maximize(), 500);
        });

        const exitVideoBtn = this.getId(e.id);
        exitVideoBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (this.isShareMediaViewer()) return;
            if (this.isGuestFeatureOff('media')) {
                return userLog('warning', 'The moderator does not allow you close this media', 'top-end', 6000);
            }
            if (!this.canControlShareMedia()) return this.warnShareMediaLocked();
            this.closeVideo(true);
        });

        // Desktop: show the bar only while hovering, like the other tiles. Touch devices keep it visible,
        // since taps inside a YouTube iframe never reach this tile to toggle it.
        if (this.isDesktopDevice) {
            // Drop the open fade-in: it would replay after fadeInDown ends, animating the bar twice
            vb.classList.remove('fadein');
            hide(vb);
            d.addEventListener('mouseenter', () => {
                show(vb);
                animateCSS(vb, 'fadeInDown');
            });
            d.addEventListener('mouseleave', () => hide(vb));
        }

        this.handlePN(video.id, pn.id, d.id);
        // Shared media takes the main stage, like a screen share
        if (BUTTONS.videoShare.pinVideoButton && !isHideALLVideosActive) pn.click();
        this.setTippy(pn.id, 'Toggle Pin video player', 'bottom');
        this.setTippy(e.id, 'Close video player', 'bottom');
        this.setTippy(fsBtn.id, 'Full screen', 'bottom');

        handleAspectRatio();
        this.updateShareMediaControls();
        console.log('[openVideo] Video-element-count', this.videoMediaContainer.childElementCount);
        this.sound('joined');
    }

    // Broadcast viewers only watch: playback changes stay local and they can't close the media for everyone
    isShareMediaViewer() {
        return isBroadcastingEnabled && !isPresenter;
    }

    isShareMediaOwner() {
        return !!this.shareMediaOwnerId && this.shareMediaOwnerId === this.peer_id;
    }

    // Moderator "media_cant_control": only presenters and the sharer drive the shared media for everyone
    isShareMediaPlaybackLocked() {
        return !!this._moderator.media_cant_control && !isPresenter && !this.isShareMediaOwner();
    }

    canControlShareMedia() {
        return !this.isShareMediaViewer() && !this.isShareMediaPlaybackLocked();
    }

    warnShareMediaLocked() {
        userLog('warning', 'The moderator does not allow you to control the shared media', 'top-end', 6000);
    }

    updateShareMediaControls() {
        const tile = this.getId('__shareVideo');
        if (!tile) return;
        const canClose = this.canControlShareMedia();
        const exitBtn = this.getId('__videoExit');
        if (exitBtn) exitBtn.style.display = canClose ? '' : 'none';
        canClose ? show(videoCloseBtn) : hide(videoCloseBtn);
        // Locked guests can still pin and go full screen, but get no play/pause/seek controls
        const locked = this.isShareMediaPlaybackLocked();
        tile.classList.toggle('share-media-locked', locked);
        const video = this.getId('__videoShare');
        if (video && video.tagName === 'VIDEO') video.controls = !locked;
    }

    // The tile is a size container (the containing block for fixed children), so the tile itself goes fixed,
    // and its parent is raised above the toolbars since it is the stacking context.
    toggleShareMediaMaximize(tile, fsBtn, maximize = !tile.classList.contains('share-media-maximized')) {
        document
            .querySelectorAll('.share-media-maximized-host')
            .forEach((el) => el.classList.remove('share-media-maximized-host'));
        tile.classList.toggle('share-media-maximized', maximize);
        if (maximize && tile.parentElement) tile.parentElement.classList.add('share-media-maximized-host');
        const icon = fsBtn?.querySelector('i') || fsBtn;
        if (icon) icon.className = maximize ? html.fullScreenOn : html.fullScreen;
    }

    // Chromium ignores clicks on an audio-only <video> and a GIF can't be paused, so shared audio gets
    // its own waveform layer: clicking it toggles playback like a shared video, and while paused the
    // GIF is swapped for a canvas snapshot of its current frame.
    createShareAudioVisual(video) {
        const visual = document.createElement('div');
        visual.className = 'shareAudioVisual';
        const gif = document.createElement('img');
        gif.src = image.audio;
        gif.alt = '';
        gif.draggable = false;
        const frame = document.createElement('canvas');
        visual.append(gif, frame);

        let frozen = false;
        const update = () => {
            const playing = !video.paused && !video.ended;
            if (playing) {
                frozen = false;
            } else if (!frozen && gif.complete && gif.naturalWidth) {
                frame.width = gif.naturalWidth;
                frame.height = gif.naturalHeight;
                frame.getContext('2d').drawImage(gif, 0, 0);
                frozen = true;
            }
            visual.classList.toggle('paused', frozen);
        };
        ['play', 'pause', 'ended'].forEach((event) => video.addEventListener(event, update));
        gif.addEventListener('load', update);
        update();

        visual.addEventListener('click', (e) => {
            e.preventDefault();
            if (this.isShareMediaPlaybackLocked()) return;
            if (video.paused || video.ended) {
                video.play().catch((err) => console.warn('[shareAudioVisual] Play failed', err));
            } else {
                video.pause();
            }
        });
        return visual;
    }

    // Shared media playback sync: play/pause/seek on any player is mirrored to the share audience.
    // `expected` is the last known shared state, used to skip events caused by applying a remote sync.
    initShareMediaSync(video, data, playback) {
        const target = data.peer_id === 'all' || !data.from_peer_id ? data.peer_id : data.from_peer_id;
        const time = Number(playback?.time);
        this.shareMediaSync = {
            target,
            expected: { paused: !!playback?.paused, time: Number.isFinite(time) ? time : 0, at: Date.now() },
            timer: null,
        };
        if (playback && time > 0) {
            video.addEventListener(
                'loadedmetadata',
                () => {
                    const sync = this.shareMediaSync;
                    const expected = this.getShareMediaExpectedState();
                    if (!sync || !expected) return;
                    if (Number.isFinite(video.duration) && expected.time >= video.duration) {
                        sync.expected = { paused: true, time: video.duration, at: Date.now() };
                        video.pause();
                        video.currentTime = video.duration;
                        return;
                    }
                    video.currentTime = expected.time;
                },
                { once: true }
            );
        }
        const onChange = () => this.scheduleShareMediaSync(video);
        ['play', 'pause', 'seeked'].forEach((event) => video.addEventListener(event, onChange));
    }

    getShareMediaExpectedState() {
        const expected = this.shareMediaSync?.expected;
        if (!expected) return null;
        const elapsed = expected.paused ? 0 : (Date.now() - expected.at) / 1000;
        return { paused: expected.paused, time: expected.time + elapsed };
    }

    scheduleShareMediaSync(video) {
        const sync = this.shareMediaSync;
        if (!sync) return;
        clearTimeout(sync.timer);
        sync.timer = setTimeout(() => this.emitShareMediaSync(video), 250);
    }

    emitShareMediaSync(video) {
        const sync = this.shareMediaSync;
        if (!sync || !video.isConnected || !this.canControlShareMedia()) return;
        const paused = video.paused;
        const time = video.currentTime;
        if (!Number.isFinite(time)) return;
        const expected = this.getShareMediaExpectedState();
        if (expected && expected.paused === paused && Math.abs(expected.time - time) < 1) return;
        sync.expected = { paused, time, at: Date.now() };
        this.socket.emit('shareVideoAction', {
            action: 'sync',
            peer_id: sync.target,
            peer_name: this.peer_name,
            paused,
            time,
        });
    }

    applyShareMediaSync(data) {
        const sync = this.shareMediaSync;
        const video = this.getId('__videoShare');
        if (!sync || !video || video.tagName !== 'VIDEO') return;
        const time = Number(data.time);
        if (!Number.isFinite(time) || time < 0) return;
        const paused = data.paused === true;
        sync.expected = { paused, time, at: Date.now() };
        if (Math.abs(video.currentTime - time) > 0.5) video.currentTime = time;
        if (paused) {
            if (!video.paused) video.pause();
        } else if (video.paused) {
            video.play().catch((err) => console.warn('[shareMediaSync] Remote play blocked', err));
        }
    }

    closeVideo(emit = false, peer_id = 'all') {
        if (this.shareMediaSync) {
            clearTimeout(this.shareMediaSync.timer);
            this.shareMediaSync = null;
        }
        if (emit) {
            let data = {
                peer_id: peer_id,
                peer_name: this.peer_name,
                action: 'close',
            };
            this.socket.emit('shareVideoAction', data);
        }
        let shareVideoDiv = this.getId('__shareVideo');
        if (shareVideoDiv) {
            this.toggleShareMediaMaximize(shareVideoDiv, null, false);
            hide(videoCloseBtn);
            shareVideoDiv.parentNode.removeChild(shareVideoDiv);
            //alert(this.isVideoPinned + ' - ' + this.pinnedVideoPlayerId);
            if (this.isVideoPinned && this.pinnedVideoPlayerId == '__videoShare') {
                this.removeVideoPinMediaContainer();
                this.scheduleParticipantViewRestore();
                console.log('Remove pin container due the Video player close');
            }
            handleAspectRatio();
            console.log('[closeVideo] Video-element-count', this.videoMediaContainer.childElementCount);
            this.sound('left');
        }
    }

    // ####################################################
    // SHARE A VIDEO OR AUDIO FILE FROM THE DEVICE
    // ####################################################

    // The file plays in a detached <video> owned by the sharer; its captured stream is published as
    // the sharer's screen share (video + audioTab), so nobody else needs access to the file.

    isLocalFileShareSupported() {
        const proto = window.HTMLMediaElement?.prototype;
        return !!(BUTTONS.main.startScreenButton && proto && (proto.captureStream || proto.mozCaptureStream));
    }

    canShareLocalMediaFile() {
        if (!this.isLocalFileShareSupported()) {
            userLog('warning', 'Sharing a file from your device is not supported by this browser', 'top-end', 6000);
            return false;
        }
        if (this.isGuestFeatureOff('media')) {
            userLog('warning', 'The moderator does not allow you to share any media', 'top-end', 6000);
            return false;
        }
        if (this.isGuestFeatureOff('screen')) {
            userLog('warning', 'The moderator does not allow you to share the screen', 'top-end', 6000);
            return false;
        }
        if (this.producerLabel.has(mediaType.screen) && !this.localFileShare) {
            userLog('warning', 'Stop sharing your screen before sharing a file', 'top-end', 6000);
            return false;
        }
        return true;
    }

    // The page reload loses the file, and the browser can't open it again without the user
    keepFileShareForReconnection() {
        if (!this.reconnectFileShare) return;
        try {
            const fileShare = { ...this.reconnectFileShare, room_id: this.room_id };
            sessionStorage.setItem('RECONNECT_FILE_SHARE', JSON.stringify(fileShare));
        } catch (err) {
            console.warn('Unable to remember the shared file', err);
        }
    }

    takeReconnectFileShare() {
        try {
            const fileShare = JSON.parse(sessionStorage.getItem('RECONNECT_FILE_SHARE'));
            sessionStorage.removeItem('RECONNECT_FILE_SHARE');
            return fileShare?.room_id === this.room_id ? fileShare : null;
        } catch (err) {
            console.warn('Unable to get the shared file', err);
            return null;
        }
    }

    askToShareFileAgain(fileShare) {
        if (!this.isLocalFileShareSupported()) return;
        this.sound('open');
        Swal.fire({
            background: swalBackground,
            position: 'center',
            icon: 'question',
            title: 'Share your file again?',
            text: 'Choose the same file to continue from where it stopped.',
            showCancelButton: true,
            confirmButtonText: 'Choose file',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            didOpen: () => {
                const name = document.createElement('strong');
                name.className = 'notranslate';
                name.style.cssText = 'display: block; margin-top: 10px; overflow-wrap: anywhere;';
                name.textContent = fileShare.name;
                Swal.getHtmlContainer().appendChild(name);
            },
        }).then((result) => {
            if (result.isConfirmed) this.selectLocalMediaFile(fileShare);
        });
    }

    selectLocalMediaFile(resumeFrom = null) {
        if (!this.canShareLocalMediaFile()) return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'video/*,audio/*';
        input.addEventListener('change', () => {
            const file = input.files?.[0];
            if (file) this.shareLocalMediaFile(file, resumeFrom);
        });
        input.click();
    }

    async shareLocalMediaFile(file, resumeFrom = null) {
        if (!this.canShareLocalMediaFile()) return false;
        if (file.type && !/^(video|audio)\//.test(file.type)) {
            userLog('warning', 'Please select a video or audio file', 'top-end', 6000);
            return false;
        }

        if (this.localFileShare) this.stopLocalFileShare();

        const url = URL.createObjectURL(file);
        const source = document.createElement('video');
        source.playsInline = true;
        source.preload = 'auto';
        source.src = url;
        if (resumeFrom && resumeFrom.name === file.name && resumeFrom.size === file.size) {
            source.currentTime = resumeFrom.time;
            source.loop = resumeFrom.loop;
        }
        const share = { file, url, source, captured: null, canvas: null, canvasTrack: null, ui: null };
        this.localFileShare = share;

        try {
            await source.play();
            if (this.localFileShare !== share) return false;

            const captured = source.captureStream ? source.captureStream() : source.mozCaptureStream();
            share.captured = captured;
            // Tracks end when the file finishes and new ones appear when it plays again
            captured.addEventListener('addtrack', ({ track }) => this.replaceLocalFileShareTrack(track));

            let stream = captured;
            if (!captured.getVideoTracks().length) {
                if (!captured.getAudioTracks().length) throw new Error('No playable tracks');
                // Audio-only file: viewers get an animated waveform as the video track
                share.canvasTrack = this.createLocalFileAudioVisual(share);
                stream = new MediaStream([share.canvasTrack, ...captured.getAudioTracks()]);
            }

            share.syncControls = () => this.updateLocalFileShareControls();
            ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'volumechange'].forEach((event) =>
                source.addEventListener(event, share.syncControls)
            );
            source.addEventListener('error', () => {
                if (this.localFileShare !== share) return;
                userLog('error', 'Unable to play this file', 'top-end', 6000);
                this.stopLocalFileShare();
            });

            const producer = await this.produce(mediaType.screen, null, false, false, { stream });
            if (this.localFileShare !== share) {
                // Stopped while publishing
                if (producer && this.producerLabel.get(mediaType.screen) === producer.id) {
                    this.closeProducer(mediaType.screen, 'stopLocalFileShare');
                }
                return false;
            }
            if (!producer) {
                this.cleanupLocalFileShare();
                return false;
            }
            console.log('[shareLocalMediaFile] Sharing file', { name: file.name, type: file.type, size: file.size });
            return true;
        } catch (err) {
            console.error('[shareLocalMediaFile] Unable to share file', err);
            if (this.localFileShare === share) this.cleanupLocalFileShare();
            userLog('error', 'This file format is not supported by your browser', 'top-end', 6000);
            return false;
        }
    }

    createLocalFileAudioVisual(share) {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        const gif = new Image();
        gif.src = image.audio;
        const name = share.file.name;
        const draw = () => {
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            if (gif.complete && gif.naturalWidth) {
                const scale = Math.min(canvas.width / gif.naturalWidth, (canvas.height - 60) / gif.naturalHeight);
                const w = gif.naturalWidth * scale;
                const h = gif.naturalHeight * scale;
                ctx.drawImage(gif, (canvas.width - w) / 2, (canvas.height - 60 - h) / 2, w, h);
            }
            ctx.fillStyle = '#fff';
            ctx.font = '20px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(name.length > 50 ? name.slice(0, 47) + '...' : name, canvas.width / 2, canvas.height - 25);
        };
        draw();
        share.canvas = canvas;
        share.drawTimer = setInterval(draw, 100);
        return canvas.captureStream(10).getVideoTracks()[0];
    }

    replaceLocalFileShareTrack(track) {
        const share = this.localFileShare;
        if (!share) return;
        if (track.kind === 'video' && share.canvasTrack) return;
        const type = track.kind === 'video' ? mediaType.screen : mediaType.audioTab;
        const producer = this.producers.get(this.producerLabel.get(type));
        if (!producer || producer.closed) {
            // Tab audio dropped while the file had ended (e.g. transport recovery): publish it again
            if (type === mediaType.audioTab && this.producerLabel.has(mediaType.screen)) {
                this.produceScreenAudio(new MediaStream([track]));
            }
            return;
        }
        if (type === mediaType.screen && 'contentHint' in track) track.contentHint = 'motion';
        producer
            .replaceTrack({ track })
            .then(() => {
                // Local preview / recording monitor hold their own single-track stream
                const elem = this.getId(producer.id);
                if (elem) elem.srcObject = new MediaStream([track]);
            })
            .catch((err) => console.warn('[localFileShare] replaceTrack failed', err));
    }

    attachLocalFileShareControls(elem) {
        const share = this.localFileShare;
        const tile = elem?.parentNode;
        if (!share || !tile) return;
        this.removeLocalFileShareControls(share);

        const bar = document.createElement('div');
        bar.className = 'fileShareControls';
        const play = this.createButton(elem.id + '__fileSharePlay', '');
        const seek = document.createElement('input');
        seek.type = 'range';
        seek.min = 0;
        seek.step = 0.1;
        seek.value = 0;
        seek.setAttribute('aria-label', 'Seek');
        const time = this.createElement(elem.id + '__fileShareTime', 'span', 'fileShareTime notranslate');
        const loop = this.createButton(elem.id + '__fileShareLoop', 'fas fa-repeat');
        const mute = this.createButton(elem.id + '__fileShareMute', '');
        const stop = this.createButton(elem.id + '__fileShareStop', 'fas fa-stop');
        bar.append(play, seek, time, loop, mute, stop);

        const { source } = share;
        play.addEventListener('click', () => {
            if (source.paused || source.ended) {
                source.play().catch((err) => console.warn('[localFileShare] Play failed', err));
            } else {
                source.pause();
            }
        });
        seek.addEventListener('input', () => {
            share.seeking = true;
            source.currentTime = Number(seek.value);
        });
        seek.addEventListener('change', () => (share.seeking = false));
        loop.addEventListener('click', () => {
            source.loop = !source.loop;
            this.updateLocalFileShareControls();
        });
        mute.addEventListener('click', () => (source.muted = !source.muted));
        stop.addEventListener('click', () => this.stopLocalFileShare());
        // Keep tile gestures (zoom, menus, pin) away from the player controls
        ['click', 'dblclick', 'wheel', 'pointerdown', 'mousedown', 'touchstart'].forEach((event) =>
            bar.addEventListener(event, (e) => e.stopPropagation(), { passive: true })
        );

        tile.appendChild(bar);
        share.ui = { bar, play, seek, time, loop, mute };
        this.updateLocalFileShareControls();

        this.setTippy(play.id, 'Play / Pause', 'top');
        this.setTippy(loop.id, 'Loop', 'top');
        this.setTippy(mute.id, 'Mute local playback (viewers still hear it)', 'top');
        this.setTippy(stop.id, 'Stop sharing file', 'top');
    }

    // Tooltips are destroyed too, or they would linger after the tile is gone
    removeLocalFileShareControls(share) {
        if (!share?.ui) return;
        share.ui.bar.querySelectorAll('button').forEach((btn) => btn._tippy?.destroy());
        share.ui.bar.remove();
        share.ui = null;
    }

    updateLocalFileShareControls() {
        const share = this.localFileShare;
        const ui = share?.ui;
        if (!ui) return;
        const { source } = share;
        const playing = !source.paused && !source.ended;
        ui.play.className = playing ? 'fas fa-pause' : 'fas fa-play';
        ui.loop.setAttribute('aria-pressed', String(source.loop));
        ui.mute.className = source.muted ? 'fas fa-volume-xmark' : 'fas fa-volume-high';
        const duration = Number.isFinite(source.duration) ? source.duration : 0;
        ui.seek.max = duration;
        if (!share.seeking) ui.seek.value = source.currentTime;
        ui.time.textContent = `${this.formatMediaTime(source.currentTime)} / ${this.formatMediaTime(duration)}`;
    }

    formatMediaTime(seconds) {
        const total = Math.max(0, Math.floor(seconds || 0));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = String(total % 60).padStart(2, '0');
        return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
    }

    stopLocalFileShare() {
        if (!this.localFileShare) return;
        if (this.producerLabel.has(mediaType.screen)) {
            // closeProducer() releases the file share too
            this.closeProducer(mediaType.screen, 'stopLocalFileShare');
        } else {
            if (this.producerLabel.has(mediaType.audioTab)) {
                this.closeProducer(mediaType.audioTab, 'stopLocalFileShare');
            }
            this.cleanupLocalFileShare();
            if (this.peer_info.peer_screen) {
                this.setIsScreen(false);
                this.event(_EVENTS.stopScreen);
            }
        }
    }

    cleanupLocalFileShare() {
        const share = this.localFileShare;
        if (!share) return;
        this.localFileShare = null;
        clearInterval(share.drawTimer);
        this.removeLocalFileShareControls(share);
        share.canvasTrack?.stop();
        share.captured?.getTracks().forEach((track) => track.stop());
        share.source.pause();
        share.source.removeAttribute('src');
        share.source.load();
        URL.revokeObjectURL(share.url);
    }

    // ####################################################
    // ROOM ACTION
    // ####################################################

    roomAction(action, emit = true, popup = true) {
        const data = {
            room_broadcasting: isBroadcastingEnabled,
            room_id: this.room_id,
            peer_id: this.peer_id,
            peer_name: this.peer_name,
            peer_uuid: this.peer_uuid,
            action: action,
            password: null,
        };
        if (emit) {
            switch (action) {
                case 'broadcasting':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'lock':
                    if (room_password) {
                        this.socket
                            .request('getPeerCounts')
                            .then(async (res) => {
                                // Only the presenter can lock the room
                                if (isPresenter || res.peerCounts == 1) {
                                    isPresenter = true;
                                    this.peer_info.peer_presenter = isPresenter;
                                    this.getId('isUserPresenter').dataset.presenter = String(!!isPresenter);
                                    data.password = room_password;
                                    this.socket.emit('roomAction', data);
                                    if (popup) this.roomStatus(action);
                                }
                            })
                            .catch((err) => {
                                console.log('Get peer counts:', err);
                            });
                    } else {
                        Swal.fire({
                            allowOutsideClick: false,
                            allowEscapeKey: false,
                            showCancelButton: true,
                            background: swalBackground,
                            imageUrl: image.locked,
                            input: 'text',
                            inputPlaceholder: 'Set room password',
                            confirmButtonText: 'Lock room',
                            cancelButtonText: 'Cancel',
                            showClass: { popup: 'animate__animated animate__fadeInDown' },
                            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                            inputValidator: (pwd) => {
                                if (!pwd) return 'Please enter the Room password';
                                this.RoomPassword = pwd;
                            },
                        }).then((result) => {
                            if (result.isConfirmed) {
                                data.password = this.RoomPassword;
                                this.socket.emit('roomAction', data);
                                this.roomStatus(action);
                            }
                        });
                    }
                    break;
                case 'unlock':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action);
                    break;
                case 'lobbyOn':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'lobbyOff':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'joinLockOn':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'joinLockOff':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'hostOnlyRecordingOn':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'hostOnlyRecordingOff':
                    this.socket.emit('roomAction', data);
                    if (popup) this.roomStatus(action, 1800);
                    break;
                case 'isBanned':
                    this.socket.emit('roomAction', data);
                    this.isBanned();
                    break;
                default:
                    break;
            }
        } else {
            this.roomStatus(action);
        }
    }

    roomStatus(action, timer = 5000) {
        switch (action) {
            case 'broadcasting':
                this.userLog(
                    timer === 1800 && isBroadcastingEnabled ? 'success' : 'info',
                    `${icons.room} BROADCASTING ${isBroadcastingEnabled ? 'On' : 'Off'}`,
                    'top-end',
                    timer
                );
                break;
            case 'lock':
                if (!isPresenter) return;
                this.sound('locked');
                this.event(_EVENTS.roomLock);
                this.userLog('info', `${icons.lock} Room password set`, 'top-end');
                break;
            case 'unlock':
                if (!isPresenter) return;
                this.userLog('info', `${icons.unlock} Room password removed`, 'top-end');
                this.event(_EVENTS.roomUnlock);
                break;
            case 'lobbyOn':
                this.event(_EVENTS.lobbyOn);
                this.userLog(timer === 1800 ? 'success' : 'info', `${icons.lobby} Lobby is enabled`, 'top-end', timer);
                break;
            case 'lobbyOff':
                this.event(_EVENTS.lobbyOff);
                this.userLog('info', `${icons.lobby} Lobby is disabled`, 'top-end', timer);
                break;
            case 'joinLockOn':
                this.event(_EVENTS.joinLockOn);
                this.userLog(
                    timer === 1800 ? 'success' : 'info',
                    `${icons.lock} The room is locked, no new participants can join`,
                    'top-end',
                    timer
                );
                break;
            case 'joinLockOff':
                this.event(_EVENTS.joinLockOff);
                this.userLog(
                    'info',
                    `${icons.unlock} The room is unlocked, new participants can join`,
                    'top-end',
                    timer
                );
                break;
            case 'hostOnlyRecordingOn':
                this.event(_EVENTS.hostOnlyRecordingOn);
                this.userLog(
                    timer === 1800 ? 'success' : 'info',
                    `${icons.recording} Host only recording is enabled`,
                    'top-end',
                    timer
                );
                break;
            case 'hostOnlyRecordingOff':
                this.event(_EVENTS.hostOnlyRecordingOff);
                this.userLog('info', `${icons.recording} Host only recording is disabled`, 'top-end', timer);
                break;
            default:
                break;
        }
    }

    roomMessage(action, active = false) {
        const status = active ? 'ON' : 'OFF';
        const notifySwitch = (message) => this.userLog(active ? 'success' : 'info', message, 'top-end', 1800);
        // These rules are blocks, shown as what the guests can use: same wording as their switch
        const guestStatus = active ? 'OFF' : 'ON';
        const notifyGuests = (message) => this.userLog(active ? 'info' : 'success', message, 'top-end', 1800);
        this.sound('switch');
        switch (action) {
            case 'toggleVideoMirror':
                notifySwitch(`${icons.mirror} Video mirror ${status}`);
                break;
            case 'pitchBar':
                notifySwitch(`${icons.pitchBar} Audio pitch bar ${status}`);
                break;
            case 'speakingHighlight':
                notifySwitch(`${icons.speakingHighlight} Active speaker highlight ${status}`);
                break;
            case 'sounds':
                notifySwitch(`${icons.sounds} Sounds notification ${status}`);
                break;
            case 'ptt':
                notifySwitch(`${icons.ptt} Push to talk ${status}`);
                break;
            case 'notify':
                notifySwitch(`${icons.share} Share room on join ${status}`);
                break;
            case 'hostOnlyRecording':
                notifySwitch(`${icons.recording} Only host recording ${status}`);
                break;
            case 'showChat':
                notifySwitch(`${icons.chat} Auto-open chat ${status}`);
                break;
            case 'speechMessages':
                notifySwitch(`${icons.speech} Read incoming messages aloud ${status}`);
                break;
            case 'transcriptShowOnMsg':
                notifySwitch(`${icons.transcript} Auto-open transcript ${status}`);
                break;
            case 'transcriptSendToAll':
                active
                    ? notifySwitch(`${icons.transcript} Transcription will be sent to all participants`)
                    : notifySwitch(`${icons.transcript} Transcription will not be sent to participants`);
                break;
            case 'video_start_privacy':
                notifySwitch(`${icons.moderator} Moderator: everyone starts in privacy mode ${status}`);
                break;
            case 'audio_start_muted':
                notifySwitch(`${icons.moderator} Moderator: everyone starts muted ${status}`);
                break;
            case 'video_start_hidden':
                notifySwitch(`${icons.moderator} Moderator: everyone starts hidden ${status}`);
                break;
            case 'noise_suppression_start_off':
                notifySwitch(`${icons.moderator} Moderator: everyone starts without noise suppression ${status}`);
                break;
            case 'audio_cant_unmute':
                notifySwitch(`${icons.moderator} Moderator: everyone can't unmute themselves ${status}`);
                break;
            case 'video_cant_unhide':
                notifySwitch(`${icons.moderator} Moderator: everyone can't unhide themselves ${status}`);
                break;
            case 'screen_cant_share':
                notifyGuests(`${icons.moderator} Guests: screen sharing ${guestStatus}`);
                break;
            case 'screen_annotations_cant_draw':
                notifySwitch(`${icons.moderator} Moderator: only presenters can draw screen annotations ${status}`);
                break;
            case 'chat_cant_privately':
                notifySwitch(`${icons.moderator} Moderator: everyone can't chat privately ${status}`);
                break;
            case 'chat_cant_publicly':
                notifySwitch(`${icons.moderator} Moderator: everyone can't chat publicly ${status}`);
                break;
            case 'chat_cant_save':
                notifySwitch(`${icons.moderator} Moderator: only presenters can save the chat ${status}`);
                break;
            case 'files_cant_share':
                notifyGuests(`${icons.moderator} Guests: file sharing ${guestStatus}`);
                break;
            case 'editor_cant_save':
                notifySwitch(`${icons.moderator} Moderator: only presenters can save or copy the editor ${status}`);
                break;
            case 'whiteboard_cant_save':
                notifySwitch(`${icons.moderator} Moderator: only presenters can save the whiteboard ${status}`);
                break;
            case 'media_cant_sharing':
                notifyGuests(`${icons.moderator} Guests: media sharing ${guestStatus}`);
                break;
            case 'media_cant_control':
                notifySwitch(
                    `${icons.moderator} Moderator: only presenters and the sharer control shared media ${status}`
                );
                break;
            case 'polls_cant_create':
                notifySwitch(`${icons.moderator} Moderator: only presenter can create/edit/delete polls ${status}`);
                break;
            case 'chat_cant_use':
                notifyGuests(`${icons.moderator} Guests: chat ${guestStatus}`);
                break;
            case 'polls_cant_use':
                notifyGuests(`${icons.moderator} Guests: polls and quizzes ${guestStatus}`);
                break;
            case 'whiteboard_cant_use':
                notifyGuests(`${icons.moderator} Guests: whiteboard ${guestStatus}`);
                break;
            case 'editor_cant_use':
                notifyGuests(`${icons.moderator} Guests: editor ${guestStatus}`);
                break;
            case 'snapshot_cant_take':
                notifyGuests(`${icons.moderator} Guests: snapshots ${guestStatus}`);
                break;
            case 'reactions_cant_send':
                notifyGuests(`${icons.moderator} Guests: reactions ${guestStatus}`);
                break;
            case 'hand_cant_raise':
                notifyGuests(`${icons.moderator} Guests: raise hand ${guestStatus}`);
                break;
            case 'transcription_cant_use':
                notifyGuests(`${icons.moderator} Guests: transcription ${guestStatus}`);
                break;
            case 'disconnect_all_on_leave':
                notifySwitch(`${icons.moderator} Moderator: disconnect all on leave room ${status}`);
                break;
            case 'everyone_follows_me':
                notifySwitch(`${icons.moderator} Moderator: everyone follows me ${status}`);
                break;
            case 'recSyncServer':
                active
                    ? this.showRecServerSideAdvice()
                    : notifySwitch(`${icons.recording} Server sync recording ${status}`);
                break;
            case 'customThemeKeep':
                notifySwitch(`${icons.theme} Custom theme keep ${status}`);
                break;
            case 'save_room_notifications':
                this.userLog('success', 'Room notifications saved successfully', 'top-end');
                break;
            default:
                break;
        }
    }

    // Changed by another presenter
    syncHostOnlyRecording(status) {
        if (!isPresenter) return;
        hostOnlyRecording = status;
        switchHostOnlyRecording.checked = status;
        refreshGuestPreset();
    }

    async roomPassword(data) {
        switch (data.password) {
            case 'OK':
                this.RoomPasswordValid = true;
                // The server admits the peer only on 'join', the password just unlocks it for this socket
                await this.join(this.joinData);
                break;
            case 'KO':
                this.RoomPasswordValid = false;
                this.roomIsLocked();
                break;
            default:
                break;
        }
    }

    // ####################################################
    // ROOM LOBBY
    // ####################################################

    async roomLobby(data) {
        console.log('LOBBY--->', data);
        switch (data.lobby_status) {
            case 'waiting':
                if (!isRulesActive || isPresenter) {
                    const { peer_id, peer_name, peer_avatar } = data;
                    this.lobbyAddPear({ peer_id, peer_name, peer_avatar });
                    this.userLog('info', peer_name + ' wants to join the meeting', 'top-end');
                }
                break;
            case 'accept':
                if (this.lobbyRemovePearForPresenter(data)) {
                    return;
                }
                this.RoomLobbyAccepted = true;
                // Close the waiting popup, otherwise it stays open and blocks the toast queue
                Swal.close();
                await this.joinAllowed(data.room);
                bottomButtons.style.display = 'flex';
                this.showLobbyDecision('accept');
                break;
            case 'reject':
                if (this.lobbyRemovePearForPresenter(data)) {
                    return;
                }
                this.RoomLobbyAccepted = false;
                this.showLobbyDecision('reject');
                break;
            default:
                break;
        }
    }

    lobbyRemovePearForPresenter(data) {
        const peers_id = data.peers_id?.length > 0 ? data.peers_id : [data.peer_id];

        // This current pear is in lobby accept request
        // It means that most probably we this pear is eaitin in lobby right now
        // so no need to update lobby list UI modal since there is no one
        if (peers_id.includes(this.peer_id)) {
            return false;
        }

        for (const peer_id of peers_id) {
            this.lobbyRemovePear(peer_id);
        }
        return true;
    }

    lobbyAction(button, lobby_status) {
        const peer_id = button.dataset.peerId;
        const lobbyPeer = this.lobbyPears[peer_id];
        if (!lobbyPeer) return;

        const data = {
            room_id: this.room_id,
            peer_id: peer_id,
            peer_name: lobbyPeer.peer_name,
            lobby_status: lobby_status,
            broadcast: true,
        };
        this.socket.emit('roomLobby', data);
        this.lobbyRemovePear(peer_id);
    }

    lobbyAcceptAll() {
        const lobbyPearsIds = this.lobbyGetPeerIds();
        console.log('lobbyAcceptAll', lobbyPearsIds, lobbyPearsIds.length);
        if (lobbyPearsIds.length > 0) {
            const data = this.lobbyGetData('accept', lobbyPearsIds);
            this.socket.emit('roomLobby', data);
            this.lobbyRemoveAll();
        } else {
            this.userLog('info', 'No participants in lobby detected', 'top-end');
        }
    }

    lobbyRejectAll() {
        const lobbyPearsIds = this.lobbyGetPeerIds();
        if (lobbyPearsIds.length > 0) {
            const data = this.lobbyGetData('reject', lobbyPearsIds);
            this.socket.emit('roomLobby', data);
            this.lobbyRemoveAll();
        } else {
            this.userLog('info', 'No participants in lobby detected', 'top-end');
        }
    }

    lobbyRemoveAll() {
        this.lobbyPears = {};
        this.lobbyRefreshUi();
    }

    lobbyRemoveMe(peer_id) {
        this.lobbyRemovePear(peer_id);
    }

    lobbyAddPear(data) {
        this.lobbyPears[data.peer_id] = data;
        this.lobbyRefreshUi();
    }

    lobbyRemovePear(peer_id) {
        delete this.lobbyPears[peer_id];
        this.lobbyRefreshUi();
    }

    lobbyRefreshUi() {
        let lobbyTr = this.getId('lobbyTbTemplate').innerHTML;
        const lobbyTb = this.getId('lobbyTb');
        const lobbyAvatars = [];

        for (const peer_id of Object.keys(this.lobbyPears)) {
            const { peer_name, peer_avatar } = this.lobbyPears[peer_id];
            // Security: escape for HTML attribute/text contexts (filterXSS does not encode quotes).
            const displayName = this.sanitizeHtml(peer_name);
            const safePeerId = this.sanitizeHtml(peer_id);

            const avatarImg =
                peer_avatar && this.isValidAvatarURL(peer_avatar)
                    ? peer_avatar
                    : this.isValidEmail(peer_name)
                      ? this.genGravatar(peer_name, 32)
                      : this.genAvatarSvg(peer_name, 32);
            lobbyAvatars.push(avatarImg);

            const lobbyAcceptId = `${displayName}___${safePeerId}___lobbyAccept`;
            const lobbyRejectId = `${displayName}___${safePeerId}___lobbyReject`;

            lobbyTr += `
            <tr id='${safePeerId}' class='lobby-row'>
                <td class='lobby-cell lobby-cell--avatar'>
                    <img class='lobby-avatar-img' alt="${displayName}" />
                </td>
                <td class='lobby-cell lobby-cell--user'>
                    <div class='lobby-user-meta'>
                        <span class='lobby-user-name'>${displayName}</span>
                        <span class='lobby-user-status'>Waiting in lobby</span>
                    </div>
                </td>
                <td class='lobby-cell lobby-cell--action'>
                    <button
                        id='${lobbyAcceptId}'
                        data-peer-id='${safePeerId}'
                        class='lobby-action-btn lobby-action-btn--accept'
                        onclick="rc.lobbyAction(this, 'accept')"
                        aria-label='Accept ${displayName}'
                    >${_PEER.acceptPeer}</button>
                </td>
                <td class='lobby-cell lobby-cell--action'>
                    <button
                        id='${lobbyRejectId}'
                        data-peer-id='${safePeerId}'
                        class='lobby-action-btn lobby-action-btn--reject'
                        onclick="rc.lobbyAction(this, 'reject')"
                        aria-label='Reject ${displayName}'
                    >${icons.times}</button>
                </td>
            </tr>
            `;

            if (!this.isMobileDevice) {
                setTippy(lobbyAcceptId, 'Accept', 'top');
                setTippy(lobbyRejectId, 'Reject', 'top');
            }
        }
        lobbyTb.innerHTML = lobbyTr;
        // Avatars may be peer supplied: set them as DOM attributes, never inside the HTML string
        lobbyTb.querySelectorAll('img.lobby-avatar-img').forEach((img, i) => img.setAttribute('src', lobbyAvatars[i]));
        lobbyHeaderTitle.innerText = 'Lobby users (' + this.lobbyParticipantsCount() + ')';
        this.lobbyToggle();
    }

    lobbyParticipantsCount() {
        return Object.keys(this.lobbyPears).length;
    }

    lobbyGetPeerIds() {
        return Object.keys(this.lobbyPears);
    }

    lobbyGetData(status, peers_id = []) {
        return {
            room_id: this.room_id,
            peer_id: this.peer_id,
            peer_name: this.peer_name,
            peers_id: peers_id,
            lobby_status: status,
            broadcast: true,
        };
    }

    lobbyToggle() {
        const isAllowed = !isRulesActive || isPresenter;
        if (this.lobbyParticipantsCount() > 0 && isAllowed) {
            lobby.style.display = 'block';
            lobby.style.top = '50%';
            lobby.style.left = '50%';
            if (this.isMobileDevice) {
                lobby.style.width = '100%';
                lobby.style.height = '100%';
            }
            this.sound('lobby');
        } else {
            lobby.style.display = 'none';
        }
    }

    // ####################################################
    // HANDLE ROOM ACTION
    // ####################################################

    roomInvalid() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.forbidden,
            title: 'Oops, Room not valid',
            text: 'Invalid Room name! Path traversal pattern detected!',
            confirmButtonText: `OK`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(() => {
            openURL(`/`);
        });
    }

    userRoomNotAllowed() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.forbidden,
            title: 'Oops, Room not allowed',
            text: 'This room is not allowed for this user',
            confirmButtonText: `OK`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(() => {
            openURL(`/`); // Select the new allowed room name for this user and login to join
        });
    }

    userUnauthorized(loginURL = `/login/?room=${encodeURIComponent(this.room_id)}`) {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.forbidden,
            title: 'Oops, Unauthorized',
            text: 'The host has user authentication enabled',
            confirmButtonText: `Login`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(() => {
            // Login required to join room
            endRoomSession();
            openURL(loginURL);
        });
    }

    unlockTheRoom() {
        if (room_password) {
            this.RoomPassword = room_password;
            let data = {
                action: 'checkPassword',
                password: this.RoomPassword,
            };
            this.socket.emit('roomAction', data);
        } else {
            Swal.fire({
                allowOutsideClick: false,
                allowEscapeKey: false,
                background: swalBackground,
                imageUrl: image.locked,
                title: 'Oops, Room is Locked',
                input: 'text',
                inputPlaceholder: 'Enter the Room password',
                confirmButtonText: `OK`,
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                inputValidator: (pwd) => {
                    if (!pwd) return 'Please enter the Room password';
                    this.RoomPassword = pwd;
                },
            }).then(() => {
                let data = {
                    action: 'checkPassword',
                    password: this.RoomPassword,
                };
                this.socket.emit('roomAction', data);
            });
        }
    }

    roomJoinLocked() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.locked,
            title: 'Oops, Room is Locked',
            text: 'The host has locked the room, new participants are not allowed to join.',
            confirmButtonText: `OK`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(() => {
            openURL('/');
        });
    }

    roomTimeLimitReached() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            icon: 'warning',
            title: 'Time Limit Reached',
            text: 'The room has reached its time limit and is closing, new participants are not allowed to join.',
            confirmButtonText: `OK`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(() => {
            openURL('/');
        });
    }

    roomIsLocked() {
        this.sound('eject');
        this.event(_EVENTS.roomLock);
        console.log('Room is Locked, try with another one');
        Swal.fire({
            allowOutsideClick: false,
            background: swalBackground,
            position: 'center',
            imageUrl: image.locked,
            title: 'Oops, Wrong Room Password',
            text: 'The room is locked, try with another one.',
            showDenyButton: false,
            confirmButtonText: `Ok`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) this.exit();
        });
    }

    presenterNotInRoom() {
        this.sound('lobby');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            showDenyButton: true,
            showConfirmButton: false,
            background: swalBackground,
            icon: 'warning',
            title: 'Lobby enabled and no presenter available',
            text: 'A presenter is required to start the meeting. Please try joining again later.',
            denyButtonText: `Leave room`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            timer: 6000,
            timerProgressBar: true,
        }).then(() => {
            this.exit();
        });
    }

    waitJoinConfirm() {
        this.sound('lobby');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            showDenyButton: true,
            showConfirmButton: false,
            background: swalBackground,
            title: 'Room has lobby enabled',
            html: renderRoomTemplate('popupLobbyWaitJoinTemplate'),
            confirmButtonText: `Ok`,
            denyButtonText: `Leave room`,
            customClass: {
                popup: 'lobby-join-popup',
                htmlContainer: 'lobby-join-popup-html',
                denyButton: 'lobby-join-popup-deny',
            },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                bottomButtons.style.display = 'none';
            } else if (result.isDenied) {
                this.exit();
            }
        });
    }

    showLobbyDecision(status) {
        const isAccepted = status === 'accept';

        if (isAccepted) {
            return showSwalToast({
                toast: true,
                position: 'top',
                showCloseButton: true,
                showConfirmButton: false,
                timer: 2800,
                timerProgressBar: true,
                background: swalBackground,
                html: renderRoomTemplate('popupLobbyAcceptTemplate'),
                customClass: {
                    popup: 'lobby-join-toast lobby-join-toast--accept',
                    htmlContainer: 'lobby-join-toast-html',
                },
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            });
        }

        this.sound('eject');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: true,
            showDenyButton: false,
            showConfirmButton: true,
            background: swalBackground,
            title: 'Request declined',
            html: renderRoomTemplate('popupLobbyRejectTemplate'),
            confirmButtonText: `Leave room`,
            customClass: {
                popup: 'lobby-join-popup lobby-join-popup--reject',
                htmlContainer: 'lobby-join-popup-html lobby-join-outcome-html',
                confirmButton: 'lobby-join-popup-confirm lobby-join-popup-confirm--reject',
            },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                this.exit();
            }
        });
    }

    isBanned() {
        this.sound('alert');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            showDenyButton: false,
            showConfirmButton: true,
            background: swalBackground,
            imageUrl: image.banned,
            imageWidth: 128,
            imageHeight: 128,
            title: 'Banned',
            text: 'You are banned from this room!',
            confirmButtonText: `Ok`,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(() => {
            this.exit();
        });
    }

    // ####################################################
    // HANDLE AUDIO VOLUME
    // ####################################################

    handleAudioVolume(data) {
        //console.log('Active speaker', data);

        const { peer_id, peer_name, audioVolume } = data;
        const audioVolumeTmp = audioVolume * 10; //10-100
        // Rings say who is speaking, the meter says how loud (height only); the header mic icon stays neutral

        this.markSpeaking(peer_id);
        if (isSpeakingHighlightEnabled) this.handleSpeakingTile(peer_id);
        this.handleSpeakingParticipant(peer_id);

        if (!isPitchBarEnabled) {
            const peerVideo = this.getName(peer_id);
            const peerAvatarImg = this.getId(peer_id + '__img');
            const ring = '0 0 0 2px var(--speaking-outline)';
            if (peerAvatarImg) {
                this.applyBoxShadowEffect(peerAvatarImg, ring);
            }
            if (peerVideo && peerVideo.classList.contains('videoCircle')) {
                this.applyBoxShadowEffect(peerVideo, ring);
            }
            return;
        }
        // Camera and screen tiles of the same peer share the bar id, so update every match (getId returns only the first)
        const bars = [...document.querySelectorAll('.speechbar > .bar')].filter(
            (pb) => pb.id === peer_id + '_pitchBar' || pb.id === peer_id + '__pitchBar'
        );
        bars.forEach((pb) => {
            pb.style.height = audioVolumeTmp + '%';
            pb.parentElement.classList.add('metering');
        });

        if (!this._audioVolumeTimers) this._audioVolumeTimers = new Map();
        if (this._audioVolumeTimers.has(peer_id)) {
            clearTimeout(this._audioVolumeTimers.get(peer_id));
        }
        this._audioVolumeTimers.set(
            peer_id,
            setTimeout(() => {
                bars.forEach((pb) => {
                    pb.style.height = '0%';
                    pb.parentElement.classList.remove('metering');
                });
                this._audioVolumeTimers.delete(peer_id);
            }, 200)
        );
    }

    // Camera tiles of a peer: grid (.Camera), pinned (.pinned-video-container) or screen-share overlay; screen tiles skipped
    getSpeakingTiles(peerId) {
        const tiles = [];
        [this.videoMediaContainer, this.videoPinMediaContainer].forEach((container) => {
            container?.querySelectorAll('[data-peer-id]').forEach((tile) => {
                if (tile.dataset.peerId === peerId && tile.dataset.mediaType !== mediaType.screen) tiles.push(tile);
            });
        });
        return tiles;
    }

    // audioVolume arrives every ~100ms while a peer talks: hold the border briefly so short pauses don't flicker it
    handleSpeakingTile(peerId, holdMs = 600) {
        if (!peerId) return;
        if (!this._speakingTileTimers) this._speakingTileTimers = new Map();
        this.getSpeakingTiles(peerId).forEach((tile) => tile.classList.add('speaking'));
        clearTimeout(this._speakingTileTimers.get(peerId));
        this._speakingTileTimers.set(
            peerId,
            setTimeout(() => {
                this.getSpeakingTiles(peerId).forEach((tile) => tile.classList.remove('speaking'));
                this._speakingTileTimers.delete(peerId);
            }, holdMs)
        );
    }

    clearSpeakingTiles() {
        this._speakingTileTimers?.forEach((timer) => clearTimeout(timer));
        this._speakingTileTimers?.clear();
        document.querySelectorAll('[data-peer-id].speaking').forEach((tile) => tile.classList.remove('speaking'));
    }

    // Participants list: ring around the avatar and mixer bars in place of the mic icon, held like the tile border
    // Recent speakers keep their tile when the server limits how many tiles are shown
    markSpeaking(peerId) {
        if (!peerId) return;
        if (!this.lastSpokeAt) this.lastSpokeAt = new Map();
        this.lastSpokeAt.set(peerId, Date.now());
        if (typeof refreshTilesLimitForSpeaker === 'function') refreshTilesLimitForSpeaker(peerId);
    }

    handleSpeakingParticipant(peerId, holdMs = 600) {
        if (!peerId) return;
        if (!this._speakingParticipantTimers) this._speakingParticipantTimers = new Map();
        this.setParticipantSpeaking(peerId, true);
        clearTimeout(this._speakingParticipantTimers.get(peerId));
        this._speakingParticipantTimers.set(
            peerId,
            setTimeout(() => {
                this._speakingParticipantTimers.delete(peerId);
                this.setParticipantSpeaking(peerId, false);
            }, holdMs)
        );
    }

    setParticipantSpeaking(peerId, speaking) {
        const item = this.getId('participantsList')?.querySelector(`li[id="${CSS.escape(peerId)}"]`);
        if (item) item.classList.toggle('speaking', speaking);

        // Spans, not <i>: mute handling reads the mic state from the button's first <i>
        const audioIcon = this.getId(peerId + '___pAudio')?.querySelector('.participant-action-icon');
        if (!audioIcon) return;
        audioIcon.classList.toggle('speaking', speaking);
        if (speaking && !audioIcon.querySelector('.participant-speaking-bars')) {
            const bars = document.createElement('span');
            bars.className = 'participant-speaking-bars';
            bars.setAttribute('aria-hidden', 'true');
            for (let i = 0; i < 4; i++) bars.appendChild(document.createElement('span'));
            audioIcon.appendChild(bars);
        }
    }

    // The participants list is re-rendered via innerHTML: restore peers that are still speaking
    refreshSpeakingParticipants() {
        this._speakingParticipantTimers?.forEach((_, peerId) => this.setParticipantSpeaking(peerId, true));
    }

    // Held like the tile ring: volume updates keep it on, so it fades out once instead of flashing every update
    applyBoxShadowEffect(element, boxShadow, holdMs = 600) {
        if (!element) return;
        if (!this._boxShadowTimers) this._boxShadowTimers = new WeakMap();
        element.style.boxShadow = boxShadow;
        clearTimeout(this._boxShadowTimers.get(element));
        this._boxShadowTimers.set(
            element,
            setTimeout(() => {
                element.style.boxShadow = 'none';
                this._boxShadowTimers.delete(element);
            }, holdMs)
        );
    }

    // ####################################################
    // HANDLE PEERS AUDIO VOLUME
    // ####################################################

    handleCV(volumeInputId) {
        this.handleVolumeControl(null, volumeInputId, true); // Consumer
    }

    handlePV(audioElementId, volumeInputId) {
        this.handleVolumeControl(audioElementId, volumeInputId, false); // Producer
    }

    // Local-only volume for a peer's shared tab/system audio (not broadcast, unlike the mic volume)
    handleScreenAudioVolume(volumeInput) {
        const updateVolume = () => {
            const audioPlayer = this.getId(this.audioConsumers.get(volumeInput.id));
            if (audioPlayer) this.setAudioVolume(audioPlayer, volumeInput.value / 100);
        };
        this.addVolumeEventListeners(volumeInput, updateVolume);
        this.syncScreenAudioVolume(volumeInput.id);
    }

    // The screen video and its audio are separate consumers that can arrive or leave in any order
    syncScreenAudioVolume(volumeInputId) {
        const volumeInput = this.getId(volumeInputId);
        if (!volumeInput) return;
        const audioPlayer = this.getId(this.audioConsumers.get(volumeInputId));
        const toggle = audioPlayer ? show : hide;
        [volumeInput, volumeInput._barItem, volumeInput._dropdownItem].forEach((elem) => elem && toggle(elem));
        if (audioPlayer) this.setAudioVolume(audioPlayer, volumeInput.value / 100);
    }

    setAV(audioElementId, volumeElementId, volumeValue, isConsumer = false) {
        const volumeInput = this.getId(volumeElementId);
        const audioPlayer = this.getId(audioElementId);
        const volume = volumeValue / 100;

        if (volumeInput && audioPlayer) {
            console.log('Setting audio volume:', volumeValue);
            volumeInput.value = volumeValue;
            if (!audioPlayer.muted) {
                if (isConsumer) {
                    this.toggleVolumeInput(volumeInput, volumeValue);
                }
                this.setAudioVolume(audioPlayer, volume);
            } else {
                console.log('Audio player is muted, volume not adjusted.');
            }
        }
    }

    toggleVolumeInput(volumeInput, volumeValue) {
        /* 
            If the producer has changed the volume from the default value of 100,
            disable the volume input control on the consumer side to prevent further adjustments.
            Otherwise, keep the input enabled if the volume is still at 100.
        */
        volumeInput.disabled = volumeValue < 100;
    }

    handleVolumeControl(audioElementId, volumeInputId, isConsumer = true) {
        const audioPlayer = this.getId(isConsumer ? this.audioConsumers.get(volumeInputId) : audioElementId);
        const inputElement = this.getId(volumeInputId);

        if (inputElement && audioPlayer) {
            //
            // Check if audio is enabled/disabled
            const isAudioEnabled = isConsumer
                ? !audioPlayer.muted && audioPlayer.volume > 0
                : this.peer_info.peer_audio;

            isAudioEnabled ? show(inputElement) : hide(inputElement);
            inputElement.value = 100;

            let volumeUpdateTimeout;

            const updateVolume = () => {
                const volume = inputElement.value / 100;
                this.setAudioVolume(audioPlayer, volume);

                // The volume a listener sets for a participant is local, only the producer shares its own
                if (isConsumer) return;

                // Update producer audio volume
                this.peer_info.peer_audio_volume = inputElement.value;

                // Clear any existing timeout to prevent sending too frequently
                if (volumeUpdateTimeout) {
                    clearTimeout(volumeUpdateTimeout);
                }

                // Set a timeout to send the update after 0.5 second
                volumeUpdateTimeout = setTimeout(() => {
                    // Prepare the command to update peer volume
                    const cmd = {
                        type: 'peerAudio',
                        peer_name: this.peer_name,
                        audioProducerId: this.audioProducerId,
                        volumeInputId: volumeInputId,
                        volume: volume,
                        broadcast: true,
                    };
                    this.emitCmd(cmd);
                }, 500); // 0.5 second delay
            };

            this.addVolumeEventListeners(inputElement, updateVolume);
        }
    }

    setAudioVolume(audioPlayer, volume) {
        if (audioPlayer) {
            // Never unmute local producer audio elements (prevents echo/feedback)
            const isLocalProducer = audioPlayer.getAttribute('name') === 'LOCAL-AUDIO';
            if (isLocalProducer) {
                audioPlayer.muted = true;
                audioPlayer.volume = 0;
                return;
            }
            audioPlayer.dataset.peerVolume = volume;
            this.applyOutputVolume(audioPlayer);
        }
    }

    // ####################################################
    // MASTER OUTPUT (SPEAKER) VOLUME
    // ####################################################

    getOutputAudioElements() {
        const elements = Array.from(this.remoteAudioEl?.querySelectorAll('audio') || []);
        if (this.videoAIElement) elements.push(this.videoAIElement);
        return elements;
    }

    setMasterOutputVolume(volume) {
        const value = Number(volume);
        this.masterOutputVolume = Math.min(1, Math.max(0, isNaN(value) ? 1 : value));
        this.getOutputAudioElements().forEach((elem) => this.applyOutputVolume(elem));
    }

    applyOutputVolume(audioPlayer) {
        if (!audioPlayer) return;

        const peerVolume = audioPlayer.dataset.peerVolume !== undefined ? Number(audioPlayer.dataset.peerVolume) : 1;
        const volume = Math.min(1, Math.max(0, (isNaN(peerVolume) ? 1 : peerVolume) * this.masterOutputVolume));

        const gainNode = this.getOutputGainNode(audioPlayer, volume);
        if (gainNode) {
            gainNode.gain.value = volume;
            return;
        }

        if (this.isMobileDevice) {
            audioPlayer.muted = volume === 0;
            if (!audioPlayer.muted) {
                // Adjust playback rate as volume on mobile devices
                audioPlayer.playbackRate = Math.max(0.1, volume);
            }
        } else {
            // Set volume directly on desktop devices
            audioPlayer.volume = volume;
        }
    }

    canSetElementVolume() {
        if (this._elementVolumeWritable === undefined) {
            const probe = document.createElement('audio');
            try {
                probe.volume = 0.5;
            } catch {
                // ignore, handled by the read back below
            }
            this._elementVolumeWritable = probe.volume === 0.5;
        }
        return this._elementVolumeWritable;
    }

    getOutputAudioContext() {
        if (!this._outputAudioContext) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return null;
            this._outputAudioContext = new AudioContextClass();
        }
        if (this._outputAudioContext.state === 'suspended') {
            this._outputAudioContext.resume().catch((err) => console.warn('Output AudioContext resume', err));
        }
        return this._outputAudioContext;
    }

    getOutputGainNode(elem, volume) {
        if (elem._outputGainNode) return elem._outputGainNode;

        // Web Audio routing is engaged lazily and only where HTMLMediaElement.volume is
        // read-only (iOS), so the default full-volume output path stays untouched elsewhere.
        if (volume >= 1 || elem._outputGainUnavailable || this.canSetElementVolume()) return null;

        const audioContext = this.getOutputAudioContext();
        if (!audioContext) {
            elem._outputGainUnavailable = true;
            return null;
        }

        try {
            const source = audioContext.createMediaElementSource(elem);
            const gainNode = audioContext.createGain();
            source.connect(gainNode);
            gainNode.connect(audioContext.destination);
            elem._outputGainNode = gainNode;
            return gainNode;
        } catch (err) {
            console.error('Create output gain node error', err);
            elem._outputGainUnavailable = true;
            return null;
        }
    }

    handlePeerAudio(cmd) {
        console.log('handlePeerAudio', { cmd });

        const { volumeInputId, audioProducerId, volume } = cmd;

        const volumeInput = this.getId(volumeInputId);

        if (!volumeInput || !audioProducerId) return;

        volumeInput.value = volume * 100;

        this.handleConsumerAudio(audioProducerId, volume);
        this.toggleVolumeInput(volumeInput, volumeInput.value);
    }

    handleConsumerAudio(audioProducerId, volume) {
        const consumerAudioId = this.getConsumerIdByProducerId(audioProducerId);
        if (!consumerAudioId) return;

        const consumerAudioPlayer = this.getId(consumerAudioId);
        if (!consumerAudioPlayer) return;

        this.setAudioVolume(consumerAudioPlayer, volume);

        console.log('handleConsumerPeerAudio', { consumerAudioId, consumerAudioPlayer });
    }

    addVolumeEventListeners(inputElement, updateVolumeCallback) {
        inputElement.addEventListener('input', updateVolumeCallback);
        inputElement.addEventListener('change', updateVolumeCallback);

        if (this.isMobileDevice) {
            inputElement.addEventListener('touchstart', updateVolumeCallback);
            inputElement.addEventListener('touchmove', updateVolumeCallback);
        }
    }

    // ####################################################
    // HANDLE DOMINANT SPEAKER
    // ###################################################

    handleDominantSpeakerFocus(peerId, timeout = 10000) {
        const mediaElement = this.getParticipantMediaElementByPeerId(peerId);
        const videoContainer = mediaElement?.closest('.Camera');

        console.log('handleDominantSpeakerFocus', { peerId, mediaElementId: mediaElement?.id });

        if (!mediaElement || !videoContainer) return;

        // Track the currently focused video container
        if (!this._dominantSpeakerState) {
            this._dominantSpeakerState = { prevMediaElementId: null, timeout: null };
        }

        // Remove focus mode from previous dominant speaker if any
        if (
            this._dominantSpeakerState.prevMediaElementId &&
            this._dominantSpeakerState.prevMediaElementId !== mediaElement.id
        ) {
            const prevMediaElement = this.getId(this._dominantSpeakerState.prevMediaElementId);
            const prevVideoContainer = prevMediaElement?.closest('.Camera');
            const prevFocusBtn = this.getId(this._dominantSpeakerState.prevMediaElementId + '__hideALL');
            if (prevVideoContainer?.hasAttribute('focus-mode')) {
                this.toggleFocusMode(prevVideoContainer.id, prevFocusBtn);
            }
        }

        // Set focus mode for the new dominant speaker
        const focusBtn = this.getId(mediaElement.id + '__hideALL');
        if (!videoContainer.hasAttribute('focus-mode')) {
            this.toggleFocusMode(videoContainer.id, focusBtn);
        }

        // Update the state
        this._dominantSpeakerState.prevMediaElementId = mediaElement.id;

        // Clear any previous timeout
        if (this._dominantSpeakerState.timeout) {
            clearTimeout(this._dominantSpeakerState.timeout);
        }

        // Set a timeout to remove focus after 'timeout' seconds of inactivity
        this._dominantSpeakerState.timeout = setTimeout(() => {
            // Remove focus mode if still focused
            if (this._dominantSpeakerState.prevMediaElementId) {
                const prevMediaElement = this.getId(this._dominantSpeakerState.prevMediaElementId);
                const prevVideoContainer = prevMediaElement?.closest('.Camera');
                const prevFocusBtn = this.getId(this._dominantSpeakerState.prevMediaElementId + '__hideALL');
                if (prevVideoContainer?.hasAttribute('focus-mode')) {
                    this.toggleFocusMode(prevVideoContainer.id, prevFocusBtn);
                }
                this._dominantSpeakerState.prevMediaElementId = null;
            }
        }, timeout); // 10 seconds
    }

    handleDominantSpeakerPin(peerId) {
        // A pinned whiteboard or editor is the shared focus: speakers don't replace it
        if (['whiteboard', 'editorRoom'].includes(this.pinnedVideoPlayerId)) return;
        const mediaElement = this.getParticipantMediaElementByPeerId(peerId);
        const pinButton = mediaElement ? this.getId(`${mediaElement.id}__pin`) : null;
        if (!pinButton || this.pinnedVideoPlayerId === mediaElement.id) return;

        // Automatic speaker switches must not play the pin/unpin click sound
        const wasPinSoundMuted = this.isPinSoundMuted;
        this.isPinSoundMuted = true;
        this.isApplyingDominantSpeaker = true;
        this.isApplyingParticipantViewMode = true;
        try {
            this.clearVideoFocusMode(false);

            if (this.isVideoPinned && this.pinnedVideoPlayerId) {
                const pinnedButton = this.getId(`${this.pinnedVideoPlayerId}__pin`);
                if (pinnedButton) pinnedButton.click();
            }
            pinButton.click();
            this.toggleVideoPin(participantViewMode.value);
        } finally {
            this.isApplyingParticipantViewMode = false;
            this.isApplyingDominantSpeaker = false;
            this.isPinSoundMuted = wasPinSoundMuted;
        }
    }

    handleDominantSpeaker(data) {
        console.log('Dominant Speaker', data);
        const { peer_id } = data;
        this.markSpeaking(peer_id);
        // I don't need to see myself when I talk: the last remote speaker stays on my stage
        if (peer_id === this.peer_id) return;
        if (this.dominantSpeaker && switchDominantSpeakerFocus.checked) {
            const viewMode = participantViewMode.value;
            viewMode.startsWith('speaker-') || viewMode === 'livestream'
                ? this.handleDominantSpeakerPin(peer_id)
                : this.handleDominantSpeakerFocus(peer_id);
        }
    }

    // ####################################################
    // HANDLE BAN
    // ###################################################

    handleGL(uid, peer_id) {
        let btnGl = this.getId(uid);
        if (btnGl) {
            btnGl.addEventListener('click', () => {
                isPresenter
                    ? this.askPeerGeoLocation(peer_id)
                    : this.userLog('warning', 'Only the presenter can ask geolocation to the participants', 'top-end');
            });
        }
    }

    // ####################################################
    // HANDLE REMOTE CONTROL
    // ###################################################

    handleRC(uid, peer_id) {
        const btnRc = this.getId(uid);
        if (btnRc) {
            btnRc.addEventListener('click', () => {
                isPresenter
                    ? this.askPeerRemoteControl(peer_id)
                    : this.userLog(
                          'warning',
                          'Only the presenter can ask remote control to the participants',
                          'top-end'
                      );
            });
        }
    }

    // ####################################################
    // HANDLE BAN
    // ###################################################

    handleBAN(uid, peer_id) {
        let btnBan = this.getId(uid);
        if (btnBan) {
            btnBan.addEventListener('click', () => {
                isPresenter
                    ? this.peerAction('me', peer_id, 'ban')
                    : this.userLog('warning', 'Only the presenter can ban the participants', 'top-end');
            });
        }
    }

    // ####################################################
    // HANDLE KICK-OUT
    // ###################################################

    handleKO(uid, peer_id) {
        let btnKo = this.getId(uid);
        if (btnKo) {
            btnKo.addEventListener('click', () => {
                isPresenter
                    ? this.peerAction('me', peer_id, 'eject')
                    : this.userLog('warning', 'Only the presenter can eject the participants', 'top-end');
            });
        }
    }

    // ####################################################
    // HANDLE PRESENTER ROLE
    // ###################################################

    handleRole(uid, peer_id, peerIsPresenter) {
        const btnRole = this.getId(uid);
        if (btnRole) {
            btnRole.dataset.peerPresenter = String(!!peerIsPresenter);
            btnRole.addEventListener('click', () => {
                const current = btnRole.dataset.peerPresenter === 'true';
                this.setPresenterRole(peer_id, !current);
            });
        }
    }

    // Keep the role button icon/label in sync across the video tiles after a role change
    updatePeerRoleButtons(peer_id, is_presenter) {
        const buttons = document.querySelectorAll(`[id$="___${peer_id}___role"]`);
        buttons.forEach((btn) => {
            btn.dataset.peerPresenter = String(is_presenter);
            btn.className = is_presenter ? html.presenterRoleRemove : html.presenterRole;
            btn.classList.toggle('presenter-role-active', is_presenter);
            const label = btn.nextElementSibling;
            if (label && label.tagName === 'SPAN') {
                label.textContent = is_presenter ? 'Remove presenter role' : 'Set as presenter';
            }
        });
    }

    setPresenterRole(peer_id, grant) {
        if (!isPresenter) {
            return this.userLog('warning', 'Only the presenter can change participant roles', 'top-end');
        }
        if (peer_id === this.peer_id) {
            return this.userLog('warning', 'You cannot change your own role', 'top-end');
        }
        const data = {
            room_id: this.room_id,
            from_peer_name: this.peer_name,
            from_peer_uuid: this.peer_uuid,
            peer_id: peer_id,
            action: grant ? 'grant' : 'revoke',
        };
        console.log('setPresenterRole', data);
        this.socket.emit('setPresenterRole', data);
    }

    handlePresenterRole(data) {
        const { peer_id, peer_name, is_presenter, from_peer_name } = data;

        // Keep the cached peer info in sync so list/video re-renders reflect the new role
        if (this.peers.has(peer_id)) {
            this.peers.get(peer_id).peer_info.peer_presenter = is_presenter;
        }

        // Update the presenter shield badge on the peer video tile name
        this.updatePeerPresenterBadge(peer_id, is_presenter);

        // Keep the per-video role buttons (icon/label) in sync
        this.updatePeerRoleButtons(peer_id, is_presenter);

        // My own role changed
        if (peer_id === this.peer_id) {
            isPresenter = is_presenter;
            this.peer_info.peer_presenter = is_presenter;
            const presenterEl = this.getId('isUserPresenter');
            if (presenterEl) presenterEl.dataset.presenter = String(!!is_presenter);
            // Apply presenter/guest permissions without re-running the room auto-setup, so the
            // room state (broadcasting, lobby, recording, moderator) set by the original presenter
            // is preserved instead of being reset to this peer's local defaults.
            handleRules(is_presenter, false);
            this.updateShareMediaControls();
            this.updateChatSaveButton();
            this.updateChatDeleteButtons();
            this.updateFileSharingTools();
            this.updateEditorSaveTools();
            this.updateWhiteboardSaveButton();
            if (this._moderator.audio_cant_unmute || this._moderator.video_cant_unhide) this.updateDeviceTabs();
            this.updateGuestPermissions();
            this.updateBroadcastGuestTools();
            // Existing remote tiles were built with the previous role's flags; add/remove the
            // presenter-only moderation items so their menus reflect the new role.
            this.refreshRemoteVideoMenus();
            this.syncBroadcastPeers();
            this.userLog(
                'info',
                is_presenter
                    ? `${from_peer_name} promoted you to presenter`
                    : `${from_peer_name} removed your presenter role`,
                'top-end',
                6000
            );
        } else {
            this.userLog(
                'info',
                is_presenter ? `${peer_name} is now a presenter` : `${peer_name} is no longer a presenter`,
                'top-end',
                6000
            );
            // Broadcast guests only see the presenters: this peer just became visible or hidden
            if (isBroadcastingEnabled && !isPresenter) this.syncBroadcastPeers();
        }

        if (isParticipantsListOpen) getRoomParticipants();
    }

    createPresenterNameBadge() {
        const badge = document.createElement('i');
        badge.className = 'fa-solid fa-user-shield presenter-name-badge';
        return badge;
    }

    createWhipNameBadge(label = 'WHIP') {
        const badge = document.createElement('span');
        badge.className = 'whip-name-badge';
        badge.textContent = label;
        return badge;
    }

    // Kept apart from the name, so a long name is truncated without hiding the label
    createSelfNameLabel() {
        const label = document.createElement('span');
        label.className = 'username-self';
        label.textContent = ` ${window.i18n?.t('(You)', 'labels') || '(You)'}`;
        return label;
    }

    // is_whip: true (WHIP badge) or the badge label of a media-only peer ('WHIP', 'CAM')
    setPeerNameWithPresenter(nameEl, is_presenter, displayName, is_whip = false) {
        nameEl.textContent = '';
        if (is_presenter) nameEl.appendChild(this.createPresenterNameBadge());
        const nameText = document.createElement('span');
        nameText.className = 'username-text';
        nameText.textContent = displayName;
        nameEl.appendChild(nameText);
        if (is_whip) nameEl.appendChild(this.createWhipNameBadge(typeof is_whip === 'string' ? is_whip : 'WHIP'));
    }

    updatePeerPresenterBadge(peer_id, is_presenter) {
        const nameEl = this.getId(peer_id + '__name');
        if (!nameEl) return;
        const existing = nameEl.querySelector('.presenter-name-badge');
        if (is_presenter && !existing) {
            nameEl.insertBefore(this.createPresenterNameBadge(), nameEl.firstChild);
        } else if (!is_presenter && existing) {
            existing.remove();
        }
    }

    // Add or remove a presenter-only moderation control on an already-rendered tile menu,
    // without re-consuming media. `container` is the dropdown (consumer) or menu bar (videoOff).
    reconcilePresenterMenuItem(container, btnId, shouldExist, createFn) {
        const existing = this.getId(btnId);
        if (shouldExist && !existing) {
            createFn();
        } else if (!shouldExist && existing) {
            const wrapper = existing.closest('.navbar-dropdown-item') || existing;
            wrapper.remove();
        }
    }

    // After a mid-session role change, reconcile the presenter-only moderation controls
    // (set/remove presenter, geo location, ban, kick out) on every existing remote tile so
    // the video-feed dropdowns and video-off tiles match the local user's new role.
    refreshRemoteVideoMenus() {
        const canModerate = isPresenter;

        // Remote camera/screen tiles: controls live in a navbar dropdown (eVc)
        this.videoMediaContainer.querySelectorAll('.Camera[id$="__video"]').forEach((tile) => {
            const remotePeerId = tile.dataset.peerId;
            if (!remotePeerId || remotePeerId === this.peer_id) return;
            const canInteract = tile.dataset.whip !== 'true';

            const consumerId = tile.id.replace('__video', '');
            const vb = this.getId(consumerId + '__vb');
            const expandBtn = vb ? vb.querySelector('[id$="_expandBtn"]') : null;
            const eVc = expandBtn ? expandBtn._dropdownContent : null;
            if (!eVc) return;

            const peerPresenter = !!this.peers.get(remotePeerId)?.peer_info?.peer_presenter;
            const prefix = `${consumerId}___${remotePeerId}___`;

            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}role`,
                canModerate && canInteract && BUTTONS.consumerVideo.presenterRoleButton,
                () => {
                    const role = this.createButton(
                        `${prefix}role`,
                        peerPresenter ? html.presenterRoleRemove : html.presenterRole
                    );
                    if (peerPresenter) role.classList.add('presenter-role-active');
                    const item = this.createDropdownItem(
                        role,
                        peerPresenter ? 'Remove presenter role' : 'Set as presenter',
                        eVc
                    );
                    eVc.insertBefore(item, eVc.firstChild);
                    this.handleRole(role.id, remotePeerId, peerPresenter);
                }
            );
            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}geoLocation`,
                canModerate && canInteract && BUTTONS.consumerVideo.geolocationButton,
                () => {
                    const gl = this.createButton(`${prefix}geoLocation`, html.geolocation);
                    eVc.appendChild(this.createDropdownItem(gl, 'Geo Location', eVc));
                    this.handleGL(gl.id, remotePeerId);
                }
            );
            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}remoteControl`,
                canModerate && canInteract && this.remoteControlEnabled,
                () => {
                    const rcb = this.createButton(`${prefix}remoteControl`, html.remoteControl);
                    eVc.appendChild(this.createDropdownItem(rcb, 'Remote control', eVc));
                    this.handleRC(rcb.id, remotePeerId);
                }
            );
            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}kickOut`,
                canModerate && BUTTONS.consumerVideo.ejectButton,
                () => {
                    const ko = this.createButton(`${prefix}kickOut`, html.kickOut);
                    eVc.appendChild(this.createDropdownItem(ko, 'Eject participant', eVc, true));
                    this.handleKO(ko.id, remotePeerId);
                }
            );
            this.reconcilePresenterMenuItem(eVc, `${prefix}ban`, canModerate && BUTTONS.consumerVideo.banButton, () => {
                const ban = this.createButton(`${prefix}ban`, html.ban);
                eVc.appendChild(this.createDropdownItem(ban, 'Ban participant', eVc, true));
                this.handleBAN(ban.id, remotePeerId);
            });
        });

        // Remote video-off tiles: moderation controls live in the dropdown
        this.videoMediaContainer.querySelectorAll('.Camera[id$="__videoOff"]').forEach((tile) => {
            const peerId = tile.dataset.peerId;
            if (!peerId || peerId === this.peer_id) return;
            const canInteract = tile.dataset.whip !== 'true';

            const vb = this.getId(peerId + '__vb');
            if (!vb) return;
            const expandBtn = vb.querySelector('[id$="_expandBtn"]');
            const eVc = expandBtn ? expandBtn._dropdownContent : null;
            if (!eVc) return;

            const peerPresenter = !!this.peers.get(peerId)?.peer_info?.peer_presenter;
            const prefix = `remotePeer___${peerId}___`;

            const audioBadge = this.getId(peerId + '__audio');
            if (audioBadge) audioBadge.disabled = !BUTTONS.videoOff.muteAudioButton;

            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}kickOut`,
                canModerate && BUTTONS.videoOff.ejectButton,
                () => {
                    const ko = this.createButton(`${prefix}kickOut`, html.kickOut);
                    eVc.appendChild(this.createDropdownItem(ko, 'Eject participant', eVc, true));
                    this.handleKO(ko.id, peerId);
                }
            );
            this.reconcilePresenterMenuItem(eVc, `${prefix}ban`, canModerate && BUTTONS.videoOff.banButton, () => {
                const ban = this.createButton(`${prefix}ban`, html.ban);
                eVc.appendChild(this.createDropdownItem(ban, 'Ban participant', eVc, true));
                this.handleBAN(ban.id, peerId);
            });
            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}role`,
                canModerate && canInteract && BUTTONS.videoOff.presenterRoleButton,
                () => {
                    const role = this.createButton(
                        `${prefix}role`,
                        peerPresenter ? html.presenterRoleRemove : html.presenterRole
                    );
                    if (peerPresenter) role.classList.add('presenter-role-active');
                    const item = this.createDropdownItem(
                        role,
                        peerPresenter ? 'Remove presenter role' : 'Set as presenter',
                        eVc
                    );
                    eVc.insertBefore(item, eVc.firstChild);
                    this.handleRole(role.id, peerId, peerPresenter);
                }
            );
            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}geoLocation`,
                canModerate && canInteract && BUTTONS.videoOff.geolocationButton,
                () => {
                    const gl = this.createButton(`${prefix}geoLocation`, html.geolocation);
                    eVc.appendChild(this.createDropdownItem(gl, 'Geo Location', eVc));
                    this.handleGL(gl.id, peerId);
                }
            );
            this.reconcilePresenterMenuItem(
                eVc,
                `${prefix}remoteControl`,
                canModerate && canInteract && this.remoteControlEnabled,
                () => {
                    const rcb = this.createButton(`${prefix}remoteControl`, html.remoteControl);
                    eVc.appendChild(this.createDropdownItem(rcb, 'Remote control', eVc));
                    this.handleRC(rcb.id, peerId);
                }
            );
        });
    }

    // ####################################################
    // HANDLE VIDEO
    // ###################################################

    toggleFocusMode(videoContainerId, btnHa = null, emit = true) {
        if (isHideMeActive) {
            this.userLog('warning', 'To use this feature, please toggle Hide self view before', 'top-end', 6000);
            return;
        }
        const videoContainer = this.getId(videoContainerId);
        if (!videoContainer) return;
        const focus = !isHideALLVideosActive;

        // Speaker views: the focused participant takes the whole stage (the pinned
        // video goes back to the grid), and the same view comes back on unfocus
        if (focus && this.isVideoPinned) this.leavePinnedViewForFocus();

        isHideALLVideosActive = focus;
        btnHa = btnHa || videoContainer.querySelector('.focusMode');
        document.querySelectorAll('.focusMode').forEach((btn) => (btn.style.color = 'var(--ink)'));
        if (focus && btnHa) btnHa.style.color = 'var(--state-on)';
        if (focus) {
            videoContainer.style.width = '100%';
            videoContainer.style.height = '100%';
            videoContainer.style.display = 'block';
            videoContainer.setAttribute('focus-mode', 'true');
        } else {
            document.querySelectorAll('[focus-mode]').forEach((tile) => tile.removeAttribute('focus-mode'));
        }
        const children = this.videoMediaContainer.children;
        for (let child of children) {
            if (child.id != videoContainerId) {
                child.style.display = focus ? 'none' : 'block';
            }
        }
        // Recompute the grid AFTER visibility changes so feeds lay out immediately
        // instead of only after a manual window resize.
        if (focus) {
            resizeVideoMedia();
        } else {
            typeof applyParticipantGridVisibility === 'function'
                ? applyParticipantGridVisibility()
                : resizeVideoMedia();
            this.restorePinnedViewAfterFocus();
        }
        if (emit && this.isFollowMeActive && isPresenter && !this.isApplyingDominantSpeaker) {
            const videoEl = videoContainer ? videoContainer.querySelector('video[name]') : null;
            const peerId = videoEl ? videoEl.getAttribute('name') : null;
            if (peerId) {
                this.emitFollowMe({ action: isHideALLVideosActive ? 'focus' : 'unfocus', peerId: peerId });
            }
        }
    }

    /**
     * Leave focus mode
     * @param {boolean} restoreView bring back the speaker view focus mode replaced; false when the caller applies a layout itself
     * @param {boolean} emit tell Follow me viewers to unfocus too
     */
    clearVideoFocusMode(restoreView = true, emit = true) {
        if (!restoreView) this.focusRestoreView = null;
        if (!isHideALLVideosActive) return;
        const focused = document.querySelector('[focus-mode]');
        if (focused) {
            this.toggleFocusMode(focused.id, null, emit);
        } else {
            // The focused tile is gone: reset the state instead of leaving every tile hidden
            isHideALLVideosActive = false;
            document.querySelectorAll('.focusMode').forEach((btn) => (btn.style.color = 'var(--ink)'));
            for (const child of this.videoMediaContainer.children) child.style.display = 'block';
            typeof applyParticipantGridVisibility === 'function'
                ? applyParticipantGridVisibility()
                : resizeVideoMedia();
            this.restorePinnedViewAfterFocus();
        }

        if (this._dominantSpeakerState?.timeout) clearTimeout(this._dominantSpeakerState.timeout);
        if (this._dominantSpeakerState) {
            this._dominantSpeakerState.timeout = null;
            this._dominantSpeakerState.prevMediaElementId = null;
        }
    }

    handleHA(uid, videoContainerId) {
        let btnHa = this.getId(uid);
        if (btnHa) {
            btnHa.addEventListener('click', (e) => {
                this.toggleFocusMode(videoContainerId, btnHa);
            });
        }
    }

    // Pin/unpin for focus mode: no click sound, no saved 'grid' view, no Follow me pin/unpin (focus is sent instead)
    runFocusPinChange(change) {
        const wasPinSoundMuted = this.isPinSoundMuted;
        const wasApplyingView = this.isApplyingParticipantViewMode;
        this.isPinSoundMuted = true;
        this.isApplyingParticipantViewMode = true;
        this.isApplyingFocusMode = true;
        try {
            change();
        } finally {
            this.isApplyingFocusMode = false;
            this.isApplyingParticipantViewMode = wasApplyingView;
            this.isPinSoundMuted = wasPinSoundMuted;
        }
    }

    leavePinnedViewForFocus() {
        const pinnedId = this.pinnedVideoPlayerId;
        const pinButton = pinnedId ? this.getId(`${pinnedId}__pin`) : null;
        this.focusRestoreView = { pinnedId, mode: participantViewMode.value };
        if (!pinButton) return;
        clearTimeout(this.participantViewRestoreTimer);
        this.participantViewRestoreTimer = null;
        this.runFocusPinChange(() => pinButton.click());
    }

    restorePinnedViewAfterFocus() {
        const restore = this.focusRestoreView;
        this.focusRestoreView = null;
        if (!restore || this.isVideoPinned) return;

        const pinnedEl = restore.pinnedId ? this.getId(restore.pinnedId) : null;
        const pinnedTile = pinnedEl?.closest('.Camera');
        const pinButton = pinnedEl ? this.getId(`${restore.pinnedId}__pin`) : null;
        this.runFocusPinChange(() => {
            // Same speaker as before, unless it left or was hidden from the grid meanwhile
            if (pinButton && pinnedTile?.style.display !== 'none') {
                pinButton.click();
            } else if (
                (restore.mode.startsWith('speaker-') || restore.mode === 'livestream') &&
                typeof setParticipantViewMode === 'function'
            ) {
                setParticipantViewMode(restore.mode, false, false);
            }
        });
        // Someone may have joined while I was focused on myself
        this.scheduleParticipantViewRestore();
    }

    handleHFG(uid, peerId) {
        const btnHfg = this.getId(uid);
        if (btnHfg) {
            btnHfg.addEventListener('click', () => {
                if (typeof toggleParticipantGridVisibility === 'function') toggleParticipantGridVisibility(peerId);
            });
        }
    }

    handleCL(uid) {
        const btnCl = this.getId(uid);
        if (!btnCl) return;
        btnCl.addEventListener('click', () => {
            if (typeof ScreenCameraLayout === 'undefined' || typeof setScreenCameraLayout !== 'function') return;
            this.sound('click');
            switch (setScreenCameraLayout(ScreenCameraLayout.nextMode())) {
                // setScreenCameraLayout maps split to pip on mobile, so split is never reached there
                case 'pip':
                    this.userLog('info', 'Camera layout: Picture in Picture', 'top-end');
                    break;
                case 'split':
                    this.userLog('info', 'Camera layout: Split screen', 'top-end');
                    break;
                default:
                    this.userLog('info', 'Camera layout: Separate tiles', 'top-end');
                    break;
            }
        });
    }

    releaseScreenCamera(screenWrap) {
        if (!screenWrap || typeof ScreenCameraLayout === 'undefined') return false;
        return ScreenCameraLayout.release(screenWrap, this.videoMediaContainer);
    }

    handleCM(uid, peer_id) {
        let btnCm = this.getId(uid);
        if (btnCm) {
            btnCm.addEventListener('click', (e) => {
                if (e.target.classList.contains('fa-video')) {
                    isPresenter
                        ? this.peerAction('me', peer_id, 'hide')
                        : this.userLog('warning', 'Only the presenter can hide the participants', 'top-end');
                } else {
                    isPresenter
                        ? this.peerAction('me', peer_id, 'unhide')
                        : this.userLog('warning', 'Only the presenter can unhide the participants', 'top-end');
                }
            });
        }
    }

    // ####################################################
    // HANDLE AUDIO
    // ###################################################

    handleAU(btnAU, peer_id) {
        if (btnAU) {
            btnAU.addEventListener('click', (e) => {
                // After a mouse click the dialog would give the focus back and leave the tooltip open
                if (e.detail) btnAU.blur();
                if (e.target.className === html.audioOn) {
                    isPresenter
                        ? this.peerAction('me', peer_id, 'mute')
                        : this.userLog('warning', 'Only the presenter can mute the participants', 'top-end');
                } else {
                    isPresenter
                        ? this.peerAction('me', peer_id, 'unmute')
                        : this.userLog('warning', 'Only the presenter can unmute the participants', 'top-end');
                }
            });
        }
    }

    // ####################################################
    // HANDLE COMMANDS
    // ####################################################

    emitCmd(cmd) {
        this.socket.emit('cmd', cmd);
    }

    handleCmd(cmd) {
        if (['transcript', 'transcriptionAll'].includes(cmd.type) && this.isGuestFeatureOff('transcription')) return;
        switch (cmd.type) {
            case 'privacy':
                this.setVideoPrivacyStatus(cmd.peer_id, cmd.active);
                break;
            case 'roomEmoji':
                this.handleRoomEmoji(cmd);
                break;
            case 'roomGif':
                this.handleRoomGif(cmd);
                break;
            case 'transcriptionAll':
                this.transcription.handleTranscriptionAll(cmd);
                break;
            case 'transcript':
                this.transcription.handleTranscript(cmd);
                break;
            case 'geoLocation':
                this.confirmPeerGeoLocation(cmd);
                break;
            case 'geoLocationOK':
                this.handleGeoPeerLocation(cmd);
                break;
            case 'geoLocationKO':
                this.sound('alert');
                this.userLog('warning', cmd.data, 'top-end', 5000);
                break;
            case 'remoteControl':
                this.confirmPeerRemoteControl(cmd);
                break;
            case 'remoteControlOK':
                this.handleRemoteControlOK(cmd);
                break;
            case 'remoteControlKO':
                this.sound('alert');
                this.userLog('warning', cmd.data, 'top-end', 5000);
                break;
            case 'ejectAll':
                this.handleEjectAllFromRoom(cmd);
                break;
            case 'peerAudio':
                this.handlePeerAudio(cmd);
                break;
            default:
                break;
            //...
        }
    }

    async handleEjectAllFromRoom(cmd) {
        // Sent again when the presenter leaves, for who joined meanwhile
        if (this.isMeetingEnded) return;
        this.isMeetingEnded = true;
        const message = typeof cmd.message === 'string' ? cmd.message.trim() : '';
        if (message) {
            if (this._forcedExitPending || isExiting || isLeavingRoom) return;
            this._forcedExitPending = true;
            this.detachReconnectHandlers();
            try {
                this.sound('eject');
                await this.showMeetingEndedNotice(cmd.peer_name, message);
            } finally {
                this._forcedExitPending = false;
            }
        }
        if (cmd.redirect && this.isSafeRedirectURL(cmd.redirect)) return completeRoomExit(false, false, cmd.redirect);
        // Detach disconnect / reconnect handlers BEFORE exiting.
        this.detachReconnectHandlers();
        if (typeof leaveRoom === 'function') {
            leaveRoom(false);
        } else {
            this.exit();
        }
    }

    detachReconnectHandlers() {
        if (!this.socket) return;
        this.socket.off('disconnect');
        this.socket.off('connect_error');
        if (this.socket.io) {
            this.socket.io.off('reconnect_attempt');
            this.socket.io.off('reconnect');
            this.socket.io.off('reconnect_failed');
        }
    }

    showMeetingEndedNotice(fromPeerName, message) {
        const byApi = !fromPeerName || fromPeerName === 'API';
        const title = byApi ? 'Meeting ended' : `${this.sanitizeHtml(String(fromPeerName))} ended the meeting`;
        return Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            icon: 'warning',
            title: title,
            html: `The meeting has been closed for everyone<br><br><span class="red">Reason: ${this.sanitizeHtml(message)}</span>`,
            timer: 6000,
            timerProgressBar: true,
            didOpen: () => {
                Swal.showLoading();
            },
        });
    }

    getRoomEmojiPlacement() {
        const viewportWidth = Math.max(window.innerWidth || 0, 320);
        const viewportHeight = Math.max(window.innerHeight || 0, 320);
        const isCompactViewport = viewportWidth < 640;
        const now = Date.now();
        const burstWindow = 900;
        const maxBurstSize = isCompactViewport ? 4 : 6;
        const marginX = isCompactViewport ? 18 : 34;
        const marginY = isCompactViewport ? 96 : 124;
        const minAnchorX = viewportWidth * 0.2;
        const maxAnchorX = viewportWidth * 0.8;
        const minAnchorY = viewportHeight * 0.42;
        const maxAnchorY = viewportHeight * 0.76;

        if (now - this.roomEmojiBurstState.startedAt > burstWindow || this.roomEmojiBurstState.count >= maxBurstSize) {
            this.roomEmojiBurstState.startedAt = now;
            this.roomEmojiBurstState.count = 0;
            this.roomEmojiBurstState.anchorX = minAnchorX + Math.random() * Math.max(1, maxAnchorX - minAnchorX);
            this.roomEmojiBurstState.anchorY = minAnchorY + Math.random() * Math.max(1, maxAnchorY - minAnchorY);
        }

        const burstIndex = this.roomEmojiBurstState.count;
        this.roomEmojiBurstState.count += 1;

        const baseAngle = -90 + (burstIndex - (maxBurstSize - 1) / 2) * (isCompactViewport ? 24 : 18);
        const jitterAngle = Math.random() * 12 - 6;
        const angle = ((baseAngle + jitterAngle) * Math.PI) / 180;
        const radius = (isCompactViewport ? 18 : 24) + burstIndex * (isCompactViewport ? 14 : 18) + Math.random() * 14;
        const left = Math.min(
            viewportWidth - marginX,
            Math.max(marginX, this.roomEmojiBurstState.anchorX + Math.cos(angle) * radius)
        );
        const top = Math.min(
            viewportHeight - marginY,
            Math.max(marginY, this.roomEmojiBurstState.anchorY + Math.sin(angle) * radius * 0.6)
        );
        const drift = `${(Math.cos(angle) * (radius * 0.95) + (Math.random() * 18 - 9)).toFixed(0)}px`;
        const rise = `-${(Math.abs(Math.sin(angle)) * 70 + Math.random() * 70 + (isCompactViewport ? 120 : 165)).toFixed(0)}px`;
        const rotation = `${(Math.random() * 16 - 8).toFixed(1)}deg`;

        return {
            left,
            top,
            drift,
            rise,
            rotation,
        };
    }

    handleRoomEmoji(cmd, duration = 5000) {
        const userEmoji = document.getElementById(`userEmoji`);
        if (userEmoji) {
            const emojiDisplay = document.createElement('div');
            const placement = this.getRoomEmojiPlacement();
            const label = cmd.peer_name || 'Guest';
            const emojiIcon = document.createElement('span');
            const emojiName = document.createElement('span');

            emojiDisplay.className = 'user-emoji-burst';
            emojiDisplay.style.left = `${placement.left}px`;
            emojiDisplay.style.top = `${placement.top}px`;
            emojiDisplay.style.setProperty('--emoji-drift', placement.drift);
            emojiDisplay.style.setProperty('--emoji-rise', placement.rise);
            emojiDisplay.style.setProperty('--emoji-rotation', placement.rotation);

            emojiIcon.className = 'user-emoji-burst__icon';
            emojiIcon.textContent = cmd.emoji;
            emojiName.className = 'user-emoji-burst__name';
            emojiName.textContent = label;

            emojiDisplay.appendChild(emojiIcon);
            emojiDisplay.appendChild(emojiName);
            userEmoji.appendChild(emojiDisplay);

            setTimeout(() => {
                emojiDisplay.remove();
            }, duration);

            this.handleEmojiSound(cmd);
        }
    }

    isValidRoomGifUrl(url) {
        if (typeof url !== 'string' || !url || url.length > 2048 || /[\s"'<>`]/.test(url)) return false;
        try {
            return new URL(url).protocol === 'https:';
        } catch {
            return false;
        }
    }

    // Prefer the camera tile, then the camera-off tile, then a screen share; hidden tiles (e.g. Hide me) are skipped.
    getRoomGifTile(peerId) {
        if (!peerId) return null;
        const rank = (tile) => {
            if (tile.dataset.cameraOff === 'true') return 1;
            return tile.dataset.mediaType === 'screen' ? 2 : 0;
        };
        const tiles = [...document.querySelectorAll('.Camera[data-peer-id]')].filter(
            (tile) =>
                tile.dataset.peerId === peerId && !tile.classList.contains('hidden') && tile.style.display !== 'none'
        );
        tiles.sort((a, b) => rank(a) - rank(b));
        return tiles[0] || null;
    }

    handleRoomGif(cmd, duration = 5000) {
        const url = cmd?.gif;
        if (!this.isValidRoomGifUrl(url)) return;

        const overlay = document.createElement('div');
        const img = document.createElement('img');

        img.className = 'room-gif-reaction__img';
        img.alt = 'GIF';
        img.decoding = 'async';
        img.draggable = false;
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => overlay.remove());
        img.src = url;

        overlay.appendChild(img);

        const tile = this.getRoomGifTile(cmd.peer_id);
        if (tile) {
            // One GIF per tile: a new reaction replaces the previous one
            tile.querySelectorAll('.room-gif-reaction').forEach((el) => el.remove());
            overlay.className = 'room-gif-reaction room-gif-reaction--tile';
            tile.appendChild(overlay);
        } else {
            const userEmoji = this.getId('userEmoji');
            if (!userEmoji) return;
            const placement = this.getRoomEmojiPlacement();
            const name = document.createElement('span');
            name.className = 'room-gif-reaction__name';
            name.textContent = cmd.peer_name || 'Guest';
            overlay.appendChild(name);
            overlay.className = 'room-gif-reaction room-gif-reaction--floating';
            overlay.style.left = `${placement.left}px`;
            overlay.style.top = `${placement.top}px`;
            overlay.style.setProperty('--emoji-drift', placement.drift);
            overlay.style.setProperty('--emoji-rise', placement.rise);
            overlay.style.setProperty('--emoji-rotation', placement.rotation);
            userEmoji.appendChild(overlay);
        }

        setTimeout(() => overlay.remove(), duration);
    }

    handleEmojiSound(cmd) {
        const options = {
            path: '../sounds/emoji/',
            ext: '.mp3',
            event: 'reactions',
        };

        switch (cmd.shortcodes) {
            case ':+1:':
            case ':ok_hand:':
                this.sound('ok', options);
                break;
            case ':-1:':
                this.sound('boo', options);
                break;
            case ':clap:':
                this.sound('applause', options);
                break;
            case ':smiley:':
            case ':grinning:':
                this.sound('smile', options);
                break;
            case ':joy:':
                this.sound('laughs', options);
                break;
            case ':tada:':
                this.sound('congrats', options);
                break;
            case ':open_mouth:':
                this.sound('woah', options);
                break;
            case ':trumpet:':
                this.sound('trombone', options);
                break;
            case ':kissing_heart:':
                this.sound('kiss', options);
                break;
            case ':heart:':
            case ':hearts:':
                this.sound('heart', options);
                break;
            case ':rocket:':
                this.sound('rocket', options);
                break;
            case ':sparkles:':
            case ':star:':
            case ':star2:':
            case ':dizzy:':
                this.sound('tinkerbell', options);
                break;
            // ...
            default:
                break;
        }
    }

    // ####################################################
    // PEER ACTION
    // ####################################################

    async peerAction(from_peer_name, id, action, emit = true, broadcast = false, info = true, msg = '') {
        const peer_id = id;

        if (emit) {
            // send...
            const data = {
                from_peer_name: this.peer_name,
                from_peer_id: this.peer_id,
                from_peer_uuid: this.peer_uuid,
                to_peer_uuid: '',
                peer_id: peer_id,
                action: action,
                message: '',
                broadcast: broadcast,
            };
            console.log('peerAction', data);

            if (!this.thereAreParticipants()) {
                if (info) return this.userLog('info', 'No participants detected', 'top-end');
            }
            if (!broadcast) {
                switch (action) {
                    case 'mute':
                        const audioMessage =
                            'The participant has been muted, and only they have the ability to unmute themselves';
                        if (isBroadcastingEnabled) {
                            const peerAudioButton = this.getId(data.peer_id + '___pAudio');
                            if (peerAudioButton) {
                                const peerAudioIcon = peerAudioButton.querySelector('i');
                                if (peerAudioIcon && peerAudioIcon.classList.contains('red')) {
                                    if (isRulesActive && isPresenter) {
                                        data.action = 'unmute';
                                        return this.confirmPeerAction(data.action, data);
                                    }
                                    return this.userLog('info', audioMessage, 'top-end');
                                }
                            }
                        } else {
                            const peerAudioStatus = this.getId(data.peer_id + '__audio');
                            if (!peerAudioStatus || peerAudioStatus.className == html.audioOff) {
                                if (isRulesActive && isPresenter) {
                                    data.action = 'unmute';
                                    return this.confirmPeerAction(data.action, data);
                                }
                                return this.userLog('info', audioMessage, 'top-end');
                            }
                        }
                        break;
                    case 'hide':
                        const videoMessage =
                            'The participant is currently hidden, and only they have the option to unhide themselves';
                        if (isBroadcastingEnabled) {
                            const peerVideoButton = this.getId(data.peer_id + '___pVideo');
                            if (peerVideoButton) {
                                const peerVideoIcon = peerVideoButton.querySelector('i');
                                if (peerVideoIcon && peerVideoIcon.classList.contains('red')) {
                                    if (isRulesActive && isPresenter) {
                                        data.action = 'unhide';
                                        return this.confirmPeerAction(data.action, data);
                                    }
                                    return this.userLog('info', videoMessage, 'top-end');
                                }
                            }
                        } else {
                            const peerVideoOff = this.getId(data.peer_id + '__videoOff');
                            if (peerVideoOff) {
                                if (isRulesActive && isPresenter) {
                                    data.action = 'unhide';
                                    return this.confirmPeerAction(data.action, data);
                                }
                                return this.userLog('info', videoMessage, 'top-end');
                            }
                        }
                    case 'stop':
                        const screenMessage =
                            'The participant screen is not shared, only the participant can initiate sharing';
                        const peerScreenButton =
                            this.getId(peer_id + '___pScreenStop') || this.getId(peer_id + '___pScreen');
                        if (peerScreenButton) {
                            const peerScreenStatus = peerScreenButton.querySelector('i');
                            if (peerScreenStatus && peerScreenStatus.classList.contains('red')) {
                                if (isRulesActive && isPresenter) {
                                    data.action = 'start';
                                    return this.confirmPeerAction(data.action, data);
                                }
                                return this.userLog('info', screenMessage, 'top-end');
                            }
                        }
                        break;
                    case 'ban':
                        if (!isRulesActive || isPresenter) {
                            const peer_info = await getRemotePeerInfo(peer_id);
                            console.log('BAN PEER', peer_info);
                            if (peer_info) {
                                data.to_peer_uuid = peer_info.peer_uuid;
                                return this.confirmPeerAction(data.action, data);
                            }
                        }
                        break;
                    default:
                        break;
                }
            }
            this.confirmPeerAction(data.action, data);
        } else {
            // receive...
            const peerActionAllowed = peer_id === this.peer_id || broadcast;
            switch (action) {
                case 'ban':
                    if (peerActionAllowed) {
                        const message = `Will ban you from the room${
                            msg ? `<br><br><span class="red">Reason: ${msg}</span>` : ''
                        }`;
                        return this.handleForcedRoomExit(from_peer_name, message, action);
                    }
                    break;
                case 'eject':
                    if (peerActionAllowed) {
                        const message = `Will eject you from the room${
                            msg ? `<br><br><span class="red">Reason: ${msg}</span>` : ''
                        }`;
                        return this.handleForcedRoomExit(from_peer_name, message, action);
                    }
                    break;
                case 'mute':
                    if (peerActionAllowed) {
                        if (this.producerExist(mediaType.audio)) {
                            await this.muteMicrophone();
                            this.updatePeerInfo(this.peer_name, this.peer_id, 'audio', false);
                            this.userLog(
                                'warning',
                                from_peer_name + '  ' + _PEER.audioOff + ' has closed yours audio',
                                'top-end',
                                10000
                            );
                        }
                    }
                    break;
                case 'unmute':
                    if (peerActionAllowed) {
                        this.peerMediaStartConfirm(
                            mediaType.audio,
                            image.unmute,
                            'Enable Microphone',
                            'Allow the presenter to enable your microphone?'
                        );
                    }
                    break;
                case 'hide':
                    if (peerActionAllowed) {
                        this.closeProducer(mediaType.video, 'moderator');
                        this.userLog(
                            'warning',
                            from_peer_name + '  ' + _PEER.videoOff + ' has closed yours video',
                            'top-end',
                            10000
                        );
                    }
                    break;
                case 'unhide':
                    if (peerActionAllowed) {
                        this.peerMediaStartConfirm(
                            mediaType.video,
                            image.unhide,
                            'Enable Camera',
                            'Allow the presenter to enable your camera?'
                        );
                    }
                    break;
                case 'stop':
                    if (this.isScreenShareSupported) {
                        if (peerActionAllowed) {
                            this.closeProducer(mediaType.screen, 'moderator');
                            this.userLog(
                                'warning',
                                from_peer_name + '  ' + _PEER.screenOff + ' has closed yours screen share',
                                'top-end',
                                10000
                            );
                        }
                    }
                    break;
                case 'start':
                    if (peerActionAllowed) {
                        this.peerMediaStartConfirm(
                            mediaType.screen,
                            image.start,
                            'Start Screen share',
                            'Allow the presenter to start your screen share?'
                        );
                    }
                    break;
                case 'noiseOn':
                case 'noiseOff':
                    if (peerActionAllowed) {
                        const enabled = action === 'noiseOn';
                        this.applyPeerNoiseSuppression(
                            enabled,
                            `${from_peer_name} has ${enabled ? 'enabled' : 'disabled'} your noise suppression`
                        );
                    }
                    break;
                case 'noiseToggle':
                    if (peerActionAllowed) {
                        const enabled = !localStorageSettings.mic_noise_suppression;
                        this.applyPeerNoiseSuppression(
                            enabled,
                            `${from_peer_name} has ${enabled ? 'enabled' : 'disabled'} your noise suppression`
                        );
                    }
                    break;
                default:
                    break;
                //...
            }
        }
    }

    // Presenter-set state: not marked as the user's own choice, participants can still change it
    applyPeerNoiseSuppression(enabled, message) {
        if (!BUTTONS.settings.customNoiseSuppression || !this.isRNNoiseSupported) return;
        localStorageSettings.mic_noise_suppression = enabled;
        if (switchNoiseSuppression) switchNoiseSuppression.checked = enabled;
        this.setNoiseSuppression(enabled);
        this.userLog(enabled ? 'success' : 'warning', message, 'top-end', 6000);
    }

    peerMediaStartConfirm(type, imageUrl, title, text) {
        sound('notify');
        Swal.fire({
            background: swalBackground,
            position: 'center',
            imageUrl: imageUrl,
            title: title,
            text: text,
            showCancelButton: true,
            confirmButtonText:
                type === mediaType.audio
                    ? 'Turn on microphone'
                    : type === mediaType.video
                      ? 'Turn on camera'
                      : 'Share screen',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then(async (result) => {
            if (result.isConfirmed) {
                switch (type) {
                    case mediaType.audio:
                        this.producerExist(mediaType.audio)
                            ? await this.resumeProducer(mediaType.audio)
                            : await this.produce(mediaType.audio, microphoneSelect.value);
                        this.updatePeerInfo(this.peer_name, this.peer_id, 'audio', true);
                        break;
                    case mediaType.video:
                        await this.produce(mediaType.video, videoSelect.value);
                        break;
                    case mediaType.screen:
                        await this.produce(mediaType.screen);
                        break;
                    default:
                        break;
                }
            }
        });
    }

    async handleForcedRoomExit(fromPeerName, message, action) {
        if (this._forcedExitPending || isExiting) return;
        this._forcedExitPending = true;
        const previousRecShowInfo = recShowInfo;
        try {
            // Keep recording information from replacing the ejection notice and starting another exit.
            recShowInfo = false;
            this.exit(true);
            this.sound(action);
            if (isLeavingRoom || this.isAwaitingRecordingDownload()) {
                await completeRoomExit();
            } else {
                await this.peerActionProgress(fromPeerName, message, 5000, action);
            }
        } finally {
            recShowInfo = previousRecShowInfo;
            this._forcedExitPending = false;
        }
    }

    peerActionProgress(tt, msg, time, action = 'na') {
        return Swal.fire({
            allowOutsideClick: false,
            background: swalBackground,
            ...(action === 'ban'
                ? { imageUrl: image.banned, imageWidth: 128, imageHeight: 128 }
                : { icon: action == 'eject' ? 'warning' : 'success' }),
            title: tt,
            html: msg,
            timer: time,
            timerProgressBar: true,
            didOpen: () => {
                Swal.showLoading();
            },
        }).then(() => {
            switch (action) {
                case 'refresh':
                    getRoomParticipants();
                    break;
                case 'ban':
                case 'eject':
                    return completeRoomExit();
                default:
                    break;
            }
        });
    }

    confirmPeerAction(action, data) {
        console.log('Confirm peer action', action);
        switch (action) {
            case 'ban':
                let banConfirmed = false;
                Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    imageUrl: image.banned,
                    imageWidth: 128,
                    imageHeight: 128,
                    title: 'Ban current participant',
                    input: 'text',
                    inputPlaceholder: 'Ban reason',
                    ...swalDestructiveOptions(),
                    confirmButtonText: 'Ban participant',
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                })
                    .then((result) => {
                        if (result.isConfirmed) {
                            banConfirmed = true;
                            const message = result.value;
                            if (message) data.message = message;
                            this.socket.emit('peerAction', data);
                            let peer = this.getId(data.peer_id);
                            if (peer) {
                                peer.parentNode.removeChild(peer);
                                participantsCount--;
                                refreshParticipantsCount(participantsCount);
                            }
                        }
                    })
                    .then(() => {
                        if (banConfirmed) this.peerActionProgress(action, 'In progress, wait...', 6000, 'refresh');
                    });
                break;
            case 'eject':
                let ejectConfirmed = false;
                let whoEject = data.broadcast ? 'All participants except yourself?' : 'current participant?';
                Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    imageUrl: data.broadcast ? image.users : image.user,
                    title: 'Eject ' + whoEject,
                    input: 'text',
                    inputPlaceholder: 'Eject reason',
                    ...swalDestructiveOptions(),
                    confirmButtonText: data.broadcast ? 'Eject everyone' : 'Eject participant',
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                })
                    .then((result) => {
                        if (result.isConfirmed) {
                            ejectConfirmed = true;
                            const message = result.value;
                            if (message) data.message = message;
                            if (!data.broadcast) {
                                this.socket.emit('peerAction', data);
                                let peer = this.getId(data.peer_id);
                                if (peer) {
                                    peer.parentNode.removeChild(peer);
                                    participantsCount--;
                                    refreshParticipantsCount(participantsCount);
                                }
                            } else {
                                this.socket.emit('peerAction', data);
                                let actionButton = this.getId(action + 'AllButton');
                                if (actionButton) actionButton.style.display = 'none';
                                participantsCount = 1;
                                refreshParticipantsCount(participantsCount);
                            }
                        }
                    })
                    .then(() => {
                        if (ejectConfirmed) this.peerActionProgress(action, 'In progress, wait...', 6000, 'refresh');
                    });
                break;
            case 'mute':
            case 'unmute':
            case 'hide':
            case 'unhide':
            case 'stop':
            case 'start':
                let muteHideStopConfirmed = false;
                let who = data.broadcast ? 'everyone except yourself?' : 'current participant?';
                let imageUrl, title, text;
                switch (action) {
                    case 'mute':
                        imageUrl = image.mute;
                        title = 'Mute ' + who;
                        text =
                            'Once muted, only the presenter will be able to unmute participants, but participants can unmute themselves at any time';
                        break;
                    case 'unmute':
                        imageUrl = image.unmute;
                        title = 'Unmute ' + who;
                        text = 'A pop-up message will appear to prompt and allow this action.';
                        break;
                    case 'hide':
                        title = 'Hide ' + who;
                        imageUrl = image.hide;
                        text =
                            'Once hidden, only the presenter will be able to unhide participants, but participants can unhide themselves at any time';
                        break;
                    case 'unhide':
                        title = 'Unhide ' + who;
                        imageUrl = image.unhide;
                        text = 'A pop-up message will appear to prompt and allow this action.';
                        break;
                    case 'stop':
                        imageUrl = image.stop;
                        title = 'Stop screen share to the ' + who;
                        text =
                            "Once stopped, only the presenter will be able to start the participants' screens, but participants can start their screens themselves at any time";
                        break;
                    case 'start':
                        imageUrl = image.start;
                        title = 'Start screen share to the ' + who;
                        text = 'A pop-up message will appear to prompt and allow this action.';
                        break;
                    default:
                        break;
                }
                Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    imageUrl: imageUrl,
                    title: title,
                    text: text,
                    showCancelButton: true,
                    confirmButtonText: {
                        mute: 'Mute',
                        unmute: 'Unmute',
                        hide: 'Hide',
                        unhide: 'Show',
                        stop: 'Stop',
                        start: 'Start',
                    }[action],
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                })
                    .then((result) => {
                        if (result.isConfirmed) {
                            muteHideStopConfirmed = true;
                            if (!data.broadcast) {
                                switch (action) {
                                    case 'mute':
                                        let peerAudioButton = this.getId(data.peer_id + '___pAudio');
                                        if (peerAudioButton) peerAudioButton.innerHTML = _PEER.audioOff;
                                        break;
                                    case 'hide':
                                        let peerVideoButton = this.getId(data.peer_id + '___pVideo');
                                        if (peerVideoButton) peerVideoButton.innerHTML = _PEER.videoOff;
                                        break;
                                    case 'stop':
                                        let peerScreenButton = this.getId(data.peer_id + '___pScreen');
                                        if (peerScreenButton) peerScreenButton.innerHTML = _PEER.screenOff;
                                        break;
                                    default:
                                        break;
                                }
                                this.socket.emit('peerAction', data);
                            } else {
                                this.socket.emit('peerAction', data);
                                let actionButton = this.getId(action + 'AllButton');
                                if (actionButton) actionButton.style.display = 'none';
                            }
                        }
                    })
                    .then(() => {
                        if (muteHideStopConfirmed)
                            this.peerActionProgress(action, 'In progress, wait...', 2000, 'refresh');
                    });
                break;
            case 'noiseOn':
            case 'noiseOff':
                const noiseEnabled = action === 'noiseOn';
                Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    imageUrl: image.noiseSuppression,
                    title: noiseEnabled
                        ? 'Enable noise suppression for everyone except yourself?'
                        : 'Disable noise suppression for everyone except yourself?',
                    text: 'Participants can still change it from their audio settings',
                    showCancelButton: true,
                    confirmButtonText: noiseEnabled ? 'Enable' : 'Disable',
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                }).then((result) => {
                    if (result.isConfirmed) {
                        this.socket.emit('peerAction', data);
                        this.userLog('success', `Noise suppression ${noiseEnabled ? 'enabled' : 'disabled'} for all`);
                    }
                });
                break;
            case 'noiseToggle':
                Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    imageUrl: image.noiseSuppression,
                    title: 'Toggle noise suppression for the current participant?',
                    text: 'The participant can still change it from their audio settings',
                    showCancelButton: true,
                    confirmButtonText: 'Toggle',
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                }).then((result) => {
                    if (result.isConfirmed) {
                        this.socket.emit('peerAction', data);
                        this.userLog('success', 'Noise suppression toggled for the participant');
                    }
                });
                break;
            default:
                break;
            //...
        }
    }

    peerGuestNotAllowed(action) {
        console.log('peerGuestNotAllowed', action);
        switch (action) {
            case 'audio':
                this.userLog('warning', 'Only the presenter can mute/unmute participants', 'top-end');
                break;
            case 'video':
                this.userLog('warning', 'Only the presenter can hide/show participants', 'top-end');
                break;
            case 'screen':
                this.userLog('warning', 'Only the presenter can start/stop the screen of participants', 'top-end');
                break;
            default:
                break;
        }
    }

    // ####################################################
    // SEARCH PEER FILTER
    // ####################################################

    searchPeer() {
        const searchParticipantsFromList = this.getId('searchParticipantsFromList');
        const searchFilter = (searchParticipantsFromList?.value || '').toUpperCase();
        const participantsList = this.getId('participantsList');
        const participantsListItems = Array.from(participantsList?.children || []).filter(
            (item) => item.tagName === 'LI'
        );

        for (const li of participantsListItems) {
            const participantName = (
                li.getAttribute('data-to-name') ||
                li.querySelector('.name')?.textContent ||
                ''
            ).toUpperCase();
            const shouldDisplay = participantName.includes(searchFilter);
            li.style.display = shouldDisplay ? '' : 'none';
        }
    }

    // ####################################################
    // FILTER PEER WITH RAISE HAND
    // ####################################################

    toggleRaiseHands() {
        const participantsList = this.getId('participantsList');
        const participantsListItems = participantsList.getElementsByTagName('li');

        for (let i = 0; i < participantsListItems.length; i++) {
            const li = participantsListItems[i];
            const hasPulsateClass = li.querySelector('i.pulsate') !== null;
            const shouldDisplay = (hasPulsateClass && !this.isToggleRaiseHand) || this.isToggleRaiseHand;
            li.style.display = shouldDisplay ? '' : 'none';
        }
        this.isToggleRaiseHand = !this.isToggleRaiseHand;
        setColor(participantsRaiseHandBtn, this.isToggleRaiseHand ? 'var(--icon-lit, #FFD700)' : 'var(--ink)');
    }

    // ####################################################
    // FILTER PEER WITH UNREAD MESSAGES
    // ####################################################

    toggleUnreadMsg() {
        const participantsList = this.getId('participantsList');
        const participantsListItems = participantsList.getElementsByTagName('li');

        for (let i = 0; i < participantsListItems.length; i++) {
            const li = participantsListItems[i];
            const shouldDisplay =
                (li.classList.contains('pulsate') && !this.isToggleUnreadMsg) || this.isToggleUnreadMsg;
            li.style.display = shouldDisplay ? '' : 'none';
        }
        this.isToggleUnreadMsg = !this.isToggleUnreadMsg;
        setColor(participantsUnreadMessagesBtn, this.isToggleUnreadMsg ? 'var(--state-on)' : 'var(--ink)');
    }

    // ####################################################
    // SHOW PEER ABOUT AND MESSAGES
    // ####################################################

    showPeerAboutAndMessages(peer_id, peer_name, peer_avatar = false, event = null) {
        // Early moderator guards: refuse to switch (and to mutate any state) when the
        // requested chat is currently blocked by the moderator.
        if (this.isGuestFeatureOff('chat')) return event && this.isGuestFeatureBlocked('chat');
        if (this.isAIChatDisabled(peer_id)) return this.warnAIChatDenied(peer_id);
        if (peer_id === 'all' && this._moderator.chat_cant_publicly) {
            return userLog('warning', 'The moderator does not allow you to chat publicly', 'top-end', 6000);
        }
        if (!['all', 'ChatGPT', 'DeepSeek'].includes(peer_id) && this._moderator.chat_cant_privately) {
            return userLog('warning', 'The moderator does not allow you to chat privately', 'top-end', 6000);
        }

        this.hidePeerMessages();

        this.stopChatTyping();
        this.switchChatDraft(peer_id);

        this.chatPeerId = peer_id;
        this.chatPeerName = peer_name;
        this.chatPeerAvatar = peer_avatar;
        this.isChatPickedFromList = !!event;
        this.updateChatBackButton();
        this.updateBroadcastGuestTools();
        this.renderChatTyping();

        const participant = this.getId(peer_id);
        const participantsList = this.getId('participantsList');
        const chatPrivateMessages = this.getId('chatPrivateMessages');
        const messagePrivateListItems = chatPrivateMessages.getElementsByTagName('li');
        const participantsListItems = participantsList.getElementsByTagName('li');
        const avatarImg = getParticipantAvatar(peer_name, peer_avatar);

        // CURRENT SELECTED PEER
        for (let i = 0; i < participantsListItems.length; i++) {
            participantsListItems[i].classList.remove('active');
        }

        // Clear pulsate and unread indicators for selected peer
        const selectedLi = this.getId(peer_id);
        if (selectedLi) selectedLi.classList.remove('pulsate');

        if (!['all', 'ChatGPT', 'DeepSeek'].includes(peer_id)) {
            // unread-count badge cleared by updateUnreadCountBadge below
        }

        // Clear unread count badge for selected peer
        this.unreadMessageCounts[peer_id] = 0;
        this.updateUnreadCountBadge(peer_id);
        this.chatOnVideo.clear(peer_id);

        participant?.classList.add('active'); // may have left: the messages can still be read

        isChatGPTOn = false;
        isDeepSeekOn = false;

        console.log('Display messages', peer_id);

        switch (peer_id) {
            case 'ChatGPT':
                isChatGPTOn = true;
                this.setChatAbout({ label: 'AI assistant', name: 'ChatGPT', avatar: image.chatgpt });
                this.getId('chatGPTMessages').style.display = 'block';
                break;
            case 'DeepSeek':
                isDeepSeekOn = true;
                this.setChatAbout({ label: 'AI assistant', name: 'DeepSeek', avatar: image.deepSeek });
                this.getId('deepSeekMessages').style.display = 'block';
                break;
            case 'all':
                if (this._moderator.chat_cant_publicly) {
                    return userLog('warning', 'The moderator does not allow you to chat publicly', 'top-end', 6000);
                }
                this.setChatAbout({ label: 'Chat', name: 'Everyone', avatar: image.all, isPublic: true });
                this.getId('chatPublicMessages').style.display = 'block';
                break;
            default:
                if (this._moderator.chat_cant_privately) {
                    return userLog('warning', 'The moderator does not allow you to chat privately', 'top-end', 6000);
                }
                this.setChatAbout({ label: 'Private chat', name: peer_name, avatar: avatarImg, isPeer: true });
                chatPrivateMessages.style.display = 'block';
                for (let i = 0; i < messagePrivateListItems.length; i++) {
                    this.filterPrivateMessage(messagePrivateListItems[i], peer_id);
                }
                break;
        }

        // Update placeholder, and empty notice
        // Native (human) translation for dynamically-set strings; falls back to English when inactive.
        const t = (s) => (window.i18n && typeof window.i18n.t === 'function' ? window.i18n.t(s) : s);

        const chatMsg = this.getId('chatMessage');
        if (chatMsg) {
            const isAI = ['ChatGPT', 'DeepSeek'].includes(peer_id);
            chatMsg.placeholder = isAI ? `Ask ${peer_name} anything...` : t('Type a message...');
        }

        const emptyTitle = document.querySelector('.empty-chat-title');
        if (emptyTitle) {
            emptyTitle.textContent =
                peer_id === 'all' ? t('Start Conversation') : t('Start with {name}').replace('{name}', () => peer_name);
        }

        const clickedElement = event ? event.target : null;
        if (!event || (clickedElement.tagName != 'BUTTON' && clickedElement.tagName != 'I')) {
            // A conversation was picked: the chat is in use now, closing the participants list returns to it
            if (event) this.isChatOpenedByParticipantsBtn = false;
            if ((this.isMobileDevice || this.isChatPinned) && (!plist || !plist.classList.contains('hidden'))) {
                this.toggleShowParticipants();
            }
        }
    }

    /**
     * Chat header: who receives the messages
     * @param {object} conversation
     * @param {string} conversation.label small text over the name
     * @param {string} conversation.name
     * @param {string} conversation.avatar may be peer supplied, like the name: never set them as HTML
     * @param {boolean} conversation.isPublic
     * @param {boolean} conversation.isPeer private chat with a participant
     */
    setChatAbout({ label, name, avatar, isPublic = false, isPeer = false }) {
        const setUiText = (el, text) => {
            const node = document.createTextNode(window.i18n?.t(text, 'labels') || text);
            node.__i18nSrc = text; // translated again when the language changes
            el.replaceChildren(node);
        };
        const chatAboutName = this.getId('chatAboutName');
        // A participant name is not UI text: keep it out of the translations
        chatAboutName.classList.toggle('notranslate', !isPublic);
        chatAboutName.title = isPublic ? '' : name; // long names are cut
        isPublic ? setUiText(chatAboutName, name) : (chatAboutName.textContent = name);
        setUiText(this.getId('chatAboutLabel'), label);
        this.getId('chatAboutAvatar').setAttribute('src', avatar);
        this.getId('chatAboutLock').classList.toggle('hidden', !isPeer);
        this.getId('chatBackBtn').classList.toggle('hidden', isPublic);
        this.getId('chatHeader').classList.toggle('is-private', !isPublic);
        this.updateChatAIGrants();
    }

    // All the private chats share one list: show only the messages of the open one
    filterPrivateMessage(li, peer_id) {
        const isInChat = [li.getAttribute('data-from-id'), li.getAttribute('data-to-id')].includes(peer_id);
        li.style.display = isInChat ? '' : 'none';
    }

    hidePeerMessages() {
        elemDisplay('chatGPTMessages', false);
        elemDisplay('deepSeekMessages', false);
        elemDisplay('chatPublicMessages', false);
        elemDisplay('chatPrivateMessages', false);
    }

    // ####################################################
    // WHITEBOARD SAVE
    // ####################################################

    // Moderator "whiteboard_cant_save": only presenters can save the whiteboard
    isWhiteboardSaveBlocked() {
        return this.isRuleActive('whiteboard_cant_save');
    }

    warnWhiteboardSaveBlocked() {
        userLog('warning', 'Saving the whiteboard is not allowed', 'top-end');
    }

    updateWhiteboardSaveButton() {
        this.getId('whiteboardSaveBtn')?.classList.toggle('hidden', this.isWhiteboardSaveBlocked());
    }

    // ####################################################
    // UPDATE ROOM MODERATOR
    // ####################################################

    updateRoomModerator(data) {
        if (!isRulesActive || isPresenter) {
            if (data.type === 'screen_annotations_cant_draw') {
                this._moderator.screen_annotations_cant_draw = data.status;
                if (typeof VideoDrawingOverlay !== 'undefined') VideoDrawingOverlay.refreshPermissions();
            }
            // Kept for when this presenter goes back to guest
            if (this.getGuestRules().includes(data.type)) this._moderator[data.type] = data.status;
            const moderator = this.getModeratorData(data);
            this.socket.emit('updateRoomModerator', moderator);
        }
    }

    // With isInitial the rules saved by a presenter that joins: the server ignores them, and answers with
    // the ones of the room, once another presenter chose them
    updateRoomModeratorALL(data, isInitial = false) {
        if (!isRulesActive || isPresenter) {
            this.getGuestRules().forEach((rule) => (this._moderator[rule] = data[rule]));
            const moderator = this.getModeratorData(data);
            this.socket.emit('updateRoomModeratorALL', { ...moderator, initial: isInitial });
        }
    }

    // Rules that limit only the guests
    getGuestRules() {
        return [
            'chat_cant_save',
            'files_cant_share',
            'editor_cant_save',
            'whiteboard_cant_save',
            ...Object.values(guestFeatureRules),
        ];
    }

    // ####################################################
    // GUEST PERMISSIONS
    // ####################################################

    // Limited for me: by the moderator as a guest, or by the server owner for everyone
    isRuleActive(rule) {
        const policy = this.featurePolicy?.rules[rule];
        if (policy === 'off') return true;
        if (isPresenter) return false;
        return policy ? policy === 'presenters' : !!this._moderator[rule];
    }

    isRuleLocked(rule) {
        return Object.hasOwn(this.featurePolicy.rules, rule);
    }

    isRecordingLocked() {
        return this.featurePolicy.recording !== 'host';
    }

    isGuestFeatureOff(feature) {
        return this.isRuleActive(guestFeatureRules[feature]);
    }

    // The buttons are hidden: this is for voice commands, shortcuts and anything else that still gets here
    isGuestFeatureBlocked(feature) {
        if (!this.isGuestFeatureOff(feature)) return false;
        this.isRuleLocked(guestFeatureRules[feature])
            ? this.userLog('warning', 'Your administrator turned this feature off', 'top-end', 6000)
            : this.userLog('warning', 'The moderator turned this feature off for guests', 'top-end', 6000);
        return true;
    }

    isChatForPresenters() {
        const policy = this.featurePolicy?.rules.chat_cant_use;
        return policy ? policy !== 'on' : !!this._moderator.chat_cant_use;
    }

    isChatAvailable() {
        return !!BUTTONS.main.chatButton && !this.isGuestFeatureOff('chat');
    }

    // Classes on the body cover also the buttons shown, or created, later
    updateGuestPermissions() {
        const { classList } = document.body;
        for (const feature of Object.keys(guestFeatureRules)) {
            const isOff = this.isGuestFeatureOff(feature);
            const className = `guest-no-${feature}`;
            if (classList.contains(className) === isOff) continue;
            classList.toggle(className, isOff);
            this.handleGuestFeature(feature, isOff);
        }
    }

    // A feature went off, or back on, for me: end what is in use
    handleGuestFeature(feature, isOff) {
        switch (feature) {
            case 'screen':
                if (isOff && this.producerLabel.has(mediaType.screen)) this.closeProducer(mediaType.screen);
                break;
            case 'chat':
                this.dropWaitingSidePanel('chat');
                if (isOff) this.stopChatTyping();
                if (isOff && this.isChatOpen) this.toggleChat(true);
                // Hidden while only the participants list was available
                if (!isOff && BUTTONS.main.chatButton) {
                    elemDisplay('chat', true, 'flex');
                    if (this.isChatOpen) this.applyParticipantsListLayout();
                }
                break;
            case 'media':
                if (isOff && this.getId('tabVideoShare')?.style.display === 'block') this.getId('tabRoomBtn')?.click();
                break;
            case 'polls':
                if (!isOff) {
                    this.socket.emit('updatePoll');
                    this.socket.emit('quiz', { action: 'list' });
                    break;
                }
                this.dropWaitingSidePanel('poll');
                if (this.isPollOpen) this.togglePoll();
                pollsContainer.innerHTML = '';
                this.pollsCount = 0;
                this.roomQuizzes?.handle({ action: 'list', quizzes: [] });
                break;
            case 'whiteboard':
                updateWhiteboardAccess();
                // Kept open, read-only, while it shows something
                if (isOff && wbIsOpen && !wbCanvas.getObjects().length) toggleWhiteboard();
                break;
            case 'editor':
                this.updateEditorAccess();
                if (isOff && this.isEditorOpen && !this.isEditorPrivate && !quill.getText().trim()) this.toggleEditor();
                break;
            case 'reactions':
                if (isOff && emojiPickerContainer.style.display === 'block') this.getId('roomEmojiCloseBtn')?.click();
                break;
            case 'hand':
                if (isOff && this.peer_info.peer_hand) this.updatePeerInfo(this.peer_name, this.peer_id, 'hand', false);
                syncGestureHandRaise();
                break;
            case 'transcription':
                if (!isOff) break;
                this.dropWaitingSidePanel('transcription');
                if (this.transcription.isRunning()) this.transcription.stop();
                if (!this.transcription.isHidden) this.transcription.toggle();
                break;
            default:
                break;
        }
        if (['chat', 'media'].includes(feature) && isParticipantsListOpen) getRoomParticipants();
    }

    dropWaitingSidePanel(name) {
        this.sidePanelsBehind = this.sidePanelsBehind.filter((panel) => panel.name !== name);
    }

    // ####################################################
    // AI ASSISTANTS ACCESS
    // ####################################################

    getAIChatAccess(peer_id) {
        if (peer_id === 'ChatGPT') return this.aiAccess.chatGPT;
        if (peer_id === 'DeepSeek') return this.aiAccess.deepSeek;
        return null;
    }

    isAIChatDisabled(peer_id) {
        const access = this.getAIChatAccess(peer_id);
        return !!access && !access.canUse;
    }

    canManageAIChat(peer_id) {
        return !!this.getAIChatAccess(peer_id)?.canManage;
    }

    warnAIChatDenied(peer_id) {
        const isChatGPT = peer_id === 'ChatGPT';
        if (this.getAIChatAccess(peer_id)?.reason === 'server') {
            return isChatGPT
                ? this.userLog('warning', 'You are not allowed to use ChatGPT on this server', 'top-end', 6000)
                : this.userLog('warning', 'You are not allowed to use DeepSeek on this server', 'top-end', 6000);
        }
        return isChatGPT
            ? this.userLog('warning', 'The moderator does not allow you to chat with ChatGPT', 'top-end', 6000)
            : this.userLog('warning', 'The moderator does not allow you to chat with DeepSeek', 'top-end', 6000);
    }

    // Changes are applied only when the server confirms them with an 'aiAccess' event
    async requestAIAccess(data) {
        const result = await this.socket.request('updateAIAccess', data).catch((error) => ({ error }));
        if (!result?.error) return true;
        console.warn('AI access not updated', result.error);
        updateAIAccessUI(this.aiAccess);
        return false;
    }

    async setAIAccessMode(provider, mode) {
        if (!(await this.requestAIAccess({ provider, mode }))) {
            return this.userLog(
                'warning',
                'You are not allowed to change who can use the AI assistant',
                'top-end',
                6000
            );
        }
        localStorageSettings[this.getAIAccessSettingKey(provider)] = mode;
        lS.setSettings(localStorageSettings);
    }

    async setPeerAIAccess(provider, peer_id, allowed) {
        if (await this.requestAIAccess({ provider, peer_id, allowed })) return;
        this.userLog('warning', 'You are not allowed to change who can use the AI assistant', 'top-end', 6000);
    }

    getAIAccessSettingKey(provider) {
        return provider === 'chatGPT' ? 'moderator_chatgpt_access' : 'moderator_deep_seek_access';
    }

    getSavedAIAccessMode(provider) {
        // Settings saved before the access modes: a disabled assistant stays disabled
        const wasDisabled =
            provider === 'chatGPT'
                ? localStorageSettings.moderator_chat_cant_chatgpt
                : localStorageSettings.moderator_chat_cant_deep_seek;
        return localStorageSettings[this.getAIAccessSettingKey(provider)] || (wasDisabled ? 'nobody' : 'everyone');
    }

    // Presenter that joins: its saved choice, ignored by the server once another presenter made one
    syncAIAccess() {
        for (const [provider, { canManage }] of Object.entries(this.aiAccess)) {
            if (!canManage) continue;
            const mode = this.getSavedAIAccessMode(provider);
            this.socket.emit('updateAIAccess', { provider, mode, initial: true });
        }
    }

    // This presenter picks who can use at least one assistant
    canSelectAIPeople() {
        return Object.values(this.aiAccess).some(({ mode, canManage }) => canManage && mode === 'selected');
    }

    // Participant menu: the assistants this presenter can allow, or not, to one person
    getAIGrants(peer_id) {
        const labels = {
            chatGPT: { allow: 'Allow ChatGPT', remove: 'Remove ChatGPT access' },
            deepSeek: { allow: 'Allow DeepSeek', remove: 'Remove DeepSeek access' },
        };
        return Object.entries(this.aiAccess)
            .filter(([, { mode, canManage, eligible }]) => {
                return canManage && mode === 'selected' && eligible?.includes(peer_id);
            })
            .map(([provider, { selected }]) => {
                const isAllowed = selected.includes(peer_id);
                return { provider, isAllowed, label: labels[provider][isAllowed ? 'remove' : 'allow'] };
            });
    }

    // Chat menu: the same choices of the participant menu, for the person in the open private chat
    updateChatAIGrants(participants = this.chatParticipants) {
        this.chatParticipants = participants;
        const item = this.getId('chatAIGrants');
        if (!item) return;
        const peer_info = participants.get(this.chatPeerId)?.peer_info;
        // Presenters already have access
        const canGrant = isRulesActive && isPresenter && !!peer_info && !peer_info.peer_presenter;
        const grants = canGrant ? this.getAIGrants(this.chatPeerId) : [];
        const buttons = grants.map(({ provider, label, isAllowed }) =>
            renderRoomTemplate('participantListActionButtonTemplate', {
                attrs: {
                    buttonId: `chat_${provider}Access`,
                    onClick: `rc.setPeerAIAccess('${provider}', '${this.chatPeerId}', ${!isAllowed})`,
                },
                html: { iconHtml: isAllowed ? _PEER.aiAllowed : _PEER.ai },
                text: { label },
            })
        );
        item.innerHTML = buttons.length ? `${buttons.join('')}<hr />` : '';
        item.classList.toggle('hidden', !buttons.length);
    }

    // Participants list badge: what this person can use while only selected people can, presenters included
    getAIBadgeLabel(peer_id, isPeerPresenter) {
        const canUse = ({ mode, canManage, eligible, selected }) => {
            if (!canManage || mode !== 'selected' || !eligible?.includes(peer_id)) return false;
            return isPeerPresenter || selected.includes(peer_id);
        };
        const chatGPT = canUse(this.aiAccess.chatGPT);
        const deepSeek = canUse(this.aiAccess.deepSeek);
        if (chatGPT && deepSeek) return 'Can use ChatGPT and DeepSeek';
        if (chatGPT) return 'Can use ChatGPT';
        return deepSeek ? 'Can use DeepSeek' : '';
    }

    handleAIAccess({ access, silent = false }) {
        const previous = this.aiAccess;
        this.aiAccess = access;
        updateAIAccessUI(access);
        this.refreshAIChats();
        if (silent) return;

        const isChanged = (provider) => previous[provider].canUse !== access[provider].canUse;
        if (isChanged('chatGPT')) {
            access.chatGPT.canUse
                ? this.userLog('info', 'You can now use ChatGPT', 'top-end')
                : this.userLog('info', 'You can no longer use ChatGPT', 'top-end');
        }
        if (isChanged('deepSeek')) {
            access.deepSeek.canUse
                ? this.userLog('info', 'You can now use DeepSeek', 'top-end')
                : this.userLog('info', 'You can no longer use DeepSeek', 'top-end');
        }
    }

    refreshAIChats() {
        this.leaveDisabledAIChat();
        if (isParticipantsListOpen) getRoomParticipants();
    }

    leaveDisabledAIChat() {
        if (this.isAIChatDisabled(this.chatPeerId)) this.leaveCurrentChat();
    }

    leaveCurrentChat() {
        // What is being typed for the assistant or the peer must not continue in the public chat
        chatMessage.blur();

        if (this.isChatOpen && !this._moderator.chat_cant_publicly) {
            return this.showPeerAboutAndMessages('all', 'all');
        }

        if (this.isChatOpen) this.toggleChat(true);

        // Chat closed: select Everyone without marking its messages as read
        this.stopChatTyping();
        this.switchChatDraft('all');
        this.chatPeerId = 'all';
        this.chatPeerName = 'all';
        this.chatPeerAvatar = '';
        isChatGPTOn = false;
        isDeepSeekOn = false;
        this.hidePeerMessages();
        this.setChatAbout({ label: 'Chat', name: 'Everyone', avatar: image.all, isPublic: true });
        elemDisplay('chatPublicMessages', true);
    }

    getModeratorData(data) {
        return {
            peer_name: this.peer_name,
            peer_uuid: this.peer_uuid,
            moderator: data,
        };
    }

    handleUpdateRoomModerator(data) {
        switch (data.type) {
            case 'video_start_privacy':
                // Policy flag only: never applies privacy to an already-joined peer
                this._moderator.video_start_privacy = data.status;
                if (isPresenter) rc.roomMessage('video_start_privacy', data.status);
                break;
            case 'audio_start_muted':
                this._moderator.audio_start_muted = data.status;
                if (isPresenter) rc.roomMessage('audio_start_muted', data.status);
                break;
            case 'video_start_hidden':
                this._moderator.video_start_hidden = data.status;
                if (isPresenter) rc.roomMessage('video_start_hidden', data.status);
                break;
            case 'noise_suppression_start_off':
                // Policy flag only: applied when someone joins, current peers use the "all participants" action
                this._moderator.noise_suppression_start_off = data.status;
                if (isPresenter) rc.roomMessage('noise_suppression_start_off', data.status);
                break;
            case 'audio_cant_unmute':
                this._moderator.audio_cant_unmute = data.status;
                this.updateDeviceTabs();
                rc.roomMessage('audio_cant_unmute', data.status);
                break;
            case 'video_cant_unhide':
                this._moderator.video_cant_unhide = data.status;
                this.updateDeviceTabs();
                rc.roomMessage('video_cant_unhide', data.status);
                break;
            case 'screen_cant_share':
                this._moderator.screen_cant_share = data.status;
                rc.roomMessage('screen_cant_share', data.status);
                break;
            case 'screen_annotations_cant_draw':
                this._moderator.screen_annotations_cant_draw = data.status;
                if (typeof VideoDrawingOverlay !== 'undefined') VideoDrawingOverlay.refreshPermissions();
                rc.roomMessage('screen_annotations_cant_draw', data.status);
                break;
            case 'chat_cant_privately':
                this._moderator.chat_cant_privately = data.status;
                rc.roomMessage('chat_cant_privately', data.status);
                break;
            case 'chat_cant_publicly':
                this._moderator.chat_cant_publicly = data.status;
                if (isParticipantsListOpen) getRoomParticipants();
                rc.roomMessage('chat_cant_publicly', data.status);
                break;
            case 'chat_cant_save':
                this._moderator.chat_cant_save = data.status;
                this.updateChatSaveButton();
                rc.roomMessage('chat_cant_save', data.status);
                break;
            case 'files_cant_share':
                this._moderator.files_cant_share = data.status;
                this.updateFileSharingTools();
                if (isParticipantsListOpen) getRoomParticipants();
                rc.roomMessage('files_cant_share', data.status);
                break;
            case 'editor_cant_save':
                this._moderator.editor_cant_save = data.status;
                this.updateEditorSaveTools();
                rc.roomMessage('editor_cant_save', data.status);
                break;
            case 'whiteboard_cant_save':
                this._moderator.whiteboard_cant_save = data.status;
                this.updateWhiteboardSaveButton();
                rc.roomMessage('whiteboard_cant_save', data.status);
                break;
            case 'media_cant_sharing':
                this._moderator.media_cant_sharing = data.status;
                rc.roomMessage('media_cant_sharing', data.status);
                break;
            case 'media_cant_control':
                this._moderator.media_cant_control = data.status;
                this.updateShareMediaControls();
                rc.roomMessage('media_cant_control', data.status);
                break;
            case 'polls_cant_create':
                this._moderator.polls_cant_create = data.status;
                rc.roomMessage('polls_cant_create', data.status);
                break;
            case 'chat_cant_use':
            case 'polls_cant_use':
            case 'whiteboard_cant_use':
            case 'editor_cant_use':
            case 'snapshot_cant_take':
            case 'reactions_cant_send':
            case 'hand_cant_raise':
            case 'transcription_cant_use':
                this._moderator[data.type] = data.status;
                rc.roomMessage(data.type, data.status);
                break;
            default:
                break;
        }
        this.updateGuestPermissions();
        // Keep this peer's moderator panel in sync when another presenter changes a rule
        if (typeof updateModeratorSwitchUI === 'function') updateModeratorSwitchUI(data.type, data.status);
    }

    handleUpdateRoomModeratorALL(data) {
        const isChanged = (rule) => !!data[rule] !== !!this._moderator[rule];
        const isDevicesChanged = ['audio_cant_unmute', 'video_cant_unhide'].some(isChanged);
        if (!isPresenter && Object.keys(data).some(isChanged)) {
            this.userLog('info', 'The moderator changed what guests can use', 'top-end', 4000);
        }
        this._moderator = data;
        if (isDevicesChanged) this.updateDeviceTabs();
        this.updateGuestPermissions();
        this.updateChatSaveButton();
        this.updateFileSharingTools();
        this.updateEditorSaveTools();
        this.updateWhiteboardSaveButton();
        if (typeof VideoDrawingOverlay !== 'undefined') VideoDrawingOverlay.refreshPermissions();
        this.updateShareMediaControls();
        if (isParticipantsListOpen) getRoomParticipants();
        console.log('Update Room Moderator data all', this._moderator);
        // Reflect the full moderator state on the switches so every presenter stays aligned
        if (typeof loadModeratorDataFromRoom === 'function') loadModeratorDataFromRoom();
    }

    getModerator() {
        console.log('Get Moderator', this._moderator);
        return this._moderator;
    }

    // ####################################################
    // FOLLOW ME
    // ####################################################

    applyPendingFollowMe() {
        if (!this._pendingFollowMe) return;
        const { peerId, action } = this._pendingFollowMe;
        this._pendingFollowMe = null;

        this.userLog('info', `${icons.moderator} Moderator has Everyone Follows Me enabled`, 'top-end');

        if (peerId && action) {
            setTimeout(() => {
                if (action === 'pin') {
                    this.followMePin(peerId);
                } else if (action === 'focus') {
                    this.followMeFocus(peerId);
                }
            }, 1000);
        }
    }

    handleFollowMeData = (data) => {
        console.log('SocketOn Follow me', data);
        this.handleFollowMe(data);
    };

    toggleFollowMe(enabled) {
        this.isFollowMeActive = enabled;
        this.emitFollowMe({ action: 'toggle', status: enabled });
        if (enabled) {
            if (this.isVideoPinned && this.pinnedVideoPlayerId) {
                const videoEl = this.getId(this.pinnedVideoPlayerId);
                const peerId = videoEl ? videoEl.getAttribute('name') : null;
                if (peerId) {
                    this.emitFollowMe({ action: 'pin', peerId: peerId });
                }
            }
            if (isHideALLVideosActive) {
                const focused = this.videoMediaContainer.querySelector('[focus-mode]');
                if (focused) {
                    const focusedVideo = focused.querySelector('video[name]');
                    const peerId = focusedVideo ? focusedVideo.getAttribute('name') : null;
                    if (peerId) {
                        this.emitFollowMe({ action: 'focus', peerId: peerId });
                    }
                }
            }
        }
        if (!enabled) {
            this.emitFollowMe({ action: 'unpin' });
            this.emitFollowMe({ action: 'unfocus' });
        }
    }

    emitFollowMe(data) {
        if (!isPresenter) return;
        this.socket.emit('followMe', {
            peer_name: this.peer_name,
            peer_uuid: this.peer_uuid,
            ...data,
        });
    }

    handleFollowMe(data) {
        if (isPresenter) return;

        switch (data.action) {
            case 'toggle':
                data.status
                    ? this.userLog('info', `${icons.moderator} Moderator enabled: Everyone Follows Me`, 'top-end')
                    : this.userLog('info', `${icons.moderator} Moderator disabled: Everyone Follows Me`, 'top-end');
                break;
            case 'pin':
                this.followMePin(data.peerId);
                break;
            case 'unpin':
                this.followMeUnpin();
                break;
            case 'focus':
                this.followMeFocus(data.peerId);
                break;
            case 'unfocus':
                this.followMeUnfocus(data.peerId);
                break;
            default:
                break;
        }
    }

    followMePin(peerId) {
        if (this.isVideoPinned) {
            this.followMeUnpin();
        }
        const videoEl = this.getVideoElementByPeerId(peerId);
        if (videoEl) {
            const btnPn = this.getId(`${videoEl.id}__pin`);
            if (btnPn) {
                btnPn.click();
                return;
            }
        }
        console.warn('Follow me pin: no video found for peer', peerId);
    }

    followMeUnpin() {
        if (!this.isVideoPinned || !this.pinnedVideoPlayerId) return;
        const btnPn = this.getId(`${this.pinnedVideoPlayerId}__pin`);
        if (btnPn) {
            btnPn.click();
        }
    }

    followMeFocus(peerId) {
        // Switching focus keeps the speaker view to come back to, instead of restoring it in between
        const restoreView = this.focusRestoreView;
        if (isHideALLVideosActive) {
            this.focusRestoreView = null;
            this.followMeUnfocus();
        }
        const videoEl = this.getVideoElementByPeerId(peerId);
        if (videoEl) {
            const containerId = videoEl.id + '__video';
            const container = this.getId(containerId);
            if (container) {
                this.toggleFocusMode(containerId);
                if (restoreView && !this.focusRestoreView) this.focusRestoreView = restoreView;
                return;
            }
        }
        if (restoreView) {
            this.focusRestoreView = restoreView;
            this.restorePinnedViewAfterFocus();
        }
        console.warn('Follow me focus: no video found for peer', peerId);
    }

    followMeUnfocus(peerId) {
        if (!isHideALLVideosActive) return;
        const focused = this.videoMediaContainer.querySelector('[focus-mode]');
        if (focused) {
            this.toggleFocusMode(focused.id);
        }
    }

    getVideoElementByPeerId(peerId) {
        const videos = document.querySelectorAll('video[name]');
        for (const video of videos) {
            if (video.getAttribute('name') === peerId) return video;
        }
        return null;
    }

    getParticipantMediaElementByPeerId(peerId) {
        return this.getVideoElementByPeerId(peerId) || this.getId(peerId + '__img');
    }

    isMyMediaElement(mediaElement) {
        return mediaElement.getAttribute('name') === this.peer_id || mediaElement.id === `${this.peer_id}__img`;
    }

    // What a Follow me leader or the Livestream host has on the stage is what everyone watches: it can be themselves
    isMyStageShared() {
        return participantViewMode.value === 'livestream' || (this.isFollowMeActive && isPresenter);
    }

    // Nothing is pinned, or only myself while waiting for someone else
    isStageAvailable() {
        if (!this.isVideoPinned) return true;
        return !!this.autoPinnedSelfId && this.autoPinnedSelfId === this.pinnedVideoPlayerId && !this.isMyStageShared();
    }

    getAutoPinVideoElement() {
        const canPin = (mediaElement) => {
            if (!mediaElement || !this.getId(`${mediaElement.id}__pin`)) return false;
            // Hidden tiles would leave the stage empty, those collapsed by the tile limit show again when pinned
            const tile = mediaElement.closest('.Camera');
            return tile?.style.display !== 'none' || tile.dataset.overLimit === 'true';
        };

        const presenterIds = [];
        if (this.peer_info.peer_presenter && this.isMyStageShared()) presenterIds.push(this.peer_id);
        for (const peer of this.peers.values()) {
            const peerInfo = peer?.peer_info;
            if (peerInfo?.peer_presenter && peerInfo.peer_id !== this.peer_id) presenterIds.push(peerInfo.peer_id);
        }
        for (const presenterId of presenterIds) {
            const presenterMediaElement = this.getParticipantMediaElementByPeerId(presenterId);
            if (canPin(presenterMediaElement)) return presenterMediaElement;
        }

        const dominantMediaElementId = this._dominantSpeakerState?.prevMediaElementId;
        const dominantMediaElement = dominantMediaElementId ? this.getId(dominantMediaElementId) : null;
        if (canPin(dominantMediaElement)) return dominantMediaElement;

        const mediaElements = Array.from(
            document.querySelectorAll(
                ['#videoMediaContainer', '#videoPinMediaContainer']
                    .flatMap((id) => [`${id} video[name]`, `${id} [data-camera-off="true"] > img`])
                    .join(',')
            )
        ).filter(canPin);
        // Myself only when there is nobody else
        return mediaElements.find((mediaElement) => !this.isMyMediaElement(mediaElement)) || mediaElements[0];
    }

    autoPinVideoForLayout() {
        if (!this.isStageAvailable()) return true;
        const videoEl = this.getAutoPinVideoElement();
        if (!videoEl) return this.isVideoPinned;
        if (this.isVideoPinned && this.pinnedVideoPlayerId === videoEl.id) return true;

        // Someone taking my place on the stage must not play the pin click sound
        const wasPinSoundMuted = this.isPinSoundMuted;
        this.isPinSoundMuted = wasPinSoundMuted || this.isVideoPinned;
        try {
            this.getId(`${videoEl.id}__pin`).click();
        } finally {
            this.isPinSoundMuted = wasPinSoundMuted;
        }
        if (this.isVideoPinned && this.isMyMediaElement(videoEl)) this.autoPinnedSelfId = videoEl.id;
        return this.isVideoPinned;
    }

    // ####################################################
    // PIN PEER FROM PARTICIPANTS LIST
    // ####################################################

    togglePinPeer(peerId) {
        if (this.isMobileDevice) {
            return this.userLog('info', 'Pin video is not supported on mobile devices', 'top-end');
        }

        const videoEl = this.getVideoElementByPeerId(peerId);
        const btnPn = videoEl ? this.getId(`${videoEl.id}__pin`) : null;

        if (!btnPn) {
            return this.userLog('info', 'No video available to pin for this participant', 'top-end');
        }

        btnPn.click();

        if (isParticipantsListOpen) getRoomParticipants();
    }

    // ####################################################
    // UPDATE PEER INFO
    // ####################################################

    updatePeerInfo(peer_name, peer_id, type, status, emit = true, presenter = false) {
        if (emit) {
            switch (type) {
                case 'audio':
                    this.setIsAudio(peer_id, status);
                    break;
                case 'video':
                    this.setIsVideo(status);
                    break;
                case 'screen':
                    this.setIsScreen(status);
                    break;
                case 'hand':
                    this.peer_info.peer_hand = status;
                    const peer_hand = this.getPeerHandBtn(peer_id);
                    if (status) {
                        if (peer_hand) peer_hand.style.display = 'inline-flex';
                        this.event(_EVENTS.raiseHand);
                        this.sound('raiseHand');
                    } else {
                        if (peer_hand) peer_hand.style.display = 'none';
                        this.event(_EVENTS.lowerHand);
                    }
                    break;
                case 'avatar':
                    this.peer_avatar = status;
                    this.peer_info.peer_avatar = status;
                    this.setVideoAvatarImgName(peer_id + '__img', peer_name, status);
                    this.syncSettingsVideoPreview();
                    break;
                default:
                    break;
            }
            const data = {
                room_id: this.room_id,
                peer_name: peer_name,
                peer_id: peer_id,
                type: type,
                status: status,
                broadcast: true,
            };
            this.socket.emit('updatePeerInfo', data);
        } else {
            const canUpdateMediaStatus = !isBroadcastingEnabled || (isBroadcastingEnabled && presenter);
            switch (type) {
                case 'audio':
                    // Broadcasting viewers have no mic controls, but still see who is muted
                    canUpdateMediaStatus
                        ? this.setPeerAudio(peer_id, status)
                        : this.setPeerAudioBadges(peer_id, status);
                    break;
                case 'video':
                    break;
                case 'screen':
                    break;
                case 'hand':
                    const peer_hand = this.getPeerHandBtn(peer_id);
                    if (status) {
                        if (peer_hand) peer_hand.style.display = 'inline-flex';
                        this.userLog(
                            'warning',
                            peer_name + '  ' + _PEER.raiseHand + ' has raised the hand',
                            'top-end',
                            10000
                        );
                        this.sound('raiseHand');
                    } else {
                        if (peer_hand) peer_hand.style.display = 'none';
                    }
                    break;
                case 'avatar':
                    this.setVideoAvatarImgName(peer_id + '__img', peer_name, status);
                    break;
                default:
                    break;
            }
        }
        if (isParticipantsListOpen) getRoomParticipants();
    }

    // The server hides guests and raised hands from broadcasting guests: realign when the mode or a role changes
    async syncBroadcastPeers() {
        try {
            const peers = await getRoomPeers();
            for (const [peer_id, peer] of peers) this.peers.set(peer_id, peer);
            document.querySelectorAll('[id$="__hand"]').forEach((hand) => {
                const peer_info = peers.get(hand.id.slice(0, -'__hand'.length))?.peer_info;
                hand.style.display = peer_info?.peer_hand ? 'inline-flex' : 'none';
            });
            this.leaveHiddenPeerChat(peers);
            if (isParticipantsListOpen) getRoomParticipants();
        } catch (error) {
            console.error('Failed to sync broadcast peers', error);
        }
    }

    leaveHiddenPeerChat(peers) {
        if (!isBroadcastingEnabled || isPresenter) return;
        if (['all', 'ChatGPT', 'DeepSeek'].includes(this.chatPeerId) || peers.has(this.chatPeerId)) return;
        this.leaveCurrentChat();
    }

    checkPeerInfoStatus(peer_info) {
        let peer_id = peer_info.peer_id;
        let peer_hand_status = peer_info.peer_hand;
        if (peer_hand_status) {
            let peer_hand = this.getPeerHandBtn(peer_id);
            if (peer_hand) peer_hand.style.display = 'flex';
        }
        //...
    }

    popupPeerInfo(id, peer_info) {
        if (this.showPeerInfo && !this.isMobileDevice) {
            // Format the peer info into a structured string
            const peerInfoFormatted = this.getPeerUiInfos();

            // Apply the improved Tippy.js tooltip
            this.setTippy(
                id,
                `<div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.5;">${peerInfoFormatted}</div>`,
                'top-start',
                true
            );
        }
    }

    getPeerUiInfos() {
        // console.log('PEER_INFO', peer_info);
        const {
            join_data_time,
            peer_name,
            peer_presenter,
            is_desktop_device,
            is_mobile_device,
            is_tablet_device,
            is_ipad_pro_device,
            os_name,
            os_version,
            browser_name,
            browser_version,
        } = peer_info;

        const emojiPeerInfo = [
            { label: 'Join Time', value: join_data_time, emoji: '⏰' },
            { label: 'Name', value: peer_name, emoji: '👤' },
            { label: 'Presenter', value: peer_presenter ? 'Yes' : 'No', emoji: peer_presenter ? '⭐' : '🎤' },
            { label: 'Desktop Device', value: is_desktop_device ? 'Yes' : 'No', emoji: '💻' },
            { label: 'Mobile Device', value: is_mobile_device ? 'Yes' : 'No', emoji: '📱' },
            { label: 'Tablet Device', value: is_tablet_device ? 'Yes' : 'No', emoji: '📲' },
            { label: 'iPad Pro', value: is_ipad_pro_device ? 'Yes' : 'No', emoji: '📱' },
            { label: 'OS', value: `${os_name} ${os_version}`, emoji: '🖥️' },
            { label: 'Browser', value: `${browser_name} ${browser_version}`, emoji: '🌐' },
        ];

        // Format the peer info into a structured string
        return emojiPeerInfo.map((item) => `${item.emoji} <b>${item.label}:</b> ${item.value}`).join('<br/>');
    }

    // ####################################################
    // HANDLE PEER GEOLOCATION
    // ####################################################

    askPeerGeoLocation(peer_id) {
        const cmd = {
            type: 'geoLocation',
            from_peer_name: this.peer_name,
            from_peer_id: this.peer_id,
            peer_id: peer_id,
            broadcast: false,
        };
        this.emitCmd(cmd);
        this.peerActionProgress(
            'Geolocation',
            'Geolocation requested. Please wait for confirmation...',
            6000,
            'geolocation'
        );
    }

    sendPeerGeoLocation(peer_id, type, data) {
        const cmd = {
            type: type,
            from_peer_name: this.peer_name,
            from_peer_id: this.peer_id,
            peer_id: peer_id,
            data: data,
            broadcast: false,
        };
        this.emitCmd(cmd);
    }

    // The server shares only the country of the participants (GEO_LOCATION_MODE=country)
    isCountryOnly() {
        return this.geoLocationMode === 'country';
    }

    confirmPeerGeoLocation(cmd) {
        if (this.isCountryOnly()) return this.confirmPeerCountry(cmd);
        this.sound('notify');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.geolocation,
            position: 'center',
            title: 'Geo Location',
            html: renderRoomTemplate('popupGeoLocationPromptTemplate', {
                text: {
                    message: `Would you like to share your location to ${cmd.from_peer_name}?`,
                },
            }),
            showDenyButton: true,
            confirmButtonText: 'Share location',
            denyButtonText: "Don't share",
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            result.isConfirmed ? this.getPeerGeoLocation(cmd.from_peer_id) : this.denyPeerGeoLocation(cmd.from_peer_id);
        });
    }

    getPeerGeoLocation(peer_id, options = {}) {
        if ('geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
                function (position) {
                    const geoLocation = {
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                    };
                    console.log('GeoLocation --->', geoLocation);

                    rc.sendPeerGeoLocation(peer_id, 'geoLocationOK', geoLocation);
                    // openURL(`https://www.openstreetmap.org/?mlat=${geoLocation.latitude}&mlon=${geoLocation.longitude}`, true);
                    // openURL(`http://maps.apple.com/?ll=${geoLocation.latitude},${geoLocation.longitude}`, true);
                    // openURL(`https://www.google.com/maps/search/?api=1&query=${geoLocation.latitude},${geoLocation.longitude}`, true);
                },
                function (error) {
                    let geoError = error;
                    switch (error.code) {
                        case error.PERMISSION_DENIED:
                            geoError = 'User denied the request for Geolocation';
                            break;
                        case error.POSITION_UNAVAILABLE:
                            geoError = 'Location information is unavailable';
                            break;
                        case error.TIMEOUT:
                            geoError = 'The request to get user location timed out';
                            break;
                        case error.UNKNOWN_ERROR:
                            geoError = 'An unknown error occurred';
                            break;
                        case 'NOT_SUPPORTED':
                            geoError = 'Geolocation is not supported by this browser';
                            break;
                        default:
                            geoError =
                                'Unable to retrieve your location. Please ensure location services are enabled in your device and browser settings, and try again';
                            break;
                    }
                    // Add suggestion for unknown errors
                    if (
                        error.code === error.UNKNOWN_ERROR ||
                        error.code === undefined ||
                        geoError.startsWith('Unable to retrieve')
                    ) {
                        geoError +=
                            ' If the problem persists, check your device and browser location permissions, and ensure you have a clear view of the sky (for GPS)';
                    }
                    rc.sendPeerGeoLocation(peer_id, 'geoLocationKO', `${rc.peer_name}: ${geoError}`);
                    rc.userLog('warning', geoError, 'top-end', 5000);
                },
                {
                    enableHighAccuracy: true,
                    timeout: 10000,
                    maximumAge: 0,
                    ...options,
                }
            );
        } else {
            rc.sendPeerGeoLocation(
                peer_id,
                'geoLocationKO',
                `${rc.peer_name}: Geolocation is not supported by this browser`
            );
            rc.userLog('warning', 'Geolocation is not supported by this browser', 'top-end', 5000);
        }
    }

    denyPeerGeoLocation(peer_id) {
        rc.sendPeerGeoLocation(peer_id, 'geoLocationKO', `${rc.peer_name}: Has declined permission for geolocation`);
    }

    confirmPeerCountry(cmd) {
        const question =
            window.i18n?.t('Would you like to share your country with {name}?', 'dialogs') ||
            'Would you like to share your country with {name}?';
        this.sound('notify');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.geolocation,
            position: 'center',
            title: 'Country',
            html: renderRoomTemplate('popupShareCountryTemplate', {
                text: { message: question.replace('{name}', () => cmd.from_peer_name) },
            }),
            showDenyButton: true,
            confirmButtonText: 'Share country',
            denyButtonText: "Don't share",
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            // The server looks up the country, the browser position is never read
            result.isConfirmed
                ? this.sendPeerGeoLocation(cmd.from_peer_id, 'geoLocationOK', null)
                : this.denyPeerGeoLocation(cmd.from_peer_id);
        });
    }

    handlePeerCountry(cmd) {
        if (!cmd.data?.country_code) {
            const message =
                window.i18n?.t('{name}: country not available', 'toasts') || '{name}: country not available';
            this.sound('alert');
            this.userLog(
                'warning',
                message.replace('{name}', () => cmd.from_peer_name),
                'top-end',
                5000
            );
            return;
        }
        this.sound('notify');
        Swal.fire({
            background: swalBackground,
            imageUrl: image.geolocation,
            position: 'center',
            title: 'Country',
            html: renderRoomTemplate('popupPeerCountryTemplate', {
                text: { message: `${cmd.from_peer_name}: ${this.formatCountry(cmd.data)}` },
            }),
            confirmButtonText: 'OK',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
    }

    // { country_code: 'ES', country_name: 'Spain' } -> '🇪🇸 Spain', named in the UI language when possible
    formatCountry({ country_code, country_name }) {
        const flag = String.fromCodePoint(...[...country_code].map((char) => 0x1f1a5 + char.charCodeAt(0)));
        let name = country_name;
        try {
            const lang = window.i18n?.getLang?.() || navigator.language;
            name = new Intl.DisplayNames([lang], { type: 'region' }).of(country_code);
        } catch (error) {
            console.warn('Country name not localized', error.message);
        }
        return `${flag} ${name || country_code}`;
    }

    handleGeoPeerLocation(cmd) {
        if (this.isCountryOnly()) return this.handlePeerCountry(cmd);
        const geoLocation = cmd.data;
        this.sound('notify');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            imageUrl: image.geolocation,
            position: 'center',
            title: 'Geo Location',
            html: renderRoomTemplate('popupGeoLocationPromptTemplate', {
                text: {
                    message: `Would you like to open ${cmd.from_peer_name} geolocation?`,
                },
            }),
            showCancelButton: true,
            confirmButtonText: 'Open map',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                // openURL(`https://www.openstreetmap.org/?mlat=${geoLocation.latitude}&mlon=${geoLocation.longitude}`, true);
                // openURL(`http://maps.apple.com/?ll=${geoLocation.latitude},${geoLocation.longitude}`, true);
                openURL(
                    `https://www.google.com/maps/search/?api=1&query=${geoLocation.latitude},${geoLocation.longitude}`,
                    true
                );
            }
        });
    }

    // ####################################################
    // HANDLE REMOTE CONTROL (RustDesk handshake)
    // ####################################################

    getRemotePeerName(peer_id) {
        // this.peers is only filled at join time, so peers who joined later are read from the DOM
        const name = this.getId(peer_id + '__name')?.textContent || this.peers.get(peer_id)?.peer_info?.peer_name;
        return name?.trim() || 'Participant';
    }

    async askPeerRemoteControl(peer_id) {
        if (!this.remoteControlEnabled || !isPresenter) return;
        const result = await Swal.fire({
            background: swalBackground,
            position: 'center',
            title: 'Request remote control?',
            html: renderRoomTemplate('popupRemoteControlConfirmTemplate', {
                text: { name: this.getRemotePeerName(peer_id) },
            }),
            showCancelButton: true,
            confirmButtonText: 'Send request',
            cancelButtonText: 'Cancel',
            focusCancel: true,
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        });
        if (!result.isConfirmed || !this.remoteControlEnabled || !isPresenter) return;
        this.remoteControlPeerId = peer_id;
        this.emitCmd({
            type: 'remoteControl',
            from_peer_name: this.peer_name,
            from_peer_id: this.peer_id,
            from_peer_uuid: this.peer_uuid,
            peer_id: peer_id,
            broadcast: false,
        });
        this.userLog('success', 'Remote control requested. Waiting for confirmation...', 'top-end', 6000);
    }

    sendPeerRemoteControl(peer_id, type, data) {
        this.emitCmd({
            type: type,
            from_peer_name: this.peer_name,
            from_peer_id: this.peer_id,
            peer_id: peer_id,
            data: data,
            broadcast: false,
        });
    }

    confirmPeerRemoteControl(cmd) {
        if (!this.remoteControlEnabled) return;
        this.sound('notify');
        let downloadUrl = /^(https?:\/\/|\/(?!\/))/i.test(this.remoteControlDownloadUrl)
            ? this.remoteControlDownloadUrl
            : null;
        // The built-in setup page requires the room token sent with the request
        if (downloadUrl === '/remote-control/setup' && typeof cmd.setup_token === 'string') {
            downloadUrl += `?t=${encodeURIComponent(cmd.setup_token)}`;
        }
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            position: 'center',
            title: 'Remote control request',
            html: renderRoomTemplate('popupRemoteControlPromptTemplate', {
                text: { name: cmd.from_peer_name },
                attrs: { downloadUrl },
            }),
            showDenyButton: true,
            confirmButtonText: 'Allow control',
            denyButtonText: 'Deny',
            focusConfirm: false,
            didOpen: (popup) => this.setupRemoteControlCredentials(popup),
            preConfirm: () => this.readRemoteControlCredentials(),
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            result.isConfirmed
                ? this.sendPeerRemoteControl(cmd.from_peer_id, 'remoteControlOK', result.value)
                : this.sendPeerRemoteControl(
                      cmd.from_peer_id,
                      'remoteControlKO',
                      `${this.peer_name}: Has declined the remote control request`
                  );
        });
    }

    setupRemoteControlCredentials(popup) {
        const id = popup.querySelector('#remoteControlId');
        const password = popup.querySelector('#remoteControlPassword');
        const toggle = popup.querySelector('#remoteControlPasswordToggle');

        [id, password].forEach((input) => {
            input.addEventListener('input', () => this.setRemoteControlInputError(popup, input, false));
            input.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' || e.isComposing) return;
                e.preventDefault();
                Swal.clickConfirm();
            });
        });
        toggle.addEventListener('click', () => {
            const show = password.type === 'password';
            password.type = show ? 'text' : 'password';
            toggle.setAttribute('aria-pressed', show);
            toggle.firstElementChild.className = show ? 'fas fa-eye-slash' : 'fas fa-eye';
        });
        id.focus();
    }

    setRemoteControlInputError(popup, input, hasError) {
        input.parentElement.classList.toggle('is-invalid', hasError);
        input.setAttribute('aria-invalid', hasError);
        popup.querySelector(`#${input.id}Error`).hidden = !hasError;
    }

    // Returns { id, password }, or false to keep the dialog open
    readRemoteControlCredentials() {
        const popup = Swal.getPopup();
        const inputs = {
            id: popup.querySelector('#remoteControlId'),
            password: popup.querySelector('#remoteControlPassword'),
        };
        // RustDesk shows the ID grouped by spaces (123 456 789)
        const id = inputs.id.value.replace(/\s+/g, '');
        const password = inputs.password.value.trim();

        const invalid = [];
        if (!/^[\w.@:-]{6,64}$/.test(id)) invalid.push(inputs.id);
        if (!/^[^\s<>&"'`]{1,64}$/.test(password)) invalid.push(inputs.password);
        Object.values(inputs).forEach((input) =>
            this.setRemoteControlInputError(popup, input, invalid.includes(input))
        );
        if (invalid.length === 0) return { id, password };

        invalid[0].focus();
        return false;
    }

    // Numeric IDs grouped as RustDesk shows them (123 456 789)
    formatRemoteControlId(id) {
        return /^\d+$/.test(id) ? id.replace(/\B(?=(\d{3})+$)/g, ' ') : id;
    }

    handleRemoteControlOK(cmd) {
        // Accept answers only from the peer we asked
        if (!this.remoteControlEnabled || cmd.from_peer_id !== this.remoteControlPeerId) return;
        this.remoteControlPeerId = null;
        const { id, password } = cmd.data;
        this.sound('notify');
        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            background: swalBackground,
            position: 'center',
            title: 'Remote control',
            html: renderRoomTemplate('popupRemoteControlReadyTemplate', {
                text: { name: cmd.from_peer_name, id: this.formatRemoteControlId(id), password },
            }),
            showCancelButton: true,
            confirmButtonText: 'Open RustDesk',
            cancelButtonText: 'Cancel',
            didOpen: (popup) => {
                popup.querySelectorAll('[data-copy]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const copied = await copyTextToClipboard(btn.dataset.copy === 'id' ? id : password);
                        // Toasts wait for the dialog to close: show it on the button
                        btn.firstElementChild.className = copied ? 'fas fa-check' : 'fas fa-xmark';
                        setTimeout(() => (btn.firstElementChild.className = 'far fa-copy'), 1500);
                    });
                });
            },
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            // Desktop RustDesk ignores the password parameter, so it must be pasted manually
            if (result.isConfirmed) {
                window.location.href = `rustdesk://connection/new/${encodeURIComponent(id)}?password=${encodeURIComponent(password)}`;
            }
        });
    }

    // ##############################################
    // Video AI (LiveAvatar / Anam)
    // ##############################################

    initVideoAIProviderSelector() {
        const providerSelect = this.getId('avatarProvider');
        if (!providerSelect) return;

        const available = VideoAI.providers?.available || {};
        const liveavatarEnabled = !!available.liveavatar;
        const anamEnabled = !!available.anam;

        const liveavatarOption = providerSelect.querySelector('option[value="liveavatar"]');
        const anamOption = providerSelect.querySelector('option[value="anam"]');
        // Safari ignores display/hidden on <option>, so disabled providers are removed from the DOM
        if (liveavatarOption && !liveavatarEnabled) liveavatarOption.remove();
        if (anamOption && !anamEnabled) anamOption.remove();

        if (VideoAI.provider === 'anam' && !anamEnabled) {
            VideoAI.provider = liveavatarEnabled ? 'liveavatar' : 'anam';
        } else if (VideoAI.provider === 'liveavatar' && !liveavatarEnabled) {
            VideoAI.provider = anamEnabled ? 'anam' : 'liveavatar';
        }

        providerSelect.value = VideoAI.provider;
    }

    loadVideoAIProviderData() {
        this.initVideoAIProviderSelector();
        this.getAvatarList(VideoAI.provider);
        this.getVoiceList(VideoAI.provider);
    }

    getAvatarList(provider = VideoAI.provider) {
        this.socket
            .request('getAvatarList', { provider })
            .then(function (completion) {
                VideoAI.provider = completion?.provider || provider || VideoAI.provider;
                const avatarVideoAIPreview = document.getElementById('avatarVideoAIPreview');
                const avatarVideoAISpinner = document.getElementById('avatarVideoAISpinner');
                const avatarVideoAIcontainer = document.getElementById('avatarVideoAIcontainer');
                const avatarVideoAICount = document.getElementById('avatarVideoAICount');
                const avatarVideoAISelectedName = document.getElementById('avatarVideoAISelectedName');
                const avatarSearchInput = document.getElementById('avatarSearchInput');
                avatarVideoAIcontainer.innerHTML = '';

                const avatars = completion?.response?.avatars || [];
                let firstPreviewSet = false;

                avatarVideoAICount.innerText = `Avatars: ${avatars.length}`;

                function selectAvatar(avatar, card) {
                    document.querySelectorAll('.avatarCard').forEach((c) => c.classList.remove('selected'));
                    if (card) card.classList.add('selected');
                    VideoAI.avatarId = avatar.avatar_id;
                    VideoAI.avatarName = avatar.avatar_name;
                    VideoAI.avatarModel = avatar.avatar_model || null;
                    avatarVideoAIPreview.src = avatar.preview_image_url;
                    avatarVideoAIPreview.alt = avatar.avatar_name;
                    avatarVideoAIPreview.onload = () => {
                        if (avatarVideoAISpinner) avatarVideoAISpinner.style.display = 'none';
                        avatarVideoAIPreview.classList.remove('hidden');
                    };
                    avatarVideoAISelectedName.textContent = avatar.avatar_name;
                    console.log('Avatar image click event', { avatar });
                }

                avatars.forEach((avatar) => {
                    const div = document.createElement('div');
                    div.className = 'avatarCard';
                    div.dataset.name = avatar.avatar_name.toLowerCase();
                    div.title = avatar.avatar_name;
                    const img = document.createElement('img');
                    const label = document.createElement('label');
                    label.className = 'avatarLabel';
                    label.textContent = avatar.avatar_name;
                    img.setAttribute('id', avatar.avatar_id);
                    img.setAttribute('class', 'avatarImg');
                    img.setAttribute('src', avatar.preview_image_url);
                    img.setAttribute('alt', avatar.avatar_name);
                    img.setAttribute('loading', 'lazy');
                    div.onclick = () => selectAvatar(avatar, div);
                    div.append(img);
                    div.append(label);
                    avatarVideoAIcontainer.append(div);

                    if (!firstPreviewSet && avatar.preview_image_url) {
                        selectAvatar(avatar, div);
                        firstPreviewSet = true;
                    }
                });

                if (!firstPreviewSet && avatars.length) {
                    selectAvatar(avatars[0], avatarVideoAIcontainer.querySelector('.avatarCard'));
                }

                // Search/filter avatars by name
                avatarSearchInput.value = '';
                avatarSearchInput.oninput = () => {
                    const query = avatarSearchInput.value.toLowerCase().trim();
                    const cards = avatarVideoAIcontainer.querySelectorAll('.avatarCard');
                    let visible = 0;
                    cards.forEach((card) => {
                        const match = card.dataset.name.includes(query);
                        card.style.display = match ? '' : 'none';
                        if (match) visible++;
                    });
                    avatarVideoAICount.innerText = query
                        ? `Avatars: ${visible}/${avatars.length}`
                        : `Avatars: ${avatars.length}`;
                };
            })
            .catch((err) => {
                console.error('Video AI getAvatarList error:', err);
                this.userLog('warning', 'Video AI getAvatarList error:\n' + err, 'top-end', 6000);
            });
    }

    getVoiceList(provider = VideoAI.provider) {
        this.socket
            .request('getVoiceList', { provider })
            .then((completion) => {
                VideoAI.provider = completion?.provider || provider || VideoAI.provider;
                const voiceList = completion?.response?.voices || [];

                const selectElement = document.getElementById('avatarVoiceIDs');
                selectElement.innerHTML = '<option value="">Select Avatar Voice</option>'; // Reset options with default

                if (!voiceList.length) {
                    VideoAI.avatarVoice = null;
                    console.warn('No voices available in the response');
                    return;
                }

                // Sort the list alphabetically by language
                const sortedList = voiceList.sort((a, b) => (a.language ?? '').localeCompare(b.language ?? ''));

                // Populate the select element with options
                sortedList.forEach((voice) => {
                    const { voice_id, language, name, gender } = voice;
                    const option = document.createElement('option');
                    option.value = voice_id;
                    option.textContent = `${language ? language + ', ' : ''}${name || 'Unnamed'} (${gender || 'N/A'})`;
                    selectElement.appendChild(option);
                });

                const voicePreviewPlayer = document.getElementById('avatarVoicePreview');

                // Event listener for changes on the select element
                selectElement.onchange = async (event) => {
                    VideoAI.avatarVoice = event.target.value || null;

                    // Fetch and play real voice preview from LiveAvatar API
                    if (voicePreviewPlayer && event.target.value) {
                        try {
                            voicePreviewPlayer.pause();
                            voicePreviewPlayer.src = '';
                            const result = await this.socket.request(
                                'previewVoice',
                                {
                                    voice_id: event.target.value,
                                    provider: VideoAI.provider,
                                },
                                0 // external API, no timeout
                            );
                            if (result?.audio) {
                                voicePreviewPlayer.src = result.audio;
                                voicePreviewPlayer.play().catch(() => {});
                            }
                        } catch (err) {
                            console.warn('Voice preview failed', err);
                        }
                    } else if (voicePreviewPlayer) {
                        voicePreviewPlayer.pause();
                        voicePreviewPlayer.src = '';
                    }

                    if (VideoAI.active && VideoAI.avatarVoice) {
                        console.log('Video AI voice changed during active session, restarting...');
                        this.streamingStop();
                        await this.createLiveAvatarSession();
                    }
                };
            })
            .catch((err) => {
                console.error('Video AI getVoiceList error', err);
            });
    }

    async handleVideoAI() {
        if (!VideoAI.avatarId) {
            return this.userLog('warning', 'Please select an avatar before starting', 'top-end', 6000);
        }

        const vb = document.createElement('div');
        vb.setAttribute('id', 'avatar__vb');
        vb.className = 'videoAvatarMenuBar fadein';

        const interrupt = this.createButton('avatar__interrupt', html.stop);
        const fs = this.createButton('avatar__fs', html.fullScreen);
        const pin = this.createButton('avatar__pin', html.pin);
        const mic = this.createButton('avatar__mic', html.audioOn);
        const ss = this.createButton('avatar__stopSession', html.kickOut);

        // Mute avatar audio (local only) toggle button
        const muteAvatarAudioBtn = this.createButton('avatar__muteAvatarAudio', html.volume);

        // Share-to-room toggle button
        const shareBtn = this.createButton('avatar__shareToRoom', html.share);

        // ChatGPT interaction toggle button (only when ChatGPT is enabled)
        let chatGPTToggleBtn = null;
        if (this.chatGPTEnabled) {
            chatGPTToggleBtn = this.createButton('avatar__chatGPTToggle', html.robot);
            setColor(chatGPTToggleBtn, VideoAI.useChatGPT ? 'var(--state-on)' : '');
        }

        const avatarName = document.createElement('div');
        const an = document.createElement('span');
        an.id = 'avatar__name';
        an.className = html.userName;
        an.innerText = VideoAI.avatarName;

        // Create video container element
        this.videoAIContainer = document.createElement('div');
        this.videoAIContainer.className = 'Camera';
        this.videoAIContainer.id = 'videoAIContainer';

        // Create video element for avatar
        this.videoAIElement = document.createElement('video');
        this.videoAIElement.id = 'videoAIElement';
        this.videoAIElement.setAttribute('playsinline', true);
        this.videoAIElement.autoplay = true;
        this.videoAIElement.muted = false;
        this.videoAIElement.volume = 1;
        this.videoAIElement.className = '';
        this.videoAIElement.style.objectFit = 'cover';

        const videoAILoader = this.createVideoLoader('videoAILoader');

        // Session time limit countdown
        const sessionTimerSpan = document.createElement('span');
        sessionTimerSpan.id = 'avatar__sessionTimer';
        sessionTimerSpan.className = 'avatar-session-timer notranslate';
        sessionTimerSpan.style.display = 'none';

        // Append elements to video container
        vb.appendChild(ss);
        this.isVideoFullScreenSupported && vb.appendChild(fs);
        vb.appendChild(muteAvatarAudioBtn);
        vb.appendChild(interrupt);
        speechRecognition && vb.appendChild(mic);
        vb.appendChild(shareBtn);
        chatGPTToggleBtn && vb.appendChild(chatGPTToggleBtn);
        !this.isMobileDevice && vb.appendChild(pin);
        vb.appendChild(sessionTimerSpan);
        avatarName.appendChild(an);

        this.videoAIContainer.appendChild(this.videoAIElement);
        this.videoAIContainer.appendChild(videoAILoader);
        this.videoAIContainer.appendChild(vb);
        this.videoAIContainer.appendChild(avatarName);
        this.videoMediaContainer.appendChild(this.videoAIContainer);

        this.isVideoFullScreenSupported && this.handleFS(this.videoAIElement.id, fs.id);
        this.handlePN(this.videoAIElement.id, pin.id, this.videoAIContainer.id, true, true);

        muteAvatarAudioBtn.onclick = () => {
            VideoAI.muteAvatarAudio = !VideoAI.muteAvatarAudio;
            setColor(muteAvatarAudioBtn, VideoAI.muteAvatarAudio ? 'red' : '');
            console.log('Video AI muteAvatarAudio:', VideoAI.muteAvatarAudio);
            if (this.videoAIElement) {
                this.videoAIElement.muted = VideoAI.muteAvatarAudio;
            }
        };

        interrupt.onclick = () => {
            this.streamingInterrupt();
        };

        mic.onclick = () => {
            if (!speechRecognition) {
                return this.userLog('warning', 'Speech recognition is not supported in this browser', 'top-end', 6000);
            }
            if (this.videoAIRecording) {
                this.videoAIRecognitionPersistent = false;
                if (this.videoAISpeechRecognition) {
                    this.videoAISpeechRecognition.stop();
                }
            } else {
                this.startVideoAISpeechRecognition(mic);
            }
        };

        ss.onclick = () => {
            this.stopSession();
        };

        shareBtn.onclick = async () => {
            if (!VideoAI.shareToRoom) {
                const result = await Swal.fire({
                    background: swalBackground,
                    position: 'center',
                    title: 'Share Avatar to Room?',
                    text: 'Are you sure you want to share the avatar video and audio with all participants?',
                    showCancelButton: true,
                    confirmButtonText: 'Share avatar',
                    cancelButtonText: 'Cancel',
                    showClass: { popup: 'animate__animated animate__fadeInDown' },
                    hideClass: { popup: 'animate__animated animate__fadeOutUp' },
                });
                if (!result.isConfirmed) return;
            }

            VideoAI.shareToRoom = !VideoAI.shareToRoom;
            setColor(shareBtn, VideoAI.shareToRoom ? 'var(--state-on)' : '');
            console.log('Video AI shareToRoom:', VideoAI.shareToRoom);

            if (VideoAI.shareToRoom) {
                // Start sharing: produce current tracks from the live mediaStream
                if (this.videoAIElement.srcObject) {
                    const tracks = [
                        ...this.videoAIElement.srcObject.getVideoTracks(),
                        ...this.videoAIElement.srcObject.getAudioTracks(),
                    ];
                    for (const rawTrack of tracks) {
                        await this.publishAvatarTrack(rawTrack);
                    }
                }
            } else {
                // Stop sharing: close avatar producers (host keeps seeing/hearing locally)
                this.stopAvatarProducers();
            }
        };

        if (chatGPTToggleBtn) {
            chatGPTToggleBtn.onclick = () => {
                VideoAI.useChatGPT = !VideoAI.useChatGPT;
                setColor(chatGPTToggleBtn, VideoAI.useChatGPT ? 'var(--state-on)' : '');
                console.log('Video AI useChatGPT:', VideoAI.useChatGPT);
            };
        }

        this.setTippy(pin.id, 'Toggle Pin', 'bottom');
        this.setTippy(muteAvatarAudioBtn.id, 'Mute avatar audio (local only)', 'bottom');
        this.setTippy(interrupt.id, 'Interrupt avatar speaking', 'bottom');
        this.setTippy(mic.id, 'Speech to avatar', 'bottom');
        this.setTippy(shareBtn.id, 'Share avatar to room', 'bottom');
        chatGPTToggleBtn && this.setTippy(chatGPTToggleBtn.id, 'Toggle ChatGPT interaction', 'bottom');
        this.setTippy(fs.id, 'Toggle full screen', 'bottom');
        this.setTippy(ss.id, 'Stop VideoAI session', 'bottom');

        handleAspectRatio();

        this.setVideoAIControlsDisabled(true);

        await this.createLiveAvatarSession();
    }

    async createLiveAvatarSession() {
        try {
            const { quality, avatarId, avatarVoice, provider } = VideoAI;
            if (provider === 'anam' && !avatarVoice) {
                this.userLog('warning', 'Please select an Anam voice before starting', 'top-end', 6000);
                this.stopSession();
                return;
            }
            if (provider === 'liveavatar' && !avatarVoice) {
                this.userLog('warning', 'Please select a LiveAvatar voice before starting', 'top-end', 6000);
                this.stopSession();
                return;
            }

            // Step 1: Create session token
            const tokenResponse = await this.socket.request(
                'createSessionToken',
                {
                    quality: quality,
                    avatar_id: avatarId,
                    voice_id: avatarVoice,
                    avatar_model: VideoAI.avatarModel,
                    provider: VideoAI.provider,
                },
                0 // external API, no timeout
            );

            if (!tokenResponse || Object.keys(tokenResponse).length === 0 || tokenResponse.error) {
                const errMsg =
                    tokenResponse?.error?.message || tokenResponse?.error || 'Error creating the avatar session';
                this.userLog('warning', errMsg, 'top-end');
                this.stopSession();
                return;
            }

            const isAnamProvider = provider === 'anam';
            if (!isAnamProvider && tokenResponse.response.code !== 1000) {
                this.userLog('warning', tokenResponse.response.message, 'top-end');
                this.stopSession();
                return;
            }

            const sessionData = isAnamProvider ? tokenResponse.response : tokenResponse.response.data;
            const { session_id, session_token } = sessionData;
            if (isAnamProvider && !session_token) {
                this.userLog('error', 'Anam session token is missing. Please check server logs.', 'top-end', 6000);
                this.stopSession();
                return;
            }
            VideoAI.info = { session_id };
            VideoAI.sessionToken = session_token;

            console.log('Video AI createSessionToken', VideoAI);

            if (isAnamProvider) {
                await this.connectToAnam(session_token);
                return;
            }

            // Step 2: Start session to get LiveKit credentials
            const startResponse = await this.socket.request(
                'startSession',
                {
                    session_token: session_token,
                    provider: VideoAI.provider,
                },
                0 // external API, no timeout
            );

            if (!startResponse || startResponse.error) {
                const errMsg =
                    startResponse?.error?.message || startResponse?.error || 'Error starting the avatar session';
                this.userLog('warning', errMsg, 'top-end');
                this.stopSession();
                return;
            }

            const { livekit_url, livekit_client_token } = startResponse.response;

            console.log('Video AI startSession', { livekit_url, session_id });

            // Step 3: Connect to LiveKit room
            await this.connectToLiveKit(livekit_url, livekit_client_token);
        } catch (error) {
            const errMsg =
                typeof error === 'string' ? error : error?.response?.data?.message || error?.message || 'Unknown error';
            if (errMsg.toLowerCase().includes('insufficient credits') || errMsg === 'quota not enough') {
                this.msgPopup(
                    'warning',
                    'Insufficient AI Avatar credits. Please check your LiveAvatar subscription.',
                    6000,
                    'top'
                );
            } else {
                this.userLog('error', errMsg, 'top-end');
            }
            console.error('Video AI createLiveAvatarSession error:', errMsg);
            this.stopSession();
        }
    }

    async connectToAnam(sessionToken) {
        const { createClient, AnamEvent } = await import('https://esm.sh/@anam-ai/js-sdk@latest');

        const anamClient = createClient(sessionToken, { disableInputAudio: true });
        this.hideVideoLoaderOnPlay(this.videoAIElement);
        anamClient.addListener(AnamEvent.SESSION_READY, (sessionId) => {
            VideoAI.anamSessionId = sessionId;
            VideoAI.info = { session_id: sessionId };
            console.log('Video AI Anam session ready', sessionId);
        });
        anamClient.addListener(AnamEvent.VIDEO_PLAY_STARTED, () => {
            if (this.videoAIContainer) this.hideVideoLoader(this.videoAIContainer);
        });
        anamClient.addListener(AnamEvent.CONNECTION_CLOSED, (reason) => {
            console.log('Video AI Anam connection closed', reason);
        });

        await anamClient.streamToVideoElement('videoAIElement');

        VideoAI.anamClient = anamClient;
        VideoAI.active = true;

        this.startRendering();

        this.isMobileDevice ? this.handleMobileVideoAiChat() : this.handleDesktopVideoAiChat();

        this.startVideoAISessionTimer();

        this.userLog('info', 'Video AI streaming started', 'top-end');
    }

    async connectToLiveKit(livekitUrl, livekitToken) {
        const { Room, RoomEvent } = LivekitClient;

        const room = new Room();

        // Collect tracks into a single MediaStream for the video element
        const mediaStream = new MediaStream();
        const deferredAudioTracks = new Map();

        const attachLiveKitTrack = async (kind, mediaStreamTrack) => {
            const existing = kind === 'video' ? mediaStream.getVideoTracks() : mediaStream.getAudioTracks();
            existing.forEach((t) => mediaStream.removeTrack(t));

            mediaStream.addTrack(mediaStreamTrack);

            this.videoAIElement.srcObject = mediaStream;
            this.videoAIElement.play().catch((error) => {
                console.warn('Video AI playback blocked:', error?.message || error);
            });

            // Keep avatar audio on the selected output device when speaker changes.
            if (sinkId && speakerSelect?.value) {
                await this.changeAudioDestination(this.videoAIElement, false);
            }

            if (kind === 'video') {
                this.hideVideoLoaderOnPlay(this.videoAIElement);
            }

            // Re-publish the avatar track into mediasoup so all participants see/hear it
            if (VideoAI.shareToRoom) {
                await this.publishAvatarTrack(mediaStreamTrack);
            }
        };

        // Handle incoming tracks (avatar video/audio)
        room.on(RoomEvent.TrackSubscribed, async (track, publication, participant) => {
            const participantIdentity = participant?.identity || 'unknown';

            console.log('Video AI LiveKit track subscribed:', track.kind, participantIdentity);

            if (track.kind !== 'video' && track.kind !== 'audio') {
                return;
            }

            const mediaStreamTrack = track.mediaStreamTrack;
            if (!mediaStreamTrack) {
                console.warn('Video AI: no mediaStreamTrack for', track.kind);
                return;
            }

            // Bind media playback to a single LiveKit participant to avoid replacing avatar audio
            // with secondary agent/system audio tracks from other participants.
            if (track.kind === 'video') {
                if (!VideoAI.mediaParticipantIdentity) {
                    VideoAI.mediaParticipantIdentity = participantIdentity;
                    console.log('Video AI selected media participant:', VideoAI.mediaParticipantIdentity);

                    const deferredAudioTrack = deferredAudioTracks.get(VideoAI.mediaParticipantIdentity);
                    if (deferredAudioTrack) {
                        console.log(
                            'Video AI attaching deferred audio track for selected participant:',
                            VideoAI.mediaParticipantIdentity
                        );
                        await attachLiveKitTrack('audio', deferredAudioTrack);
                        deferredAudioTracks.delete(VideoAI.mediaParticipantIdentity);
                    }
                } else if (participantIdentity !== VideoAI.mediaParticipantIdentity) {
                    console.log('Video AI ignoring video track from non-selected participant:', participantIdentity);
                    return;
                }
            }

            if (track.kind === 'audio') {
                if (!VideoAI.mediaParticipantIdentity) {
                    deferredAudioTracks.set(participantIdentity, mediaStreamTrack);
                    console.log(
                        'Video AI deferring audio track until video participant is selected:',
                        participantIdentity
                    );
                    return;
                }
                if (participantIdentity !== VideoAI.mediaParticipantIdentity) {
                    console.log('Video AI ignoring audio track from non-selected participant:', participantIdentity);
                    return;
                }
            }

            await attachLiveKitTrack(track.kind, mediaStreamTrack);
        });

        // Handle track unsubscribed
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
            console.log('Video AI LiveKit track unsubscribed:', track.kind);
            track.detach();
        });

        // Handle server events from agent-response topic
        room.on(RoomEvent.DataReceived, (payload, participant, kind, topic) => {
            if (topic === 'agent-response') {
                try {
                    const event = JSON.parse(new TextDecoder().decode(payload));
                    this.handleLiveAvatarEvent(event);
                } catch (e) {
                    console.warn('Video AI: failed to parse agent-response event', e);
                }
            }
        });

        room.on(RoomEvent.Disconnected, () => {
            console.log('Video AI LiveKit room disconnected');
        });

        await room.connect(livekitUrl, livekitToken);

        VideoAI.livekitRoom = room;
        VideoAI.active = true;

        this.startRendering();

        this.isMobileDevice ? this.handleMobileVideoAiChat() : this.handleDesktopVideoAiChat();

        this.startVideoAISessionTimer();

        this.userLog('info', 'Video AI streaming started', 'top-end');
    }

    handleLiveAvatarEvent(event) {
        console.log('Video AI LiveAvatar event:', event);
        switch (event.event_type) {
            case 'avatar.speak_started':
                console.log('Video AI: Avatar started speaking');
                break;
            case 'avatar.speak_ended':
                console.log('Video AI: Avatar finished speaking');
                break;
            case 'user.transcription':
                console.log('Video AI: User said:', event.text);
                break;
            case 'avatar.transcription':
                console.log('Video AI: Avatar said:', event.text);
                break;
            case 'session.stopped':
                console.log('Video AI: Session stopped:', event.end_reason);
                this.stopSession();
                break;
            default:
                break;
        }
    }

    handleDesktopVideoAiChat() {
        if (!this.isChatOpen) {
            this.toggleChat();
        }
        this.sendMessageToVideoAi();
    }

    handleMobileVideoAiChat() {
        if (this.videoMediaContainer.childElementCount <= 2) {
            isHideMeActive = !isHideMeActive;
            this.handleHideMe();
        }
    }

    sendMessageToVideoAi() {
        const tasks = [
            { delay: 1000, action: () => this.chatPin() },
            { delay: 1200, action: () => this.toggleShowParticipants() },
            { delay: 1400, action: () => this.showPeerAboutAndMessages('ChatGPT', 'ChatGPT') },
            { delay: 1600, action: () => this.streamingTask(`Welcome to ${BRAND.app.name}!`) },
            {
                delay: 2000,
                action: () => {
                    if (this.chatGPTEnabled && VideoAI.useChatGPT && isChatGPTOn) {
                        chatMessage.value = 'Hello!';
                        this.sendMessage();
                    } else {
                        const hint = `I'm your AI Avatar. Type a message or use the microphone, and I will speak it for you.`;
                        this.setMsgAvatar('right', 'Avatar');
                        this.appendMessage('right', image.chatgpt, 'Avatar', this.peer_id, hint, 'VideoAI', 'Avatar');
                        this.streamingTask(hint);
                    }
                },
            },
        ];
        this.executeTasksSequentially(tasks);
    }

    executeTasksSequentially(tasks) {
        tasks.reduce((promise, task) => {
            return promise.then(
                () =>
                    new Promise((resolve) => {
                        setTimeout(() => {
                            task.action();
                            resolve();
                        }, task.delay);
                    })
            );
        }, Promise.resolve());
    }

    startVideoAISpeechRecognition(micBtn) {
        const SpeechAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechAPI) {
            return this.userLog('warning', 'Speech recognition is not supported in this browser', 'top-end', 6000);
        }

        this.videoAIRecognitionPersistent = true;

        this.videoAISpeechRecognition = new SpeechAPI();
        this.videoAISpeechRecognition.lang = typeof currentLangCode !== 'undefined' ? currentLangCode : 'en-US';
        this.videoAISpeechRecognition.continuous = false;
        this.videoAISpeechRecognition.interimResults = false;
        this.videoAISpeechRecognition.maxAlternatives = 1;

        this.videoAISpeechRecognition.onstart = () => {
            this.videoAIRecording = true;
            setColor(micBtn, 'var(--state-on)');
            console.log('Video AI speech recognition started');
        };

        this.videoAISpeechRecognition.onresult = (e) => {
            const transcript = e.results[0][0].transcript;
            if (transcript) {
                console.log('Video AI speech recognized:', transcript);
                if (!isChatGPTOn) {
                    if (!this.isChatOpen) this.toggleChat();
                    this.showPeerAboutAndMessages('ChatGPT', 'ChatGPT');
                    if (!isChatGPTOn) return; // disabled by the moderator: don't send it to the open chat
                }
                chatMessage.value = transcript;
                this.sendMessage();
            }
        };

        this.videoAISpeechRecognition.onerror = (event) => {
            console.error('Video AI speech recognition error:', event.error);
            if (event.error !== 'no-speech') {
                this.userLog('warning', `Speech recognition error: ${event.error}`, 'top-end', 6000);
            }
        };

        this.videoAISpeechRecognition.onend = () => {
            // Prevent stopping in the absence of speech...
            if (this.videoAIRecognitionPersistent && VideoAI.active) {
                this.videoAIRecording = false;
                setTimeout(() => {
                    if (this.videoAIRecognitionPersistent && VideoAI.active && !this.videoAIRecording) {
                        this.startVideoAISpeechRecognition(micBtn);
                    }
                }, 2000);
            } else {
                this.videoAIRecording = false;
                setColor(micBtn, 'var(--ink)');
                console.log('Video AI speech recognition stopped');
            }
        };

        try {
            this.videoAISpeechRecognition.start();
        } catch (error) {
            console.error('Video AI speech recognition start error:', error);
            this.userLog('warning', 'Failed to start speech recognition', 'top-end', 6000);
        }
    }

    streamingTask(message) {
        if (VideoAI.provider === 'anam' && VideoAI.anamClient && VideoAI.active && message) {
            try {
                VideoAI.anamClient.talk(message);
                console.log('Video AI Anam talk sent:', message);
            } catch (err) {
                console.error('Video AI Anam talk error:', err);
            }
            return;
        }

        if (VideoAI.enabled && VideoAI.active && message && VideoAI.livekitRoom) {
            const event = {
                event_type: 'avatar.speak_text',
                session_id: VideoAI.info.session_id,
                text: message,
            };
            const data = new TextEncoder().encode(JSON.stringify(event));
            VideoAI.livekitRoom.localParticipant
                .publishData(data, { topic: 'agent-control' })
                .then(() => {
                    console.log('Video AI streamingTask sent:', message);
                })
                .catch((err) => {
                    console.error('Video AI streamingTask error:', err);
                });
        }
    }

    streamingInterrupt() {
        if (VideoAI.provider === 'anam' && VideoAI.anamClient && VideoAI.active) {
            try {
                VideoAI.anamClient.interruptPersona();
                console.log('Video AI Anam interrupt sent');
            } catch (err) {
                console.error('Video AI Anam interrupt error:', err);
            }
            return;
        }

        if (VideoAI.enabled && VideoAI.active && VideoAI.info.session_id && VideoAI.livekitRoom) {
            const event = {
                event_type: 'avatar.interrupt',
                session_id: VideoAI.info.session_id,
            };
            const data = new TextEncoder().encode(JSON.stringify(event));
            VideoAI.livekitRoom.localParticipant
                .publishData(data, { topic: 'agent-control' })
                .then(() => {
                    console.log('Video AI streamingInterrupt sent');
                })
                .catch((err) => {
                    console.error('Video AI streamingInterrupt error:', err);
                });
        }
    }

    startRendering() {
        // Ensure video playback starts reliably (autoplay can fail on subsequent sessions)
        const ensurePlayback = () => {
            if (this.videoAIElement && this.videoAIElement.paused && this.videoAIElement.srcObject) {
                this.videoAIElement.play().catch(() => {});
            }
        };
        setTimeout(ensurePlayback, 500);
        setTimeout(ensurePlayback, 1500);
    }

    stopRendering() {
        if (isHideMeActive) {
            isHideMeActive = !isHideMeActive;
            this.handleHideMe();
        }
    }

    startVideoAISessionTimer() {
        if (VideoAI.sessionTimeLimit > 0) {
            console.log(`Video AI session time limit: ${VideoAI.sessionTimeLimit}s`);

            let remaining = VideoAI.sessionTimeLimit;
            const timerEl = this.getId('avatar__sessionTimer');

            if (timerEl) {
                timerEl.style.display = 'inline';
                timerEl.innerText = this.formatSessionTime(remaining);
            }

            VideoAI.sessionCountdown = setInterval(() => {
                remaining--;
                if (timerEl) {
                    timerEl.innerText = this.formatSessionTime(remaining);
                    timerEl.style.color = remaining <= 10 ? '#ff4040' : 'white';
                }
                if (remaining <= 0) {
                    console.log('Video AI session time limit reached, stopping session');
                    this.userLog('warning', 'Video AI session time limit reached', 'top-end', 6000);
                    this.stopSession();
                }
            }, 1000);
        }
    }

    stopVideoAISessionTimer() {
        if (VideoAI.sessionCountdown) {
            clearInterval(VideoAI.sessionCountdown);
            VideoAI.sessionCountdown = null;
        }
    }

    formatSessionTime(seconds) {
        const m = Math.floor(seconds / 60)
            .toString()
            .padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        return `⏱️ ${m}:${s}`;
    }

    stopSession() {
        this.stopVideoAISessionTimer();

        // Restore avatar audio if muted
        if (VideoAI.muteParticipants) {
            if (this.videoAIElement) this.videoAIElement.muted = false;
            VideoAI.muteParticipants = false;
        }

        this.videoAIRecognitionPersistent = false;

        if (this.videoAISpeechRecognition) {
            this.videoAISpeechRecognition.stop();
            this.videoAISpeechRecognition = null;
        }
        this.videoAIRecording = false;

        const videoAIElement = this.getId('videoAIElement');
        if (videoAIElement) {
            // Stop old MediaStream tracks to release resources
            if (videoAIElement.srcObject) {
                videoAIElement.srcObject.getTracks().forEach((t) => t.stop());
                videoAIElement.srcObject = null;
            }
            videoAIElement.parentNode.removeChild(videoAIElement);
        }
        const videoAIContainer = this.getId('videoAIContainer');
        if (videoAIContainer) {
            videoAIContainer.parentNode.removeChild(videoAIContainer);
            if (this.isVideoPinned && this.pinnedVideoPlayerId === 'videoAIElement') {
                this.removeVideoPinMediaContainer();
            }
        }

        handleAspectRatio();

        this.setVideoAIControlsDisabled(false);

        this.streamingStop();
    }

    setVideoAIControlsDisabled(disabled) {
        const ids = ['avatarProvider', 'avatarQuality', 'avatarVoiceIDs', 'avatarVideoAIStart'];
        ids.forEach((id) => {
            const el = this.getId(id);
            if (el) el.disabled = disabled;
        });
    }

    async publishAvatarTrack(rawTrack) {
        if (!this.producerTransport || this.producerTransport.closed) return;
        // Guard: skip if we already have an active producer of the same kind (prevents duplicates on track reconnect)
        if (VideoAI.avatarProducers.some((p) => !p.closed && p.kind === rawTrack.kind)) {
            console.warn('Video AI: skipping duplicate producer for kind:', rawTrack.kind);
            return;
        }
        try {
            const avatarProducer = await this.producerTransport.produce({
                track: rawTrack.clone(), // clone so producer.close() doesn't kill the local track
                appData: { mediaType: rawTrack.kind === 'video' ? mediaType.video : mediaType.audio },
            });
            VideoAI.avatarProducers.push(avatarProducer);
            console.log('Video AI published track to room:', rawTrack.kind, avatarProducer.id);
        } catch (err) {
            console.warn('Video AI failed to publish track to room:', err);
        }
    }

    stopAvatarProducers() {
        if (VideoAI.avatarProducers.length > 0) {
            let hadVideoProducer = false;
            VideoAI.avatarProducers.forEach((producer) => {
                if (producer.kind === 'video') hadVideoProducer = true;
                try {
                    if (!producer.closed) {
                        this.socket.emit('producerClosed', {
                            peer_name: this.peer_name,
                            producer_id: producer.id,
                            type: producer.kind === 'video' ? 'videoAI' : 'audioAI',
                            status: false,
                        });
                        producer.close();
                    }
                } catch (err) {
                    console.warn('Video AI producer close error:', err);
                }
            });
            VideoAI.avatarProducers = [];
            // If avatar video was shared but host's real camera is off,
            // notify other participants to re-show the video-off tile
            if (hadVideoProducer && !this.peer_info.peer_video) {
                this.sendVideoOff();
            }
        }
    }

    streamingStop() {
        // Close mediasoup avatar producers and reset share state
        this.stopAvatarProducers();
        VideoAI.shareToRoom = false;
        const shareBtn = this.getId('avatar__shareToRoom');
        if (shareBtn) setColor(shareBtn, 'var(--ink)');

        if (VideoAI.provider === 'anam' && VideoAI.anamClient) {
            VideoAI.anamClient
                .stopStreaming()
                .then(() => console.info('Video AI Anam stopStreaming done!'))
                .catch((error) => console.warn('Video AI Anam stopStreaming:', error?.message || error));
            VideoAI.anamClient = null;
        }

        // Disconnect LiveKit room
        if (VideoAI.livekitRoom) {
            console.info('Video AI LiveKit room disconnect');
            VideoAI.livekitRoom.disconnect();
            VideoAI.livekitRoom = null;
        }
        if (VideoAI.active && VideoAI.info && VideoAI.info.session_id) {
            const sessionId = VideoAI.info.session_id;
            this.socket
                .request('stopSession', { session_id: sessionId, provider: VideoAI.provider })
                .then(() => {
                    console.info('Video AI stopSession done!');
                })
                .catch((error) => {
                    console.warn('Video AI stopSession:', error?.message || error);
                });
        }

        this.stopRendering();

        VideoAI.active = false;
        VideoAI.sessionToken = null;
        VideoAI.mediaParticipantIdentity = null;
        VideoAI.anamSessionId = null;
    }

    // ##############################################
    // RTMP Custom Destination
    // ##############################################

    initRtmpCustomDestination() {
        const rtmpPresets = {
            YouTube: { url: 'rtmp://a.rtmp.youtube.com/live2', placeholder: 'YouTube stream key' },
            Facebook: { url: 'rtmps://live-api-s.facebook.com:443/rtmp', placeholder: 'Facebook stream key' },
            Twitch: { url: 'rtmp://live.twitch.tv/app', placeholder: 'Twitch stream key' },
            Custom: { url: '', placeholder: 'Stream key' },
        };

        const rtmpCustomUrl = this.getId('rtmpCustomUrl');
        const rtmpCustomStreamKey = this.getId('rtmpCustomStreamKey');
        const rtmpCustomClear = this.getId('rtmpCustomClear');

        const rtmpDestinationToggle = this.getId('rtmpDestinationToggle');
        const rtmpCustomDestination = this.getId('rtmpCustomDestination');

        const setDestinationEditorOpen = (open) => {
            rtmpCustomDestination.classList.toggle('rtmp-collapsed', !open);
            rtmpDestinationToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            rtmpDestinationToggle.textContent = open ? 'Done' : 'Change';
        };

        // Keep the collapsed summary row in sync with the override fields
        const updateDestinationSummary = () => {
            const url = rtmpCustomUrl.value.trim();
            const key = rtmpCustomStreamKey.value.trim();
            const activePreset = document.querySelector('.btn-rtmp-preset.active');
            const icon = this.getId('rtmpDestinationIcon');
            const name = this.getId('rtmpDestinationName');
            const hint = this.getId('rtmpDestinationHint');

            if (!url && !key) {
                icon.className = 'fa-solid fa-server';
                name.textContent = 'Room default';
                hint.textContent = 'Configured by your administrator';
                return;
            }
            icon.className = activePreset?.querySelector('i')?.className || 'fa-solid fa-globe';
            name.textContent = activePreset ? activePreset.textContent.trim() : 'Custom server';
            hint.textContent =
                url && key ? 'Stream key set' : 'Server URL and stream key are both required, room default is used';
        };

        const showClearButton = () => {
            elemDisplay('rtmpCustomClear', rtmpCustomUrl.value || rtmpCustomStreamKey.value ? true : false);
            updateDestinationSummary();
        };

        rtmpDestinationToggle.addEventListener('click', () => {
            setDestinationEditorOpen(rtmpCustomDestination.classList.contains('rtmp-collapsed'));
        });

        const setActivePreset = (activeBtn) => {
            document.querySelectorAll('.btn-rtmp-preset').forEach((btn) => btn.classList.remove('active'));
            activeBtn.classList.add('active');
        };

        rtmpCustomUrl.addEventListener('input', showClearButton);
        rtmpCustomStreamKey.addEventListener('input', showClearButton);

        this.getId('rtmpPresetYouTube').addEventListener('click', (e) => {
            rtmpCustomUrl.value = rtmpPresets.YouTube.url;
            rtmpCustomStreamKey.placeholder = rtmpPresets.YouTube.placeholder;
            rtmpCustomStreamKey.value = '';
            rtmpCustomStreamKey.focus();
            setActivePreset(e.currentTarget);
            showClearButton();
        });
        this.getId('rtmpPresetFacebook').addEventListener('click', (e) => {
            rtmpCustomUrl.value = rtmpPresets.Facebook.url;
            rtmpCustomStreamKey.placeholder = rtmpPresets.Facebook.placeholder;
            rtmpCustomStreamKey.value = '';
            rtmpCustomStreamKey.focus();
            setActivePreset(e.currentTarget);
            showClearButton();
        });
        this.getId('rtmpPresetTwitch').addEventListener('click', (e) => {
            rtmpCustomUrl.value = rtmpPresets.Twitch.url;
            rtmpCustomStreamKey.placeholder = rtmpPresets.Twitch.placeholder;
            rtmpCustomStreamKey.value = '';
            rtmpCustomStreamKey.focus();
            setActivePreset(e.currentTarget);
            showClearButton();
        });
        this.getId('rtmpPresetCustom').addEventListener('click', (e) => {
            rtmpCustomUrl.value = rtmpPresets.Custom.url;
            rtmpCustomStreamKey.placeholder = rtmpPresets.Custom.placeholder;
            rtmpCustomUrl.placeholder = 'rtmp://your-server/app';
            rtmpCustomStreamKey.value = '';
            rtmpCustomUrl.focus();
            setActivePreset(e.currentTarget);
            showClearButton();
        });

        rtmpCustomClear.addEventListener('click', () => {
            rtmpCustomUrl.value = '';
            rtmpCustomStreamKey.value = '';
            rtmpCustomUrl.placeholder = 'rtmp://a.rtmp.youtube.com/live2';
            rtmpCustomStreamKey.placeholder = 'Stream key';
            document.querySelectorAll('.btn-rtmp-preset').forEach((btn) => btn.classList.remove('active'));
            showClearButton();
            setDestinationEditorOpen(false);
        });
    }

    getCustomRtmpUrl() {
        const rtmpCustomUrl = this.getId('rtmpCustomUrl')?.value?.trim();
        const rtmpCustomStreamKey = this.getId('rtmpCustomStreamKey')?.value?.trim();
        if (rtmpCustomUrl && rtmpCustomStreamKey) {
            const separator = rtmpCustomUrl.endsWith('/') ? '' : '/';
            return rtmpCustomUrl + separator + rtmpCustomStreamKey;
        }
        return null;
    }

    // ##############################################
    // RTMP from FILE
    // ##############################################

    getRTMP() {
        this.socket.request('getRTMP').then(function (filenames) {
            console.log('RTMP files', filenames);
            if (filenames.length === 0) {
                const fileNameDiv = rc.getId('file-name');
                fileNameDiv.textContent = 'No file found to stream';
                //elemDisplay('startRtmpButton', false);
            }

            //const f = Array.from({ length: 20 }, (_, index) => `My-file-video-to-stream-to-rtmp-server ${index + 1}`);

            const fileListTbody = rc.getId('file-list');
            fileListTbody.innerHTML = '';

            // The list is rebuilt on every open/refresh, so drop a selection that no longer exists
            const previousSelection = filenames.includes(rc.selectedRtmpFilename) ? rc.selectedRtmpFilename : '';
            rc.selectedRtmpFilename = '';
            if (filenames.length) rc.getId('file-name').textContent = '';

            filenames.forEach((filename) => {
                const fileRow = document.createElement('tr');
                const fileCell = document.createElement('td');
                fileCell.textContent = filename;
                fileCell.className = 'file-item';
                fileCell.onclick = () => showFilename(fileCell, filename);
                fileRow.appendChild(fileCell);
                fileListTbody.appendChild(fileRow);
                if (filename === previousSelection) showFilename(fileCell, filename);
            });

            function showFilename(clickedItem, filename) {
                const fileNameDiv = rc.getId('file-name');
                fileNameDiv.textContent = `Selected file: ${filename}`;
                rc.selectedRtmpFilename = filename;
                const fileItems = document.querySelectorAll('.file-item');
                fileItems.forEach((item) => item.classList.remove('selected'));

                if (clickedItem) {
                    clickedItem.classList.add('selected');
                }
            }
        });
    }

    async startRTMP() {
        if (!this.isRTMPVideoSupported(filterXSS(this.selectedRtmpFilename))) {
            this.getId('file-name').textContent = '';
            return this.userLog(
                'warning',
                "The provided File is not valid. Please ensure it's .mp4, webm or ogg video file",
                'top-end'
            );
        }

        this.socket
            .request('startRTMP', {
                file: filterXSS(this.selectedRtmpFilename),
                peer_name: filterXSS(this.peer_name),
                peer_uuid: filterXSS(this.peer_uuid),
                customRtmpUrl: this.getCustomRtmpUrl(),
            })
            .then(function (rtmp) {
                rc.event(_EVENTS.startRTMP);
                rc.showRTMP(rtmp, 'file');
                rc.rtmpFileStreamer = true;
            });
    }

    stopRTMP() {
        if (this.rtmpFileStreamer) {
            this.socket.request('stopRTMP');
            this.rtmpFileStreamer = false;
            this.cleanRTMPUrl();
            console.log('RTMP STOP');
            this.event(_EVENTS.stopRTMP);
        }
    }

    endRTMP(data) {
        const rtmpMessage = `${data.rtmpUrl} processing finished!`;
        this.rtmpFileStreamer = false;
        this.userLog('info', rtmpMessage, 'top-end');
        console.log(rtmpMessage);
        this.cleanRTMPUrl();
        this.socket.request('endOrErrorRTMP');
        this.event(_EVENTS.endRTMP);
    }

    errorRTMP(data) {
        const rtmpError = `${data.message}`;
        this.rtmpFileStreamer = false;
        this.userLog('error', rtmpError, 'top-end');
        console.error(rtmpError);
        this.cleanRTMPUrl();
        this.socket.request('endOrErrorRTMP');
        this.event(_EVENTS.endRTMP);
    }

    // ##############################################
    // RTMP from URL
    // ##############################################

    startRTMPfromURL(inputVideoURL) {
        if (!this.isRTMPVideoSupported(filterXSS(inputVideoURL))) {
            this.getId('rtmpStreamURL').value = '';
            return this.userLog(
                'warning',
                'The provided URL is not valid. Please ensure it links to an .mp4 video file',
                'top-end'
            );
        }

        this.socket
            .request('startRTMPfromURL', {
                inputVideoURL: filterXSS(inputVideoURL),
                peer_name: filterXSS(this.peer_name),
                peer_uuid: filterXSS(this.peer_uuid),
                customRtmpUrl: this.getCustomRtmpUrl(),
            })
            .then(function (rtmp) {
                rc.event(_EVENTS.startRTMPfromURL);
                rc.showRTMP(rtmp, 'url');
                rc.rtmpUrlStreamer = true;
            });
    }

    stopRTMPfromURL() {
        if (this.rtmpUrlStreamer) {
            this.socket.request('stopRTMPfromURL');
            this.rtmpUrlStreamer = false;
            this.cleanRTMPUrl();
            console.log('RTMP from URL STOP');
            this.event(_EVENTS.stopRTMPfromURL);
        }
    }

    endRTMPfromURL(data) {
        const rtmpMessage = `${data.rtmpUrl} processing finished!`;
        this.rtmpUrlStreamer = false;
        this.userLog('info', rtmpMessage, 'top-end');
        console.log(rtmpMessage);
        this.cleanRTMPUrl();
        this.socket.request('endOrErrorRTMPfromURL');
        this.event(_EVENTS.endRTMPfromURL);
    }

    errorRTMPfromURL(data) {
        const rtmpError = `${data.message}`;
        this.rtmpUrlStreamer = false;
        this.userLog('error', rtmpError, 'top-end');
        console.error(rtmpError);
        this.cleanRTMPUrl();
        this.socket.request('endOrErrorRTMPfromURL');
        this.event(_EVENTS.endRTMPfromURL);
    }

    // ##############################################
    // RTMP common
    // ##############################################

    initRtmpQualitySelect({ allowQualitySelection, videoQuality, maxVideoQuality }) {
        const qualities = ['480p', '720p', '1080p', '1440p'];
        const select = this.getId('rtmpQuality');
        const field = this.getId('rtmpQualityField');
        if (!select || !field) return;

        field.style.display = allowQualitySelection ? '' : 'none';
        const maxIndex = qualities.includes(maxVideoQuality) ? qualities.indexOf(maxVideoQuality) : 2; // 1080p
        const defaultQuality = qualities.includes(videoQuality) ? videoQuality : '720p';

        select.innerHTML = '';
        select.appendChild(new Option(`Server default (${defaultQuality})`, ''));
        qualities.slice(0, maxIndex + 1).forEach((q) => select.appendChild(new Option(q, q)));
    }

    openRTMPStreamer() {
        const themeColor = encodeURIComponent(themeCustom.color);

        const customRtmpUrl = this.getCustomRtmpUrl();

        const activePreset = document.querySelector('.btn-rtmp-preset.active');
        const streamType = activePreset ? activePreset.textContent.trim() : customRtmpUrl ? 'Custom' : '';

        const options =
            `&vr=${videoQuality.value}` +
            `&vf=${videoFps.value}` +
            `&sf=${screenFps.value}` +
            `&ts=${selectTheme.value}` +
            (this.getId('rtmpQuality')?.value ? `&rq=${encodeURIComponent(this.getId('rtmpQuality').value)}` : '') +
            (themeCustom.keep ? `&tc=${themeColor}` : '') +
            (customRtmpUrl ? `&customRtmpUrl=${encodeURIComponent(customRtmpUrl)}` : '') +
            (streamType ? `&st=${encodeURIComponent(streamType)}` : '') +
            (this.rtmpStreamToken ? `&rt=${encodeURIComponent(this.rtmpStreamToken)}` : '');

        const url = `/rtmp?v=${videoSelect.value}&a=${microphoneSelect.value}${options}`;

        openURL(url, true);
    }

    isRTMPVideoSupported(video) {
        if (video.endsWith('.mp4') || video.endsWith('.webm')) return true;
        return false;
    }

    copyRTMPUrl(url) {
        if (!url) return this.userLog('info', 'No RTMP URL detected', 'top-end');
        copyToClipboard(url);
    }

    cleanRTMPUrl() {
        const rtmpUrl = rc.getId('rtmpLiveUrl');
        rtmpUrl.value = '';
        elemDisplay('rtmpUrlLiveContainer', true, 'grid');
    }

    showRTMP(rtmp, type = 'file') {
        console.log('rtmp', rtmp);

        if (!rtmp) {
            switch (type) {
                case 'file':
                    this.event(_EVENTS.endRTMP);
                    break;
                case 'url':
                    this.event(_EVENTS.endRTMPfromURL);
                    break;
                default:
                    break;
            }
            return this.userLog(
                'warning',
                'Unable to start the RTMP stream. Please ensure the RTMP server is running. If the problem persists, contact the administrator',
                'top-end',
                6000
            );
        }

        const isCustomDestination = this.getCustomRtmpUrl() !== null;

        if (isCustomDestination) {
            elemDisplay('rtmpUrlLiveContainer', false);
        } else {
            elemDisplay('rtmpUrlLiveContainer', true, 'grid');
            const rtmpUrl = rc.getId('rtmpLiveUrl');
            rtmpUrl.value = filterXSS(rtmp);
        }

        Swal.fire({
            background: swalBackground,
            imageUrl: image.rtmp,
            position: 'center',
            title: 'LIVE',
            html: isCustomDestination
                ? `<p style="background:transparent; color:rgb(8, 189, 89);">Streaming to external platform</p>`
                : `<p style="background:transparent; color:rgb(8, 189, 89);">${rtmp}</p>`,
            showDenyButton: false,
            showCancelButton: false,
            confirmButtonText: isCustomDestination ? 'OK' : 'Copy URL',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed && !isCustomDestination) {
                copyToClipboard(rtmp);
            }
        });
    }

    // ####################################################
    // ROOM SNAPSHOT WINDOW/SCREEN/TAB
    // ####################################################

    async snapshotRoom() {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        const video = document.createElement('video');

        try {
            const captureStream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
            });

            video.srcObject = captureStream;
            video.onloadedmetadata = () => {
                video.play();
            };

            // Wait for the video to start playing
            video.onplay = async () => {
                this.sound('snapshot');

                // Sleep some ms
                await this.sleep(1000);

                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                context.drawImage(video, 0, 0, canvas.width, canvas.height);

                // Create a link element to download the image
                const link = document.createElement('a');
                link.href = canvas.toDataURL('image/png');
                link.download = 'Room_' + this.room_id + '_' + getDataTimeString() + '_snapshot.png';
                link.click();

                // Stop all video tracks to release the capture stream
                captureStream.getTracks().forEach((track) => track.stop());

                // Clean up: remove references to avoid memory leaks
                video.srcObject = null;
                canvas.width = 0;
                canvas.height = 0;
            };
        } catch (err) {
            console.error('Error: ' + err);
            this.userLog('error', 'Snapshot room error ' + err.message, 'top-end', 6000);
        }
    }

    // ####################################################
    // ROOM NOTIFICATIONS
    // ####################################################

    cleanNotifications() {
        getId('notifyEmailInput').value = '';
        getId('switchNotifyUserJoin').checked = false;
        return true;
    }

    saveNotifications(validate = true) {
        if (validate && !this.isValidNotifications()) return;

        const data = this.getNotificationsData();

        if (!data) return;

        this.setNotificationsData(data);
    }

    setNotificationsData(data) {
        this.socket.emit('updateRoomNotifications', data, (response) => {
            response.error
                ? this.cleanNotifications() && this.userLog('warning', response.error, 'top-end', 6000)
                : this.roomMessage('save_room_notifications', true);
        });
    }

    isValidNotifications() {
        const notifyEmailInput = getId('notifyEmailInput');
        if (!this.isValidEmail(notifyEmailInput.value)) {
            notifyEmailInput.value = '';
            this.userLog('warning', 'Email not valid', 'top-end', 6000);
            return false;
        }
        return true;
    }

    getNotificationsData() {
        const notifyEmailInput = getId('notifyEmailInput');
        const switchNotifyUserJoin = getId('switchNotifyUserJoin');

        return {
            peer_name: this.peer_name,
            peer_uuid: this.peer_uuid,
            notifications: {
                mode: {
                    email: notifyEmailInput.value,
                    //slack...
                },
                events: {
                    join: switchNotifyUserJoin.checked,
                    // leave...
                },
            },
        };
    }

    // ####################################################
    // HELPERS
    // ####################################################

    toggleVideoMirror() {
        const peerVideo = this.getName(this.peer_id);
        if (peerVideo) {
            peerVideo.classList.toggle('mirror');
            sessionVideoMirror = peerVideo.classList.contains('mirror');
        }
    }

    sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
} // End
