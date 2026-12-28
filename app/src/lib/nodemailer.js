'use strict';

const nodemailer = require('nodemailer');
const icalGenerator = require('ical-generator').default;
const he = require('he');
const { isValidEmail } = require('../Validator');
const { getJoinRoomPath } = require('../RoomLink');
const { createSlidingWindowLimiter } = require('../middleware/RateLimiters');
const config = require('../config');
const Logger = require('../Logger');
const log = new Logger('NodeMailer');

const APP_NAME = config.ui.brand.app.name || 'MiroTalk SFU';

// ####################################################
// EMAIL CONFIG
// ####################################################

const emailConfig = config.integrations?.email || {};
const EMAIL_ALERT = emailConfig.alert || false;
const EMAIL_WAITING = emailConfig.waiting || false;
const EMAIL_NOTIFY = emailConfig.notify || false;
const EMAIL_HOST = emailConfig.host || false;
const EMAIL_PORT = emailConfig.port || false;
const EMAIL_USERNAME = emailConfig.username || false;
const EMAIL_PASSWORD = emailConfig.password || false;
const EMAIL_FROM = emailConfig.from || emailConfig.username;
const EMAIL_SEND_TO = emailConfig.sendTo || false;

if ((EMAIL_ALERT || EMAIL_NOTIFY) && EMAIL_HOST && EMAIL_PORT && EMAIL_USERNAME && EMAIL_PASSWORD && EMAIL_SEND_TO) {
    log.info('Email', {
        alert: EMAIL_ALERT,
        waiting: EMAIL_WAITING,
        notify: EMAIL_NOTIFY,
        host: EMAIL_HOST,
        port: EMAIL_PORT,
        username: EMAIL_USERNAME,
        password: EMAIL_PASSWORD,
        from: EMAIL_FROM,
        to: EMAIL_SEND_TO,
    });
}

const IS_TLS_PORT = EMAIL_PORT === 465;
const transport = nodemailer.createTransport({
    host: EMAIL_HOST,
    port: EMAIL_PORT,
    secure: IS_TLS_PORT,
    auth: {
        user: EMAIL_USERNAME,
        pass: EMAIL_PASSWORD,
    },
});

// ####################################################
// EMAIL SEND ALERTS AND NOTIFICATIONS
// ####################################################

function sendEmailAlert(event, data) {
    if (!EMAIL_ALERT || !EMAIL_HOST || !EMAIL_PORT || !EMAIL_USERNAME || !EMAIL_PASSWORD || !EMAIL_SEND_TO) return;

    log.debug('sendEMailAlert', {
        event: event,
        data: data,
    });

    let subject = false;
    let body = false;

    switch (event) {
        case 'join':
            subject = getJoinRoomSubject(data);
            body = getJoinRoomBody(data);
            break;
        case 'widget':
            subject = getWidgetRoomSubject(data);
            body = getWidgetRoomBody(data);
            break;
        case 'alert':
            subject = getAlertSubject(data);
            body = getAlertBody(data);
            break;
        default:
            break;
    }

    if (subject && body) {
        sendEmail(subject, body);
        return true;
    }
    return false;
}

function sendEmailNotifications(event, data, notifications) {
    if (!EMAIL_NOTIFY || !EMAIL_HOST || !EMAIL_PORT || !EMAIL_USERNAME || !EMAIL_PASSWORD) return;

    log.debug('sendEmailNotifications', {
        event: event,
        data: data,
        notifications: notifications,
    });

    let subject = false;
    let body = false;

    switch (event) {
        case 'join':
            subject = getJoinRoomSubject(data);
            body = getJoinRoomBody(data);
            break;
        // left...
        default:
            break;
    }

    const emailSendTo = notifications?.mode?.email;

    if (subject && body && isValidEmail(emailSendTo)) {
        sendEmail(subject, body, emailSendTo);
        return true;
    }
    log.error('sendEmailNotifications: Invalid email', { email: emailSendTo });
    return false;
}

// One email per room every 10 minutes, whatever the number of guests waiting
const checkWaitingRoomLimit = createSlidingWindowLimiter({ windowMs: 10 * 60 * 1000, max: 1 });
// The waiting page is public: cap the alerts of the whole server, room names can be made up
const checkWaitingAlertsLimit = createSlidingWindowLimiter({ windowMs: 60 * 60 * 1000, max: 30 });

/**
 * A guest is waiting in the lobby or on the "Waiting for host" page.
 * Goes to the email the presenter saved in the room, else to the global alerts recipient.
 */
