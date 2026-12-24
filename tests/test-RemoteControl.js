'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const clientSource = fs.readFileSync(path.join(root, 'public/js/RoomClient.js'), 'utf8');
const templateSource = fs.readFileSync(path.join(root, 'public/js/RoomTemplate.js'), 'utf8');
const roomHtml = fs.readFileSync(path.join(root, 'public/views/Room.html'), 'utf8');

function createHarness({ enabled = true, presenter = true, domName, mapName } = {}) {
    let resolveDialog;
    const dialogs = [];
    const commands = [];
    const toasts = [];
    const template = roomHtml.match(/<template id="popupRemoteControlConfirmTemplate">[\s\S]*?<\/template>/)[0];
    const { document } = new JSDOM(template).window;
    if (domName !== undefined) {
        const nameEl = document.createElement('p');
        nameEl.id = 'participant-id__name';
        const badge = document.createElement('i');
        nameEl.append(badge, document.createTextNode(domName));
        document.body.appendChild(nameEl);
    }
    const context = vm.createContext({
        document,
        isPresenter: presenter,
        swalBackground: '#222',
        Swal: {
            fire: (options) => {
                dialogs.push(options);
                return new Promise((resolve) => {
                    resolveDialog = resolve;
                });
            },
        },
    });
    vm.runInContext(templateSource, context);
    vm.runInContext(`${clientSource}; globalThis.Client = RoomClient;`, context);
    const client = Object.create(context.Client.prototype);
    Object.assign(client, {
        remoteControlEnabled: enabled,
        peer_name: 'Presenter',
        peer_id: 'presenter-id',
        peer_uuid: 'presenter-uuid',
        peers: new Map(mapName ? [['participant-id', { peer_info: { peer_name: mapName } }]] : []),
        emitCmd: (cmd) => commands.push(cmd),
        userLog: (...args) => toasts.push(args),
    });
    return { client, context, dialogs, commands, toasts, resolve: (result) => resolveDialog(result) };
}

describe('remote control request confirmation', () => {
    it('explains consent and RustDesk before sending anything', async () => {
        const h = createHarness();
        const request = h.client.askPeerRemoteControl('participant-id');
        assert.equal(h.commands.length, 0);
        assert.equal(h.toasts.length, 0);
        assert.equal(h.client.remoteControlPeerId, undefined);
        const dialog = h.dialogs[0];
        assert.equal(dialog.confirmButtonText, 'Send request');
        assert.equal(dialog.cancelButtonText, 'Cancel');
        assert.equal(dialog.showCancelButton, true);
        assert.equal(dialog.focusCancel, true);
        const { document } = new JSDOM(dialog.html).window;
        assert.equal(document.querySelector('strong').textContent, 'Participant');
        assert.match(document.body.textContent, /control their mouse and keyboard with RustDesk/);
        assert.match(document.body.textContent, /Both of you need the RustDesk app/);
        h.resolve({ isConfirmed: true });
        await request;
        assert.equal(h.client.remoteControlPeerId, 'participant-id');
        assert.deepEqual(JSON.parse(JSON.stringify(h.commands)), [
            {
                type: 'remoteControl',
                from_peer_name: 'Presenter',
                from_peer_id: 'presenter-id',
                from_peer_uuid: 'presenter-uuid',
                peer_id: 'participant-id',
                broadcast: false,
            },
        ]);
        assert.deepEqual(h.toasts, [
            ['success', 'Remote control requested. Waiting for confirmation...', 'top-end', 6000],
        ]);
    });

    for (const [source, options, expected] of [
        ['the video tile (peers who joined later)', { domName: ' Alex ', mapName: 'Old' }, 'Alex'],
        ['the peers map', { mapName: 'Sam' }, 'Sam'],
        [
            'markup in the name safely as text',
            { domName: '<img src=x onerror=alert(1)>' },
            '<img src=x onerror=alert(1)>',
        ],
    ]) {
        it(`shows the participant name from ${source}`, async () => {
            const h = createHarness(options);
            h.client.askPeerRemoteControl('participant-id');
            const { document } = new JSDOM(h.dialogs[0].html).window;
            assert.equal(document.querySelector('strong').textContent, expected);
            assert.equal(document.querySelector('img'), null);
        });
    }

    for (const dismiss of ['cancel', 'esc', 'backdrop']) {
        it(`does not send or replace an existing pending request on ${dismiss}`, async () => {
            const h = createHarness();
            h.client.remoteControlPeerId = 'existing-peer';
            const request = h.client.askPeerRemoteControl('participant-id');
            h.resolve({ isConfirmed: false, dismiss });
            await request;
            assert.equal(h.commands.length, 0);
            assert.equal(h.toasts.length, 0);
            assert.equal(h.client.remoteControlPeerId, 'existing-peer');
        });
    }

    for (const options of [{ enabled: false }, { presenter: false }]) {
        it(`does not open a dialog when ${JSON.stringify(options)}`, async () => {
            const h = createHarness(options);
            await h.client.askPeerRemoteControl('participant-id');
            assert.equal(h.dialogs.length, 0);
            assert.equal(h.commands.length, 0);
        });
    }

    for (const change of ['feature disabled', 'presenter role removed']) {
        it(`does not send if ${change} while the dialog is open`, async () => {
            const h = createHarness();
            const request = h.client.askPeerRemoteControl('participant-id');
            if (change === 'feature disabled') h.client.remoteControlEnabled = false;
            else h.context.isPresenter = false;
            h.resolve({ isConfirmed: true });
            await request;
            assert.equal(h.commands.length, 0);
            assert.equal(h.toasts.length, 0);
        });
    }
});

