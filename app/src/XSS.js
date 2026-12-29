'use strict';

const { JSDOM } = require('jsdom');
const DOMPurify = require('dompurify');
const he = require('he');

// Initialize DOMPurify with jsdom
const window = new JSDOM('').window;
const purify = DOMPurify(window);

const Logger = require('./Logger');
const log = new Logger('Xss');

// Configure DOMPurify
purify.setConfig({
    ALLOWED_TAGS: ['a', 'img', 'div', 'span', 'svg', 'g', 'p'], // Allow specific tags
    ALLOWED_ATTR: ['href', 'src', 'title', 'id', 'class', 'target', 'width', 'height'], // Allow specific attributes
    ALLOWED_URI_REGEXP: /^(?!\s*(?:data|javascript|vbscript|file|view-source)\s*:)/i, // Disallow dangerous URIs (case-insensitive, ignores leading whitespace)
});

// Chat messages are HTML made by the sender's page: allow the formatting it can hold too (Markdown, pasted lines)
const CHAT_TAGS =
    'a img div span svg g p br hr pre code strong em del h1 h2 h3 h4 h5 h6 blockquote ul ol li table thead tbody tr th td';
const chatPurify = DOMPurify(window);
chatPurify.setConfig({
    ALLOWED_TAGS: CHAT_TAGS.split(' '),
    ALLOWED_ATTR: ['href', 'src', 'title', 'id', 'class', 'target', 'width', 'height', 'alt', 'start', 'align'],
    ALLOWED_URI_REGEXP: /^(?!\s*(?:data|javascript|vbscript|file|view-source)\s*:)/i,
});

// Clean problematic attributes
function cleanAttributes(node) {
    if (node.nodeType === window.Node.ELEMENT_NODE) {
        // Remove dangerous attributes
        const dangerousAttributes = ['onerror', 'onclick', 'onload', 'onmouseover', 'onfocus', 'onchange', 'oninput'];
        dangerousAttributes.forEach((attr) => {
            if (node.hasAttribute(attr)) {
                node.removeAttribute(attr);
            }
        });

        // Handle special cases for 'data:' URIs
        const src = node.getAttribute('src');
        if (src && src.startsWith('data:')) {
            node.removeAttribute('src');
        }

        // Remove unsafe 'style' attributes
        if (node.hasAttribute('style')) {
            const style = node.getAttribute('style');
            if (style.includes('javascript:') || style.includes('data:')) {
                node.removeAttribute('style');
            }
        }

        // Remove 'title' attribute if it contains dangerous content
        if (node.hasAttribute('title')) {
            const title = node.getAttribute('title');
            if (title.includes('javascript:') || title.includes('data:') || title.includes('onerror')) {
                node.removeAttribute('title');
            }
        }
    }
}

// Hook to clean specific attributes that can cause XSS
purify.addHook('beforeSanitizeAttributes', cleanAttributes);
chatPurify.addHook('beforeSanitizeAttributes', cleanAttributes);

// Main function to check and sanitize data
// chatFields: keys of dataObject that hold a chat message. It is sanitized as it is: decoding it first
// would change its links (%26, %2F) and drop text like List<String>
const checkXSS = (dataObject, chatFields = []) => {
    try {
        return sanitizeData(dataObject, chatFields);
    } catch (error) {
        log.error('Sanitization error:', error);
        return dataObject; // Return original data in case of error
    }
};

function needsDecoding(str) {
    const urlEncodedPattern = /%[0-9A-Fa-f]{2}/g;
    return urlEncodedPattern.test(str);
}

function safeDecodeURIComponent(str) {
    try {
        return decodeURIComponent(str);
    } catch (e) {
        log.error('Malformed URI component detected:', str);
        return str; // Return original string if decoding fails
    }
}

function sanitizeData(data, chatFields = []) {
    if (typeof data === 'string') {
        // Decode HTML entities and URL encoded content
        const decodedData = needsDecoding(data) ? he.decode(safeDecodeURIComponent(data)) : he.decode(data);
        return purify.sanitize(decodedData);
    }

    if (Array.isArray(data)) {
        return data.map((item) => sanitizeData(item));
    }

    if (data && typeof data === 'object') {
        return sanitizeObject(data, chatFields);
    }

    return data; // For numbers, booleans, null, undefined
}

// Sanitize object properties
function sanitizeObject(obj, chatFields) {
    return Object.keys(obj).reduce((acc, key) => {
        const isChatMessage = chatFields.includes(key) && typeof obj[key] === 'string';
        acc[key] = isChatMessage ? chatPurify.sanitize(obj[key]) : sanitizeData(obj[key]);
        return acc;
    }, {});
}

module.exports = checkXSS;
