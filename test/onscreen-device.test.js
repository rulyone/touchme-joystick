import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
    BUTTON_AT, STICK_AT,
    createManager, createRenderer, createTouchSetup, createGamepadSetup
} from './helpers/env.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections

const STICK_RIGHT = { x: STICK_AT.x + 50, y: STICK_AT.y };

it('gives every on-screen device its own id', () => {
    const manager = createManager();
    const devices = Array.from({ length: 5 }, () =>
        manager.createOnScreenDevice({ renderer: createRenderer() }));
    assert.equal(new Set(devices.map((d) => d.id)).size, 5);
    assert.equal(manager.devices.size, 5);
});

describe('several fingers on one control', () => {
    it('keeps a button pressed until the last finger lifts', () => {
        const { manager, events, touch } = createTouchSetup();
        const pressed = () => {
            manager.update();
            return manager.isButtonPressed('A');
        };
        touch('touchstart', 1, BUTTON_AT);
        assert.equal(pressed(), true);
        touch('touchstart', 2, BUTTON_AT);
        assert.equal(pressed(), true);
        touch('touchend', 2, BUTTON_AT);
        assert.equal(pressed(), true);
        touch('touchend', 1, BUTTON_AT);
        assert.equal(pressed(), false);
        assert.deepEqual(events.map((e) => e.type), ['buttondown', 'buttonup', 'buttonpress']);
    });

    it('keeps a button pressed when the first finger lifts before the second', () => {
        const { manager, touch } = createTouchSetup();
        touch('touchstart', 1, BUTTON_AT);
        touch('touchstart', 2, BUTTON_AT);
        touch('touchend', 1, BUTTON_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
        touch('touchend', 2, BUTTON_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
    });

    it('keeps a button pressed when a second finger slides across it', () => {
        const { manager, touch } = createTouchSetup();
        const away = { x: 100, y: 300 };
        touch('touchstart', 1, BUTTON_AT);
        manager.update();
        touch('touchstart', 2, away);
        touch('touchmove', 2, BUTTON_AT);
        touch('touchmove', 2, away);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('leaves a joystick with the finger that grabbed it', () => {
        const { manager, touch } = createTouchSetup();
        touch('touchstart', 1, STICK_AT);
        touch('touchmove', 1, STICK_RIGHT);
        assert.equal(manager.getStick('LEFT').x, 1);

        touch('touchstart', 2, STICK_AT);
        assert.equal(manager.getStick('LEFT').x, 1);
        touch('touchend', 2, STICK_AT);
        assert.equal(manager.getStick('LEFT').x, 1);

        touch('touchend', 1, STICK_RIGHT);
        assert.equal(manager.getStick('LEFT').x, 0);
        touch('touchstart', 2, STICK_RIGHT);
        assert.ok(manager.getStick('LEFT').x > 0);
    });
});

describe('buttons beyond the standard gamepad', () => {
    for (const index of [17, 40]) {
        it(`work with index ${index}`, () => {
            const { manager, device, events, touch } = createTouchSetup();
            const at = { x: 100, y: 300 };
            device.createButton({ id: 'extra', position: at, size: 30, buttonIndex: index });
            assert.equal(manager.isButtonPressed(index), false);

            touch('touchstart', 1, at);
            manager.update();
            assert.equal(manager.isButtonJustPressed(index), true);
            assert.equal(manager.isButtonPressedForPlayer(index, 0), true);
            touch('touchend', 1, at);
            manager.update();
            assert.equal(manager.isButtonPressed(index), false);
            assert.deepEqual(events.map(({ type, button }) => [type, button]),
                [['buttondown', index], ['buttonup', index], ['buttonpress', index]]);
        });
    }
});

describe('sliding a finger over a button', () => {
    const NOWHERE = { x: 100, y: 300 };
    const slide = (options, from) => {
        const setup = createTouchSetup(options);
        setup.touch('touchstart', 1, from);
        setup.touch('touchmove', 1, BUTTON_AT);
        setup.manager.update();
        return setup;
    };

    it('does not press it with the thumb that holds a joystick', () => {
        const { manager, events, touch } = slide({}, STICK_AT);
        assert.equal(manager.isButtonPressed('A'), false);
        assert.equal(manager.getStick('LEFT').x, -1); // the stick still follows the thumb

        touch('touchend', 1, BUTTON_AT);
        manager.update();
        assert.deepEqual(events, []);
    });

    it('does not press it with the mouse that holds a joystick', () => {
        const { manager, canvas, mouse } = createTouchSetup();
        mouse(canvas, 'mousedown', STICK_AT);
        mouse(document, 'mousemove', BUTTON_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
    });

    it('presses it with stickPressesButtons', () => {
        const { manager, touch } = slide({ stickPressesButtons: true }, STICK_AT);
        assert.equal(manager.isButtonPressed('A'), true);
        assert.equal(manager.getStick('LEFT').x, -1);

        touch('touchmove', 1, STICK_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
    });

    it('presses it when the finger comes from an empty spot', () => {
        assert.equal(slide({}, NOWHERE).manager.isButtonPressed('A'), true);
    });

    it('presses it when the finger comes from another button', () => {
        const { manager, device, touch } = createTouchSetup();
        device.createButton({ id: 'b', position: NOWHERE, size: 30, buttonIndex: 1 });
        touch('touchstart', 1, NOWHERE);
        manager.update();
        touch('touchmove', 1, BUTTON_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
        assert.equal(manager.isButtonPressed('B'), false);
    });

    it('presses it with a second finger while the first holds the joystick', () => {
        const { manager, touch } = createTouchSetup();
        touch('touchstart', 1, STICK_AT);
        touch('touchstart', 2, STICK_AT); // lands on the stick too, but doesn't hold it
        touch('touchmove', 2, BUTTON_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });
});

describe('touches whose end event never arrived', () => {
    it('frees the control when that finger is no longer on screen', () => {
        const { manager, touch } = createTouchSetup();
        touch('touchstart', 1, STICK_RIGHT, [1]);
        touch('touchstart', 2, BUTTON_AT, [2]);
        assert.equal(manager.getStick('LEFT').x, 0);

        touch('touchstart', 3, STICK_RIGHT, [2, 3]);
        assert.ok(manager.getStick('LEFT').x > 0);
    });

    it('frees the control when the browser reuses the identifier', () => {
        const { manager, device, touch } = createTouchSetup();
        touch('touchstart', 1, BUTTON_AT);
        manager.update();
        touch('touchstart', 1, STICK_AT);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
        assert.equal(device.activeTouches.size, 1);
    });

    it('does not mistake a held mouse for a lost touch', () => {
        const { manager, canvas, mouse, touch } = createTouchSetup();
        mouse(canvas, 'mousedown', BUTTON_AT);
        touch('touchstart', 1, STICK_AT, [1]);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });
});

describe('removeDevice()', () => {
    it('stops listening to the canvas and removes the controls', () => {
        const { manager, device, renderer, canvas, mouse, touch } = createTouchSetup();
        assert.equal(touch('touchstart', 1, BUTTON_AT).defaultPrevented, true);
        assert.equal(renderer.visuals.size, 3);

        manager.removeDevice(device.id);
        for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
            assert.equal(touch(type, 2, BUTTON_AT).defaultPrevented, false, type);
        }
        assert.equal(mouse(canvas, 'mousedown', BUTTON_AT).defaultPrevented, false);
        assert.equal(renderer.visuals.size, 0);
        assert.equal(device.connected, false);
        assert.equal(device.activeTouches.size, 0);
    });

    it('stops listening to the document when removed during a mouse drag', () => {
        const { manager, device, canvas, mouse } = createTouchSetup();
        mouse(canvas, 'mousedown', STICK_AT);
        manager.removeDevice(device.id);
        assert.equal(mouse(document, 'mousemove', STICK_RIGHT).defaultPrevented, false);
        assert.equal(mouse(document, 'mouseup', STICK_RIGHT).defaultPrevented, false);
    });

    it('frees every player slot the device had', () => {
        const { manager, device } = createTouchSetup();
        manager.assignDeviceToPlayer(device.id, 2);
        const unassigned = [];
        manager.on('playerdeviceunassigned', (e) => unassigned.push([e.device, e.playerIndex]));

        manager.removeDevice(device.id);
        assert.equal(manager.getPlayerDevice(0), undefined);
        assert.equal(manager.getPlayerDevice(2), undefined);
        assert.deepEqual(unassigned, [[device, 0], [device, 2]]);
    });

    it('works for gamepads, and ignores unknown ids', () => {
        const { manager } = createGamepadSetup();
        manager.removeDevice('nope');
        const [gamepad] = manager.getGamepads();
        manager.removeDevice(gamepad.id);
        assert.equal(gamepad.connected, false);
        assert.equal(manager.devices.size, 0);
        assert.equal(manager.playerDevices.size, 0);
    });
});