function sendWaitingAlert(data, notifications = null) {
    if (!EMAIL_HOST || !EMAIL_PORT || !EMAIL_USERNAME || !EMAIL_PASSWORD) return false;

    const { room_id } = data;
    const presenterEmail = notifications?.events?.join && notifications?.mode?.email;

    if (EMAIL_NOTIFY && presenterEmail && isValidEmail(presenterEmail)) {
        if (!checkWaitingRoomLimit(`presenter:${room_id}`)) return false;
        sendEmail(getWaitingSubject(data), getWaitingBody(data), presenterEmail);
        return true;
    }

    if (!EMAIL_ALERT || !EMAIL_WAITING || !EMAIL_SEND_TO) return false;
    if (!checkWaitingRoomLimit(`alert:${room_id}`)) return false;
    if (!checkWaitingAlertsLimit('all')) {
        log.warn('Waiting alert skipped, too many alerts in the last hour', { room_id });
        return false;
    }
    sendEmail(getWaitingSubject(data), getWaitingBody(data));
    return true;
}

function sendEmail(subject, body, emailSendTo = false) {
    transport
        .sendMail({
            from: EMAIL_FROM,
            to: emailSendTo ? emailSendTo : EMAIL_SEND_TO,
            subject: subject,
            html: body,
        })
        .catch((err) => log.error(err));
}

// ####################################################
// EMAIL TEMPLATES
// ####################################################

function getJoinRoomSubject(data) {
    const { room_id } = data;
    return `${APP_NAME} - New user Join to Room ${room_id}`;
}
function getJoinRoomBody(data) {
    const { peer_name, room_id, domain, os, browser } = data;

    const currentDataTime = getCurrentDataTime();

    const localDomains = ['localhost', '127.0.0.1'];

    const currentDomain = localDomains.some((localDomain) => domain.includes(localDomain))
        ? `${domain}:${config.server.listen.port}`
        : domain;

    const room_join = `https://${currentDomain}${getJoinRoomPath(room_id)}`;

    return `
        <h1>New user join</h1>
        <style>
            table {
                font-family: arial, sans-serif;
                border-collapse: collapse;
                width: 100%;
            }
            td {
                border: 1px solid #dddddd;
                text-align: left;
                padding: 8px;
            }
            tr:nth-child(even) {
                background-color: #dddddd;
            }
        </style>
        <table>
            <tr>
                <td>User</td>
                <td>${peer_name}</td>
            </tr>
            <tr>
                <td>Os</td>
                <td>${os}</td>
            </tr>
            <tr>
                <td>Browser</td>
                <td>${browser}</td>
            </tr>
            <tr>
                <td>Room</td>
                <td>${room_join}</td>
            </tr>
            <tr>
                <td>Date, Time</td>
                <td>${currentDataTime}</td>
            </tr>
        </table>
    `;
}

// ==========
// Widget
// ==========

function getWidgetRoomSubject(data) {
    const { room_id } = data;
    return `${APP_NAME} WIDGET - New user Wait for expert assistance in Room ${room_id}`;
}

function getWidgetRoomBody(data) {
    return getJoinRoomBody(data);
}

// ==========
// Waiting
// ==========

function getWaitingSubject(data) {
    return `${APP_NAME} - A guest is waiting in Room ${data.room_id}`;
}

function getWaitingBody(data) {
    const { peer_name, room_id, os, browser } = data;

    // Configured URL, not the request Host header: anyone can trigger this email with a forged one
    const roomUrl = `${String(config.server.hostUrl).replace(/\/+$/, '')}${getJoinRoomPath(room_id)}`;

    const rows = [
        ['User', peer_name || 'Guest'],
        ['Os', os],
        ['Browser', browser],
        ['Room', room_id],
        ['Date, Time', getCurrentDataTime()],
    ].filter(([, value]) => value);

    const cell = 'border: 1px solid #dddddd; text-align: left; padding: 8px;';
    const escape = (value) => he.encode(he.decode(String(value)));

    return `
        <h1>A guest is waiting for you</h1>
        <table style="font-family: arial, sans-serif; border-collapse: collapse; width: 100%;">
            ${rows
                .map(
                    ([label, value]) =>
                        `<tr><td style="${cell}">${label}</td><td style="${cell}">${escape(value)}</td></tr>`
                )
                .join('')}
        </table>
        <p><a href="${he.encode(roomUrl)}">Join the room</a></p>
    `;
}

// ==========
// Alert
// ==========

function getAlertSubject(data) {
    const { subject } = data;
    return subject || `${APP_NAME} - Alert`;
}

function getAlertBody(data) {
    const { body } = data;

    const currentDataTime = getCurrentDataTime();

    return `
        <h1>🚨 Alert Notification</h1>
        <style>
            table {
                font-family: arial, sans-serif;
                border-collapse: collapse;
                width: 100%;
            }
            td {
                border: 1px solid #dddddd;
                text-align: left;
                padding: 8px;
            }
            tr:nth-child(even) {
                background-color: #dddddd;
            }
        </style>
        <table>
            <tr>
                <td>⚠️ Alert</td>
                <td>${body}</td>
            </tr>
            <tr>
                <td>🕒 Date, Time</td>
                <td>${currentDataTime}</td>
            </tr>
        </table>
    `;
}

// ####################################################
// UTILITY
// ####################################################

