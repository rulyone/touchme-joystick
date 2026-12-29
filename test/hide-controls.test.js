import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager, createTouchSetup, pads, BUTTON_AT, STICK_AT } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';
import { ThreeJSRenderer3D } from '../src/input/renderers/ThreeJSRenderer3D.js';

globalThis.requestAnimationFrame = () => {};

const FREE = { x: 200, y: 200 }; // nothing there

const RENDERERS = {
    Canvas2DRenderer: () => new Canvas2DRenderer(createCanvas()),
    ThreeJSRenderer: () => new ThreeJSRenderer(new THREE.Scene(), new THREE.OrthographicCamera(), { domElement: createCanvas() }),
    ThreeJSRenderer3D: () => new ThreeJSRenderer3D(new THREE.Scene(), new THREE.OrthographicCamera(), { domElement: createCanvas() })
};

for (const [name, create] of Object.entries(RENDERERS)) {
    it(`draws only the visible controls with ${name}`, () => {
        const renderer = create();
        const device = createManager().createOnScreenDevice({ renderer });
        const drawn = () => (renderer.visuals ? [...renderer.visuals.values()] : renderer.scene.children)
            .filter((visual) => visual.visible !== false).length;
        const position = { x: 100, y: 100 };
        const button = device.createButton({ id: 'button', position, size: 30, label: '' });
        device.createJoystick({ id: 'stick', position, size: 60 });
        device.createDPad({ id: 'dpad', position, size: 60 });
        assert.equal(drawn(), 1 + 2 + 4);
        button.visible = false;
        assert.equal(drawn(), 2 + 4);
        device.visible = false;
        assert.equal(drawn(), 0);
        device.createButton({ id: 'late', position, size: 30, label: '' });
        assert.equal(drawn(), 0);
        device.visible = true;
        assert.equal(drawn(), 1 + 2 + 4); // button is still hidden
        button.visible = true;
        device.createButton({ id: 'hidden', position, size: 30, label: '', visible: false });
        assert.equal(drawn(), 1 + 1 + 2 + 4);
    });
}

