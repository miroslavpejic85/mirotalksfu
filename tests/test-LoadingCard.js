'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/Room.js'), 'utf8');
const source = roomSource.slice(
    roomSource.indexOf('function showPermissionHintIfNeeded()'),
    roomSource.indexOf('function hideLoadingCard()')
);

describe('loading card permission hint', () => {
    let visible;

    function start(query) {
        visible = false;
        const context = vm.createContext({
            navigator: { permissions: query && { query } },
            show: () => (visible = true),
            hide: () => (visible = false),
        });
        vm.runInContext(source, context);
        return context.showPermissionHintIfNeeded();
    }

    const settle = () => new Promise((resolve) => setImmediate(resolve));

    it('stays hidden when access is already granted or denied', async () => {
        start(async ({ name }) => ({ state: name === 'camera' ? 'granted' : 'denied' }));
        await settle();
        assert.equal(visible, false);
    });

    it('shows while one permission is pending and hides when the requests are done', async () => {
        const done = start(async ({ name }) => ({ state: name === 'camera' ? 'granted' : 'prompt' }));
        await settle();
        assert.equal(visible, true);
        done();
        assert.equal(visible, false);
    });

    it('shows when the browser cannot report permissions', async () => {
        start(undefined);
        await settle();
        assert.equal(visible, true);
    });

    it('does not show if the requests finish before the permission check', async () => {
        const done = start(async () => ({ state: 'prompt' }));
        done();
        await settle();
        assert.equal(visible, false);
    });
});