function getCurrentDataTime() {
    const currentTime = new Date().toLocaleString('en-US', log.tzOptions);
    const milliseconds = String(new Date().getMilliseconds()).padStart(3, '0');
    return `${currentTime}:${milliseconds}`;
}

// ####################################################
// SCHEDULE MEETING
// ####################################################

const SCHEDULE_MEETING_LIMITS = { titleMax: 120, descriptionMax: 2000 };

function sanitizeScheduleMeetingText(value, maxLength = SCHEDULE_MEETING_LIMITS.descriptionMax) {
    if (typeof value !== 'string') {
        return '';
    }

    const stripped = value.replace(/<[^>]*>/g, ' ');
    const decoded = he.decode(stripped);
    const normalized = decoded.replace(/\s+/g, ' ').trim();
    return normalized.slice(0, maxLength);
}

async function sendScheduleMeeting(data) {
    if (!EMAIL_HOST || !EMAIL_PORT || !EMAIL_USERNAME || !EMAIL_PASSWORD) {
        throw new Error('Email is not configured');
    }

    const { title, description, dateTime, duration, recipients, roomName, hostUrl } = data;
    const safeTitle = sanitizeScheduleMeetingText(title, SCHEDULE_MEETING_LIMITS.titleMax);
    const safeDescription = sanitizeScheduleMeetingText(description, SCHEDULE_MEETING_LIMITS.descriptionMax);

    const start = new Date(dateTime);
    const end = new Date(start.getTime() + duration * 60 * 1000);
    const roomUrl = `${hostUrl}/join/?room=${encodeURIComponent(roomName)}`;

    // Generate .ics content using ical-generator
    const calendar = icalGenerator({ name: APP_NAME, method: 'REQUEST' });
    const event = calendar.createEvent({
        start: start,
        end: end,
        summary: safeTitle,
        description: `${safeDescription ? safeDescription + '\n\n' : ''}Join the meeting: ${roomUrl}`,
        url: roomUrl,
        status: 'CONFIRMED',
        organizer: { name: APP_NAME, email: EMAIL_FROM },
    });
    recipients.forEach((email) => event.createAttendee({ email, rsvp: true, role: 'REQ-PARTICIPANT' }));
    const icsContent = calendar.toString();

    const subject = `${APP_NAME} - Meeting Invitation: ${safeTitle}`;
    const body = getScheduleMeetingBody({
        title: safeTitle,
        description: safeDescription,
        roomUrl,
        start,
        end,
        duration,
    });

    const promises = recipients.map((recipient) => {
        return transport.sendMail({
            from: EMAIL_FROM,
            to: recipient,
            subject: subject,
            html: body,
            icalEvent: {
                filename: 'meeting.ics',
                method: 'REQUEST',
                content: icsContent,
            },
        });
    });

    await Promise.all(promises);

    log.debug('Schedule meeting emails sent', { title, roomName, recipients });
}

function getScheduleMeetingBody(data) {
    const { title, description, roomUrl, start, end, duration } = data;
    const escapedTitle = he.encode(title);
    const escapedDescription = he.encode(description);
    const escapedRoomUrl = he.encode(roomUrl);

    const formatDate = (d) =>
        d.toLocaleString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });

    return `
        <div style="font-family: arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #333;">📅 Meeting Invitation</h1>
            <h2 style="color: #555;">${escapedTitle}</h2>
            ${escapedDescription ? `<p style="color: #666;">${escapedDescription}</p>` : ''}
            <table style="font-family: arial, sans-serif; border-collapse: collapse; width: 100%; margin: 20px 0;">
                <tr>
                    <td style="border: 1px solid #ddd; padding: 10px; font-weight: bold;">📅 Date & Time</td>
                    <td style="border: 1px solid #ddd; padding: 10px;">${formatDate(start)}</td>
                </tr>
                <tr style="background-color: #f9f9f9;">
                    <td style="border: 1px solid #ddd; padding: 10px; font-weight: bold;">⏱️ Duration</td>
                    <td style="border: 1px solid #ddd; padding: 10px;">${duration} minutes</td>
                </tr>
                <tr>
                    <td style="border: 1px solid #ddd; padding: 10px; font-weight: bold;">🔗 Join Link</td>
                    <td style="border: 1px solid #ddd; padding: 10px;">
                        <a href="${escapedRoomUrl}" style="color: #0270D7;">${escapedRoomUrl}</a>
                    </td>
                </tr>
            </table>
            <p style="margin-top: 20px;">
                <a href="${escapedRoomUrl}" 
                   style="display: inline-block; padding: 12px 24px; background-color: #0270D7; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">
                    Join Meeting
                </a>
            </p>
            <p style="color: #999; font-size: 12px; margin-top: 20px;">
                This invitation was sent via ${APP_NAME}. A calendar event (.ics) is attached.
            </p>
        </div>
    `;
}

module.exports = {
    sendEmailAlert,
    sendEmailNotifications,
    sendWaitingAlert,
    sendScheduleMeeting,
    SCHEDULE_MEETING_LIMITS,
};
