import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { BUTTON_AT, STICK_AT, advance, createPad, createTouchSetup, plugIn, unplug } from './helpers/env.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections

const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));

// Player 0 has touch controls and a keyboard
function setup() {
    const touchSetup = createTouchSetup();
    const { manager, device } = touchSetup;
    const keyboard = manager.createKeyboardDevice();
    manager.assignDeviceToPlayer(keyboard.id, 0);
    return { ...touchSetup, touchDevice: device, keyboard };
}

describe('a player with several devices', () => {
    it('can press a button on any of them', () => {
        const { manager, touch } = setup();
        const pressed = () => {
            manager.update();
            return manager.isButtonPressedForPlayer('A', 0);
        };
        assert.equal(pressed(), false);
        touch('touchstart', 1, BUTTON_AT);
        assert.equal(pressed(), true);
        touch('touchend', 1, BUTTON_AT);
        assert.equal(pressed(), false);
        key('keydown', 'Space');
        assert.equal(pressed(), true);
        key('keyup', 'Space');
        assert.equal(pressed(), false);
    });

    it('gets just pressed, just released and the duration from any of them', () => {
        const { manager, touch } = setup();
        const state = () => {
            manager.update();
            return [
                manager.isButtonJustPressedForPlayer('A', 0),
                manager.isButtonJustReleasedForPlayer('A', 0),
                manager.getButtonPressDurationForPlayer('A', 0)
            ];
        };
        for (const [press, release] of [
            [() => touch('touchstart', 1, BUTTON_AT), () => touch('touchend', 1, BUTTON_AT)],
            [() => key('keydown', 'Space'), () => key('keyup', 'Space')]
        ]) {
            press();
            assert.deepEqual(state(), [true, false, 0]);
            advance(100);
            assert.deepEqual(state(), [false, false, 100]);
            release();
            assert.deepEqual(state(), [false, true, 0]);
            assert.deepEqual(state(), [false, false, 0]);
        }
    });

    it('moves with the stick that is tilted the most', () => {
        const { manager, touch } = setup();
        const stick = () => {
            manager.update();
            assert.equal(manager.getAxisForPlayer('LEFT_STICK_X', 0), manager.getStickForPlayer('LEFT', 0).x);
            return manager.getStickForPlayer('LEFT', 0).x;
        };
        touch('touchstart', 1, STICK_AT);
        touch('touchmove', 1, { x: STICK_AT.x + 20, y: STICK_AT.y });
        const tilted = stick();
        assert.ok(tilted > 0 && tilted < 1);
        key('keydown', 'KeyA');
        assert.equal(stick(), -1);
        key('keyup', 'KeyA');
        assert.equal(stick(), tilted);
    });

    it('is reported by the events of each one', () => {
        const { manager, touch } = setup();
        const players = [];
        manager.on('buttondown', ({ playerIndex, device }) => players.push([playerIndex, device.id.split('-')[0]]));
        touch('touchstart', 1, BUTTON_AT);
        key('keydown', 'KeyJ');
        manager.update();
        assert.deepEqual(players, [[0, 'touch'], [0, 'keyboard']]);
    });

    it('does not share them with other players', () => {
        const { manager } = setup();
        const other = manager.createKeyboardDevice({ keys: { Enter: 'A' } });
        manager.assignDeviceToPlayer(other.id, 1);
        key('keydown', 'Enter');
        manager.update();
        assert.deepEqual([0, 1].map((p) => manager.isButtonPressedForPlayer('A', p)), [false, true]);
    });

    it('lists them, the last one assigned is the main one', () => {
        const { manager, touchDevice, keyboard } = setup();
        assert.deepEqual(manager.getPlayerDevices(0), [touchDevice, keyboard]);
        assert.equal(manager.getPlayerDevice(0), keyboard);
        manager.assignDeviceToPlayer(touchDevice.id, 0); // no duplicates
        assert.deepEqual(manager.getPlayerDevices(0), [keyboard, touchDevice]);
        assert.deepEqual(manager.getPlayerDevices(3), []);

        manager.getPlayerDevices(0).pop(); // a copy
        assert.equal(manager.getPlayerDevices(0).length, 2);
    });

    it('can be read with getPlayerInput()', () => {
        const { manager, touchDevice, keyboard } = setup();
        const input = manager.getPlayerInput(0);
        assert.equal(input.device, keyboard);
        assert.deepEqual(input.devices, [touchDevice, keyboard]);
        key('keydown', 'Space');
        manager.update();
        assert.equal(input.isButtonPressed('A'), true);
        assert.equal(manager.getPlayerInput(1), null);
    });

    it('keeps the others when one is removed', () => {
        const { manager, touchDevice, keyboard } = setup();
        const unassigned = [];
        manager.on('playerdeviceunassigned', ({ device, playerIndex }) => unassigned.push([device, playerIndex]));
        manager.removeDevice(keyboard.id);
        assert.deepEqual(manager.getPlayerDevices(0), [touchDevice]);
        assert.equal(manager.hasPlayerDevice(0), true);
        assert.deepEqual(unassigned, [[keyboard, 0]]);

        manager.removeDevice(touchDevice.id);
        assert.equal(manager.hasPlayerDevice(0), false);
        assert.equal(manager.getPlayerDevice(0), undefined);
    });

    it('vibrates every gamepad of the player', () => {
        const { manager } = setup();
        const vibrated = [];
        for (const index of [0, 1]) {
            const vibrationActuator = { playEffect: () => vibrated.push(index) };
            plugIn({ ...createPad({ index }), vibrationActuator });
            manager.assignDeviceToPlayer(`gamepad-${index}`, 0);
        }
        vibrated.length = 0; // they also do when they connect
        manager.vibrateForPlayer(0);
        assert.deepEqual(vibrated, [0, 1]);
    });
});

