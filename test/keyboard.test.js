import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createManager } from './helpers/env.js';
import { StandardMapping as FromManager } from '../src/input/core/InputManager.js';
import { StandardMapping } from '../src/input/core/StandardMapping.js';
import { DefaultKeys } from '../src/input/devices/KeyboardDevice.js';

function key(type, code, { target, ...options } = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, ...options });
    if (target) Object.defineProperty(event, 'target', { value: target });
    window.dispatchEvent(event);
    return event;
}
const down = (code, options) => key('keydown', code, options);
const up = (code, options) => key('keyup', code, options);

function setup(options) {
    const manager = createManager();
    const device = manager.createKeyboardDevice(options);
    const events = [];
    for (const type of ['buttondown', 'buttonup']) {
        manager.on(type, ({ button, playerIndex }) => events.push([type, button, playerIndex]));
    }
    return { manager, device, events };
}

describe('keyboard sticks', () => {
    it('move with WASD and with the arrows, up is +1', () => {
        for (const [codes, stick] of [
            [['KeyW', 'ArrowUp'], { x: 0, y: 1 }],
            [['KeyS', 'ArrowDown'], { x: 0, y: -1 }],
            [['KeyA', 'ArrowLeft'], { x: -1, y: 0 }],
            [['KeyD', 'ArrowRight'], { x: 1, y: 0 }]
        ]) {
            for (const code of codes) {
                const { manager } = setup();
                down(code);
                assert.deepEqual(manager.getStick('LEFT'), stick, code);
                up(code);
                assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 }, code);
            }
        }
    });

    it('are not faster on diagonals', () => {
        const { manager } = setup();
        down('KeyW');
        down('KeyD');
        const { x, y } = manager.getStick('LEFT');
        assert.equal(x, y);
        assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-9);
        up('KeyD');
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 1 });
    });

    it('stop with opposite keys, and hold while any key of a direction is down', () => {
        const { manager } = setup();
        down('KeyA');
        down('KeyD');
        assert.equal(manager.getStick('LEFT').x, 0);
        up('KeyA');
        assert.equal(manager.getStick('LEFT').x, 1);
        down('ArrowRight');
        up('KeyD');
        assert.equal(manager.getStick('LEFT').x, 1);
        up('ArrowRight');
        assert.equal(manager.getStick('LEFT').x, 0);
    });

    it('send axischange', () => {
        const { manager } = setup();
        const changes = [];
        manager.on('axischange', ({ axis, value }) => changes.push([axis, value]));
        down('KeyD');
        manager.update();
        manager.update();
        up('KeyD');
        manager.update();
        assert.deepEqual(changes, [[0, 1], [0, 0]]);
    });
});

describe('keyboard buttons', () => {
    it('press once, however long the key repeats', () => {
        const { manager, events } = setup();
        down('Space');
        manager.update();
        assert.equal(manager.isButtonJustPressed('A'), true);
        down('Space', { repeat: true });
        manager.update();
        assert.equal(manager.isButtonJustPressed('A'), false);
        assert.equal(manager.isButtonPressed('A'), true);
        up('Space');
        manager.update();
        assert.equal(manager.isButtonJustReleased('A'), true);
        assert.deepEqual(events, [['buttondown', 0, null], ['buttonup', 0, null]]);
    });

    it('see a tap shorter than a frame', () => {
        const { manager } = setup();
        down('Space');
        up('Space');
        manager.update();
        assert.equal(manager.isButtonJustPressed('A'), true);
    });

    it('stay pressed while any of their keys is down', () => {
        const { manager } = setup({ keys: { Space: 'A', Enter: 'A' } });
        down('Space');
        down('Enter');
        up('Space');
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
        up('Enter');
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
    });
});

