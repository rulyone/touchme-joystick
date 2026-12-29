import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createManager, createPad, createTouchSetup, pads, plugIn, unplug } from './helpers/env.js';
import { InputManager } from '../src/input/core/InputManager.js';

const messages = [];
for (const method of ['log', 'warn']) {
    mock.method(console, method, (...args) => messages.push(args[0]));
}
beforeEach(() => { messages.length = 0; });

function setup(gamepad) {
    createManager().dispose(); // sets up a fresh window
    const manager = new InputManager(gamepad && { gamepad });
    const vibrations = [];
    const connect = (options) => {
        const pad = createPad(options);
        pad.vibrationActuator = { playEffect: (type) => vibrations.push(type) };
        plugIn(pad);
        manager.update();
        return pad;
    };
    return { manager, vibrations, connect };
}

describe('gamepad options of InputManager', () => {
    it('vibrates and logs without them', () => {
        const { vibrations, connect } = setup();
        unplug(connect());
        assert.equal(vibrations.length, 1);
        assert.equal(messages.length, 3); // connected, assigned and disconnected
    });

    it('vibrateOnConnect: false connects without vibrating', () => {
        const { manager, vibrations, connect } = setup({ vibrateOnConnect: false });
        connect();
        assert.equal(vibrations.length, 0);
        assert.equal(manager.hasPlayerDevice(0), true);
        manager.vibrate(); // the game still can
        assert.equal(vibrations.length, 1);
    });

    it('logConnections: false keeps the console clean, also without free players', () => {
        const { manager, connect } = setup({ logConnections: false });
        const players = [];
        manager.on('gamepadconnected', ({ playerIndex }) => players.push(playerIndex));
        const connected = [0, 1, 2, 3, 4].map((index) => connect({ index }));
        connected.forEach(unplug);
        assert.deepEqual(players, [0, 1, 2, 3, null]);
        assert.deepEqual(messages, []);
    });

    it('sets the deadzone and the Y direction of every gamepad', () => {
        const { manager, connect } = setup({ deadzone: 0.3, invertYAxis: false });
        connect({ index: 0, axes: [0.25, 0, 0, 0] });
        assert.deepEqual(manager.getStickForPlayer('LEFT', 0), { x: 0, y: 0 });
        connect({ index: 1, axes: [0, -1, 0, 0] });
        assert.deepEqual(manager.getStickForPlayer('LEFT', 1), { x: 0, y: -1 });
    });

    it('also apply to gamepads connected before the manager existed', () => {
        createManager().dispose();
        pads[0] = createPad({ axes: [0.25, 0, 0, 0] });
        const manager = new InputManager({ gamepad: { deadzone: 0.3, logConnections: false } });
        manager.update();
        assert.equal(manager.getGamepads().length, 1);
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
        assert.deepEqual(messages, []);
    });

    it('do not change touch controls', () => {
        const { device } = createTouchSetup();
        assert.equal(device.controls.get('stick').deadzone, 0.1);
    });
});
