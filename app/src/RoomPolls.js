'use strict';

/**
 * Room polls input bounds.
 *
 * Every poll change re-sends all the polls of the room to every peer, so the polls of a room,
 * their texts and the rate of the poll actions are bounded. The polls themselves live in Room.
 */

const LIMITS = Object.freeze({
    MAX_POLLS_PER_ROOM: 20,
    MIN_OPTIONS: 2,
    MAX_OPTIONS: 10,
    MAX_QUESTION_LENGTH: 300,
    MAX_OPTION_LENGTH: 120,
});

const ACTION_THROTTLE_MS = 100;

function isText(value, max) {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function isFilled(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Shape and size check of a client poll, cheap enough to run before the XSS sanitization
 * @param {*} question
 * @param {*} options
 * @returns {boolean}
 */
function isValidInput(question, options) {
    return (
        isText(question, LIMITS.MAX_QUESTION_LENGTH) &&
        Array.isArray(options) &&
        options.length >= LIMITS.MIN_OPTIONS &&
        options.length <= LIMITS.MAX_OPTIONS &&
        options.every((option) => isText(option, LIMITS.MAX_OPTION_LENGTH))
    );
}

/**
 * Bounded and sanitized poll from the client
 * @param {*} data { question, options }
 * @param {function} sanitize XSS sanitizer, only run on bounded input (it is costly)
 * @returns {{ question: string, options: string[] }|null} null if invalid
 */
function parseInput(data, sanitize) {
    if (!data || typeof data !== 'object' || !isValidInput(data.question, data.options)) return null;
    const poll = sanitize({ question: data.question, options: data.options });
    if (!isFilled(poll?.question) || !Array.isArray(poll.options) || !poll.options.every(isFilled)) return null;
    return { question: poll.question, options: poll.options };
}

/**
 * Per-socket throttle of the poll actions: true when the action must be dropped
 * @param {object} socket
 * @returns {boolean}
 */
function isThrottled(socket) {
    const now = Date.now();
    if (now - (socket.lastPollActionAt || 0) < ACTION_THROTTLE_MS) return true;
    socket.lastPollActionAt = now;
    return false;
}

module.exports = {
    LIMITS,
    ACTION_THROTTLE_MS,
    isValidInput,
    parseInput,
    isThrottled,
};
