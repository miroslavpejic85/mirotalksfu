'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const landingPath = path.join(__dirname, '../public/views/landing.html');
const landingHtml = fs.readFileSync(landingPath, 'utf8');
const brandScript = fs.readFileSync(path.join(__dirname, '../public/js/Brand.js'), 'utf8');

describe('Landing brand visibility', () => {
    for (const source of ['server', 'cache']) {
        for (const landingAbout of [true, false]) {
            for (const faq of [true, false]) {
                it(`${source}: About=${landingAbout}, FAQ=${faq}`, async () => {
                    const dom = new JSDOM(landingHtml, {
                        url: 'https://example.com',
                        runScripts: 'outside-only',
                    });
                    try {
                        const brand = { html: { landingAbout, faq } };
                        if (source === 'cache') {
                            dom.window.sessionStorage.setItem('brandData', JSON.stringify(brand));
                        }
                        dom.window.fetch = async () => ({ ok: true, json: async () => ({ message: brand }) });
                        dom.window.console.log = () => {};
                        const ready = new Promise((resolve) =>
                            dom.window.document.addEventListener('brand:ready', resolve, { once: true })
                        );
                        dom.window.eval(brandScript);
                        await ready;

                        for (const [id, visible] of [
                            ['about', landingAbout],
                            ['navAboutLink', landingAbout],
                            ['faq', faq],
                            ['navFaqLink', faq],
                        ]) {
                            assert.equal(dom.window.document.getElementById(id).style.display, visible ? '' : 'none');
                        }
                        assert.equal(dom.window.document.getElementById('features').style.display, '');
                    } finally {
                        dom.window.close();
                    }
                });
            }
        }
    }

    it('hides the pricing and support sections and nav links when supportUs is false', async () => {
        const dom = new JSDOM(landingHtml, { url: 'https://example.com', runScripts: 'outside-only' });
        try {
            const brand = { html: { supportUs: false } };
            dom.window.fetch = async () => ({ ok: true, json: async () => ({ message: brand }) });
            dom.window.console.log = () => {};
            const ready = new Promise((resolve) =>
                dom.window.document.addEventListener('brand:ready', resolve, { once: true })
            );
            dom.window.eval(brandScript);
            await ready;
            for (const id of ['pricing', 'navPricingLink', 'supportUs', 'navSupportLink']) {
                assert.equal(dom.window.document.getElementById(id).style.display, 'none');
            }
            assert.equal(dom.window.document.getElementById('faq').style.display, '');
        } finally {
            dom.window.close();
        }
    });

    it('keeps the new sections visible with older cached branding settings', async () => {
        const dom = new JSDOM(landingHtml, { url: 'https://example.com', runScripts: 'outside-only' });
        try {
            dom.window.sessionStorage.setItem('brandData', JSON.stringify({ html: { features: false } }));
            dom.window.console.log = () => {};
            const ready = new Promise((resolve) =>
                dom.window.document.addEventListener('brand:ready', resolve, { once: true })
            );
            dom.window.eval(brandScript);
            await ready;
            for (const id of ['about', 'faq', 'navAboutLink', 'navFaqLink']) {
                assert.equal(dom.window.document.getElementById(id).style.display, '');
            }
            assert.equal(dom.window.document.getElementById('features').style.display, 'none');
        } finally {
            dom.window.close();
        }
    });

    it('shows the current year in the footer copyright of every page', () => {
        const viewsDir = path.join(__dirname, '../public/views');
        const pages = fs
            .readdirSync(viewsDir)
            .filter((file) => file.endsWith('.html'))
            .map((file) => [file, fs.readFileSync(path.join(viewsDir, file), 'utf8')])
            .filter(([, html]) => html.includes('&copy;'));
        assert.ok(pages.length > 0);
        for (const [file, html] of pages) {
            const dom = new JSDOM(html, { url: 'https://example.com', runScripts: 'outside-only' });
            try {
                dom.window.console.log = () => {};
                dom.window.sessionStorage.setItem('brandData', '{}');
                dom.window.Date.prototype.getFullYear = () => 2042;
                dom.window.eval(brandScript);
                const copyright = dom.window.document.querySelector('.copyright-year').parentElement;
                assert.equal(copyright.textContent.trim(), '© 2042 MiroTalk SFU', file);
                assert.match(html, /<script defer src="[^"]*\/js\/Brand\.js">/, file);
            } finally {
                dom.window.close();
            }
        }
    });
});
