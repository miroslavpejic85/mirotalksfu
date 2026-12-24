'use strict';

/**
 * Decides which meeting sounds play. Each sound belongs to an event that can be turned on or off:
 * server lock (SOUND_LOCKED) -> user's choice -> broadcast mode default -> server default (SOUND_*).
 * Sounds without an event (alerts, polls, breakout messages...) only follow the "Meeting sounds" switch.
 */
const SoundEvents = (() => {
    const EVENTS = [
        'chatPublic',
        'chatPrivate',
        'fileReceived',
        'participants',
        'raiseHand',
        'reactions',
        'lobby',
        'recording',
        'interface',
    ];

    // Event of the sound files that always mean the same thing, callers pass the event for the others
    const EVENT_BY_SOUND = {
        raiseHand: 'raiseHand',
        lobby: 'lobby',
        recStart: 'recording',
        recStop: 'recording',
        click: 'interface',
        delete: 'interface',
        download: 'interface',
        joined: 'interface',
        left: 'interface',
        locked: 'interface',
        open: 'interface',
        snapshot: 'interface',
        switch: 'interface',
        transcript: 'interface',
    };

    // Silent by default in broadcast mode, where the audience can be very large
    const QUIET_IN_BROADCAST = ['chatPublic', 'participants', 'reactions'];

    // At most one sound per interval, however many messages arrive
    const RATE_LIMITED = ['chatPublic', 'chatPrivate'];
    const DEFAULT_CHAT_INTERVAL = 5; // seconds

    const lastPlayedAt = new Map(); // event -> ms

    /**
     * @param {string} event one of EVENTS
     * @param {object} state
     * @param {object} state.config server settings (BUTTONS.sounds)
     * @param {object} state.choices events explicitly turned on or off by the user
     * @param {boolean} state.isBroadcasting
     * @returns {boolean}
     */
    function isEnabled(event, { config, choices, isBroadcasting } = {}) {
        if (!EVENTS.includes(event)) return true;
        const serverDefault = config?.[event] !== false;
        if (config?.locked) return serverDefault;
        if (typeof choices?.[event] === 'boolean') return choices[event];
        if (isBroadcasting && QUIET_IN_BROADCAST.includes(event)) return false;
        return serverDefault;
    }

    /**
     * Check if a sound should play now, and count it for the chat rate limit
     * @param {string} name sound file name
     * @param {string} event optional, when the sound file alone does not identify it
     * @param {object} state see isEnabled
     * @param {number} now monotonic time in ms
     * @returns {boolean}
     */
    function shouldPlay(name, event, state, now = performance.now()) {
        const soundEvent = event || EVENT_BY_SOUND[name];
        if (!isEnabled(soundEvent, state)) return false;
        if (!RATE_LIMITED.includes(soundEvent)) return true;
        const interval = (state?.config?.chatInterval ?? DEFAULT_CHAT_INTERVAL) * 1000;
        if (lastPlayedAt.has(soundEvent) && now - lastPlayedAt.get(soundEvent) < interval) return false;
        lastPlayedAt.set(soundEvent, now);
        return true;
    }

    return { EVENTS, isEnabled, shouldPlay };
})();

window.SoundEvents = SoundEvents;
