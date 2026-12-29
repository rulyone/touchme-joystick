import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTouchSetup, BUTTON_AT, STICK_AT } from './helpers/env.js';

const FREE = { x: 200, y: 100 }; // nothing there
const DPAD_AT = { x: 200, y: 300 };

describe('vibrateOnPress', () => {
    let buzzes;
    beforeEach(() => {
        buzzes = [];
        navigator.vibrate = (duration) => buzzes.push(duration);
    });
    afterEach(() => {
        delete navigator.vibrate;
        delete navigator.userActivation;
    });

    it('is off by default', () => {
        const { press, release } = createTouchSetup();
        press();
        release();
        assert.deepEqual(buzzes, []);
    });

    it('buzzes once for every press, not for the release', () => {
        const { touch, press, release } = createTouchSetup({ vibrateOnPress: true });
        press();
        touch('touchmove', 1, { x: BUTTON_AT.x + 2, y: BUTTON_AT.y });
        assert.equal(buzzes.length, 1);
        release();
        assert.equal(buzzes.length, 1);
        press();
        assert.equal(buzzes.length, 2);
        assert.ok(buzzes.every((duration) => duration > 0 && duration <= 30), 'short');
    });

    it('can have another duration', () => {
        const { press } = createTouchSetup({ vibrateOnPress: 40 });
        press();
        assert.deepEqual(buzzes, [40]);
    });

    it('can change while playing', () => {
        const { device, press, release } = createTouchSetup();
        device.vibrateOnPress = 25;
        press();
        release();
        device.vibrateOnPress = false;
        press();
        assert.deepEqual(buzzes, [25]);
    });

    it('buzzes when a finger slides onto a button', () => {
        const { touch } = createTouchSetup({ vibrateOnPress: true });
        touch('touchstart', 1, FREE);
        assert.equal(buzzes.length, 0);
        touch('touchmove', 1, BUTTON_AT);
        assert.equal(buzzes.length, 1);
    });

    it('does not buzz for joysticks', () => {
        const { touch } = createTouchSetup({ vibrateOnPress: true });
        touch('touchstart', 1, STICK_AT);
        touch('touchmove', 1, { x: STICK_AT.x + 30, y: STICK_AT.y });
        touch('touchend', 1, STICK_AT);
        assert.deepEqual(buzzes, []);
    });

    it('buzzes for every new direction of a D-pad', () => {
        const { device, touch } = createTouchSetup({ vibrateOnPress: true });
        device.createDPad({ id: 'dpad', position: DPAD_AT, size: 60 });
        touch('touchstart', 1, { x: DPAD_AT.x + 40, y: DPAD_AT.y });
        touch('touchmove', 1, { x: DPAD_AT.x + 45, y: DPAD_AT.y });
        assert.equal(buzzes.length, 1);
        touch('touchmove', 1, { x: DPAD_AT.x + 30, y: DPAD_AT.y + 30 }); // adds down
        assert.equal(buzzes.length, 2);
        touch('touchmove', 1, { x: DPAD_AT.x, y: DPAD_AT.y + 40 }); // only down is left
        assert.equal(buzzes.length, 2);
    });

    it('presses buttons in browsers that cannot vibrate', () => {
        delete navigator.vibrate;
        const { manager, press } = createTouchSetup({ vibrateOnPress: true });
        press();
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('waits until the browser allows it', () => {
        // Chrome refuses, and complains in the console, before the first tap ends
        navigator.userActivation = { hasBeenActive: false };
        const { press, release } = createTouchSetup({ vibrateOnPress: true });
        press();
        release();
        assert.deepEqual(buzzes, []);
        navigator.userActivation.hasBeenActive = true;
        press();
        assert.equal(buzzes.length, 1);
    });
});
