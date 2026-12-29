'use strict';

// npx mocha tests/test-TileControls.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const sinon = require('sinon');
const { JSDOM } = require('jsdom');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

describe('camera tile controls in the center of the video', () => {
    let window;
    let document;
    let clock;

    beforeEach(() => {
        ({ window } = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' }));
        ({ document } = window);
        clock = sinon.useFakeTimers();
        Object.assign(window, { setTimeout, clearTimeout });
    });

    afterEach(() => {
        clock.restore();
        window.close();
    });

    describe('when the pointer rests', () => {
        let onTouchRest;
        const isIdle = () => document.body.classList.contains('tile-controls-idle');
        const point = (type, pointerType) =>
            document.body.dispatchEvent(Object.assign(new window.Event(type, { bubbles: true }), { pointerType }));

        beforeEach(() => {
            onTouchRest = sinon.spy();
            window.eval(`${read('public/js/TileControls.js')}\nwindow.TileControls = TileControls;`);
            new window.TileControls(onTouchRest);
        });

        it('hides them until the mouse moves again', () => {
            point('pointermove', 'mouse');
            clock.tick(2500);
            point('pointermove', 'mouse');
            clock.tick(2500);
            assert.equal(isIdle(), false);
            clock.tick(500);
            assert.equal(isIdle(), true);
            point('pointermove', 'mouse');
            assert.equal(isIdle(), false);
        });

        it('keeps them while a tile menu is open', () => {
            document.body.innerHTML = '<div class="navbar-dropdown-content show"></div>';
            point('pointermove', 'mouse');
            clock.tick(10000);
            assert.equal(isIdle(), false);
            document.body.innerHTML = '';
            clock.tick(3000);
            assert.equal(isIdle(), true);
        });

        it('closes the ones opened by a tap, so the next tap opens them again', () => {
            point('pointerdown', 'touch');
            clock.tick(4000);
            assert.equal(onTouchRest.callCount, 1);
            assert.equal(isIdle(), false);
        });
    });

    describe('options menu', () => {
        let client;
        let trigger;
        let button;
        let menu;
        const isOpen = () => menu.classList.contains('show');
        const mouse = (type) => trigger.dispatchEvent(new window.MouseEvent(type));

        beforeEach(() => {
            window.eval(`${read('public/js/RoomClient.js')}\nwindow.RoomClient = RoomClient;`);
            client = Object.create(window.RoomClient.prototype);
            document.body.innerHTML =
                '<div class="tile-center-bar"><button id="pin"></button><div id="trigger"><button></button></div></div><div id="menu"></div>';
            trigger = document.getElementById('trigger');
            button = trigger.firstChild;
            menu = document.getElementById('menu');
            client.handleDropdownEvents(trigger, button, menu);
        });

        it('does not open when the mouse only crosses the button', () => {
            mouse('mouseenter');
            clock.tick(100);
            mouse('mouseleave');
            clock.tick(1000);
            assert.equal(isOpen(), false);
            mouse('mouseenter');
            clock.tick(150);
            assert.equal(isOpen(), true);
        });

        it('opens at once on click', () => {
            mouse('mouseenter');
            button.click();
            assert.equal(isOpen(), true);
        });

        it('lists the pin only when the bar has no room for it', () => {
            const pin = document.getElementById('pin');
            const item = client.createResponsiveDropdownItem(pin, 'Pin Video', 'compact');
            menu.appendChild(item);
            pin.getClientRects = () => [{}];
            button.click();
            assert.equal(item.classList.contains('in-bar'), true);
            pin.getClientRects = () => [];
            button.click();
            assert.equal(item.classList.contains('in-bar'), false);
        });
    });
});
