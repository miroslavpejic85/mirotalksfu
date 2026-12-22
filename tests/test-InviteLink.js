'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const CalendarInvite = require('../public/js/CalendarInvite');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

describe('test-InviteLink', () => {
    describe('customize room page', () => {
        const pageHtml = read('public/views/customizeRoom.html');
        const customizeSource = read('public/js/CustomizeRoom.js');
        let dom, document, copied, shared, qr;

        const el = (id) => document.getElementById(id);
        const set = (id, value) => {
            el(id).value = value;
            el(id).dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        };
        const click = async (id) => {
            el(id).click();
            await new Promise((resolve) => setTimeout(resolve, 0));
        };

        beforeEach(async () => {
            dom = new JSDOM(pageHtml, { url: 'https://meet.example/customizeRoom', runScripts: 'outside-only' });
            const { window } = dom;
            document = window.document;
            Object.defineProperty(window, 'isSecureContext', { value: true });
            Object.defineProperty(window.navigator, 'clipboard', {
                value: { writeText: async (text) => (copied = text) },
            });
            window.navigator.share = async (data) => (shared = data.url);
            window.QRCode = function () {
                this.clear = () => {};
                this.makeCode = (text) => (qr = text);
            };
            copied = shared = qr = null;
            if (document.readyState === 'loading') {
                await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve));
            }
            window.eval(customizeSource);
            document.dispatchEvent(new window.Event('DOMContentLoaded'));
        });

        afterEach(() => dom.window.close());

        it('keeps name, password, avatar, token and personal settings out of every shared link', async () => {
            set('name', 'Miroslav');
            set('roomPassword', 's3cret');
            set('avatar', 'https://example.com/me.png');
            set('token', 'presenter-token');
            set('duration', '00:30:00');
            set('room', 'my-room');
            await click('crCopy');
            await click('crShare');

            const expected = 'https://meet.example/join/my-room';
            assert.deepEqual([el('crPreviewUrl').value, copied, shared, qr], Array(4).fill(expected));
        });

        it('copies every setting only with the personal link button', async () => {
            assert.equal(el('crCopyPersonal').disabled, true);
            set('name', 'Miroslav');
            set('roomPassword', 's3cret');
            set('token', 'presenter-token');
            set('duration', '00:30:00');
            set('room', 'my-room');
            el('video').checked = false;
            await click('crCopyPersonal');

            const url = new URL(copied);
            assert.equal(url.pathname, '/join');
            const { room, roomPassword, name, token, audio, video, duration } = Object.fromEntries(url.searchParams);
            assert.deepEqual(
                { room, roomPassword, name, token, audio, video, duration },
                {
                    room: 'my-room',
                    roomPassword: 's3cret',
                    name: 'Miroslav',
                    token: 'presenter-token',
                    audio: '1',
                    video: '0',
                    duration: '00:30:00',
                }
            );
        });

        it('keeps a chosen noise suppression state and encodes names that need it', () => {
            set('noiseSuppression', '0');
            set('room', 'my-room');
            assert.equal(el('crPreviewUrl').value, 'https://meet.example/join/my-room?noiseSuppression=0');

            set('room', 'Design sync');
            const url = new URL(el('crPreviewUrl').value);
            assert.equal(url.pathname, '/join/');
            assert.equal(url.searchParams.get('room'), 'Design sync');
            assert.equal(url.searchParams.get('noiseSuppression'), '0');
        });

        it('offers the password on its own only when one is set', async () => {
            assert.equal(el('crPasswordNote').hidden, true);
            set('roomPassword', 's3cret');
            assert.equal(el('crPasswordNote').hidden, false);
            await click('crCopyPassword');
            assert.equal(copied, 's3cret');
            set('roomPassword', '');
            assert.equal(el('crPasswordNote').hidden, true);
        });
    });

    describe('in-room invites', () => {
        const roomSource = read('public/js/Room.js');
        const roomHtml = read('public/views/Room.html');
        let dom;

        const getFunction = (name) => {
            const start = roomSource.indexOf(`function ${name}(`);
            const end = roomSource.indexOf('\n}\n', start);
            assert.ok(start > -1 && end > start, `${name} must exist in Room.js`);
            return roomSource.slice(start, end + 2);
        };

        function load({ locked, password }) {
            const template = new JSDOM(roomHtml).window.document.getElementById('popupInvitePeopleTemplate');
            dom = new JSDOM(`<div id="popup">${template.innerHTML}</div>`);
            const popup = dom.window.document.getElementById('popup');
            const functions = [
                'getInvitePassword',
                'getInviteText',
                'getDefaultInviteTitle',
                'readInviteMeeting',
                'getInviteMeetingError',
                'getInvitePickerField',
                'getInviteLocale',
                'updateInvitePeople',
            ];
            const api = new Function(
                'CalendarInvite',
                'window',
                `const BRAND = { app: { name: 'MiroTalk SFU' } }, INVITE_DEFAULT_DURATION = 60;
                const room_id = 'my-room', RoomURL = 'https://meet.example/join/my-room';
                const room_password = false, rc = { RoomPassword: ${JSON.stringify(password)} };
                const isRoomLocked = ${locked}, isLocaleHour12 = () => false;
                ${functions.map(getFunction).join('\n')}
                return { getInviteText, updateInvitePeople };`
            )(CalendarInvite, dom.window);
            popup.querySelector('#invitePeopleTimeZone').add(new dom.window.Option('UTC', 'UTC'));
            popup.querySelector('#invitePeopleDate').value = '2099-01-01';
            popup.querySelector('#invitePeopleTime').value = '10:00';
            return { ...api, popup, $: (id) => popup.querySelector(`#${id}`) };
        }

        afterEach(() => dom.window.close());

        it('adds the password to the invitation only when the host opts in', () => {
            const { getInviteText, updateInvitePeople, popup, $ } = load({ locked: true, password: 's3cret' });
            assert.doesNotMatch(getInviteText(), /s3cret/);

            const meeting = updateInvitePeople(popup);
            assert.equal($('invitePeoplePassword').hidden, false);
            assert.doesNotMatch(meeting.description, /s3cret/);
            assert.doesNotMatch($('invitePeopleGoogle').href + $('invitePeopleOutlook').href, /s3cret/);

            $('invitePeopleIncludePassword').checked = true;
            assert.match(updateInvitePeople(popup).description, /Password: s3cret$/);
            assert.match($('invitePeopleGoogle').href, /s3cret/);
        });

        it('hides the option and ignores an old password when the room is unlocked', () => {
            const { updateInvitePeople, popup, $ } = load({ locked: false, password: 'old' });
            $('invitePeopleIncludePassword').checked = true;
            assert.doesNotMatch(updateInvitePeople(popup).description, /old/);
            assert.equal($('invitePeoplePassword').hidden, true);
        });
    });
});
