import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager, createTouchSetup, BUTTON_AT, STICK_AT } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';
import { ThreeJSRenderer3D } from '../src/input/renderers/ThreeJSRenderer3D.js';

globalThis.requestAnimationFrame = () => {};

const AT = { x: 200, y: 200 }; // the middle, on screen and in every world here
const SIZE = 60;
const NAMES = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

function three(Renderer) {
    return (canvas) => {
        const camera = new THREE.OrthographicCamera(0, 400, 400, 0, 0.1, 1000);
        camera.position.z = 100;
        camera.updateMatrixWorld();
        return new Renderer(new THREE.Scene(), camera, { domElement: canvas });
    };
}

const RENDERERS = {
    Canvas2DRenderer: (canvas) => new Canvas2DRenderer(canvas),
    CompositeCanvasRenderer: (canvas) => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return renderer;
    },
    ThreeJSRenderer: three(ThreeJSRenderer),
    ThreeJSRenderer3D: three(ThreeJSRenderer3D)
};

function setup(options, create = RENDERERS.Canvas2DRenderer) {
    const canvas = createCanvas();
    const renderer = create(canvas);
    const manager = createManager();
    const device = manager.createOnScreenDevice({ renderer });
    const dpad = device.createDPad({ id: 'dpad', position: AT, size: SIZE, ...options });
    // dx to the right and dy up, from the center
    const touch = (type, dx = 0, dy = 0, id = 1) => {
        const event = new Event(type, { cancelable: true });
        event.changedTouches = [{ identifier: id, clientX: AT.x + dx, clientY: AT.y - dy }];
        canvas.dispatchEvent(event);
        manager.update();
    };
    const pressed = () => NAMES.filter((name) => manager.isButtonPressed(`DPAD_${name}`)).join('+');
    return { canvas, renderer, manager, device, dpad, touch, pressed };
}

for (const [name, create] of Object.entries(RENDERERS)) {
    describe(`D-pad with ${name}`, () => {
        it('presses the direction of the thumb', () => {
            for (const [dx, dy, expected] of [
                [0, 40, 'UP'], [0, -40, 'DOWN'], [-40, 0, 'LEFT'], [40, 0, 'RIGHT'],
                [30, 30, 'UP+RIGHT'], [-30, 30, 'UP+LEFT'], [30, -30, 'DOWN+RIGHT'], [-30, -30, 'DOWN+LEFT']
            ]) {
                const { touch, pressed } = setup({}, create);
                touch('touchstart', dx, dy);
                assert.equal(pressed(), expected);
                touch('touchend');
                assert.equal(pressed(), '');
            }
        });

        it('shows the pressed directions, and has its parts removed', () => {
            const { renderer, device, dpad, touch } = setup({ color: '#112233', activeColor: '#ffffff' }, create);
            const colors = () => Object.fromEntries(Object.entries(dpad.arms).map(([direction, { material, color }]) =>
                [direction, material ? '#' + material.color.getHexString() : color]));
            const idle = { up: '#112233', down: '#112233', left: '#112233', right: '#112233' };
            assert.deepEqual(colors(), idle);
            touch('touchstart', 30, 30);
            assert.deepEqual(colors(), { ...idle, up: '#ffffff', right: '#ffffff' });
            touch('touchend');
            assert.deepEqual(colors(), idle);

            const parts = () => renderer.visuals?.size ?? renderer.scene.children.length;
            assert.equal(parts(), 4);
            device.removeControl('dpad');
            assert.equal(parts(), 0);
        });

        it('can be moved and resized', () => {
            const { dpad, touch, pressed } = setup({}, create);
            dpad.position = { x: 300, y: 200 };
            dpad.size = 30;
            touch('touchstart', 0, 40); // where it was
            assert.equal(pressed(), '');
            touch('touchend');
            touch('touchstart', 100, 25);
            assert.equal(pressed(), 'UP');
        });
    });
}

