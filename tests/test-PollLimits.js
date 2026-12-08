'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sinon = require('sinon');
const Room = require('../app/src/Room');
const RoomPolls = require('../app/src/RoomPolls');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'Server.js'), 'utf8');
const pollSource = serverSource.slice(
    serverSource.indexOf("        socket.on('createPoll',"),
    serverSource.indexOf('        // ROOM QUIZZES (server-authoritative state)')
);

const { MAX_POLLS_PER_ROOM, MAX_OPTIONS, MAX_QUESTION_LENGTH, MAX_OPTION_LENGTH } = RoomPolls.LIMITS;

describe('RoomPolls input bounds', () => {
    it('rejects oversized or malformed polls without sanitizing them', () => {
        const sanitize = sinon.spy((data) => data);
        const invalid = [
            { question: 'A'.repeat(MAX_QUESTION_LENGTH + 1), options: ['a', 'b'] },
            { question: 'Q?', options: ['a', 'B'.repeat(MAX_OPTION_LENGTH + 1)] },
            { question: 'Q?', options: Array.from({ length: MAX_OPTIONS + 1 }, (_, i) => `o${i}`) },
            { question: 'Q?', options: ['only one'] },
            { question: '   ', options: ['a', 'b'] },
            { question: 'Q?', options: ['a', { toString: () => 'b' }] },
            null,
        ];
        for (const data of invalid) assert.equal(RoomPolls.parseInput(data, sanitize), null);
        assert.equal(sanitize.callCount, 0);
    });

    it('returns only the sanitized question and options of a valid poll', () => {
        const poll = { question: 'Q'.repeat(MAX_QUESTION_LENGTH), options: ['a', 'b'], active: true };
        assert.deepEqual(
            RoomPolls.parseInput(poll, (data) => data),
            { question: poll.question, options: ['a', 'b'] }
        );
        assert.equal(
            RoomPolls.parseInput({ question: '<img>', options: ['a', 'b'] }, (data) => ({ ...data, question: '' })),
            null
        );
    });
});

describe('Room polls socket handlers', () => {
    let clock;
    beforeEach(() => (clock = sinon.useFakeTimers({ now: Date.now(), toFake: ['Date'] })));
    afterEach(() => sinon.restore());

    function setup() {
        const room = Object.create(Room.prototype);
        room.polls = [];
        room._moderator = {};
        room.sendToAll = sinon.spy();
        const handlers = {};
        const socket = {
            id: 'bob-id',
            room_id: 'room-1',
            on: (event, handler) => (handlers[event] = handler),
            emit: sinon.spy(),
        };
        vm.runInContext(
            pollSource,
            vm.createContext({
                socket,
                RoomPolls,
                roomExists: () => true,
                getRoom: () => room,
                getRoomAndPeer: () => ({ room, peer: { peer_name: 'Bob' } }),
                isPeerPresenter: () => false,
                checkXSS: (data) => data,
                Validator: {
                    isValidData: (data) => Boolean(data && typeof data === 'object' && Object.keys(data).length),
                    isValidArrayIndex: (index, array) => Number.isInteger(index) && index >= 0 && index < array.length,
                },
                log: { debug() {} },
            })
        );
        // Every call runs after the throttle window
        const call = (event, data) => {
            clock.tick(RoomPolls.ACTION_THROTTLE_MS);
            handlers[event](data);
        };
        return { call, handlers, room, socket };
    }

    const poll = (question = 'Q?') => ({ question, options: ['a', 'b'] });

    it('caps the number of polls per room', () => {
        const { call, room } = setup();
        for (let i = 0; i < MAX_POLLS_PER_ROOM + 5; i++) call('createPoll', poll(`Q${i}`));
        assert.equal(room.polls.length, MAX_POLLS_PER_ROOM);
        assert.equal(room.sendToAll.callCount, MAX_POLLS_PER_ROOM);
    });

    it('throttles a flood of poll actions from one socket', () => {
        const { handlers, room } = setup();
        for (let i = 0; i < 2000; i++) handlers.createPoll(poll('A'.repeat(MAX_QUESTION_LENGTH)));
        assert.equal(room.polls.length, 1);
    });

    it('bounds poll edits like poll creation', () => {
        const { call, room } = setup();
        call('createPoll', poll());
        call('editPoll', { index: 0, question: 'Q'.repeat(MAX_QUESTION_LENGTH + 1), options: ['a', 'b'] });
        assert.equal(room.polls[0].question, 'Q?');
        call('editPoll', { index: 0, question: 'New?', options: ['c', 'd'] });
        assert.deepEqual([room.polls[0].question, room.polls[0].options], ['New?', ['c', 'd']]);
    });

    it('accepts only votes for an existing option and keeps voters serializable', () => {
        const { call, room } = setup();
        call('createPoll', poll());
        call('vote', { pollIndex: 0, option: 'X'.repeat(1e6) });
        assert.equal(room.polls[0].voters.size, 0);
        call('vote', { pollIndex: 0, option: 'b' });
        assert.deepEqual(room.sendToAll.lastCall.args[1][0].voters, { Bob: 'b' });
        call('editPoll', { index: 0, question: 'Q2?', options: ['a', 'b'] });
        assert.deepEqual(room.sendToAll.lastCall.args[1][0].voters, { Bob: 'b' });
    });

    it('sends the poll snapshot only to the requester', () => {
        const { call, room, socket } = setup();
        call('createPoll', poll());
        const broadcasts = room.sendToAll.callCount;
        call('updatePoll');
        assert.equal(room.sendToAll.callCount, broadcasts);
        assert.equal(socket.emit.lastCall.args[0], 'updatePolls');
    });
});
