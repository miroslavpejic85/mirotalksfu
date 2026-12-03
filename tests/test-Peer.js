'use strict';

require('should');

const Peer = require('../app/src/Peer');

describe('test-Peer', () => {
    const createPeer = () =>
        new Peer('peer-id', {
            peer_info: {
                peer_uuid: 'peer-uuid',
                peer_name: 'Peer',
            },
        });

    const createConsumer = (id, producerId, appData) => ({
        id,
        producerId,
        kind: 'audio',
        type: 'simple',
        rtpParameters: {},
        producerPaused: false,
        closed: false,
        appData,
        once: () => {},
    });

    it('never stores the auth token, so it is not serialized to other room members', () => {
        const peer = new Peer('peer-id', {
            peer_info: { peer_uuid: 'peer-uuid', peer_name: 'Host', peer_token: 'signed-host-token' },
        });

        peer.peer_info.should.not.have.property('peer_token');
        JSON.stringify([...new Map([[peer.id, peer]])]).should.not.containEql('signed-host-token');
        peer.peer_name.should.equal('Host');
    });

    it('neutralizes attribute-breakout avatars at join, so they are not relayed (transcript XSS)', () => {
        const payload = 'https://127.0.0.1:9/a.png?x=" onerror="alert(document.domain)" data-x="';
        const peer = new Peer('peer-id', {
            peer_info: { peer_uuid: 'peer-uuid', peer_name: 'Attacker', peer_avatar: payload },
        });

        peer.peer_avatar.should.not.containEql('"');
        peer.peer_avatar.should.startWith('https://127.0.0.1:9/a.png?x=');
        peer.peer_info.peer_avatar.should.equal(peer.peer_avatar);
    });

    it('drops non-http(s) avatars and keeps valid ones', () => {
        const avatarOf = (peer_avatar) =>
            new Peer('peer-id', { peer_info: { peer_uuid: 'u', peer_name: 'P', peer_avatar } }).peer_avatar;

        avatarOf('javascript:alert(1)').should.equal(false);
        avatarOf('data:image/svg+xml,<svg onload=alert(1)>').should.equal(false);
        avatarOf('not a url').should.equal(false);
        avatarOf(undefined).should.equal(false);
        avatarOf({ src: 'https://x' }).should.equal(false);
        avatarOf('https://example.com/avatar.jpg').should.equal('https://example.com/avatar.jpg');
    });

    it('sanitizes avatar updates in place, so the rebroadcast value is safe too', () => {
        const peer = createPeer();
        const data = { type: 'avatar', status: 'https://x.test/a.png?"><img src=x onerror=alert(1)>' };

        peer.updatePeerInfo(data);

        data.status.should.not.match(/["<>]/);
        peer.peer_avatar.should.equal(data.status);
        peer.peer_info.peer_avatar.should.equal(data.status);

        const reset = { type: 'avatar', status: false };
        peer.updatePeerInfo(reset);
        peer.peer_avatar.should.equal(false);
    });

    it('creates a simulcast producer whose encodings have no scalabilityMode', async () => {
        const peer = createPeer();
        const handlers = {};
        const producer = {
            id: 'producer-id',
            kind: 'video',
            type: 'simulcast',
            appData: {},
            closed: false,
            rtpParameters: { encodings: [{ ssrc: 1 }, { ssrc: 2 }] },
            once: (event, handler) => (handlers[event] = handler),
            close() {
                this.closed = true;
            },
        };
        peer.transports.set('transport-id', { produce: async () => producer });

        const created = await peer.createProducer('transport-id', {}, 'video', 'videoType');

        created.should.equal(producer);
        created.appData.mediaType.should.equal('videoType');
        peer.producers.has('producer-id').should.equal(true);
        handlers.should.have.property('transportclose');

        handlers.transportclose();
        peer.producers.has('producer-id').should.equal(false);
    });

    it('classifies a missing consumer transport as a transient lifecycle race', async () => {
        const peer = createPeer();

        let consumeError;
        try {
            await peer.createConsumer('stale-transport-id', 'producer-id', {});
        } catch (error) {
            consumeError = error;
        }

        consumeError.should.have.property('code', 'CONSUMER_TRANSPORT_NOT_FOUND');
        consumeError.should.have.property('transient', true);
        consumeError.should.have.property('retryable', false);
    });

    it('classifies a missing or closed data consumer transport as a transient lifecycle race', async () => {
        const peer = createPeer();
        peer.transports.set('closed-transport-id', { closed: true, consumeData: async () => ({}) });

        for (const transportId of ['stale-transport-id', 'closed-transport-id']) {
            let consumeError;
            try {
                await peer.createDataConsumer(transportId, 'data-producer-id');
            } catch (error) {
                consumeError = error;
            }

            consumeError.should.have.property('code', 'CONSUMER_TRANSPORT_NOT_FOUND');
            consumeError.should.have.property('transient', true);
        }
    });

    it('closes a data consumer created while the peer was closing', async () => {
        const peer = createPeer();
        const dataConsumer = {
            id: 'data-consumer-id',
            closed: false,
            close() {
                this.closed = true;
            },
            once: () => {},
        };
        peer.transports.set('transport-id', {
            closed: false,
            consumeData: async () => {
                peer.close();
                return dataConsumer;
            },
        });

        let consumeError;
        try {
            await peer.createDataConsumer('transport-id', 'data-producer-id');
        } catch (error) {
            consumeError = error;
        }

        consumeError.should.have.property('transient', true);
        dataConsumer.closed.should.equal(true);
        peer.dataConsumers.size.should.equal(0);
    });

    it('reuses a consumer on the same transport when an acknowledgement is retried', async () => {
        const peer = createPeer();
        let consumeCalls = 0;
        peer.transports.set('transport-id', {
            consume: async (options) => {
                consumeCalls++;
                return createConsumer('consumer-id', options.producerId, options.appData);
            },
        });

        const first = await peer.createConsumer('transport-id', 'producer-id', {});
        const retry = await peer.createConsumer('transport-id', 'producer-id', {});

        consumeCalls.should.equal(1);
        first.reused.should.equal(false);
        retry.reused.should.equal(true);
        retry.consumer.should.equal(first.consumer);
    });

    it('does not reuse a consumer from a different transport', async () => {
        const peer = createPeer();
        let consumeCalls = 0;
        for (const transportId of ['transport-1', 'transport-2']) {
            peer.transports.set(transportId, {
                consume: async (options) => {
                    consumeCalls++;
                    return createConsumer(`consumer-${consumeCalls}`, options.producerId, options.appData);
                },
            });
        }

        const first = await peer.createConsumer('transport-1', 'producer-id', {});
        const second = await peer.createConsumer('transport-2', 'producer-id', {});

        consumeCalls.should.equal(2);
        second.reused.should.equal(false);
        second.consumer.should.not.equal(first.consumer);
    });

    it('deduplicates concurrent consumer creation on the same transport', async () => {
        const peer = createPeer();
        let consumeCalls = 0;
        let releaseConsume;
        const consumeGate = new Promise((resolve) => {
            releaseConsume = resolve;
        });
        peer.transports.set('transport-id', {
            consume: async (options) => {
                consumeCalls++;
                await consumeGate;
                return createConsumer('consumer-id', options.producerId, options.appData);
            },
        });

        const firstPromise = peer.createConsumer('transport-id', 'producer-id', {});
        const secondPromise = peer.createConsumer('transport-id', 'producer-id', {});
        releaseConsume();
        const [first, second] = await Promise.all([firstPromise, secondPromise]);

        consumeCalls.should.equal(1);
        first.reused.should.equal(false);
        second.reused.should.equal(true);
        second.consumer.should.equal(first.consumer);
    });

    it('allows retry after consumer creation fails', async () => {
        const peer = createPeer();
        let consumeCalls = 0;
        peer.transports.set('transport-id', {
            consume: async (options) => {
                consumeCalls++;
                if (consumeCalls === 1) throw new Error('temporary failure');
                return createConsumer('consumer-id', options.producerId, options.appData);
            },
        });

        await peer.createConsumer('transport-id', 'producer-id', {}).should.be.rejected();
        const retry = await peer.createConsumer('transport-id', 'producer-id', {});

        consumeCalls.should.equal(2);
        retry.reused.should.equal(false);
    });

    it('uses zero-based preferred indexes for scalable consumers', async () => {
        const peer = createPeer();
        let preferredLayers;
        peer.transports.set('transport-id', {
            consume: async (options) => ({
                ...createConsumer('consumer-id', options.producerId, options.appData),
                type: 'svc',
                kind: 'video',
                rtpParameters: { encodings: [{ scalabilityMode: 'L3T3_KEY' }] },
                setPreferredLayers: async (layers) => {
                    preferredLayers = layers;
                },
            }),
        });

        await peer.createConsumer('transport-id', 'producer-id', {});

        preferredLayers.should.deepEqual({ spatialLayer: 2, temporalLayer: 2 });
    });

    it('closes a consumer that resolves after the peer has closed', async () => {
        const peer = createPeer();
        let releaseConsume;
        let lateConsumer;
        const consumeGate = new Promise((resolve) => {
            releaseConsume = resolve;
        });
        const transport = {
            closed: false,
            close() {
                this.closed = true;
            },
            consume: async (options) => {
                await consumeGate;
                lateConsumer = {
                    ...createConsumer('consumer-id', options.producerId, options.appData),
                    close() {
                        this.closed = true;
                    },
                };
                return lateConsumer;
            },
        };
        peer.transports.set('transport-id', transport);

        const creation = peer.createConsumer('transport-id', 'producer-id', {});
        peer.close();
        releaseConsume();

        await creation.should.be.rejected();
        lateConsumer.closed.should.equal(true);
        peer.consumers.size.should.equal(0);
        peer.consumerCreatePromises.size.should.equal(0);
    });
});
