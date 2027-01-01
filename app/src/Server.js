'use strict';

/*
███████ ███████ ██████  ██    ██ ███████ ██████  
██      ██      ██   ██ ██    ██ ██      ██   ██ 
███████ █████   ██████  ██    ██ █████   ██████  
     ██ ██      ██   ██  ██  ██  ██      ██   ██ 
███████ ███████ ██   ██   ████   ███████ ██   ██                                           

prod dependencies: {
    @mattermost/client      : https://www.npmjs.com/package/@mattermost/client
    @ngrok/ngrok            : https://www.npmjs.com/package/@ngrok/ngrok
    @sentry/node            : https://www.npmjs.com/package/@sentry/node
    axios                   : https://www.npmjs.com/package/axios
    chokidar                : https://www.npmjs.com/package/chokidar
    colors                  : https://www.npmjs.com/package/colors
    compression             : https://www.npmjs.com/package/compression
    cors                    : https://www.npmjs.com/package/cors
    discord.js              : https://www.npmjs.com/package/discord.js
    dompurify               : https://www.npmjs.com/package/dompurify
    express                 : https://www.npmjs.com/package/express
    express-openid-connect  : https://www.npmjs.com/package/express-openid-connect
    he                      : https://www.npmjs.com/package/he
    helmet                  : https://www.npmjs.com/package/helmet
    httpolyglot             : https://www.npmjs.com/package/httpolyglot
    js-yaml                 : https://www.npmjs.com/package/js-yaml
    jsdom                   : https://www.npmjs.com/package/jsdom
    jsonwebtoken            : https://www.npmjs.com/package/jsonwebtoken
    mediasoup               : https://www.npmjs.com/package/mediasoup
    mediasoup-client        : https://www.npmjs.com/package/mediasoup-client
    nodemailer              : https://www.npmjs.com/package/nodemailer
    openai                  : https://www.npmjs.com/package/openai
    sanitize-filename       : https://www.npmjs.com/package/sanitize-filename
    sdp-transform           : https://www.npmjs.com/package/sdp-transform
    socket.io               : https://www.npmjs.com/package/socket.io
    uuid                    : https://www.npmjs.com/package/uuid
}

dev dependencies: {
    @babel/core             : https://www.npmjs.com/package/@babel/core
    @babel/preset-env       : https://www.npmjs.com/package/@babel/preset-env
    babel-loader            : https://www.npmjs.com/package/babel-loader
    mocha                   : https://www.npmjs.com/package/mocha
    node-fetch              : https://www.npmjs.com/package/node-fetch
    nodemon                 : https://www.npmjs.com/package/nodemon
    prettier                : https://www.npmjs.com/package/prettier
    proxyquire              : https://www.npmjs.com/package/proxyquire
    should                  : https://www.npmjs.com/package/should
    sinon                   : https://www.npmjs.com/package/sinon
    webpack                 : https://www.npmjs.com/package/webpack
    webpack-cli             : https://www.npmjs.com/package/webpack-cli
}
*/

/**
 * MiroTalk SFU - Server component
 *
 * @link    GitHub: https://github.com/miroslavpejic85/mirotalksfu
 * @link    Official Live demo: https://sfu.mirotalk.com
 * @license Open source: AGPLv3 | Commercial/closed source (official channel): https://docs.mirotalk.com/sites/sfu/
 * @author  Miroslav Pejic - miroslav.pejic.85@gmail.com
 * @version 3.2.26
 *
 */

const express = require('express');
const { auth, requiresAuth } = require('express-openid-connect');
const { withFileLock } = require('./MutexManager');
const { PassThrough } = require('stream');
const { S3Client } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { fixDurationOrRemux } = require('./FixDurationOrRemux');
const cors = require('cors');
const compression = require('compression');
const socketIo = require('socket.io');
const httpolyglot = require('httpolyglot');
const mediasoup = require('mediasoup');
const mediasoupClient = require('mediasoup-client');
const http = require('http');
const net = require('net');
const path = require('path');
const axios = require('axios');
const ngrok = require('@ngrok/ngrok');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const sanitizeFilename = require('sanitize-filename');
const helmet = require('helmet');
const config = require('./config');
const checkXSS = require('./XSS');
const { createSetupToken, isSetupTokenValid, resolveSetupConfig, renderSetupPage } = require('./RemoteControlSetup');
const mime = require('mime-types');
const Host = require('./Host');
const { parseHostUsers, findHostUser } = require('./HostUsers');
const Room = require('./Room');
const Peer = require('./Peer');
const WhipServer = require('./WhipServer');
const IpCamera = require('./IpCamera');
const RtcStats = require('./RtcStats');
const { createScaling } = require('./scaling');
const scalingAdapter = require('./ScalingAdapter');
const {
    PROVIDERS: AI_PROVIDERS,
    isProvider: isAIProvider,
    resolveLimits: resolveAILimits,
    createIdentity: createAIIdentity,
    createUsageLimiter: createAIUsageLimiter,
    prepareConversation: prepareAIConversation,
} = require('./AiAccess');
const { FeaturePolicy } = require('./FeaturePolicy');
const { resolveGeoLocationMode, getCountry, GeoLocationRequests } = require('./GeoLocation');
const { parseGuestPermissions } = require('./GuestPermissions');
const {
    assignFallbackPresenter,
    canBePresenter,
    isConfiguredPresenter,
    isOidcConfiguredPresenter,
} = require('./PresenterManager');
const { BreakoutAccess, getBreakoutMainRoomId } = require('./BreakoutAccess');
const ServerApi = require('./ServerApi');
const { encodeRoom, getJoinRoomPath } = require('./RoomLink');
const { getForcedExitTargets, scheduleForcedDisconnect } = require('./ForcedExit');
const { getJwtKeys } = require('./JwtSecret');
const { getOidcSecretProblem, isOidcSecretShort, MIN_SECRET_LENGTH } = require('./OidcSecret');
const { resolveTrustProxy, getForwardedIp } = require('./ClientIp');
const Logger = require('./Logger');
const Validator = require('./Validator');
const PeerSession = require('./PeerSession');
const RoomPassword = require('./RoomPassword');
const RoomQuizzes = require('./RoomQuizzes');
const RoomPolls = require('./RoomPolls');
const HtmlInjector = require('./HtmlInjector');
const { buildRobotsTxt, buildSitemapXml } = require('./Seo');
const { isPwaEnabled, buildWebManifest, buildServiceWorker } = require('./Pwa');
const log = new Logger('Server');

// Pending batched quiz answer broadcasts: quiz id -> timeout
const quizBroadcastTimers = new Map();
const QUIZ_ANSWER_BATCH_MS = 150;

/**
 * @param {string} quizId
 */
function cancelQuizBroadcast(quizId) {
    const timer = quizBroadcastTimers.get(quizId);
    if (!timer) return;
    clearTimeout(timer);
    quizBroadcastTimers.delete(quizId);
}
const yaml = require('js-yaml');
const swaggerDocument = yaml.load(fs.readFileSync(path.join(__dirname, '/../api/swagger.yaml'), 'utf8'));
const Sentry = require('@sentry/node');
const Discord = require('./Discord');
const Mattermost = require('./Mattermost');
const restrictAccessByIP = require('./middleware/IpWhitelist');
const { applyEmbedHeaders, embedAllowedOrigins, embedCsp } = require('./middleware/EmbedHeaders');
const { createVideoAIService } = require('./videoai/service');
const packageJson = require('../../package.json');

// Rate limiters
const { createRateLimiters, ipKeyGenerator, minutesLabel } = require('./middleware/RateLimiters');

// Derive a stable per-requester rate-limit key (OIDC user > bearer-token user > IP)
const getRequesterKey = (req) => {
    if (config?.security?.oidc?.enabled && req.oidc?.isAuthenticated()) {
        return req.oidc?.user?.sub || req.oidc?.user?.email || ipKeyGenerator(req);
    }
    const token = getBearerToken(req);
    if (token) {
        try {
            const { username } = decodeToken(token);
            if (username) {
                return `user:${String(username).trim().toLowerCase()}`;
            }
        } catch (_) {
            // Fall back to token hash key if the token cannot be decoded.
        }
        return `token:${token.slice(0, 48)}`;
    }
    return ipKeyGenerator(req);
};

const {
    loginLimiter,
    scheduleMeetingLimiter,
    activeRoomsLimiter,
    recSyncLimiter,
    createRoomTokenLimiter,
    checkCreateRoomLimit,
    createRoomLimiterMinutes,
    whipLimiter,
    waitingAlertLimiter,
    rtcStatsViewerLimiter,
} = createRateLimiters({ getRequesterKey });

// Room scheduler configuration
const scheduleMeetingCfg = config.features?.scheduleMeeting || {};
const scheduleMeetingAllowedDomains = scheduleMeetingCfg.allowedDomains || [];
const scheduleMeetingMaxRecipients = scheduleMeetingCfg.maxRecipients || 20;
const CLIENT_BLOCKED_PEER_INFO_TYPES = new Set(['lobby', 'presenter', 'peerAudio']);

// Branding configuration
const brandHtmlInjection = config?.ui?.brand?.htmlInjection ?? true;

// Incoming Stream to RTPM
const { v4: uuidv4 } = require('uuid');
const { encryptPayload, decryptPayload } = require('./TokenPayload');
const nodeCrypto = require('node:crypto');
const RtmpStreamer = require('./RtmpStreamer.js'); // Import the RtmpStreamer class
const rtmpCfg = config?.media?.rtmp;
const rtmpDir = rtmpCfg?.dir || 'rtmp';

// Secrets previously shipped as defaults: treated as unset so they can never authorize a request.
const RTMP_LEGACY_DEFAULT_API_SECRETS = ['mirotalkRtmpApiSecret'];

function safeCompareSecret(provided, expected) {
    const a = Buffer.from(String(provided));
    const b = Buffer.from(String(expected));
    if (a.length !== b.length) return false;
    return nodeCrypto.timingSafeEqual(a, b);
}

// Compute total active RTMP streams from actual sources (live + file + URL)
function getRtmpTotalActiveStreamsCount() {
    let count = Object.keys(streams).length;
    for (const [, room] of roomList) {
        if (room.isRtmpFileStreamerActive()) count++;
        if (room.isRtmpUrlStreamerActive()) count++;
    }
    return count;
}

// Email alerts and notifications
const nodemailer = require('./lib/nodemailer');
const { SCHEDULE_MEETING_LIMITS } = nodemailer;

// Whisper transcription helpers (pure, unit-testable)
const { resolveAudioExtension, decodeAudioPayload, filterTranscript } = require('./lib/whisper');

// Slack API
const slackEnabled = config?.integrations?.slack?.enabled || false;
const slackSigningSecret = config?.integrations?.slack?.signingSecret || '';

const app = express();

const options = {
    cert: fs.readFileSync(path.join(__dirname, config?.server?.ssl.cert || '../ssl/cert.pem'), 'utf-8'),
    key: fs.readFileSync(path.join(__dirname, config?.server?.ssl.key || '../ssl/key.pem'), 'utf-8'),
};

const corsOptions = {
    origin: config.server?.cors?.origin || '*',
    methods: config.server?.cors?.methods || ['GET', 'POST'],
};

const server = httpolyglot.createServer(options, app);

const io = socketIo(server, {
    maxHttpBufferSize: 1e7,
    transports: ['websocket'],
    cors: corsOptions,
    // Enforce the IP allow-list on every Engine.IO handshake (all namespaces)
    allowRequest: restrictAccessByIP.allowSocketRequest,
});

const host = config?.server?.hostUrl || `http://localhost:${config?.server?.listen?.port || 3010}`;
const trustProxy = resolveTrustProxy(config);
if (config?.server?.trustProxy === true) {
    log.warn(
        'TRUST_PROXY=true counts as 1 proxy. With more proxies in front of the server (e.g. Cloudflare + nginx) set their number ' +
            '(TRUST_PROXY=2), or clients share the IP of a proxy.'
    );
}

// Fail closed: refuse to start with a missing, weak or publicly known JWT secret.
let jwtKeys;
try {
    jwtKeys = getJwtKeys(config?.security?.jwt?.key);
} catch (err) {
    log.error('Invalid JWT configuration', err.message);
    process.exit(1);
}

const jwtCfg = {
    JWT_EXP: config?.security?.jwt?.exp || '1h',
};

const JWT_VERIFY_OPTIONS = { algorithms: ['HS256'] };

// RTCStats WebRTC observability (built-in collector listens on /rtcstats unless an external URL is set)
const rtcStats = new RtcStats(config?.integrations?.rtcstats, {
    secret: jwtKeys.rtcStats,
    baseDir: __dirname,
    trustProxy,
});
rtcStats.attach(server);

// Verify an auth JWT and return its decrypted payload (module scope, also used by getRequesterKey)
function decodeToken(jwtToken) {
    if (!jwtToken) return null;

    // Verify and decode the JWT token
    const decodedToken = jwt.verify(jwtToken, jwtKeys.auth, JWT_VERIFY_OPTIONS);
    if (!decodedToken || !decodedToken.data) {
        throw new Error('Invalid token');
    }

    // Decrypt the payload (AES-256-GCM)
    const decryptedPayload = decryptPayload(decodedToken.data, jwtKeys.auth);

    // Parse the decrypted payload as JSON
    return JSON.parse(decryptedPayload);
}

// Lifetime of the per-session server recording upload token (must outlive long recordings)
const recUploadTokenExp = config?.media?.recording?.uploadTokenExp || '24h';

// Create a signed upload capability for ONE server-generated recording file. It is issued over
// the joined peer's socket when that peer starts a recording, so it can never be used to write
// another peer's file. It is also bound to the room session (a recreated room rejects it) and to
// the uploader's identity (a ban revokes it).
function createRecUploadToken({ roomId, sessionId, fileName, peerUuid, authUser }) {
    return jwt.sign(
        {
            scope: 'rec-upload',
            roomId: String(roomId),
            sessionId: String(sessionId),
            fileName: String(fileName),
            peerUuid: typeof peerUuid === 'string' ? peerUuid : null,
            authUser: authUser ? String(authUser) : null,
        },
        jwtKeys.recUpload,
        { expiresIn: recUploadTokenExp }
    );
}

const REC_DATE_TIME_PATTERN = /^\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/;

// Unique, unguessable recording file name (Rec_<room>_<date>_<time>_<session>_<nonce>.webm).
// The client may supply its local date/time so the name reflects the recorder's clock.
function createRecFileName(roomId, sessionId, clientDateTime) {
    const dateTime = REC_DATE_TIME_PATTERN.test(clientDateTime)
        ? clientDateTime
        : new Date().toISOString().slice(0, 19).replace(/[-T:]/g, '_');
    const nonce = uuidv4().replace(/-/g, '').slice(0, 12);
    return `Rec_${roomId}_${dateTime}_${sessionId}_${nonce}.webm`;
}

// Create a signed token bound to a room, authorizing the /rtmp streamer page opened by
// that peer to call the RTMP HTTP endpoints without sharing the server-wide apiSecret.
function createRtmpStreamToken(roomId) {
    const hours = parseInt(config?.media?.rtmp?.expirationHours, 10) || 4;
    return jwt.sign({ scope: 'rtmp-stream', roomId: String(roomId) }, jwtKeys.rtmp, {
        expiresIn: `${hours}h`,
    });
}

// Short-lived token bound to a room, issued by GET /createRoomToken only to requesters the HTTP
// policy allows to create rooms. The Socket.IO `createRoom` event requires it when OIDC or host
// protection is enabled, because the socket carries no session of its own.
const CREATE_ROOM_TOKEN_EXP = '2m';

function isRoomCreationRestricted() {
    return Boolean(OIDC.enabled || hostCfg.protected);
}

function createCreateRoomToken(roomId) {
    return jwt.sign({ scope: 'create-room', roomId: String(roomId) }, jwtKeys.createRoom, {
        expiresIn: CREATE_ROOM_TOKEN_EXP,
    });
}

function isCreateRoomTokenValid(token, roomId) {
    if (!token || typeof token !== 'string') return false;
    try {
        const decoded = jwt.verify(token, jwtKeys.createRoom, JWT_VERIFY_OPTIONS);
        return decoded?.scope === 'create-room' && decoded.roomId === String(roomId);
    } catch {
        return false;
    }
}

// True when every route requires an OIDC login. The OIDC middleware covers only Express, so the Socket.IO
// pre-join events must ask for the identity token. Like express-openid-connect, authRequired defaults to true.
function isOidcLoginRequired() {
    return Boolean(OIDC.enabled) && String(OIDC.config?.authRequired).toLowerCase() !== 'false';
}

// Short-lived token bound to a room, issued by GET /oidcPresenterToken only to an OIDC session whose
// verified email or sub is in presenters.list. The socket carries no OIDC session, so it proves it at join.
const OIDC_PRESENTER_TOKEN_EXP = '2m';

function createOidcPresenterToken(roomId) {
    return jwt.sign({ scope: 'oidc-presenter', roomId: String(roomId) }, jwtKeys.oidcPresenter, {
        expiresIn: OIDC_PRESENTER_TOKEN_EXP,
    });
}

function isOidcPresenterTokenValid(token, roomId) {
    if (!token || typeof token !== 'string') return false;
    try {
        const decoded = jwt.verify(token, jwtKeys.oidcPresenter, JWT_VERIFY_OPTIONS);
        return decoded?.scope === 'oidc-presenter' && decoded.roomId === String(roomId);
    } catch {
        return false;
    }
}

// Same for the logged-in OIDC user, whoever it is: lets features restricted to some users recognize it
function createOidcIdentityToken(roomId, { sub, email, email_verified }) {
    return jwt.sign(
        { scope: 'oidc-identity', roomId: String(roomId), user: { sub, email, email_verified } },
        jwtKeys.oidcIdentity,
        {
            expiresIn: OIDC_PRESENTER_TOKEN_EXP,
        }
    );
}

function getOidcTokenUser(token, roomId) {
    if (!token || typeof token !== 'string') return null;
    try {
        const decoded = jwt.verify(token, jwtKeys.oidcIdentity, JWT_VERIFY_OPTIONS);
        return decoded?.scope === 'oidc-identity' && decoded.roomId === String(roomId) ? decoded.user : null;
    } catch {
        return null;
    }
}

const hostCfg = {
    protected: config?.security?.host?.protected,
    authenticated: !config?.security?.host?.protected,
    user_auth: config?.security?.host?.user_auth,
    // Re-parsed here so an older config.js (inline compact-only parser) still gets JSON support and defaults
    users: parseHostUsers(
        process.env.HOST_USERS && process.env.HOST_USERS.trim() ? process.env.HOST_USERS : config?.security?.host?.users
    ),
    users_from_db: config?.security?.host?.users_from_db,
    users_api_room_allowed: config?.security?.host?.users_api_room_allowed,
    users_api_rooms_allowed: config?.security?.host?.users_api_rooms_allowed,
    users_api_endpoint: config?.security?.host?.users_api_endpoint,
    users_api_secret_key: config?.security?.host?.users_api_secret_key,
    api_room_exists: config?.security?.host?.api_room_exists,
    presenters: config?.security?.host?.presenters,
};

// Validate host user passwords if host protection or user authentication is enabled
if (
    (hostCfg.protected || hostCfg.user_auth) &&
    (!Array.isArray(hostCfg.users) || hostCfg.users.some((user) => !user || !Validator.isValidPassword(user.password)))
) {
    throw new Error('HOST_USERS passwords must contain between 1 and 36 characters');
}

// Fail closed: refuse to start host protection with publicly known credentials
const PUBLIC_DEFAULT_CREDENTIALS = [
    { username: 'admin', password: 'admin' },
    { username: 'guest', password: 'guest' },
    { username: 'username', password: 'password' },
    { username: 'username2', password: 'password2' },
    { username: 'username3', password: 'password3' },
];
if (
    (hostCfg.protected || hostCfg.user_auth) &&
    !hostCfg.users_from_db &&
    hostCfg.users.some(
        (u) => u && PUBLIC_DEFAULT_CREDENTIALS.some((d) => u.username === d.username && u.password === d.password)
    )
) {
    log.error(
        'HOST_USERS contains publicly known default credentials (admin/admin, guest/guest, username/password...). Set your own in .env'
    );
    process.exit(1);
}

/**
 * Get the local HOST_USERS entry matching the credentials
 * @param {string} username
 * @param {string} password
 * @returns {object|null} user { username, password, displayname, allowed_rooms } or null
 */
function getAuthPeer(username, password) {
    return findHostUser(hostCfg.users, username, password);
}

const widget = {
    enabled: config?.ui?.brand?.widget?.enabled,
    roomId: config?.ui?.brand?.widget?.roomId || 'support-room',
    alert: {
        enabled: config?.ui?.brand?.widget?.alert?.enabled,
        type: config?.ui?.brand?.widget?.alert?.type || 'email',
    },
};

const restApi = {
    basePath: '/api/v1', // api endpoint path
    docs: host + '/api/v1/docs', // api docs
    allowed: config.api?.allowed || {},
};

