import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
    BUTTON_AT, STICK_AT, pads,
    createManager, createRenderer, createPad, createTouchSetup, createGamepadSetup, plugIn, unplug
} from './helpers/env.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections

const ELSEWHERE = { x: 100, y: 300 };

function record(manager, ...types) {
    const log = [];
    for (const type of types) {
        manager.on(type, ({ playerIndex }) => log.push([type, playerIndex]));
    }
    return log;
}

describe('buttons held when their device goes away', () => {
    it('are released, for the right player, when a gamepad is unplugged', () => {
        const { manager, pad, press } = createGamepadSetup();
        const log = record(manager, 'buttondown', 'buttonup', 'gamepaddisconnected');
        press();
        manager.update();
        unplug(pad);
        assert.deepEqual(log, [['buttondown', 0], ['buttonup', 0], ['gamepaddisconnected', 0]]);
        assert.equal(manager.hasPlayerDevice(0), false);
        assert.equal(manager.devices.size, 0);
    });

    it('are released, for the right player, when an on-screen device is removed', () => {
        const { manager, device, press } = createTouchSetup();
        const log = record(manager, 'buttondown', 'buttonup', 'playerdeviceunassigned');
        press();
        manager.update();
        manager.removeDevice(device.id);
        assert.deepEqual(log, [['buttondown', 0], ['buttonup', 0], ['playerdeviceunassigned', 0]]);
    });

    it('still pair buttondown with buttonup if no frame saw the press', () => {
        const { manager, device, events, press } = createTouchSetup();
        press();
        manager.removeDevice(device.id);
        assert.deepEqual(events.map((e) => e.type), ['buttondown', 'buttonup', 'buttonpress']);
    });

    it('are released once when a listener removes the device', () => {
        for (const setup of [createTouchSetup(), createGamepadSetup()]) {
            const { manager, events, press } = setup;
            manager.on('buttondown', ({ device }) => manager.removeDevice(device.id));
            press();
            manager.update();
            manager.update();
            assert.deepEqual(events.map((e) => e.type), ['buttondown', 'buttonup', 'buttonpress']);
        }
    });

    it('are released once when the gamepad vanishes before its event arrives', () => {
        const { manager, pad, press } = createGamepadSetup();
        const [gamepad] = manager.getGamepads();
        const log = record(manager, 'buttonup');
        let disconnections = 0;
        gamepad.on('disconnected', () => disconnections++);
        press();
        manager.update();
        pads[0] = null;
        manager.update();
        unplug(pad);
        assert.deepEqual(log, [['buttonup', 0]]);
        assert.equal(disconnections, 1);
    });
});

describe('gamepad detection', () => {
    it('finds a gamepad that was connected before the manager existed', () => {
        const manager = createManager();
        pads[0] = createPad();
        const touch = manager.createOnScreenDevice({ renderer: createRenderer() });
        manager.assignDeviceToPlayer(touch.id, 0);
        const log = record(manager, 'gamepadconnected');

        manager.update();
        manager.update();
        assert.equal(manager.getGamepads().length, 1);
        assert.deepEqual(log, [['gamepadconnected', 1]]);
        assert.equal(manager.getPlayerDevice(0), touch);
    });

    it('does not add a gamepad twice when its event also arrives', () => {
        const manager = createManager();
        const pad = createPad();
        pads[0] = pad;
        manager.update();
        plugIn(pad);
        assert.equal(manager.getGamepads().length, 1);
    });

    it('accepts a gamepad again after it vanished without an event', () => {
        const { manager, pad } = createGamepadSetup();
        pads[0] = null;
        manager.update();
        assert.equal(manager.hasPlayerDevice(0), false);
        plugIn(pad);
        assert.equal(manager.hasPlayerDevice(0), true);
        assert.equal(manager.getGamepads().length, 1);
    });

    it('keeps working where the page is not allowed to read gamepads', () => {
        const manager = createManager(); // eg: an iframe without the gamepad permission
        const blocked = mock.method(navigator, 'getGamepads', () => { throw new Error('SecurityError'); });
        try {
            assert.doesNotThrow(() => manager.update());
        } finally {
            blocked.mock.restore();
        }
    });
});

