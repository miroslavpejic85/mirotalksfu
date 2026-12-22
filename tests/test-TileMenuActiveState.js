'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

describe('video tile options menu active state', () => {
    let dom;
    let client;
    let document;

    beforeEach(() => {
        dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
        dom.window.eval(`${clientSource}\nwindow.RoomClient = RoomClient;`);
        client = Object.create(dom.window.RoomClient.prototype);
        document = dom.window.document;
    });

    afterEach(() => dom.window.close());

    it('highlights enabled toggles each time the menu opens', () => {
        const pin = document.createElement('button');
        const mirror = document.createElement('button');
        const video = document.createElement('video');
        const menu = document.createElement('div');
        const trigger = document.createElement('div');
        const button = document.createElement('button');
        trigger.appendChild(button);
        menu.append(
            client.createResponsiveDropdownItem(pin, 'Pin Video'),
            client.createDropdownItem(mirror, 'Mirror', menu, null, () => video.classList.contains('mirror'))
        );
        document.body.append(pin, trigger, menu);
        client.handleDropdownEvents(trigger, button, menu);
        const [pinItem, mirrorItem] = menu.children;
        const open = () => trigger.dispatchEvent(new dom.window.Event('mouseenter'));

        open();
        assert.equal(pinItem.classList.contains('active'), false);
        assert.equal(mirrorItem.classList.contains('active'), false);

        pin.style.color = 'var(--state-on)';
        video.classList.add('mirror');
        open();
        assert.equal(pinItem.classList.contains('active'), true);
        assert.equal(mirrorItem.classList.contains('active'), true);

        pin.style.color = 'white';
        video.classList.remove('mirror');
        open();
        assert.equal(pinItem.classList.contains('active'), false);
        assert.equal(mirrorItem.classList.contains('active'), false);
    });
});
