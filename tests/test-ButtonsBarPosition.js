'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const roomClientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

describe('buttons bar position', () => {
    let dom;
    let window;
    let bottomButtons;
    let RoomClientProto;
    let reserveSyncs;

    beforeEach(() => {
        dom = new JSDOM('<div id="bottomButtons"><div class="split-btn"><div class="dropdown"></div></div></div>', {
            runScripts: 'outside-only',
        });
        window = dom.window;
        bottomButtons = window.document.getElementById('bottomButtons');
        window.bottomButtons = bottomButtons;
        reserveSyncs = 0;
        window.syncButtonsBarReserve = () => reserveSyncs++;
        window.eval(`${roomClientSource}\nwindow.RoomClientForTest = RoomClient;`);
        RoomClientProto = window.RoomClientForTest.prototype;
    });

    afterEach(() => dom.window.close());

    function createClient() {
        const client = Object.create(RoomClientProto);
        client.isMobileDevice = false;
        client.getPinnedSidePanelWidth = () => 20;
        return client;
    }

    it('places a vertical bar on the side and opens its split menus to the right', () => {
        const client = createClient();
        const dropdown = bottomButtons.querySelector('.dropdown');

        client.changeBtnsBarPosition('vertical');

        assert.equal(bottomButtons.dataset.position, 'vertical');
        assert.equal(window.document.documentElement.style.getPropertyValue('--bottom-btns-flex-direction'), 'column');
        assert.equal(window.document.documentElement.style.getPropertyValue('--bottom-btns-left'), '15px');
        assert.ok(dropdown.classList.contains('dropend'));
        assert.ok(!dropdown.classList.contains('dropup'));
        assert.equal(reserveSyncs, 1);
    });

    it('places a horizontal bar below the meeting and opens its split menus upward', () => {
        const client = createClient();
        const dropdown = bottomButtons.querySelector('.dropdown');

        client.changeBtnsBarPosition('horizontal');

        assert.equal(bottomButtons.dataset.position, 'horizontal');
        assert.equal(window.document.documentElement.style.getPropertyValue('--bottom-btns-flex-direction'), 'row');
        assert.equal(window.document.documentElement.style.getPropertyValue('--bottom-btns-bottom'), '0');
        assert.equal(window.document.documentElement.style.getPropertyValue('--bottom-btns-left'), '40%');
        assert.ok(dropdown.classList.contains('dropup'));
        assert.ok(!dropdown.classList.contains('dropend'));
        assert.equal(reserveSyncs, 1);
    });
});

describe('buttons bar size', () => {
    const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/Room.js'), 'utf8');
    const sizeSource = roomSource.slice(
        roomSource.indexOf('const BUTTONS_BAR_SIZES'),
        roomSource.indexOf('// Reserve room under the video grid')
    );
    const BUTTONS = 9;
    // Everything but the main buttons: chevrons, gaps, padding
    const EXTRAS = { full: 230, small: 152, compact: 127 };
    let dom;
    let bar;
    let overflow;

    function fit({ width, height = 800, left = '50%', position = 'horizontal' }) {
        dom = new JSDOM(`<div id="bottomButtons">${'<button></button>'.repeat(BUTTONS)}</div>`, {
            runScripts: 'outside-only',
        });
        const { window } = dom;
        bar = window.document.getElementById('bottomButtons');
        bar.dataset.position = position;
        window.bottomButtons = bar;
        window.innerWidth = width;
        window.innerHeight = height;
        window.document.documentElement.style.setProperty('--bottom-btns-left', left);
        window.placeToolbarOverflow = (isCompact) => (overflow = isCompact);

        const prop = position === 'vertical' ? '--toolbar-btn-height' : '--toolbar-btn-width';
        const button = () => (bar.dataset.size === 'full' ? 48 : parseFloat(bar.style.getPropertyValue(prop)) || 40);
        const length = () => BUTTONS * button() + EXTRAS[bar.dataset.size || 'full'];
        Object.defineProperty(bar, 'offsetWidth', { get: () => (position === 'vertical' ? 94 : length()) });
        Object.defineProperty(bar, 'offsetHeight', { get: () => (position === 'vertical' ? length() : 64) });
        bar.querySelectorAll('button').forEach((btn) =>
            Object.defineProperty(btn, 'offsetWidth', { get: () => button() })
        );
        window.getComputedStyle = (el) => ({
            getPropertyValue: (name) => el.style.getPropertyValue(name) || '40px',
        });
        window.eval(`${sizeSource}\nsyncButtonsBarSize();`);
        return { size: bar.dataset.size, length: length(), wraps: 'wrap' in bar.dataset };
    }

    afterEach(() => dom.window.close());

    it('keeps the full size when there is room', () => {
        assert.deepEqual(fit({ width: 1280 }), { size: 'full', length: 662, wraps: false });
        assert.equal(overflow, false);
    });

    it('fits windows between the phone and the full size without hiding buttons', () => {
        for (const width of [660, 600, 525, 511]) {
            const { size, length, wraps } = fit({ width });
            assert.equal(size, 'small', `${width}px`);
            assert.ok(length <= width - 16, `${width}px: bar is ${length}px`);
            assert.equal(wraps, false);
            assert.equal(overflow, false);
        }
    });

    it('moves the secondary buttons into the menu on phones', () => {
        const { size, length } = fit({ width: 430 });
        assert.equal(size, 'compact');
        assert.ok(length <= 430 - 16);
        assert.equal(overflow, true);
    });

    it('wraps only when the smallest buttons do not fit', () => {
        assert.equal(fit({ width: 320 }).wraps, true);
    });

    it('fits the space left by a pinned side panel', () => {
        const { size, length } = fit({ width: 800, left: '37.5%' });
        assert.equal(size, 'small');
        assert.ok(length <= 600 - 16);
    });

    it('fits a vertical bar in the window height', () => {
        const { size, length } = fit({ width: 1280, height: 540, position: 'vertical' });
        assert.equal(size, 'small');
        assert.ok(length <= 540 - 16);
    });
});