describe('D-pad', () => {
    it('changes direction without lifting the thumb', () => {
        const { manager, touch, pressed } = setup();
        const events = [];
        for (const type of ['buttondown', 'buttonup']) manager.on(type, ({ button }) => events.push([type, button]));
        touch('touchstart', 0, 40);
        touch('touchmove', 30, 30);
        assert.equal(pressed(), 'UP+RIGHT');
        touch('touchmove', 40, 0);
        assert.equal(pressed(), 'RIGHT');
        touch('touchmove', 150, 10); // off the pad, still held
        assert.equal(pressed(), 'RIGHT');
        touch('touchend');
        assert.deepEqual(events, [['buttondown', 12], ['buttondown', 15], ['buttonup', 12], ['buttonup', 15]]);
    });

    it('presses nothing in its center', () => {
        const { touch, pressed } = setup();
        touch('touchstart', 5, 5);
        assert.equal(pressed(), '');
        touch('touchmove', 0, 20);
        assert.equal(pressed(), 'UP');
        touch('touchmove', 0, 0);
        assert.equal(pressed(), '');
    });

    it('gives diagonals the same space as the other directions', () => {
        const { touch, pressed } = setup();
        const counts = {};
        touch('touchstart', 40, 0);
        for (let angle = 0.5; angle < 360; angle++) {
            touch('touchmove', 40 * Math.cos(angle * Math.PI / 180), 40 * Math.sin(angle * Math.PI / 180));
            counts[pressed()] = (counts[pressed()] ?? 0) + 1;
        }
        assert.equal(Object.keys(counts).length, 8);
        for (const count of Object.values(counts)) assert.ok(count >= 44 && count <= 46, JSON.stringify(counts));
    });

    it('can go without diagonals', () => {
        const { touch, pressed } = setup({ diagonals: false });
        touch('touchstart', 30, 25);
        assert.equal(pressed(), 'RIGHT');
        touch('touchmove', 25, 30);
        assert.equal(pressed(), 'UP');
        touch('touchmove', -30, -29);
        assert.equal(pressed(), 'LEFT');
        for (let angle = 0; angle < 360; angle += 5) {
            touch('touchmove', 40 * Math.cos(angle * Math.PI / 180), 40 * Math.sin(angle * Math.PI / 180));
            assert.ok(NAMES.includes(pressed()), `${pressed()} at ${angle}`);
        }
    });

    it('belongs to the finger that grabbed it', () => {
        const { touch, pressed } = setup();
        touch('touchstart', 0, 40);
        touch('touchstart', 40, 0, 2);
        assert.equal(pressed(), 'UP');
        touch('touchend', 40, 0, 2);
        assert.equal(pressed(), 'UP');
        touch('touchend');
        touch('touchstart', 40, 0, 2);
        assert.equal(pressed(), 'RIGHT');
    });

    it('does not press the buttons its thumb slides over', () => {
        const slide = (options) => {
            const { manager, device, touch } = createTouchSetup(options);
            device.createDPad({ id: 'dpad', position: { x: 200, y: 300 }, size: 60 });
            touch('touchstart', 1, { x: 200, y: 340 });
            touch('touchmove', 1, BUTTON_AT);
            manager.update();
            const pressed = manager.isButtonPressed('A');
            touch('touchmove', 1, STICK_AT);
            assert.equal(manager.getStick('LEFT').x, 0);
            return pressed;
        };
        assert.equal(slide(), false);
        assert.equal(slide({ stickPressesButtons: true }), true);
    });

    it('goes before a floating joystick', () => {
        const { manager, device, touch, pressed } = setup();
        device.createJoystick({ id: 'stick', position: { x: 80, y: 80 }, size: 60, floating: true, area: { right: 1 } });
        touch('touchstart', 0, 40);
        assert.equal(pressed(), 'UP');
        touch('touchmove', 40, 0);
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
    });

    it('can share a direction with a button', () => {
        const { device, touch, pressed } = setup();
        device.createButton({ id: 'up', position: { x: 50, y: 50 }, size: 30, buttonIndex: 12, label: '' });
        touch('touchstart', 0, 40);
        touch('touchstart', -150, 150, 2);
        touch('touchend');
        assert.equal(pressed(), 'UP'); // the button still holds it
        touch('touchend', -150, 150, 2);
        assert.equal(pressed(), '');
    });

    it('is released when its device is removed', () => {
        const { manager, device, touch } = setup();
        const released = [];
        manager.on('buttonup', ({ button }) => released.push(button));
        touch('touchstart', 30, 30);
        manager.removeDevice(device.id);
        assert.deepEqual(released, [12, 15]);
    });

    it('can show the input of other devices', () => {
        const { manager, dpad } = setup({ color: '#112233', activeColor: '#ffffff' });
        const keyboard = manager.createKeyboardDevice({ keys: { ArrowUp: 'DPAD_UP' } });
        manager.assignDeviceToPlayer(keyboard.id, 1);
        window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'ArrowUp' }));
        manager.update();
        const shown = (...mode) => {
            dpad.updateVisualState(...mode);
            return dpad.arms.up.color === '#ffffff';
        };
        assert.deepEqual([shown(), shown('all-inputs'), shown('player-device', 1), shown('player-device', 0)],
            [false, true, true, false]);
    });

    it('sinks its pressed directions with ThreeJSRenderer3D', () => {
        const { dpad, touch } = setup({}, RENDERERS.ThreeJSRenderer3D);
        const depths = () => Object.values(dpad.arms).map(({ position }) => position.z);
        assert.deepEqual(depths(), [0, 0, 0, 0]);
        touch('touchstart', 0, 40);
        const [up, ...others] = depths();
        assert.ok(up < 0);
        assert.deepEqual(others, [0, 0, 0]);
        touch('touchend');
        assert.deepEqual(depths(), [0, 0, 0, 0]);
    });

    it('draws its arms where they are pressed', () => {
        const { dpad } = setup({}, RENDERERS.ThreeJSRenderer);
        const center = (mesh) => {
            const { x, y } = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
            return [Math.sign(Math.round(x - AT.x)), Math.sign(Math.round(y - AT.y))];
        };
        const { up, down, left, right } = dpad.arms;
        assert.deepEqual([up, down, left, right].map(center), [[0, 1], [0, -1], [-1, 0], [1, 0]]);
        const box = new THREE.Box3().setFromObject(up);
        assert.ok(Math.abs(box.max.y - (AT.y + SIZE)) < 1e-6);
    });
});
