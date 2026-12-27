'use strict';

const { createRateLimiter } = require('./lib/chatTranslation');

// AI assistants paid by the server owner, by their key in config.integrations
const PROVIDERS = Object.freeze({
    chatGPT: Object.freeze({ name: 'ChatGPT', env: 'CHATGPT_ALLOWED_USERS' }),
    deepSeek: Object.freeze({ name: 'DeepSeek', env: 'DEEP_SEEK_ALLOWED_USERS' }),
});

const MODES = Object.freeze(['everyone', 'presenters', 'selected', 'nobody']);

// 0 = unlimited
const LIMITS = Object.freeze({
    perMinute: { env: 'AI_RATE_LIMIT', defaultValue: 20 },
    perDay: { env: 'AI_DAILY_LIMIT', defaultValue: 0 },
    maxPromptChars: { env: 'AI_MAX_PROMPT_CHARS', defaultValue: 10000 },
    maxContextChars: { env: 'AI_MAX_CONTEXT_CHARS', defaultValue: 60000 },
});

function isProvider(provider) {
    return typeof provider === 'string' && Object.hasOwn(PROVIDERS, provider);
}

function parseAllowedUsers(value) {
    const list = Array.isArray(value) ? value : String(value ?? '').split(',');
    return list.map((entry) => String(entry).trim()).filter(Boolean);
}

// Falls back to the env variables, so an older config.js without these keys can't silently leave the AI open
function resolveAllowedUsers(integrations = {}, env = process.env) {
    const allowedUsers = {};
    for (const [provider, { env: envKey }] of Object.entries(PROVIDERS)) {
        const configured = parseAllowedUsers(integrations?.[provider]?.allowedUsers);
        allowedUsers[provider] = configured.length ? configured : parseAllowedUsers(env[envKey]);
    }
    return allowedUsers;
}

function resolveLimits(limits = {}, env = process.env) {
    const resolved = {};
    for (const [key, { env: envKey, defaultValue }] of Object.entries(LIMITS)) {
        const value = [limits?.[key], parseInt(env[envKey], 10)].find((limit) => Number.isFinite(limit) && limit >= 0);
        resolved[key] = value ?? defaultValue;
    }
    return resolved;
}

/**
 * Verified identity of a peer: host login username and/or OIDC session, null for anonymous peers.
 * Never built from a display name or any other value the client can choose.
 */
function createIdentity({ username = null, oidcUser = null } = {}) {
    const hostUsername = typeof username === 'string' && username ? username : null;
    const sub = typeof oidcUser?.sub === 'string' && oidcUser.sub ? oidcUser.sub : null;
    if (!hostUsername && !sub) return null;

    const isEmailVerified = oidcUser?.email_verified !== false && oidcUser?.email_verified !== 'false';
    const email = sub && isEmailVerified && typeof oidcUser.email === 'string' ? oidcUser.email.toLowerCase() : null;
    return { username: hostUsername, sub, email: email || null };
}

function identityKey(identity) {
    if (identity?.username) return `host:${identity.username}`;
    if (identity?.sub) return `oidc:${identity.sub}`;
    return null;
}

// An empty list means no restriction, '*' any logged-in user
function isAllowedUser(identity, list) {
    if (!list.length) return true;
    if (!identity) return false;
    if (list.includes('*')) return true;
    return (
        (identity.username !== null && list.includes(identity.username)) ||
        (identity.sub !== null && list.includes(identity.sub)) ||
        (identity.email !== null && list.some((entry) => entry.toLowerCase() === identity.email))
    );
}

/**
 * Who can use each AI assistant in a room. The server allowlist is the upper limit:
 * the mode picked by a presenter can only restrict it. With a locked mode (POLICY_AI_CHAT) nobody can change it.
 */
class AiAccess {
    constructor(allowedUsers = {}, lockedMode = null) {
        this.lockedMode = MODES.includes(lockedMode) ? lockedMode : null;
        this.allowedUsers = {};
        this.policies = {};
        for (const provider of Object.keys(PROVIDERS)) {
            this.allowedUsers[provider] = allowedUsers[provider] || [];
            this.policies[provider] = {
                mode: this.lockedMode || 'everyone',
                selected: new Set(),
                isConfigured: false,
            };
        }
        this.identities = new Map(); // peer id -> identity
    }

    setIdentity(peerId, identity) {
        identity ? this.identities.set(peerId, identity) : this.identities.delete(peerId);
    }

    removePeer(peerId) {
        for (const policy of Object.values(this.policies)) policy.selected.delete(`peer:${peerId}`);
        this.identities.delete(peerId);
    }

    // Logged-in people keep their access when they reconnect, anonymous ones are bound to their socket
    getPeerKey(peerId) {
        return identityKey(this.identities.get(peerId)) || `peer:${peerId}`;
    }

    isRestricted(provider) {
        return this.allowedUsers[provider].length > 0;
    }

    isAllowedByServer(provider, peerId) {
        return isAllowedUser(this.identities.get(peerId) || null, this.allowedUsers[provider]);
    }

    canManage(provider, peerId, isPresenter) {
        return !this.lockedMode && isPresenter === true && this.isAllowedByServer(provider, peerId);
    }