describe('unassigning', () => {
    it('unassignDevice() takes one device from its player', () => {
        const { manager, touchDevice, keyboard } = setup();
        manager.unassignDevice(keyboard.id);
        assert.deepEqual(manager.getPlayerDevices(0), [touchDevice]);
        key('keydown', 'Space');
        manager.update();
        assert.equal(manager.isButtonPressedForPlayer('A', 0), false);
        assert.equal(manager.isButtonPressed('A'), true); // it still works

        manager.unassignDevice('nope');
        assert.deepEqual(manager.getPlayerDevices(0), [touchDevice]);
    });

    it('unassignPlayer() takes all of them', () => {
        const { manager, touchDevice, keyboard } = setup();
        const unassigned = [];
        manager.on('playerdeviceunassigned', ({ device, playerIndex }) => unassigned.push([device, playerIndex]));
        manager.unassignPlayer(0);
        assert.equal(manager.hasPlayerDevice(0), false);
        assert.deepEqual(unassigned, [[touchDevice, 0], [keyboard, 0]]);
    });
});

describe('a gamepad that connects', () => {
    it('goes to the next player without devices', () => {
        const { manager } = setup();
        const players = [];
        manager.on('gamepadconnected', ({ playerIndex }) => players.push(playerIndex));
        plugIn(createPad({ index: 0 }));
        plugIn(createPad({ index: 1 }));
        assert.deepEqual(players, [1, 2]);
    });

    it('can join the touch controls of a player instead', () => {
        const { manager, touchDevice, keyboard } = setup();
        manager.on('gamepadconnected', ({ device }) => {
            manager.unassignDevice(device.id);
            manager.assignDeviceToPlayer(device.id, 0);
        });
        const pad = createPad({ held: true });
        plugIn(pad);
        manager.update();
        assert.deepEqual([0, 1].map((p) => manager.isButtonPressedForPlayer('A', p)), [true, false]);

        unplug(pad);
        assert.deepEqual(manager.getPlayerDevices(0), [touchDevice, keyboard]);
    });
});