// Sentry monitoring
const sentryEnabled = config.integrations?.sentry?.enabled || false;
const sentryDSN = config.integrations.sentry.DSN;
const sentryTracesSampleRate = config.integrations.sentry.tracesSampleRate;
if (sentryEnabled && typeof sentryDSN === 'string' && sentryDSN.trim()) {
    log.info('Sentry monitoring started...');

    Sentry.init({
        dsn: sentryDSN,
        tracesSampleRate: sentryTracesSampleRate,
    });

    // Accept logLevels as an array, e.g., ['warn', 'error']
    const logLevels = config.integrations?.sentry?.logLevels || ['error'];

    const stripAnsi = (str) => (typeof str === 'string' ? str.replace(/\u001b\[[\d;]*m/g, '') : str);

    const sanitizeArgs = (args) =>
        args
            .map((arg) =>
                typeof arg === 'string' ? stripAnsi(arg) : typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
            )
            .join(' ');

    const originalConsole = {};
    logLevels.forEach((level) => {
        originalConsole[level] = console[level];
        console[level] = function (...args) {
            switch (level) {
                case 'warn':
                    Sentry.captureMessage(sanitizeArgs(args), 'warning');
                    break;
                case 'error':
                    args[0] instanceof Error
                        ? Sentry.captureException(args[0])
                        : Sentry.captureException(new Error(sanitizeArgs(args)));
                    break;
            }
            originalConsole[level].apply(console, args);
        };
    });

    // log.error('Sentry error', { foo: 'bar' });
    // log.warn('Sentry warning');
}

// Handle WebHook
const webhook = {
    enabled: config?.integrations?.webhook?.enabled || false,
    url: config?.integrations?.webhook?.url || 'http://localhost:8888/webhook-endpoint',
};

// Discord Bot
const { enabled, commands, token } = config?.integrations?.discord || {};

if (enabled && commands.length > 0 && token) {
    const discordBot = new Discord(token, commands);
    log.info('Discord bot is enabled and starting');
}

// Stats
const defaultStats = {
    enabled: true,
    src: 'https://stats.mirotalk.com/script.js',
    id: '41d26670-f275-45bb-af82-3ce91fe57756',
};

// OpenAI/ChatGPT
let chatGPT;
if (config?.integrations?.chatGPT?.enabled) {
    if (config?.integrations?.chatGPT?.apiKey) {
        const { OpenAI } = require('openai');
        const configuration = {
            baseURL: config?.integrations?.chatGPT?.basePath || undefined,
            apiKey: config?.integrations?.chatGPT?.apiKey,
            timeout: config?.integrations?.chatGPT?.timeout || 120000,
        };
        chatGPT = new OpenAI(configuration);
    } else {
        log.warn('ChatGPT seems enabled, but you missing the apiKey!');
    }
}

// Usage limits of the AI assistants, shared by ChatGPT and DeepSeek
const aiLimits = resolveAILimits(config?.integrations?.aiLimits);

// What the server owner locks for every room (POLICY_*)
const featurePolicy = new FeaturePolicy(config?.moderation?.policy);
for (const { env, value } of featurePolicy.invalid) {
    log.warn(`WARNING: unknown value for ${env}, only presenters can use this feature`, {
        value,
        allowed: 'host | on | presenters | off',
    });
}
const aiUsageLimiter = createAIUsageLimiter(aiLimits);

const geoLocationMode = resolveGeoLocationMode(config?.features?.geoLocation?.mode);
const geoLocationRequests = new GeoLocationRequests();

// GIF search (KLIPY)
const GIF_CONTENT_FILTERS = ['off', 'low', 'medium', 'high'];
const gifSearchCfg = config?.integrations?.gifSearch || {};
const gifSearchClientConfig =
    gifSearchCfg.enabled && gifSearchCfg.apiKey
        ? {
              enabled: true,
              apiKey: String(gifSearchCfg.apiKey).trim(),
              contentFilter: GIF_CONTENT_FILTERS.includes(gifSearchCfg.contentFilter)
                  ? gifSearchCfg.contentFilter
                  : 'high',
          }
        : false;

// Chat translation (OpenAI-compatible). The API key never leaves the server.
const chatTranslationLib = require('./lib/chatTranslation');
const chatTranslationCfg = config?.integrations?.chatTranslation || {};
let chatTranslationClient = null;
let chatTranslationLimiter = null;
if (chatTranslationCfg.enabled) {
    if (chatTranslationCfg.apiKey) {
        const { OpenAI } = require('openai');
        chatTranslationClient = new OpenAI({
            baseURL: chatTranslationCfg.basePath || undefined,
            apiKey: chatTranslationCfg.apiKey,
        });
        chatTranslationLimiter = chatTranslationLib.createRateLimiter(chatTranslationCfg.rateLimit || 20, 60 * 1000);
        log.info('Chat translation enabled', { model: chatTranslationCfg.model });
    } else {
        log.warn('Chat translation seems enabled, but you missing the apiKey!');
    }
}
// Capability flag, limits and the language list only (no credentials).
const chatTranslationClientConfig = chatTranslationClient
    ? {
          enabled: true,
          maxChars: chatTranslationCfg.maxChars || 1000,
          languages: chatTranslationLib.getPublicLanguages(),
      }
    : false;

function getChatGPTParams(messages) {
    const chatGPTConfig = config?.integrations?.chatGPT || {};
    const reasoningEffort = chatGPTConfig.reasoning_effort ?? 'none';
    const params = {
        model: chatGPTConfig.model || 'gpt-6-luna',
        messages,
        max_completion_tokens: chatGPTConfig.max_tokens || 1024,
    };
    if (reasoningEffort) params.reasoning_effort = reasoningEffort;
    // Reasoning models reject temperature unless reasoning effort is 'none'
    if (!reasoningEffort || reasoningEffort === 'none') {
        params.temperature = chatGPTConfig.temperature ?? 0.7;
    }
    return params;
}

// OpenID Connect
const OIDC = config?.security?.oidc || { enabled: false };

// Fail closed: with a missing or publicly known secret anyone can forge the OIDC session of any user
if (OIDC.enabled) {
    const problem = getOidcSecretProblem(OIDC.config?.secret);
    if (problem) {
        log.error(`${problem}. Set a strong secret (e.g. "openssl rand -hex 32") in OIDC_SECRET.`);
        process.exit(1);
    }
    if (isOidcSecretShort(OIDC.config.secret)) {
        log.warn(`OIDC_SECRET is weak: use at least ${MIN_SECRET_LENGTH} characters (e.g. "openssl rand -hex 32")`);
    }
}

// directory
const dir = {
    apiDocs: path.join(__dirname, '../api/docs'),
    public: path.join(__dirname, '../../public'),
    rec: path.join(__dirname, config?.media?.recording?.dir || 'rec'),
    rtmp: path.join(__dirname, config?.media?.rtmp?.dir || 'rtmp'),
};

// Preset background videos and their posters never change in place (a changed clip gets a new file name):
// browsers keep them for 30 days without revalidating, so selecting one again costs no request
const virtualBackgroundVideosDir = path.join(dir.public, 'images', 'virtual-background', 'videos') + path.sep;
const virtualBackgroundVideoCacheControl = 'public, max-age=2592000, immutable';

function isVirtualBackgroundVideoAsset(filePath) {
    return filePath.startsWith(virtualBackgroundVideosDir) && /\.(?:mp4|webm|jpe?g|png|webp)$/i.test(filePath);
}

// Rec directory create and set max file size
const recMaxFileSize = config?.media?.recording?.maxFileSize || 1 * 1024 * 1024 * 1024; // 1GB default
const serverRecordingEnabled = config?.media?.recording?.enabled || false;
if (serverRecordingEnabled) {
    log.debug('Server Recording enabled creating dir', dir.rtmp);
    if (!fs.existsSync(dir.rec)) {
        fs.mkdirSync(dir.rec, { recursive: true });
    }
}

// Pure server-side recording (mediasoup -> files, no browser)
const serverSideRecordingCfg = config?.media?.recording?.serverSide || {};
const serverSideRecordingEnabled = serverSideRecordingCfg.enabled === true;
if (serverSideRecordingEnabled) {
    log.debug('Server-side recording enabled creating dir', dir.rec);
    if (!fs.existsSync(dir.rec)) {
        fs.mkdirSync(dir.rec, { recursive: true });
    }
}

// Rtmp directory create
const rtmpEnabled = rtmpCfg && rtmpCfg.enabled;
if (rtmpEnabled) {
    log.debug('RTMP enabled creating dir', dir.rtmp);
    if (!fs.existsSync(dir.rtmp)) {
        fs.mkdirSync(dir.rtmp, { recursive: true });
    }
}

// ####################################################
// AWS S3 SETUP
// ####################################################

const s3Client = new S3Client({
    region: config?.integrations?.s3?.region, // Set your AWS region
    credentials: {
        accessKeyId: config?.integrations?.s3?.accessKeyId,
        secretAccessKey: config?.integrations?.s3?.secretAccessKey,
    },
    endpoint: config?.integrations?.s3?.endpoint || undefined,
    forcePathStyle: config?.integrations?.s3?.forcePathStyle === true,
});

// html views
const views = {
    html: path.join(__dirname, '../../public/views'),
    landing: path.join(__dirname, '../../', 'public/views/landing.html'),
    login: path.join(__dirname, '../../', 'public/views/login.html'),
    activeRooms: path.join(__dirname, '../../', 'public/views/activeRooms.html'),
    customizeRoom: path.join(__dirname, '../../', 'public/views/customizeRoom.html'),
    newRoom: path.join(__dirname, '../../', 'public/views/newroom.html'),
    notFound: path.join(__dirname, '../../', 'public/views/404.html'),
    permission: path.join(__dirname, '../../', 'public/views/permission.html'),
    privacy: path.join(__dirname, '../../', 'public/views/privacy.html'),
    room: path.join(__dirname, '../../', 'public/views/Room.html'),
    rtmpStreamer: path.join(__dirname, '../../', 'public/views/RtmpStreamer.html'),
    rtcStatsViewer: path.join(__dirname, '../../', 'public/views/RtcStatsViewer.html'),
    whoAreYou: path.join(__dirname, '../../', 'public/views/whoAreYou.html'),
};

const filesPath = [
    views.landing,
    views.newRoom,
    views.room,
    views.login,
    views.whoAreYou,
    views.activeRooms,
    views.customizeRoom,
    views.rtcStatsViewer,
];

const htmlInjector = new HtmlInjector(filesPath, config.ui.brand);

const authHost = new Host(); // Authenticated IP by Login

const roomList = new Map(); // All Rooms

// WHIP (RFC 9725) ingestion: OBS, FFmpeg, GStreamer... publish into active rooms
const whipServer = new WhipServer({ roomList, config: config?.media?.whip, jwtKey: jwtKeys.whip });

// No prototype: the keys are room names chosen by the clients
const presenters = Object.create(null); // Collect presenters grp by roomId

// IP cameras: camera list changes (added, status, removed) are pushed to the presenters of the room only,
// participants just see the camera tiles
IpCamera.events.on('update', ({ room, cameras }) => {
    if (!room || roomList.get(room.id) !== room) return;
    for (const [peerId, presenter] of Object.entries(presenters[room.id] || {})) {
        if (presenter?.is_presenter === true && room.getPeer(peerId)) {
            room.send(peerId, 'ipCameraList', { cameras });
        }
    }
});

const breakoutAccess = new BreakoutAccess(); // Breakout room passes issued by main room presenters

const streams = Object.create(null); // Collect all rtmp streams
const STREAM_TIMEOUT_MS = 60 * 1000; // Cleanup orphaned streams after 60s of inactivity

const webRtcServerActive = config.mediasoup.webRtcServerActive;

// ip (server local IPv4)
const IP = webRtcServerActive
    ? config.mediasoup.webRtcServerOptions.listenInfos[0].ip
    : config.mediasoup.webRtcTransport.listenInfos[0].ip;

// announcedAddress (server public IPv4)
let announcedAddress = webRtcServerActive
    ? config.mediasoup.webRtcServerOptions.listenInfos[0].announcedAddress
    : config.mediasoup.webRtcTransport.listenInfos[0].announcedAddress;

// All mediasoup workers
const workers = [];
let nextMediasoupWorkerIdx = 0;

// Horizontal scaling (optional): multi-worker rooms and multi-node cluster, no-op when disabled
const scaling = createScaling(config?.scaling, { log: new Logger('Scaling') });

// Autodetect announcedAddress with multiple fallback services
if (!announcedAddress && IP === '0.0.0.0') {
    const detectPublicIp = async () => {
        const services = config.system?.services?.ip || [
            'http://api.ipify.org',
            'http://ipinfo.io/ip',
            'http://ifconfig.me/ip',
        ];

        for (const service of services) {
            try {
                const ip = await fetchPublicIp(service);
                if (ip) {
                    announcedAddress = ip;
                    updateAnnouncedAddress(ip);
                    startServer();
                    return;
                }
            } catch (err) {
                log.warn(`Failed to detect IP from ${service}`, err.message);
            }
        }
        throw new Error('All public IP detection services failed! Please check your network connection');
    };

    detectPublicIp().catch((err) => {
        log.error('Public IP detection failed', err.message);
        process.exit(1);
    });
} else {
    startServer();
}

function fetchPublicIp(serviceUrl) {
    return new Promise((resolve, reject) => {
        http.get(serviceUrl, (resp) => {
            if (resp.statusCode !== 200) {
                return reject(new Error(`HTTP ${resp.statusCode}`));
            }
            let data = '';
            resp.on('data', (chunk) => (data += chunk));
            resp.on('end', () => resolve(data.toString().trim()));
        }).on('error', reject);
    });
}

function updateAnnouncedAddress(ip) {
    const target = webRtcServerActive
        ? config.mediasoup.webRtcServerOptions.listenInfos
        : config.mediasoup.webRtcTransport.listenInfos;

    target.forEach((info) => {
        info.announcedAddress = ip;
    });
}

// Custom middleware function for OIDC authentication
function OIDCAuth(req, res, next) {
    if (OIDC.enabled) {
        function handleHostProtected(req) {
            if (!hostCfg.protected) return;

            const ip = authHost.getIP(req);
            hostCfg.authenticated = true;
            authHost.setAuthorizedIP(ip, true);
            // Check...
            log.debug('OIDC ------> Host protected', {
                authenticated: hostCfg.authenticated,
                authorizedIPs: authHost.getAuthorizedIPs(),
            });
        }

        if (req.oidc.isAuthenticated()) {
            log.debug('OIDC ------> User already Authenticated');
            handleHostProtected(req);
            return next();
        }

        // Apply requiresAuth() middleware conditionally
        requiresAuth()(req, res, function () {
            log.debug('OIDC ------> requiresAuth');
            // Check if user is authenticated
            if (req.oidc.isAuthenticated()) {
                log.debug('[OIDC] ------> User isAuthenticated');
                handleHostProtected(req);
                next();
            } else {
                // User is not authenticated
                res.status(401).send('Unauthorized');
            }
        });
    } else {
        next();
    }
}

function startServer() {
    // Start the app
    app.set('trust proxy', trustProxy); // Enables trust for proxy headers (e.g., X-Forwarded-For) based on the trustProxy setting
    // IP Whitelist check: must be the first middleware so it also covers static files (incl. /views/*.html)
    app.use(restrictAccessByIP);
    app.use(helmet.noSniff()); // Enable content type sniffing prevention
    app.use(applyEmbedHeaders); // Apply iframe embedding restrictions (CSP frame-ancestors / X-Frame-Options)
    // Compress all HTTP responses (including static files) using GZip; must be registered before express.static
    app.use(compression());
    // Crawler files generated from the configured public URL (OG_URL); must precede express.static
    const seoBaseUrl = config?.ui?.brand?.og?.url || 'https://sfu.mirotalk.com';
    app.get('/robots.txt', (req, res) => {
        const blockAll = OIDC.enabled || hostCfg.protected;
        res.type('text/plain').send(buildRobotsTxt(seoBaseUrl, { blockAll }));
    });
    app.get('/sitemap.xml', (req, res) => {
        if (OIDC.enabled || hostCfg.protected) return res.status(404).sendFile(views.notFound);
        res.type('application/xml').send(buildSitemapXml(seoBaseUrl));
    });
    // Installable app (PWA): public like other static assets, browsers fetch the manifest without credentials
    app.get('/manifest.webmanifest', (req, res) => {
        if (!isPwaEnabled(config?.ui?.brand)) return res.status(404).sendFile(views.notFound);
        res.setHeader('Cache-Control', 'no-cache');
        res.type('application/manifest+json').send(JSON.stringify(buildWebManifest(config?.ui?.brand)));
    });
    app.get('/sw.js', (req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.type('application/javascript').send(buildServiceWorker(config?.ui?.brand));
    });
    // Use all static files from the public folder
    app.use(
        express.static(dir.public, {
            setHeaders: (res, filePath) => {
                if (filePath.endsWith('.js')) {
                    res.setHeader('Content-Type', 'application/javascript');
                } //...
                if (isVirtualBackgroundVideoAsset(filePath)) {
                    res.setHeader('Cache-Control', virtualBackgroundVideoCacheControl);
                }
            },
        })
    );
    const appCors = cors(corsOptions);
    const whipCors = whipServer.getCorsMiddleware(corsOptions);
    app.use((req, res, next) => (whipServer.isWhipPath(req.path) ? whipCors : appCors)(req, res, next));
    app.use(express.json({ limit: '50mb' })); // Handles JSON payloads
    app.use(
        express.urlencoded({
            extended: true,
            limit: '50mb',
            // Keep the exact bytes received, needed to verify the Slack request signature
            verify: (req, res, buf) => {
                if (req.path.toLowerCase().startsWith('/slack')) req.rawBody = buf;
            },
        })
    ); // Handles URL-encoded payloads
    app.use(express.raw({ type: 'video/webm', limit: '50mb' })); // Handles raw binary data
    // API docs (Scalar), generated from app/api/swagger.yaml
    app.get(restApi.basePath + '/docs/openapi.json', (req, res) => res.json(swaggerDocument));
    app.use(restApi.basePath + '/docs', express.static(dir.apiDocs));

    // Logs requests
    /*
    app.use((req, res, next) => {
        log.debug('New request:', {
            headers: req.headers,
            body: req.body,
            method: req.method,
            path: req.originalUrl,
        });
        next();
    });
    */

    // Mattermost
    const mattermost = new Mattermost(app);

    // Remove trailing slashes in url handle bad requests
    app.use((err, req, res, next) => {
        if (err && (err instanceof SyntaxError || err.status === 400 || 'body' in err)) {
            log.error('Request Error', {
                header: req.headers,
                body: req.body,
                error: err.message,
            });
            return res.status(400).send({ status: 404, message: err.message }); // Bad request
        }

        // Prevent open redirect attacks by checking if the path is an external domain
        const cleanPath = req.path.replace(/^\/+/, '');
        if (/^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}/.test(cleanPath)) {
            return res.status(400).send('Bad Request: Potential Open Redirect Detected');
        }

        if (req.path.endsWith('/') && req.path.length > 1) {
            let query = req.url.substring(req.path.length).replace(/\/$/, ''); // Ensure query params don't end in '/'
            // 308 keeps the method and body of non-GET requests (e.g. WHIP POST, RFC 9725 4.6)
            const status = ['GET', 'HEAD'].includes(req.method) ? 301 : 308;
            return res.redirect(status, req.path.slice(0, -1) + query);
        }

        next();
    });

    // Horizontal scaling: room entry points (join, waiting room, WHIP ingest) are redirected to
    // the cluster node hosting the room. No-op unless SCALING_CLUSTER=true.
    app.use(
        scaling.createRoutingMiddleware({
            getRoomId: scalingAdapter.getRoutedRoomId,
            isValidRoomName: (roomId) => Validator.isValidRoomName(roomId),
        })
    );

    // WHIP ingestion uses its own Bearer auth, so it is registered before the OIDC session middleware
    whipServer.register(app, { limiter: whipLimiter });

    // OpenID Connect - Dynamically set baseURL based on incoming host and protocol
    if (OIDC.enabled) {
        // Skip OIDC for static assets to avoid state cookie races on /auth/callback
        // when `authRequired: true`. See: https://github.com/miroslavpejic85/mirotalksfu/issues/251
        const oidcStaticAssetRegex =
            /\.(ico|png|jpe?g|gif|svg|webp|css|js|mjs|map|woff2?|ttf|eot|otf|mp3|mp4|webm|wav|ogg|txt|xml|json|manifest)$/i;
        const skipStaticAssets = (mw) => (req, res, next) => {
            if (oidcStaticAssetRegex.test(req.path)) return next();
            return mw(req, res, next);
        };

        // Support both `baseURLDynamic` (template key) and legacy `baseUrlDynamic`
        const oidcDynamicBaseUrl = OIDC.baseURLDynamic === true || OIDC.baseUrlDynamic === true;

        if (oidcDynamicBaseUrl) {
            // Build an allowlist of origins permitted to be used as the OIDC baseURL.
            // This prevents Host-header injection from rewriting the redirect_uri
            // (see: https://portswigger.net/web-security/host-header).
            // Sources, in order of precedence:
            //   1. config.security.oidc.allowedDynamicBaseURLs (string[] of full origins)
            //   2. config.security.oidc.config.baseURL (always trusted)
            const configuredAllowlist = Array.isArray(OIDC.allowedDynamicBaseURLs) ? OIDC.allowedDynamicBaseURLs : [];
            const allowedOrigins = new Set(
                [OIDC.config?.baseURL, ...configuredAllowlist]
                    .filter(Boolean)
                    .map((u) => {
                        try {
                            return new URL(u).origin;
                        } catch {
                            return null;
                        }
                    })
                    .filter(Boolean)
            );

            // Cache auth middleware instances per origin to avoid re-running OIDC discovery on every request
            const authMiddlewareCache = new Map();

            app.use(
                skipStaticAssets((req, res, next) => {
                    const host = req.headers.host;
                    const protocol = req.protocol === 'https' ? 'https' : 'http';
                    const origin = `${protocol}://${host}`;

                    // Reject Host headers that are not in the configured allowlist.
                    // Without this, an attacker can force the OIDC library to emit a
                    // redirect_uri pointing to an attacker-controlled domain.
                    if (!allowedOrigins.has(origin)) {
                        log.warn('OIDC Host header not in allowlist - rejecting request', {
                            host,
                            origin,
                            allowed: [...allowedOrigins],
                        });
                        return res.status(400).send('Bad Request: invalid Host header');
                    }

                    let cachedAuth = authMiddlewareCache.get(origin);
                    if (!cachedAuth) {
                        try {
                            cachedAuth = auth({ ...OIDC.config, baseURL: origin });
                            authMiddlewareCache.set(origin, cachedAuth);
                        } catch (err) {
                            log.error('OIDC Auth Middleware Error', err);
                            return next(err);
                        }
                    }
                    cachedAuth(req, res, next);
                })
            );
        } else {
            // Static baseURL: create auth middleware once at startup
            try {
                app.use(skipStaticAssets(auth(OIDC.config)));
            } catch (err) {
                log.error('OIDC Auth Middleware Error', err);
                process.exit(1);
            }
        }
    }

    // Route to display user information
    app.get('/profile', OIDCAuth, (req, res) => {
        if (OIDC.enabled) {
            const user = { ...req.oidc.user };
            user.peer_name = {
                force: OIDC.peer_name?.force || false,
                email: OIDC.peer_name?.email || false,
                name: OIDC.peer_name?.name || false,
            };
            log.debug('OIDC get Profile', user);
            return res.json(user);
        }

        // Host protected / user auth: return the HOST_USERS displayname from the JWT token
        if (hostCfg.protected || hostCfg.user_auth) {
            const authHeader = req.headers.authorization;
            const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
            if (token) {
                try {
                    const { username, password } = checkXSS(decodeToken(token));
                    const hostUser = getAuthPeer(username, password);
                    // displayname is enforced on join; host protection also locks the login username
                    const displayname = hostUser?.displayname || (hostCfg.protected ? username : '');
                    if (displayname) {
                        log.debug('Host get Profile', { username, displayname });
                        return res.json({
                            name: String(checkXSS(displayname)).slice(0, 254),
                            peer_name: {
                                force: true,
                                name: true,
                            },
                        });
                    }
                } catch (err) {
                    log.warn('Profile token decode error', err.message);
                }
            }
        }

        // OIDC disabled, no host protection
        res.status(201).json({
            email: false,
            name: false,
            peer_name: false,
            message: 'Profile not found because OIDC is disabled',
        });
    });

    // Authentication Callback Route
    app.get('/auth/callback', (req, res, next) => {
        next(); // Let express-openid-connect handle this route
    });

    // Logout Route
    app.get('/logout', (req, res) => {
        if (OIDC.enabled) {
            req.logout(); // Logout user
        }
        if (hostCfg.protected) {
            const ip = authHost.getIP(req);
            if (authHost.isAuthorizedIP(ip)) {
                authHost.deleteIP(ip);
            }
            updateHostAuthenticatedFlag();
            //
            log.debug('[OIDC] ------> Logout', {
                authenticated: hostCfg.authenticated,
                authorizedIPs: authHost.getAuthorizedIPs(),
            });
        }
        res.redirect('/'); // Redirect to the home page after logout
    });

    // Favicon
    app.get('/favicon.ico', (req, res) => res.status(204).end());

    // UI buttons configuration, without what the server owner turned off for everyone
    const uiButtons = featurePolicy.applyToButtons(config?.ui?.buttons);
    app.get('/config', (req, res) => {
        res.status(200).json({ message: uiButtons, conference: config?.media?.conference || null });
    });

    // Brand configuration
    app.get('/brand', (req, res) => {
        res.status(200).json({ message: brandHtmlInjection ? config?.ui?.brand : false });
    });

    // UI themes configuration
    app.get('/themes', (req, res) => {
        res.status(200).json({ message: config?.ui?.themes ? config.ui.themes : false });
    });

    // main page
    app.get('/', OIDCAuth, (req, res) => {
        //log.debug('/ - hostCfg ----->', hostCfg);
        if (!OIDC.enabled && hostCfg.protected) {
            updateHostAuthenticatedFlag();
            res.redirect('/login');
            return;
        } else {
            return htmlInjector.injectHtml(views.landing, res);
        }
    });

    // Route to display rtmp streamer
    app.get('/rtmp', OIDCAuth, (req, res) => {
        if (!rtmpCfg || !rtmpCfg.fromStream) {
            return res.json({ message: 'The RTMP Streamer is currently disabled.' });
        }
        return res.sendFile(views.rtmpStreamer);
    });

    // set new room name and join
    app.get('/newroom', OIDCAuth, (req, res) => {
        //log.info('/newroom - hostCfg ----->', hostCfg);

        if (!OIDC.enabled && hostCfg.protected) {
            updateHostAuthenticatedFlag();
            res.redirect('/login');
            return;
        } else {
            htmlInjector.injectHtml(views.newRoom, res);
        }
    });

    // Get Active rooms
    app.get('/activeRooms', OIDCAuth, (req, res) => {
        htmlInjector.injectHtml(views.activeRooms, res);
    });

    // Get Customize room
    app.get('/customizeRoom', OIDCAuth, (req, res) => {
        htmlInjector.injectHtml(views.customizeRoom, res);
    });

    // Check if room active (exists)
    app.post('/isRoomActive', async (req, res) => {
        const { roomId } = checkXSS(req.body);

        if (roomId && (hostCfg.protected || hostCfg.user_auth || OIDC.enabled)) {
            const roomActive = roomList.has(roomId) || (await scaling.isRoomActive(roomId));
            if (roomActive) log.debug('isRoomActive', { roomId, roomActive });
            res.status(200).json({ message: roomActive });
        } else {
            res.status(400).json({ message: 'Unauthorized' });
        }
    });

    // A guest is still on the "Waiting for host" page: let the host know by email
    app.post('/waitingAlert', waitingAlertLimiter, async (req, res) => {
        const { roomId } = checkXSS(req.body) || {};

        if (!(hostCfg.protected || hostCfg.user_auth || OIDC.enabled)) {
            return res.status(400).json({ message: 'Unauthorized' });
        }
        if (!Validator.isValidRoomName(roomId) || roomId.length > 256) {
            return res.status(400).json({ message: 'Invalid room' });
        }

        const roomActive = roomList.has(roomId) || (await scaling.isRoomActive(roomId));
        if (!roomActive) nodemailer.sendWaitingAlert({ room_id: roomId });

        // Same answer whether the email was sent or not: the page is public
        res.status(200).json({ message: true });
    });

    // Check if Widget room active (exists)
    app.post('/isWidgetRoomActive', async (req, res) => {
        const { roomId } = checkXSS(req.body);
        const roomWidgetActive =
            Boolean(roomId) &&
            roomId === widget.roomId &&
            (roomList.has(roomId) || (await scaling.isRoomActive(roomId)));
        log.debug('isWidgetRoomActive', { roomId, roomWidgetActive });
        res.status(200).json({ message: roomWidgetActive });
    });

    // Schedule Meeting feature flag
    app.get('/isScheduleMeetingEnabled', (req, res) => {
        res.status(200).json({ enabled: config.features?.scheduleMeeting?.enabled || false });
    });

    // Schedule Meeting - send email with .ics calendar attachment
    app.post('/scheduleMeeting', OIDCAuth, scheduleMeetingLimiter, async (req, res) => {
        if (!config.features?.scheduleMeeting?.enabled) {
            return res.status(403).json({ message: 'Schedule meeting is disabled' });
        }

        const scheduleMeetingRequiresAuth = scheduleMeetingCfg.requireAuth !== false;
        const hasAuthProviderEnabled = OIDC.enabled || hostCfg.protected || hostCfg.user_auth;

        const authState = await getScheduleMeetingAuthState(req);

        if (scheduleMeetingRequiresAuth) {
            if (!hasAuthProviderEnabled) {
                return res.status(403).json({
                    message: 'Schedule meeting requires authentication, but no auth provider is enabled',
                });
            }
            if (!authState.authorized) {
                return res.status(401).json({ message: 'Unauthorized' });
            }
        }

        const safeBody = checkXSS(req.body) || {};
        const str = (v) => (typeof v === 'string' ? v.trim() : '');
        const title = str(safeBody.title);
        const description = str(safeBody.description);
        const dateTime = str(safeBody.dateTime);
        const recipients = str(safeBody.recipients);
        const roomName = str(safeBody.roomName);
        const duration = parseInt(safeBody.duration, 10);

        if (!title || !dateTime || !duration || !recipients || !roomName) {
            return res.status(400).json({ message: 'Missing required fields' });
        }

        if (!Validator.isValidRoomName(roomName)) {
            return res.status(400).json({ message: 'Invalid room name' });
        }

        if (
            title.length > SCHEDULE_MEETING_LIMITS.titleMax ||
            description.length > SCHEDULE_MEETING_LIMITS.descriptionMax
        ) {
            return res.status(400).json({ message: 'Title or description is too long' });
        }

        if (!Number.isFinite(duration) || duration < 1 || duration > 24 * 60) {
            return res.status(400).json({ message: 'Invalid duration' });
        }

        const scheduleStartDate = new Date(dateTime);
        if (Number.isNaN(scheduleStartDate.getTime())) {
            return res.status(400).json({ message: 'Invalid dateTime' });
        }

        const recipientList = Validator.parseEmailList(recipients);

        if (recipientList.length === 0) {
            return res.status(400).json({ message: 'No valid email recipients' });
        }

        if (recipientList.length > scheduleMeetingMaxRecipients) {
            return res.status(400).json({
                message: `Too many recipients. Max allowed is ${scheduleMeetingMaxRecipients}`,
            });
        }

        if (!Validator.hasAllowedEmailDomains(recipientList, scheduleMeetingAllowedDomains)) {
            return res.status(400).json({ message: 'One or more recipients are outside allowed domains' });
        }

        const requesterIp = authHost.getIP(req);

        log.info('scheduleMeeting request', {
            requester: authState.requester,
            ip: requesterIp,
            recipientCount: recipientList.length,
            title,
        });

        try {
            await nodemailer.sendScheduleMeeting({
                title,
                description,
                dateTime: scheduleStartDate.toISOString(),
                duration,
                recipients: recipientList,
                roomName,
                hostUrl: config.server.hostUrl,
            });

            log.info('scheduleMeeting invitations sent', {
                requester: authState.requester,
                ip: requesterIp,
                recipientCount: recipientList.length,
                roomName,
            });

            res.status(200).json({ message: 'Meeting scheduled and invitations sent' });
        } catch (err) {
            log.error('scheduleMeeting', {
                error: err.message,
                requester: authState.requester,
                ip: requesterIp,
                recipientCount: recipientList.length,
            });
            res.status(500).json({ message: 'Failed to send meeting invitations' });
        }
    });

    // Issue a short-lived token proving the OIDC session is a configured presenter (presenters.list
    // matched against the verified email or sub, or '*' for any authenticated OIDC user). The Socket.IO join validates it for this room.
    app.get('/oidcPresenterToken', (req, res) => {
        const { room } = checkXSS(req.query);

        if (!room || !Validator.isValidRoomName(room)) {
            return res.status(400).json({ message: 'Invalid room' });
        }

        res.set('Cache-Control', 'no-store');

        if (!OIDC.enabled || !req.oidc?.isAuthenticated?.()) {
            return res.json({ token: null });
        }

        const identityToken = createOidcIdentityToken(room, req.oidc.user || {});

        if (!isOidcConfiguredPresenter(req.oidc.user, hostCfg?.presenters?.list)) {
            return res.json({ token: null, identityToken });
        }

        return res.json({ token: createOidcPresenterToken(room), identityToken });
    });

    // Issue a short-lived token that authorizes the Socket.IO `createRoom` event for this room.
    // It applies the same room creation policy as the HTTP join routes (OIDC session, host login,
    // valid join token or an allowed user name).
    app.get('/createRoomToken', createRoomTokenLimiter, async (req, res) => {
        const { room, name } = checkXSS(req.query);
        const hostRequesterAuthenticated = isHostRequesterAuthenticated(req);

        if (!room || !Validator.isValidRoomName(room)) {
            return res.status(400).json({ message: 'Invalid room' });
        }

        if (!isRoomCreationRestricted()) {
            return res.json({ required: false, token: null });
        }

        // Creation policy only: ignore whether the room currently exists
        const creationRoomList = { has: () => false, size: roomList.size };
        const creationHostCfg = hostCfg.protected
            ? {
                  ...hostCfg,
                  authenticated: hostRequesterAuthenticated,
              }
            : hostCfg;
        let allowed = isAllowedRoomAccess('/createRoomToken', req, creationHostCfg, creationRoomList, room);

        if (!allowed) {
            const authHeader = req.headers.authorization || '';
            const joinToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            allowed = await isJoinTokenAuthorized(joinToken, room);
        }

        // Host protection only: same as the HTTP direct join by user name (never trusted with OIDC)
        if (!allowed && !OIDC.enabled && hostRequesterAuthenticated) {
            allowed = await isRoomAllowedForUser('Create room by name', name, room);
        }

        if (!allowed) {
            log.warn('Room creation token denied', { room });
            return res.status(403).json({ required: true, token: null });
        }

        res.set('Cache-Control', 'no-store');
        return res.json({ required: true, token: createCreateRoomToken(room) });
    });

    // Handle Direct join room with params
    app.get('/join/', async (req, res) => {
        if (Object.keys(req.query).length > 0) {
            //log.debug('/join/params - hostCfg ----->', hostCfg);

            log.debug('Direct Join', req.query);

            // http://localhost:3010/join?room=test&name=mirotalksfu&audio=0&video=0&screen=0&notify=0&chat=1
            // http://localhost:3010/join?room=test&roomPassword=0&name=mirotalksfu&audio=1&video=1&screen=0&hide=0&notify=1&duration=00:00:30
            // http://localhost:3010/join?room=test&roomPassword=0&name=mirotalksfu&audio=1&video=1&screen=0&hide=0&notify=0&token=token

            const { room, roomPassword, name, audio, video, screen, hide, notify, chat, duration, token, isPresenter } =
                checkXSS(req.query);

            if (!room) {
                log.warn('/join/params room empty', room);
                return res.redirect('/');
            }

            if (!Validator.isValidRoomName(room)) {
                return res.redirect('/');
            }

            let peerUsername = '';
            let peerPassword = '';
            let isPeerValid = false;
            let isPeerPresenter = false;

            if (token) {
                try {
                    const validToken = await isValidToken(token);

                    if (!validToken) {
                        return res.status(401).json({ message: 'Invalid Token' });
                    }

                    const { username, password, presenter } = checkXSS(decodeToken(token));

                    peerUsername = username;
                    peerPassword = password;
                    isPeerValid = await isAuthPeer(username, password);
                    isPeerPresenter = presenter === '1' || presenter === 'true';

                    if (isPeerPresenter) {
                        const roomAllowedForUser = await isRoomAllowedForUser('Direct Join with token', username, room);
                        if (!roomAllowedForUser) {
                            log.warn('Direct Room Join for this User is Unauthorized', {
                                username: username,
                                room: room,
                            });
                            return res.redirect('/whoAreYou/' + room);
                        }
                    }
                } catch (err) {
                    log.error('Direct Join JWT error', { error: err.message, token: token });
                    return hostCfg.protected || hostCfg.user_auth
                        ? htmlInjector.injectHtml(views.login, res)
                        : htmlInjector.injectHtml(views.landing, res);
                }
            } else {
                const allowRoomAccess = isAllowedRoomAccess(
                    '/join/params',
                    req,
                    getRequesterHostCfg(req),
                    roomList,
                    room
                );
                const roomAllowedForUser = await isRoomAllowedForUser('Direct Join without token', name, room);

                log.debug('Direct Room Join no JWT --------------->', {
                    allowRoomAccess: allowRoomAccess,
                    roomAllowedForUser: roomAllowedForUser,
                });

                if (!isDirectJoinAllowed(allowRoomAccess, roomAllowedForUser)) {
                    log.warn('Direct Room Join Unauthorized', room);
                    return res.redirect('/whoAreYou/' + room);
                }
            }

            const OIDCUserAuthenticated = OIDC.enabled && req.oidc.isAuthenticated();

            if ((hostCfg.protected && isPeerValid && isPeerPresenter) || OIDCUserAuthenticated) {
                const ip = getIP(req);
                hostCfg.authenticated = true;
                authHost.setAuthorizedIP(ip, true);
                log.debug('Direct Join user auth as host done', {
                    ip: ip,
                    username: peerUsername,
                    password: peerPassword,
                });
            }

            if (room && (hostCfg.authenticated || isPeerValid)) {
                return htmlInjector.injectHtml(views.room, res);
            } else {
                return htmlInjector.injectHtml(views.login, res);
            }
        }

        return res.redirect('/');
    });

    // join room by id
    app.get('/join/:roomId', async (req, res) => {
        //
        const { roomId } = checkXSS(req.params);

        if (!roomId) {
            log.warn('/join/:roomId empty', roomId);
            return res.redirect('/');
        }

        if (!Validator.isValidRoomName(roomId)) {
            log.warn('/join/:roomId invalid', roomId);
            return res.redirect('/');
        }

        const allowRoomAccess = isAllowedRoomAccess('/join/:roomId', req, getRequesterHostCfg(req), roomList, roomId);

        if (allowRoomAccess) {
            // 1. Protect room access with database check
            if (!OIDC.enabled && hostCfg.protected && hostCfg.users_from_db) {
                const roomExists = await roomExistsForUser(roomId);
                log.debug('/join/:roomId exists from API endpoint', roomExists);
                return roomExists
                    ? htmlInjector.injectHtml(views.room, res)
                    : res.redirect('/login?room=' + encodeRoom(roomId));
            }
            // 2. Protect room access with configuration check
            if (!OIDC.enabled && hostCfg.protected && !hostCfg.users_from_db) {
                const roomExists = hostCfg.users.some(
                    (user) => user.allowed_rooms && (user.allowed_rooms.includes(roomId) || roomList.has(roomId))
                );
                log.debug('/join/:roomId exists from config allowed rooms', roomExists);
                return roomExists ? htmlInjector.injectHtml(views.room, res) : res.redirect('/whoAreYou/' + roomId);
            }
            htmlInjector.injectHtml(views.room, res);
        } else {
            // Who are you? (waiting room)
            OIDC.enabled || hostCfg.protected ? res.redirect('/whoAreYou/' + roomId) : res.redirect('/');
        }
    });

    // not specified correctly the room id
    app.get('/join/\\*', (req, res) => {
        res.redirect('/');
    });

    // if not allow video/audio
    app.get('/permission', (req, res) => {
        res.sendFile(views.permission);
    });

    // privacy policy
    app.get('/privacy', (req, res) => {
        res.sendFile(views.privacy);
    });

    // RustDesk client setup page: needs remote control + a RustDesk server, and a room token unless downloadUrlPublic
    app.get('/remote-control/setup', (req, res) => {
        const remoteControl = config?.features?.remoteControl;
        const setup = remoteControl?.enabled ? resolveSetupConfig(remoteControl.server) : null;
        const allowed = setup && (remoteControl.downloadUrlPublic || isSetupTokenValid(jwtKeys.rcSetup, req.query.t));
        if (!allowed) return res.status(404).sendFile(views.notFound);
        res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
        res.type('html').send(renderSetupPage(setup, { appName: config?.app?.name }));
    });

    // Get stats endpoint
    app.get('/stats', (req, res) => {
        const stats = config?.features?.stats || defaultStats;
        // log.debug('Send stats', stats);
        res.send(stats);
    });

    // RTCStats client settings (needed before the browser wraps RTCPeerConnection)
    app.get('/rtcstats/config', (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json(rtcStats.getClientConfig());
    });

    // RTCStats viewer page (holds no data: dumps are listed/downloaded with the API key below)
    app.get('/rtcstats/viewer', OIDCAuth, (req, res) => {
        htmlInjector.injectHtml(views.rtcStatsViewer, res);
    });

    // Dumps contain participants' network/device data: require the REST API key (never the default one)
    function checkRtcStatsApiKey(req, res, next) {
        res.set('Cache-Control', 'no-store');
        if (!ServerApi.hasOwnSecret()) {
            return res.status(403).json({ error: 'Set a strong API_KEY_SECRET to use the RTCStats viewer' });
        }
        const authorization = req.headers['authorization'];
        if (typeof authorization !== 'string' || !safeCompareSecret(authorization, config.api.keySecret)) {
            log.debug('RTCStats viewer - Unauthorized', { ip: getIP(req) });
            return res.status(401).json({ error: 'Unauthorized' });
        }
        next();
    }

    app.get('/rtcstats/dumps', rtcStatsViewerLimiter, checkRtcStatsApiKey, async (req, res) => {
        try {
            res.json({ enabled: rtcStats.enabled, mode: rtcStats.config.mode, dumps: await rtcStats.listDumps() });
        } catch (err) {
            log.error('RTCStats list dumps error', err.message);
            res.status(500).json({ error: 'Unable to list dumps' });
        }
    });

    app.get('/rtcstats/dumps/:name', rtcStatsViewerLimiter, checkRtcStatsApiKey, async (req, res) => {
        const filePath = await rtcStats.resolveDumpPath(req.params.name);
        if (!filePath) return res.status(404).json({ error: 'Dump not found' });
        res.type('text/plain');
        res.download(filePath, RtcStats.dumpDownloadName(path.basename(filePath)), (err) => {
            if (err && !res.headersSent) res.status(500).json({ error: 'Unable to read dump' });
        });
    });

    app.delete('/rtcstats/dumps', rtcStatsViewerLimiter, checkRtcStatsApiKey, async (req, res) => {
        try {
            const result = await rtcStats.deleteAllDumps();
            log.info('RTCStats all dumps deleted', { ...result, ip: getIP(req) });
            res.json({ success: true, ...result });
        } catch (err) {
            log.error('RTCStats delete all dumps error', err.message);
            res.status(500).json({ error: 'Unable to delete dumps' });
        }
    });

    app.delete('/rtcstats/dumps/:name', rtcStatsViewerLimiter, checkRtcStatsApiKey, async (req, res) => {
        const result = await rtcStats.deleteDump(req.params.name);
        if (result === 'not_found') return res.status(404).json({ error: 'Dump not found' });
        if (result === 'active') return res.status(409).json({ error: 'Dump is still being recorded' });
        log.info('RTCStats dump deleted', { name: req.params.name, ip: getIP(req) });
        res.json({ success: true });
    });

    // handle who are you: Presenter or Guest
    app.get('/whoAreYou/:roomId', (req, res) => {
        htmlInjector.injectHtml(views.whoAreYou, res);
    });

    // handle login if user_auth enabled
    app.get('/login', (req, res) => {
        if (hostCfg.protected || hostCfg.user_auth) {
            return htmlInjector.injectHtml(views.login, res);
        }
        res.redirect('/');
    });

    // handle logged on host protected
    app.get('/logged', (req, res) => {
        const { room } = checkXSS(req.query);
        if (!OIDC.enabled && hostCfg.protected) {
            const ip = getIP(req);
            updateHostAuthenticatedFlag();
            if (allowedIP(ip)) {
                res.redirect(room ? getJoinRoomPath(room) : '/');
            } else {
                res.redirect(room ? '/login?room=' + encodeRoom(room) : '/login');
            }
        } else {
            res.redirect('/');
        }
    });

    // ####################################################
    // AXIOS
    // ####################################################

    // handle login on host protected
    app.post('/login', loginLimiter, async (req, res) => {
        const ip = getIP(req);
        log.debug(`Request login to host from: ${ip}`, req.body);

        const safeBody = checkXSS(req.body) || {};
        const { username, password } = safeBody;

        if (!username || !password) {
            log.warn('Login failed: missing username or password', req.body);
            return res.status(400).json({ message: 'Missing username or password' });
        }

        if (!Validator.isValidPassword(password)) {
            log.warn('Login failed: invalid password length', { ip });
            return res.status(400).json({ message: 'Invalid password' });
        }

        const isPeerValid = await isAuthPeer(username, password);
        const hostUser = getAuthPeer(username, password);
        const displayname = hostUser?.displayname || username;

        if (hostCfg.protected && isPeerValid) {
            const ip = getIP(req);
            hostCfg.authenticated = true;
            authHost.setAuthorizedIP(ip, true);
            log.debug('HOST LOGIN OK', {
                ip: ip,
                authorized: authHost.isAuthorizedIP(ip),
                authorizedIps: authHost.getAuthorizedIPs(),
            });

            const isPresenter = Boolean(
                hostCfg?.presenters?.join_first || hostCfg?.presenters?.list?.includes(username)
            );

            const token = encodeToken({ username: username, password: password, presenter: isPresenter });
            const allowedRooms = await getUserAllowedRooms(username, password);

            log.debug('login -------------->', { displayName: displayname });

            return res.status(200).json({ message: token, displayname: displayname, allowedRooms: allowedRooms });
        }

        if (isPeerValid) {
            log.debug('PEER LOGIN OK', { ip: ip, authorized: true });
            const isPresenter = hostCfg?.presenters?.list?.includes(username) || false;
            const token = encodeToken({ username: username, password: password, presenter: isPresenter });
            const allowedRooms = await getUserAllowedRooms(username, password);
            return res.status(200).json({ message: token, displayname: displayname, allowedRooms: allowedRooms });
        } else {
            return res.status(401).json({ message: 'unauthorized' });
        }
    });

    // ####################################################
    // RECORDING UTILITY
    // ####################################################

    function isValidRequest(req, fileName, roomId, durationMs = false, checkContentType = true) {
        const contentType = req.headers['content-type'];
        if (checkContentType && contentType !== 'application/octet-stream') {
            throw new Error('Invalid content type');
        }

        if (!fileName || sanitizeFilename(fileName) !== fileName || !Validator.isValidRecFileNameFormat(fileName)) {
            throw new Error('Invalid file name');
        }

        if (!roomList || typeof roomList.has !== 'function' || !roomList.has(roomId)) {
            throw new Error('Invalid room ID');
        }

        if (
            durationMs &&
            typeof durationMs !== 'undefined' &&
            (!Number.isFinite(Number(durationMs)) || Number(durationMs) <= 0)
        ) {
            throw new Error('Invalid durationMs');
        }
    }

    // Extract the recording upload token from an Authorization: Bearer header or query param
    function getRecUploadToken(req) {
        const auth = req.headers['authorization'] || '';
        if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
        if (typeof req.query.uploadToken === 'string') return req.query.uploadToken;
        return null;
    }

    // Authorize /recSync* requests: recording must be enabled and the caller must
    // present a valid, unexpired upload token issued for one recording file. The token
    // claims are stored on req and later matched against the requested file and room.
    function checkRecUploadToken(req, res, next) {
        if (!serverRecordingEnabled) {
            return res.status(403).json({ error: 'Recording disabled' });
        }
        try {
            const token = getRecUploadToken(req);
            if (!token) {
                return res.status(401).json({ error: 'Missing upload token' });
            }
            const decoded = jwt.verify(token, jwtKeys.recUpload, JWT_VERIFY_OPTIONS);
            if (
                !decoded ||
                decoded.scope !== 'rec-upload' ||
                !decoded.roomId ||
                !decoded.sessionId ||
                !decoded.fileName
            ) {
                return res.status(401).json({ error: 'Invalid upload token' });
            }
            req.recUpload = {
                roomId: String(decoded.roomId),
                sessionId: String(decoded.sessionId),
                fileName: String(decoded.fileName),
                peerUuid: decoded.peerUuid || null,
                authUser: decoded.authUser || null,
            };
            next();
        } catch (err) {
            log.warn('[recSync] Rejected upload with invalid token', { error: err.message });
            return res.status(401).json({ error: 'Invalid or expired upload token' });
        }
    }

    // The token only authorizes the exact file it was issued for, in the same room session,
    // while its uploader is not banned. Returns an error message or null when authorized.
    function getRecUploadDenial(req, fileName) {
        const { roomId, sessionId, fileName: tokenFileName, peerUuid, authUser } = req.recUpload || {};
        if (!tokenFileName || fileName !== tokenFileName) return 'Upload token file mismatch';
        const room = roomList.get(roomId);
        if (!room || room.getSessionId() !== sessionId) return 'Upload token session expired';
        if (room.isBanned(peerUuid, authUser)) return 'Upload token revoked';
        return null;
    }

    function deleteFile(filePath) {
        if (!fs.existsSync(filePath)) return false;

        try {
            fs.unlinkSync(filePath);
            log.info(`[Upload] File ${filePath} removed from local after S3 upload`);
        } catch (err) {
            log.error(`[Upload] Failed to delete local file ${filePath}`, err.message);
        }
    }

    // ####################################################
    // RECORDING HANDLERS
    // ####################################################

    // ####################################################
    // PURE SERVER-SIDE RECORDING
    // ####################################################

    function sendServerRecordingWebhook(event, data) {
        if (!webhook.enabled) return;
        axios
            .post(webhook.url, { event, data: { timestamp: log.getDateTime(false), ...data } }, { timeout: 5000 })
            .then((response) => log.debug(`${event} event tracked:`, response.data))
            .catch((error) => log.error(`Error tracking ${event} event:`, error.message));
    }

    function startRoomServerRecording(room, startedBy) {
        if (!serverSideRecordingEnabled || featurePolicy.isRecordingOff() || !room?.isServerRecordingEnabled()) {
            return null;
        }
        if (room.isServerRecordingActive()) return room.getServerRecordingState();
        if (!fs.existsSync(dir.rec)) fs.mkdirSync(dir.rec, { recursive: true });

        const room_id = room.id;
        const session_id = room.getSessionId();
        const state = room.startServerRecording({
            baseDir: dir.rec,
            startedBy,
            onComplete: (result) => handleServerRecordingComplete(room_id, session_id, result),
        });
        room.sendToAll('serverRecording', { ...state, action: 'start', peer_name: startedBy });
        sendServerRecordingWebhook('serverRecordingStarted', { room_id, session_id, started_by: startedBy });
        return state;
    }

    function stopRoomServerRecording(room, stoppedBy) {
        if (!room?.isServerRecordingActive()) return false;
        room.stopServerRecording({ reason: `stopped by ${stoppedBy}` }).catch((error) =>
            log.error('Server-side recording stop failed', { room_id: room.id, error: error.message })
        );
        room.sendToAll('serverRecording', { active: false, action: 'stop', peer_name: stoppedBy });
        return true;
    }

    async function handleServerRecordingComplete(room_id, session_id, result) {
        if (!result) return;

        const s3Keys = [];
        const shouldUploadToS3 = config?.integrations?.s3?.enabled && config?.media?.recording?.uploadToS3;
        if (shouldUploadToS3 && result.files?.length) {
            const bucket = config?.integrations?.s3?.bucket;
            let allUploaded = true;
            for (const filePath of result.files) {
                // Keeps the recording folder in the key: recordings/<room>/ServerRec_.../<file>
                const fileName = path.relative(dir.rec, filePath).split(path.sep).join('/');
                try {
                    const upload = await uploadToS3(filePath, fileName, room_id, bucket, s3Client);
                    if (upload?.key) s3Keys.push(upload.key);
                    else allUploaded = false;
                } catch (error) {
                    allUploaded = false;
                    log.error('Server-side recording S3 upload failed', { file: filePath, error: error.message });
                }
            }
            // Same as browser recordings: the local copy is removed once safely stored on S3
            if (allUploaded && result.dir) {
                try {
                    fs.rmSync(result.dir, { recursive: true, force: true });
                } catch (error) {
                    log.error('Server-side recording local cleanup failed', { dir: result.dir, error: error.message });
                }
            }
        }

        sendServerRecordingWebhook('serverRecordingCompleted', {
            room_id,
            session_id,
            status: result.status,
            folder: result.folder,
            files: (result.files || []).map((filePath) => path.relative(dir.rec, filePath).split(path.sep).join('/')),
            s3_keys: s3Keys,
            manifest: result.manifest,
        });
    }
    async function uploadToS3(filePath, fileName, roomId, bucket, s3Client) {
        if (!fs.existsSync(filePath)) return false;

        return withFileLock(filePath, async () => {
            const fileStream = fs.createReadStream(filePath);
            const key = `recordings/${roomId}/${fileName}`;

            const mimeType = mime.lookup(fileName) || 'application/octet-stream';

            log.debug(`[Upload] Uploading ${fileName}`, { bucket: bucket, key: key, mimeType: mimeType });

            const upload = new Upload({
                client: s3Client,
                params: {
                    Bucket: bucket,
                    Key: key,
                    Body: fileStream,
                    ContentType: mimeType,
                    Metadata: {
                        'room-id': roomId,
                        'file-name': fileName,
                    },
                },
            });

            await upload.done();

            return { success: true, fileName, key };
        });
    }

    async function saveLocally(filePath, req, recMaxFileSize) {
        return withFileLock(filePath, () => {
            return new Promise((resolve, reject) => {
                const writeStream = fs.createWriteStream(filePath, { flags: 'a' });
                let receivedBytes = 0;

                req.on('data', (chunk) => {
                    receivedBytes += chunk.length;
                    if (receivedBytes > recMaxFileSize) {
                        req.destroy();
                        writeStream.destroy();
                        return reject(new Error('File size exceeds limit'));
                    }
                });

                req.pipe(writeStream);

                writeStream.on('finish', () => resolve({ status: 'file_saved_locally', path: filePath }));
                writeStream.on('error', reject);
            });
        });
    }

    // ####################################################
    // RECORDING ROUTE HANDLER
    // ####################################################

    app.post('/recSync', recSyncLimiter, checkRecUploadToken, async (req, res) => {
        if (!fs.existsSync(dir.rec)) {
            fs.mkdirSync(dir.rec, { recursive: true });
        }

        try {
            const start = Date.now();

            const { fileName } = checkXSS(req.query);

            const denial = getRecUploadDenial(req, fileName);
            if (denial) {
                log.warn('[recSync] Rejected upload', { fileName, reason: denial });
                return res.status(403).json({ error: denial });
            }

            const roomId = req.recUpload.roomId;

            isValidRequest(req, fileName, roomId);

            const filePath = path.resolve(dir.rec, fileName);
            const passThrough = new PassThrough();

            let totalBytes = 0;

            passThrough.on('data', (chunk) => {
                totalBytes += chunk.length;
            });

            req.pipe(passThrough);

            const localStream = passThrough.pipe(new PassThrough());

            await saveLocally(filePath, localStream, recMaxFileSize);

            const duration = ((Date.now() - start) / 1000).toFixed(2);
            const sizeMB = (totalBytes / 1024 / 1024).toFixed(2);

            log.info(`[Upload] Saved ${fileName} (${sizeMB} MB) in ${duration}s`);

            return res.status(200).json({ status: 'upload_complete', fileName });
        } catch (error) {
            log.error('Upload error:', error.message);

            if (error.message.includes('exceeds limit')) {
                res.status(413).json({ error: 'File too large' });
            } else if (['Invalid content type', 'Invalid file name', 'Invalid room ID'].includes(error.message)) {
                res.status(400).json({ error: error.message });
            } else if (error.message.includes('already in progress')) {
                res.status(429).json({ error: 'Upload already in progress' });
            } else {
                res.status(500).json({ error: 'Internal Server Error' });
            }
        }
    });

    app.post('/recSyncFixWebm', recSyncLimiter, checkRecUploadToken, async (req, res) => {
        try {
            const { fileName, durationMs } = checkXSS(req.query);

            const denial = getRecUploadDenial(req, fileName);
            if (denial) {
                return res.status(403).json({ message: denial });
            }

            const roomId = req.recUpload.roomId;

            isValidRequest(req, fileName, roomId, durationMs, false);

            const filePath = path.resolve(dir.rec, fileName);

            if (!fs.existsSync(filePath)) {
                return res.status(404).json({ message: 'File not found' });
            }

            if (durationMs && fs.existsSync(filePath)) {
                try {
                    fixDurationOrRemux(filePath, Number(durationMs));
                } catch (e) {
                    console.warn('Finalize fix skipped:', e?.message || e);
                }
            }

            return res.status(200).json({ message: 'OK' });
        } catch (err) {
            console.error('recSyncFixWebm error', err);
            return res.status(500).json({ message: 'Internal error' });
        }
    });

    app.post('/recSyncFinalize', recSyncLimiter, checkRecUploadToken, async (req, res) => {
        try {
            const shouldUploadToS3 = config?.integrations?.s3?.enabled && config?.media?.recording?.uploadToS3;
            if (!shouldUploadToS3 || !serverRecordingEnabled) {
                return res.status(403).json({ error: 'Recording disabled' });
            }
            const start = Date.now();

            const { fileName, durationMs } = checkXSS(req.query);

            const denial = getRecUploadDenial(req, fileName);
            if (denial) {
                return res.status(403).json({ error: denial });
            }

            const roomId = req.recUpload.roomId;

            isValidRequest(req, fileName, roomId, durationMs, false);

            const filePath = path.resolve(dir.rec, fileName);

            if (!fs.existsSync(filePath)) {
                return res.status(500).json({ error: 'Rec Finalization failed file not exists' });
            }

            if (durationMs && fs.existsSync(filePath)) {
                try {
                    fixDurationOrRemux(filePath, Number(durationMs));
                } catch (e) {
                    log.warn('Finalize fix skipped:', e?.message || e);
                }
            }

            const bucket = config?.integrations?.s3?.bucket;
            const s3 = await uploadToS3(filePath, fileName, roomId, bucket, s3Client);

            const duration = ((Date.now() - start) / 1000).toFixed(2);

            log.info(`[Rec Finalization] done ${fileName} in ${duration}s`, { ...s3 });

            deleteFile(filePath); // Delete local file after successful upload

            return res.status(200).json({ status: 's3_upload_complete', ...s3 });
        } catch (error) {
            log.error('Rec Finalization error', error.message);
            return res.status(500).json({ error: 'Rec Finalization failed' });
        }
    });

    // ###############################################################
    // INCOMING STREAM (getUserMedia || getDisplayMedia) TO RTMP
    // ###############################################################

    function checkRTMPApiSecret(req, res, next) {
        const authHeader = req.headers.authorization || '';

        // Preferred path: per-session token issued on join to the peer that opened /rtmp.
        if (authHeader.startsWith('Bearer ')) {
            try {
                const decoded = jwt.verify(authHeader.slice(7).trim(), jwtKeys.rtmp, JWT_VERIFY_OPTIONS);
                if (decoded && decoded.scope === 'rtmp-stream' && decoded.roomId) {
                    req.rtmpRoomId = String(decoded.roomId);
                    return next();
                }
            } catch (err) {
                log.warn('RTMP stream token rejected', { error: err.message });
            }
            return res.status(401).send('Unauthorized');
        }

        // Fallback for external/programmatic callers using the server-wide secret.
        const expectedApiSecret = (rtmpCfg && rtmpCfg.apiSecret) || '';

        // Fail closed: an unset or shipped-default secret is a public credential, not an authorization.
        if (!expectedApiSecret || RTMP_LEGACY_DEFAULT_API_SECRETS.includes(expectedApiSecret)) {
            log.warn('RTMP apiSecret not configured, rejecting request. Set a strong RTMP_API_SECRET');
            return res.status(401).send('Unauthorized');
        }

        if (!authHeader || !safeCompareSecret(authHeader, expectedApiSecret)) {
            log.warn('RTMP apiSecret Unauthorized');
            return res.status(401).send('Unauthorized');
        }
        next();
    }

    function checkMaxStreams(req, res, next) {
        const maxStreams = (rtmpCfg && rtmpCfg.maxStreams) || 1;
        const activeStreams = getRtmpTotalActiveStreamsCount();
        if (activeStreams >= maxStreams) {
            log.warn('Maximum number of RTMP streams reached', { activeStreams, maxStreams });
            return res.status(429).send('Maximum number of streams reached, please try later!');
        }
        next();
    }

    // A token-authorized caller may only feed/stop streams started by its own room.
    function isRtmpStreamOwner(req, stream) {
        if (!req.rtmpRoomId) return true; // server-wide apiSecret caller
        return stream.ownerRoomId === req.rtmpRoomId;
    }

    app.get('/activeStreams', checkRTMPApiSecret, (req, res) => {
        const total = getRtmpTotalActiveStreamsCount();
        log.info('Active Streams', { total });
        res.json({ total });
    });

    app.get('/rtmpEnabled', (req, res) => {
        log.debug('RTMP enabled', rtmpEnabled);
        res.json({ enabled: rtmpEnabled });
    });

    app.post('/initRTMP', checkRTMPApiSecret, checkMaxStreams, (req, res) => {
        if (!rtmpCfg || !rtmpCfg.enabled) {
            return res.status(400).send('RTMP server is not enabled or missing the config');
        }

        const customRtmpUrl = req.body?.customRtmpUrl || null;

        let rtmp;
        let rtmpStreamKey;

        if (customRtmpUrl && rtmpCfg.allowCustomUrl) {
            try {
                const parsed = new URL(customRtmpUrl);
                if (!['rtmp:', 'rtmps:'].includes(parsed.protocol)) {
                    return res.status(400).send('Invalid RTMP URL scheme. Only rtmp:// and rtmps:// are allowed');
                }
            } catch (err) {
                return res.status(400).send('Invalid custom RTMP URL');
            }
            rtmp = customRtmpUrl;
            rtmpStreamKey = uuidv4();
            log.info('initRTMP using custom RTMP URL', { rtmp });
        } else {
            const domainName = config?.integrations?.ngrok?.enabled
                ? 'localhost'
                : req.headers.host?.split(':')[0] || 'localhost';

            const rtmpUseNodeMediaServer = rtmpCfg.useNodeMediaServer ?? true;
            const rtmpServer = rtmpCfg.server != '' ? rtmpCfg.server : false;
            const rtmpServerAppName = rtmpCfg.appName != '' ? rtmpCfg.appName : 'live';
            rtmpStreamKey = rtmpCfg.streamKey != '' ? rtmpCfg.streamKey : uuidv4();
            const rtmpServerSecret = rtmpCfg.secret != '' ? rtmpCfg.secret : false;
            const expirationHours = rtmpCfg.expirationHours || 4;
            const rtmpServerURL = rtmpServer ? rtmpServer : `rtmp://${domainName}:1935`;
            const rtmpServerPath = '/' + rtmpServerAppName + '/' + rtmpStreamKey;

            rtmp = rtmpUseNodeMediaServer
                ? generateRTMPUrl(rtmpServerURL, rtmpServerPath, rtmpServerSecret, expirationHours)
                : rtmpServerURL + rtmpServerPath;

            log.info('initRTMP', {
                headers: req.headers,
                rtmpUseNodeMediaServer: rtmpUseNodeMediaServer,
                rtmpServer,
                rtmpServerSecret,
                rtmpServerURL,
                rtmpServerPath,
                expirationHours,
                rtmpStreamKey,
                rtmp,
            });
        }

        const stream = new RtmpStreamer(rtmp, rtmpStreamKey, {
            quality: req.body?.quality,
            hasAudio: req.body?.hasAudio !== false,
        });
        stream.lastActivity = Date.now();
        stream.ownerRoomId = req.rtmpRoomId || null;
        streams[rtmpStreamKey] = stream;

        log.info('Active RTMP Streams', { total: getRtmpTotalActiveStreamsCount() });

        const { quality, width, height, fps, videoBitrate, audioBitrate } = stream.settings;
        return res.json({
            rtmp,
            rtmpStreamKey,
            video: { quality, width, height, fps, videoBitrate, audioBitrate },
        });
    });

    app.post('/streamRTMP', checkRTMPApiSecret, (req, res) => {
        if (!rtmpCfg || !rtmpCfg.enabled) {
            return res.status(400).send('RTMP server is not enabled');
        }
        if (!req.body || req.body.length === 0) {
            return res.status(400).send('Invalid video data');
        }

        const rtmpStreamKey = req.query.key;
        const stream = streams[rtmpStreamKey];

        if (!stream || !stream.isRunning()) {
            delete streams[rtmpStreamKey];
            log.debug('Stream not found', { rtmpStreamKey, streams: Object.keys(streams).length });
            return res.status(404).send('FFmpeg Stream not found');
        }

        if (!isRtmpStreamOwner(req, stream)) {
            return res.status(403).send('Forbidden');
        }

        log.debug('Received video data', {
            // data: req.body.slice(0, 20).toString('hex'),
            key: rtmpStreamKey,
            size: bytesToSize(req.headers['content-length']),
        });

        stream.lastActivity = Date.now();
        stream.write(Buffer.from(req.body));
        res.sendStatus(200);
    });

    app.post('/stopRTMP', checkRTMPApiSecret, (req, res) => {
        if (!rtmpCfg || !rtmpCfg.enabled) {
            return res.status(400).send('RTMP server is not enabled');
        }

        const rtmpStreamKey = req.query.key;
        const stream = streams[rtmpStreamKey];

        if (stream) {
            if (!isRtmpStreamOwner(req, stream)) {
                return res.status(403).send('Forbidden');
            }
            stream.end();
            delete streams[rtmpStreamKey];
            log.debug('Active RTMP Streams', { total: getRtmpTotalActiveStreamsCount() });
        }

        res.sendStatus(200);
    });

    // Cleanup orphaned RTMP streams that haven't received data
    setInterval(() => {
        const now = Date.now();
        for (const [key, stream] of Object.entries(streams)) {
            if (!stream.isRunning() || (stream.lastActivity && now - stream.lastActivity > STREAM_TIMEOUT_MS)) {
                log.debug('Cleaning up orphaned RTMP stream', key);
                stream.end();
                delete streams[key];
                log.debug('Active RTMP Streams', { total: getRtmpTotalActiveStreamsCount() });
            }
        }
    }, STREAM_TIMEOUT_MS);

    // Join roomId redirect to /join/roomId (or /join/?room=roomId)
    app.get('/:roomId', (req, res) => {
        const { roomId } = checkXSS(req.params);

        if (!Validator.isValidRoomName(roomId)) {
            log.warn('/:roomId not valid', roomId);
            return res.redirect('/');
        }

        // req.params is decoded: re-encode so # ? / % in the name survive the redirect
        const joinPath = getJoinRoomPath(roomId);
        log.debug(`Detected roomId --> redirect to ${joinPath}`);
        res.redirect(joinPath);
    });

    // ####################################################
    // REST API
    // ####################################################

    // Room requests of the REST API, also served to the other cluster nodes
    const roomHandlers = {
        getMeeting: ({ room }) => new ServerApi().getMeeting(roomList, room),
        removePeer: ({ room, peerId, message }) =>
            new ServerApi().removePeer(roomList, room, peerId, message, { io, whipServer, log }),
        peerAction: ({ room, peerId, action }) => new ServerApi().peerAction(roomList, room, peerId, action),
    };

    app.get(restApi.basePath + '/stats', async (req, res) => {
        try {
            // Check if endpoint allowed
            if (restApi.allowed && !restApi.allowed.stats) {
                return res.status(403).json({
                    success: false,
                    error: 'This endpoint has been disabled. Please contact the administrator for further information.',
                });
            }
            // check if user was authorized for the api call
            const { host, authorization } = req.headers;
            const api = new ServerApi(host, authorization);

            if (!api.isAuthorized()) {
                log.debug('MiroTalk get meetings - Unauthorized', {
                    header: req.headers,
                    body: req.body,
                });
                return res.status(403).json({ error: api.getUnauthorizedError() });
            }

            const stats = api.getStats(roomList);

            // Cluster: add the rooms hosted by the other nodes
            for (const remoteRoom of await scaling.getRemoteRooms()) {
                stats.totalRooms += 1;
                stats.totalUsers += remoteRoom.peers || 0;
            }

            const { timestamp, totalRooms, totalUsers } = stats;

            res.json({
                success: true,
                timestamp,
                totalRooms,
                totalUsers,
            });

            // log.debug the output if all done
            log.debug('MiroTalk get stats - Authorized', {
                header: req.headers,
                body: req.body,
                timestamp,
                totalRooms,
                totalUsers,
            });
        } catch (error) {
            console.error('Error fetching stats', error);
            res.status(500).json({ success: false, error: 'Failed to retrieve stats.' });
        }
    });

    // request meetings list
    app.get(restApi.basePath + '/meetings', async (req, res) => {
        // Check if endpoint allowed
        if (restApi.allowed && !restApi.allowed.meetings) {
            return res.status(403).json({
                error: 'This endpoint has been disabled. Please contact the administrator for further information.',
            });
        }
        // check if user was authorized for the api call
        const { host, authorization } = req.headers;
        const api = new ServerApi(host, authorization);
        if (!api.isAuthorized()) {
            log.debug('MiroTalk get meetings - Unauthorized', {
                header: req.headers,
                body: req.body,
            });
            return res.status(403).json({ error: api.getUnauthorizedError() });
        }
        // Get meetings (cluster: plus the meetings hosted by the other nodes)
        const meetings = api.getMeetings(roomList);
        for (const { result } of await scaling.requestAll('getMeetings')) {
            if (Array.isArray(result)) meetings.push(...result);
        }
        res.json({ meetings: meetings });
        // log.debug the output if all done
        log.debug('MiroTalk get meetings - Authorized', {
            header: req.headers,
            body: req.body,
            meetings: meetings,
        });
    });

    // request meeting room endpoint
    app.post(restApi.basePath + '/meeting', (req, res) => {
        // Check if endpoint allowed
        if (restApi.allowed && !restApi.allowed.meeting) {
            return res.status(403).json({
                error: 'This endpoint has been disabled. Please contact the administrator for further information.',
            });
        }
        // check if user was authorized for the api call
        const { host, authorization } = req.headers;
        const api = new ServerApi(host, authorization);
        if (!api.isAuthorized()) {
            log.debug('MiroTalk get meeting - Unauthorized', {
                header: req.headers,
                body: req.body,
            });
            return res.status(403).json({ error: api.getUnauthorizedError() });
        }
        // setup meeting URL
        const meetingURL = api.getMeetingURL();
        res.json({ meeting: meetingURL });
        // log.debug the output if all done
        log.debug('MiroTalk get meeting - Authorized', {
            header: req.headers,
            body: req.body,
            meeting: meetingURL,
        });
    });

    // request join room endpoint
    app.post(restApi.basePath + '/join', (req, res) => {
        // Check if endpoint allowed
        if (restApi.allowed && !restApi.allowed.join) {
            return res.status(403).json({
                error: 'This endpoint has been disabled. Please contact the administrator for further information.',
            });
        }
        // check if user was authorized for the api call
        const { host, authorization } = req.headers;
        const api = new ServerApi(host, authorization);
        if (!api.isAuthorized()) {
            log.debug('MiroTalk get join - Unauthorized', {
                header: req.headers,
                body: req.body,
            });
            return res.status(403).json({ error: api.getUnauthorizedError() });
        }
        const { error } = api.checkPermissions(req.body?.token);
        if (error) return res.status(400).json({ error });
        // setup Join URL
        const joinURL = api.getJoinURL(req.body);
        res.json({ join: joinURL });
        // log.debug the output if all done
        log.debug('MiroTalk get join - Authorized', {
            header: req.headers,
            body: req.body,
            join: joinURL,
        });
    });

    // request token endpoint
    app.post(restApi.basePath + '/token', (req, res) => {
        // Check if endpoint allowed
        if (restApi.allowed && !restApi.allowed.token) {
            return res.status(403).json({
                error: 'This endpoint has been disabled. Please contact the administrator for further information.',
            });
        }
        // check if user was authorized for the api call
        const { host, authorization } = req.headers;
        const api = new ServerApi(host, authorization);
        if (!api.isAuthorized()) {
            log.debug('MiroTalk get token - Unauthorized', {
                header: req.headers,
                body: req.body,
            });
            return res.status(403).json({ error: api.getUnauthorizedError() });
        }
        const { error } = api.checkPermissions(req.body);
        if (error) return res.status(400).json({ error });
        // Get Token
        const token = api.getToken(req.body);
        res.json({ token: token });
        // log.debug the output if all done
        log.debug('MiroTalk get token - Authorized', {
            header: req.headers,
            body: req.body,
            token: token,
        });
    });

    // request WHIP ingest endpoint + per-room Bearer token
    app.post(restApi.basePath + '/whip', async (req, res) => {
        // Check if endpoint allowed
        if (restApi.allowed && !restApi.allowed.whip) {
            return res.status(403).json({
                error: 'This endpoint has been disabled. Please contact the administrator for further information.',
            });
        }
        // check if user was authorized for the api call
        const { host, authorization } = req.headers;
        const api = new ServerApi(host, authorization);
        if (!api.isAuthorized()) {
            log.debug('MiroTalk get whip - Unauthorized', {
                header: req.headers,
                body: req.body,
            });
            return res.status(403).json({ error: api.getUnauthorizedError() });
        }
        if (!whipServer.enabled) {
            return res.status(404).json({ error: 'WHIP is not enabled on this server' });
        }
        const { room, name, expire } = req.body || {};
        if (!Validator.isValidRoomName(room)) {
            return res.status(400).json({ error: 'Invalid room name' });
        }
        try {
            const token = whipServer.createToken({ roomId: room, name, expire });
            // Cluster: publish straight to the node hosting the room (WHIP clients may drop auth on redirects)
            const nodeUrl = roomList.has(room) ? null : await scaling.getRoomNodeUrl(room);
            const whip = nodeUrl
                ? `${nodeUrl}/whip/${encodeURIComponent(room)}`
                : `https://${host}/whip/${encodeURIComponent(room)}`;
            res.json({ whip, token });
            log.debug('MiroTalk get whip - Authorized', { room, whip });
        } catch (error) {
            log.warn('MiroTalk get whip - Failed', error.message);
            res.status(400).json({ error: 'Invalid WHIP token request' });
        }
    });

    // request end meeting room endpoint
    app.delete(restApi.basePath + '/meeting/:room', async (req, res) => {
        try {
            // Check if endpoint allowed
            if (restApi.allowed && !restApi.allowed.meetingEnd) {
                return res.status(403).json({
                    success: false,
                    error: 'This endpoint has been disabled. Please contact the administrator for further information.',
                });
            }
            // check if user was authorized for the api call
            const { host, authorization } = req.headers;
            const api = new ServerApi(host, authorization);
            if (!api.isAuthorized()) {
                log.debug('MiroTalk end meeting - Unauthorized', {
                    header: req.headers,
                    body: req.body,
                });
                return res.status(403).json({ error: api.getUnauthorizedError() });
            }
            // End the meeting
            const { room } = req.params;
            const { redirect, message } = req.body || {};
            let result = api.endMeeting(roomList, room, redirect, message);
            // Cluster: the meeting may be hosted by another node
            if (!result.success) {
                const remote = await scaling.requestRoomOwner(room, 'endMeeting', { room, redirect, message });
                if (remote?.result) result = remote.result;
            }
            const status = result.success ? 200 : 404;
            res.status(status).json(result);
            // log.debug the output if all done
            log.debug('MiroTalk end meeting - Authorized', {
                header: req.headers,
                room: room,
                result: result,
            });
        } catch (error) {
            console.error('Error ending meeting', error);
            res.status(500).json({ success: false, error: 'Failed to end meeting.' });
        }
    });

    // request meeting details endpoint
    app.get(restApi.basePath + '/meeting/:room', (req, res) =>
        handleRoomRequest(req, res, {
            allowed: 'meetings',
            type: 'getMeeting',
            payload: { room: req.params.room },
        })
    );

    // request remove participant endpoint
    app.delete(restApi.basePath + '/meeting/:room/peer/:peerId', (req, res) =>
        handleRoomRequest(req, res, {
            allowed: 'meetingPeers',
            type: 'removePeer',
            payload: { room: req.params.room, peerId: req.params.peerId, message: req.body?.message },
        })
    );

    // request participant action endpoint
    app.post(restApi.basePath + '/meeting/:room/peer/:peerId/action', (req, res) =>
        handleRoomRequest(req, res, {
            allowed: 'meetingPeers',
            type: 'peerAction',
            payload: { room: req.params.room, peerId: req.params.peerId, action: req.body?.action },
        })
    );

    async function handleRoomRequest(req, res, { allowed, type, payload }) {
        try {
            if (restApi.allowed && !restApi.allowed[allowed]) {
                return res.status(403).json({
                    success: false,
                    error: 'This endpoint has been disabled. Please contact the administrator for further information.',
                });
            }
            const { host, authorization } = req.headers;
            const api = new ServerApi(host, authorization);
            if (!api.isAuthorized()) {
                log.debug(`MiroTalk ${type} - Unauthorized`, { header: req.headers, body: req.body });
                return res.status(403).json({ error: api.getUnauthorizedError() });
            }
            let result = roomHandlers[type](payload);
            // Cluster: the meeting may be hosted by another node
            if (!roomList.has(payload.room)) {
                const remote = await scaling.requestRoomOwner(payload.room, type, payload);
                if (remote?.result) result = remote.result;
            }
            const { status = 200, ...body } = result;
            res.status(status).json(body);
            log.debug(`MiroTalk ${type} - Authorized`, { header: req.headers, payload, result: body });
        } catch (error) {
            log.error(`MiroTalk ${type} failed`, error);
            res.status(500).json({ success: false, error: 'Request failed.' });
        }
    }

    // ####################################################
    // SLACK API
    // ####################################################

    app.post('/slack', (req, res) => {
        if (!slackEnabled) return res.end('`Under maintenance` - Please check back soon.');

        if (restApi.allowed && !restApi.allowed.slack) {
            return res.end(
                '`This endpoint has been disabled`. Please contact the administrator for further information.'
            );
        }

        log.debug('Slack', req.headers);

        if (!slackSigningSecret) return res.end('`Slack Signing Secret is empty!`');

        const slackSignature = req.headers['x-slack-signature'];
        const timeStamp = req.headers['x-slack-request-timestamp'];
        const time = Math.floor(new Date().getTime() / 1000);

        if (Math.abs(time - timeStamp) > 300) return res.end('`Wrong timestamp` - Ignore this request.');

        // Slack always sends URL-encoded bodies, anything else has no raw body to verify
        if (!req.rawBody) return res.end('`Wrong signature` - Verification failed!');

        const mySignature =
            'v0=' +
            nodeCrypto
                .createHmac('sha256', slackSigningSecret)
                .update('v0:' + timeStamp + ':')
                .update(req.rawBody)
                .digest('hex');

        if (slackSignature && safeCompareSecret(slackSignature, mySignature)) {
            const host = req.headers.host;
            const api = new ServerApi(host);
            const meetingURL = api.getMeetingURL();
            log.debug('Slack', { meeting: meetingURL });
            return res.end(meetingURL);
        }
        return res.end('`Wrong signature` - Verification failed!');
    });

    // ####################################################
    // AUTHORIZED API IF ALLOWED
    // ####################################################

    // request active rooms endpoint
    app.get(restApi.basePath + '/activeRooms', activeRoomsLimiter, async (req, res) => {
        // Check if endpoint allowed
        if (!config.ui?.rooms?.showActive) {
            return res.status(403).json({
                error: 'This endpoint has been disabled. Please contact the administrator for further information.',
            });
        }
        // Public endpoint gated only by config.ui.rooms.showActive: when enabled it
        // intentionally returns the active rooms list without authorization so the
        // event-zone dashboard (/activeRooms) can display it.
        const { host } = req.headers;
        const api = new ServerApi(host);

        // Get active rooms (cluster: plus the rooms hosted by the other nodes, joined through this host)
        const activeRooms = api.getActiveRooms(roomList);
        for (const remoteRoom of await scaling.getRemoteRooms()) {
            activeRooms.push({
                id: remoteRoom.id,
                ...(remoteRoom.name ? { name: remoteRoom.name } : {}),
                peers: remoteRoom.peers,
                join: 'https://' + host + getJoinRoomPath(remoteRoom.id),
            });
        }
        res.json({ activeRooms: activeRooms });

        // log.debug the output if all done
        log.debug('MiroTalk get active rooms - Authorized', {
            header: req.headers,
            body: req.body,
            activeRooms: activeRooms,
        });
    });

    // not match any of page before, so 404 not found
    app.use((req, res) => {
        res.sendFile(views.notFound);
    });

    // Global error handler for URIError and other errors
    app.use((err, req, res, next) => {
        if (err instanceof URIError) {
            log.warn('Malformed URI detected', {
                url: req.url,
                ip: getIP(req),
                error: err.message,
            });
            return res.status(400).send({ status: 400, message: 'Invalid URL encoding' });
        }
        // Handle other errors
        log.error('Unhandled error', {
            url: req.url,
            error: err.message,
            stack: err.stack,
        });
        res.status(500).send({ status: 500, message: 'Internal server error' });
    });

    // ####################################################
    // SERVER CONFIG
    // ####################################################

    function getServerConfig(tunnel = false) {
        const safeConfig = {
            // Network & Connectivity
            network: {
                server_listen: host,
                server_tunnel: tunnel,
                trust_proxy: trustProxy,
                sfu: {
                    announcedIP: announcedAddress,
                    listenIP: IP,
                    numWorker: config.mediasoup?.numWorkers,
                    rtcMinPort: config.mediasoup?.worker?.rtcMinPort,
                    rtcMaxPort: config.mediasoup?.worker?.rtcMaxPort,
                },
                ngrok_enabled: config.ngrok?.enabled ? config.ngrok : false,
            },

            // Security & Authentication
            security: {
                cors: corsOptions,
                embed: {
                    allowedOrigins: embedAllowedOrigins.length ? embedAllowedOrigins : 'any',
                    csp: embedCsp ? embedCsp.csp : 'not set (embedding allowed from any origin)',
                },
                jwtCfg: jwtCfg,
                host: hostCfg?.protected || hostCfg?.user_auth ? hostCfg : { presenters: hostCfg.presenters },
                ip_lookup: config.integrations?.IPLookup?.enabled ? config.integrations.IPLookup : false,
                oidc: OIDC?.enabled ? OIDC : false,
                middleware: {
                    IpWhitelist: config?.security?.middleware?.IpWhitelist?.enabled
                        ? config.security.middleware.IpWhitelist
                        : false,
                    //...
                },
            },

            // API & Services
            api: {
                rest_api: restApi,
                webhook: webhook.enabled ? webhook : false,
            },

            // Media Configuration
            media: {
                mediasoup: {
                    listenInfos: config.mediasoup?.webRtcTransport?.listenInfos,
                    worker_bin: mediasoup?.workerBin,
                },
                rtmp: rtmpCfg?.enabled ? rtmpCfg : false,
                videoAI: config.integrations?.videoAI?.enabled
                    ? {
                          enabled: true,
                          defaultProvider: config.integrations.videoAI.defaultProvider || 'liveavatar',
                          sessionTimeLimit: config.integrations.videoAI.sessionTimeLimit || 0,
                          providers: {
                              liveavatar: !!config.integrations.videoAI.liveavatar?.enabled,
                              anam: !!config.integrations.videoAI.anam?.enabled,
                          },
                      }
                    : false,
                server_recording: config?.media?.recording?.enabled ? config.media.recording : false,
                server_side_recording: serverSideRecordingEnabled ? serverSideRecordingCfg : false,
            },

            // Communication Integrations
            integrations: {
                discord: config.integrations?.discord?.enabled ? config.integrations.discord : false,
                mattermost: config.integrations?.mattermost?.enabled ? config.integrations.mattermost : false,
                slack: slackEnabled ? config.integrations?.slack : false,
                chatGPT: config.integrations?.chatGPT?.enabled ? config.integrations.chatGPT : false,
                deepSeek: config.integrations?.deepSeek?.enabled ? config.integrations.deepSeek : false,
                gifSearch: gifSearchClientConfig
                    ? { provider: 'klipy', contentFilter: gifSearchClientConfig.contentFilter }
                    : false,
                email_alerts: config?.integrations?.email?.alert ? config.integrations.email : false,
            },

            // UI & Branding
            ui: {
                brand: config.ui?.brand,
                buttons: config.ui?.buttons,
            },

            // Monitoring & Analytics
            monitoring: {
                sentry: sentryEnabled ? config.integrations?.sentry : false,
                rtcstats: rtcStats.enabled ? rtcStats.describe() : false,
                stats: config.features?.stats?.enabled ? config.features.stats : false,
                system_info: config.system?.info,
            },

            // Features & Functionality
            features: {
                survey: config.features?.survey?.enabled ? config.features.survey : false,
                redirect: config.features?.redirect?.enabled ? config.features.redirect : false,
            },

            // Global Moderation & Management
            moderation: {
                room: {
                    maxParticipants: config?.moderation?.room?.maxParticipants || 1000,
                    lobby: config?.moderation?.room?.lobby || false,
                },
                policy: featurePolicy.values,
            },

            // Version Information
            versions: {
                app: packageJson?.version,
                node: process.versions.node,
                server_version: mediasoup?.version,
                client_version: mediasoupClient?.version,
            },
        };

        return safeConfig;
    }

    // ####################################################
    // NGROK
    // ####################################################

    async function ngrokStart() {
        try {
            await ngrok.authtoken(config?.integrations?.ngrok?.authToken);
            const listener = await ngrok.forward({ addr: config?.server?.listen?.port });
            const tunnelUrl = listener.url();
            log.info('Server config', getServerConfig(tunnelUrl));
        } catch (err) {
            log.warn('Ngrok Start error', err);
            await ngrok.kill();
            process.exit(1);
        }
    }

    // ####################################################
    // HANDLE SERVER CLIENT ERRORS
    // ####################################################

    server.on('clientError', (err, socket) => {
        if (socket.writable) {
            socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
        }
        socket.destroy();
        log.warn('Client connection error', { error: err.message, code: err.code });
    });

    // ####################################################
    // START SERVER
    // ####################################################

    function startServer() {
        server.listen(config?.server?.listen?.port || 3010, () => {
            log.log(
                `%c
    
        ███████╗██╗ ██████╗ ███╗   ██╗      ███████╗███████╗██████╗ ██╗   ██╗███████╗██████╗ 
        ██╔════╝██║██╔════╝ ████╗  ██║      ██╔════╝██╔════╝██╔══██╗██║   ██║██╔════╝██╔══██╗
        ███████╗██║██║  ███╗██╔██╗ ██║█████╗███████╗█████╗  ██████╔╝██║   ██║█████╗  ██████╔╝
        ╚════██║██║██║   ██║██║╚██╗██║╚════╝╚════██║██╔══╝  ██╔══██╗╚██╗ ██╔╝██╔══╝  ██╔══██╗
        ███████║██║╚██████╔╝██║ ╚████║      ███████║███████╗██║  ██║ ╚████╔╝ ███████╗██║  ██║
        ╚══════╝╚═╝ ╚═════╝ ╚═╝  ╚═══╝      ╚══════╝╚══════╝╚═╝  ╚═╝  ╚═══╝  ╚══════╝╚═╝  ╚═╝ started...
    
        `,
                'font-family:monospace'
            );

            if (config?.integrations?.ngrok?.enabled && config?.integrations?.ngrok?.authToken !== '') {
                return ngrokStart();
            }
            log.info('Server config', getServerConfig());

            // Warn if secrets are missing or still the published defaults
            if (!ServerApi.hasOwnSecret()) {
                log.warn(
                    'WARNING: API_KEY_SECRET is unset or set to the default value. REST API requests will be rejected until you set your own (e.g. "openssl rand -hex 32")'
                );
            }
            if (rtmpEnabled) {
                const rtmpApiSecret = rtmpCfg?.apiSecret || '';
                if (!rtmpApiSecret || RTMP_LEGACY_DEFAULT_API_SECRETS.includes(rtmpApiSecret)) {
                    log.warn(
                        'WARNING: RTMP is enabled but RTMP_API_SECRET is unset or uses a known default. In-room streaming still works (per-session token), but external callers of the RTMP HTTP endpoints will be rejected until a strong secret is set!'
                    );
                }
            }
        });
    }

    // ####################################################
    // WORKERS
    // ####################################################

    (async () => {
        try {
            await createWorkers();
            startServer();
            await startScaling();
        } catch (err) {
            log.error('Create Worker ERROR --->', err);
            process.exit(1);
        }
    })();

    // Joins the cluster when SCALING_CLUSTER=true (never throws, falls back to standalone)
    async function startScaling() {
        const { multiWorkerRooms, cluster } = scaling.getStatus();
        log.info('Horizontal scaling', {
            multiWorkerRooms: multiWorkerRooms.enabled,
            maxPeersPerRouter: multiWorkerRooms.enabled ? multiWorkerRooms.maxPeersPerRouter : undefined,
            cluster: cluster.enabled,
        });
        const clusterStarted = await scaling.start({
            getLocalRooms: () => roomList,
            describeRoom: scalingAdapter.describeRoom,
            getPlacementRoomId: scalingAdapter.getPlacementRoomId,
            rpcHandlers: {
                ...roomHandlers,
                getMeetings: () => new ServerApi().getMeetings(roomList),
                endMeeting: ({ room, redirect, message }) =>
                    new ServerApi().endMeeting(roomList, room, redirect, message),
            },
        });
        if (!clusterStarted) return;
        // Host protection: a host login on any node unlocks the rooms on every node
        await scalingAdapter.shareHostLogins(scaling, authHost, hostCfg);
        log.info('Cluster mode active', scaling.getStatus().cluster);
    }

    async function createWorkers() {
        const { numWorkers } = config.mediasoup;

        const { logLevel, logTags, disableLiburing } = config.mediasoup.worker;

        log.info('WORKERS:', numWorkers);

        for (let i = 0; i < numWorkers; i++) {
            //
            const worker = await mediasoup.createWorker({
                logLevel: logLevel,
                logTags: logTags,
                disableLiburing: Boolean(disableLiburing),
            });

            if (webRtcServerActive) {
                const webRtcServerOptions = clone(config.mediasoup.webRtcServerOptions);
                const portIncrement = i;

                for (const listenInfo of webRtcServerOptions.listenInfos) {
                    if (!listenInfo.portRange) {
                        listenInfo.port += portIncrement;
                    }
                }

                log.info('Create a WebRtcServer', {
                    worker_pid: worker.pid,
                    webRtcServerOptions: webRtcServerOptions,
                });

                const webRtcServer = await worker.createWebRtcServer(webRtcServerOptions);
                worker.appData.webRtcServer = webRtcServer;
            }

            worker.on('died', () => {
                log.error('Mediasoup worker died, exiting in 5 seconds...', worker.pid);

                nodemailer.sendEmailAlert('alert', {
                    subject: 'Worker Died',
                    body: `The Worker with PID ${worker.pid} has died unexpectedly!`,
                });

                setTimeout(() => process.exit(1), 5000);
            });

            workers.push(worker);

            /*
            setInterval(async () => {
                const usage = await worker.getResourceUsage();
                log.debug('mediasoup Worker resource usage', { worker_pid: worker.pid, usage: usage });
                const dump = await worker.dump();
                log.debug('mediasoup Worker dump', { worker_pid: worker.pid, dump: dump });
            }, 120000);
            */
        }

        scaling.setWorkers(workers);
    }

    async function getMediasoupWorker() {
        // Multi-worker rooms: least loaded worker, otherwise round-robin
        const leastLoaded = scaling.pickWorker();
        if (leastLoaded) return leastLoaded;
        const worker = workers[nextMediasoupWorkerIdx];
        if (++nextMediasoupWorkerIdx === workers.length) nextMediasoupWorkerIdx = 0;
        return worker;
    }

    // ####################################################
    // SOCKET IO
    // ####################################################

    io.use(PeerSession.createMiddleware(io));

    const PRE_JOIN_EVENTS = new Set(['createRoom', 'checkPeerName', 'join', 'clientError', 'error']);
    // Peers waiting in the lobby are not admitted yet: they may only leave (or reconnect)
    const LOBBY_ALLOWED_EVENTS = new Set(['exitRoom', 'resumeSession']);
    // Requests that are useless without a reply: refused before they allocate or change anything
    const ACK_REQUIRED_EVENTS = new Set([
        'getRouterRtpCapabilities',
        'createWebRtcTransport',
        'connectTransport',
        'restartIce',
        'produce',
        'consume',
        'produceData',
        'consumeData',
        'pauseProducer',
        'resumeProducer',
        'resumeConsumer',
        'getPeerCounts',
        'getRoomInfo',
    ]);
    const PEER_NAME_CHECK_LIMIT = 20;
    const PEER_NAME_CHECK_WINDOW_MS = 60 * 1000;

    io.on('connection', (socket) => {
        // Security: a malformed packet (missing payload/ack, wrong types) must never take the process down.
        // Socket.IO does not catch listener exceptions, so every listener is wrapped and failures are contained.
        const registerListener = socket.on.bind(socket);
        socket.on = (event, listener) => {
            if (typeof listener !== 'function') return registerListener(event, listener);
            return registerListener(event, function (...args) {
                const onError = (err) => {
                    log.warn('Socket event handler error', { event, peer_id: socket.id, error: err?.message });
                    const ack = args[args.length - 1];
                    if (typeof ack === 'function') {
                        try {
                            ack({ error: 'Invalid request' });
                        } catch (ackError) {
                            log.debug('Socket event ack error', { event, error: ackError?.message });
                        }
                    }
                };
                if (ACK_REQUIRED_EVENTS.has(event) && typeof args[1] !== 'function') {
                    return onError(new Error('Missing acknowledgement callback'));
                }
                try {
                    const result = listener.apply(this, args);
                    if (result && typeof result.catch === 'function') result.catch(onError);
                    return result;
                } catch (err) {
                    onError(err);
                }
            });
        };

        // Security: only sockets that were admitted to the room (join accepted, lobby included) may use
        // room events. Rejected/unjoined sockets can still be bound to a room id by 'createRoom'.
        socket.use((packet, next) => {
            const [event, payload] = packet;
            if (PRE_JOIN_EVENTS.has(event)) return next();
            if (event === 'roomAction' && payload?.action === 'checkPassword') return next();
            if (roomExists(socket) && getPeer(socket)) {
                if (!isPeerInLobby(getPeer(socket)) || LOBBY_ALLOWED_EVENTS.has(event)) return next();

                log.warn('Blocked event from a peer waiting in the lobby', {
                    event,
                    peer_id: socket.id,
                    room_id: socket.room_id,
                });
                const lobbyAck = packet[packet.length - 1];
                if (typeof lobbyAck === 'function') lobbyAck({ error: 'In lobby' });
                return;
            }

            // Only a socket bound to a live room (via createRoom) but never admitted is a bypass attempt.
            // A socket with no room is a harmless leftover: events buffered during a reconnect (new socket
            // id, sent before the page reloads) or sent after exitRoom (teardown, in-flight ICE restarts).
            if (roomExists(socket)) {
                log.warn('Blocked event from a socket that is not a room member', {
                    event,
                    peer_id: socket.id,
                    room_id: socket.room_id,
                });
            } else {
                log.debug('Blocked event from a socket that is not in a room', { event, peer_id: socket.id });
            }
            const ack = packet[packet.length - 1];
            if (typeof ack === 'function') ack({ error: 'Not in room' });
        });

        socket.on('clientError', (error) => {
            try {
                log.error('Client error', error.message);
                socket.disconnect(true); // true indicates a forced disconnection
            } catch (error) {
                log.error('Error handling Client error', error.message);
            }
        });

        socket.on('error', (error) => {
            try {
                log.error('Socket error', error.message);
                socket.disconnect(true); // true indicates a forced disconnection
            } catch (error) {
                log.error('Error handling socket error', error.message);
            }
        });

        socket.on('createRoom', async ({ room_id, token, oidc_identity_token }, callback) => {
            // Security: reject invalid room ids (XSS / path traversal / empty).
            if (!Validator.isValidRoomName(room_id)) {
                log.warn('[createRoom] - Invalid room name', { room_id });
                return callback({ error: 'invalid room name' });
            }

            // Security: socket.room_id drives the membership, presenter and eject/ban checks, so it can't
            // change while the socket is a room member or another create/join is in progress.
            const isMemberElsewhere = room_id !== socket.room_id && roomExists(socket) && getPeer(socket);
            if (isMemberElsewhere || socket.creatingRoom || socket.pendingJoins > 0) {
                log.warn('[createRoom] - Socket already bound to a room', { peer_id: socket.id, room_id });
                return callback({ error: 'already in a room' });
            }

            // Security: per-IP rate limit to prevent roomList spam/enumeration.
            const ip = getIpSocket(socket);
            if (!checkCreateRoomLimit(ip)) {
                log.warn('[createRoom] - Rate limit exceeded', { ip, room_id });
                return callback({
                    error: `Too many room creation requests. Please try again after ${minutesLabel(createRoomLimiterMinutes)}.`,
                });
            }

            // Security: checked before the room lookup, so without a login a socket can't be bound to a room
            // nor find out which rooms exist.
            if (isOidcLoginRequired() && !getOidcTokenUser(oidc_identity_token, room_id)) {
                log.warn('[createRoom] - OIDC login required', { ip, room_id });
                return callback({ error: 'unauthorized' });
            }

            if (roomList.has(room_id)) {
                socket.room_id = room_id;
                return callback({ error: 'already exists' });
            }

            // Security: enforce the room creation policy (OIDC / host protection) that the HTTP routes apply.
            if (isRoomCreationRestricted() && !isCreateRoomTokenValid(token, room_id)) {
                log.warn('[createRoom] - Room creation not authorized', { ip, room_id });
                return callback({ error: 'Room creation not authorized' });
            }

            socket.room_id = room_id;
            socket.creatingRoom = true;

            try {
                // Cluster: another node already hosts (or reserved) this room, send the client there
                const placement = await scaling.claimRoom(room_id);
                if (!placement.local && placement.url) {
                    socket.room_id = null;
                    log.debug('[createRoom] - Room hosted by another node', { room_id, node_id: placement.nodeId });
                    return callback({ redirect: placement.url });
                }

                const worker = await getMediasoupWorker();
                const routerPool = scaling.createRoomRouterPool(room_id, config.mediasoup.router.mediaCodecs);
                const room = await new Room(room_id, worker, io, { routerPool }).ready();
                // Another socket may have created the same room while the router was being created:
                // keep the first one and release this router instead of silently leaking it.
                if (roomList.has(room_id)) {
                    room.close();
                    return callback({ error: 'already exists' });
                }
                roomList.set(room_id, room);
                applyBreakoutRoomName(room);
                inheritAIAccess(room);
                inheritModerator(room);
                log.debug('Created room', { room_id });
                callback({ room_id });
            } catch (error) {
                log.error('Create room failed', { room_id, error: error.message });
                callback({ error: 'Failed to initialize room' });
            } finally {
                socket.creatingRoom = false;
            }
        });

        // Pre-join display name check: answers only { inUse } for one exact name, after the same
        // authorization gate as 'join', so it reveals nothing a join attempt would not.
        // The 'join' isNameInUse check stays authoritative (race between this check and the join).
        socket.on('checkPeerName', async (dataObject, cb) => {
            if (typeof cb !== 'function') return;
            try {
                const now = Date.now();
                socket.peerNameChecks = (socket.peerNameChecks || []).filter(
                    (time) => now - time < PEER_NAME_CHECK_WINDOW_MS
                );
                if (socket.peerNameChecks.length >= PEER_NAME_CHECK_LIMIT) {
                    log.warn('[checkPeerName] - Rate limit exceeded', { peer_id: socket.id });
                    return cb({ inUse: false });
                }
                socket.peerNameChecks.push(now);

                const { room_id, peer_name, peer_uuid, peer_token, oidc_identity_token } = dataObject || {};
                if (
                    !Validator.isValidRoomName(room_id) ||
                    typeof peer_name !== 'string' ||
                    !peer_name.trim() ||
                    peer_name.length > 254
                ) {
                    return cb({ inUse: false });
                }

                if (isOidcLoginRequired() && !getOidcTokenUser(oidc_identity_token, room_id)) {
                    return cb({ inUse: false });
                }

                const room = roomList.get(room_id);
                if (!room) return cb({ inUse: false });

                const access = await getPeerNameCheckAccess(peer_token, room_id);
                // A HOST_USERS displayname replaces the typed name on join, so the typed one is irrelevant
                if (!access.allowed || access.fixedName) return cb({ inUse: false });
                if (typeof peer_uuid === 'string' && room.isBanned(peer_uuid)) return cb({ inUse: false });

                const name = checkXSS(peer_name);
                const previousPageId = PeerSession.findHeld(room_id, name, peer_uuid);
                const inUse = [...room.getPeers().values()].some(
                    (peer) => peer.id !== socket.id && peer.id !== previousPageId && peer.peer_name === name
                );
                cb({ inUse });
            } catch (error) {
                log.error('[checkPeerName] - Error', error.message);
                cb({ inUse: false });
            }
        });

        socket.on('join', async (dataObject, cb) => {
            socket.pendingJoins = (socket.pendingJoins || 0) + 1;
            try {
                await joinRoom(dataObject, cb);
            } finally {
                socket.pendingJoins--;
            }
        });

        async function joinRoom(dataObject, cb) {
            if (!roomExists(socket)) {
                return cb({
                    error: 'Room does not exist',
                });
            }

            // Get peer IPv4 (::1 Its the loopback address in ipv6, equal to 127.0.0.1 in ipv4)
            const peer_ip = getIpSocket(socket);

            // Get peer Geo Location
            if (config?.integrations?.IPLookup?.enabled && peer_ip != '::1') {
                dataObject.peer_geo = await getPeerGeoLocation(peer_ip);
            }

            const data = checkXSS(dataObject);

            // Proof of an OIDC presenter session (presenters.list), consumed here and never stored on the peer
            const oidcPresenter = isOidcPresenterTokenValid(data.oidc_presenter_token, socket.room_id);
            delete data.oidc_presenter_token;
            const oidcUser = getOidcTokenUser(data.oidc_identity_token, socket.room_id);
            delete data.oidc_identity_token;

            // Security: a peer_token does not replace the OIDC login, same as the HTTP routes
            if (isOidcLoginRequired() && !oidcUser) {
                log.warn('[Join] - OIDC login required', { ip: peer_ip, room_id: socket.room_id });
                return cb('unauthorized');
            }

            // Breakout room pass issued by the main room presenter, consumed here and never stored on the peer
            const breakoutPass = data.breakout_pass;
            delete data.breakout_pass;

            // peer_whip / peer_ipcam are server-owned (set only by WhipServer / IpCamera); socket peers can never claim them
            if (data.peer_info) {
                delete data.peer_info.peer_whip;
                delete data.peer_info.peer_ipcam;
                delete data.peer_info.ipcam_status;
            }

            // peer_id is server-owned: clients render it into the participants list, so never trust the client value
            if (data.peer_info) data.peer_info.peer_id = socket.id;

            log.debug('User joined', data);

            if (!Validator.isValidRoomName(socket.room_id)) {
                log.warn('[Join] - Invalid room name', socket.room_id);
                return cb('invalid');
            }

            const room = getRoom(socket);

            const {
                peer_id,
                peer_uuid,
                peer_token,
                peer_presenter,
                os_name,
                os_version,
                browser_name,
                browser_version,
            } = data.peer_info;
            let { peer_name } = data.peer_info;

            // Security: peer_token is a replayable bearer credential, consumed here and never stored on the peer
            // (peer_info is broadcast to other members via room.toJson(), producers, webhooks...)
            delete data.peer_info.peer_token;

            let is_presenter = peer_presenter;
            let authenticatedUsername = null;
            let authenticatedHostUser = null;
            let guestPermissions = null;
            let roomAllowedForUser = false;

            // User Auth required or detect token, we check if peer valid
            if (hostCfg.user_auth || peer_token) {
                // Check JWT
                if (peer_token) {
                    try {
                        const validToken = await isValidToken(peer_token);

                        if (!validToken) {
                            log.warn('[Join] - Invalid token', peer_token);
                            return cb('unauthorized');
                        }

                        const { username, password, presenter, permissions } = checkXSS(decodeToken(peer_token));

                        const isPeerValid = await isAuthPeer(username, password);

                        if (!isPeerValid) {
                            // redirect peer to login page
                            log.warn('[Join] - Invalid peer not authenticated', isPeerValid);
                            return cb('unauthorized');
                        }

                        authenticatedUsername = username;
                        authenticatedHostUser = getAuthPeer(username, password);
                        if (permissions) guestPermissions = parseGuestPermissions(permissions);

                        const tokenPresenter = presenter === '1' || presenter === 'true';

                        /*
                            In breakout rooms: only presenters.list members get presenter role
                            join_first and token-based presenter flags are ignored
                        */
                        if (socket.room_id.includes('_breakout_')) {
                            is_presenter = isConfiguredPresenter(authenticatedUsername, hostCfg?.presenters?.list);
                        } else {
                            is_presenter =
                                tokenPresenter || (hostCfg?.presenters?.join_first && room?.getPeersCount() === 0);
                        }

                        log.debug('[Join] - HOST PROTECTED - USER AUTH check peer', {
                            ip: peer_ip,
                            peer_username: username,
                            peer_password: password,
                            peer_valid: isPeerValid,
                            peer_presenter: is_presenter,
                        });
                    } catch (err) {
                        log.error('[Join] - JWT error', {
                            error: err.message,
                            token: peer_token,
                        });
                        return cb('unauthorized');
                    }
                } else {
                    // Security: a login is required wherever the accounts are stored (HOST_USERS or users_from_db)
                    log.warn('[Join] - Missing token, user authentication required', { room_id: room.id });
                    return cb('unauthorized');
                }

                roomAllowedForUser = await isRoomAllowedForUser('[Join]', authenticatedUsername, room.id);
                if (!roomAllowedForUser) {
                    log.warn('[Join] - Room not allowed for this peer', { peer_name, room_id: room.id });
                    return cb('notAllowed');
                }
            }

            // Security: a HOST_USERS login with a configured displayname joins with it (not editable)
            if (authenticatedHostUser?.displayname) {
                peer_name = String(checkXSS(authenticatedHostUser.displayname)).slice(0, 254);
                data.peer_info.peer_name = peer_name;
            }

            // check if banned...
            if (room.isBanned(peer_uuid, authenticatedUsername)) {
                log.debug('[Join] - peer is banned!', {
                    room_id: data.room_id,
                    peer: {
                        name: peer_name,
                        uuid: peer_uuid,
                        os_name: os_name,
                        os_version: os_version,
                        browser_name: browser_name,
                        browser_version: browser_version,
                    },
                });
                return cb('isBanned');
            }

            // The previous page of this person lost the connection and was opened again
            const previousPageId = PeerSession.findHeld(room.id, peer_name, peer_uuid);
            const isAlone = ![...room.getPeers().values()].some(
                (peer) => peer.id !== previousPageId && !peer.isMediaOnly
            );
            if (previousPageId) {
                // Alone in the room: it is removed after joining, a room left empty is closed
                if (isAlone) delete presenters[socket.room_id]?.[previousPageId];
                else PeerSession.endHold(previousPageId);
            }

            const usernameExists = [...room.getPeers().values()].some(
                (peer) => peer.id !== socket.id && peer.id !== previousPageId && peer.peer_name === peer_name
            );
            if (usernameExists) return cb('isNameInUse');

            const configuredPresenter =
                isConfiguredPresenter(authenticatedUsername, hostCfg?.presenters?.list) || oidcPresenter;
            const isBreakoutRoom = socket.room_id.includes('_breakout_');
            const isHostProtected = hostCfg.protected || hostCfg.user_auth;
            // Security: where a login is configured a guest is never the first presenter, it joins as a guest
            // (also when the host left). With host protection a guest alone in the room is refused below.
            const isFirstPresenterAllowed =
                canBePresenter(
                    { authUser: authenticatedUsername, isOidcUser: Boolean(oidcUser) },
                    hostCfg,
                    OIDC.enabled
                ) ||
                (isHostProtected && isAlone);
            const shouldRegisterPresenter =
                configuredPresenter ||
                (!isBreakoutRoom &&
                    isFirstPresenterAllowed &&
                    hostCfg?.presenters?.join_first &&
                    Object.keys(presenters[socket.room_id] || {}).length === 0) ||
                (peer_token && is_presenter);
            // Same role told to the room and enforced by the server, whatever the token asks for
            const isPresenter = Boolean(
                shouldRegisterPresenter || isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid)
            );

            // Security: with host protection a peer without a login can't become presenter
            // (a peer with a token already passed the room check above)
            if (isHostProtected && isPresenter && !roomAllowedForUser) {
                log.warn('[Join] - Presenter not allowed for this peer', { peer_name, room_id: room.id });
                return cb('notAllowed');
            }

            // Security: admission checks must run BEFORE the peer is added to the room, otherwise a
            // rejected peer would keep access to the media plane and room broadcasts.
            if (room.isJoinLocked() && !isPresenter) {
                log.debug('The user was rejected because the room is locked for new participants');
                return cb('isJoinLocked');
            }

            // Security: a breakout room inherits its main room lock / join lock / lobby,
            // so only peers assigned (or let in) by the main room presenter can join it.
            if (
                isBreakoutRoom &&
                !isPresenter &&
                !breakoutAccess.canJoin(room.id, roomList.get(getBreakoutMainRoomId(room.id)), breakoutPass)
            ) {
                log.debug('The user was rejected because the breakout room main room is protected');
                return cb('isJoinLocked');
            }

            if (room.isLocked() && !isPresenter && !isSocketUnlocked(socket, room)) {
                log.debug('The user was rejected because the room is locked, and they are not a presenter');
                return cb('isLocked');
            }

            if (room.isTimeLimitReached()) {
                log.debug('The user was rejected because the room has reached its time limit');
                return cb('isTimeLimitReached');
            }

            // Email body payload
            const emailPayload = {
                room_id: room.id,
                peer_name: peer_name,
                os: os_name ? `${os_name} ${os_version}` : '',
                browser: browser_name ? `${browser_name} ${browser_version}` : '',
            };

            // Security: the lobby status is server-owned and set BEFORE the peer is added to the room, so an
            // error in the rest of the join can never leave a waiting guest admitted.
            const isWaitingInLobby = (room.isLobbyEnabled() || room.isGlobalLobbyEnabled()) && !isPresenter;
            data.peer_info.peer_lobby = isWaitingInLobby;

            // Remove old peer with same socket.id before adding new one
            const existingPeer = room.getPeer(socket.id);
            if (existingPeer) {
                room.removePeer(socket.id);
            }

            const newPeer = new Peer(socket.id, data);
            newPeer.authUser = authenticatedUsername;
            newPeer.isOidcUser = Boolean(oidcUser);
            room.addPeer(newPeer);
            if (socket.hasSession) room.enableResume(socket.id);
            room.aiAccess.setIdentity(socket.id, createAIIdentity({ username: authenticatedUsername, oidcUser }));

            const activeRooms = getActiveRooms();

            log.debug('[Join] - current active rooms', activeRooms);

            const activeStreams = getRTMPActiveStreams();

            log.debug('[Join] - current active RTMP streams', activeStreams);

            if (!(socket.room_id in presenters)) presenters[socket.room_id] = Object.create(null);

            // Set the presenters
            const presenter = {
                peer_ip: peer_ip,
                peer_name: peer_name,
                peer_uuid: peer_uuid,
                is_presenter: is_presenter,
                is_configured_presenter: configuredPresenter,
            };

            /**
             * first we check if the username match the presenters username else if join_first enabled
             * For breakout rooms, skip join_first rule - only presenters.list or token-based presenters are valid
             */
            if (shouldRegisterPresenter) {
                presenter.is_presenter = true;
                presenters[socket.room_id][socket.id] = presenter;
            }

            if (previousPageId) PeerSession.endHold(previousPageId);

            log.debug('[Join] - Connected presenters grp by roomId', presenters);

            const peer = room.getPeer(socket.id);

            if (!peer) {
                return cb({
                    error: 'Peer does not exist in the room',
                });
            }

            log.debug('[Join] - Is Peer presenter', {
                roomId: socket.room_id,
                peer_name: peer_name,
                peer_presenter: isPresenter,
            });

            peer.updatePeerInfo({ type: 'presenter', status: isPresenter });

            // Security: only a presenter can start the room-wide time limit (first one wins, can't be changed later).
            // Breakout rooms keep their own countdown driven by the main room.
            if (isPresenter && !isBreakoutRoom && room.startTimeLimit(data.room_duration)) {
                room.broadCast(socket.id, 'roomTimeLimit', { action: 'start', ...room.getTimeLimit() });
            }

            // Signed by the API: applied also when a guest arrives first, before anyone can use what is off
            if (guestPermissions?.rules && !isBreakoutRoom && room.applyGuestPermissions(guestPermissions)) {
                log.debug('[Join] - Guest permissions from the token', { room_id: room.id, ...guestPermissions });
            }

            if (isWaitingInLobby) {
                log.debug(
                    'The user is currently waiting to join the room because the lobby is enabled, and they are not a presenter'
                );
                room.broadCast(socket.id, 'roomLobby', {
                    peer_id: peer_id,
                    peer_name: peer_name,
                    peer_avatar: peer.peer_avatar || false,
                    lobby_status: 'waiting',
                });
                nodemailer.sendWaitingAlert(emailPayload, room.getRoomNotifications());
                return cb('isLobby');
            }

            const firstJoin = room.getPeersCount() === 1;
            const guestJoin = room.getPeersCount() === 2;

            // SCENARIO: Notify when the first user join room and is awaiting assistance (global email alert)
            if (firstJoin && !widget.alert.enabled) {
                nodemailer.sendEmailAlert('join', emailPayload);
            }

            // SCENARIO: Notify when the first guest user join room and presenter in (room email notification)
            if (guestJoin) {
                const notifications = room.getRoomNotifications();
                log.debug('Room notifications on guest join', { notifications: notifications });
                if (notifications?.mode?.email && notifications?.events?.join) {
                    nodemailer.sendEmailNotifications('join', emailPayload, notifications);
                }
            }

            // SCENARIO: Notify when a user joins the widget room for expert assistance
            if (firstJoin && widget.enabled && widget.alert && widget.alert.enabled && widget.roomId === room.id) {
                switch (widget.alert.type) {
                    case 'email':
                        nodemailer.sendEmailAlert('widget', emailPayload);
                        break;
                    // case slack, discord, webhook, ...
                    default:
                        log.warn('Unknown alert type for widget', { type: widget.type });
                }
            }

            handleJoinWebHook(room.id, room.getSessionId(), data.peer_info);

            // Pure server-side recording in auto mode: start once, when the room starts
            if (config?.media?.recording?.serverSide?.autoStart && !room.serverRecordingAutoStarted) {
                room.serverRecordingAutoStarted = true;
                try {
                    startRoomServerRecording(room, 'auto');
                } catch (error) {
                    log.error('Server-side recording auto start failed', { room_id: room.id, error: error.message });
                }
            }

            // Notify main room when a peer joins a breakout room
            if (socket.room_id.includes('_breakout_')) {
                notifyMainRoomBreakoutCountChanged(socket.room_id);
            }

            const roomJson = room.toJson(socket.id);

            // Same for the /rtmp streamer page (camera/screen -> RTMP).
            if (rtmpEnabled && rtmpCfg?.fromStream) {
                roomJson.rtmpStreamToken = createRtmpStreamToken(room.id);
            }

            roomJson.aiAccess = getAIAccessState(room, socket.id);

            cb(roomJson);

            notifyAIAccessManagers(room, socket.id);
        }

        socket.on('getRouterRtpCapabilities', (_, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            log.debug('Request: getRouterRtpCapabilities', peerInfo);

            try {
                const rtpCapabilities = room.getRtpCapabilities();
                callback(rtpCapabilities);
            } catch (err) {
                log.error('Failed to get Router RTP Capabilities', {
                    error: err.message,
                    peerInfo,
                });
                callback({ error: err.message });
            }
        });

        socket.on('createWebRtcTransport', async (_, callback) => {
            if (isShuttingDown) {
                return callback({ error: 'Server is shutting down' });
            }

            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            log.debug('Create WebRTC transport request received', peerInfo);

            try {
                const createWebRtcTransport = await room.createWebRtcTransport(socket.id);
                callback(createWebRtcTransport);
            } catch (err) {
                if (err.name === 'WorkerClosedError' || isShuttingDown) {
                    log.debug('Create WebRTC Transport skipped, media server unavailable', {
                        error: err.message,
                        peerInfo,
                    });
                } else {
                    log.warn('Create WebRTC Transport warning', { error: err.message, peerInfo });
                }
                callback({ error: err.message });
            }
        });

        socket.on('connectTransport', async ({ transport_id, dtlsParameters }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            log.debug('Connect transport request received', { transport_id, peerInfo });

            try {
                const connectTransport = await room.connectPeerTransport(socket.id, transport_id, dtlsParameters);
                callback(connectTransport);
            } catch (err) {
                log.warn('Connect transport warning', { error: err.message, peerInfo });
                callback({ error: err.message });
            }
        });

        socket.on('restartIce', async ({ transport_id }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const peer = getPeer(socket);

            if (!peer) {
                return callback({ error: 'Peer not found' });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            log.debug('Restart ICE request received', { transport_id: transport_id, peerInfo });

            try {
                const transport = peer.getTransport(transport_id);

                if (!transport) {
                    log.warn(`Restart ICE attempt failed. Transport with ID "${transport_id}" not found.`);
                    return callback({ error: `Transport with id "${transport_id}" not found` });
                }

                const iceParameters = await transport.restartIce();

                log.debug('ICE Restart successful', { transport_id: transport_id, iceParameters });

                callback(iceParameters);
            } catch (err) {
                log.warn('Restart ICE warning', { error: err.message, peerInfo });
                callback({ error: err.message });
            }
        });

        // Lets the client drop a transport it gave up on (ICE 'failed' / restart exhausted) right away,
        // instead of leaving its producers visible to others until the ICE consent timeout.
        socket.on('closeTransport', ({ transport_id } = {}, callback) => {
            const peer = getPeer(socket);

            if (!peer) {
                return callback?.({ error: 'Peer not found' });
            }

            const transport = peer.getTransport(transport_id);

            if (!transport) {
                return callback?.({ error: `Transport with id "${transport_id}" not found` });
            }

            log.debug('Close transport request received', { transport_id, peerInfo: getPeerInfo(peer) });

            try {
                if (!transport.closed) transport.close();
                callback?.('successfully');
            } catch (err) {
                log.warn('Close transport warning', { error: err.message, transport_id });
                callback?.({ error: err.message });
            }
        });

        socket.on('produce', async ({ producerTransportId, kind, appData, rtpParameters }, callback, errback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (!peer) {
                return callback({ error: 'Peer not found' });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            const mediaType = appData?.mediaType;

            if (!mediaType) {
                return callback({ error: 'Missing appData.mediaType' });
            }

            const blockedBy = getBlockingMediaPolicy(room, peer, socket, kind, mediaType);

            // Audio under "can't unmute" is still created (clients start their mic on join) but is forced muted
            const startMuted = blockedBy === 'audio_cant_unmute';

            if (blockedBy && !startMuted) {
                log.debug('Produce blocked by moderator rule', { rule: blockedBy, kind, type: mediaType, peerInfo });
                return callback({ error: `Not allowed by moderator (${blockedBy})` });
            }

            // Must happen before room.produce(): its 'newProducers' broadcast carries this peer_info
            peer.updatePeerInfo({
                room_id: room.id,
                peer_name: peerInfo.peer_name,
                peer_id: socket.id,
                kind: kind,
                type: mediaType,
                status: !startMuted,
            });

            try {
                const producer_id = await room.produce(socket.id, producerTransportId, rtpParameters, kind, mediaType);

                if (startMuted) await peer.getProducer(producer_id)?.pause();

                log.debug('Produce', {
                    kind: kind,
                    type: mediaType,
                    producer_id: producer_id,
                    peer_id: socket.id,
                    peerInfo: peerInfo,
                });

                // add & monitor producer audio level and dominant speaker
                if (kind === 'audio') {
                    await Promise.all([
                        room.addProducerToAudioLevelObserver({ producerId: producer_id }),
                        room.addProducerToActiveSpeakerObserver({ producerId: producer_id }),
                    ]);
                }

                callback({ producer_id });
            } catch (err) {
                log.warn('Producer transport error', {
                    error: err,
                    peerInfo,
                });
                callback({ error: err.message });
            }
        });

        socket.on('consume', async ({ consumerTransportId, producerId, rtpCapabilities, type }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (!peer) {
                return callback({ error: 'Peer not found' });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            try {
                const params = await room.consume(socket.id, consumerTransportId, producerId, rtpCapabilities, type);

                log.debug('Consuming', {
                    producer_type: type,
                    producer_id: producerId,
                    consumer_id: params ? params.id : undefined,
                    peerInfo: peerInfo,
                });

                callback(params);
            } catch (err) {
                const producerUnavailable = err.code === 'PRODUCER_NOT_FOUND';
                const details = {
                    error: err,
                    type,
                    consumerTransportId,
                    producerId,
                    rtpCapabilities,
                    peerInfo,
                };

                if (producerUnavailable) {
                    log.debug('Consumer skipped because producer is no longer available', details);
                } else {
                    log.warn('Consumer transport error', details);
                }

                callback({ error: err.message, code: err.code, retryable: err.retryable });
            }
        });

        // ####################################################
        // DATA CHANNEL (DataProducer / DataConsumer)
        // ####################################################

        socket.on('produceData', async ({ transportId, sctpStreamParameters, label, protocol, appData }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (!peer) {
                return callback({ error: 'Peer not found' });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            try {
                const dataProducerId = await room.produceData(
                    socket.id,
                    transportId,
                    sctpStreamParameters,
                    label,
                    protocol,
                    appData
                );

                log.debug('ProduceData', {
                    dataProducer_id: dataProducerId,
                    peer_id: socket.id,
                    label: label,
                    peerInfo: peerInfo,
                });

                callback({ id: dataProducerId });
            } catch (err) {
                log.warn('ProduceData error', {
                    error: err.message,
                    peerInfo,
                });
                callback({ error: err.message });
            }
        });

        socket.on('consumeData', async ({ consumerTransportId, dataProducerId }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            if (!peer) {
                return callback({ error: 'Peer not found' });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const peerInfo = getPeerInfo(peer);

            try {
                const params = await room.consumeData(socket.id, consumerTransportId, dataProducerId);

                log.debug('ConsumeData', {
                    dataProducer_id: dataProducerId,
                    dataConsumer_id: params ? params.id : undefined,
                    peerInfo: peerInfo,
                });

                callback(params);
            } catch (err) {
                log.warn('ConsumeData error', {
                    error: err.message,
                    consumerTransportId,
                    dataProducerId,
                    peerInfo,
                });
                callback({ error: err.message });
            }
        });

        socket.on('getDataProducers', () => {
            if (!roomExists(socket)) return;

            const { room, peer } = getRoomAndPeer(socket);

            if (isPeerInLobby(peer)) return;

            const peerInfo = getPeerInfo(peer);

            log.debug('Get Data Producers', peerInfo);

            const dataProducerList = room.getDataProducerListForPeer(socket.id);

            // Notify the requesting peer about existing data producers
            for (const dataProducerInfo of dataProducerList) {
                socket.emit('newDataProducer', dataProducerInfo);
            }
        });

        socket.on('producerClosed', (data) => {
            if (!roomExists(socket)) return;

            const { room, peer } = getRoomAndPeer(socket);

            if (isPeerInLobby(peer)) return;

            const peerInfo = getPeerInfo(peer);

            if (peer) peer.updatePeerInfo(data); // peer_info.audio OR video OFF

            try {
                room.closeProducer(socket.id, data.producer_id);
            } catch (err) {
                log.warn('Producer Close error', {
                    error: err.message,
                    peerInfo,
                });
            }
        });

        socket.on('pauseProducer', async ({ producer_id, type }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const peer = getPeer(socket);

            if (!peer) {
                return callback({
                    error: `Peer with ID: ${socket.id} for producer with id "${producer_id}" type "${type}" not found`,
                });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const producer = peer.getProducer(producer_id);

            if (!producer) {
                return callback({ error: `Producer with id "${producer_id}" type "${type}" not found` });
            }

            const peerInfo = getPeerInfo(peer);

            try {
                await producer.pause();

                log.debug('Producer paused', { producer_id, type, peerInfo });

                callback('successfully');
            } catch (error) {
                log.warn('Pause producer', {
                    error: error,
                    peerInfo,
                });
                callback({ error: error.message });
            }
        });

        socket.on('resumeProducer', async ({ producer_id, type }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const peer = getPeer(socket);

            if (!peer) {
                return callback({
                    error: `peer with ID: "${socket.id}" for producer with id "${producer_id}" type "${type}" not found`,
                });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const producer = peer.getProducer(producer_id);

            if (!producer) {
                return callback({ error: `producer with id "${producer_id}" type "${type}" not found` });
            }

            const peerInfo = getPeerInfo(peer);

            const blockedBy = getBlockingMediaPolicy(
                getRoom(socket),
                peer,
                socket,
                producer.kind,
                producer.appData?.mediaType
            );

            if (blockedBy) {
                log.debug('Resume producer blocked by moderator rule', { rule: blockedBy, producer_id, peerInfo });
                return callback({ error: `Not allowed by moderator (${blockedBy})` });
            }

            try {
                await producer.resume();

                log.debug('Producer resumed', { producer_id, type, peerInfo });

                callback('successfully');
            } catch (error) {
                log.warn('Resume producer', {
                    error: error,
                    peerInfo,
                });
                callback({ error: error.message });
            }
        });

        socket.on('resumeConsumer', async ({ consumer_id, type }, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const peer = getPeer(socket);

            if (!peer) {
                return callback({
                    error: `peer with ID: "${socket.id}" for consumer with id "${consumer_id}" type "${type}" not found`,
                });
            }

            if (isPeerInLobby(peer)) {
                return callback({ error: 'In lobby' });
            }

            const consumer = peer.getConsumer(consumer_id);

            if (!consumer) {
                return callback({ error: `consumer with id "${consumer_id}" type "${type}" not found` });
            }

            const peerInfo = getPeerInfo(peer);

            try {
                await consumer.resume();

                log.debug('Consumer resumed', { consumer_id, type, peerInfo });

                callback('successfully');
            } catch (error) {
                log.warn('Resume consumer', {
                    error: error,
                    peerInfo,
                });
                callback({ error: error.message });
            }
        });

        socket.on('setConsumerView', async (data, callback) => {
            if (typeof callback !== 'function') return;
            const { consumer_id, visible, quality } = data || {};
            if (
                typeof consumer_id !== 'string' ||
                consumer_id.length > 64 ||
                typeof visible !== 'boolean' ||
                !['low', 'medium', 'high'].includes(quality)
            ) {
                return callback({ error: 'Invalid consumer view' });
            }
            if (!roomExists(socket)) return callback({ error: 'Room not found' });

            const peer = getPeer(socket);
            if (!peer) return callback({ error: 'Peer not found' });
            if (isPeerInLobby(peer)) return callback({ error: 'In lobby' });

            try {
                callback(await peer.setConsumerView(consumer_id, { visible, quality }));
            } catch (error) {
                error.transient
                    ? log.debug('Set consumer view', { error: error.message })
                    : log.warn('Set consumer view', { error: error.message, peerInfo: getPeerInfo(peer) });
                callback({ error: error.message });
            }
        });

        socket.on('getProducers', (data, callback) => {
            if (!roomExists(socket)) return callback?.({ error: 'Room not found' });

            const { room, peer } = getRoomAndPeer(socket);

            if (isPeerInLobby(peer)) return callback?.({ error: 'In lobby' });

            const { peer_name } = peer || 'undefined';

            log.debug('Get producers', peer_name);

            // send all the current producer to newly joined member (excluding own producers)
            const producerList = room.getProducerListForPeer(socket.id);
            const knownProducerIds = new Set(
                Array.isArray(data?.knownProducerIds)
                    ? data.knownProducerIds
                          .slice(0, producerList.length)
                          .filter((producerId) => typeof producerId === 'string')
                    : []
            );
            const missingProducers = knownProducerIds.size
                ? producerList.filter(({ producer_id }) => !knownProducerIds.has(producer_id))
                : producerList;

            callback ? callback(missingProducers) : socket.emit('newProducers', missingProducers);
        });

        socket.on('getPeerCounts', async ({}, callback) => {
            if (!roomExists(socket)) {
                return callback({ error: 'Room not found' });
            }

            const room = getRoom(socket);

            const peerCounts = room.getPeersCount();

            log.debug('Peer counts', { peerCounts: peerCounts });

            callback({ peerCounts: peerCounts });
        });

        socket.on('cmd', async (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            // Never log the RustDesk credentials
            log.debug('cmd', data.type === 'remoteControlOK' ? { ...data, data: '[redacted]' } : data);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const peer = getPeer(socket);

            if (!room || !peer) return;

            const canUse = (rule) => !room._moderator?.[rule] || room.isAllowedBy(rule, socket.id);

            switch (data.type) {
                case 'privacy':
                    data.peer_id = socket.id;
                    data.peer_name = peer.peer_name;
                    data.active = data.active === true;
                    data.broadcast = true;
                    peer.updatePeerInfo({ type: data.type, status: data.active });
                    break;
                case 'ejectAll':
                    const { peer_name, peer_uuid } = data;
                    const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid);
                    if (!isPresenter) return;
                    // Only the server API (endMeeting) may force a redirect, never a peer
                    delete data.redirect;
                    const ejectMessage = ServerApi.normalizeEjectMessage(data.message);
                    if (ejectMessage) data.message = ejectMessage;
                    else delete data.message;
                    break;
                case 'peerAudio':
                    // Only the owner changes the volume everyone hears, what a listener sets stays on its own device
                    if (!peer.getProducer(data.audioProducerId) || !Number.isFinite(data.volume)) return;
                    data.peer_id = socket.id;
                    data.peer_name = peer.peer_name;
                    data.volumeInputId = `${socket.id}___pVolume`;
                    data.volume = Math.min(1, Math.max(0, data.volume));
                    data.broadcast = true;
                    delete data.audioConsumerId;
                    // Keep producer volume to update consumer on join room...
                    peer.updatePeerInfo({ type: data.type, volume: data.volume * 100 });
                    break;
                case 'remoteControl':
                case 'remoteControlOK':
                case 'remoteControlKO': {
                    // Optional RustDesk handshake: consent relay only, no input is ever proxied by the server
                    if (!config?.features?.remoteControl?.enabled) return;
                    data.from_peer_id = socket.id;
                    data.broadcast = false;
                    delete data.setup_token; // never trust a client supplied token
                    if (data.type === 'remoteControl') {
                        // Only presenters can request remote control
                        if (!isPeerPresenter(socket.room_id, socket.id, data.from_peer_name, data.from_peer_uuid))
                            return;
                        // Lets the participant open the setup page (see /remote-control/setup)
                        if (resolveSetupConfig(config.features.remoteControl.server)) {
                            data.setup_token = createSetupToken(jwtKeys.rcSetup, socket.room_id);
                        }
                    } else if (data.type === 'remoteControlOK') {
                        const { id, password } = data.data || {};
                        if (typeof id !== 'string' || !/^[\w.@:-]{6,64}$/.test(id)) return;
                        if (typeof password !== 'string' || !/^[^\s<>&"'`]{1,64}$/.test(password)) return;
                    }
                    data.from_peer_name = peer.peer_name;
                    break;
                }
                case 'roomEmoji':
                    if (!canUse('reactions_cant_send')) return;
                    data.peer_id = socket.id;
                    data.peer_name = peer.peer_name;
                    data.broadcast = true;
                    break;
                case 'transcriptionAll':
                    if (!canUse('transcription_cant_use')) return;
                    data.data = {
                        ...data.data,
                        peer_id: socket.id,
                        peer_name: peer.peer_name,
                        peer_avatar: peer.peer_avatar || false,
                    };
                    data.broadcast = true;
                    break;
                case 'transcript':
                    if (!canUse('transcription_cant_use')) return;
                    // Bind the author to the sending connection: never trust client supplied identity
                    data.peer_name = peer.peer_name;
                    data.peer_avatar = peer.peer_avatar || false;
                    data.broadcast = true;
                    break;
                case 'roomGif':
                    // GIF reaction overlaid on the sender tile: only KLIPY-enabled rooms, https media, real sender
                    if (!canUse('reactions_cant_send')) return;
                    if (!gifSearchClientConfig || !Validator.isValidRoomGifUrl(data.gif)) return;
                    data.peer_id = socket.id;
                    data.peer_name = peer.peer_name;
                    data.broadcast = true;
                    break;
                case 'geoLocation':
                case 'geoLocationOK':
                case 'geoLocationKO':
                    // Requester/responder identity and reply destination must be the real sender
                    data.from_peer_id = socket.id;
                    data.from_peer_name = peer.peer_name;
                    data.broadcast = false;
                    if (data.peer_id === socket.id) return;
                    if (data.type === 'geoLocation' && !isRoomPresenter(socket.room_id, socket.id)) return;
                    if (geoLocationMode === 'country') {
                        if (data.type === 'geoLocation') {
                            if (!room.getPeer(data.peer_id)) return;
                            geoLocationRequests.add(socket.room_id, socket.id, data.peer_id);
                            break;
                        }
                        const isRequested = geoLocationRequests.take(socket.room_id, data.peer_id, socket.id);
                        if (data.type === 'geoLocationOK') {
                            if (!isRequested) return;
                            // Never relay a position sent by the client: only the country, null when unknown
                            data.data = await getPeerCountry(getIpSocket(socket));
                        }
                    }
                    break;
                default:
                    break;
                //...
            }

            // The transcripts reach only who can read them
            const rule = ['transcript', 'transcriptionAll'].includes(data.type) ? 'transcription_cant_use' : null;
            data.broadcast
                ? room.broadCast(socket.id, 'cmd', data, rule)
                : room.sendTo(data.peer_id, 'cmd', data, rule);

            // A non-cooperating client can ignore the notification: enforce the removal server-side
            if (data.type === 'ejectAll') {
                scheduleForcedDisconnect(io, room, getForcedExitTargets(room, socket.id, data), data.type, log);
            }
        });

        socket.on('roomAction', async (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) {
                log.warn('Room action invalid data', { peer_id: socket.id, room_id: socket.room_id });
                return;
            }

            log.debug('Room action:', { ...data, password: data.password ? '***' : data.password });

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            const room = getRoom(socket);

            switch (data.action) {
                case 'broadcasting':
                    if (!isPresenter) return;
                    room.setIsBroadcasting(data.room_broadcasting);
                    room.broadCast(socket.id, 'roomAction', {
                        action: data.action,
                        room_broadcasting: data.room_broadcasting,
                    });
                    break;
                case 'lock':
                    if (!isPresenter) return;
                    if (typeof data.password !== 'string' || !data.password) return;
                    if (!room.isLocked()) {
                        room.setLocked(true, data.password);
                        room.broadCast(socket.id, 'roomAction', data.action);
                    }
                    break;
                case 'checkPassword': {
                    // Pre-join check, so the sender is not a room member: throttle guesses per IP + room
                    const ip = getIpSocket(socket);
                    const roomData = {
                        room: null,
                        password: 'KO',
                    };
                    if (room.isLocked() && !RoomPassword.isBlocked(ip, room.id)) {
                        if (RoomPassword.passwordMatches(data.password, room.getPassword())) {
                            RoomPassword.recordSuccess(ip, room.id);
                            // The client must re-send 'join': the password only unlocks admission for this socket
                            socket.roomUnlock = { room_id: room.id, password: room.getPassword() };
                            roomData.password = 'OK';
                        } else {
                            RoomPassword.recordFailure(ip, room.id);
                        }
                    }
                    // The sender is not a room member yet, so reply directly on the socket
                    socket.emit('roomPassword', roomData);
                    break;
                }
                case 'unlock':
                    if (!isPresenter) return;
                    room.setLocked(false);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    break;
                case 'globalLobbyOn':
                    if (!room.isGlobalLobbyEnabled()) return;
                    room.setLobbyEnabled(true);
                    break;
                case 'lobbyOn':
                    if (!isPresenter) return;
                    room.setLobbyEnabled(true);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    break;
                case 'lobbyOff':
                    if (!isPresenter) return;
                    room.setLobbyEnabled(false);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    break;
                case 'joinLockOn':
                    if (!isPresenter) return;
                    room.setJoinLocked(true);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    break;
                case 'joinLockOff':
                    if (!isPresenter) return;
                    room.setJoinLocked(false);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    break;
                case 'hostOnlyRecordingOn':
                    if (!isPresenter || featurePolicy.isRecordingLocked()) return;
                    room.setHostOnlyRecording(true);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    syncBreakoutModerator(room);
                    break;
                case 'hostOnlyRecordingOff':
                    if (!isPresenter || featurePolicy.isRecordingLocked()) return;
                    room.setHostOnlyRecording(false);
                    room.broadCast(socket.id, 'roomAction', data.action);
                    syncBreakoutModerator(room);
                    break;
                case 'isBanned':
                    if (!isPresenter) return;
                    log.debug('The user has been banned from the room due to spamming messages', data);
                    room.addBannedPeer(data.peer_uuid);
                    break;
                default:
                    break;
            }
            log.debug('Room status', {
                broadcasting: room.isBroadcasting(),
                locked: room.isLocked(),
                lobby: room.isLobbyEnabled(),
                joinLocked: room.isJoinLocked(),
                hostOnlyRecording: room.isHostOnlyRecording(),
            });
        });

        socket.on('roomLobby', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            const room = getRoom(socket);

            const peer = room.getPeer(socket.id);
            if (!peer) return;
            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if (!isPresenter) return;

            // Clients render lobby avatars: never relay a client supplied one (stored peers are sanitized)
            delete data.peer_avatar;

            log.debug('Room lobby', {
                peer_id: data.peer_id,
                peer_name: data.peer_name,
                peers_id: data.peers_id,
                lobby: data.lobby_status,
                broadcast: data.broadcast,
            });

            const pears_id = data.peers_id ? data.peers_id : [data.peer_id];

            // Also send to all presenters to update lobby UI on there side
            const send_to_pears_id = pears_id.concat(room.getPresenterPeers().map((peer) => peer.id));

            for (const peer_id of send_to_pears_id) {
                room.sendTo(peer_id, 'roomLobby', {
                    ...data,
                    room: { ...room.toJson(peer_id), aiAccess: getAIAccessState(room, peer_id) },
                });
            }

            if (data.lobby_status === 'accept') {
                for (const peer_id of pears_id) {
                    const peer = room.getPeer(peer_id);
                    if (!peer) {
                        log.warn('Lobby accept skipped - peer not found', {
                            peer_id: peer_id,
                            room_id: room.id,
                        });
                        continue;
                    }
                    if (!peer.peer_lobby) continue;

                    peer.updatePeerInfo({ type: 'lobby', status: false });

                    handleJoinWebHook(room.id, room.getSessionId(), peer.peer_info);
                }
                notifyAIAccessManagers(room);
            }

            if (data.lobby_status === 'reject') {
                // A declined peer must not keep a member slot: drop it so it cannot reach any room interface
                for (const peer_id of pears_id) {
                    const lobbyPeer = room.getPeer(peer_id);
                    if (!lobbyPeer || !lobbyPeer.peer_lobby) continue;

                    room.removePeer(peer_id);
                }
            }
        });

        // ####################################################
        // BREAKOUT ROOMS
        // ####################################################

        // Security: breakout operations are always bound to the sender's actual room.
        // Client-supplied mainRoom/targetRoom values are never trusted to select rooms.
        function getBreakoutPrefix(mainRoomId) {
            return `${mainRoomId}_breakout_`;
        }

        function isMainRoomSocket(socket) {
            return typeof socket.room_id === 'string' && !socket.room_id.includes('_breakout_');
        }

        function isOwnBreakoutRoom(mainRoomId, roomId) {
            return typeof roomId === 'string' && roomId.startsWith(getBreakoutPrefix(mainRoomId));
        }

        function getOwnBreakoutRooms(mainRoomId) {
            const rooms = [];
            for (const [roomId, room] of roomList) {
                if (isOwnBreakoutRoom(mainRoomId, roomId)) rooms.push([roomId, room]);
            }
            return rooms;
        }

        function isSocketPresenter(socket) {
            return presenters[socket.room_id]?.[socket.id]?.is_presenter === true;
        }

        // Display name of a breakout room: kept by its main room (it may not exist yet) and
        // copied onto the breakout room itself, so it survives the main room being emptied.
        function setBreakoutRoomName(mainRoom, breakoutRoomId, name) {
            const normalized = mainRoom.setBreakoutRoomName(breakoutRoomId, name);
            const breakoutRoom = roomList.get(breakoutRoomId);
            if (breakoutRoom) breakoutRoom.setDisplayName(normalized);
        }

        function applyBreakoutRoomName(room) {
            const idx = room.id.indexOf('_breakout_');
            if (idx <= 0) return;
            const name = roomList.get(room.id.slice(0, idx))?.getBreakoutRoomName(room.id);
            if (name) room.setDisplayName(name);
        }

        socket.on('getBreakoutRoomsInfo', async (_data, callback) => {
            if (typeof callback !== 'function') return;
            if (!roomExists(socket) || !isMainRoomSocket(socket) || !isSocketPresenter(socket)) return callback([]);

            const mainRoom = socket.room_id;
            const mainRoomObj = getRoom(socket);
            const breakoutRooms = [];
            for (const [roomId, room] of getOwnBreakoutRooms(mainRoom)) {
                const peerNames = [];
                room.getPeers().forEach((peer) => {
                    if (peer.peer_name) peerNames.push(peer.peer_name);
                });
                breakoutRooms.push({
                    room: roomId,
                    name: mainRoomObj?.getBreakoutRoomName(roomId) || room.getDisplayName() || null,
                    peers: room.getPeersCount(),
                    peerNames: peerNames,
                });
            }
            callback(breakoutRooms);
        });

        socket.on('breakoutRoomName', async (dataObject) => {
            if (!roomExists(socket) || !isMainRoomSocket(socket)) return;

            const data = checkXSS(dataObject);
            if (!data || typeof data !== 'object') return;

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);
            if (!isPresenter) return;

            const room = getRoom(socket);
            if (!room || !isOwnBreakoutRoom(socket.room_id, data.breakoutRoom)) return;

            setBreakoutRoomName(room, data.breakoutRoom, data.roomName);
        });

        socket.on('breakoutRoomBroadcast', async (dataObject) => {
            if (!roomExists(socket) || !isMainRoomSocket(socket)) return;

            const data = checkXSS(dataObject);

            log.debug('Breakout room broadcast', data);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            const mainRoom = socket.room_id;
            const { targetRoom, message } = data;
            if (!message) return;

            const msgData = {
                peer_name: data.peer_name,
                message: message,
            };

            if (targetRoom) {
                // Send to a specific breakout room (must belong to the sender's main room)
                if (!isOwnBreakoutRoom(mainRoom, targetRoom)) return;
                const room = roomList.get(targetRoom);
                if (room) room.sendToAll('breakoutRoomMessage', msgData);
            } else {
                // Send to all breakout rooms
                for (const [, room] of getOwnBreakoutRooms(mainRoom)) {
                    room.sendToAll('breakoutRoomMessage', msgData);
                }
            }
        });

        socket.on('breakoutRoomEnd', async (dataObject) => {
            if (!roomExists(socket) || !isMainRoomSocket(socket)) return;

            const data = checkXSS(dataObject);

            log.debug('Breakout room end all', data);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            const mainRoom = socket.room_id;

            // Force all peers in breakout rooms to return to main room
            for (const [, room] of getOwnBreakoutRooms(mainRoom)) {
                room.sendToAll('breakoutRoomEnd', { mainRoom });
            }
            breakoutAccess.clear(mainRoom);
        });

        socket.on('breakoutRoomCountdown', async (dataObject) => {
            if (!roomExists(socket) || !isMainRoomSocket(socket)) return;

            const data = checkXSS(dataObject);

            log.debug('Breakout room countdown', data);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            const mainRoom = socket.room_id;
            const { countdown } = data;
            if (!countdown) return;

            const seconds = Math.min(Math.max(parseInt(countdown) || 0, 0), 300);

            for (const [, room] of getOwnBreakoutRooms(mainRoom)) {
                room.sendToAll('breakoutRoomCountdown', { mainRoom, countdown: seconds });
            }
        });

        socket.on('breakoutRoomHelp', async (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            log.debug('Breakout room help request', data);

            // Only peers actually inside a breakout room may ask for help, and only to its own main room
            const breakoutRoom = socket.room_id;
            const idx = typeof breakoutRoom === 'string' ? breakoutRoom.lastIndexOf('_breakout_') : -1;
            if (idx <= 0) return;
            const mainRoom = breakoutRoom.slice(0, idx);

            const peer = getPeer(socket);
            const peer_name = peer?.peer_name;
            if (!peer_name) return;

            // Send help request to all peers in the main room (presenter will handle it)
            const room = roomList.get(mainRoom);
            if (room) {
                room.sendToAll('breakoutRoomHelp', {
                    peer_name: peer_name,
                    breakoutRoom: breakoutRoom,
                });
            }
        });

        socket.on('breakoutRoom', async (dataObject) => {
            if (!roomExists(socket) || !isMainRoomSocket(socket)) return;

            const data = checkXSS(dataObject);

            log.debug('Breakout room', data);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            const room = getRoom(socket);
            if (!room) return;

            const mainRoom = socket.room_id;

            // Send breakout room assignment to each assigned peer
            const { assignments } = data;
            if (assignments && Array.isArray(assignments)) {
                for (const assignment of assignments) {
                    if (!assignment || typeof assignment !== 'object') continue;
                    const { peerId, breakoutRoom, duration, roomName } = assignment;
                    if (!isOwnBreakoutRoom(mainRoom, breakoutRoom)) continue;
                    if (roomName) setBreakoutRoomName(room, breakoutRoom, roomName);
                    room.sendTo(peerId, 'breakoutRoom', {
                        action: 'assign',
                        breakoutRoom: breakoutRoom,
                        mainRoom: mainRoom,
                        duration: duration || 'unlimited',
                        roomName: roomName || breakoutRoom,
                        breakoutPass: breakoutAccess.issuePass(breakoutRoom, room),
                    });
                }
            }
        });

        // Presenter joining one of its breakout rooms (e.g. after a help request)
        socket.on('getBreakoutPass', async (dataObject, callback) => {
            if (typeof callback !== 'function') return;
            if (!roomExists(socket) || !isMainRoomSocket(socket) || !isSocketPresenter(socket)) return callback({});

            const data = checkXSS(dataObject);
            if (!data || !isOwnBreakoutRoom(socket.room_id, data.breakoutRoom)) return callback({});

            callback({ breakoutPass: breakoutAccess.issuePass(data.breakoutRoom, getRoom(socket)) });
        });

        // ####################################################
        // BREAKOUT ROOMS END
        // ####################################################

        socket.on('peerAction', async (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            log.debug('Peer action', data);

            if (!Validator.isValidData(data)) return;

            const presenterActions = [
                'mute',
                'unmute',
                'hide',
                'unhide',
                'stop',
                'start',
                'noiseOn',
                'noiseOff',
                'noiseToggle',
                'eject',
                'ban',
                'geoLocation',
            ];

            if (presenterActions.some((v) => data.action === v)) {
                const isPresenter = isPeerPresenter(
                    socket.room_id,
                    socket.id,
                    data.from_peer_name,
                    data.from_peer_uuid
                );
                if (!isPresenter) return;
            }

            const room = getRoom(socket);

            // WHIP peers have no socket: eject/ban ends their ingest session server-side
            if (['eject', 'ban'].includes(data.action) && whipServer.isWhipPeer(data.peer_id)) {
                const whipPeer = room.getPeer(data.peer_id);
                if (whipPeer?.isWhip) {
                    whipServer.closeSessionByPeerId(data.peer_id, `${data.action} by presenter`, {
                        ban: data.action === 'ban',
                    });
                }
                return;
            }

            // IP camera peers have no socket: eject stops the camera, ban removes it from the room
            if (['eject', 'ban'].includes(data.action) && room.getPeer(data.peer_id)?.isIpCamera) {
                room.ipCameras.handlePeerAction(data.peer_id, data.action);
                return;
            }

            if (data.action === 'ban') room.addBannedPeer(data.to_peer_uuid, room.getPeer(data.peer_id)?.authUser);

            data.broadcast
                ? room.broadCast(data.peer_id, 'peerAction', data)
                : room.sendTo(data.peer_id, 'peerAction', data);

            // A non-cooperating client can ignore the notification: enforce the removal server-side
            if (['eject', 'ban'].includes(data.action)) {
                scheduleForcedDisconnect(io, room, getForcedExitTargets(room, socket.id, data), data.action, log);
            }
        });

        socket.on('setPresenterRole', async (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            // Only an existing presenter can grant or revoke the presenter role
            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.from_peer_name, data.from_peer_uuid);
            if (!isPresenter) return;

            const room = getRoom(socket);
            if (!room) return;

            const targetPeer = room.getPeer(data.peer_id);
            if (!targetPeer) return;

            const grant = data.action === 'grant';

            // A presenter authenticated from the host configuration cannot be demoted at runtime.
            const targetPresenter = presenters[socket.room_id]?.[data.peer_id];
            if (!grant && targetPresenter?.is_configured_presenter === true) {
                log.debug('setPresenterRole - cannot revoke a configured presenter', {
                    peer_name: targetPeer.peer_name,
                });
                return;
            }

            if (!(socket.room_id in presenters)) presenters[socket.room_id] = Object.create(null);

            if (grant) {
                presenters[socket.room_id][data.peer_id] = {
                    peer_ip: targetPeer.peer_info?.peer_ip || '',
                    peer_name: targetPeer.peer_name,
                    peer_uuid: targetPeer.peer_uuid,
                    is_presenter: true,
                };
            } else if (presenters[socket.room_id]) {
                delete presenters[socket.room_id][data.peer_id];
            }

            targetPeer.updatePeerInfo({ type: 'presenter', status: grant });

            log.debug('setPresenterRole', {
                room_id: socket.room_id,
                from: data.from_peer_name,
                target: targetPeer.peer_name,
                grant: grant,
            });

            // Notify everyone (including the target and the sender) to refresh roles/UI
            room.sendToAll('setPresenterRole', {
                peer_id: data.peer_id,
                peer_name: targetPeer.peer_name,
                is_presenter: grant,
                from_peer_name: data.from_peer_name,
            });
            notifyAIAccess(room, { peerIds: [data.peer_id] });
        });

        socket.on('updatePeerInfo', (dataObject) => {
            if (!roomExists(socket)) return;

            const { room, peer } = getRoomAndPeer(socket);

            if (!peer) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            if (CLIENT_BLOCKED_PEER_INFO_TYPES.has(data.type)) {
                log.warn('Blocked client attempt to update protected peer info field', {
                    room_id: socket.room_id,
                    peer_id: socket.id,
                    type: data.type,
                });
                return;
            }

            if (data.type === 'hand' && data.status && room._moderator?.hand_cant_raise) {
                if (!room.isAllowedBy('hand_cant_raise', socket.id)) return;
            }

            // Bind the update to the sending connection: never trust client supplied identity
            data.room_id = socket.room_id;
            data.peer_id = socket.id;
            data.peer_name = peer.peer_name;
            data.peer_presenter = data.peer_presenter === true && peer.peer_presenter === true;

            peer.updatePeerInfo(data);

            if (data.broadcast) {
                log.debug('updatePeerInfo broadcast data');
                data.type === 'hand'
                    ? room.broadCastRaisedHand(socket.id, 'updatePeerInfo', data)
                    : room.broadCast(socket.id, 'updatePeerInfo', data);
            }
        });

        socket.on('updateRoomNotifications', (dataObject, cb) => {
            if (!roomExists(socket)) return;

            if (config.integrations?.email?.notify !== true) {
                const message =
                    'Email notifications are disabled by the admin. Enable this feature in your self-hosted instance for full functionality.';
                log.debug(message);
                return cb({ error: message });
            }

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            room.updateRoomNotifications(data);

            return cb({ message: true });
        });

        socket.on('updateRoomModerator', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            const moderator = data.moderator;

            if (!moderator || typeof moderator !== 'object') return;

            if (room.featurePolicy?.isLocked(moderator.type)) {
                log.debug('updateRoomModerator blocked: managed by the server owner', { rule: moderator.type });
                return;
            }

            room.updateRoomModerator(moderator);
            room.isModeratorSet = true;
            if (moderator.type === 'screen_cant_share') room.stopGuestScreens();

            switch (moderator.type) {
                case 'video_start_privacy':
                case 'audio_start_muted':
                case 'video_start_hidden':
                case 'noise_suppression_start_off':
                case 'audio_cant_unmute':
                case 'video_cant_unhide':
                case 'screen_cant_share':
                case 'screen_annotations_cant_draw':
                case 'chat_cant_privately':
                case 'chat_cant_publicly':
                case 'chat_cant_save':
                case 'files_cant_share':
                case 'editor_cant_save':
                case 'whiteboard_cant_save':
                case 'media_cant_sharing':
                case 'media_cant_control':
                case 'polls_cant_create':
                case 'chat_cant_use':
                case 'polls_cant_use':
                case 'whiteboard_cant_use':
                case 'editor_cant_use':
                case 'snapshot_cant_take':
                case 'reactions_cant_send':
                case 'hand_cant_raise':
                case 'transcription_cant_use':
                    room.broadCast(socket.id, 'updateRoomModerator', moderator);
                    break;
                default:
                    break;
            }
            syncBreakoutModerator(room);
        });

        socket.on('updateRoomModeratorALL', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            const moderator = data.moderator;

            if (!moderator || typeof moderator !== 'object') return;

            // A presenter that joins sends its saved rules: they must not replace the ones already chosen in this room
            if (data.initial === true && room.isModeratorSet) {
                socket.emit('updateRoomModeratorALL', room._moderator);
                return;
            }

            room.updateRoomModeratorALL(moderator);
            room.isModeratorSet = true;
            room.stopGuestScreens();

            room.broadCast(socket.id, 'updateRoomModeratorALL', room._moderator);
            syncBreakoutModerator(room);
        });

        /**
         * Who can use an AI assistant: { provider, mode, initial } changes the rule of the room,
         * { provider, peer_id, allowed } picks a person for the 'selected' mode.
         */
        socket.on('updateAIAccess', (dataObject, cb) => {
            const callback = typeof cb === 'function' ? cb : () => {};
            if (!roomExists(socket)) return callback({ error: 'Room not found' });

            const { provider, mode, initial, peer_id, allowed } = dataObject || {};
            if (!isAIProvider(provider)) return callback({ error: 'Invalid request' });

            const room = getRoom(socket);
            if (!room.aiAccess.canManage(provider, socket.id, isRoomPresenter(room.id, socket.id))) {
                log.debug('updateAIAccess blocked', { room_id: room.id, peer_id: socket.id, provider });
                return callback({ error: 'Not allowed' });
            }

            const changesMode = mode !== undefined;
            if (changesMode) {
                if (!room.aiAccess.setMode(provider, mode, initial === true)) return callback({ error: 'Not applied' });
            } else {
                const target = typeof peer_id === 'string' ? room.getPeer(peer_id) : null;
                if (!target || target.isMediaOnly || isPeerInLobby(target)) {
                    return callback({ error: 'Participant not found' });
                }
                if (!room.aiAccess.setSelected(provider, peer_id, allowed === true)) {
                    return callback({ error: 'Not allowed' });
                }
            }

            log.debug('updateAIAccess', { room_id: room.id, provider, mode, peer_id, allowed });

            const silent = initial === true;
            notifyAIAccess(room, { silent });
            for (const breakoutRoom of roomList.values()) {
                if (getBreakoutMainRoomId(breakoutRoom.id) !== room.id) continue;
                breakoutRoom.aiAccess.copyPolicies(room.aiAccess);
                notifyAIAccess(breakoutRoom, { silent });
            }
            callback({ success: true });
        });

        socket.on('followMe', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, data.peer_name, data.peer_uuid);

            if (!isPresenter) return;

            log.debug('Follow me', data);

            switch (data.action) {
                case 'toggle':
                    room.setFollowMe(data.status ? { enabled: true, peerId: null, action: null } : null);
                    break;
                case 'pin':
                case 'focus':
                    room.setFollowMe({ enabled: true, peerId: data.peerId, action: data.action });
                    break;
                case 'unpin':
                case 'unfocus':
                    room.setFollowMe({ enabled: true, peerId: null, action: null });
                    break;
                default:
                    break;
            }

            room.broadCast(socket.id, 'followMe', data);
        });

        // KLIPY requires searches to originate from the browser, so joined (non-lobby) peers get the app key.
        socket.on('getGifSearchConfig', (_, cb) => {
            if (typeof cb !== 'function') return;
            if (!roomExists(socket)) return cb(false);
            const { peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return cb(false);
            cb(gifSearchClientConfig);
        });

        // Chat translation capability for joined (non-lobby) peers: flag, limits and language list only.
        socket.on('getChatTranslationConfig', (_, cb) => {
            if (typeof cb !== 'function') return;
            if (!roomExists(socket)) return cb(false);
            const { peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return cb(false);
            cb(chatTranslationClientConfig);
        });

        /**
         * Translate an outgoing chat message into the language picked by the sender.
         * Only a joined peer of the room may use it; the API key stays on the server.
         */
        socket.on('translateChatMessage', async ({ text, language } = {}, cb) => {
            if (typeof cb !== 'function') return;

            if (!roomExists(socket)) return cb({ error: 'Room not found' });
            const { peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return cb({ error: 'Room not found' });
            if (!chatTranslationClient) return cb({ error: 'Chat translation is disabled' });

            const languageName = chatTranslationLib.resolveLanguage(language);
            if (!languageName) return cb({ error: 'Unsupported language' });

            const input = chatTranslationLib.cleanText(text, chatTranslationCfg.maxChars || 1000);
            if (!input) return cb({ error: 'Nothing to translate' });

            if (!chatTranslationLimiter.allow(socket.id)) {
                return cb({ error: 'Too many translation requests, please slow down' });
            }

            try {
                const completion = await chatTranslationClient.chat.completions.create(
                    chatTranslationLib.buildParams(
                        chatTranslationCfg,
                        chatTranslationLib.buildMessages(input, languageName)
                    )
                );
                const translation = (completion.choices?.[0]?.message?.content || '').trim();
                if (!translation) return cb({ error: 'Translation failed' });

                // Never log message content, metadata only.
                log.debug('Chat translation', { room_id: socket.room_id, language, chars: input.length });
                cb({ text: translation, language });
            } catch (error) {
                log.error('Chat translation error', {
                    room_id: socket.room_id,
                    status: error?.status,
                    message: error?.message,
                });
                cb({ error: 'Translation failed' });
            }
        });

        socket.on('getRoomInfo', async (_, cb) => {
            if (!roomExists(socket)) {
                return cb({ error: 'Room not found' });
            }

            const { room, peer } = getRoomAndPeer(socket);

            const { peer_name } = peer || 'undefined';

            log.debug('Send Room Info to', peer_name);

            cb(room.toJson(socket.id));
        });

        socket.on('fileInfo', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            if (!isValidFileName(data.fileName)) {
                log.debug('File name not valid', data);
                return;
            }

            const room = getRoom(socket);

            const peer = getPeer(socket);

            if (!room || !peer) return;

            // Bind the sender to the sending connection: never trust client supplied identity
            data.sender_id = socket.id;
            data.peer_name = peer.peer_name;
            data.peer_avatar = peer.peer_avatar || false;

            if (!data.broadcast && data.peer_id === socket.id) return;

            if (!data.broadcast && !room.canSeePeer(socket.id, data.peer_id)) return;

            if (data.broadcast && room.isBroadcastGuest(socket.id)) return;

            if (!room.canShareFiles(socket.id)) return;

            room.fileTargets.set(socket.id, data.broadcast ? 'all' : data.peer_id);

            log.debug('Send File Info', data);

            data.broadcast ? room.broadCast(socket.id, 'fileInfo', data) : room.sendTo(data.peer_id, 'fileInfo', data);
        });

        socket.on('file', (dataObject) => {
            if (!roomExists(socket)) return;

            if (!Validator.isValidData(dataObject)) return;

            const room = getRoom(socket);

            if (!room) return;

            // Forward only the expected fields, tagged with the real sender
            const data = {
                peer_id: dataObject.peer_id,
                broadcast: !!dataObject.broadcast,
                fileData: dataObject.fileData,
                sender_id: socket.id,
            };

            if (!data.broadcast && data.peer_id === socket.id) return;

            if (!data.broadcast && !room.canSeePeer(socket.id, data.peer_id)) return;

            if (data.broadcast && room.isBroadcastGuest(socket.id)) return;

            if (!room.canShareFiles(socket.id)) return;

            data.broadcast ? room.broadCast(socket.id, 'file', data) : room.sendTo(data.peer_id, 'file', data);
        });

        socket.on('fileAbort', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const peer = getPeer(socket);

            if (!room || !peer) return;

            data.sender_id = socket.id;
            data.peer_name = peer.peer_name;

            const target = room.fileTargets.get(socket.id);
            room.fileTargets.delete(socket.id);

            // A broadcast guest must not interrupt the files the presenters are sending to others
            if (room.isBroadcastGuest(socket.id) && target !== 'all') {
                if (target) room.sendTo(target, 'fileAbort', data);
                return;
            }

            room.broadCast(socket.id, 'fileAbort', data);
        });

        socket.on('receiveFileAbort', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            const peer = getPeer(socket);

            if (!room || !peer) return;

            data.sender_id = socket.id;
            data.peer_name = peer.peer_name;

            // A broadcast guest can stop only a file sent privately to them, not the one sent to everyone
            if (room.isBroadcastGuest(socket.id)) {
                for (const [sender_id, target] of room.fileTargets) {
                    if (target === socket.id) room.sendTo(sender_id, 'receiveFileAbort', data);
                }
                return;
            }

            room.broadCast(socket.id, 'receiveFileAbort', data);
        });

        socket.on('shareVideoAction', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            if (data.action == 'open' && !isValidHttpURL(data.video_url)) {
                log.debug('Video src not valid', data);
                return;
            }

            log.debug('Share video: ', data);

            const room = getRoom(socket);
            const peer = getPeer(socket);

            if (!room || !peer) return;

            // Identity comes from server state: never trust or relay client-sent name/uuid
            delete data.peer_uuid;
            data.peer_name = peer.peer_name;

            // Enforce the moderator "everyone can't share media" rule server-side, and in broadcast mode
            // viewers can only watch: they can't open, control or close shared media for others.
            // With "media_cant_control", guests can't play/pause/seek, close or replace media shared by
            // someone else. The presenter is exempt because they own/toggle these settings.
            const moderator = room._moderator || {};
            if (room.featurePolicy?.isOff('media_cant_sharing')) {
                log.debug('shareVideoAction blocked: off on this server', { peer_name: data.peer_name });
                return;
            }
            const isBroadcasting = room.isBroadcasting();
            const share = room.shareMediaData || {};
            const ownsShare = share.from_peer_id === socket.id;
            const controlsOthersShare =
                moderator.media_cant_control && !ownsShare && (data.action !== 'open' || share.action === 'open');
            if (moderator.media_cant_sharing || isBroadcasting || controlsOthersShare) {
                const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer.peer_name, peer.peer_uuid);
                if (!isPresenter) {
                    log.debug('shareVideoAction blocked for non presenter', {
                        peer_name: data.peer_name,
                        reason: isBroadcasting
                            ? 'broadcasting'
                            : moderator.media_cant_sharing
                              ? 'media_cant_sharing'
                              : 'media_cant_control',
                    });
                    return;
                }
            }

            // Lets receivers of a private share route their playback sync back to the sharer
            data.from_peer_id = socket.id;

            let payload = data;

            if (data.action == 'sync') {
                if (!room.updateShareMediaPlayback(data)) return;
                payload = {
                    action: 'sync',
                    peer_id: data.peer_id,
                    peer_name: data.peer_name,
                    from_peer_id: socket.id,
                    paused: data.paused,
                    time: data.time,
                };
            } else {
                room.updateShareMedia(data);
            }

            payload.peer_id == 'all'
                ? room.broadCast(socket.id, 'shareVideoAction', payload)
                : room.sendTo(payload.peer_id, 'shareVideoAction', payload);
        });

        const isWhiteboardBlocked = (room) =>
            !!room._moderator?.whiteboard_cant_use && !room.isAllowedBy('whiteboard_cant_use', socket.id);

        socket.on('wbCanvasToJson', (dataObject) => {
            if (!roomExists(socket)) return;

            // Security: cap whiteboard payload size. Fabric canvas JSON should comfortably
            // fit in well under 2 MB; anything larger is either accidental (huge embedded
            // images) or an attempt to abuse the broadcast channel as cheap amplification.
            const rawSize =
                typeof dataObject === 'string' ? dataObject.length : dataObject ? JSON.stringify(dataObject).length : 0;
            if (rawSize > 2_000_000) {
                log.debug('wbCanvasToJson blocked: payload too large', { size: rawSize });
                return;
            }

            const room = getRoom(socket);

            // Security: require the sender to be an actual joined peer of the room.
            // Without this a socket that only called `createRoom` (which sets socket.room_id
            // before the "already exists" check) could broadcast whiteboard payloads to all
            // real peers without ever joining the room / appearing in the attendee list.
            const peer = room.getPeer(socket.id);
            if (!peer) {
                log.debug('wbCanvasToJson blocked: sender is not a joined peer', {
                    room_id: socket.room_id,
                    socket_id: socket.id,
                });
                return;
            }

            // Security: when the whiteboard is locked, only the presenter may overwrite
            // the shared canvas. The lock state is server-authoritative and does not
            // depend on the client toggling its local `wbIsLock` flag.
            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if ((!isPresenter && room.getWhiteboardLock()) || isWhiteboardBlocked(room)) {
                log.debug('wbCanvasToJson blocked: whiteboard is locked and sender is not presenter', {
                    peer_name: peer.peer_info?.peer_name,
                });
                return;
            }

            const data = checkXSS(dataObject);

            // Security: strip fabric `image` objects whose `src` is not a safe http(s) URL
            // or `data:image/*` URI. This prevents SSRF probes (http://127.0.0.1, AWS IMDS,
            // 192.168/10/172.16/8 ranges…) and dangerous schemes (javascript:, file:, blob:)
            // from being rendered by every other peer's browser.
            const sanitized = Validator.sanitizeWbCanvasJson(data, ({ src }) => {
                log.debug('wbCanvasToJson dropped unsafe image src', { src });
            });

            // const objLength = bytesToSize(Object.keys(data).length);

            // log.debug('Send Whiteboard canvas JSON', { length: objLength });

            room.broadCast(socket.id, 'wbCanvasToJson', sanitized);
        });

        socket.on('whiteboardObject', (dataObject) => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);
            const peer = room.getPeer(socket.id);
            if (!peer || !dataObject || typeof dataObject !== 'object') return;

            let rawSize;
            try {
                rawSize = JSON.stringify(dataObject).length;
            } catch (_) {
                return;
            }
            if (rawSize > 2_000_000) return;

            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if ((!isPresenter && room.getWhiteboardLock()) || isWhiteboardBlocked(room)) return;

            const data = checkXSS(dataObject);
            if (!['upsert', 'remove'].includes(data.action)) return;
            if (typeof data.object_id !== 'string' || data.object_id.length > 200) return;

            if (data.action === 'upsert') {
                if (!data.object || typeof data.object !== 'object') return;
                const sanitized = Validator.sanitizeWbCanvasJson({ objects: [data.object] });
                if (sanitized.objects.length !== 1) return;
                data.object = sanitized.objects[0];
                data.object.wbId = data.object_id;
                data.object.wbAuthor = String(peer.peer_info?.peer_name || 'Participant').slice(0, 40);
                data.object.wbAuthorId = socket.id;
            } else {
                delete data.object;
            }

            room.broadCast(socket.id, 'whiteboardObject', data);
        });

        socket.on('whiteboardPointer', (dataObject) => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);
            if (!room.getWhiteboardParticipantNames()) return;
            const peer = room.getPeer(socket.id);
            if (!peer || !dataObject || typeof dataObject !== 'object') return;

            const now = Date.now();
            if (dataObject.active && now - (socket.lastWhiteboardPointerAt || 0) < 25) return;
            socket.lastWhiteboardPointerAt = now;

            const x = Number(dataObject.x);
            const y = Number(dataObject.y);
            if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 100_000 || Math.abs(y) > 100_000) return;

            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if ((!isPresenter && room.getWhiteboardLock()) || isWhiteboardBlocked(room)) return;

            room.broadCast(socket.id, 'whiteboardPointer', {
                peer_id: socket.id,
                peer_name: String(peer.peer_info?.peer_name || 'Participant').slice(0, 40),
                x,
                y,
                active: Boolean(dataObject.active),
            });
        });

        socket.on('whiteboardAction', (dataObject) => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);

            // Security: require the sender to be an actual joined peer of the room
            // (see wbCanvasToJson above for rationale).
            const peer = room.getPeer(socket.id);
            if (!peer) {
                log.debug('whiteboardAction blocked: sender is not a joined peer', {
                    room_id: socket.room_id,
                    socket_id: socket.id,
                });
                return;
            }

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            // Security: whiteboardAction mutates global whiteboard state (clear / undo / redo /
            // bgcolor / lock / unlock) for every other peer. Only the presenter is allowed
            // to trigger these. Verify against server-known peer identity, not client-supplied
            // peer_name / peer_uuid (which are attacker-controlled in the request body).
            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if (!isPresenter || isWhiteboardBlocked(room)) {
                log.debug('whiteboardAction blocked: sender is not presenter', {
                    action: data.action,
                    peer_name: peer.peer_info?.peer_name,
                });
                return;
            }

            // Overwrite the broadcast peer_name with the server-known value so a presenter
            // can't be tricked into proxying an HTML payload supplied in the request body
            // (the client renders `data.peer_name` inside a SweetAlert toast).
            data.peer_name = peer.peer_info?.peer_name || data.peer_name;

            // Track lock state server-side so late-joining peers / future requests are
            // gated even if the presenter never re-toggles the button.
            if (data.action === 'lock') room.setWhiteboardLock(true);
            if (data.action === 'unlock') room.setWhiteboardLock(false);
            if (data.action === 'participantNames') {
                data.status = Boolean(data.status);
                room.setWhiteboardParticipantNames(data.status);
            }

            log.debug('Whiteboard', data);
            room.broadCast(socket.id, 'whiteboardAction', data);
        });

        // Video drawing overlay: relay temporary strokes and persist screen annotations.
        socket.on('videoDrawing', (dataObject) => {
            if (!roomExists(socket)) return;
            const data = checkXSS(dataObject);
            const room = getRoom(socket);
            const peer = room.getPeer(socket.id);
            if (!peer) return;

            if (!room.isScreenProducer(data.producerId)) return;

            const producerOwnerId = room.getProducerOwnerId(data.producerId);
            if (data.type === 'permissions') {
                if (socket.id !== producerOwnerId || typeof data.allowed !== 'boolean') return;
                if (data.allowed) room.videoDrawingPermissions.delete(data.producerId);
                else room.videoDrawingPermissions.set(data.producerId, false);
                const permissions = { type: 'permissions', producerId: data.producerId, allowed: data.allowed };
                socket.emit('videoDrawing', permissions);
                room.broadCast(socket.id, 'videoDrawing', permissions);
                return;
            }
            if (socket.id !== producerOwnerId && room.videoDrawingPermissions?.get(data.producerId) === false) return;
            if (
                room._moderator.screen_annotations_cant_draw &&
                !isPeerPresenter(socket.room_id, socket.id, peer.peer_name, peer.peer_uuid)
            ) {
                return;
            }

            const requestedDrawerId = data.drawerId;
            data.drawerId = socket.id;
            data.peer_name = peer.peer_info?.peer_name || peer.peer_name;

            if (data.type === 'laser') {
                if (
                    !Array.isArray(data.points) ||
                    data.points.length !== 1 ||
                    !data.points.every(
                        (point) =>
                            point &&
                            Number.isFinite(point.x) &&
                            Number.isFinite(point.y) &&
                            point.x >= 0 &&
                            point.x <= 1 &&
                            point.y >= 0 &&
                            point.y <= 1
                    )
                )
                    return;
                room.broadCast(socket.id, 'videoDrawing', {
                    type: 'laser',
                    producerId: data.producerId,
                    drawerId: socket.id,
                    peer_name: data.peer_name,
                    points: data.points,
                    end: Boolean(data.end),
                });
                return;
            }

            if (data.type === 'annotation') {
                const { action, annotationId, producerId } = data;
                const annotations = room.getVideoDrawingAnnotations(producerId);

                if (action === 'clear') {
                    const clearAll = socket.id === producerOwnerId;
                    for (const [id, annotation] of annotations) {
                        if (clearAll || annotation.drawerId === socket.id) annotations.delete(id);
                    }
                    room.broadCast(socket.id, 'videoDrawing', {
                        type: 'annotation',
                        action,
                        producerId,
                        drawerId: socket.id,
                        clearAll,
                    });
                    return;
                }

                const validAnnotationId =
                    typeof annotationId === 'string' && annotationId.length > 0 && annotationId.length <= 100;
                const validPoints =
                    Array.isArray(data.points) &&
                    data.points.length >= 2 &&
                    data.points.length <= 2048 &&
                    data.points.every(
                        (point) =>
                            point &&
                            Number.isFinite(point.x) &&
                            Number.isFinite(point.y) &&
                            point.x >= 0 &&
                            point.x <= 1 &&
                            point.y >= 0 &&
                            point.y <= 1
                    );
                const annotation = annotations.get(annotationId);

                if (action === 'move') {
                    if (
                        !validAnnotationId ||
                        !validPoints ||
                        !annotation ||
                        (socket.id !== annotation.drawerId && socket.id !== producerOwnerId)
                    ) {
                        return;
                    }
                    annotation.points = data.points;
                    room.broadCast(socket.id, 'videoDrawing', {
                        type: 'annotation',
                        action,
                        producerId,
                        annotationId,
                        points: data.points,
                    });
                    return;
                }

                if (action === 'delete') {
                    if (
                        !validAnnotationId ||
                        !annotation ||
                        (socket.id !== annotation.drawerId && socket.id !== producerOwnerId)
                    ) {
                        return;
                    }
                    annotations.delete(annotationId);
                    room.broadCast(socket.id, 'videoDrawing', {
                        type: 'annotation',
                        action,
                        producerId,
                        annotationId,
                    });
                    return;
                }

                const validTool = ['pencil', 'highlighter', 'circle', 'rectangle', 'diamond', 'arrow'].includes(
                    data.tool
                );
                const validColor = typeof data.color === 'string' && /^#[0-9a-f]{6}$/i.test(data.color);
                const validWidth = Number.isFinite(data.width) && data.width >= 0.001 && data.width <= 0.05;
                const restoring = action === 'restore';
                const validRequestedDrawerId =
                    typeof requestedDrawerId === 'string' &&
                    requestedDrawerId.length > 0 &&
                    requestedDrawerId.length <= 100;
                if (
                    (action !== 'create' && !restoring) ||
                    (restoring && (socket.id !== producerOwnerId || !validRequestedDrawerId)) ||
                    !validAnnotationId ||
                    !validTool ||
                    !validColor ||
                    !validWidth ||
                    !validPoints ||
                    annotations.has(annotationId) ||
                    annotations.size >= 500
                ) {
                    return;
                }

                const newAnnotation = {
                    type: 'annotation',
                    action: 'create',
                    producerId,
                    annotationId,
                    drawerId: restoring ? requestedDrawerId : socket.id,
                    peer_name: data.peer_name,
                    tool: data.tool,
                    color: data.color,
                    width: data.width,
                    points: data.points,
                };
                annotations.set(annotationId, newAnnotation);
                room.broadCast(socket.id, 'videoDrawing', newAnnotation);
                return;
            }

            if (data.type === 'text') {
                const { action, annotationId, producerId } = data;
                const annotations = room.getVideoTextAnnotations(producerId);
                const validAnnotationId =
                    typeof annotationId === 'string' && annotationId.length > 0 && annotationId.length <= 100;
                const validPosition =
                    Number.isFinite(data.x) &&
                    Number.isFinite(data.y) &&
                    data.x >= 0 &&
                    data.x <= 1 &&
                    data.y >= 0 &&
                    data.y <= 1;
                const getTextStyle = (fallback = {}) => {
                    const style = {
                        color: data.color ?? fallback.color ?? '#ffffff',
                        fontSize: data.fontSize ?? fallback.fontSize ?? 16,
                        bold: data.bold ?? fallback.bold ?? false,
                        italic: data.italic ?? fallback.italic ?? false,
                        boxWidth: data.boxWidth ?? fallback.boxWidth ?? 0.35,
                        underline: data.underline ?? fallback.underline ?? false,
                        strikethrough: data.strikethrough ?? fallback.strikethrough ?? false,
                        textAlign: data.textAlign ?? fallback.textAlign ?? 'left',
                        backgroundColor: data.backgroundColor ?? fallback.backgroundColor ?? 'transparent',
                        rotation: data.rotation ?? fallback.rotation ?? 0,
                    };
                    return typeof style.color === 'string' &&
                        /^#[0-9a-f]{6}$/i.test(style.color) &&
                        [12, 16, 20, 24, 32].includes(style.fontSize) &&
                        typeof style.bold === 'boolean' &&
                        typeof style.italic === 'boolean' &&
                        Number.isFinite(style.boxWidth) &&
                        style.boxWidth >= 0.15 &&
                        style.boxWidth <= 0.8 &&
                        typeof style.underline === 'boolean' &&
                        typeof style.strikethrough === 'boolean' &&
                        ['left', 'center', 'right'].includes(style.textAlign) &&
                        typeof style.backgroundColor === 'string' &&
                        (style.backgroundColor === 'transparent' || /^#[0-9a-f]{6}$/i.test(style.backgroundColor)) &&
                        [-45, -30, -15, 0, 15, 30, 45].includes(style.rotation)
                        ? style
                        : null;
                };

                if (action === 'create' || action === 'restore') {
                    const restoring = action === 'restore';
                    const textStyle = getTextStyle();
                    const validRequestedDrawerId =
                        typeof requestedDrawerId === 'string' &&
                        requestedDrawerId.length > 0 &&
                        requestedDrawerId.length <= 100;
                    if (
                        (restoring && (socket.id !== producerOwnerId || !validRequestedDrawerId)) ||
                        !validAnnotationId ||
                        typeof data.text !== 'string' ||
                        data.text.length === 0 ||
                        data.text.length > 1000 ||
                        !textStyle ||
                        !validPosition ||
                        annotations.has(annotationId) ||
                        annotations.size >= 200
                    ) {
                        return;
                    }
                    const newAnnotation = {
                        type: 'text',
                        action: 'create',
                        producerId,
                        annotationId,
                        drawerId: restoring ? requestedDrawerId : socket.id,
                        peer_name: data.peer_name,
                        text: data.text,
                        x: data.x,
                        y: data.y,
                        ...textStyle,
                    };
                    annotations.set(annotationId, newAnnotation);
                    room.broadCast(socket.id, 'videoDrawing', newAnnotation);
                    return;
                } else if (action === 'draft') {
                    // Live typing preview: relayed only, never stored
                    const textStyle = getTextStyle();
                    if (
                        !validAnnotationId ||
                        typeof data.text !== 'string' ||
                        data.text.length > 1000 ||
                        !textStyle ||
                        !validPosition
                    ) {
                        return;
                    }
                    room.broadCast(socket.id, 'videoDrawing', {
                        type: 'text',
                        action,
                        producerId,
                        annotationId,
                        drawerId: socket.id,
                        peer_name: data.peer_name,
                        text: data.text,
                        x: data.x,
                        y: data.y,
                        ...textStyle,
                    });
                    return;
                } else if (action === 'clear') {
                    if (socket.id !== producerOwnerId) return;
                    room.clearVideoTextAnnotations(producerId);
                } else {
                    if (!validAnnotationId) return;
                    const annotation = annotations.get(annotationId);
                    if (!annotation || (socket.id !== annotation.drawerId && socket.id !== producerOwnerId)) return;
                    if (action === 'update') {
                        const textStyle = getTextStyle(annotation);
                        if (
                            typeof data.text !== 'string' ||
                            data.text.length === 0 ||
                            data.text.length > 1000 ||
                            !textStyle
                        ) {
                            return;
                        }
                        Object.assign(annotation, { text: data.text, ...textStyle });
                        Object.assign(data, textStyle);
                    } else if (action === 'move') {
                        if (!validPosition) return;
                        annotation.x = data.x;
                        annotation.y = data.y;
                    } else if (action === 'delete') {
                        annotations.delete(annotationId);
                    } else {
                        return;
                    }
                }
                room.broadCast(socket.id, 'videoDrawing', data);
                return;
            }

            if (data.type !== undefined && data.type !== 'pen') return;
            if (!Array.isArray(data.paths) || data.paths.length === 0 || data.paths.length > 128) return;
            // log.debug('Video drawing', data);
            room.broadCast(socket.id, 'videoDrawing', data);
        });

        socket.on('setVideoOff', (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const { room, peer } = getRoomAndPeer(socket);
            if (!room || !peer) return;

            log.debug('Video off', peer.peer_name);

            // Persist peer_video=false so new participants joining later
            // can correctly see the videoOff tile (e.g. after a VideoAI avatar is stopped)
            peer.updatePeerInfo({ type: 'video', status: false });

            // Security: relay the server-side peer_info (token-free, identity bound to this socket),
            // never the client payload, which may carry peer_token or a forged identity
            room.broadCastPeerInfo(socket.id, 'setVideoOff', (peer_info) => ({ ...peer_info, peer_id: socket.id }));
        });

        socket.on('recordingAction', async (dataObject) => {
            if (!roomExists(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const room = getRoom(socket);

            // Resolve sender from server-side state — never trust client-supplied identity
            const peer = room.getPeer(socket.id);
            if (!peer) return;

            if (featurePolicy.isRecordingOff()) return;

            // If host-only recording is enabled, only the presenter may broadcast recording state
            if (room.isHostOnlyRecording()) {
                const isPresenter = isPeerPresenter(
                    socket.room_id,
                    socket.id,
                    peer.peer_info?.peer_name,
                    peer.peer_info?.peer_uuid
                );
                if (!isPresenter) return;
            }

            // Override client-supplied identity with server-side values to prevent spoofing
            data.peer_name = peer.peer_info?.peer_name;
            data.peer_id = socket.id;

            log.debug('Recording action', data);

            room.broadCast(socket.id, 'recordingAction', data);
        });

        // Issue a short-lived, single-use token for streaming this participant's RTCStats dump.
        socket.on('getRtcStatsToken', (dataObject, cb) => {
            const callback = typeof cb === 'function' ? cb : () => {};

            if (!rtcStats.enabled) return callback({ error: 'RTCStats disabled' });
            if (!roomExists(socket)) return callback({ error: 'Room not found' });

            const { room, peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return callback({ error: 'Not allowed' });

            const now = Date.now();
            if (!rtcStats.canIssueToken(socket.rtcStatsTokenAt, now)) return callback({ error: 'Too many requests' });
            socket.rtcStatsTokenAt = now;

            const peerName = peer.peer_info?.peer_name;
            const peerUuid = peer.peer_info?.peer_uuid;

            try {
                callback(
                    rtcStats.createToken({
                        roomId: room.id,
                        roomSessionId: room.getSessionId(),
                        peerUuid,
                        sessionId: socket.id,
                        presenter: isPeerPresenter(socket.room_id, socket.id, peerName, peerUuid),
                    })
                );
            } catch (err) {
                log.error('RTCStats token error', err.message);
                callback({ error: 'RTCStats unavailable' });
            }
        });

        // Issue the upload capability for one new browser recording synced to the server (/recSync*).
        // The file name is generated here, so a token can only ever write the file it was issued for.
        socket.on('getRecUploadToken', (dataObject, cb) => {
            const callback = typeof cb === 'function' ? cb : () => {};

            if (!serverRecordingEnabled || featurePolicy.isRecordingOff()) {
                return callback({ error: 'Recording disabled' });
            }
            if (!roomExists(socket)) return callback({ error: 'Room not found' });

            const { room, peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return callback({ error: 'Not allowed' });

            const peerName = peer.peer_info?.peer_name;
            const peerUuid = peer.peer_info?.peer_uuid;
            if (room.isBanned(peerUuid, peer.authUser)) return callback({ error: 'Not allowed' });

            if (room.isHostOnlyRecording() && !isPeerPresenter(socket.room_id, socket.id, peerName, peerUuid)) {
                return callback({ error: 'Only the host can record' });
            }

            const sessionId = room.getSessionId();
            const fileName = createRecFileName(room.id, sessionId, dataObject?.dateTime);
            if (sanitizeFilename(fileName) !== fileName || !Validator.isValidRecFileNameFormat(fileName)) {
                return callback({ error: 'Recording is not supported for this room name' });
            }

            const token = createRecUploadToken({
                roomId: room.id,
                sessionId,
                fileName,
                peerUuid,
                authUser: peer.authUser,
            });

            log.debug('Recording upload token issued', { room_id: room.id, peer_name: peerName, fileName });

            callback({ fileName, token });
        });

        socket.on('serverRecording', (dataObject, cb) => {
            const callback = typeof cb === 'function' ? cb : () => {};

            if (!roomExists(socket)) return callback({ error: 'Room not found' });
            if (!serverSideRecordingEnabled) return callback({ error: 'Server-side recording is disabled' });

            const action = dataObject?.action;
            if (!['start', 'stop', 'status'].includes(action)) return callback({ error: 'Invalid action' });

            const { room, peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return callback({ error: 'Not allowed' });

            if (action === 'status') return callback(room.getServerRecordingState());

            // Resolve identity from server-side state; host-only recording restricts it to presenters
            const peerName = peer.peer_info?.peer_name || peer.peer_name;
            const isPresenter = isPeerPresenter(socket.room_id, socket.id, peerName, peer.peer_info?.peer_uuid);
            if (room.isHostOnlyRecording() && !isPresenter) {
                return callback({ error: 'Only the host can manage the recording' });
            }

            try {
                if (action === 'start') {
                    return callback(startRoomServerRecording(room, peerName) || { error: 'Recording unavailable' });
                }
                stopRoomServerRecording(room, peerName);
                return callback({ active: false });
            } catch (error) {
                log.error('Server-side recording action failed', { room_id: room.id, action, error: error.message });
                return callback({ error: `Unable to ${action} the server recording` });
            }
        });

        socket.on('refreshParticipantsCount', () => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);

            const peerCounts = room.getPeersCount();

            const data = {
                room_id: socket.room_id,
                peer_id: socket.id,
                peer_counts: peerCounts,
                chat_peer_counts: room.getChatPeersCount(),
            };
            log.debug('Refresh Participants count', data);
            room.broadCast(socket.id, 'refreshParticipantsCount', data);
        });

        socket.on('message', (dataObject) => {
            if (!roomExists(socket)) return;

            // Same limit as editChatMessage
            if (typeof dataObject?.peer_msg !== 'string' || dataObject.peer_msg.length > 100000) return;

            const data = checkXSS(dataObject, ['peer_msg']);

            if (!Validator.isValidData(data) || !data.peer_msg?.trim()) return;

            const { room, peer } = getRoomAndPeer(socket);

            const { peer_name } = peer || 'undefined';

            const realPeer = data.peer_name === peer_name;

            if (!realPeer) {
                log.warn('Fake message detected', {
                    ip: getIpSocket(socket),
                    realFrom: peer_name,
                    fakeFrom: data.peer_name,
                    msg: data.peer_msg,
                });
                return;
            }

            // Bind the sender to the sending connection: never trust client supplied identity
            data.peer_id = socket.id;
            data.peer_avatar = peer?.peer_avatar || false;

            log.debug('message', data);

            // Enforce moderator chat restrictions server-side
            const isPublicMessage = data.to_peer_id === 'all';
            const aiProvider = Object.keys(AI_PROVIDERS).find((key) => AI_PROVIDERS[key].name === data.to_peer_id);
            if (aiProvider) {
                if (getAIDenial(socket, aiProvider)) return;
            } else if (room._moderator) {
                if (room._moderator.chat_cant_use && !room.isAllowedBy('chat_cant_use', socket.id)) {
                    log.debug('Blocking message: the moderator left the chat to the presenters', { peer_name });
                    return;
                }
                if (isPublicMessage && room._moderator.chat_cant_publicly) {
                    log.debug('Blocking public message: disabled by moderator', { peer_name });
                    return;
                }
                if (!isPublicMessage && room._moderator.chat_cant_privately) {
                    log.debug('Blocking private message: disabled by moderator', { peer_name });
                    return;
                }
            }

            // Public message written before this peer joined: deliver it to that peer only
            const { deliver_to } = data;
            delete data.deliver_to;
            if (isPublicMessage && deliver_to) {
                if (room.getAdmittedPeerIds().includes(deliver_to))
                    room.sendTo(deliver_to, 'message', data, 'chat_cant_use');
                return;
            }

            if (!isPublicMessage && !room.canSeePeer(socket.id, data.to_peer_id)) {
                log.debug('Blocking private message: broadcast guests can only write to presenters', { peer_name });
                return;
            }

            data.to_peer_id == 'all'
                ? room.broadCast(socket.id, 'message', data, 'chat_cant_use')
                : room.sendTo(data.to_peer_id, 'message', data, 'chat_cant_use');
        });

        socket.on('chatTyping', (dataObject) => {
            if (!roomExists(socket)) return;

            if (config.ui?.buttons?.chat?.chatTyping === false) return;

            if (!dataObject || typeof dataObject.to_peer_id !== 'string' || typeof dataObject.isTyping !== 'boolean') {
                return;
            }

            const { to_peer_id, isTyping } = dataObject;

            if (['ChatGPT', 'DeepSeek'].includes(to_peer_id)) return;

            // Throttle "typing" signals per socket, "stopped" signals are always relayed
            const now = Date.now();
            if (isTyping) {
                if (now - (socket._lastChatTyping || 0) < 1000) return;
                socket._lastChatTyping = now;
            }

            const { room, peer } = getRoomAndPeer(socket);
            if (!room || !peer) return;

            const isPublic = to_peer_id === 'all';

            if (room._moderator) {
                if (room._moderator.chat_cant_use && !room.isAllowedBy('chat_cant_use', socket.id)) return;
                if (isPublic ? room._moderator.chat_cant_publicly : room._moderator.chat_cant_privately) return;
            }

            if (!isPublic && !room.canSeePeer(socket.id, to_peer_id)) return;

            const data = {
                peer_id: socket.id,
                peer_name: peer.peer_name,
                peer_avatar: peer.peer_avatar || false,
                to_peer_id: isPublic ? 'all' : to_peer_id,
                isTyping,
            };

            isPublic
                ? room.broadCast(socket.id, 'chatTyping', data, 'chat_cant_use')
                : room.sendTo(to_peer_id, 'chatTyping', data, 'chat_cant_use');
        });

        socket.on('chatReaction', (dataObject) => {
            if (!roomExists(socket)) return;
            const data = checkXSS(dataObject);
            if (!Validator.isValidData(data)) return;
            const { room } = getRoomAndPeer(socket);
            if (room._moderator?.chat_cant_use && !room.isAllowedBy('chat_cant_use', socket.id)) return;
            room.broadCast(socket.id, 'chatReaction', data, 'chat_cant_use');
        });

        socket.on('deleteChatMessage', (dataObject) => {
            if (!roomExists(socket)) return;

            if (!dataObject || typeof dataObject.msg_id !== 'string' || typeof dataObject.to_peer_id !== 'string') {
                return;
            }

            const { msg_id, to_peer_id } = dataObject;

            if (['ChatGPT', 'DeepSeek'].includes(to_peer_id)) return;

            const { room, peer } = getRoomAndPeer(socket);
            if (!room || !peer) return;

            // Message ids are generated client-side as `${peer_id}_${Date.now()}`: guests can only delete their own
            // messages for everyone, presenters also those of the others
            const isAuthor = msg_id.startsWith(`${socket.id}_`);
            const isAllowed = isAuthor || isPeerPresenter(socket.room_id, socket.id, peer.peer_name, peer.peer_uuid);

            if (!msg_id || msg_id.length > 256 || !isAllowed) {
                log.warn('Unauthorized chat message delete attempt', { ip: getIpSocket(socket), msg_id });
                return;
            }

            const isPublic = to_peer_id === 'all';

            const data = {
                msg_id,
                peer_id: socket.id,
                to_peer_id: isPublic ? 'all' : to_peer_id,
                by_presenter: !isAuthor,
            };

            log.debug('deleteChatMessage', data);

            isPublic
                ? room.broadCast(socket.id, 'deleteChatMessage', data)
                : room.sendTo(to_peer_id, 'deleteChatMessage', data);
        });

        socket.on('editChatMessage', (dataObject) => {
            if (!roomExists(socket)) return;

            if (
                !dataObject ||
                typeof dataObject.msg_id !== 'string' ||
                typeof dataObject.to_peer_id !== 'string' ||
                typeof dataObject.peer_msg !== 'string'
            ) {
                return;
            }

            const { msg_id, to_peer_id } = dataObject;

            // Message ids are generated client-side as `${peer_id}_${Date.now()}`: only the author can edit
            if (msg_id.length > 256 || !msg_id.startsWith(`${socket.id}_`)) {
                log.warn('Unauthorized chat message edit attempt', { ip: getIpSocket(socket), msg_id });
                return;
            }

            if (['ChatGPT', 'DeepSeek'].includes(to_peer_id)) return;

            if (dataObject.peer_msg.length > 100000) return;
            const { peer_msg } = checkXSS({ peer_msg: dataObject.peer_msg }, ['peer_msg']);
            if (typeof peer_msg !== 'string' || !peer_msg.trim()) return;

            const { room, peer } = getRoomAndPeer(socket);
            if (!room || !peer) return;

            const isPublic = to_peer_id === 'all';

            if (room._moderator) {
                if (room._moderator.chat_cant_use && !room.isAllowedBy('chat_cant_use', socket.id)) return;
                if (isPublic && room._moderator.chat_cant_publicly) return;
                if (!isPublic && room._moderator.chat_cant_privately) return;
            }

            if (!isPublic && !room.canSeePeer(socket.id, to_peer_id)) return;

            const data = {
                msg_id,
                peer_id: socket.id,
                to_peer_id: isPublic ? 'all' : to_peer_id,
                peer_msg,
            };

            log.debug('editChatMessage', { msg_id, peer_id: socket.id, to_peer_id: data.to_peer_id });

            isPublic
                ? room.broadCast(socket.id, 'editChatMessage', data, 'chat_cant_use')
                : room.sendTo(to_peer_id, 'editChatMessage', data, 'chat_cant_use');
        });

        socket.on('getChatGPT', async ({ time, room, name, prompt, context: clientContext }, cb) => {
            if (!roomExists(socket)) {
                return cb({ message: 'Room not found' });
            }

            const denial = getAIDenial(socket, 'chatGPT');
            if (denial) return cb({ message: denial });

            if (!config?.integrations?.chatGPT?.enabled) {
                return cb({ message: 'ChatGPT integration is disabled. Please try again later!' });
            }

            // https://platform.openai.com/docs/api-reference/completions/create
            try {
                const request = prepareAIRequest(socket, prompt, clientContext);
                if (request.error) return cb({ message: request.error });
                const context = request.history;

                // Add the prompt to the context
                context.push({ role: 'user', content: prompt });

                // Call OpenAI's API to generate response (with retry on transient 5xx errors)
                const MAX_RETRIES = 3;
                let completion;
                for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
                    try {
                        completion = await chatGPT.chat.completions.create(getChatGPTParams(context));
                        break; // success
                    } catch (retryError) {
                        const isTransient = retryError.status >= 500 && retryError.status < 600;
                        if (isTransient && attempt < MAX_RETRIES) {
                            const delay = Math.pow(2, attempt) * 500; // 1s, 2s backoff
                            log.warn(
                                `ChatGPT transient error (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms`,
                                {
                                    status: retryError.status,
                                    message: retryError.message,
                                }
                            );
                            await new Promise((resolve) => setTimeout(resolve, delay));
                        } else {
                            throw retryError;
                        }
                    }
                }

                // Extract the assistant's response
                const message = completion.choices[0].message.content.trim();
                if (!message) {
                    throw new Error('ChatGPT returned an empty response.');
                }

                // Add response to context
                context.push({ role: 'assistant', content: message });

                // Log the conversation details
                log.debug('ChatGPT Response', {
                    time,
                    room,
                    name,
                    prompt,
                    response: message,
                    context,
                });

                // Callback response to client
                cb({ message, context });
            } catch (error) {
                if (error.name === 'APIError') {
                    log.error('ChatGPT', {
                        name: error.name,
                        status: error.status,
                        message: error.message,
                        code: error.code,
                        type: error.type,
                    });
                    return cb({ message: `ChatGPT API Error: ${error.message}` });
                } else {
                    // Handle general errors
                    log.error('ChatGPT Error', error);
                    cb({ message: `Error: ${error.message}` });
                }
            }
        });

        socket.on('getDeepSeek', async ({ time, room, name, prompt, context: clientContext }, cb) => {
            if (!roomExists(socket)) {
                return cb({ message: 'Room not found' });
            }

            const denial = getAIDenial(socket, 'deepSeek');
            if (denial) return cb({ message: denial });

            if (!config?.integrations?.deepSeek?.enabled) {
                return cb({ message: 'DeepSeek integration is disabled. Please try again later!' });
            }

            try {
                const request = prepareAIRequest(socket, prompt, clientContext);
                if (request.error) return cb({ message: request.error });
                const context = request.history;

                // Add the prompt to the context
                context.push({ role: 'user', content: prompt });

                // Call DeepSeek's API to generate response
                const response = await axios.post(
                    `${config?.integrations?.deepSeek?.basePath}chat/completions`,
                    {
                        model: config?.integrations?.deepSeek?.model || 'deepseek-v4-flash',
                        messages: context,
                        max_tokens: config?.integrations?.deepSeek?.max_tokens || 1024,
                        temperature: config?.integrations?.deepSeek?.temperature || 0.7,
                    },
                    {
                        headers: {
                            Authorization: `Bearer ${config?.integrations?.deepSeek?.apiKey}`,
                            'Content-Type': 'application/json',
                        },
                        timeout: config?.integrations?.deepSeek?.timeout || 120000,
                    }
                );

                // Extract the assistant's response
                // Reasoning models (e.g. deepseek-reasoner) may return text in `reasoning_content`
                const choice = response.data?.choices?.[0];
                const message = (choice?.message?.content || choice?.message?.reasoning_content || '').trim();
                if (!message) {
                    log.warn('DeepSeek empty response', {
                        finishReason: choice?.finish_reason,
                        data: response.data,
                    });
                    throw new Error('DeepSeek returned an empty response.');
                }

                // Add response to context
                context.push({ role: 'assistant', content: message });

                // Log the conversation details
                log.debug('DeepSeek Response', {
                    time,
                    room,
                    name,
                    prompt,
                    response: message,
                    context,
                });

                // Send the response back to the client
                cb({ message, context });
            } catch (error) {
                // Handle API-specific errors
                if (error.response) {
                    log.error('DeepSeek API Error', {
                        status: error.response.status,
                        data: error.response.data,
                    });
                    return cb({ message: `DeepSeek API Error: ${error.response.data?.message || error.message}` });
                }

                // Handle general errors
                log.error('DeepSeek Error', error);
                cb({ message: `Error: ${error.message}` });
            }
        });

        // https://platform.openai.com/docs/api-reference/audio/createTranscription
        // Whisper speech-to-text (OpenAI API or any OpenAI-compatible self-hosted server)
        socket.on('getWhisperTranscription', async ({ audio, mimeType, language }, cb) => {
            if (!roomExists(socket)) {
                return cb({ error: 'Room not found' });
            }

            const whisper = config?.integrations?.whisper;
            if (!whisper?.enabled) {
                return cb({ error: 'Whisper transcription is disabled. Please try again later!' });
            }

            const room = getRoom(socket);
            if (room._moderator?.transcription_cant_use && !room.isAllowedBy('transcription_cant_use', socket.id)) {
                return cb({ error: 'Transcription is not allowed' });
            }

            try {
                const maxBytes = whisper.maxAudioBytes || 25 * 1024 * 1024;

                let buffer;
                try {
                    buffer = decodeAudioPayload(audio, maxBytes);
                } catch (err) {
                    if (err.message === 'Empty audio payload') return cb({ text: '' });
                    if (err.message === 'Audio segment too large') return cb({ error: err.message });
                    throw err;
                }

                const type = typeof mimeType === 'string' && mimeType.startsWith('audio/') ? mimeType : 'audio/webm';
                const ext = resolveAudioExtension(type);

                const FormData = require('form-data');
                const form = new FormData();
                form.append('file', buffer, { filename: `audio.${ext}`, contentType: type });
                form.append('model', whisper.model || 'whisper-1');
                form.append('response_format', 'verbose_json');

                const lang = typeof language === 'string' && language ? language : whisper.language;
                if (lang) form.append('language', lang);

                const headers = { ...form.getHeaders() };
                if (whisper.apiKey) headers['Authorization'] = `Bearer ${whisper.apiKey}`;

                const base = (whisper.basePath || 'https://api.openai.com/v1/').replace(/\/?$/, '/');
                const url = `${base}audio/transcriptions`;

                const response = await axios.post(url, form, {
                    headers,
                    timeout: 30000,
                    maxBodyLength: Infinity,
                    maxContentLength: Infinity,
                });

                const raw = response.data && (response.data.text || response.data.transcript);
                const rawText = typeof raw === 'string' ? raw.trim() : '';

                // Filter out Whisper hallucinations that occur on silent/near-silent audio
                const segments = Array.isArray(response.data?.segments) ? response.data.segments : [];
                const text = filterTranscript(rawText, segments);

                log.debug('Whisper transcription', { language: lang || 'auto', bytes: buffer.length, text });

                cb({ text });
            } catch (error) {
                log.error('Whisper transcription error', error?.response?.data || error.message);
                cb({ error: `Whisper error: ${error?.response?.data?.error?.message || error.message}` });
            }
        });

        const videoAIService = createVideoAIService(config?.integrations?.videoAI, axios, log);

        // https://docs.liveavatar.com/reference/list_public_avatars_v1_avatars_public_get
        // https://docs.liveavatar.com/reference/list_user_avatars_v1_avatars_get
        // https://anam.ai/docs/api-reference/avatars/list-avatars
        socket.on('getAvatarList', async ({ provider }, cb) => {
            try {
                const data = await videoAIService.getAvatarList(provider);
                cb({ response: { avatars: data.avatars }, provider: data.provider });
            } catch (error) {
                cb({
                    error:
                        error.response?.status === 500
                            ? 'Internal server error'
                            : error.normalizedMessage || error.message,
                });
            }
        });

        // https://docs.liveavatar.com/reference/list_voices_v1_voices_get
        // https://anam.ai/docs/api-reference/voices/list-voices
        socket.on('getVoiceList', async ({ provider }, cb) => {
            try {
                const data = await videoAIService.getVoiceList(provider);
                cb({ response: { voices: data.voices }, provider: data.provider });
            } catch (error) {
                cb({
                    error:
                        error.response?.status === 500
                            ? 'Internal server error'
                            : error.normalizedMessage || error.message,
                });
            }
        });

        // https://docs.liveavatar.com/reference/get_voice_preview_by_id_v1_voices__voice_id__preview_get
        // https://anam.ai/docs/api-reference/voices/list-voices
        socket.on('previewVoice', async ({ voice_id, provider }, cb) => {
            try {
                const data = await videoAIService.previewVoice(provider, voice_id);
                if (data.audio) return cb({ audio: data.audio });
                cb({ error: 'No audio preview available for this voice' });
            } catch (error) {
                cb({ error: error.normalizedMessage || 'Voice preview not available' });
            }
        });

        // https://docs.liveavatar.com/reference/create_session_token_v1_sessions_token_post
        // https://anam.ai/docs/api-reference/sessions/create-session-token
        socket.on('createSessionToken', async ({ quality, avatar_id, voice_id, avatar_model, provider }, cb) => {
            if (!roomExists(socket)) return;
            try {
                const data = await videoAIService.createSessionToken(provider, {
                    quality,
                    avatarId: avatar_id,
                    voiceId: voice_id,
                    avatarModel: avatar_model,
                });
                cb(data);
            } catch (error) {
                cb({
                    error:
                        error.response?.status === 500
                            ? 'Internal server error'
                            : error.normalizedMessage || error.message,
                });
            }
        });

        // https://docs.liveavatar.com/reference/start_session_v1_sessions_start_post
        // https://anam.ai/docs/javascript-sdk/reference/basic-usage
        socket.on('startSession', async ({ session_token, provider }, cb) => {
            if (!roomExists(socket)) return;
            try {
                const data = await videoAIService.startSession(provider, session_token);
                return cb(data);
            } catch (error) {
                return cb({
                    error:
                        error.response?.status === 500
                            ? 'Internal server error'
                            : error.normalizedMessage || error.message,
                });
            }
        });

        socket.on('talkToOpenAI', async ({ text, context: clientContext }, cb) => {
            if (!roomExists(socket)) return;

            if (!config?.integrations?.videoAI?.enabled) return cb({ error: 'Video AI seems disabled, try later!' });

            // It spends the same OpenAI tokens as the ChatGPT chat
            const denial = getAIDenial(socket, 'chatGPT');
            if (denial) return cb({ error: denial });

            try {
                const request = prepareAIRequest(socket, text, clientContext);
                if (request.error) return cb({ error: request.error });
                const context = request.history;

                const systemLimit = config?.integrations?.videoAI?.systemLimit;
                const arr = getChatGPTParams([
                    ...context,
                    { role: 'system', content: systemLimit },
                    { role: 'user', content: text },
                ]);
                const MAX_RETRIES = 3;
                let chatCompletion;
                for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
                    try {
                        chatCompletion = await chatGPT.chat.completions.create(arr);
                        break; // success
                    } catch (retryError) {
                        const isTransient = retryError.status >= 500 && retryError.status < 600;
                        if (isTransient && attempt < MAX_RETRIES) {
                            const delay = Math.pow(2, attempt) * 500; // 1s, 2s backoff
                            log.warn(
                                `talkToOpenAI transient error (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms`,
                                {
                                    status: retryError.status,
                                    message: retryError.message,
                                }
                            );
                            await new Promise((resolve) => setTimeout(resolve, delay));
                        } else {
                            throw retryError;
                        }
                    }
                }
                const chatText = chatCompletion.choices[0].message.content;
                context.push({ role: 'user', content: text });
                context.push({ role: 'assistant', content: chatText });

                const data = { response: chatText, context: context };

                log.debug('talkToOpenAI', data);

                cb(data);
            } catch (error) {
                log.error('talkToOpenAI', error.response?.data || error.message);
                cb({
                    error:
                        error.response?.data?.message ||
                        (error.response?.status === 500 ? 'Internal server error' : error.message),
                });
            }
        });

        // https://docs.liveavatar.com/reference/stop_session_v1_sessions_stop_post
        // https://anam.ai/docs/api-reference/sessions/stop-session
        socket.on('stopSession', async ({ session_id, provider }, cb) => {
            if (!roomExists(socket)) return;
            try {
                const data = await videoAIService.stopSession(provider, session_id);
                return cb(data);
            } catch (error) {
                return cb({
                    error:
                        error.response?.status === 500
                            ? 'Internal server error'
                            : error.normalizedMessage || error.message,
                });
            }
        });

        socket.on('getRTMP', async ({}, cb) => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);

            const rtmpFiles = await room.getRTMP(rtmpDir);

            cb(rtmpFiles);
        });

        // Presenter-only: mint a per-room WHIP token so OBS, FFmpeg or another meeting can publish here
        socket.on('getWhipToken', (_, cb) => {
            if (typeof cb !== 'function') return;
            if (!roomExists(socket)) return cb({ error: 'Room not found' });
            if (!whipServer.enabled) return cb({ error: 'WHIP is not enabled on this server' });

            const { room, peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return cb({ error: 'Unauthorized' });

            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if (!isPresenter) return cb({ error: 'Unauthorized' });

            try {
                const token = whipServer.createToken({ roomId: room.id });
                log.debug('WHIP token created from room', { room_id: room.id, peer_name: peer.peer_name });
                cb({ token, path: `/whip/${encodeURIComponent(room.id)}` });
            } catch (error) {
                log.warn('WHIP token from room failed', error.message);
                cb({ error: 'Unable to create a WHIP token' });
            }
        });

        /**
         * IP cameras (RTSP), presenters only. The camera URL never leaves the server unredacted.
         * @param {Object} data
         * @param {string} data.action - 'list' | 'add' | 'start' | 'stop' | 'remove'
         * @param {string} [data.id] - Camera id (start, stop, remove)
         * @param {string} [data.name] - Camera display name (add)
         * @param {string} [data.url] - rtsp:// or rtsps:// URL (add)
         * @param {Function} cb - { cameras } or { error }
         */
        socket.on('ipCamera', async (data, cb) => {
            if (typeof cb !== 'function') return;
            if (!roomExists(socket)) return cb({ error: 'Room not found' });
            if (!Validator.isValidData(data) || Array.isArray(data)) return cb({ error: 'Invalid request' });

            const { room, peer } = getRoomAndPeer(socket);
            if (!room || !peer || isPeerInLobby(peer)) return cb({ error: 'Unauthorized' });
            if (!room.ipCameras.enabled) return cb({ error: 'IP cameras are not enabled on this server' });

            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if (!isPresenter) return cb({ error: 'Unauthorized' });

            const { action } = data;
            const id = typeof data.id === 'string' ? data.id : '';

            // Throttle the actions that start network connections or processes
            if (action !== 'list') {
                const now = Date.now();
                if (now - (socket.lastIpCameraActionAt || 0) < 500) {
                    return cb({ error: 'Too many requests, try again in a moment' });
                }
                socket.lastIpCameraActionAt = now;
            }

            try {
                switch (action) {
                    case 'list':
                        break;
                    case 'add':
                        await room.ipCameras.add(
                            {
                                name: typeof data.name === 'string' ? data.name : '',
                                url: typeof data.url === 'string' ? data.url : '',
                            },
                            { addedBy: peer.peer_name }
                        );
                        break;
                    case 'start':
                        await room.ipCameras.start(id);
                        break;
                    case 'stop':
                        room.ipCameras.stop(id);
                        break;
                    case 'remove':
                        room.ipCameras.remove(id);
                        break;
                    default:
                        return cb({ error: 'Invalid request' });
                }
                if (action !== 'list') {
                    log.debug('IP camera action', { room_id: room.id, action, by: peer.peer_name });
                }
                cb({ cameras: room.ipCameras.list() });
            } catch (error) {
                if (!(error instanceof IpCamera.IpCameraError)) {
                    log.error('IP camera request failed', { room_id: room.id, action, error: error.message });
                }
                cb({
                    error: error instanceof IpCamera.IpCameraError ? error.message : 'IP camera request failed',
                    cameras: room.ipCameras.list(),
                });
            }
        });

        socket.on('startRTMP', async (dataObject, cb) => {
            if (!roomExists(socket)) return;

            if (!rtmpEnabled || !rtmpCfg.fromFile) {
                log.warn('startRTMP rejected: RTMP file streaming is disabled');
                return cb(false);
            }

            const totalActive = getRtmpTotalActiveStreamsCount();
            if (rtmpCfg && totalActive >= rtmpCfg.maxStreams) {
                log.warn('RTMP max streams reached', { total: totalActive, maxStreams: rtmpCfg.maxStreams });
                return cb(false);
            }

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return cb(false);

            const { peer_name, peer_uuid, file } = data;
            const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid);
            if (!isPresenter) return cb(false);

            const room = getRoom(socket);

            const DEFAULT_HOST = 'localhost';
            const host = config?.ngrok?.enabled
                ? DEFAULT_HOST
                : socket?.handshake?.headers?.host?.split(':')[0] || DEFAULT_HOST;

            const customRtmpUrl = data.customRtmpUrl || null;

            const rtmp = await room.startRTMP(socket.id, room, host, 1935, `${rtmpDir}/${file}`, customRtmpUrl);

            log.debug('startRTMP - rtmpTotalActiveStreamsCount ---->', getRtmpTotalActiveStreamsCount());

            cb(rtmp);
        });

        socket.on('stopRTMP', async () => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);

            const peer = room.getPeer(socket.id);
            if (!peer) return;
            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if (!isPresenter) return;

            await room.stopRTMP();

            log.debug('stopRTMP - rtmpTotalActiveStreamsCount ---->', getRtmpTotalActiveStreamsCount());
        });

        socket.on('endOrErrorRTMP', async () => {
            if (!roomExists(socket)) return;

            log.debug('endRTMP - rtmpTotalActiveStreamsCount ---->', getRtmpTotalActiveStreamsCount());
        });

        socket.on('startRTMPfromURL', async (dataObject, cb) => {
            if (!roomExists(socket)) return;

            if (!rtmpEnabled || !rtmpCfg.fromUrl) {
                log.warn('startRTMPfromURL rejected: RTMP URL streaming is disabled');
                return cb(false);
            }

            const totalActive = getRtmpTotalActiveStreamsCount();
            if (rtmpCfg && totalActive >= rtmpCfg.maxStreams) {
                log.warn('RTMP max streams reached', { total: totalActive, maxStreams: rtmpCfg.maxStreams });
                return cb(false);
            }

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return cb(false);

            const { peer_name, peer_uuid, inputVideoURL } = data;
            const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid);
            if (!isPresenter) return cb(false);

            const room = getRoom(socket);

            const DEFAULT_HOST = 'localhost';
            const host = config?.integrations?.ngrok?.enabled
                ? DEFAULT_HOST
                : socket?.handshake?.headers?.host?.split(':')[0] || DEFAULT_HOST;

            const customRtmpUrl = data.customRtmpUrl || null;

            const rtmp = await room.startRTMPfromURL(socket.id, room, host, 1935, inputVideoURL, customRtmpUrl);

            log.debug('startRTMPfromURL - rtmpTotalActiveStreamsCount ---->', getRtmpTotalActiveStreamsCount());

            cb(rtmp);
        });

        socket.on('stopRTMPfromURL', async () => {
            if (!roomExists(socket)) return;

            const room = getRoom(socket);

            const peer = room.getPeer(socket.id);
            if (!peer) return;
            const isPresenter = isPeerPresenter(
                socket.room_id,
                socket.id,
                peer.peer_info?.peer_name,
                peer.peer_info?.peer_uuid
            );
            if (!isPresenter) return;

            await room.stopRTMPfromURL();

            log.debug('stopRTMPfromURL - rtmpTotalActiveStreamsCount ---->', getRtmpTotalActiveStreamsCount());
        });

        socket.on('endOrErrorRTMPfromURL', async () => {
            if (!roomExists(socket)) return;

            log.debug('endRTMPfromURL - rtmpTotalActiveStreamsCount ---->', getRtmpTotalActiveStreamsCount());
        });

        socket.on('createPoll', (dataObject) => {
            if (!roomExists(socket)) return;

            if (RoomPolls.isThrottled(socket)) return;

            const data = RoomPolls.parseInput(dataObject, checkXSS);

            if (!data) return;

            const { question, options } = data;

            const room = getRoom(socket);

            if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', socket.id)) return;

            if (!room.canAddPoll()) {
                log.debug('createPoll blocked: max polls per room reached', { room_id: socket.room_id });
                return;
            }

            // Enforce the moderator "only presenter can create/edit/delete polls" rule server-side.
            if (room._moderator && room._moderator.polls_cant_create) {
                const peer = room.getPeer(socket.id);
                const isPresenter = isPeerPresenter(
                    socket.room_id,
                    socket.id,
                    peer?.peer_info?.peer_name,
                    peer?.peer_info?.peer_uuid
                );
                if (!isPresenter) {
                    log.debug('createPoll blocked by moderator rule (polls_cant_create)', {
                        peer_name: peer?.peer_info?.peer_name,
                    });
                    return;
                }
            }

            const newPoll = {
                question: question,
                options: options,
                voters: new Map(),
            };

            const roomPolls = room.getPolls();

            roomPolls.push(newPoll);
            room.sendToAll('updatePolls', room.convertPolls(roomPolls), 'polls_cant_use');
            log.debug('[Poll] createPoll', { room_id: socket.room_id, polls: roomPolls.length });
        });

        socket.on('vote', (dataObject) => {
            if (!roomExists(socket)) return;

            if (!Validator.isValidData(dataObject)) return;

            if (RoomPolls.isThrottled(socket)) return;

            const { room, peer } = getRoomAndPeer(socket);

            if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', socket.id)) return;

            const { peer_name } = peer || socket.id;

            const roomPolls = room.getPolls();

            if (!Validator.isValidArrayIndex(dataObject.pollIndex, roomPolls)) return;

            const poll = roomPolls[dataObject.pollIndex];
            // The client sends back one of the (already sanitized) stored options
            if (poll && poll.voters instanceof Map && poll.options.includes(dataObject.option)) {
                poll.voters.set(peer_name, dataObject.option);
                room.sendToAll('updatePolls', room.convertPolls(roomPolls), 'polls_cant_use');
                log.debug('[Poll] vote', { room_id: socket.room_id, pollIndex: dataObject.pollIndex });
            }
        });

        socket.on('updatePoll', () => {
            if (!roomExists(socket)) return;

            if (RoomPolls.isThrottled(socket)) return;

            const room = getRoom(socket);

            if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', socket.id)) return;

            const roomPolls = room.getPolls();

            // Snapshot for the requester (sent on join), not a room broadcast
            if (roomPolls.length > 0) {
                socket.emit('updatePolls', room.convertPolls(roomPolls));
                log.debug('[Poll] updatePoll', { room_id: socket.room_id, polls: roomPolls.length });
            }
        });

        socket.on('editPoll', (dataObject) => {
            if (!roomExists(socket)) return;

            if (RoomPolls.isThrottled(socket)) return;

            const pollInput = RoomPolls.parseInput(dataObject, checkXSS);

            if (!pollInput) return;

            const { question, options } = pollInput;

            const { index } = dataObject;

            const room = getRoom(socket);

            if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', socket.id)) return;

            // Enforce the moderator "only presenter can create/edit/delete polls" rule server-side.
            if (room._moderator && room._moderator.polls_cant_create) {
                const peer = room.getPeer(socket.id);
                const isPresenter = isPeerPresenter(
                    socket.room_id,
                    socket.id,
                    peer?.peer_info?.peer_name,
                    peer?.peer_info?.peer_uuid
                );
                if (!isPresenter) {
                    log.debug('editPoll blocked by moderator rule (polls_cant_create)', {
                        peer_name: peer?.peer_info?.peer_name,
                    });
                    return;
                }
            }

            const roomPolls = room.getPolls();

            if (!Validator.isValidArrayIndex(index, roomPolls)) return;

            if (roomPolls[index]) {
                roomPolls[index].question = question;
                roomPolls[index].options = options;
                room.sendToAll('updatePolls', room.convertPolls(roomPolls), 'polls_cant_use');
                log.debug('[Poll] editPoll', { room_id: socket.room_id, index });
            }
        });

        socket.on('deletePoll', async (dataObject) => {
            if (!roomExists(socket)) return;

            if (RoomPolls.isThrottled(socket)) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data)) return;

            const { index, peer_name, peer_uuid } = data;

            const room = getRoom(socket);

            if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', socket.id)) return;

            // Enforce the moderator "only presenter can create/edit/delete polls" rule server-side.
            if (room._moderator && room._moderator.polls_cant_create) {
                const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid);
                if (!isPresenter) {
                    log.debug('deletePoll blocked by moderator rule (polls_cant_create)', { peer_name });
                    return;
                }
            }

            const roomPolls = room.getPolls();

            if (!Validator.isValidArrayIndex(index, roomPolls)) return;

            if (roomPolls[index]) {
                roomPolls.splice(index, 1);
                room.sendToAll('updatePolls', room.convertPolls(roomPolls), 'polls_cant_use');
                log.debug('[Poll] deletePoll', { room_id: socket.room_id, polls: roomPolls.length });
            }
        });

        // ####################################################
        // ROOM QUIZZES (server-authoritative state)
        // ####################################################

        /**
         * Quiz identity of a peer, built from server-side state only (never from the client payload):
         * the answers follow the peer name (unique in the room, kept across a page reload), the
         * creator rights the connection (peer_uuid is shared with the room, so it is not a secret).
         * @param {string} peer_id socket id
         * @param {object} peer
         * @returns {object} { key, ownerKey, name }
         */
        function getQuizViewer(peer_id, peer) {
            return {
                key: 'n:' + String(peer?.peer_name),
                ownerKey: 's:' + peer_id,
                name: peer?.peer_name,
                // Sanitized by Peer (http(s) only), already shared with the room
                avatar: peer?.peer_info?.peer_avatar || '',
            };
        }

        /**
         * @param {string} room_id
         * @param {string} peer_id socket id
         * @param {object} peer
         * @returns {boolean} presenter of the room, checked with the server-stored peer identity
         */
        function isQuizPresenter(room_id, peer_id, peer) {
            return isPeerPresenter(room_id, peer_id, peer?.peer_info?.peer_name, peer?.peer_info?.peer_uuid);
        }

        /**
         * Handle room quizzes. Lobby peers never get here (socket middleware).
         * @param {Object} data
         * @param {string} data.action - 'list' | 'create' | 'start' | 'answer' | 'reveal' | 'next' | 'finish' | 'delete'.
         * @param {string} [data.quiz_id] - Target quiz (every action but list and create).
         * @param {string} [data.title] - Quiz title (create).
         * @param {string} [data.mode] - 'step' (one question at a time) | 'all' (create).
         * @param {boolean} [data.anonymous] - Only the presenters see the names (create).
         * @param {Object[]} [data.questions] - [{ question, options, correct }] (create).
         * @param {number} [data.question] - Question index (answer).
         * @param {number} [data.option] - Option index, -1 to retract the answer (answer).
         */
        socket.on('quiz', async (data) => {
            // Quiz texts are plain text (rendered with textContent), normalized by RoomQuizzes instead of checkXSS
            if (!roomExists(socket)) return;
            if (!Validator.isValidData(data) || Array.isArray(data)) return;

            const room_id = socket.room_id;
            const { room, peer } = getRoomAndPeer(socket);
            if (!room || !peer || isPeerInLobby(peer) || peer.isMediaOnly) return;
            if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', socket.id)) return;

            const { action, quiz_id } = data;

            // Throttle: every accepted action is broadcast to the whole room
            const now = Date.now();
            if (now - (socket.lastQuizActionAt || 0) < 100) return;
            socket.lastQuizActionAt = now;

            const viewer = getQuizViewer(socket.id, peer);
            const isPresenter = isQuizPresenter(room_id, socket.id, peer);
            const replyError = (message) => socket.emit('quiz', { action: 'error', message });
            const canManage = (quiz) => RoomQuizzes.isCreator(quiz, viewer.ownerKey) || isPresenter;

            try {
                switch (action) {
                    case 'list': {
                        socket.emit('quiz', {
                            action: 'list',
                            quizzes: RoomQuizzes.list(room).map((quiz) =>
                                RoomQuizzes.toPublic(quiz, viewer, isPresenter)
                            ),
                        });
                        break;
                    }
                    case 'create': {
                        // Same moderator rule as the polls: "only presenters can create polls"
                        if (room._moderator?.polls_cant_create && !isPresenter) {
                            return replyError('The moderator does not allow non-presenters to create quizzes');
                        }
                        const { quiz, error } = RoomQuizzes.create(room, data, viewer);
                        if (error) return replyError(error);
                        log.debug('[Quiz] created', { room_id, quiz_id: quiz.id });
                        broadcastQuiz(room, room_id, quiz, { created_by: socket.id });
                        break;
                    }
                    case 'answer': {
                        // Managers see the correct options live: only the participants answer
                        if (isPresenter) return replyError('Invalid request');
                        const { quiz, error } = RoomQuizzes.answer(room, quiz_id, viewer, data.question, data.option);
                        if (error) return replyError(error);
                        scheduleQuizBroadcast(room, room_id, quiz);
                        break;
                    }
                    case 'start':
                    case 'reveal':
                    case 'next':
                    case 'finish': {
                        const quiz = RoomQuizzes.get(room, quiz_id);
                        if (!quiz) return replyError('Quiz not found');
                        if (!canManage(quiz)) return;
                        const { error } = RoomQuizzes[action](quiz);
                        if (error) return replyError(error);
                        log.debug('[Quiz] ' + action, { room_id, quiz_id });
                        broadcastQuiz(room, room_id, quiz, { event: action, by: socket.id });
                        break;
                    }
                    case 'delete': {
                        const quiz = RoomQuizzes.get(room, quiz_id);
                        if (!quiz) return replyError('Quiz not found');
                        if (!canManage(quiz)) return;
                        RoomQuizzes.remove(room, quiz_id);
                        cancelQuizBroadcast(quiz_id);
                        room.sendToAll('quiz', { action: 'delete', quiz_id, deleted_by: socket.id });
                        break;
                    }
                    default:
                        break;
                }
            } catch (err) {
                log.error('Quiz', err.message);
            }
        });

        /**
         * Send a quiz update to every admitted peer of the room, serialized per recipient:
         * the managers (creator or presenter) get the answers, the others only what was revealed.
         * @param {object} room
         * @param {string} room_id
         * @param {object} quiz internal quiz
         * @param {object} [extra] extra fields
         */
        function broadcastQuiz(room, room_id, quiz, extra = {}) {
            // This update carries the latest state: a pending batched one is no longer needed
            cancelQuizBroadcast(quiz.id);
            // Results computed once for the whole room, then serialized per recipient
            const summary = RoomQuizzes.summarize(quiz);
            for (const peer_id of room.getAdmittedPeerIds()) {
                const peer = room.getPeer(peer_id);
                if (!peer || peer.isMediaOnly) continue;
                if (room._moderator?.polls_cant_use && !room.isAllowedBy('polls_cant_use', peer_id)) continue;
                room.send(peer_id, 'quiz', {
                    action: 'update',
                    quiz: RoomQuizzes.toPublic(
                        quiz,
                        getQuizViewer(peer_id, peer),
                        isQuizPresenter(room_id, peer_id, peer),
                        summary
                    ),
                    ...extra,
                });
            }
        }

        /**
         * Answers are sent to the whole room: a burst of answers (everyone answering at once) is
         * batched into one update per quiz instead of one room broadcast per answer.
         * @param {object} room
         * @param {string} room_id
         * @param {object} quiz internal quiz
         */
        function scheduleQuizBroadcast(room, room_id, quiz) {
            if (quizBroadcastTimers.has(quiz.id)) return;
            const timer = setTimeout(() => {
                quizBroadcastTimers.delete(quiz.id);
                // Deleted or room closed meanwhile
                if (RoomQuizzes.get(room, quiz.id) !== quiz || roomList.get(room_id) !== room) return;
                try {
                    broadcastQuiz(room, room_id, quiz);
                } catch (err) {
                    log.error('Quiz broadcast', err.message);
                }
            }, QUIZ_ANSWER_BATCH_MS);
            timer.unref?.();
            quizBroadcastTimers.set(quiz.id, timer);
        }

        // Room collaborative editor

        // Security: the editor lock and presenter-only actions are enforced server-side;
        // clients only mirror the state and must never be trusted to enforce it.
        const getEditorSender = () => {
            if (!roomExists(socket)) return null;
            const room = getRoom(socket);
            const peer = room.getPeer(socket.id);
            if (!peer) return null;
            const peer_name = peer.peer_info?.peer_name;
            const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer.peer_info?.peer_uuid);
            return { room, peer_name, isPresenter };
        };

        const isEditorReadOnly = ({ room, isPresenter }) =>
            (!isPresenter && room.getEditorLock()) ||
            (!!room._moderator?.editor_cant_use && !room.isAllowedBy('editor_cant_use', socket.id));

        socket.on('editorChange', (dataObject) => {
            const sender = getEditorSender();
            if (!sender) return;

            if (isEditorReadOnly(sender)) {
                log.debug('editorChange blocked: editor is locked and sender is not presenter', {
                    peer_name: sender.peer_name,
                });
                return;
            }

            //const data = checkXSS(dataObject);
            const data = dataObject;

            if (!Validator.isValidData(data)) return;

            sender.room.broadCast(socket.id, 'editorChange', data);
        });

        socket.on('editorActions', (dataObject) => {
            const sender = getEditorSender();
            if (!sender) return;

            const data = checkXSS(dataObject);

            if (!Validator.isValidData(data) || typeof data.action !== 'string') return;

            const { room, isPresenter, peer_name } = sender;

            // Participants may only clean the shared editor while it is unlocked.
            const allowed = !isEditorReadOnly(sender) && (isPresenter || data.action === 'clean');
            if (!['open', 'close', 'clean', 'lock', 'unlock'].includes(data.action) || !allowed) {
                log.debug('editorActions blocked', { action: data.action, peer_name, isPresenter });
                return;
            }

            if (data.action === 'lock') room.setEditorLock(true);
            if (data.action === 'unlock') room.setEditorLock(false);

            // Use the server-known name; the client renders it in a toast.
            const action = { peer_name: peer_name || data.peer_name, action: data.action };

            log.debug('editorActions', action);

            room.broadCast(socket.id, 'editorActions', action);
        });

        socket.on('editorUpdate', (dataObject) => {
            const sender = getEditorSender();
            if (!sender) return;

            // Replaces the whole shared document for every peer: presenter only.
            if (!sender.isPresenter || isEditorReadOnly(sender)) {
                log.debug('editorUpdate blocked: sender is not presenter', { peer_name: sender.peer_name });
                return;
            }

            //const data = checkXSS(dataObject);
            const data = dataObject;

            sender.room.broadCast(socket.id, 'editorUpdate', data);
        });

        socket.on('disconnect', (reason) => {
            const peer = roomExists(socket) ? getPeer(socket) : null;

            if (PeerSession.canHold(socket, peer, reason)) {
                log.debug('[Disconnect] - connection lost, wait for the peer to come back', {
                    peer_id: socket.id,
                    peer_name: peer.peer_name,
                    reason,
                });
                return PeerSession.hold(socket.id, {
                    room_id: socket.room_id,
                    room_unlock: socket.roomUnlock,
                    peer_name: peer.peer_name,
                    peer_uuid: peer.peer_uuid,
                    leave: () => {
                        // The room may have been closed, or opened again, in the meantime
                        if (roomExists(socket) && getPeer(socket) === peer) leaveOnDisconnect(reason);
                    },
                });
            }

            leaveOnDisconnect(reason);
        });

        function leaveOnDisconnect(reason) {
            chatTranslationLimiter?.remove(socket.id);
            aiUsageLimiter.removePeer(socket.id);
            geoLocationRequests.removePeer(socket.id);

            if (!roomExists(socket)) {
                // Clean up socket listeners even if room doesn't exist
                socket.removeAllListeners();
                return;
            }

            const { room, peer } = getRoomAndPeer(socket);

            const { peer_name, peer_uuid } = peer || {};

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid);

            log.debug('[Disconnect] - peer name', { peer_name, reason });

            if (webhook.enabled && peer) {
                const data = {
                    timestamp: log.getDateTime(false),
                    room_id: socket.room_id,
                    session_id: room?.getSessionId ? room.getSessionId() : undefined,
                    peer: peer?.peer_info,
                    reason: reason,
                };
                // Trigger a POST request when a user disconnects
                axios
                    .post(webhook.url, { event: 'disconnect', data }, { timeout: 5000 })
                    .then((response) => log.debug('Disconnect event tracked:', response.data))
                    .catch((error) => log.error('Error tracking disconnect event:', error.message));
            }

            room.removePeer(socket.id);

            // Sockets that never joined (e.g. rejected by a lock) are not announced to the room
            if (peer) room.broadCast(socket.id, 'removeMe', removeMeData(room, peer_name, isPresenter));

            // Notify main room when a peer leaves a breakout room
            if (peer && socket.room_id.includes('_breakout_')) {
                notifyMainRoomBreakoutCountChanged(socket.room_id);
            }

            // Clean up this peer's presenter entry immediately
            if (socket.room_id in presenters && socket.id in presenters[socket.room_id]) {
                delete presenters[socket.room_id][socket.id];
            }

            const fallbackPresenter = assignFallbackPresenter(socket.room_id, room, presenters, hostCfg, OIDC.enabled);
            if (fallbackPresenter) {
                log.debug('[Disconnect] - assigned fallback presenter', {
                    room_id: socket.room_id,
                    peer_id: fallbackPresenter.id,
                    peer_name: fallbackPresenter.peer_name,
                });
                notifyAIAccess(room, { peerIds: [fallbackPresenter.id] });
            }

            if (room.getPeersCount() === 0) {
                //
                stopRTMPActiveStreams(isPresenter, room);

                roomList.delete(socket.room_id);

                delete presenters[socket.room_id];

                log.debug('[Disconnect] - Last peer - current presenters grouped by roomId', presenters);

                const activeRooms = getActiveRooms();

                log.debug('[Disconnect] - Last peer - current active rooms', activeRooms);

                const activeStreams = getRTMPActiveStreams();

                log.debug('[Disconnect] - Last peer - current active RTMP streams', activeStreams);
            }

            removeIP(socket);

            socket.room_id = null;

            // Clean up all socket event listeners to prevent memory leaks
            socket.removeAllListeners();
        }

        // The page reconnected and is still in the room: what the server knows about its media, to align it
        socket.on('resumeSession', (data, callback) => {
            const { room, peer } = getRoomAndPeer(socket);

            // Given up by the page while it was offline: the others would see its frozen media next to the new one
            if (Array.isArray(data?.transport_ids)) {
                for (const transport of [...peer.transports.values()]) {
                    if (!data.transport_ids.includes(transport.id) && !transport.closed) transport.close();
                }
            }

            callback({
                producers: Array.from(peer.producers.values()).map(({ id, kind, paused, appData }) => ({
                    id,
                    kind,
                    paused,
                    type: appData?.mediaType,
                })),
                peer_audio: peer.peer_audio,
                peer_hand: peer.peer_hand,
                peer_counts: room.getPeersCount(),
                chat_peer_counts: room.getChatPeersCount(),
            });
        });

        // Give a peer that comes back its place in the room, with the events it missed
        function resumePeer() {
            const held = PeerSession.release(socket.id);
            if (!held) return;

            const missedEvents = roomList
                .get(held.room_id)
                ?.getMissedEvents(socket.id, socket.handshake.auth?.lastEventSeq);
            // Too much was lost: it has to join again
            if (!missedEvents) return held.leave();

            socket.room_id = held.room_id;
            socket.roomUnlock = held.room_unlock;

            for (const { action, data, seq } of missedEvents) socket.emit(action, data, seq);

            log.debug('Peer is back', {
                peer_id: socket.id,
                peer_name: held.peer_name,
                room_id: held.room_id,
                missed_events: missedEvents.length,
            });
        }

        resumePeer();

        socket.on('exitRoom', (_, callback) => {
            if (!roomExists(socket)) {
                return callback({
                    error: 'Not currently in a room',
                });
            }

            const { room, peer } = getRoomAndPeer(socket);

            const { peer_name, peer_uuid } = peer || {};

            const isPresenter = isPeerPresenter(socket.room_id, socket.id, peer_name, peer_uuid);

            log.debug('Exit room', peer_name);

            if (webhook.enabled) {
                const data = {
                    timestamp: log.getDateTime(false),
                    room_id: socket.room_id,
                    session_id: room?.getSessionId ? room.getSessionId() : undefined,
                    peer: peer?.peer_info,
                };
                // Trigger a POST request when a user exits
                axios
                    .post(webhook.url, { event: 'exit', data }, { timeout: 5000 })
                    .then((response) => log.debug('ExitRoom event tracked:', response.data))
                    .catch((error) => log.error('Error tracking exitRoom event:', error.message));
            }

            room.removePeer(socket.id);

            room.broadCast(socket.id, 'removeMe', removeMeData(room, peer_name, isPresenter));

            // Clean up this peer's presenter entry immediately
            if (socket.room_id in presenters && socket.id in presenters[socket.room_id]) {
                delete presenters[socket.room_id][socket.id];
            }

            const fallbackPresenter = assignFallbackPresenter(socket.room_id, room, presenters, hostCfg, OIDC.enabled);
            if (fallbackPresenter) {
                log.debug('[REMOVE ME] - assigned fallback presenter', {
                    room_id: socket.room_id,
                    peer_id: fallbackPresenter.id,
                    peer_name: fallbackPresenter.peer_name,
                });
                notifyAIAccess(room, { peerIds: [fallbackPresenter.id] });
            }

            if (room.getPeersCount() === 0) {
                //
                stopRTMPActiveStreams(isPresenter, room);

                roomList.delete(socket.room_id);

                delete presenters[socket.room_id];

                log.debug('[REMOVE ME] - Last peer - current presenters grouped by roomId', presenters);

                const activeRooms = getActiveRooms();

                log.debug('[REMOVE ME] - Last peer - current active rooms', activeRooms);

                const activeStreams = getRTMPActiveStreams();

                log.debug('[REMOVE ME] - Last peer - current active RTMP streams', activeStreams);
            }

            removeIP(socket);

            socket.room_id = null;

            callback('Successfully exited room');
        });

        // Helpers

        async function handleJoinWebHook(room_id, session_id, peer_info) {
            // handle WebHook
            if (webhook.enabled) {
                // Trigger a POST request when a user joins
                const data = {
                    timestamp: log.getDateTime(false),
                    room_id,
                    session_id,
                    peer_info,
                };

                axios
                    .post(webhook.url, { event: 'join', data }, { timeout: 5000 })
                    .then((response) => log.debug('Join event tracked:', response.data))
                    .catch((error) => log.error('Error tracking join event:', error.message));
            }
        }

        // Who denies the AI assistant to this socket, as a message for the user, null when it can use it
        function getAIDenial(socket, provider) {
            const { room, peer } = getRoomAndPeer(socket);
            if (!peer || isPeerInLobby(peer)) return 'Room not found';

            // The assistants are part of the chat
            if (room._moderator?.chat_cant_use && !room.isAllowedBy('chat_cant_use', socket.id)) {
                return room.featurePolicy?.isLocked('chat_cant_use')
                    ? 'Your administrator turned this feature off'
                    : 'The moderator turned this feature off for guests';
            }

            const denial = room.aiAccess.getDenial(provider, socket.id, isRoomPresenter(room.id, socket.id));
            if (!denial) return null;

            const { name } = AI_PROVIDERS[provider];
            log.debug('Blocking AI request', { provider, denied_by: denial, peer_name: peer.peer_name });
            return denial === 'server'
                ? `You are not allowed to use ${name} on this server`
                : `The moderator does not allow you to chat with ${name}`;
        }

        // Size and usage limits, checked right before a paid request
        function prepareAIRequest(socket, prompt, context) {
            const conversation = prepareAIConversation(prompt, context, aiLimits);
            if (conversation.error) return conversation;

            const identity = getRoom(socket)?.aiAccess.identities.get(socket.id);
            if (!aiUsageLimiter.allow({ identity, peerId: socket.id, ip: getIpSocket(socket) })) {
                log.warn('AI usage limit reached', { room_id: socket.room_id, peer_id: socket.id });
                return { error: 'You have reached the AI usage limit, please try again later' };
            }
            return conversation;
        }

        function getRoomAndPeer(socket) {
            const room = getRoom(socket);

            const peer = getPeer(socket);

            return { room, peer };
        }

        function getRoom(socket) {
            return roomList.get(socket.room_id) || null;
        }

        function getPeer(socket) {
            const room = getRoom(socket); // Reusing getRoom to retrieve the room

            return room.getPeer ? room.getPeer(socket.id) || null : null;
        }

        function roomExists(socket) {
            return roomList.has(socket.room_id);
        }

        // Security: true only if this socket proved the current room password via checkPassword
        function isSocketUnlocked(socket, room) {
            const unlock = socket.roomUnlock;
            return Boolean(
                unlock &&
                unlock.room_id === room.id &&
                RoomPassword.passwordMatches(unlock.password, room.getPassword())
            );
        }

        // Security: block lobby-waiting peers from WebRTC/media handlers.
        function isPeerInLobby(peer) {
            return Boolean(peer && peer.peer_lobby === true);
        }

        function getPeerInfo(peer) {
            if (!peer || !peer.peer_info) {
                return {
                    peer_name: peer?.peer_name || 'Unknown',
                    isDesktop: false,
                    os: 'Unknown',
                    browser: 'Unknown',
                };
            }

            const { peer_name, peer_info } = peer;
            const { is_desktop_device, os_name, os_version, browser_name, browser_version } = peer_info;

            return {
                peer_name: peer_name || 'Unknown',
                isDesktop: Boolean(is_desktop_device),
                os: os_name && os_version ? `${os_name} ${os_version}` : os_name || 'Unknown',
                browser:
                    browser_name && browser_version ? `${browser_name} ${browser_version}` : browser_name || 'Unknown',
            };
        }

        function isValidFileName(fileName) {
            const invalidChars = /[\\\/\?\*\|:"<>]/;
            return !invalidChars.test(fileName);
        }

        function isValidHttpURL(input) {
            try {
                const url = new URL(input);
                return url.protocol === 'http:' || url.protocol === 'https:';
            } catch (_) {
                return false;
            }
        }

        function removeMeData(room, peerName, isPresenter) {
            const roomId = room && socket.room_id;
            const peerCounts = room && room.getPeersCount();
            const data = {
                room_id: roomId,
                peer_id: socket.id,
                peer_name: peerName,
                peer_counts: peerCounts,
                chat_peer_counts: room && room.getChatPeersCount(),
                isPresenter: isPresenter,
            };
            log.debug('Peer removed from the room', data);
            return data;
        }

        function notifyMainRoomBreakoutCountChanged(breakoutRoomId) {
            const mainRoomId = breakoutRoomId.split('_breakout_')[0];
            const mainRoom = roomList.get(mainRoomId);
            if (mainRoom) {
                mainRoom.sendToAll('breakoutRoomCountsChanged', { breakoutRoom: breakoutRoomId });
            }
        }
    });

    function generateRTMPUrl(baseURL, streamPath, secretKey, expirationHours = 4) {
        const currentTime = Math.floor(Date.now() / 1000);
        const expirationTime = currentTime + expirationHours * 3600;
        const hashValue = nodeCrypto
            .createHash('md5')
            .update(`${streamPath}-${expirationTime}-${secretKey}`)
            .digest('hex');
        const rtmpUrl = `${baseURL}${streamPath}?sign=${expirationTime}-${hashValue}`;

        log.debug('generateRTMPUrl', {
            currentTime,
            expirationTime,
            hashValue,
            rtmpUrl,
        });

        return rtmpUrl;
    }

    function getRTMPActiveStreams() {
        return {
            rtmpTotalActiveStreamsCount: getRtmpTotalActiveStreamsCount(),
        };
    }

    function stopRTMPActiveStreams(isPresenter, room) {
        // When the room is closing (last peer), clean up regardless of presenter status
        const forceCleanup = room.getPeersCount() === 0;

        if (isPresenter || forceCleanup) {
            if (room.isRtmpFileStreamerActive()) {
                room.stopRTMP();
                log.debug(
                    'stopRTMPActiveStreams - file stream stopped, rtmpTotalActiveStreamsCount',
                    getRtmpTotalActiveStreamsCount()
                );
            }
            if (room.isRtmpUrlStreamerActive()) {
                room.stopRTMPfromURL();
                log.debug(
                    'stopRTMPActiveStreams - URL stream stopped, rtmpTotalActiveStreamsCount',
                    getRtmpTotalActiveStreamsCount()
                );
            }
        }
    }

    function bytesToSize(bytes) {
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        if (bytes == 0) return '0 Byte';
        const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
        return Math.round(bytes / Math.pow(1024, i), 2) + ' ' + sizes[i];
    }

    function clone(value) {
        if (value === undefined) return undefined;
        if (Number.isNaN(value)) return NaN;
        if (typeof structuredClone === 'function') return structuredClone(value);
        return JSON.parse(JSON.stringify(value));
    }

    // Returns the moderator policy that forbids this peer from publishing the given media, or null.
    // Presenters are exempt because they own/toggle the policies. The policy is derived from the
    // producer kind (not only the client-provided mediaType) so audio can't be published as another type.
    function getBlockingMediaPolicy(room, peer, socket, kind, mediaType) {
        const moderator = room?._moderator;
        if (!moderator) return null;

        let policy = null;
        if (kind === 'audio') {
            policy = mediaType === 'audioTab' ? 'screen_cant_share' : 'audio_cant_unmute';
        } else if (kind === 'video') {
            policy = mediaType === 'screenType' ? 'screen_cant_share' : 'video_cant_unhide';
        }

        if (!policy || !moderator[policy]) return null;

        if (room.featurePolicy?.isOff(policy)) return policy;

        return isPeerPresenter(socket.room_id, socket.id, peer.peer_name, peer.peer_uuid) ? null : policy;
    }

    // Socket-bound presenter check, for the callers that hold no client supplied identity to compare
    function isRoomPresenter(room_id, peer_id) {
        return presenters[room_id]?.[peer_id]?.is_presenter === true;
    }

    function getAIAccessState(room, peerId) {
        const peerIds = [...room.getPeers().values()]
            .filter((peer) => !peer.isMediaOnly && !peer.peer_lobby)
            .map((peer) => peer.id);
        return room.aiAccess.getState(peerId, { isPresenter: isRoomPresenter(room.id, peerId), peerIds });
    }

    // Each peer gets its own view: what it can use and, for who manages the room, the people to pick
    function notifyAIAccess(room, { peerIds = room.getAdmittedPeerIds(), silent = false } = {}) {
        for (const peerId of peerIds) {
            room.sendTo(peerId, 'aiAccess', { access: getAIAccessState(room, peerId), silent });
        }
    }

    // Someone entered: only who picks the people allowed to use the assistants needs to know it
    function notifyAIAccessManagers(room, exceptPeerId = null) {
        if (!room.aiAccess.hasSelectedMode()) return;
        const peerIds = room
            .getAdmittedPeerIds()
            .filter((peerId) => peerId !== exceptPeerId && isRoomPresenter(room.id, peerId));
        notifyAIAccess(room, { peerIds, silent: true });
    }

    function inheritModerator(room) {
        const mainRoom = roomList.get(getBreakoutMainRoomId(room.id));
        if (mainRoom && mainRoom !== room) room.inheritModerator(mainRoom);
    }

    // The rules of a main room changed: its open breakout rooms follow
    function syncBreakoutModerator(mainRoom) {
        for (const room of roomList.values()) {
            if (room === mainRoom || getBreakoutMainRoomId(room.id) !== mainRoom.id) continue;
            const wasHostOnly = room.isHostOnlyRecording();
            room.inheritModerator(mainRoom);
            room.stopGuestScreens();
            room.sendToAll('updateRoomModeratorALL', room._moderator);
            const isHostOnly = room.isHostOnlyRecording();
            if (isHostOnly !== wasHostOnly) {
                room.sendToAll('roomAction', isHostOnly ? 'hostOnlyRecordingOn' : 'hostOnlyRecordingOff');
            }
        }
    }

    function inheritAIAccess(room) {
        const mainRoom = roomList.get(getBreakoutMainRoomId(room.id));
        if (mainRoom && mainRoom !== room) room.aiAccess.copyPolicies(mainRoom.aiAccess);
    }

    function isPeerPresenter(room_id, peer_id, peer_name, peer_uuid) {
        try {
            // 1. Direct lookup by peer_id (server-assigned socket.id — not user-controlled)
            const storedPresenter = presenters[room_id]?.[peer_id];
            if (storedPresenter) {
                const isPresenter =
                    storedPresenter.peer_name === peer_name &&
                    storedPresenter.peer_uuid === peer_uuid &&
                    storedPresenter.is_presenter === true;

                log.debug('isPeerPresenter Check (stored)', {
                    room_id: room_id,
                    peer_id: peer_id,
                    peer_name: peer_name,
                    peer_uuid: peer_uuid,
                    isPresenter: isPresenter,
                });

                return isPresenter;
            }

            // 2. Not a presenter. Configured presenter names are only trusted during
            // join after authentication and are stored in the socket-bound map above.
            log.debug('isPeerPresenter Check (denied)', {
                room_id: room_id,
                peer_id: peer_id,
                peer_name: peer_name,
                peer_uuid: peer_uuid,
                isPresenter: false,
            });

            return false;
        } catch (err) {
            log.error('isPeerPresenter Check error', err);
            return false;
        }
    }

    async function isAuthPeer(username, password) {
        if (!Validator.isValidPassword(password)) {
            return false;
        }

        if (hostCfg.users_from_db && hostCfg.users_api_endpoint) {
            try {
                // Using either email or username, as the username can also be an email here.
                const response = await axios.post(
                    hostCfg.users_api_endpoint,
                    {
                        email: username,
                        username: username,
                        password: password,
                        api_secret_key: hostCfg.users_api_secret_key,
                    },
                    {
                        timeout: 5000, // Timeout set to 5 seconds (5000 milliseconds)
                    }
                );
                return response.data && response.data.message === true;
            } catch (error) {
                log.error('AXIOS isAuthPeer error', error.message);
                return false;
            }
        } else {
            return !!getAuthPeer(username, password);
        }
    }

    // A valid API/login join token carrying valid peer credentials may create the room it opens.
    // Presenter tokens must also be allowed for that room, as in the HTTP direct join.
    async function isJoinTokenAuthorized(token, room) {
        try {
            if (!token || !(await isValidToken(token))) return false;
            const { username, password, presenter } = checkXSS(decodeToken(token));
            if (!(await isAuthPeer(username, password))) return false;
            const isPeerPresenter = presenter === '1' || presenter === 'true';
            if (isPeerPresenter) {
                return await isRoomAllowedForUser('Create room with token', username, room);
            }
            return true;
        } catch {
            return false;
        }
    }

    async function isValidToken(token) {
        return new Promise((resolve, reject) => {
            jwt.verify(token, jwtKeys.auth, JWT_VERIFY_OPTIONS, (err, decoded) => {
                if (err) {
                    // Token is invalid
                    resolve(false);
                } else {
                    // Token is valid
                    resolve(true);
                }
            });
        });
    }

    function encodeToken(token) {
        if (!token) return '';

        const { username = 'username', password = 'password', presenter = false, expire } = token;

        const expireValue = expire || jwtCfg.JWT_EXP;

        // Constructing payload
        const payload = {
            username: String(username),
            password: String(password),
            presenter: String(presenter),
        };

        // Encrypt payload (AES-256-GCM)
        const payloadString = JSON.stringify(payload);
        const encryptedPayload = encryptPayload(payloadString, jwtKeys.auth);

        // Constructing JWT token
        const jwtToken = jwt.sign({ data: encryptedPayload }, jwtKeys.auth, { expiresIn: expireValue });

        return jwtToken;
    }

    function getActiveRooms() {
        const roomIds = Array.from(roomList.keys());
        const roomPeersArray = roomIds.map((roomId) => {
            const room = roomList.get(roomId);
            const peerCount = (room && room.getPeersCount()) || 0;
            const broadcasting = (room && room.isBroadcasting()) || false;
            return {
                room: roomId,
                broadcasting: broadcasting,
                peers: peerCount,
            };
        });
        return roomPeersArray;
    }

    function isAllowedRoomAccess(logMessage, req, hostCfg, roomList, roomId) {
        const OIDCUserAuthenticated = OIDC.enabled && req.oidc.isAuthenticated();
        const hostUserAuthenticated = hostCfg.protected && hostCfg.authenticated;
        const roomExist = roomList.has(roomId);
        const roomCount = roomList.size;
        const OIDCAllowRoomCreationForAuthUsers = OIDC.allow_rooms_creation_for_auth_users;

        const allowRoomAccess =
            (!hostCfg.protected && !OIDC.enabled) || // Default open access
            (OIDCUserAuthenticated && roomExist) || // OIDC auth & room exists
            (hostUserAuthenticated && roomExist) || // Host login auth & room exists
            (hostUserAuthenticated && !OIDC.enabled) || // Host login auth: create a room while others are active
            ((OIDCUserAuthenticated || hostUserAuthenticated) && roomCount === 0) || // First room creation
            (OIDCUserAuthenticated && OIDCAllowRoomCreationForAuthUsers) || // Allow room creation if authenticated via OIDC
            roomExist; // Fallback: allow anyone if room exists

        log.debug(logMessage, {
            OIDCUserAuthenticated,
            hostUserAuthenticated,
            roomExist,
            roomCount,
            extraInfo: {
                roomId,
                OIDCUserEnabled: OIDC.enabled,
                hostProtected: hostCfg.protected,
                hostAuthenticated: hostCfg.authenticated,
                OIDCAllowRoomCreationForAuthUsers,
            },
            allowRoomAccess,
        });

        return allowRoomAccess;
    }

    // With OIDC enabled, the `name` query param is self-asserted and must never grant room access
    function isDirectJoinAllowed(allowRoomAccess, roomAllowedForUser) {
        return allowRoomAccess || (!OIDC.enabled && roomAllowedForUser);
    }

    async function roomExistsForUser(room) {
        if (hostCfg.protected || hostCfg.user_auth) {
            // Check if passed room exists
            if (hostCfg.users_from_db && hostCfg.api_room_exists) {
                try {
                    const response = await axios.post(
                        hostCfg.api_room_exists,
                        {
                            room: room,
                            api_secret_key: hostCfg.users_api_secret_key,
                        },
                        {
                            timeout: 5000, // Timeout set to 5 seconds (5000 milliseconds)
                        }
                    );
                    log.debug('AXIOS roomExistsForUser', { room: room, exists: true });
                    return response.data && response.data.message === true;
                } catch (error) {
                    log.error('AXIOS roomExistsForUser error', error.message);
                    return false;
                }
            }
        }
    }

    async function getUserAllowedRooms(username, password) {
        // Gel user allowed rooms from db...
        if ((hostCfg.protected || hostCfg.user_auth) && hostCfg.users_from_db && hostCfg.users_api_rooms_allowed) {
            try {
                // Using either email or username, as the username can also be an email here.
                const response = await axios.post(
                    hostCfg.users_api_rooms_allowed,
                    {
                        email: username,
                        username: username,
                        password: password,
                        api_secret_key: hostCfg.users_api_secret_key,
                    },
                    {
                        timeout: 5000, // Timeout set to 5 seconds (5000 milliseconds)
                    }
                );
                const allowedRooms = response.data ? response.data.message : {};
                log.debug('AXIOS getUserAllowedRooms', allowedRooms);
                return allowedRooms;
            } catch (error) {
                log.error('AXIOS getUserAllowedRooms error', error.message);
                return {};
            }
        }

        // Get allowed rooms for user from config.js file
        if ((hostCfg.protected || hostCfg.user_auth) && !hostCfg.users_from_db) {
            const isOIDCEnabled = config?.security?.oidc?.enabled;

            const user = getAuthPeer(username, password);

            if (!user) {
                log.debug('getUserAllowedRooms - user not found', username);
                return isOIDCEnabled ? ['*'] : false;
            }
            log.debug('CONFIG getUserAllowedRooms', user.allowed_rooms);
            return user.allowed_rooms;
        }

        log.debug('getUserAllowedRooms *');
        return ['*'];
    }

    async function isRoomAllowedForUser(message, username, roomId) {
        // Permissions are set on the main room, its breakout rooms inherit them
        const room = getBreakoutMainRoomId(roomId) || roomId;

        if (!username || !room) {
            log.debug('isRoomAllowedForUser - missing username or room', { username, room });
            return false;
        }

        const logData = { message, username, room };
        log.debug('isRoomAllowedForUser ------>', logData);

        try {
            const isOIDCEnabled = config?.security?.oidc?.enabled;

            if (hostCfg.protected || hostCfg.user_auth) {
                // Check API first if configured
                if (hostCfg.users_from_db && hostCfg.users_api_room_allowed) {
                    try {
                        const response = await axios.post(
                            hostCfg.users_api_room_allowed,
                            {
                                email: username,
                                username: username,
                                room: room,
                                api_secret_key: hostCfg.users_api_secret_key,
                            },
                            {
                                timeout: hostCfg.users_api_timeout || 5000,
                            }
                        );

                        if (response.data && (response.data === true || response.data.message === true)) {
                            log.debug('AXIOS isRoomAllowedForUser - allowed access', { room, username });
                            return true;
                        }
                        log.debug('AXIOS isRoomAllowedForUser - denied access', { room, username });
                        return false;
                    } catch (error) {
                        log.error('AXIOS isRoomAllowedForUser - check failed', error.message);
                        // Fail closed (deny access) if API check fails
                        return false;
                    }
                }

                // Check presenter list
                if (hostCfg?.presenters?.list?.includes(username)) {
                    log.debug('isRoomAllowedForUser - User in presenters list', { username });
                    return true;
                }

                // Find user in configuration
                const user = hostCfg.users?.find((u) => u.displayname === username || u.username === username);

                // For OIDC, we might want additional checks even when enabled
                if (isOIDCEnabled) {
                    log.debug('isRoomAllowedForUser - OIDC enabled, allowing access', { username });
                    return true;
                }

                if (!user) {
                    log.debug('isRoomAllowedForUser - User not found in configuration', { username });
                    return false;
                }

                // Check allowed rooms
                const isAllowed =
                    !user.allowed_rooms || user.allowed_rooms.includes('*') || user.allowed_rooms.includes(room);

                log.debug(
                    isAllowed ? 'isRoomAllowedForUser - Room allowed' : 'isRoomAllowedForUser - Room not allowed',
                    { room, username }
                );
                return isAllowed;
            }

            log.debug('isRoomAllowedForUser - No protection enabled, allowing access', { room, username });
            return true;
        } catch (error) {
            log.error('isRoomAllowedForUser - Unexpected error', error);
            return false; // Fail closed
        }
    }

    // Mirrors the 'join' authorization gate (token, host user, allowed rooms) for the pre-join name check
    async function getPeerNameCheckAccess(peer_token, room_id) {
        if (!hostCfg.user_auth && !peer_token) return { allowed: true };

        let username = null;
        let hostUser = null;

        if (peer_token) {
            try {
                if (!(await isValidToken(peer_token))) return { allowed: false };
                const decoded = checkXSS(decodeToken(peer_token));
                if (!(await isAuthPeer(decoded.username, decoded.password))) return { allowed: false };
                username = decoded.username;
                hostUser = getAuthPeer(decoded.username, decoded.password);
            } catch (error) {
                return { allowed: false };
            }
        } else {
            return { allowed: false };
        }

        if (!(await isRoomAllowedForUser('[checkPeerName]', username, room_id))) {
            return { allowed: false };
        }

        return { allowed: true, fixedName: !!hostUser?.displayname };
    }

    async function getPeerGeoLocation(ip, options = {}) {
        const endpoint = config?.integrations?.IPLookup?.getEndpoint(ip);
        const headers = config?.integrations?.IPLookup?.getHeaders?.() || {};
        log.debug('Get peer geo', { ip: ip, endpoint: endpoint });
        const requestOptions = Object.keys(headers).length > 0 ? { ...options, headers } : options;
        return (
            axios
                .get(endpoint, requestOptions)
                .then((response) => response.data)
                // Log only the message: the axios error includes the Authorization header (API key)
                .catch((error) => log.error('Get peer geo error', error.message))
        );
    }

    async function getPeerCountry(peer_ip) {
        const ip = String(peer_ip || '').replace(/^::ffff:/i, '');
        if (!net.isIP(ip) || Validator.isPrivateOrLoopbackHost(ip)) return null;
        return getCountry(await getPeerGeoLocation(ip, { timeout: 5000 }));
    }

    function getIP(req) {
        // Security: only trust X-Forwarded-For when behind a trusted reverse proxy.
        return getForwardedIp(req.headers, trustProxy) || req.socket.remoteAddress || req.ip;
    }

    function getIpSocket(socket) {
        // Security: only trust X-Forwarded-For when behind a trusted reverse proxy.
        return getForwardedIp(socket.handshake.headers, trustProxy) || socket.handshake.address;
    }

    // Global flag: true while at least one host is logged in (several hosts can run meetings in parallel)
    function updateHostAuthenticatedFlag() {
        hostCfg.authenticated = !hostCfg.protected || Object.keys(authHost.getAuthorizedIPs()).length > 0;
    }

    function isHostRequesterAuthenticated(req) {
        if (!hostCfg.protected) return false;
        const ip = getIP(req);
        return Boolean(ip && allowedIP(ip));
    }

    // Room access must depend on this requester's host login, not on another host's active session
    function getRequesterHostCfg(req) {
        return hostCfg.protected ? { ...hostCfg, authenticated: isHostRequesterAuthenticated(req) } : hostCfg;
    }

    function allowedIP(ip) {
        const authorizedIPs = authHost.getAuthorizedIPs();
        const authorizedIP = authHost.isAuthorizedIP(ip);
        log.debug('Allowed IPs', {
            ip: ip,
            authorizedIP: authorizedIP,
            authorizedIPs: authorizedIPs,
        });
        return authHost != null && authorizedIP;
    }

    function removeIP(socket) {
        if (hostCfg.protected) {
            const ip = getIpSocket(socket);
            if (ip && allowedIP(ip)) {
                authHost.deleteIP(ip);
                updateHostAuthenticatedFlag();
                log.debug('Remove IP from auth', {
                    removedIp: ip,
                    authorizedIps: authHost.getAuthorizedIPs(),
                });
            }
        }
    }
}

