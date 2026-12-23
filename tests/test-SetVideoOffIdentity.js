'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const handlerSource = serverSource.slice(
    serverSource.indexOf("        socket.on('setVideoOff',"),
    serverSource.indexOf("        socket.on('recordingAction',")
);

describe('Socket.IO setVideoOff relay', () => {
    function setup() {
        const handlers = {};
        const room = { broadCastPeerInfo: sinon.spy() };
        const peer = {
            peer_name: 'Host',
            peer_info: {
                peer_id: 'host-id',
                peer_name: 'Host',
                peer_avatar: 'https://example.com/host.png',
                peer_presenter: true,
                peer_audio: true,
                peer_video: true,
            },
            updatePeerInfo: sinon.spy(function ({ type, status }) {
                if (type === 'video') this.peer_info.peer_video = status;
            }),
        };
        const socket = { id: 'host-id', on: (event, handler) => (handlers[event] = handler) };

        const context = vm.createContext({
            socket,
            roomExists: () => true,
            getRoomAndPeer: () => ({ room, peer }),
            checkXSS: (data) => data,
            Validator: { isValidData: (data) => Boolean(data && typeof data === 'object') },
            log: { debug: sinon.spy() },
        });

        vm.runInContext(handlerSource, context);

        return { handlers, room, peer };
    }

    it('never relays the client payload (peer_token, forged identity)', () => {
        const { handlers, room, peer } = setup();

        handlers.setVideoOff({
            peer_id: 'victim-id',
            peer_name: 'Victim',
            peer_presenter: false,
            peer_token: 'secret-jwt',
        });

        assert.ok(peer.updatePeerInfo.calledWith({ type: 'video', status: false }));
        assert.equal(room.broadCastPeerInfo.callCount, 1);
        const [from, action, buildData] = room.broadCastPeerInfo.firstCall.args;
        const data = buildData(peer.peer_info);
        assert.equal(from, 'host-id');
        assert.equal(action, 'setVideoOff');
        assert.equal(data.peer_token, undefined);
        assert.equal(data.peer_id, 'host-id');
        assert.equal(data.peer_name, 'Host');
        assert.equal(data.peer_presenter, true);
        assert.equal(data.peer_video, false);
    });
});
