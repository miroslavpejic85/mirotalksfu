'use strict';

// npx mocha tests/test-GeoLocation.js

const assert = require('assert/strict');
const { resolveGeoLocationMode, getCountry, GeoLocationRequests } = require('../app/src/GeoLocation');

describe('GeoLocation', () => {
    it('shares the precise position unless country is configured', () => {
        assert.equal(resolveGeoLocationMode(' Country '), 'country');
        assert.equal(resolveGeoLocationMode('contry'), 'precise');
        assert.equal(resolveGeoLocationMode(''), 'precise');
    });

    it('keeps only the country for every IP lookup provider', () => {
        const spain = { country_code: 'ES', country_name: 'Spain' };
        const position = { latitude: '40.4', longitude: '-3.7' };
        assert.deepEqual(getCountry({ country_code: 'ES', country: 'Spain', city: 'Madrid', ...position }), spain);
        assert.deepEqual(getCountry({ country_code: 'ES', country_name: 'Spain', ...position }), spain);
        assert.deepEqual(getCountry({ location: { country: 'ES', country_name: 'Spain', city: 'Madrid' } }), spain);
    });

    it('returns null when the country is unknown or the lookup failed', () => {
        assert.equal(getCountry(undefined), null);
        assert.equal(getCountry({ country_code: '-', country_name: '-' }), null);
        assert.equal(getCountry({ ip: '8.8.8.8' }), null);
    });

    it('forgets the requests of a peer that left', () => {
        const requests = new GeoLocationRequests();
        requests.add('room', 'alice', 'bob');
        requests.add('room', 'carol', 'bob');
        requests.removePeer('alice');
        assert.equal(requests.take('room', 'alice', 'bob'), false);
        assert.equal(requests.take('other-room', 'carol', 'bob'), false);
        assert.equal(requests.take('room', 'carol', 'bob'), true);
    });
});