describe('visible', () => {
    it('is true by default', () => {
        const { device } = createTouchSetup();
        assert.equal(device.visible, true);
        assert.equal(device.controls.get('a').visible, true);
    });

    it('does not let players press hidden controls', () => {
        for (const hide of [
            ({ device }) => { device.visible = false; },
            ({ device }) => { for (const control of device.controls.values()) control.visible = false; }
        ]) {
            const setup = createTouchSetup();
            const { manager, touch } = setup;
            hide(setup);
            touch('touchstart', 1, BUTTON_AT);
            touch('touchstart', 2, { x: STICK_AT.x + 30, y: STICK_AT.y });
            touch('touchstart', 3, FREE);
            touch('touchmove', 3, BUTTON_AT);
            touch('touchmove', 2, { x: STICK_AT.x + 40, y: STICK_AT.y });
            manager.update();
            assert.equal(manager.isButtonPressed('A'), false);
            assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
        }
    });

    it('releases what is held when it hides', () => {
        for (const hide of [
            ({ device }) => { device.visible = false; },
            ({ device }) => { for (const control of device.controls.values()) control.visible = false; }
        ]) {
            const setup = createTouchSetup();
            const { manager, touch, events } = setup;
            touch('touchstart', 1, BUTTON_AT);
            touch('touchstart', 2, STICK_AT);
            touch('touchmove', 2, { x: STICK_AT.x + 40, y: STICK_AT.y });
            manager.update();
            assert.ok(manager.getStick('LEFT').x > 0);
            hide(setup);
            manager.update();
            assert.deepEqual(events.map(({ type }) => type), ['buttondown', 'buttonup', 'buttonpress']);
            assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
            touch('touchmove', 2, { x: STICK_AT.x + 50, y: STICK_AT.y });
            manager.update();
            assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
            touch('touchend', 1, BUTTON_AT);
            touch('touchend', 2, STICK_AT);
        }
    });

    it('leaves the other controls alone', () => {
        const { manager, device, touch } = createTouchSetup();
        touch('touchstart', 1, BUTTON_AT);
        device.controls.get('stick').visible = false;
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('works again once they are back', () => {
        const { manager, device, press } = createTouchSetup();
        device.visible = false;
        device.visible = true;
        press();
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('keeps hideUntilTouched joysticks hidden until they are touched', () => {
        const { device, renderer, touch } = createTouchSetup();
        const stick = device.createJoystick({ id: 'floating', position: { x: 80, y: 320 }, size: 50, floating: true, hideUntilTouched: true });
        const isDrawn = () => stick.baseVisual.visible !== false && stick.knobVisual.visible !== false;
        renderer.updateVisual(stick.baseVisual, { visible: false }); // the renderer of the tests ignores it on creation
        device.visible = false;
        device.visible = true;
        assert.equal(isDrawn(), false);
        touch('touchstart', 1, { x: 80, y: 320 });
        assert.equal(isDrawn(), true);
        device.visible = false;
        assert.equal(isDrawn(), false);
    });
});

describe('autoHide', () => {
    const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));
    const connectPad = (manager, index = 0) => {
        const pad = { index, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
        pads[index] = pad;
        window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
        manager.update();
        return pad;
    };
    const setup = (options = { autoHide: true }) => {
        const all = createTouchSetup(options);
        const { manager, device } = all;
        manager._logConnections = false;
        manager.unassignDevice(device.id); // like in a game for a single player
        const keyboard = manager.createKeyboardDevice();
        const typeKey = (code = 'Space') => {
            key('keydown', code);
            manager.update();
            key('keyup', code);
            manager.update();
        };
        return { ...all, keyboard, typeKey };
    };

    it('is off by default', () => {
        const { device, typeKey } = setup({});
        typeKey();
        assert.equal(device.visible, true);
    });

    it('hides the controls when the player uses the keyboard', () => {
        for (const code of ['Space', 'KeyW']) {
            const { device, typeKey } = setup();
            assert.equal(device.visible, true);
            typeKey(code);
            assert.equal(device.visible, false);
        }
    });

    it('hides the controls when the player uses a gamepad, not when it connects or drifts', () => {
        for (const use of [(pad) => { pad.buttons[0].pressed = true; }, (pad) => { pad.axes[0] = 0.8; }]) {
            const { manager, device } = setup();
            const pad = connectPad(manager);
            pad.axes[0] = 0.2;
            manager.update();
            assert.equal(device.visible, true);
            use(pad);
            manager.update();
            assert.equal(device.visible, false);
        }
    });

    it('brings them back with a touch, that does not press what it could not see', () => {
        const { manager, device, touch, press, typeKey } = setup();
        typeKey();
        press();
        touch('touchmove', 1, { x: BUTTON_AT.x + 3, y: BUTTON_AT.y });
        manager.update();
        assert.equal(device.visible, true);
        assert.equal(manager.isButtonPressed('A'), false);
        touch('touchend', 1, BUTTON_AT);
        press();
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('stays hidden for clicks, players use the mouse along with the keyboard', () => {
        const { device, canvas, mouse, typeKey } = setup();
        typeKey();
        mouse(canvas, 'mousedown', FREE);
        mouse(document, 'mouseup', FREE);
        assert.equal(device.visible, false);
    });

    it('does not hide them while a finger is on the screen', () => {
        const { manager, device, press, release, typeKey } = setup();
        press();
        typeKey();
        assert.equal(device.visible, true);
        release();
        manager.update();
        typeKey();
        assert.equal(device.visible, false);
    });

    it('comes back for good if a gamepad is only held still', () => {
        const { manager, device, touch } = setup();
        const pad = connectPad(manager);
        pad.axes[2] = -1; // like the triggers of some gamepads
        manager.update();
        touch('touchstart', 1, FREE);
        touch('touchend', 1, FREE);
        manager.update();
        manager.update();
        assert.equal(device.visible, true);
    });

    it('brings them back when the gamepad disconnects', () => {
        for (const vanish of [
            (pad) => window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: pad })),
            () => {} // without an event
        ]) {
            const { manager, device } = setup();
            const pad = connectPad(manager);
            pad.buttons[0].pressed = true;
            manager.update();
            assert.equal(device.visible, false);
            pads.length = 0;
            vanish(pad);
            manager.update();
            assert.equal(device.visible, true);
        }
    });

    it('only cares about the devices of its player', () => {
        const { manager, device, keyboard, typeKey } = setup();
        manager.assignDeviceToPlayer(device.id, 0);
        manager.assignDeviceToPlayer(keyboard.id, 1);
        typeKey();
        assert.equal(device.visible, true);
        manager.assignDeviceToPlayer(keyboard.id, 0);
        typeKey();
        assert.equal(device.visible, false);
    });

    it('does not count other touch controls', () => {
        const { manager, device, press } = setup();
        const other = createTouchSetup().renderer;
        const second = manager.createOnScreenDevice({ renderer: other, autoHide: true });
        press();
        manager.update();
        assert.equal(device.visible, true);
        assert.equal(second.visible, true);
    });

    it('does not show controls that the game hid', () => {
        const { device, touch, typeKey } = setup();
        device.visible = false;
        typeKey();
        touch('touchstart', 1, FREE);
        touch('touchend', 1, FREE);
        assert.equal(device.visible, false);
        typeKey();
        device.visible = true;
        assert.equal(device.visible, true);
    });
});
