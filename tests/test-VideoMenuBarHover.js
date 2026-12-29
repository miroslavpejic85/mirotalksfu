'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const sinon = require('sinon');
const { JSDOM } = require('jsdom');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/RoomClient.js'), 'utf8');

describe('video tile header (videoMenuBar) hover and tap', () => {
    let dom;
    let window;
    let document;
    let clock;
    let client;
    let tile;
    let bar;
    let menu;
    let menuItem;
    let outside;

    function setup({ desktop = true, keepVisible = false } = {}) {
        dom = new JSDOM(
            `<!doctype html><html><body${keepVisible ? ' class="keep-video-buttons-visible"' : ''}>
                <div id="outside"></div>
                <div id="tile">
                    <div id="tile__vb" class="videoMenuBar hidden">
                        <div class="navbar-dropdown"><button id="tile__dropdownBtn"></button></div>
                    </div>
                </div>
                <div id="menu" class="navbar-dropdown-content show"><div id="menuItem"></div></div>
            </body></html>`,
            { runScripts: 'outside-only' }
        );
        window = dom.window;
        document = window.document;
        clock = sinon.useFakeTimers({ global: window });
        window.participantsCount = 2;
        window.animateCSS = sinon.spy();
        window.setCamerasBorderNone = () => {};
        window.show = (el) => el.classList.remove('hidden');
        window.hide = (el) => el.classList.add('hidden');
        window.hideVideoMenuBar = (keepId) =>
            document.querySelectorAll('.videoMenuBar').forEach((vb) => vb.id !== keepId && window.hide(vb));
        window.eval(`${clientSource}\nwindow.RoomClient = RoomClient;`);

        tile = document.getElementById('tile');
        bar = document.getElementById('tile__vb');
        menu = document.getElementById('menu');
        menuItem = document.getElementById('menuItem');
        outside = document.getElementById('outside');
        // The ⋮ menu lives in <body>, outside the tile
        document.getElementById('tile__dropdownBtn')._dropdownContent = menu;

        client = Object.create(window.RoomClient.prototype);
        client.isDesktopDevice = desktop;
        client.isMobileDevice = !desktop;
        client.handleVB('tile', 'tile__vb');
    }

    afterEach(() => {
        clock.restore();
        window.close();
    });

    const isBarVisible = () => !bar.classList.contains('hidden');
    const leave = (from, to) => from.dispatchEvent(new window.MouseEvent('mouseleave', { relatedTarget: to }));
    const enter = (el, from) => el.dispatchEvent(new window.MouseEvent('mouseenter', { relatedTarget: from }));

    it('keeps the header while the pointer is in its menu and hides it once the pointer leaves both', () => {
        setup();
        enter(tile, outside);
        assert.equal(isBarVisible(), true);

        leave(tile, menuItem);
        enter(menu, tile);
        clock.tick(1000);
        assert.equal(isBarVisible(), true);

        leave(menu, tile);
        enter(tile, menuItem);
        assert.equal(isBarVisible(), true);
        assert.equal(window.animateCSS.callCount, 1, 'returning from the menu must not replay the entrance');

        leave(tile, outside);
        clock.tick(200);
        assert.equal(isBarVisible(), false);
        assert.equal(menu.classList.contains('show'), false);
    });

    it('keeps the header of the next tile when the previous one closes its menu late', () => {
        setup();
        const next = document.createElement('div');
        next.id = 'next';
        next.innerHTML = '<div id="next__vb" class="videoMenuBar hidden"></div>';
        document.body.appendChild(next);
        client.handleVB('next', 'next__vb');

        enter(tile, outside);
        leave(tile, next);
        enter(next, tile);
        clock.tick(1000);
        assert.equal(document.getElementById('next__vb').classList.contains('hidden'), false);
        assert.equal(isBarVisible(), false);
        assert.equal(menu.classList.contains('show'), false);
    });

    it('does not replay the entrance or toggle a kept-visible header on hover or tap', () => {
        setup({ keepVisible: true });
        enter(tile, outside);
        leave(tile, outside);
        enter(tile, outside);
        assert.equal(window.animateCSS.callCount, 0);

        window.close();
        clock.restore();
        setup({ desktop: false, keepVisible: true });
        tile.click();
        tile.click();
        assert.equal(isBarVisible(), true);
        assert.equal(window.animateCSS.callCount, 0);
    });
});
