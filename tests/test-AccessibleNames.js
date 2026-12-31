'use strict';

// npx mocha tests/test-AccessibleNames.js

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const roomSource = read('public/js/Room.js');
const roomHtml = read('public/views/Room.html');

function extractFunction(name) {
    const match = roomSource.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`));
    assert.ok(match, `${name} not found`);
    return match[0];
}

function setup(isMobile) {
    const { window } = new JSDOM('<button id="mic"><i></i></button>', { runScripts: 'outside-only' });
    window.eval(`
        var isMobileDevice = ${isMobile};
        var tooltips = [];
        var tippy = (element, options) => tooltips.push(options.content);
        ${extractFunction('setTippy')}
        ${extractFunction('syncTooltipAriaLabel')}
    `);
    return window;
}

describe('test-AccessibleNames', () => {
    it('names icon buttons on mobile, where they have no tooltip', () => {
        const window = setup(true);
        window.setTippy('mic', 'Stop the audio', 'top');
        assert.equal(window.document.getElementById('mic').getAttribute('aria-label'), 'Stop the audio');
        assert.equal(window.tooltips.length, 0);
    });

    it('keeps tooltip and name in sync on desktop', () => {
        const window = setup(false);
        window.setTippy('mic', 'Stop the audio', 'top');
        window.setTippy('mic', 'Microphone unavailable', 'top');
        assert.equal(window.document.getElementById('mic').getAttribute('aria-label'), 'Microphone unavailable');
        assert.deepEqual([...window.tooltips], ['Stop the audio', 'Microphone unavailable']);
    });

    it('names every switch, slider and select of the settings', () => {
        const { document } = new JSDOM(roomHtml).window;
        const controls = [
            ...document.querySelectorAll('#mySettings :is(select, input[type="checkbox"], input[type="range"])'),
        ];
        const unnamed = controls.filter(
            (el) => !el.matches('[aria-label], [aria-labelledby], [title]') && !el.labels.length
        );
        assert.ok(controls.length > 50);
        assert.deepEqual(
            unnamed.map((el) => el.id),
            []
        );
    });

    it('serves the 404 page with assets that resolve at any URL depth', () => {
        assert.doesNotMatch(read('public/views/404.html'), /(?:src|href)="\.\.?\//);
    });
});
