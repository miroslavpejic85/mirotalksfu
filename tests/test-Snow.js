'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const snowScript = fs.readFileSync(path.join(__dirname, '../public/js/Snow.js'), 'utf8');

const setup = ({ month = 11, container = true, reducedMotion = false } = {}) => {
    const dom = new JSDOM(
        `<!DOCTYPE html><body>${container ? '<div id="snow-container"></div>' : ''}<button>x</button></body>`,
        { url: 'https://example.com', runScripts: 'outside-only' }
    );
    const fixedNow = new Date(2026, month, 15).getTime();
    dom.window.eval(`(() => {
        const RealDate = Date;
        window.Date = class extends RealDate {
            constructor(...args) { super(...(args.length ? args : [${fixedNow}])); }
        };
    })()`);
    dom.window.matchMedia = () => ({ matches: reducedMotion });
    return dom;
};

const loaded = (dom) =>
    dom.window.document.readyState === 'complete'
        ? Promise.resolve()
        : new Promise((resolve) => dom.window.addEventListener('load', resolve, { once: true }));

const flakes = (dom) => dom.window.document.querySelectorAll('#snow-container .snow').length;

describe('Snow', () => {
    let dom;

    afterEach(() => dom?.window.close());

    it('does nothing when the page has no snow container', async () => {
        dom = setup({ container: false });
        const errors = [];
        dom.window.addEventListener('error', (e) => errors.push(e.error));
        dom.window.eval(snowScript);
        await loaded(dom);
        dom.window.document.querySelector('button').click();
        assert.deepEqual(errors, []);
    });

    for (const [label, opts] of [
        ['outside December/January', { month: 5 }],
        ['when reduced motion is preferred', { reducedMotion: true }],
    ]) {
        it(`is disabled ${label}`, async () => {
            dom = setup(opts);
            dom.window.eval(snowScript);
            await loaded(dom);
            assert.equal(dom.window.document.getElementById('snow-container'), null);
        });
    }

    for (const month of [11, 0]) {
        it(`snows in month ${month} and keeps snowing after a click`, async () => {
            dom = setup({ month });
            dom.window.eval(snowScript);
            await loaded(dom);
            assert.equal(flakes(dom), 30);

            dom.window.document.querySelector('button').click();
            assert.equal(flakes(dom), 30);
        });
    }

    it('fades out and is removed within 20 seconds', async () => {
        dom = setup();
        const timers = [];
        dom.window.setTimeout = (fn, ms) => timers.push({ fn, ms });
        dom.window.eval(snowScript);
        await loaded(dom);
        const container = dom.window.document.getElementById('snow-container');

        const stop = timers.shift();
        stop.fn();
        assert.equal(container.style.opacity, '0');
        assert.equal(flakes(dom), 30);

        const remove = timers.shift();
        remove.fn();
        assert.equal(container.isConnected, false);
        assert.ok(stop.ms + remove.ms <= 20000);
    });
});