describe('keyboard keys option', () => {
    it('replaces the default keys, with names or button numbers', () => {
        const { manager } = setup({ keys: { KeyF: 'DPAD_UP', KeyG: 20, KeyI: 'RIGHT_STICK_UP' } });
        down('KeyF');
        down('KeyG');
        down('KeyI');
        down('Space');
        manager.update();
        assert.equal(manager.isButtonPressed('DPAD_UP'), true);
        assert.equal(manager.isButtonPressed(20), true);
        assert.equal(manager.isButtonPressed('A'), false);
        assert.deepEqual(manager.getStick('RIGHT'), { x: 0, y: 1 });
    });

    it('can extend the default keys', () => {
        const { manager } = setup({ keys: { ...DefaultKeys, KeyF: 'X' } });
        down('KeyF');
        down('Space');
        manager.update();
        assert.equal(manager.isButtonPressed('X'), true);
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('explains a wrong name', () => {
        for (const target of ['JUMP', 'LEFT_STICK_X', -1, undefined]) {
            assert.throws(() => setup({ keys: { KeyF: target } }), /KeyF/, String(target));
        }
    });

    it('can use Ctrl and Alt as game keys', () => {
        const { manager } = setup({ keys: { ControlLeft: 'B', KeyW: 'LEFT_STICK_UP' } });
        down('ControlLeft', { ctrlKey: true });
        down('KeyW', { ctrlKey: true });
        manager.update();
        assert.equal(manager.isButtonPressed('B'), true);
        assert.equal(manager.getStick('LEFT').y, 1);
    });
});

describe('keyboard and the rest of the page', () => {
    it('keeps the page from scrolling, only for its own keys', () => {
        setup();
        assert.equal(down('Space').defaultPrevented, true);
        assert.equal(down('Space', { repeat: true }).defaultPrevented, true);
        assert.equal(down('ArrowDown').defaultPrevented, true);
        assert.equal(down('KeyZ').defaultPrevented, false);
        assert.equal(down('F5').defaultPrevented, false);
    });

    it('leaves shortcuts alone', () => {
        const { manager } = setup();
        for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
            assert.equal(down('KeyD', { [modifier]: true }).defaultPrevented, false, modifier);
            assert.equal(manager.getStick('LEFT').x, 0, modifier);
        }
        down('KeyD', { shiftKey: true });
        assert.equal(manager.getStick('LEFT').x, 1);
    });

    it('leaves text fields alone, but still sees a key released there', () => {
        const { manager } = setup();
        const input = { closest: (selector) => (selector.includes('input') ? input : null) };
        const editor = { closest: () => null, isContentEditable: true };
        const button = { closest: () => null, isContentEditable: false };
        for (const target of [input, editor]) {
            assert.equal(down('KeyD', { target }).defaultPrevented, false);
            assert.equal(manager.getStick('LEFT').x, 0);
        }
        down('KeyD', { target: button });
        assert.equal(manager.getStick('LEFT').x, 1);
        up('KeyD', { target: input });
        assert.equal(manager.getStick('LEFT').x, 0);
    });

    it('ignores the key events without a code that browser autofill sends', () => {
        setup();
        assert.doesNotThrow(() => {
            down(undefined);
            up(undefined);
        });
    });

    it('lets go of every key when the window loses focus', () => {
        const { manager, events } = setup();
        down('KeyD');
        down('Space');
        manager.update();
        window.dispatchEvent(new Event('blur'));
        manager.update();
        assert.equal(manager.getStick('LEFT').x, 0);
        assert.deepEqual(events.map(([type]) => type), ['buttondown', 'buttonup']);
    });

    it('lets go of every key after Cmd, macOS does not report keys released meanwhile', () => {
        const { manager } = setup();
        down('KeyD');
        down('MetaLeft', { metaKey: true });
        up('MetaLeft');
        assert.equal(manager.getStick('LEFT').x, 0);
    });
});

describe('keyboard devices', () => {
    it('let two players share a keyboard', () => {
        const manager = createManager();
        const one = manager.createKeyboardDevice({ keys: { KeyD: 'LEFT_STICK_RIGHT', Space: 'A' } });
        const two = manager.createKeyboardDevice({ keys: { ArrowRight: 'LEFT_STICK_RIGHT', Enter: 'A' } });
        manager.assignDeviceToPlayer(one.id, 0);
        manager.assignDeviceToPlayer(two.id, 1);
        down('ArrowRight');
        down('Space');
        manager.update();
        assert.deepEqual([0, 1].map((p) => manager.getStickForPlayer('LEFT', p).x), [0, 1]);
        assert.deepEqual([0, 1].map((p) => manager.isButtonPressedForPlayer('A', p)), [true, false]);
    });

    it('release their keys and stop listening when removed', () => {
        const { manager, device, events } = setup();
        manager.assignDeviceToPlayer(device.id, 0);
        down('Space');
        manager.update();
        manager.removeDevice(device.id);
        assert.deepEqual(events, [['buttondown', 0, 0], ['buttonup', 0, 0]]);
        assert.equal(down('Space').defaultPrevented, false);
    });

    it('are listed by the manager', () => {
        const { manager, device } = setup();
        assert.deepEqual(manager.getKeyboards(), [device]);
        assert.equal(manager.getGamepads().length, 0);
    });
});

it('StandardMapping can still be imported from InputManager', () => {
    assert.equal(FromManager, StandardMapping);
});
