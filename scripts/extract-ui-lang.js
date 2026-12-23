'use strict';

/**
 * Dev helper: generate the in-room UI translation template (public/lang/en.json).
 *
 * Scans the in-room source for user-facing English strings and groups them by
 * namespace (tooltips / buttons / labels / dialogs / toasts). Values are the English
 * source itself so translators can copy en.json -> <lang>.json and fill in.
 *
 * Usage: node scripts/extract-ui-lang.js
 *
 * The output is a starting point and should be reviewed by hand before shipping.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const HTML_FILE = path.join(ROOT, 'public/views/Room.html');
const VIEWS_DIR = path.join(ROOT, 'public/views');
const LANG_DIR = path.join(ROOT, 'public/lang');
const OUT_FILE = path.join(LANG_DIR, 'en.json');

const ATTR_KEYS = ['title', 'placeholder', 'aria-label', 'data-tippy-content'];
const DIALOG_FIELDS = [
    'title',
    'titleText',
    'text',
    'confirmButtonText',
    'cancelButtonText',
    'denyButtonText',
    'inputPlaceholder',
    'footer',
];

const buckets = {
    tooltips: new Set(),
    buttons: new Set(),
    labels: new Set(),
    dialogs: new Set(),
    toasts: new Set(),
};

function decodeEntities(str) {
    return str
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&copy;/g, '\u00a9')
        .replace(/&times;/g, '\u00d7')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
}

function normalize(str) {
    return decodeEntities(str).replace(/\s+/g, ' ').trim();
}

const STOPLIST = new Set([
    'in',
    'or',
    'on',
    'off',
    'none',
    'fill',
    'true',
    'false',
    'the',
    'polls',
    'recording',
    'screen',
    'settings',
    'microphone',
    'whiteboard',
    'the file',
    'nameTitle',
    'UserName',
    'scale-down',
    'Lobby users (',
]);

function isTranslatable(str) {
    if (!str || str.length < 2) return false;
    if (str.includes('{{') || str.includes('${') || str.includes('<')) return false;
    if (!/[a-zA-Z]/.test(str)) return false; // must contain letters
    if (/:\/\//.test(str)) return false; // any URL/scheme
    if (/^[A-Za-z]$/.test(str)) return false; // single letter (shortcut keys)
    if (/x{4,}/.test(str)) return false; // placeholder patterns
    if (/^MiroTalk SFU\b/.test(str)) return false; // brand-managed titles
    if (STOPLIST.has(str)) return false;
    if (str.length > 220) return false;
    return true;
}

function add(bucket, raw) {
    const value = normalize(raw);
    if (isTranslatable(value)) buckets[bucket].add(value);
}

function unescapeJs(str) {
    return str.replace(/\\(['"\\])/g, '$1').replace(/\\n/g, ' ');
}

// Local scripts loaded by every I18n page (runtime strings share the same dictionary).
function getI18nJsFiles() {
    const files = new Set();
    const scriptRe = /<script[^>]+src\s*=\s*['"]\.\.\/js\/([^'"?#]+\.js)['"]/gi;
    for (const page of getI18nPages()) {
        const html = fs.readFileSync(page, 'utf8');
        let match;
        while ((match = scriptRe.exec(html))) files.add(path.join(ROOT, 'public/js', match[1]));
    }
    return [...files];
}

// Room.html plus every other view that loads I18n.js (same dictionary at runtime).
function getI18nPages() {
    const pages = new Set([HTML_FILE]);
    for (const name of fs.readdirSync(VIEWS_DIR).filter((file) => file.endsWith('.html'))) {
        const file = path.join(VIEWS_DIR, name);
        if (/<script[^>]+src\s*=\s*['"]\.\.\/js\/I18n\.js['"]/i.test(fs.readFileSync(file, 'utf8'))) pages.add(file);
    }
    return [...pages];
}

// Video effect and filter preset names come from the effect descriptors (label: '...')
function scanVideoEffectLabels() {
    const dir = path.join(ROOT, 'public/video-effects/effects');
    if (!fs.existsSync(dir)) return;
    const labelRe = /\blabel\s*:\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
        const src = fs.readFileSync(path.join(dir, file), 'utf8');
        let m;
        while ((m = labelRe.exec(src))) add('labels', unescapeJs(m[2]));
    }
}

function seedCuratedKeys() {
    if (!fs.existsSync(OUT_FILE)) return;
    const english = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    for (const [namespace, entries] of Object.entries(english)) {
        if (!buckets[namespace] || !entries || typeof entries !== 'object') continue;
        for (const key of Object.keys(entries)) add(namespace, key);
    }
}

function scanCallbackReturns(src, property, bucket) {
    const callbackRe = new RegExp(`\\b${property}\\s*:\\s*\\([^)]*\\)\\s*=>\\s*\\{`, 'g');
    let callback;
    while ((callback = callbackRe.exec(src))) {
        const start = callbackRe.lastIndex;
        let depth = 1;
        let index = start;
        let quote = null;
        let escaped = false;

        for (; index < src.length && depth > 0; index++) {
            const char = src[index];
            if (quote) {
                if (escaped) escaped = false;
                else if (char === '\\') escaped = true;
                else if (char === quote) quote = null;
                continue;
            }
            if (char === "'" || char === '"' || char === '`') quote = char;
            else if (char === '{') depth++;
            else if (char === '}') depth--;
        }

        const body = src.slice(start, index - 1);
        const returnRe = /return\s+(?:[^;?\n]+\?\s*)?(['"])((?:\\.|(?!\1).)*)\1(?:\s*:\s*(['"])((?:\\.|(?!\3).)*)\3)?/g;
        let returned;
        while ((returned = returnRe.exec(body))) {
            add(bucket, unescapeJs(returned[2]));
            if (returned[4]) add(bucket, unescapeJs(returned[4]));
        }
    }
}

// ####################################################
// JS scan
// ####################################################

function scanJs(file) {
    const src = fs.readFileSync(file, 'utf8');

    // Tooltips: setTippy(<id>, '<text>', ...) and this.setTippy(...)
    const tippyRe = /setTippy\(\s*[^,]+?,\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    let m;
    while ((m = tippyRe.exec(src))) add('tooltips', unescapeJs(m[2]));

    const tippyConditionalRe =
        /setTippy\(\s*[^,]+?,\s*[^,?]+\?\s*(['"])((?:\\.|(?!\1).)*)\1\s*:\s*(['"])((?:\\.|(?!\3).)*)\3/g;
    while ((m = tippyConditionalRe.exec(src))) {
        add('tooltips', unescapeJs(m[2]));
        add('tooltips', unescapeJs(m[4]));
    }

    // Tooltips: virtual background helpers pass the tooltip as an argument to setTippy()
    // createImage(id, src, '<tooltip>', ...) and setupFileUploadButton(id, src, '<tooltip>', ...)
    const vbTooltipRe = /\b(?:createImage|setupFileUploadButton)\(\s*[^,]+,\s*[^,]+,\s*(['"])((?:\\.|(?!\1).)*)\1\s*,/g;
    while ((m = vbTooltipRe.exec(src))) add('tooltips', unescapeJs(m[2]));

    // Toasts: userLog(<type>, '<text>', ...) - only plain string literals (skip templates)
    const logRe = /userLog\(\s*[^,]+?,\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = logRe.exec(src))) add('toasts', unescapeJs(m[2]));

    // Dialogs: Swal.fire fields
    const fieldRe = new RegExp(`\\b(${DIALOG_FIELDS.join('|')})\\s*:\\s*(['"])((?:\\\\.|(?!\\2).)*)\\2`, 'g');
    while ((m = fieldRe.exec(src))) add('dialogs', unescapeJs(m[3]));

    // Dialogs: Swal.fire fields using backtick literals without interpolation
    const fieldTplRe = new RegExp(`\\b(${DIALOG_FIELDS.join('|')})\\s*:\\s*\`([^\`$]*)\``, 'g');
    while ((m = fieldTplRe.exec(src))) add('dialogs', unescapeJs(m[2]));

    const conditionalFieldRe = new RegExp(
        `\\b(${DIALOG_FIELDS.join('|')})\\s*:\\s*[^,?]+\\?\\s*(['"])((?:\\\\.|(?!\\2).)*)\\2\\s*:\\s*(['"])((?:\\\\.|(?!\\4).)*)\\4`,
        'g'
    );
    while ((m = conditionalFieldRe.exec(src))) {
        add('dialogs', unescapeJs(m[3]));
        add('dialogs', unescapeJs(m[5]));
    }

    // Dialog validation messages displayed by SweetAlert.
    const validationRe = /Swal\.showValidationMessage\(\s*(?:t\(\s*)?(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = validationRe.exec(src))) add('dialogs', unescapeJs(m[2]));

    scanCallbackReturns(src, 'inputValidator', 'dialogs');

    // Explicit translation calls mark dynamically-built labels that a DOM scan cannot infer.
    const translateRe = /\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*\)/g;
    while ((m = translateRe.exec(src))) add('labels', unescapeJs(m[2]));

    // Namespace-aware runtime translations for dynamically-built controls.
    const namespacedTranslateRe =
        /(?:window\.i18n\?\.)?t\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*,\s*(['"])(tooltips|buttons|labels|dialogs|toasts)\3\s*\)/g;
    while ((m = namespacedTranslateRe.exec(src))) add(m[4], unescapeJs(m[2]));

    const translatedAttributeRe =
        /_?setTranslatedAttribute\(\s*[^,]+,\s*(['"])[^'"]+\1,\s*(?:[^,?()]+\?\s*)?(['"])((?:\\.|(?!\2).)*)\2(?:\s*:\s*(['"])((?:\\.|(?!\4).)*)\4)?,\s*(['"])(tooltips|buttons|labels|dialogs|toasts)\6\s*\)/g;
    while ((m = translatedAttributeRe.exec(src))) {
        add(m[7], unescapeJs(m[3]));
        if (m[5]) add(m[7], unescapeJs(m[5]));
    }

    // Waiting room texts (whoAreYou): BRAND value or English fallback, translated at runtime.
    const waitingRoomTextRe = /\bgetWaitingRoomText\(\s*[^,]+,\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = waitingRoomTextRe.exec(src))) add('labels', unescapeJs(m[2]));

    const dropdownRe =
        /\bcreate(?:Responsive)?Dropdown(?:Range)?Item\(\s*[^,]+,\s*(?:[^,?()]+\?\s*)?(['"])((?:\\.|(?!\1).)*)\1(?:\s*:\s*(['"])((?:\\.|(?!\3).)*)\3)?/g;
    while ((m = dropdownRe.exec(src))) {
        add('buttons', unescapeJs(m[2]));
        if (m[4]) add('buttons', unescapeJs(m[4]));
    }

    // Declarative tooltip keys used by dynamically-built control lists.
    const tooltipListRe = /\bconst\s+\w*[Tt]ooltipLabels\s*=\s*\[([\s\S]*?)\];/g;
    let tooltipList;
    while ((tooltipList = tooltipListRe.exec(src))) {
        const stringRe = /(['"])((?:\\.|(?!\1).)*)\1/g;
        while ((m = stringRe.exec(tooltipList[1]))) add('tooltips', unescapeJs(m[2]));
    }

    // Dynamically-built UI text: device menu headers/options, text nodes, textContent assignments.
    const helperRe = /(?:appendMenuHeader|appendSelectOptions)\([^,]*,[^,]*,\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = helperRe.exec(src))) add('labels', unescapeJs(m[2]));
    const menuOptionRe = /appendVideoMenuBackgroundOption\([^,]*,\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = menuOptionRe.exec(src))) add('labels', unescapeJs(m[2]));
    const participantStatusRe = /renderParticipantStatus\(\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = participantStatusRe.exec(src))) add('labels', unescapeJs(m[2]));
    const textNodeRe = /createTextNode\(\s*(['"])((?:\\.|(?!\1).)*)\1/g;
    while ((m = textNodeRe.exec(src))) add('labels', unescapeJs(m[2]));
    const textContentRe = /\.(?:textContent|innerText)\s*=\s*(['"])((?:\\.|(?!\1).)*)\1\s*;/g;
    while ((m = textContentRe.exec(src))) add('labels', unescapeJs(m[2]));
}

// ####################################################
// HTML scan (button-aware state machine)
// ####################################################

function scanHtml(file) {
    let html = fs.readFileSync(file, 'utf8');
    // Drop script/style blocks entirely.
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');

    const tagRe = /<(\/?)([a-zA-Z0-9-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
    let lastIndex = 0;
    let buttonDepth = 0;
    let match;

    const handleText = (text) => {
        const bucket = buttonDepth > 0 ? 'buttons' : 'labels';
        // A run of text may contain multiple entities/newlines; treat as one label.
        add(bucket, text);
    };

    const handleAttrs = (tagName, attrStr) => {
        const isButton = tagName === 'button';
        const bucket = isButton || buttonDepth > 0 ? 'buttons' : 'labels';
        for (const key of ATTR_KEYS) {
            const re = new RegExp(`(?:^|\\s)${key}\\s*=\\s*(['"])(.*?)\\1`, 'i');
            const am = re.exec(attrStr);
            if (am) add(bucket, am[2]);
        }
    };

    while ((match = tagRe.exec(html))) {
        const text = html.slice(lastIndex, match.index);
        if (text.trim()) handleText(text);
        lastIndex = tagRe.lastIndex;

        const closing = match[1] === '/';
        const tagName = match[2].toLowerCase();
        const attrStr = match[3] || '';

        if (tagName === 'button') {
            if (closing) buttonDepth = Math.max(0, buttonDepth - 1);
            else if (!attrStr.trim().endsWith('/')) buttonDepth++;
        }
        if (!closing) handleAttrs(tagName, attrStr);
    }
}

// ####################################################
// Build output
// ####################################################

seedCuratedKeys();
getI18nJsFiles().forEach(scanJs);
scanVideoEffectLabels();
getI18nPages().forEach(scanHtml);

const output = {};
for (const [ns, set] of Object.entries(buckets)) {
    const sorted = [...set].sort((a, b) => a.localeCompare(b));
    output[ns] = {};
    for (const key of sorted) output[ns][key] = key;
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 4) + '\n', 'utf8');

for (const file of fs.readdirSync(LANG_DIR).filter((file) => file.endsWith('.json') && file !== 'en.json')) {
    const filePath = path.join(LANG_DIR, file);
    const existing = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const synced = {};
    for (const [namespace, englishEntries] of Object.entries(output)) {
        synced[namespace] = {};
        const existingEntries = existing[namespace] || {};
        for (const key of Object.keys(englishEntries)) {
            synced[namespace][key] = Object.hasOwn(existingEntries, key) ? existingEntries[key] : key;
        }
    }
    fs.writeFileSync(filePath, JSON.stringify(synced, null, 4) + '\n', 'utf8');
}

const counts = Object.entries(buckets)
    .map(([ns, set]) => `${ns}: ${set.size}`)
    .join(', ');
console.log(`Wrote ${OUT_FILE}`);
console.log(`Strings -> ${counts}`);
console.log(
    `Synchronized ${fs.readdirSync(LANG_DIR).filter((file) => file.endsWith('.json') && file !== 'en.json').length} locale files`
);