// ####################################################
// AUTHENTICATION HELPERS
// ####################################################

function getBearerToken(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return null;
    }
    return authHeader.split(' ')[1] || null;
}

async function getScheduleMeetingAuthState(req) {
    const denied = { authorized: false, requester: 'anonymous' };

    if (OIDC.enabled && req.oidc?.isAuthenticated()) {
        return {
            authorized: true,
            requester: req.oidc?.user?.email || req.oidc?.user?.name || req.oidc?.user?.sub || 'oidc-user',
        };
    }

    if (hostCfg.protected && allowedIP(getIP(req))) {
        return { authorized: true, requester: 'host-ip-auth' };
    }

    if (hostCfg.user_auth) {
        const token = getBearerToken(req);
        if (!token) return denied;

        try {
            if (!(await isValidToken(token))) return denied;

            const { username, password } = checkXSS(decodeToken(token));
            const isPeerValid = await isAuthPeer(username, password);

            return isPeerValid ? { authorized: true, requester: username } : denied;
        } catch (error) {
            log.warn('scheduleMeeting auth token validation failed', {
                error: error.message,
                ip: authHost.getIP(req),
            });
            return denied;
        }
    }

    return denied;
}

// ####################################################
// GRACEFUL SHUTDOWN HANDLERS
// ####################################################

