'use strict';

/**
 * Feature policy of the server owner (POLICY_* in .env): the upper limit of what presenters choose
 * for the guests in Settings > Moderator.
 *
 *   host       : the presenters decide in the room (default)
 *   on         : guests can always use it, presenters can't change it
 *   presenters : only presenters can use it, presenters can't change it
 *   off        : nobody can use it, presenters included
 */
const VALUES = Object.freeze(['host', 'on', 'presenters', 'off']);

// Same words as the other settings of the .env
const ALIASES = Object.freeze({ '': 'host', true: 'on', false: 'off' });

// rule: moderator rule behind the feature. buttons: ui.buttons to hide to everyone when it is off
const FEATURES = Object.freeze({
    screen: { env: 'POLICY_SCREEN_SHARING', rule: 'screen_cant_share', buttons: [['main', 'startScreenButton']] },
    chat: { env: 'POLICY_CHAT', rule: 'chat_cant_use' },
    files: { env: 'POLICY_FILE_SHARING', rule: 'files_cant_share' },
    media: { env: 'POLICY_MEDIA_SHARING', rule: 'media_cant_sharing' },
    polls: { env: 'POLICY_POLLS', rule: 'polls_cant_use' },
    whiteboard: { env: 'POLICY_WHITEBOARD', rule: 'whiteboard_cant_use' },
    editor: { env: 'POLICY_EDITOR', rule: 'editor_cant_use' },
    snapshot: { env: 'POLICY_SNAPSHOT', rule: 'snapshot_cant_take' },
    reactions: { env: 'POLICY_REACTIONS', rule: 'reactions_cant_send' },
    raiseHand: { env: 'POLICY_RAISE_HAND', rule: 'hand_cant_raise' },
    transcription: { env: 'POLICY_TRANSCRIPTION', rule: 'transcription_cant_use' },
    chatSave: { env: 'POLICY_CHAT_SAVE', rule: 'chat_cant_save', buttons: [['chat', 'chatSaveButton']] },
    editorSave: { env: 'POLICY_EDITOR_SAVE', rule: 'editor_cant_save' },
    whiteboardSave: { env: 'POLICY_WHITEBOARD_SAVE', rule: 'whiteboard_cant_save' },
    recording: { env: 'POLICY_RECORDING', buttons: [['settings', 'tabRecording']] },
    aiChat: {
        env: 'POLICY_AI_CHAT',
        buttons: [
            ['chat', 'chatGPT'],
            ['chat', 'deepSeek'],
        ],
    },
});

const AI_MODES = Object.freeze({ on: 'everyone', presenters: 'presenters', off: 'nobody' });

class FeaturePolicy {
    /**
     * @param {object} configured config.moderation.policy. A config.js older than this option has no such key:
     * the env variables are read directly, so the policy can't be silently ignored
     * @param {object} env
     */
    constructor(configured = {}, env = process.env) {
        this.values = {};
        this.invalid = []; // reported at startup
        this.rules = {}; // moderator rule -> value, only the locked ones
        for (const [feature, { env: envKey, rule }] of Object.entries(FEATURES)) {
            const raw = String(configured?.[feature] || env[envKey] || '')
                .trim()
                .toLowerCase();
            let value = Object.hasOwn(ALIASES, raw) ? ALIASES[raw] : raw;
            if (!VALUES.includes(value)) {
                // A typo must not open what was meant to be restricted
                this.invalid.push({ env: envKey, value: raw });
                value = 'presenters';
            }
            this.values[feature] = value;
            if (rule && value !== 'host') this.rules[rule] = value;
        }
    }

    isLocked(rule) {
        return Object.hasOwn(this.rules, rule);
    }

    isOff(rule) {
        return this.isLocked(rule) && this.rules[rule] === 'off';
    }

    // The moderator rules of a room, with the locked ones set by the server owner
    enforce(moderator) {
        const locked = Object.entries(this.rules).map(([rule, value]) => [rule, value !== 'on']);
        return { ...moderator, ...Object.fromEntries(locked) };
    }

    isRecordingLocked() {
        return this.values.recording !== 'host';
    }

    isRecordingOff() {
        return this.values.recording === 'off';
    }

    // null while the presenters decide
    getAiMode() {
        return AI_MODES[this.values.aiChat] || null;
    }

    applyToButtons(buttons) {
        const result = { ...(buttons || {}) };
        for (const [feature, { buttons: targets = [] }] of Object.entries(FEATURES)) {
            if (this.values[feature] !== 'off') continue;
            for (const [group, name] of targets) result[group] = { ...result[group], [name]: false };
        }
        return Object.keys(result).length ? result : false;
    }

    // What the clients need to show the locked options
    toJson() {
        return { rules: this.rules, recording: this.values.recording };
    }
}

module.exports = { FeaturePolicy, FEATURES };
