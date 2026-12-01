'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/Room.js'), 'utf8');
const start = roomSource.indexOf('function setupWhiteboardShortcuts(');
const end = roomSource.indexOf('// HANDLE PARTICIPANTS', start);
const setupSource = roomSource.slice(start, end);

describe('whiteboard keyboard shortcuts', () => {
    let calls;
    let keydown;

    beforeEach(() => {
        assert.ok(start > -1 && end > start, 'setupWhiteboardShortcuts must exist in Room.js');
        calls = [];
        const record = (name) => (arg) => calls.push(arg === undefined ? name : `${name}:${arg}`);
        const context = {
            wbIsOpen: true,
            wbIsVanishing: false,
            document: { addEventListener: (_type, handler) => (keydown = handler) },
            whiteboardCloneObject: record('clone'),
            whiteboardEraseObject: record('erase'),
            whiteboardDeleteObject: record('delete'),
            whiteboardAction: record('action'),
            getWhiteboardAction: (action) => action,
            whiteboardAddObj: record('add'),
            whiteboardResetAllMode: () => {},
            whiteboardIsVanishingMode: record('vanishing'),
            confirmClearBoard: record('clear'),
        };
        vm.createContext(context);
        vm.runInContext(`${setupSource}\nsetupWhiteboardShortcuts();`, context);
    });

    function press(key, code, mods = {}) {
        let prevented = false;
        keydown({
            key,
            code,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            shiftKey: false,
            ...mods,
            preventDefault: () => (prevented = true),
        });
        return prevented;
    }

    it('Alt+Ctrl/Cmd+C adds a circle instead of cloning', () => {
        assert.equal(press('c', 'KeyC', { ctrlKey: true, altKey: true }), true);
        assert.equal(press('c', 'KeyC', { metaKey: true, altKey: true }), true);
        assert.deepEqual(calls, ['add:circle', 'add:circle']);
    });

    it('Alt+Ctrl+K adds a triangle and Alt+Ctrl+G is left to the browser', () => {
        assert.equal(press('k', 'KeyK', { ctrlKey: true, altKey: true }), true);
        assert.equal(press('g', 'KeyG', { ctrlKey: true, altKey: true }), false);
        assert.deepEqual(calls, ['add:triangle']);
    });

    it('Alt+Ctrl+X/Z/Y do not trigger erase/undo/redo', () => {
        press('x', 'KeyX', { ctrlKey: true, altKey: true });
        press('z', 'KeyZ', { ctrlKey: true, altKey: true });
        press('y', 'KeyY', { ctrlKey: true, altKey: true });
        assert.deepEqual(calls, []);
    });

    it('keeps Ctrl+C clone, Ctrl+X erase, undo and redo', () => {
        press('c', 'KeyC', { ctrlKey: true });
        press('x', 'KeyX', { metaKey: true });
        press('z', 'KeyZ', { ctrlKey: true });
        press('Z', 'KeyZ', { ctrlKey: true, shiftKey: true });
        press('y', 'KeyY', { ctrlKey: true });
        assert.deepEqual(calls, ['clone', 'erase', 'action:undo', 'action:redo', 'action:redo']);
    });
});
