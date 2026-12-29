'use strict';

// npx mocha tests/test-EmailInviteRules.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const read = (...file) => fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
const rulesSource = read('public', 'js', 'Rules.js');
const roomHtml = read('public', 'views', 'Room.html').replace(/<script[\s\S]*?<\/script>/g, '');
const noop = () => {};

describe('email invitation (SHOW_EMAIL_INVITE)', () => {
    let dom;

    afterEach(() => dom.window.close());

    // Elements are reachable by id as globals, like in the page
    function setup(sendEmailInvitation) {
        dom = new JSDOM(roomHtml, { runScripts: 'outside-only' });
        const { window } = dom;
        const byId = (el) => (typeof el === 'string' ? window.document.getElementById(el) : el);
        Object.assign(window, {
            console: { log: noop },
            show: (el) => byId(el)?.classList.remove('hidden'),
            hide: (el) => byId(el)?.classList.add('hidden'),
            elemDisplay: noop,
            updateJoinLockButtons: noop,
            refreshExitButtonTooltip: noop,
            loadModeratorDataFromRoom: noop,
            isRoomLocked: false,
            isBroadcastingEnabled: false,
            isLobbyEnabled: false,
            hostOnlyRecording: false,
            VideoAI: {},
            rc: { getId: byId },
        });
        const context = dom.getInternalVMContext();
        vm.runInContext(rulesSource, context);
        vm.runInContext(`BUTTONS.settings.sendEmailInvitation = ${sendEmailInvitation}`, context);
        return (isPresenter) => {
            vm.runInContext(`handleRules(${isPresenter}, false)`, context);
            return ['sendEmailInvitation', 'participantsEmailInviteBtn', 'shareCardActions'].filter(
                (id) => !byId(id).classList.contains('hidden')
            );
        };
    }

    it('is hidden everywhere when disabled, for presenters and promoted guests too', () => {
        const visible = setup(false);
        assert.deepEqual(visible(true), []);
        assert.deepEqual(visible(false), []);
        assert.deepEqual(visible(true), []);
    });

    it('stays for presenters when enabled, and in the share card for guests', () => {
        const visible = setup(true);
        assert.deepEqual(visible(false), ['shareCardActions']);
        assert.deepEqual(visible(true), ['sendEmailInvitation', 'participantsEmailInviteBtn', 'shareCardActions']);
        assert.deepEqual(visible(false), ['shareCardActions']);
    });
});
