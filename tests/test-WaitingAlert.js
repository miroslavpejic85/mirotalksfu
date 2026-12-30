'use strict';

const assert = require('assert/strict');
const sinon = require('sinon');
const proxyquire = require('proxyquire').noPreserveCache();

const PRESENTER = { mode: { email: 'presenter@example.com' }, events: { join: true } };

function setup(email = {}) {
    const sendMail = sinon.stub().resolves();
    const config = {
        ui: { brand: { app: { name: 'Test' } } },
        server: { hostUrl: 'https://sfu.example.com/', listen: { port: 3010 } },
        integrations: {
            email: {
                alert: true,
                waiting: true,
                notify: true,
                host: 'localhost',
                port: 1025,
                username: 'test',
                password: 'test',
                from: 'from@example.com',
                sendTo: 'admin@example.com',
                ...email,
            },
        },
    };
    const mailer = proxyquire('../app/src/lib/nodemailer', {
        nodemailer: { createTransport: () => ({ sendMail }) },
        '../config': { ...config, '@noCallThru': true },
    });
    return { ...mailer, sendMail };
}

describe('test-WaitingAlert', () => {
    it('emails the presenter address saved in the room, else the global recipient', () => {
        const { sendWaitingAlert, sendMail } = setup();
        sendWaitingAlert({ room_id: 'a', peer_name: 'Bob' }, PRESENTER);
        sendWaitingAlert({ room_id: 'b', peer_name: 'Bob' }, { mode: { email: '' }, events: { join: false } });
        sendWaitingAlert({ room_id: 'c' });
        assert.deepEqual(
            sendMail.args.map(([mail]) => mail.to),
            ['presenter@example.com', 'admin@example.com', 'admin@example.com']
        );
    });

    it('needs the opt-in for the global recipient, not for the presenter one', () => {
        const { sendWaitingAlert, sendMail } = setup({ waiting: false });
        assert.equal(sendWaitingAlert({ room_id: 'a' }), false);
        assert.equal(sendWaitingAlert({ room_id: 'a' }, PRESENTER), true);
        assert.equal(sendMail.callCount, 1);
    });

    it('sends one email per room, and a waiting page alert never mutes the presenter one', () => {
        const { sendWaitingAlert, sendMail } = setup();
        assert.equal(sendWaitingAlert({ room_id: 'a' }), true);
        assert.equal(sendWaitingAlert({ room_id: 'a' }), false);
        assert.equal(sendWaitingAlert({ room_id: 'a' }, PRESENTER), true);
        assert.equal(sendWaitingAlert({ room_id: 'a' }, PRESENTER), false);
        assert.equal(sendMail.callCount, 2);
    });

    it('caps the alerts of made up rooms', () => {
        const { sendWaitingAlert, sendMail } = setup();
        for (let i = 0; i < 50; i++) sendWaitingAlert({ room_id: `room-${i}` });
        assert.equal(sendMail.callCount, 30);
    });

    it('escapes guest values and links to the configured host', () => {
        const { sendWaitingAlert, sendMail } = setup();
        sendWaitingAlert({ room_id: 'my room', peer_name: '<img src=x>', domain: 'evil.com' });
        const { html } = sendMail.firstCall.args[0];
        assert.doesNotMatch(html, /<img|evil\.com/);
        const href = require('he').decode(html.match(/href="([^"]+)"/)[1]);
        assert.equal(href, 'https://sfu.example.com/join/?room=my%20room');
    });

    it('escapes guest values and links to the configured host in the join, widget and notification emails', () => {
        const { sendEmailAlert, sendEmailNotifications, sendMail } = setup();
        const data = {
            room_id: 'my room',
            peer_name: '<a href="https://evil.example/phish">Click here</a>',
            os: '<img src="https://evil.example/track.png">',
            browser: '&lt;b&gt;Chrome',
            domain: 'forged.example',
        };
        sendEmailAlert('join', data);
        sendEmailAlert('widget', data);
        sendEmailNotifications('join', data, PRESENTER);
        assert.equal(sendMail.callCount, 3);
        for (const [{ html }] of sendMail.args) {
            assert.doesNotMatch(html, /<a |<img|<b>|&amp;lt;|forged\.example/);
            const text = require('he').decode(html);
            for (const value of [data.peer_name, data.os, '<b>Chrome']) assert.ok(text.includes(value));
            assert.ok(text.includes('<td>https://sfu.example.com/join/?room=my%20room</td>'));
        }
    });
});
