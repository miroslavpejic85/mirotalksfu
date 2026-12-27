'use strict';

// ####################################################
// GUEST PERMISSIONS (Settings -> Moderator)
// What the guests, everyone who is not a presenter, see and use.
// Each switch is a moderator rule: ON = allowed, so the rule is false.
// ####################################################

// Every "*_cant_*" rule not listed here is off: a preset replaces all the restrictions
const guestPresets = {
    open: { rules: [], hostOnlyRecording: false },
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
        hostOnlyRecording: false,
    },
    private: {
        rules: ['chat_cant_save', 'files_cant_share', 'editor_cant_save', 'whiteboard_cant_save', 'snapshot_cant_take'],
        hostOnlyRecording: true,
    },
};

function getGuestPermissionSwitches() {
    return [...document.querySelectorAll('#tabModerator [data-guest-rule]')];
}

function getGuestPermissionRules() {
    return Object.fromEntries(getGuestPermissionSwitches().map((el) => [el.dataset.guestRule, !el.checked]));
}

function setGuestPermissionSwitch(rule, isBlocked) {
    const switchEl = getGuestPermissionSwitches().find((el) => el.dataset.guestRule === rule);
    if (switchEl) switchEl.checked = !isBlocked;
}

function loadGuestPermissions(isBlocked) {
    getGuestPermissionSwitches().forEach((el) => (el.checked = !isBlocked(el.dataset.guestRule)));
    refreshGuestPreset();
}

function saveModeratorRules(rules) {
    for (const [rule, status] of Object.entries(rules)) localStorageSettings[`moderator_${rule}`] = status;
    lS.setSettings(localStorageSettings);
}

function getGuestPreset() {
    const isRestriction = ([rule, status]) => rule.includes('_cant_') && status;
    const active = Object.entries(getModeratorData())
        .filter(isRestriction)
        .map(([rule]) => rule);
    const isActive = ({ rules, hostOnlyRecording: isHostOnly }) =>
        isHostOnly === switchHostOnlyRecording.checked &&
        rules.length === active.length &&
        rules.every((rule) => active.includes(rule));
    return Object.keys(guestPresets).find((name) => isActive(guestPresets[name])) || 'custom';
}

function refreshGuestPreset() {
    const preset = getGuestPreset();
    guestPresetSelect.value = preset;
    document
        .querySelectorAll('#guestPresetRow [data-guest-preset]')
        .forEach((hint) => hint.classList.toggle('hidden', hint.dataset.guestPreset !== preset));
}

function applyGuestPreset(name) {
    const preset = guestPresets[name];
    if (!preset) return;
    for (const rule of Object.keys(getModeratorData())) {
        if (rule.includes('_cant_')) updateModeratorSwitchUI(rule, preset.rules.includes(rule));
    }
    const rules = getModeratorData();
    rc.updateRoomModeratorALL(rules);
    saveModeratorRules(rules);
    // Locked while recording
    if (switchHostOnlyRecording.checked !== preset.hostOnlyRecording && !switchHostOnlyRecording.disabled) {
        switchHostOnlyRecording.click();
    }
    refreshGuestPreset();
    rc.sound('switch');
    userLog('success', 'Guest permissions updated', 'top-end', 1800);
}

function handleGuestPermissions() {
    // Disabled on this server for everyone: nothing to choose
    const available = {
        screen_cant_share: BUTTONS.main.startScreenButton,
        chat_cant_use: BUTTONS.main.chatButton,
        files_cant_share: BUTTONS.settings.fileSharing,
        polls_cant_use: BUTTONS.main.pollButton,
        whiteboard_cant_use: BUTTONS.main.whiteboardButton,
        editor_cant_use: BUTTONS.main.editorButton,
        snapshot_cant_take: BUTTONS.main.snapshotRoomButton || BUTTONS.consumerVideo.snapShotButton,
    };

    getGuestPermissionSwitches().forEach((el) => {
        const type = el.dataset.guestRule;
        el.closest('tr').classList.toggle('hidden', available[type] === false);
        el.onchange = () => {
            const status = !el.checked;
            rc.updateRoomModerator({ type, status });
            rc.roomMessage(type, status);
            saveModeratorRules({ [type]: status });
            el.blur();
        };
    });

    guestPresetSelect.onchange = () => {
        applyGuestPreset(guestPresetSelect.value);
        guestPresetSelect.blur();
    };

    // After the switch own handler: any other restriction can turn the preset into a custom one
    tabModerator.addEventListener('change', refreshGuestPreset);
    switchHostOnlyRecording.addEventListener('change', refreshGuestPreset);
    refreshGuestPreset();
}
