'use strict';

const assert = require('assert/strict');
const path = require('path');

const configPath = path.resolve(__dirname, '../app/src/config.template.js');

function loadConfigWithEnv(envOverrides) {
    const saved = {};
    for (const key of ['IP_LOOKUP_ENABLED', 'IP_LOOKUP_PROVIDER', 'IP2LOCATION_API_KEY', 'INTERNETDATA_API_KEY']) {
        saved[key] = process.env[key];
        if (envOverrides[key] === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = envOverrides[key];
        }
    }
    delete require.cache[configPath];
    try {
        return require(configPath).integrations.IPLookup;
    } finally {
        for (const key of Object.keys(saved)) {
            if (saved[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = saved[key];
            }
        }
        delete require.cache[configPath];
    }
}

describe('IPLookup configuration', () => {
    it('defaults to GeoJS when IP_LOOKUP_PROVIDER is unset', () => {
        const cfg = loadConfigWithEnv({ IP_LOOKUP_ENABLED: 'true' });
        assert.equal(cfg.enabled, true);
        assert.equal(cfg.provider, 'geojs');
        assert.equal(cfg.getEndpoint('8.8.8.8'), 'https://get.geojs.io/v1/ip/geo/8.8.8.8.json');
        assert.deepEqual(cfg.getHeaders(), {});
    });

    it('builds IP2Location.io endpoint without Authorization header when keyless', () => {
        const cfg = loadConfigWithEnv({
            IP_LOOKUP_ENABLED: 'true',
            IP_LOOKUP_PROVIDER: 'ip2location',
        });
        assert.equal(cfg.provider, 'ip2location');
        assert.equal(cfg.getEndpoint('8.8.8.8'), 'https://api.ip2location.io/?ip=8.8.8.8');
        assert.deepEqual(cfg.getHeaders(), {});
    });

    it('includes Bearer Authorization header when IP2LOCATION_API_KEY is set', () => {
        const cfg = loadConfigWithEnv({
            IP_LOOKUP_ENABLED: 'true',
            IP_LOOKUP_PROVIDER: 'ip2location',
            IP2LOCATION_API_KEY: 'demo-key',
        });
        assert.equal(cfg.getEndpoint('8.8.8.8'), 'https://api.ip2location.io/?ip=8.8.8.8');
        assert.deepEqual(cfg.getHeaders(), { Authorization: 'Bearer demo-key' });
    });

    it('builds InternetData endpoint without Authorization header when no key is set', () => {
        const cfg = loadConfigWithEnv({
            IP_LOOKUP_ENABLED: 'true',
            IP_LOOKUP_PROVIDER: 'internetdata',
            IP2LOCATION_API_KEY: 'other-key',
        });
        assert.equal(cfg.getEndpoint('8.8.8.8'), 'https://api.internetdata.io/8.8.8.8');
        assert.equal(cfg.getEndpoint('2001:db8::1'), 'https://api.internetdata.io/2001%3Adb8%3A%3A1');
        assert.deepEqual(cfg.getHeaders(), {});
    });

    it('includes Bearer Authorization header when INTERNETDATA_API_KEY is set', () => {
        const cfg = loadConfigWithEnv({
            IP_LOOKUP_ENABLED: 'true',
            IP_LOOKUP_PROVIDER: 'internetdata',
            INTERNETDATA_API_KEY: 'demo-key',
        });
        assert.deepEqual(cfg.getHeaders(), { Authorization: 'Bearer demo-key' });
    });
});
