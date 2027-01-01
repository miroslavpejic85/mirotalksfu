'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const slice = (start, end) => {
    const from = serverSource.indexOf(start);
    const to = serverSource.indexOf(end, from);
    assert.ok(from !== -1 && to !== -1, `source not found: ${start}`);
    return serverSource.slice(from, to);
};
const ackEventsSource = slice('    const ACK_REQUIRED_EVENTS', '    const PEER_NAME_CHECK_LIMIT');
const wrapperSource = slice(
    '        const registerListener = socket.on.bind(socket);',
    '        // Security: only sockets'
);

describe('test-SocketAckRequired', () => {
    let handlers, socket, log;

    beforeEach(() => {
        handlers = {};
        log = { warn: sinon.spy(), debug: sinon.spy(), error: sinon.spy() };
        socket = { id: 'peer-id', on: (event, listener) => (handlers[event] = listener) };
        vm.runInNewContext(`${ackEventsSource}\n${wrapperSource}`, { socket, log });
    });

    it('refuses a request without a callback before its handler runs', () => {
        const listener = sinon.spy();
        socket.on('getRouterRtpCapabilities', listener);

        handlers.getRouterRtpCapabilities();
        handlers.getRouterRtpCapabilities({});

        assert.equal(listener.callCount, 0);
        assert.equal(log.error.callCount, 0);
        assert.equal(log.warn.callCount, 2);
        assert.equal(log.warn.firstCall.args[1].error, 'Missing acknowledgement callback');
    });

    it('replies with an error when the payload is missing but the callback is there', () => {
        const listener = sinon.spy();
        const ack = sinon.spy();
        socket.on('createWebRtcTransport', listener);

        handlers.createWebRtcTransport(ack);

        assert.equal(listener.callCount, 0);
        assert.equal(ack.callCount, 1);
        assert.equal(ack.firstCall.args[0].error, 'Invalid request');
    });

    it('runs valid requests, and events whose callback is optional', () => {
        const request = sinon.spy();
        const optional = sinon.spy();
        socket.on('getRouterRtpCapabilities', request);
        socket.on('getProducers', optional);

        handlers.getRouterRtpCapabilities({}, () => {});
        handlers.getProducers();

        assert.equal(request.callCount, 1);
        assert.equal(optional.callCount, 1);
        assert.equal(log.warn.callCount, 0);
    });
});
