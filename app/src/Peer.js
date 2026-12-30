'use strict';

const { parseScalabilityMode } = require('mediasoup');
const Logger = require('./Logger');
const log = new Logger('Peer');

// Avatar URLs are rendered by every room member: keep only normalized http(s) URLs. The WHATWG
// serializer percent-encodes quotes and angle brackets, so the value can't break out of an attribute.
function sanitizeAvatarURL(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : false;
    } catch {
        return false;
    }
}

module.exports = class Peer {
    constructor(socket_id, data) {
        const { peer_info } = data;

        const {
            peer_uuid,
            peer_name,
            peer_avatar,
            peer_presenter,
            peer_audio,
            peer_audio_volume,
            peer_video,
            peer_video_privacy,
            peer_recording,
            peer_hand,
            peer_lobby,
        } = peer_info;

        // Security: never keep the auth token on the peer, peer_info is shared with other room members
        delete peer_info.peer_token;
        peer_info.peer_avatar = sanitizeAvatarURL(peer_avatar);

        this.id = socket_id;
        this.peer_info = peer_info;
        this.peer_uuid = peer_uuid;
        this.peer_name = peer_name;
        this.peer_avatar = peer_info.peer_avatar;
        this.peer_presenter = peer_presenter;
        this.peer_audio = peer_audio;
        this.peer_video = peer_video;
        this.peer_audio_volume = peer_audio_volume;
        this.peer_video_privacy = peer_video_privacy;
        this.peer_recording = peer_recording;
        this.peer_hand = peer_hand;
        this.peer_lobby = peer_lobby;

        this.transports = new Map();
        this.consumers = new Map();
        this.consumerByTransportProducer = new Map();
        this.consumerCreatePromises = new Map();
        this.producers = new Map();
        this.dataProducers = new Map();
        this.dataConsumers = new Map();
        this.closed = false;
        // Server-side only (never derived from client data): true for WHIP ingest peers
        this.isWhip = false;
        // Server-side only: true for RTSP IP camera peers (see IpCamera.js)
        this.isIpCamera = false;
        // Server-side only: peers are sent to the room as JSON, not enumerable so the login never leaves the server
        Object.defineProperties(this, {
            // Username verified from the join token (null for anonymous peers)
            authUser: { value: null, writable: true, enumerable: false },
            // True for a peer logged in with OIDC
            isOidcUser: { value: false, writable: true, enumerable: false },
        });
    }

    // Virtual peers without a socket (WHIP ingest, IP cameras): they only send media
    get isMediaOnly() {
        return this.isWhip || this.isIpCamera;
    }

    // ####################################################
    // UPDATE PEER INFO
    // ####################################################

    updatePeerInfo(data) {
        log.debug('Update peer info', data);
        switch (data.type) {
            case 'audio':
            case 'audioType':
                this.peer_info.peer_audio = data.status;
                this.peer_audio = data.status;
                break;
            case 'video':
            case 'videoType':
                this.peer_info.peer_video = data.status;
                this.peer_video = data.status;
                if (data.status == false) {
                    this.peer_info.peer_video_privacy = data.status;
                    this.peer_video_privacy = data.status;
                }
                break;
            case 'screen':
            case 'screenType':
                this.peer_info.peer_screen = data.status;
                break;
            case 'hand':
                this.peer_info.peer_hand = data.status;
                this.peer_hand = data.status;
                break;
            case 'privacy':
                this.peer_info.peer_video_privacy = data.status;
                this.peer_video_privacy = data.status;
                break;
            case 'presenter':
                this.peer_info.peer_presenter = data.status;
                this.peer_presenter = data.status;
                break;
            case 'recording':
                this.peer_info.peer_recording = data.status;
                this.peer_recording = data.status;
                break;
            case 'peerAudio':
                this.peer_info.peer_audio_volume = data.volume;
                this.peer_audio_volume = data.volume;
                break;
            case 'lobby':
                this.peer_info.peer_lobby = data.status;
                this.peer_lobby = data.status;
                break;
            case 'avatar':
                // Normalize in place so the value relayed to other peers is the sanitized one too
                data.status = sanitizeAvatarURL(data.status);
                this.peer_info.peer_avatar = data.status;
                this.peer_avatar = data.status;
                break;
            default:
                break;
        }
    }

    // ####################################################
    // TRANSPORT
    // ####################################################

    hasTransport(transport_id) {
        return this.transports.has(transport_id);
    }

    getTransports() {
        return JSON.parse(JSON.stringify([...this.transports]));
    }

    getTransport(transport_id) {
        return this.transports.get(transport_id);
    }

    delTransport(transport_id) {
        this.transports.delete(transport_id);
    }

    addTransport(transport) {
        this.transports.set(transport.id, transport);
    }

    async connectTransport(transport_id, dtlsParameters) {
        if (!transport_id || !dtlsParameters) {
            throw new Error('Missing required parameters for connecting a transport');
        }

        if (!this.transports.has(transport_id)) {
            throw new Error(`Transport with ID ${transport_id} not found`);
        }

        const transport = this.transports.get(transport_id);

        try {
            // Connect the transport
            await transport.connect({ dtlsParameters });
            log.debug('Transport connected successfully', {
                transport_id,
                peer_name: this.peer_name,
            });
        } catch (error) {
            log.error(`Failed to connect transport with ID ${transport_id}`, {
                error: error.message,
                peer_name: this.peer_name,
            });
            throw new Error(`Failed to connect transport with ID ${transport_id}`);
        }

        return true;
    }

    // ####################################################
    // PRODUCER
    // ####################################################

    getProducers() {
        return JSON.parse(JSON.stringify([...this.producers]));
    }

    getProducer(producer_id) {
        return this.producers.get(producer_id);
    }

    delProducer(producer_id) {
        this.producers.delete(producer_id);
    }

    addProducer(producer_id, producer) {
        this.producers.set(producer_id, producer);
    }

    async createProducer(producerTransportId, producer_rtpParameters, producer_kind, producer_type) {
        if (!producerTransportId || !producer_rtpParameters || !producer_kind || !producer_type) {
            throw new Error('Missing required parameters for creating a producer');
        }

        if (!this.transports.has(producerTransportId)) {
            throw new Error(`Producer transport with ID ${producerTransportId} not found`);
        }

        const producerTransport = this.getTransport(producerTransportId);

        if (!producerTransport) {
            throw new Error(`Consumer transport with ID ${producerTransportId} not found for peer ${this.peer_name}`);
        }

        let producer;
        try {
            producer = await producerTransport.produce({
                kind: producer_kind,
                rtpParameters: producer_rtpParameters,
            });

            this.addProducer(producer.id, producer);
        } catch (error) {
            log.error(`Error creating producer for transport ID ${producerTransportId}`, {
                error: error.message,
                producer_kind,
                producer_type,
            });
            throw new Error(`Failed to create producer for transport ID ${producerTransportId}`);
        }

        if (!producer) {
            throw new Error(`Producer creation failed for transport ID ${producerTransportId}`);
        }

        const { id, appData, type, kind, rtpParameters } = producer;

        appData.mediaType = producer_type;

        if (['simulcast', 'svc'].includes(type)) {
            // scalabilityMode is optional in producer encodings (e.g. simulcast without it):
            // parseScalabilityMode() handles undefined, a raw substring() would throw here and
            // leave an orphan producer without its 'transportclose' handler.
            const { scalabilityMode } = rtpParameters.encodings?.[0] || {};
            const { spatialLayers: spatialLayer, temporalLayers: temporalLayer } =
                parseScalabilityMode(scalabilityMode);

            log.debug(`Producer [${type}-${kind}] ----->`, {
                scalabilityMode,
                spatialLayer,
                temporalLayer,
            });
        } else {
            log.debug('Producer created ----->', { type, kind });
        }

        producer.once('transportclose', () => {
            log.debug('Producer "transportclose" event', { producerId: id });
            this.closeProducer(id);
        });

        return producer;
    }

    closeProducer(producer_id) {
        if (!this.producers.has(producer_id)) return;

        const producer = this.getProducer(producer_id);

        try {
            if (!producer.closed) {
                producer.close();
            }

            log.debug('Producer closed successfully', {
                producer_id: producer.id,
                peer_name: this.peer_name,
                kind: producer.kind,
                type: producer.type,
                appData: producer.appData,
            });
        } catch (error) {
            log.error(`Error closing producer with ID ${producer_id}`, {
                error: error.message,
                peer_name: this.peer_name,
            });
        }

        this.delProducer(producer_id);

        log.debug('Producer removed from peer', {
            producer_id: producer.id,
            producer_closed: producer.closed,
            peer_name: this.peer_name,
        });
    }

    // ####################################################
    // CONSUMER
    // ####################################################

    getConsumers() {
        return JSON.parse(JSON.stringify([...this.consumers]));
    }

    getConsumer(consumer_id) {
        return this.consumers.get(consumer_id);
    }

    getConsumerKey(consumer_transport_id, producer_id) {
        return `${consumer_transport_id}:${producer_id}`;
    }

    getConsumerByProducerId(producer_id, consumer_transport_id) {
        const key = this.getConsumerKey(consumer_transport_id, producer_id);
        const consumerId = this.consumerByTransportProducer.get(key);
        const consumer = consumerId ? this.consumers.get(consumerId) : null;
        if (consumer && !consumer.closed) return consumer;
        this.consumerByTransportProducer.delete(key);
        return null;
    }

    delConsumer(consumer_id) {
        const consumer = this.consumers.get(consumer_id);
        if (consumer) {
            const key = this.getConsumerKey(consumer.appData?.consumerTransportId, consumer.producerId);
            if (this.consumerByTransportProducer.get(key) === consumer_id) {
                this.consumerByTransportProducer.delete(key);
            }
        }
        this.consumers.delete(consumer_id);
    }

    addConsumer(consumer_id, consumer) {
        this.consumers.set(consumer_id, consumer);
        const key = this.getConsumerKey(consumer.appData?.consumerTransportId, consumer.producerId);
        this.consumerByTransportProducer.set(key, consumer_id);
    }

    async createConsumer(consumer_transport_id, producerId, rtpCapabilities) {
        if (this.closed) {
            throw new Error(`Cannot create consumer for closed peer ${this.peer_name}`);
        }

        if (!consumer_transport_id || !producerId || !rtpCapabilities) {
            throw new Error('Missing required parameters for creating a consumer');
        }

        if (!this.transports.has(consumer_transport_id)) {
            const error = new Error(`Consumer transport with ID ${consumer_transport_id} not found`);
            error.code = 'CONSUMER_TRANSPORT_NOT_FOUND';
            error.transient = true;
            error.retryable = false;
            throw error;
        }

        const consumerTransport = this.getTransport(consumer_transport_id);

        if (!consumerTransport) {
            throw new Error(`Consumer transport with ID ${consumer_transport_id} not found for peer ${this.peer_name}`);
        }

        const existingConsumer = this.getConsumerByProducerId(producerId, consumer_transport_id);
        if (existingConsumer) {
            return {
                consumer: existingConsumer,
                params: this.getConsumerParams(existingConsumer),
                reused: true,
            };
        }

        const creationKey = this.getConsumerKey(consumer_transport_id, producerId);
        const pendingCreation = this.consumerCreatePromises.get(creationKey);
        if (pendingCreation) {
            const result = await pendingCreation;
            return { ...result, reused: true };
        }

        const creation = this.createConsumerOnTransport(
            consumerTransport,
            consumer_transport_id,
            producerId,
            rtpCapabilities
        );
        this.consumerCreatePromises.set(creationKey, creation);

        try {
            return await creation;
        } finally {
            if (this.consumerCreatePromises.get(creationKey) === creation) {
                this.consumerCreatePromises.delete(creationKey);
            }
        }
    }

    async createConsumerOnTransport(consumerTransport, consumer_transport_id, producerId, rtpCapabilities) {
        let consumer;
        try {
            consumer = await consumerTransport.consume({
                producerId,
                rtpCapabilities,
                enableRtx: true, // Enable NACK for OPUS.
                paused: true, // Start the consumer in a paused state
                ignoreDtx: true, // Ignore DTX (Discontinuous Transmission)
                appData: { consumerTransportId: consumer_transport_id },
            });

            if (this.closed) {
                consumer.close();
                throw new Error(`Peer ${this.peer_name} closed while creating consumer`);
            }

            this.addConsumer(consumer.id, consumer);
        } catch (error) {
            log.error(`Error creating consumer for transport ID ${consumer_transport_id}`, {
                error: error.message,
                producerId,
            });
            throw new Error(`Failed to create consumer for transport ID ${consumer_transport_id}`);
        }

        if (!consumer) {
            throw new Error(`Consumer creation failed for transport ID ${consumer_transport_id}`);
        }

        const { id, type, kind, rtpParameters } = consumer;

        if (['simulcast', 'svc'].includes(type)) {
            // simulcast - L1T3/L2T3/L3T3 | svc - L3T3
            const { scalabilityMode } = rtpParameters.encodings[0];
            const { spatialLayers, temporalLayers } = parseScalabilityMode(scalabilityMode);
            const spatialLayer = Math.max(spatialLayers - 1, 0);
            const temporalLayer = Math.max(temporalLayers - 1, 0);

            try {
                await consumer.setPreferredLayers({
                    spatialLayer,
                    temporalLayer,
                });
                log.debug(`Consumer [${type}-${kind}] ----->`, {
                    scalabilityMode,
                    spatialLayer,
                    temporalLayer,
                });
            } catch (error) {
                log.error('Failed to set preferred layers', {
                    consumerId: id,
                    error,
                });
            }
        } else {
            log.debug('Consumer created ----->', { type, kind });
        }

        consumer.once('transportclose', () => {
            log.debug('Consumer "transportclose" event', { consumerId: id });
            this.removeConsumer(id);
        });

        return {
            consumer,
            params: this.getConsumerParams(consumer),
            reused: false,
        };
    }

    getConsumerParams(consumer) {
        const { producerId, id, kind, rtpParameters, type, producerPaused } = consumer;
        return { producerId, id, kind, rtpParameters, type, producerPaused };
    }

    // Receiver-driven video: pause tiles the user can't see and forward only the layer a tile needs
    async setConsumerView(consumer_id, { visible, quality }) {
        const consumer = this.getConsumer(consumer_id);
        if (!consumer || consumer.closed) {
            const error = new Error(`Consumer ${consumer_id} not found`);
            error.transient = true;
            throw error;
        }
        if (consumer.kind !== 'video') throw new Error('Only video consumers support view updates');

        if (!visible) {
            if (!consumer.paused) await consumer.pause();
            return { paused: true };
        }

        let layers = null;
        if (['simulcast', 'svc'].includes(consumer.type)) {
            const { scalabilityMode } = consumer.rtpParameters?.encodings?.[0] || {};
            const { spatialLayers, temporalLayers } = parseScalabilityMode(scalabilityMode);
            const maxSpatial = Math.max(spatialLayers - 1, 0);
            const maxTemporal = Math.max(temporalLayers - 1, 0);
            layers = {
                spatialLayer: quality === 'low' ? 0 : quality === 'medium' ? Math.min(1, maxSpatial) : maxSpatial,
                // Small thumbnails don't need the full frame rate
                temporalLayer: quality === 'low' ? Math.max(maxTemporal - 1, 0) : maxTemporal,
            };
            await consumer.setPreferredLayers(layers);
        }
        if (consumer.paused) await consumer.resume();
        return { paused: false, layers };
    }

    removeConsumer(consumer_id) {
        if (!this.consumers.has(consumer_id)) return;

        const consumer = this.getConsumer(consumer_id);

        try {
            if (!consumer.closed) {
                consumer.close();
            }

            log.debug('Consumer closed successfully', {
                consumer_id: consumer.id,
                peer_name: this.peer_name,
                kind: consumer.kind,
                type: consumer.type,
            });
        } catch (error) {
            log.error(`Error closing consumer with ID ${consumer_id}`, {
                error: error.message,
                peer_name: this.peer_name,
            });
        }

        this.delConsumer(consumer_id);

        log.debug('Consumer removed from peer', {
            consumer_id: consumer.id,
            consumer_closed: consumer.closed,
            peer_name: this.peer_name,
        });
    }

    // ####################################################
    // DATA PRODUCER
    // ####################################################

    getDataProducers() {
        return this.dataProducers;
    }

    getDataProducer(dataProducer_id) {
        return this.dataProducers.get(dataProducer_id);
    }

    addDataProducer(dataProducer_id, dataProducer) {
        this.dataProducers.set(dataProducer_id, dataProducer);
    }

    delDataProducer(dataProducer_id) {
        this.dataProducers.delete(dataProducer_id);
    }

    async createDataProducer(transportId, sctpStreamParameters, label, protocol, appData) {
        if (!transportId || !sctpStreamParameters) {
            throw new Error('Missing required parameters for creating a data producer');
        }

        if (!this.transports.has(transportId)) {
            throw new Error(`Transport with ID ${transportId} not found`);
        }

        const transport = this.getTransport(transportId);

        if (!transport) {
            throw new Error(`Transport with ID ${transportId} not found for peer ${this.peer_name}`);
        }

        let dataProducer;
        try {
            dataProducer = await transport.produceData({
                sctpStreamParameters,
                label: label || 'chat',
                protocol: protocol || '',
                appData: appData || {},
            });

            this.addDataProducer(dataProducer.id, dataProducer);
        } catch (error) {
            log.error(`Error creating data producer for transport ID ${transportId}`, {
                error: error.message,
                peer_name: this.peer_name,
            });
            throw new Error(`Failed to create data producer for transport ID ${transportId}`);
        }

        dataProducer.once('transportclose', () => {
            log.debug('DataProducer "transportclose" event', { dataProducerId: dataProducer.id });
            this.closeDataProducer(dataProducer.id);
        });

        return dataProducer;
    }

    closeDataProducer(dataProducer_id) {
        if (!this.dataProducers.has(dataProducer_id)) return;

        const dataProducer = this.getDataProducer(dataProducer_id);

        try {
            if (!dataProducer.closed) {
                dataProducer.close();
            }

            log.debug('DataProducer closed successfully', {
                dataProducer_id: dataProducer.id,
                peer_name: this.peer_name,
                label: dataProducer.label,
            });
        } catch (error) {
            log.error(`Error closing data producer with ID ${dataProducer_id}`, {
                error: error.message,
                peer_name: this.peer_name,
            });
        }

        this.delDataProducer(dataProducer_id);
    }

    // ####################################################
    // DATA CONSUMER
    // ####################################################

    getDataConsumers() {
        return this.dataConsumers;
    }

    getDataConsumer(dataConsumer_id) {
        return this.dataConsumers.get(dataConsumer_id);
    }

    addDataConsumer(dataConsumer_id, dataConsumer) {
        this.dataConsumers.set(dataConsumer_id, dataConsumer);
    }

    delDataConsumer(dataConsumer_id) {
        this.dataConsumers.delete(dataConsumer_id);
    }

    async createDataConsumer(consumerTransportId, dataProducerId) {
        if (!consumerTransportId || !dataProducerId) {
            throw new Error('Missing required parameters for creating a data consumer');
        }

        if (this.closed) {
            const error = new Error(`Cannot create data consumer for closed peer ${this.peer_name}`);
            error.transient = true;
            throw error;
        }

        const consumerTransport = this.getTransport(consumerTransportId);

        // The server already closed this transport (ICE/DTLS failure or client closeTransport) and the client
        // is recovering it: its getDataProducers on the new transport re-consumes, so this is an expected race
        if (!consumerTransport || consumerTransport.closed) {
            const error = new Error(`Consumer transport with ID ${consumerTransportId} not found`);
            error.code = 'CONSUMER_TRANSPORT_NOT_FOUND';
            error.transient = true;
            throw error;
        }

        let dataConsumer;
        try {
            dataConsumer = await consumerTransport.consumeData({
                dataProducerId,
            });

            if (this.closed) {
                dataConsumer.close();
                throw new Error(`Peer ${this.peer_name} closed while creating data consumer`);
            }

            this.addDataConsumer(dataConsumer.id, dataConsumer);
        } catch (error) {
            // A closed/missing data producer or transport is an expected race (e.g. the producing peer left mid-join)
            const isTransient =
                this.closed || consumerTransport.closed || /not found|closed/i.test(error.message || '');

            const logDetails = {
                error: error.message,
                dataProducerId,
                peer_name: this.peer_name,
            };
            isTransient
                ? log.warn(
                      `Skipped data consumer for transport ID ${consumerTransportId} (producer/transport gone)`,
                      logDetails
                  )
                : log.error(`Error creating data consumer for transport ID ${consumerTransportId}`, logDetails);

            const wrapped = new Error(
                `Failed to create data consumer for transport ID ${consumerTransportId}: ${error.message}`
            );
            wrapped.transient = isTransient;
            throw wrapped;
        }

        dataConsumer.once('transportclose', () => {
            log.debug('DataConsumer "transportclose" event', { dataConsumerId: dataConsumer.id });
            this.removeDataConsumer(dataConsumer.id);
        });

        return {
            dataConsumer,
            params: {
                id: dataConsumer.id,
                dataProducerId,
                sctpStreamParameters: dataConsumer.sctpStreamParameters,
                label: dataConsumer.label,
                protocol: dataConsumer.protocol,
                appData: dataConsumer.appData,
            },
        };
    }

    removeDataConsumer(dataConsumer_id) {
        if (!this.dataConsumers.has(dataConsumer_id)) return;

        const dataConsumer = this.getDataConsumer(dataConsumer_id);

        try {
            if (!dataConsumer.closed) {
                dataConsumer.close();
            }

            log.debug('DataConsumer closed successfully', {
                dataConsumer_id: dataConsumer.id,
                peer_name: this.peer_name,
                label: dataConsumer.label,
            });
        } catch (error) {
            log.error(`Error closing data consumer with ID ${dataConsumer_id}`, {
                error: error.message,
                peer_name: this.peer_name,
            });
        }

        this.delDataConsumer(dataConsumer_id);
    }

    // ####################################################
    // CLOSE PEER
    // ####################################################

    close() {
        if (this.closed) return;
        this.closed = true;

        log.debug('Starting peer cleanup', {
            peer_id: this.id,
            peer_name: this.peer_name,
            transports: this.transports.size,
            producers: this.producers.size,
            consumers: this.consumers.size,
            dataProducers: this.dataProducers.size,
            dataConsumers: this.dataConsumers.size,
        });

        // Close all consumers first
        for (const [consumer_id, consumer] of this.consumers.entries()) {
            try {
                if (!consumer.closed) {
                    consumer.close();
                }
            } catch (error) {
                log.warn('Error closing consumer during peer cleanup', {
                    consumer_id,
                    error: error.message,
                });
            }
        }
        this.consumers.clear();
        this.consumerByTransportProducer.clear();
        this.consumerCreatePromises.clear();

        // Close all data consumers
        for (const [dataConsumer_id, dataConsumer] of this.dataConsumers.entries()) {
            try {
                if (!dataConsumer.closed) {
                    dataConsumer.close();
                }
            } catch (error) {
                log.warn('Error closing data consumer during peer cleanup', {
                    dataConsumer_id,
                    error: error.message,
                });
            }
        }
        this.dataConsumers.clear();

        // Close all producers
        for (const [producer_id, producer] of this.producers.entries()) {
            try {
                if (!producer.closed) {
                    producer.close();
                }
            } catch (error) {
                log.warn('Error closing producer during peer cleanup', {
                    producer_id,
                    error: error.message,
                });
            }
        }
        this.producers.clear();

        // Close all data producers
        for (const [dataProducer_id, dataProducer] of this.dataProducers.entries()) {
            try {
                if (!dataProducer.closed) {
                    dataProducer.close();
                }
            } catch (error) {
                log.warn('Error closing data producer during peer cleanup', {
                    dataProducer_id,
                    error: error.message,
                });
            }
        }
        this.dataProducers.clear();

        // Close all transports
        for (const [transport_id, transport] of this.transports.entries()) {
            try {
                if (!transport.closed) {
                    transport.close();
                }
            } catch (error) {
                log.warn('Error closing transport during peer cleanup', {
                    transport_id,
                    error: error.message,
                });
            }
        }
        this.transports.clear();

        log.debug('Peer cleanup completed successfully', {
            peer_id: this.id,
            peer_name: this.peer_name,
            transports: this.transports.size,
            producers: this.producers.size,
            consumers: this.consumers.size,
            dataProducers: this.dataProducers.size,
            dataConsumers: this.dataConsumers.size,
        });
    }
};