let isShuttingDown = false;
let shutdownStartedAt = 0;
const SHUTDOWN_NOTIFY_DELAY_MS = 1000;
// `npm start` + Ctrl+C delivers SIGINT twice (from the terminal and forwarded by npm) within a few ms
const SHUTDOWN_DUPLICATE_SIGNAL_WINDOW_MS = 2000;

async function gracefulShutdown(signal) {
    if (isShuttingDown) {
        if (Date.now() - shutdownStartedAt < SHUTDOWN_DUPLICATE_SIGNAL_WINDOW_MS) {
            log.debug(`${signal} received again during shutdown, ignoring duplicate signal`);
            return;
        }
        log.warn(`${signal} received again, forcing exit...`);
        process.exit(1);
    }

    isShuttingDown = true;
    shutdownStartedAt = Date.now();
    log.info(`${signal} received, starting graceful shutdown...`);

    try {
        // 1. Stop accepting new connections
        log.debug('Closing HTTP server...');
        server.close(() => {
            log.info('HTTP server closed');
        });

        // 1b. Leave the cluster (if enabled) so new rooms are placed on the other nodes
        try {
            await scaling.stop();
        } catch (err) {
            log.error('Error leaving the cluster:', err.message);
        }

        // 2. Notify all connected clients (in-room and lobby) the server is restarting,
        // then give the message time to flush before tearing anything down
        log.debug('Notifying clients about server shutdown...');
        io.emit('serverShutdown', { message: 'Server is restarting' });
        await new Promise((resolve) => setTimeout(resolve, SHUTDOWN_NOTIFY_DELAY_MS));

        // 3. Close all active rooms
        log.debug(`Closing ${roomList.size} active rooms...`);
        for (const [roomId, room] of roomList.entries()) {
            try {
                // Close the raw server-side recording tracks (no post-processing, it would outlast the shutdown)
                if (room.isServerRecordingActive?.()) {
                    await room.stopServerRecording({ reason: 'server shutdown', postProcess: false });
                }

                // Stop any active RTMP streams
                if (room.isRtmpFileStreamerActive()) {
                    await room.stopRTMP();
                }
                if (room.isRtmpUrlStreamerActive()) {
                    await room.stopRTMPfromURL();
                }

                // Remove all peers from the room
                const peers = room.getPeers();
                for (const [peerId] of peers) {
                    room.removePeer(peerId);
                }

                roomList.delete(roomId);
            } catch (err) {
                log.error(`Error closing room ${roomId}:`, err.message);
            }
        }

        // 4. Close all RTMP streams
        log.debug(`Closing ${Object.keys(streams).length} RTMP streams...`);
        for (const [key, stream] of Object.entries(streams)) {
            try {
                if (stream && typeof stream.end === 'function') {
                    stream.end();
                }
                delete streams[key];
            } catch (err) {
                log.error(`Error closing RTMP stream ${key}:`, err.message);
            }
        }

        // 4b. Finalize open RTCStats dumps (before io.close(), which waits for all server connections)
        await rtcStats.close();

        // 5. Close Socket.IO server. Do NOT use socket.disconnect(true): it sends an
        // "io server disconnect" packet, which stops clients from auto-reconnecting.
        // io.close() only drops the transports, so clients reconnect once the server is back.
        log.debug('Closing Socket.IO server...');
        await io.close();

        // 6. Close all mediasoup workers
        log.debug(`Closing ${workers.length} mediasoup workers...`);
        for (const worker of workers) {
            try {
                worker.close();
            } catch (err) {
                log.error('Error closing mediasoup worker:', err.message);
            }
        }

        // 7. Cleanup HTML injector
        log.debug('Cleaning up HTML injector...');
        htmlInjector.cleanup();

        // 8. Close ngrok if active
        if (config?.integrations?.ngrok?.enabled) {
            log.debug('Closing ngrok tunnel...');
            await ngrok.kill();
        }

        log.info('Graceful shutdown completed successfully');
        process.exit(0);
    } catch (err) {
        log.error('Error during graceful shutdown:', err.message);
        process.exit(1);
    }
}

// Set a timeout for forced shutdown if graceful shutdown takes too long
function forceShutdown(signal) {
    setTimeout(() => {
        log.error(`Graceful shutdown timeout exceeded, forcing exit...`);
        process.exit(1);
    }, 30000); // 30 seconds timeout
}

process.on('SIGINT', () => {
    log.debug('PROCESS', 'SIGINT');
    forceShutdown('SIGINT');
    gracefulShutdown('SIGINT');
});

process.on('SIGTERM', () => {
    log.debug('PROCESS', 'SIGTERM');
    forceShutdown('SIGTERM');
    gracefulShutdown('SIGTERM');
});

// Handle uncaught exceptions and rejections
process.on('uncaughtException', (err) => {
    log.error('Uncaught Exception:', err);
    forceShutdown('uncaughtException');
    gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason, promise) => {
    log.error('Unhandled Rejection at:', promise, 'reason:', reason);
    // Don't exit on unhandled rejection, just log it
});
