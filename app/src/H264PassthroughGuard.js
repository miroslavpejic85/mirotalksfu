'use strict';

/**
 * Checks that an H.264 RTP stream (RFC 6184) can be sent to browsers as is, without transcoding.
 *
 * It reads only NAL headers, the SPS and the start of each slice header, on the packets that already
 * cross the RTP relay: no ffprobe and no second connection to the camera. A stream is refused when:
 * - it has B-frames (WebRTC has no frame reordering: they play back jerky)
 * - its profile, chroma format, bit depth or interlacing isn't supported by browsers
 * - it is larger than the configured output resolution
 * - key frames are too rare (participants who join would wait too long for the first picture)
 *
 * The checks go on for the whole stream: cameras can change their encoder settings while running.
 */

const RTP_HEADER_SIZE = 12;
const CLOCK_RATE = 90000;
const NAL = Object.freeze({ SLICE: 1, IDR: 5, SPS: 7, STAP_A: 24, FU_A: 28 });
const PROFILES = new Set([66, 77, 100]); // Baseline, Main, High
const HIGH_PROFILE = 100;
const SLICE_TYPE_B = 1;
const SLICE_HEADER_BYTES = 16;
const FRAMES_TO_APPROVE = 5; // B-frames show up within the first frames after a key frame
const MAX_FRAME_GAP = CLOCK_RATE; // Longer jumps are missing video, not a long GOP

class BitReader {
    constructor(data) {
        this.data = data;
        this.position = 0;
    }

    bit() {
        const byte = this.position >> 3;
        if (byte >= this.data.length) throw new RangeError('End of data');
        const value = (this.data[byte] >> (7 - (this.position & 7))) & 1;
        this.position++;
        return value;
    }

    bits(count) {
        let value = 0;
        for (let i = 0; i < count; i++) value = value * 2 + this.bit();
        return value;
    }

    // Exp-Golomb
    ue() {
        let zeros = 0;
        while (this.bit() === 0) {
            if (++zeros > 31) throw new RangeError('Invalid Exp-Golomb code');
        }
        return 2 ** zeros - 1 + this.bits(zeros);
    }

    se() {
        const value = this.ue();
        return value % 2 ? (value + 1) / 2 : -value / 2;
    }
}

// Removes the emulation prevention bytes (00 00 03 -> 00 00)
function unescapeNal(data) {
    const out = [];
    let zeros = 0;
    for (const byte of data) {
        if (zeros >= 2 && byte === 3) {
            zeros = 0;
            continue;
        }
        zeros = byte === 0 ? zeros + 1 : 0;
        out.push(byte);
    }
    return Buffer.from(out);
}

function skipScalingList(reader, size) {
    let last = 8;
    let next = 8;
    for (let i = 0; i < size; i++) {
        if (next !== 0) next = (last + reader.se() + 256) % 256;
        if (next !== 0) last = next;
    }
}

/**
 * @param {Buffer} payload SPS without the NAL header byte
 */
function parseSps(payload) {
    const reader = new BitReader(unescapeNal(payload));
    const profile = reader.bits(8);
    reader.bits(16); // constraint flags, level
    reader.ue(); // seq_parameter_set_id

    const sps = { profile, chromaFormat: 1, bitDepth: 8, interlaced: false, width: 0, height: 0 };
    if (!PROFILES.has(profile)) return sps; // the fields below may have another layout

    if (profile === HIGH_PROFILE) {
        sps.chromaFormat = reader.ue();
        if (sps.chromaFormat === 3) reader.bit();
        sps.bitDepth = 8 + Math.max(reader.ue(), reader.ue());
        reader.bit(); // qpprime_y_zero_transform_bypass_flag
        if (reader.bit()) {
            const lists = sps.chromaFormat === 3 ? 12 : 8;
            for (let i = 0; i < lists; i++) if (reader.bit()) skipScalingList(reader, i < 6 ? 16 : 64);
        }
    }

    reader.ue(); // log2_max_frame_num
    const pocType = reader.ue();
    if (pocType === 0) {
        reader.ue();
    } else if (pocType === 1) {
        reader.bit();
        reader.se();
        reader.se();
        const cycle = reader.ue();
        for (let i = 0; i < cycle; i++) reader.se();
    }
    reader.ue(); // max_num_ref_frames
    reader.bit(); // gaps_in_frame_num_value_allowed_flag

    const widthInMbs = reader.ue() + 1;
    const heightInMapUnits = reader.ue() + 1;
    const frameMbsOnly = reader.bit();
    if (!frameMbsOnly) reader.bit();
    reader.bit(); // direct_8x8_inference_flag

    const crop = reader.bit() ? [reader.ue(), reader.ue(), reader.ue(), reader.ue()] : [0, 0, 0, 0];
    const cropX = sps.chromaFormat === 1 || sps.chromaFormat === 2 ? 2 : 1;
    const cropY = (sps.chromaFormat === 1 ? 2 : 1) * (2 - frameMbsOnly);

    sps.interlaced = !frameMbsOnly;
    sps.width = widthInMbs * 16 - (crop[0] + crop[1]) * cropX;
    sps.height = heightInMapUnits * 16 * (2 - frameMbsOnly) - (crop[2] + crop[3]) * cropY;
    return sps;
}

