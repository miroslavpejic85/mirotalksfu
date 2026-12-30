'use strict';

require('should');

const sinon = require('sinon');
const {
    assignFallbackPresenter,
    isConfiguredPresenter,
    isOidcConfiguredPresenter,
} = require('../app/src/PresenterManager');

describe('PresenterManager', () => {
    const joinFirst = { presenters: { join_first: true } };

    function createPeer(id, name, lobby = false) {
        return {
            id,
            peer_name: name,
            peer_uuid: `${id}-uuid`,
            peer_lobby: lobby,
            peer_info: { peer_ip: '127.0.0.1' },
            updatePeerInfo: sinon.spy(),
        };
    }

    function createRoom(peers) {
        return {
            getPeers: () => new Map(peers.map((peer) => [peer.id, peer])),
            getPeersCount: () => peers.length,
            sendToAll: sinon.spy(),
        };
    }

    it('promotes the first admitted peer when the room loses its last presenter', () => {
        const lobbyPeer = createPeer('lobby-peer', 'Waiting', true);
        const admittedPeer = createPeer('admitted-peer', 'Participant');
        const room = createRoom([lobbyPeer, admittedPeer]);
        const presenters = { room1: {} };

        const promotedPeer = assignFallbackPresenter('room1', room, presenters, joinFirst);

        promotedPeer.should.equal(admittedPeer);
        admittedPeer.updatePeerInfo.calledOnceWithExactly({ type: 'presenter', status: true }).should.be.true();
        lobbyPeer.updatePeerInfo.notCalled.should.be.true();
        presenters.room1['admitted-peer'].is_presenter.should.be.true();
        room.sendToAll
            .calledOnceWithExactly('setPresenterRole', {
                peer_id: 'admitted-peer',
                peer_name: 'Participant',
                is_presenter: true,
                from_peer_name: 'Room',
            })
            .should.be.true();
    });

    it('does not promote a peer when automatic first-presenter assignment is disabled', () => {
        const peer = createPeer('peer-id', 'Participant');
        const room = createRoom([peer]);

        const promotedPeer = assignFallbackPresenter(
            'room1',
            room,
            { room1: {} },
            { presenters: { join_first: false } }
        );

        (promotedPeer === null).should.be.true();
        peer.updatePeerInfo.notCalled.should.be.true();
        room.sendToAll.notCalled.should.be.true();
    });

    for (const flags of [
        { protected: true, user_auth: false },
        { protected: false, user_auth: true },
    ]) {
        it(`never promotes a guest without a login when the host leaves with ${JSON.stringify(flags)}`, () => {
            const guest = createPeer('guest', 'Guest');
            const room = createRoom([guest]);
            const presenters = { room1: {} };

            (assignFallbackPresenter('room1', room, presenters, { ...joinFirst, ...flags }) === null).should.be.true();
            Object.keys(presenters.room1).should.be.empty();
            guest.updatePeerInfo.notCalled.should.be.true();
            room.sendToAll.notCalled.should.be.true();
        });

        it(`skips guests and promotes a logged-in peer with ${JSON.stringify(flags)}`, () => {
            const guest = createPeer('guest', 'Guest');
            const waitingUser = Object.assign(createPeer('waiting', 'Waiting', true), { authUser: 'bob' });
            const user = Object.assign(createPeer('user', 'Alice'), { authUser: 'alice' });
            const room = createRoom([guest, waitingUser, user]);
            const presenters = { room1: {} };

            assignFallbackPresenter('room1', room, presenters, { ...joinFirst, ...flags }).should.equal(user);
            Object.keys(presenters.room1).should.deepEqual(['user']);
        });
    }

    it('with OIDC only promotes a logged-in user, never a guest', () => {
        const guest = createPeer('guest', 'Guest');
        const user = Object.assign(createPeer('user', 'Alice'), { isOidcUser: true });
        const presenters = { room1: {} };

        const promoted = assignFallbackPresenter('room1', createRoom([guest]), presenters, joinFirst, true);
        (promoted === null).should.be.true();
        guest.updatePeerInfo.notCalled.should.be.true();

        assignFallbackPresenter('room1', createRoom([guest, user]), presenters, joinFirst, true).should.equal(user);
    });

    it('does not take an OIDC login for the host login required by host protection', () => {
        const user = Object.assign(createPeer('user', 'Alice'), { isOidcUser: true });
        const hostCfg = { ...joinFirst, protected: true };
        (assignFallbackPresenter('room1', createRoom([user]), {}, hostCfg, true) === null).should.be.true();
    });

    it('does not assign fallback presenters in breakout rooms', () => {
        const peer = createPeer('peer-id', 'Participant');
        const room = createRoom([peer]);

        const promotedPeer = assignFallbackPresenter('room1_breakout_1', room, { room1_breakout_1: {} }, joinFirst);

        (promotedPeer === null).should.be.true();
        peer.updatePeerInfo.notCalled.should.be.true();
        room.sendToAll.notCalled.should.be.true();
    });

    it('requires an authenticated username for configured presenter status', () => {
        isConfiguredPresenter('HostAccount', ['HostAccount']).should.be.true();
        isConfiguredPresenter(null, ['HostAccount']).should.be.false();
        isConfiguredPresenter('', ['HostAccount']).should.be.false();
    });

    it('does not grant configured presenter status from a display name', () => {
        isConfiguredPresenter(null, ['AllowlistedDisplayName']).should.be.false();
        isConfiguredPresenter('ParticipantAccount', ['AllowlistedDisplayName']).should.be.false();
    });

    it('matches an OIDC user by verified email (case-insensitive) or sub', () => {
        const list = ['Host@Example.com', 'auth0|abc123'];
        isOidcConfiguredPresenter({ email: 'host@example.com', email_verified: true }, list).should.be.true();
        isOidcConfiguredPresenter({ email: 'host@example.com' }, list).should.be.true();
        isOidcConfiguredPresenter({ sub: 'auth0|abc123' }, list).should.be.true();
    });

    it('does not match an OIDC user by unverified email, name or unlisted identity', () => {
        const list = ['host@example.com', 'auth0|abc123'];
        isOidcConfiguredPresenter({ email: 'host@example.com', email_verified: false }, list).should.be.false();
        isOidcConfiguredPresenter({ name: 'host@example.com' }, list).should.be.false();
        isOidcConfiguredPresenter({ email: 'other@example.com', sub: 'x' }, list).should.be.false();
        isOidcConfiguredPresenter(null, list).should.be.false();
        isOidcConfiguredPresenter({ sub: 'auth0|abc123' }, []).should.be.false();
    });

    it('matches any authenticated OIDC user with the wildcard entry', () => {
        isOidcConfiguredPresenter({ sub: 'auth0|anyone' }, ['*']).should.be.true();
        isOidcConfiguredPresenter({ sub: 'auth0|anyone', email: 'x@example.com' }, ['host', '*']).should.be.true();
        isOidcConfiguredPresenter({ email: 'x@example.com' }, ['*']).should.be.false();
        isOidcConfiguredPresenter({ sub: '' }, ['*']).should.be.false();
        isOidcConfiguredPresenter(null, ['*']).should.be.false();
    });

    it('does not treat the wildcard as a host login or display name match', () => {
        isConfiguredPresenter('HostAccount', ['*']).should.be.false();
        isConfiguredPresenter(null, ['*']).should.be.false();
    });
});
