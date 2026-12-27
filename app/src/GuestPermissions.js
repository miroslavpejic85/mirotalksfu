'use strict';

const { FEATURES } = require('./FeaturePolicy');

/**
 * Guest permissions of one room chosen by who creates the join link: "permissions" in the API token.
 * They are the rules the room starts with, presenters can change them later in Settings > Moderator
 * and the feature policy of the server (POLICY_*) always wins.
 */

// Permission name -> moderator rule that denies it. Recording is a room setting, not a rule
const PERMISSIONS = Object.freeze({
    microphone: 'audio_cant_unmute',
    camera: 'video_cant_unhide',
    ...Object.fromEntries(
        Object.entries(FEATURES)
            .filter(([, { rule }]) => rule)
            .map(([name, { rule }]) => [name, rule])
    ),
    recording: null,
});

// Same presets as public/js/GuestPermissions.js, as denied rules
const PRESETS = Object.freeze({
    open: { rules: [], recording: true },
    webinar: {
        rules: [
            'audio_cant_unmute',
            'video_cant_unhide',
            'screen_cant_share',
            'screen_annotations_cant_draw',
            'files_cant_share',
            'media_cant_sharing',
            'polls_cant_create',
            'whiteboard_cant_use',
            'editor_cant_use',
        ],
        recording: true,
    },
    private: {
        rules: [
            'chat_cant_save',
            'files_cant_share',
            'editor_cant_save',
            'whiteboard_cant_save',
            'snapshot_cant_take',
            'transcription_cant_use',
        ],
        recording: false,
    },
});

/**
 * @param {string|object} input preset name, or { preset?, <permission>: boolean }
 * @returns {{rules: object, hostOnlyRecording: boolean|undefined}|{error: string}}
 */
function parseGuestPermissions(input) {
    const source = typeof input === 'string' ? { preset: input } : input;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        return { error: 'permissions must be a preset name or an object' };
    }
    const { preset, ...permissions } = source;
    if (preset !== undefined && (typeof preset !== 'string' || !Object.hasOwn(PRESETS, preset))) {
        return { error: `Unknown preset, use one of: ${Object.keys(PRESETS).join(', ')}` };
    }
    const rules = {};
    let hostOnlyRecording;
    if (preset) {
        for (const rule of PRESETS[preset].rules) rules[rule] = true;
        hostOnlyRecording = !PRESETS[preset].recording;
    }
    for (const [name, allowed] of Object.entries(permissions)) {
        if (!Object.hasOwn(PERMISSIONS, name)) {
            return { error: `Unknown permission "${name}", use: ${Object.keys(PERMISSIONS).join(', ')}` };
        }
        if (typeof allowed !== 'boolean') return { error: `Permission "${name}" must be true or false` };
        if (name === 'recording') hostOnlyRecording = !allowed;
        else rules[PERMISSIONS[name]] = !allowed;
    }
    return { rules, hostOnlyRecording };
}

module.exports = { PERMISSIONS, PRESETS, parseGuestPermissions };