function isBSlice(payload) {
    const reader = new BitReader(unescapeNal(payload.subarray(0, SLICE_HEADER_BYTES)));
    reader.ue(); // first_mb_in_slice
    return reader.ue() % 5 === SLICE_TYPE_B;
}

class H264PassthroughGuard {
    /**
     * @param {object} options
     * @param {number} options.maxWidth
     * @param {number} options.maxHeight
     * @param {number} options.maxKeyframeInterval seconds
     */
    constructor({ maxWidth, maxHeight, maxKeyframeInterval }) {
        this.maxWidth = maxWidth;
        this.maxHeight = maxHeight;
        this.maxKeyframeInterval = maxKeyframeInterval;
        this.started = false;
        this.approved = false;
        this.rejected = null; // reason
        this.sps = null;
        this.lastTs = null;
        this.sinceKeyframe = 0; // RTP clock ticks
        this.lastFrameTs = null;
        this.frames = 0; // since the first key frame
        this.keyframeSeen = false;
    }

    /**
     * @param {Buffer} packet RTP packet written by FFmpeg (no CSRC, no header extension)
     * @returns {boolean} false when the stream can't be sent as is
     */
    check(packet) {
        if (this.rejected) return false;
        this.started = true;
        try {
            this.trackTime(packet.readUInt32BE(4));
            this.checkPayload(packet.subarray(RTP_HEADER_SIZE));
        } catch (error) {
            this.reject('unreadable H.264 stream');
        }
        return !this.rejected;
    }

    reject(reason) {
        this.rejected = this.rejected || reason;
    }

    trackTime(ts) {
        this.ts = ts;
        if (this.lastTs !== null) {
            const elapsed = (ts - this.lastTs) | 0;
            if (elapsed > 0) this.sinceKeyframe += Math.min(elapsed, MAX_FRAME_GAP);
        }
        this.lastTs = ts;
    }

    checkPayload(payload) {
        if (payload.length < 2) return;
        const type = payload[0] & 0x1f;

        if (type === NAL.STAP_A) {
            for (let offset = 1; offset + 2 < payload.length;) {
                const size = payload.readUInt16BE(offset);
                offset += 2;
                this.checkNal(payload[offset] & 0x1f, payload.subarray(offset + 1, offset + size));
                offset += size;
            }
        } else if (type === NAL.FU_A) {
            const isStart = (payload[1] & 0x80) !== 0;
            if (isStart) this.checkNal(payload[1] & 0x1f, payload.subarray(2));
        } else {
            this.checkNal(type, payload.subarray(1));
        }

        if (this.sinceKeyframe > this.maxKeyframeInterval * CLOCK_RATE) {
            this.reject(`more than ${this.maxKeyframeInterval}s between key frames`);
        }
    }

    checkNal(type, data) {
        if (type === NAL.SPS) {
            this.checkSps(data);
        } else if (type === NAL.IDR) {
            if (!this.sps) return this.reject('key frame without stream parameters');
            this.keyframeSeen = true;
            this.sinceKeyframe = 0;
            this.countFrame();
        } else if (type === NAL.SLICE) {
            if (isBSlice(data)) return this.reject('B-frames');
            this.countFrame();
        }
    }

    checkSps(data) {
        const sps = parseSps(data);
        if (!PROFILES.has(sps.profile)) return this.reject(`unsupported H.264 profile (${sps.profile})`);
        if (sps.chromaFormat !== 1 || sps.bitDepth !== 8) return this.reject('unsupported pixel format');
        if (sps.interlaced) return this.reject('interlaced video');
        if (sps.width > this.maxWidth || sps.height > this.maxHeight) {
            return this.reject(`${sps.width}x${sps.height} is over the ${this.maxWidth}x${this.maxHeight} limit`);
        }
        this.sps = sps;
    }

    // A frame can have many slices, all with the same timestamp
    countFrame() {
        if (this.approved || !this.keyframeSeen || this.lastFrameTs === this.ts) return;
        this.lastFrameTs = this.ts;
        if (++this.frames >= FRAMES_TO_APPROVE) this.approved = true;
    }
}

module.exports = H264PassthroughGuard;
module.exports.parseSps = parseSps;
