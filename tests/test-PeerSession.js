'use strict';

require('should');

const sinon = require('sinon');
const PeerSession = require('../app/src/PeerSession');
const { scheduleForcedDisconnect, FORCED_EXIT_GRACE_MS } = require('../app/src/ForcedExit');

describe('test-PeerSession', () => {
    let clock;

    beforeEach(() => {
        clock = sinon.useFakeTimers();
    });

    afterEach(() => {
        for (const id of ['a', 'b']) PeerSession.release(id);
        clock.restore();
    });

    const key = 'k'.repeat(40);

    describe('identity', () => {
        const connect = (auth, sockets = new Map()) => {
            const socket = { id: 'random', handshake: { auth } };
            PeerSession.createMiddleware({ sockets: { sockets } })(socket, () => {});
            return socket;
        };

        it('gives the same id to the same page, without exposing its key', () => {
            const { id } = connect({ sessionKey: key });
            id.should.match(/^[\w-]{20}$/);
            connect({ sessionKey: key }).id.should.equal(id);
            connect({ sessionKey: 'z'.repeat(40) }).id.should.not.equal(id);
            key.includes(id).should.be.false();
        });

        it('leaves the sockets without a strong key alone', () => {
            for (const auth of [undefined, {}, { sessionKey: 'short' }, { sessionKey: [key] }]) {
                const socket = connect(auth);
                socket.id.should.equal('random');
                PeerSession.canHold(socket, {}, 'transport close').should.be.false();
            }
        });

        it('replaces the old connection of a page that is back before it timed out', () => {
            const previous = { disconnect: sinon.spy() };
            const { id } = connect({ sessionKey: key });
            connect({ sessionKey: key }, new Map([[id, previous]]));
            previous.disconnect.calledOnceWith(true).should.be.true();
            previous.replaced.should.be.true();
        });
    });

    describe('hold', () => {
        const socket = { hasSession: true };

        it('holds who lost the connection, not who left or was ejected', () => {
            const peer = {};
            PeerSession.canHold(socket, peer, 'ping timeout').should.be.true();
            PeerSession.canHold({ ...socket, replaced: true }, peer, 'server namespace disconnect').should.be.true();
            for (const reason of ['client namespace disconnect', 'server namespace disconnect', 'server shutting down'])
                PeerSession.canHold(socket, peer, reason).should.be.false();
            PeerSession.canHold(socket, null, 'ping timeout').should.be.false();
            PeerSession.markForcedExit(peer);
            PeerSession.canHold(socket, peer, 'ping timeout').should.be.false();
        });

        it('runs the cleanup once, only if the peer does not come back', () => {
            const leave = sinon.spy();
            PeerSession.hold('a', { leave });
            PeerSession.release('a').leave.should.equal(leave);
            clock.tick(PeerSession.HOLD_MS * 2);
            leave.callCount.should.equal(0);

            PeerSession.hold('b', { leave });
            clock.tick(PeerSession.HOLD_MS);
            PeerSession.endHold('b').should.be.false();
            leave.callCount.should.equal(1);
        });

        it('recognizes the same person opening the page again', () => {
            PeerSession.hold('a', { room_id: 'r', peer_name: 'Ann', peer_uuid: 'u', leave() {} });
            PeerSession.findHeld('r', 'Ann', 'u').should.equal('a');
            for (const other of [
                ['r2', 'Ann', 'u'],
                ['r', 'Bob', 'u'],
                ['r', 'Ann', 'x'],
                ['r', 'Ann', undefined],
            ]) {
                (PeerSession.findHeld(...other) === null).should.be.true();
            }
        });

        it('removes a peer ejected while it is offline', () => {
            const leave = sinon.spy();
            const room = { id: 'r', getPeer: () => ({ id: 'a' }) };
            PeerSession.hold('a', { leave });
            scheduleForcedDisconnect({ sockets: { sockets: new Map() } }, room, ['a'], 'eject');
            clock.tick(FORCED_EXIT_GRACE_MS);
            leave.callCount.should.equal(1);
        });
    });

    describe('Outbox', () => {
        const actions = (events) => events.map(({ action }) => action);

        it('returns in order what was sent after the last event received', () => {
            const outbox = new PeerSession.Outbox();
            const seq = outbox.add('message', { text: 1 });
            outbox.add('newProducers', []);
            outbox.add('removeMe', {});
            actions(outbox.getMissed(seq)).should.deepEqual(['newProducers', 'removeMe']);
            actions(outbox.getMissed(0)).length.should.equal(3);
        });

        it('does not number the events that are not worth a replay', () => {
            const outbox = new PeerSession.Outbox();
            (outbox.add('audioVolume', {}) === undefined).should.be.true();
            outbox.getMissed(0).should.deepEqual([]);
        });

        it('refuses to resume when something is no longer available', () => {
            const outbox = new PeerSession.Outbox();
            const first = outbox.add('message', {});
            clock.tick(PeerSession.OUTBOX_TTL_MS + 1);
            const second = outbox.add('message', {});
            (outbox.getMissed(first - 1) === null).should.be.true();
            actions(outbox.getMissed(first)).length.should.equal(1);
            outbox.getMissed(second).should.deepEqual([]);
            for (const seq of [undefined, 'x', NaN, 1.5]) (outbox.getMissed(seq) === null).should.be.true();
        });

        it('is limited in events and bytes', () => {
            const outbox = new PeerSession.Outbox();
            for (let i = 0; i < PeerSession.OUTBOX_MAX_EVENTS + 5; i++) outbox.add('message', {});
            outbox.events.length.should.equal(PeerSession.OUTBOX_MAX_EVENTS);
            outbox.add('file', { fileData: Buffer.alloc(PeerSession.OUTBOX_MAX_BYTES) });
            outbox.add('file', { fileData: Buffer.alloc(1) });
            outbox.bytes.should.equal(1);
        });
    });
});
