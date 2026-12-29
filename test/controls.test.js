import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
    STICK_AT, createManager, createRenderer, createTouchSetup, createGamepadSetup, unplug
} from './helpers/env.js';
import { EventEmitter } from '../src/input/core/EventEmitter.js';
import { GamepadDevice } from '../src/input/devices/GamepadDevice.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections

const AT = { x: 0, y: 0 };

function createDevice(options) {
    return createManager().createOnScreenDevice({ renderer: createRenderer(), ...options });
}

describe('button colours', () => {
    const activeColor = (options) =>
        createDevice().createButton({ id: 'b', position: AT, ...options }).activeColor;

    it('lighten the button colour when pressed', () => {
        assert.equal(activeColor({ color: 0xff0000 }), 0xff5959);
        assert.equal(activeColor({ color: 0x000000 }), 0x595959);
        assert.equal(activeColor({ color: '#ff0000' }), '#ff5959');
        assert.equal(activeColor({ color: '#0F0' }), '#59ff59');
    });

    it('keep colours that cannot be computed, and an explicit activeColor', () => {
        assert.equal(activeColor({ color: 'tomato' }), 'tomato');
        assert.equal(activeColor({ color: 0xff0000, activeColor: 0x000000 }), 0x000000);
    });
});

describe('options set to 0 or empty', () => {
    it('are kept by controls', () => {
        const device = createDevice({ thumbRadius: 0 });
        const button = device.createButton({ id: 'b', position: AT, color: 0x000000, labelColor: 0x000000, label: '' });
        const stick = device.createJoystick({ id: 's', position: AT, deadzone: 0, axisX: 1, axisY: 0 });
        assert.equal(device.thumbRadius, 0);
        assert.deepEqual([button.color, button.labelColor, button.label], [0x000000, 0x000000, '']);
        assert.deepEqual([stick.deadzone, stick.axisX, stick.axisY], [0, 1, 0]);
    });

    it('still get defaults when left out', () => {
        const device = createDevice();
        const button = device.createButton({ id: 'b', position: AT });
        const stick = device.createJoystick({ id: 's', position: AT });
        assert.equal(device.thumbRadius, 20);
        assert.deepEqual([button.color, button.label, button.buttonIndex], [0x4444ff, 'A', 0]);
        assert.deepEqual([stick.deadzone, stick.axisX, stick.axisY, stick.gateFactor], [0.1, 0, 1, 1.1]);
    });

    it('are kept by gamepads, from the first reading', () => {
        const { pad } = createGamepadSetup({ axes: [0.05, 0, 0, 1] });
        assert.deepEqual(new GamepadDevice(pad, { deadzone: 0 }).axes, [0.05, 0, 0, -1]);
        assert.deepEqual(new GamepadDevice(pad).axes, [0, 0, 0, -1]);
    });
});

describe('default button label', () => {
    const label = (options) => createDevice().createButton({ id: 'b', position: AT, ...options }).label;

    it('is the name of the button', () => {
        assert.deepEqual([0, 1, 2, 3, 5].map((buttonIndex) => label({ buttonIndex })), ['A', 'B', 'X', 'Y', 'RB']);
    });

    it('is empty if the name does not fit or there is none', () => {
        assert.deepEqual([8, 9, 12, 16].map((buttonIndex) => label({ buttonIndex })), ['', '', '', '']);
    });

    it('is only used without a label', () => {
        assert.equal(label({ buttonIndex: 1, label: 'Jump' }), 'Jump');
        assert.equal(label({ buttonIndex: 1, label: '' }), '');
    });
});

describe('joystick value', () => {
    it('is the same on touch start and on a move to the same point', () => {
        for (const [dx, dy] of [[30, 0], [0, -30], [-40, 35], [3, 2], [15, 40]]) {
            const { manager, touch } = createTouchSetup();
            const point = { x: STICK_AT.x + dx, y: STICK_AT.y + dy };
            touch('touchstart', 1, point);
            const start = manager.getStick('LEFT');
            touch('touchmove', 1, point);
            assert.deepEqual(start, manager.getStick('LEFT'), `at ${dx},${dy}`);
        }
    });

    it('stays centred when the touch starts outside the ring', () => {
        const { manager, touch } = createTouchSetup();
        touch('touchstart', 1, { x: STICK_AT.x + 70, y: STICK_AT.y }); // within reach of the thumb only
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
        touch('touchmove', 1, { x: STICK_AT.x + 71, y: STICK_AT.y });
        assert.equal(manager.getStick('LEFT').x, 1);
    });
});

describe('axischange', () => {
    const record = (manager) => {
        const changes = [];
        manager.on('axischange', ({ axis, value, playerIndex }) => changes.push([axis, value, playerIndex]));
        return changes;
    };

    it('is sent by touch sticks', () => {
        const { manager, touch } = createTouchSetup();
        const changes = record(manager);
        manager.update();
        touch('touchstart', 1, STICK_AT);
        touch('touchmove', 1, { x: STICK_AT.x + 50, y: STICK_AT.y });
        manager.update();
        manager.update();
        touch('touchend', 1, STICK_AT);
        manager.update();
        assert.deepEqual(changes, [[0, 1, 0], [0, 0, 0]]);
    });

    it('is sent by gamepads only when a value changes', () => {
        const { manager, pad } = createGamepadSetup();
        const changes = record(manager);
        manager.update();
        pad.axes = [1, 0, 0, 0];
        manager.update();
        manager.update();
        pad.axes = [-1, 0, 0, 0];
        manager.update();
        pad.axes = [0, 0, 0, 0];
        manager.update();
        assert.deepEqual(changes, [[0, 1, 0], [0, -1, 0], [0, 0, 0]]);
    });

    it('returns to 0 when a gamepad is unplugged', () => {
        const { manager, pad } = createGamepadSetup({ axes: [1, 0, 0, 0] });
        const changes = record(manager);
        manager.update();
        unplug(pad);
        assert.deepEqual(changes, [[0, 1, 0], [0, 0, 0]]);
    });
});

it('runs a once() listener once, even if it throws or emits the same event', () => {
    const errors = mock.method(console, 'error', () => {});
    const emitter = new EventEmitter();
    let calls = 0;
    emitter.once('x', () => {
        calls++;
        emitter.emit('x');
        throw new Error('boom');
    });
    emitter.emit('x');
    emitter.emit('x');
    errors.mock.restore();
    assert.equal(calls, 1);
});