describe('remote control answers', () => {
    const templates = roomHtml.match(/<template id="popupRemoteControl\w+">[\s\S]*?<\/template>/g).join('');

    function createDialogs() {
        const { window } = new JSDOM(templates);
        const popup = window.document.createElement('div');
        const h = { popup, window, commands: [], copied: [], href: null };
        const context = vm.createContext({
            document: window.document,
            window: {
                location: {
                    set href(url) {
                        h.href = url;
                    },
                },
            },
            swalBackground: '#222',
            setTimeout: () => {},
            copyTextToClipboard: async (text) => !!h.copied.push(text),
            Swal: {
                getPopup: () => popup,
                fire: (options) => {
                    h.options = options;
                    popup.innerHTML = options.html;
                    options.didOpen?.(popup);
                    return new Promise((resolve) => (h.resolve = resolve));
                },
            },
        });
        vm.runInContext(templateSource, context);
        vm.runInContext(`${clientSource}; globalThis.Client = RoomClient;`, context);
        h.client = Object.create(context.Client.prototype);
        Object.assign(h.client, {
            remoteControlEnabled: true,
            remoteControlDownloadUrl: '/remote-control/setup',
            peer_name: 'Alex',
            peer_id: 'alex-id',
            sound: () => {},
            emitCmd: (cmd) => h.commands.push(cmd),
        });
        h.$ = (selector) => popup.querySelector(selector);
        return h;
    }

    it('shows the error of each field, and sends only valid credentials', async () => {
        const h = createDialogs();
        h.client.confirmPeerRemoteControl({ from_peer_id: 'boss-id', from_peer_name: 'Boss', setup_token: 'a.b' });
        assert.equal(h.$('a').getAttribute('href'), '/remote-control/setup?t=a.b');
        const errors = () => ['Id', 'Password'].filter((name) => !h.$(`#remoteControl${name}Error`).hidden);
        const type = (id, password) => {
            h.$('#remoteControlId').value = id;
            h.$('#remoteControlPassword').value = password;
            return h.options.preConfirm();
        };
        assert.deepEqual(errors(), []);
        assert.equal(type('12', ''), false);
        assert.deepEqual(errors(), ['Id', 'Password']);
        h.$('#remoteControlId').dispatchEvent(new h.window.Event('input'));
        assert.deepEqual(errors(), ['Password'], 'typing clears the error of that field');
        assert.equal(type('123 456 789', '<img>'), false);
        assert.deepEqual(errors(), ['Password']);

        h.resolve({ isConfirmed: true, value: type('123 456 789', ' secret ') });
        await new Promise(setImmediate);
        const { type: command, peer_id, data } = h.commands[0];
        assert.deepEqual(
            { command, peer_id, data: { ...data } },
            { command: 'remoteControlOK', peer_id: 'boss-id', data: { id: '123456789', password: 'secret' } }
        );
    });

    it('shows and hides the password', () => {
        const h = createDialogs();
        h.client.confirmPeerRemoteControl({ from_peer_id: 'boss-id', from_peer_name: 'Boss' });
        h.$('#remoteControlPasswordToggle').click();
        assert.equal(h.$('#remoteControlPassword').type, 'text');
        h.$('#remoteControlPasswordToggle').click();
        assert.equal(h.$('#remoteControlPassword').type, 'password');
    });

    it('groups the ID as RustDesk does, but copies and opens it without spaces', async () => {
        const h = createDialogs();
        h.client.remoteControlPeerId = 'alex-id';
        h.client.handleRemoteControlOK({
            from_peer_id: 'alex-id',
            from_peer_name: 'Alex',
            data: { id: '1234567890', password: 'p#1' },
        });
        assert.deepEqual(
            [...h.popup.querySelectorAll('code')].map((el) => el.textContent),
            ['1 234 567 890', 'p#1']
        );
        assert.equal(h.client.formatRemoteControlId('my-laptop'), 'my-laptop');
        h.$('[data-copy="id"]').click();
        await new Promise(setImmediate);
        assert.deepEqual(h.copied, ['1234567890']);
        assert.equal(h.$('[data-copy="id"] i').className, 'fas fa-check');
        h.resolve({ isConfirmed: true });
        await new Promise(setImmediate);
        assert.equal(h.href, 'rustdesk://connection/new/1234567890?password=p%231');
    });
});