    /**
     * @returns {null|'server'|'moderator'} null when the peer can use the assistant, else who denies it
     */
    getDenial(provider, peerId, isPresenter) {
        if (!this.isAllowedByServer(provider, peerId)) return 'server';
        const { mode, selected } = this.policies[provider];
        const deniedBy = this.lockedMode ? 'server' : 'moderator';
        switch (mode) {
            case 'everyone':
                return null;
            case 'presenters':
                return isPresenter ? null : deniedBy;
            case 'selected':
                return isPresenter || selected.has(this.getPeerKey(peerId)) ? null : deniedBy;
            default:
                return deniedBy;
        }
    }

    /**
     * @param {boolean} initial default saved by a presenter that joins: never overrides a choice already made
     * @returns {boolean} true when applied
     */
    setMode(provider, mode, initial = false) {
        const policy = this.policies[provider];
        if (this.lockedMode) return false;
        if (!MODES.includes(mode) || (initial && policy.isConfigured)) return false;
        policy.mode = mode;
        policy.isConfigured = true;
        return true;
    }

    setSelected(provider, peerId, isSelected) {
        if (!this.isAllowedByServer(provider, peerId)) return false;
        const { selected } = this.policies[provider];
        isSelected ? selected.add(this.getPeerKey(peerId)) : selected.delete(this.getPeerKey(peerId));
        return true;
    }

    hasSelectedMode() {
        return Object.values(this.policies).some(({ mode }) => mode === 'selected');
    }

    // Breakout rooms follow their main room
    copyPolicies(source) {
        for (const [provider, { mode, selected, isConfigured }] of Object.entries(source.policies)) {
            this.policies[provider] = { mode, selected: new Set(selected), isConfigured };
        }
    }

    /**
     * What one peer needs to render its UI. The people lists go only to who can manage them.
     * @param {string} peerId
     * @param {{isPresenter: boolean, peerIds: string[]}} options
     */
    getState(peerId, { isPresenter, peerIds = [] }) {
        const state = {};
        for (const provider of Object.keys(PROVIDERS)) {
            const { mode, selected } = this.policies[provider];
            const reason = this.getDenial(provider, peerId, isPresenter);
            const canManage = this.canManage(provider, peerId, isPresenter);
            state[provider] = { mode, canUse: reason === null, reason, canManage };
            if (this.lockedMode) state[provider].isLocked = true;
            if (canManage) {
                const eligible =
                    mode === 'selected' ? peerIds.filter((id) => this.isAllowedByServer(provider, id)) : [];
                state[provider].restricted = this.isRestricted(provider);
                state[provider].eligible = eligible;
                state[provider].selected = eligible.filter((id) => selected.has(this.getPeerKey(id)));
            }
        }
        return state;
    }
}

/**
 * Requests per user. Anonymous people are counted per connection in the minute limit (an office or a
 * classroom may share one IP) and per IP in the daily one, that a reconnection must not reset.
 */
function createUsageLimiter({ perMinute, perDay }) {
    const minuteLimiter = perMinute > 0 ? createRateLimiter(perMinute, 60 * 1000) : null;
    let day = null;
    let dayUsage = new Map();

    return {
        allow({ identity, peerId, ip }) {
            const userKey = identityKey(identity);
            if (minuteLimiter && !minuteLimiter.allow(userKey || `peer:${peerId}`)) return false;
            if (!perDay) return true;

            const today = new Date().toISOString().slice(0, 10);
            if (today !== day) {
                day = today;
                dayUsage = new Map();
            }
            const dayKey = userKey || `ip:${ip}`;
            const count = dayUsage.get(dayKey) || 0;
            if (count >= perDay) return false;
            dayUsage.set(dayKey, count + 1);
            return true;
        },
        removePeer(peerId) {
            minuteLimiter?.remove(`peer:${peerId}`);
        },
    };
}

/**
 * Validate a prompt and its client supplied history, dropping the oldest messages over the size limit.
 * @returns {{history: Array<{role: string, content: string}>}|{error: string}}
 */
function prepareConversation(prompt, context, { maxPromptChars, maxContextChars }) {
    if (typeof prompt !== 'string' || !prompt.trim() || !Array.isArray(context)) {
        return { error: 'Invalid input: Prompt or context is missing or invalid' };
    }
    if (maxPromptChars && prompt.length > maxPromptChars) {
        return { error: `Your message is too long, the maximum is ${maxPromptChars} characters` };
    }

    const messages = context
        .filter((entry) => ['user', 'assistant'].includes(entry?.role) && typeof entry.content === 'string')
        .map(({ role, content }) => ({ role, content }));

    if (!maxContextChars) return { history: messages };

    let start = messages.length;
    let size = 0;
    while (start > 0 && size + messages[start - 1].content.length <= maxContextChars) {
        size += messages[--start].content.length;
    }
    // Never start from an answer whose question was dropped
    while (start > 0 && messages[start]?.role === 'assistant') start++;

    return { history: messages.slice(start) };
}

module.exports = {
    AiAccess,
    PROVIDERS,
    MODES,
    isProvider,
    resolveAllowedUsers,
    resolveLimits,
    createIdentity,
    isAllowedUser,
    createUsageLimiter,
    prepareConversation,
};
