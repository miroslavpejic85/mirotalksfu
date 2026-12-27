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
        rules: [
            'chat_cant_save',
            'files_cant_share',
            'editor_cant_save',
            'whiteboard_cant_save',
            'snapshot_cant_take',
            'transcription_cant_use',
        ],
        hostOnlyRecording: true,
    },
};

// Their switches are on the other cards and are blocks: ON = not allowed
const saveRuleSwitches = {
    chat_cant_save: 'switchEveryoneCantSaveChat',
    editor_cant_save: 'switchEveryoneCantSaveEditor',
    whiteboard_cant_save: 'switchEveryoneCantSaveWhiteboard',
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
    applyFeaturePolicy();
    refreshGuestPreset();
}

// Locked by the server owner (POLICY_*): shown, but nobody can change them from here
function applyFeaturePolicy() {
    const { rules, recording } = rc.featurePolicy;
    for (const [rule, policy] of Object.entries(rules)) {
        const isBlocked = policy !== 'on';
        const guestSwitch = getGuestPermissionSwitches().find((el) => el.dataset.guestRule === rule);
        const switchEl = guestSwitch || document.getElementById(saveRuleSwitches[rule]);
        if (!switchEl) continue;
        switchEl.checked = guestSwitch ? !isBlocked : isBlocked;
        lockPolicySwitch(switchEl, policy);
    }
    if (recording !== 'host') {
        switchHostOnlyRecording.checked = recording !== 'on';
        lockPolicySwitch(switchHostOnlyRecording, recording);
    }
    const isAnyLocked = recording !== 'host' || Object.keys(rules).length > 0;
    guestPresetLockedHint.classList.toggle('hidden', !isAnyLocked);
}

function lockPolicySwitch(switchEl, policy) {
    switchEl.disabled = true;
    const row = switchEl.closest('tr');
    // Its button is off on this server: shown as locked, so the presenter knows why it is missing
    if (policy === 'off') row?.classList.remove('hidden');
    if (!row || row.classList.contains('policy-locked')) return;
    row.classList.add('policy-locked');
    const hint = document.createElement('small');
    hint.className = 'policy-hint';
    if (policy === 'off') {
        hint.textContent = 'Turned off for everyone by your administrator';
    } else {
        hint.textContent = 'Managed by your administrator';
    }
    row.querySelector('.settings-option-copy').append(hint);
}

function saveModeratorRules(rules) {
    for (const [rule, status] of Object.entries(rules)) {
        // The choice of this presenter comes back once the server owner unlocks it
        if (!rc.isRuleLocked(rule)) localStorageSettings[`moderator_${rule}`] = status;
    }
    lS.setSettings(localStorageSettings);
}

function getGuestPreset() {
    // What is locked does not depend on the preset
    const isRestriction = ([rule, status]) => rule.includes('_cant_') && status && !rc.isRuleLocked(rule);
    const active = Object.entries(getModeratorData())
        .filter(isRestriction)
        .map(([rule]) => rule);
    const isActive = ({ rules, hostOnlyRecording: isHostOnly }) => {
        const expected = rules.filter((rule) => !rc.isRuleLocked(rule));
        return (
            (rc.isRecordingLocked() || isHostOnly === switchHostOnlyRecording.checked) &&
            expected.length === active.length &&
            expected.every((rule) => active.includes(rule))
        );
    };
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
        if (rule.includes('_cant_') && !rc.isRuleLocked(rule)) {
            updateModeratorSwitchUI(rule, preset.rules.includes(rule));
        }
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
        reactions_cant_send: BUTTONS.main.emojiRoomButton,
        hand_cant_raise: BUTTONS.main.raiseHandButton,
        // Set to false also where this browser can't transcribe, but others in the room can
        transcription_cant_use: isTranscriptionEnabled,
    };

    getGuestPermissionSwitches().forEach((el) => {
        const type = el.dataset.guestRule;
        el.closest('tr').classList.toggle(
            'hidden',
            available[type] === false && rc.featurePolicy.rules[type] !== 'off'
        );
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