describe('setUITouchActive()', () => {
    function setup() {
        const context = createTouchSetup();
        const calls = [];
        context.renderer.setUITouchActive = (active) => calls.push(active);
        return { ...context, calls };
    }

    it('is on from touching a control until lifting', () => {
        const { touch, calls } = setup();
        touch('touchstart', 1, BUTTON_AT, [1]);
        assert.deepEqual(calls, [true]);
        touch('touchend', 1, BUTTON_AT, []);
        assert.deepEqual(calls, [true, false]);
    });

    it('stays on while any control is held', () => {
        const { touch, calls } = setup();
        touch('touchstart', 1, STICK_AT, [1]);
        touch('touchstart', 2, ELSEWHERE, [1, 2]);
        touch('touchend', 2, ELSEWHERE, [1]);
        assert.deepEqual(calls, [true]);
        touch('touchend', 1, STICK_AT, []);
        assert.deepEqual(calls, [true, false]);
    });

    it('stays on when the finger slides off the control, until it lifts', () => {
        const { touch, calls } = setup();
        touch('touchstart', 1, BUTTON_AT, [1]);
        touch('touchmove', 1, ELSEWHERE, [1]);
        assert.deepEqual(calls, [true]);
        touch('touchend', 1, ELSEWHERE, []);
        assert.deepEqual(calls, [true, false]);
    });

    it('is not touched by fingers that never hit a control', () => {
        const { touch, calls } = setup();
        touch('touchstart', 1, ELSEWHERE, [1]);
        touch('touchend', 1, ELSEWHERE, []);
        assert.deepEqual(calls, []);
    });

    it('turns off when the device is removed or the touch was lost', () => {
        const removed = setup();
        removed.touch('touchstart', 1, BUTTON_AT, [1]);
        removed.manager.removeDevice(removed.device.id);
        assert.deepEqual(removed.calls, [true, false]);

        const lost = setup();
        lost.touch('touchstart', 1, BUTTON_AT, [1]);
        lost.touch('touchstart', 2, ELSEWHERE, [2]);
        assert.deepEqual(lost.calls, [true, false]);
    });
});

it('keeps a button pressed until every control mapped to it is released', () => {
    const { manager, device, touch } = createTouchSetup();
    device.createButton({ id: 'a2', position: ELSEWHERE, size: 30, buttonIndex: 0 });
    const pressed = () => {
        manager.update();
        return manager.isButtonPressed('A');
    };
    touch('touchstart', 1, BUTTON_AT);
    touch('touchstart', 2, ELSEWHERE);
    assert.equal(pressed(), true);
    touch('touchend', 2, ELSEWHERE);
    assert.equal(pressed(), true);
    touch('touchend', 1, BUTTON_AT);
    assert.equal(pressed(), false);
});

describe('InputManager.dispose()', () => {
    it('releases and removes every device', () => {
        const { manager, renderer, events, press, touch } = createTouchSetup();
        press();
        manager.update();
        manager.dispose();
        assert.deepEqual(events.map((e) => e.type), ['buttondown', 'buttonup', 'buttonpress']);
        assert.equal(manager.devices.size, 0);
        assert.equal(manager.playerDevices.size, 0);
        assert.equal(renderer.visuals.size, 0);
        assert.equal(touch('touchstart', 2, BUTTON_AT).defaultPrevented, false);
    });

    it('stops following gamepads and drops its listeners', () => {
        const manager = createManager();
        const log = record(manager, 'gamepadconnected');
        manager.dispose();
        plugIn(createPad());
        manager.update();
        assert.equal(manager.devices.size, 0);
        assert.deepEqual(log, []);
        assert.deepEqual(manager.eventNames(), []);
    });
});
