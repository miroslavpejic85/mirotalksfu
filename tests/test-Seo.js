const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { buildRobotsTxt, buildSitemapXml, buildJsonLd } = require('../app/src/Seo');
const HtmlInjector = require('../app/src/HtmlInjector');

describe('test-Seo', function () {
    const landing = path.join(__dirname, '../public/views/landing.html');
    const room = path.join(__dirname, '../public/views/Room.html');

    it('robots.txt disallows private pages and advertises the sitemap', () => {
        const txt = buildRobotsTxt('https://example.com/');
        assert.ok(txt.includes('Disallow: /join'));
        assert.ok(txt.includes('Sitemap: https://example.com/sitemap.xml'));
        assert.ok(!txt.includes('Disallow: /\n'));
    });

    it('robots.txt blocks everything for protected hosts', () => {
        const txt = buildRobotsTxt('https://example.com', { blockAll: true });
        assert.ok(txt.includes('Disallow: /\n'));
        assert.ok(!txt.includes('Sitemap:'));
    });

    it('sitemap lists only public pages under the configured base url', () => {
        const xml = buildSitemapXml('https://example.com/', new Date('2026-01-02T00:00:00Z'));
        assert.ok(xml.includes('<loc>https://example.com/</loc>'));
        assert.ok(xml.includes('<loc>https://example.com/privacy</loc>'));
        assert.ok(xml.includes('<lastmod>2026-01-02</lastmod>'));
        assert.ok(!xml.includes('/join'));
    });

    it('JSON-LD is valid JSON and cannot break out of the script tag', () => {
        const json = buildJsonLd({
            name: 'MiroTalk SFU',
            description: '</script><script>alert(1)</script>',
            url: 'https://example.com',
            image: 'https://example.com/i.png',
        });
        assert.ok(!json.includes('<'));
        const data = JSON.parse(json);
        assert.strictEqual(data['@graph'][1]['@type'], 'SoftwareApplication');
    });

    it('landing page injects canonical, valid JSON-LD blocks and no leftover placeholders', () => {
        const brand = { htmlInjection: true, og: { url: 'https://example.com/' } };
        const injector = new HtmlInjector([landing], brand);
        let html = '';
        injector.injectHtml(landing, { headersSent: false, send: (body) => (html = body) });
        injector.cleanup();

        assert.ok(html.includes('<link rel="canonical" href="https://example.com/" />'));
        assert.ok(!/{{(CANONICAL_URL|JSON_LD|OG_[A-Z_]+)}}/.test(html));
        const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
        assert.strictEqual(blocks.length, 2);
        blocks.forEach((b) => JSON.parse(b[1]));
        assert.ok(html.includes('id="faq"') && html.includes('id="about"'));
    });

    for (const landingAbout of [true, false]) {
        for (const faq of [true, false]) {
            it(`landing visibility follows About=${landingAbout}, FAQ=${faq}`, () => {
                const brand = { htmlInjection: true, html: { landingAbout, faq } };
                const injector = new HtmlInjector([landing], brand);
                let html = '';
                try {
                    injector.injectHtml(landing, { headersSent: false, send: (body) => (html = body) });
                } finally {
                    injector.cleanup();
                }

                assert.strictEqual(html.includes('id="about"'), landingAbout);
                assert.strictEqual(html.includes('id="navAboutLink"'), landingAbout);
                assert.strictEqual(html.includes('id="faq"'), faq);
                assert.strictEqual(html.includes('id="navFaqLink"'), faq);
                assert.ok(html.includes('id="features"') && html.includes('id="tryEasier"'));
                assert.ok(html.includes('id="supportUs"') && html.includes('id="navSupportLink"'));
                assert.ok(!html.includes('<!-- LANDING_'));
                const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
                assert.strictEqual(blocks.length, faq ? 2 : 1);
                assert.strictEqual(
                    blocks.some((block) => JSON.parse(block[1])['@type'] === 'FAQPage'),
                    faq
                );
            });
        }
    }

    it('keeps static landing sections when brand injection is disabled', () => {
        const injector = new HtmlInjector([landing], {
            htmlInjection: false,
            html: { landingAbout: false, faq: false },
        });
        let html = '';
        try {
            injector.injectHtml(landing, { headersSent: false, send: (body) => (html = body) });
        } finally {
            injector.cleanup();
        }
        assert.ok(html.includes('id="about"') && html.includes('id="navAboutLink"'));
        assert.ok(html.includes('id="faq"') && html.includes('id="navFaqLink"'));
    });

    it('strips the pricing and support sections and nav links when supportUs is false', () => {
        const injector = new HtmlInjector([landing], { htmlInjection: true, html: { supportUs: false } });
        let html = '';
        try {
            injector.injectHtml(landing, { headersSent: false, send: (body) => (html = body) });
        } finally {
            injector.cleanup();
        }
        assert.ok(!html.includes('id="supportUs"') && !html.includes('href="#supportUs"'));
        assert.ok(!html.includes('id="pricing"') && !html.includes('href="#pricing"'));
        assert.ok(html.includes('id="about"') && html.includes('id="faq"') && html.includes('id="footer"'));
    });

    for (const [label, brand, enabled] of [
        ['is on by default', { htmlInjection: true, html: {} }, true],
        ['is on without brand injection', { htmlInjection: false }, true],
        ['is removed with SHOW_SNOW=false', { htmlInjection: true, html: { snow: false } }, false],
        [
            'is removed with SHOW_SNOW=false without brand injection',
            { htmlInjection: false, html: { snow: false } },
            false,
        ],
    ]) {
        it(`landing snow ${label}`, () => {
            const injector = new HtmlInjector([landing], brand);
            let html = '';
            try {
                injector.injectHtml(landing, { headersSent: false, send: (body) => (html = body) });
            } finally {
                injector.cleanup();
            }
            assert.strictEqual(html.includes('id="snow-container"'), enabled);
            assert.strictEqual(html.includes('js/Snow.js'), enabled);
            assert.strictEqual(html.includes('css/Snow.css'), enabled);
            assert.ok(!html.includes('SNOW_START') && html.includes('id="features"'));
        });
    }

    it('room pages are not indexable', () => {
        assert.ok(fs.readFileSync(room, 'utf8').includes('<meta name="robots" content="noindex, nofollow" />'));
    });
});
