import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager, createRenderer } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';

globalThis.requestAnimationFrame = () => {};

const HOME = { x: 80, y: 320 };

function createTouch(canvas) {
    return (type, id, x, y) => {
        const event = new Event(type, { cancelable: true });
        event.changedTouches = [{ identifier: id, clientX: x, clientY: y }];
        canvas.dispatchEvent(event);
    };
}

// 400x400 canvas, screen and world coordinates match
function setup(options) {
    const renderer = createRenderer();
    const uiTouches = [];
    renderer.setUITouchActive = (active) => uiTouches.push(active);
    const manager = createManager();
    const device = manager.createOnScreenDevice({ renderer });
    const stick = device.createJoystick({ id: 'stick', position: HOME, size: 60, floating: true, ...options });
    const at = ({ x, y }) => [x, y];
    return {
        manager,
        device,
        stick,
        uiTouches,
        touch: createTouch(renderer.canvas),
        ring: () => at(stick.baseVisual.position),
        knob: () => at(stick.knobVisual.position)
    };
}

describe('floating joystick', () => {
    it('comes to the finger, follows it, and goes back when it lifts', () => {
        const { manager, touch, ring, knob } = setup();
        assert.deepEqual(ring(), [80, 320]);

        touch('touchstart', 1, 150, 100);
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
        assert.deepEqual(ring(), [150, 100]);
        assert.deepEqual(knob(), [150, 100]);

        touch('touchmove', 1, 192, 100);
        manager.update();
        assert.deepEqual(manager.getStick('LEFT'), { x: 1, y: 0 });
        assert.deepEqual(ring(), [150, 100]);
        assert.deepEqual(knob(), [192, 100]);

        touch('touchend', 1, 192, 100);
        manager.update();
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
        assert.deepEqual(ring(), [80, 320]);
        assert.deepEqual(knob(), [80, 320]);
    });

    it('keeps following a finger that leaves the area', () => {
        const { manager, touch } = setup();
        touch('touchstart', 1, 190, 200);
        touch('touchmove', 1, 390, 200);
        assert.equal(manager.getStick('LEFT').x, 1);
        touch('touchmove', 1, 10, 200);
        assert.equal(manager.getStick('LEFT').x, -1);
    });

    const grabs = (options, x, y) => {
        const { stick, touch } = setup(options);
        touch('touchstart', 1, x, y);
        return stick.touchId !== null;
    };

    it('uses the left half for the left stick and the right half for the right stick', () => {
        assert.equal(grabs({}, 5, 5), true);
        assert.equal(grabs({}, 195, 395), true);
        assert.equal(grabs({}, 205, 200), false);

        const right = { axisX: 2, axisY: 3 };
        assert.equal(grabs(right, 195, 200), false);
        assert.equal(grabs(right, 205, 200), true);
    });

    it('accepts another area, sides left out keep their default', () => {
        const area = { right: 1, top: 0.5 };
        assert.equal(grabs({ area }, 390, 210), true);
        assert.equal(grabs({ area }, 5, 210), true);
        assert.equal(grabs({ area }, 5, 190), false);
    });

    it('does not change joysticks that are not floating', () => {
        const fixed = { floating: undefined };
        assert.equal(grabs(fixed, 150, 100), false);
        assert.equal(grabs(fixed, HOME.x, HOME.y), true);
    });

    it('lets buttons inside the area go first', () => {
        const { manager, device, stick, touch, ring } = setup();
        device.createButton({ id: 'a', position: { x: 150, y: 100 }, size: 30, buttonIndex: 0 });
        touch('touchstart', 1, 150, 100);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
        assert.equal(stick.touchId, null);
        assert.deepEqual(ring(), [80, 320]);

        touch('touchstart', 2, 60, 200);
        assert.equal(stick.touchId, 2);
    });

    it('does not press the buttons its thumb slides over', () => {
        const { manager, device, touch } = setup();
        device.createButton({ id: 'a', position: { x: 150, y: 100 }, size: 30, buttonIndex: 0 });
        touch('touchstart', 1, 150, 200);
        touch('touchmove', 1, 150, 100);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
        assert.equal(manager.getStick('LEFT').y, -1); // y grows upwards in this renderer
    });

    it('stays with its finger when another one lands in the area', () => {
        const { manager, touch, ring } = setup();
        touch('touchstart', 1, 150, 100);
        touch('touchmove', 1, 192, 100);
        touch('touchstart', 2, 50, 300);
        touch('touchend', 2, 50, 300);
        assert.deepEqual(ring(), [150, 100]);
        assert.equal(manager.getStick('LEFT').x, 1);
    });

    it('two sticks can be used at once', () => {
        const { manager, device, touch } = setup();
        device.createJoystick({ id: 'aim', position: { x: 320, y: 320 }, size: 60, floating: true, axisX: 2, axisY: 3 });
        touch('touchstart', 1, 100, 100);
        touch('touchstart', 2, 300, 100);
        touch('touchmove', 1, 142, 100);
        touch('touchmove', 2, 258, 100);
        assert.equal(manager.getStick('LEFT').x, 1);
        assert.equal(manager.getStick('RIGHT').x, -1);
    });

    it('can get a new resting position while held', () => {
        const { stick, touch, ring, knob } = setup();
        touch('touchstart', 1, 150, 100);
        touch('touchmove', 1, 192, 100);
        stick.position = { x: 60, y: 200 };
        assert.deepEqual(ring(), [150, 100]);
        assert.deepEqual(knob(), [192, 100]);
        touch('touchend', 1, 192, 100);
        assert.deepEqual(ring(), [60, 200]);
        assert.deepEqual(knob(), [60, 200]);
    });

    it('counts as a touched control', () => {
        const { touch, uiTouches } = setup();
        touch('touchstart', 1, 150, 100);
        touch('touchend', 1, 150, 100);
        assert.deepEqual(uiTouches, [true, false]);
    });
});

describe('floating joystick with each renderer', () => {
    it('Canvas2DRenderer, with a canvas that is scaled and not at the page origin', () => {
        const canvas = createCanvas({ left: 50, top: 30 });
        canvas.width = canvas.height = 800; // 2 canvas pixels per screen pixel
        const manager = createManager();
        const stick = manager.createOnScreenDevice({ renderer: new Canvas2DRenderer(canvas) })
            .createJoystick({ id: 'stick', position: { x: 160, y: 640 }, size: 120, floating: true });
        const touch = createTouch(canvas);
        touch('touchstart', 1, 50 + 100, 30 + 150);
        assert.deepEqual([stick.baseVisual.position.x, stick.baseVisual.position.y], [200, 300]);
        touch('touchmove', 1, 50 + 100, 30 + 100);
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 1 });
    });

    it('CompositeCanvasRenderer, only on the canvas of the stick', () => {
        const [canvas1, canvas2] = [createCanvas(), createCanvas({ top: 500 })];
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('one', canvas1);
        renderer.addCanvas('two', canvas2);
        renderer.setActiveCanvas('two');
        const stick = createManager().createOnScreenDevice({ renderer })
            .createJoystick({ id: 'stick', position: HOME, size: 60, floating: true });
        createTouch(canvas1)('touchstart', 1, 100, 100);
        assert.equal(stick.touchId, null);
        createTouch(canvas2)('touchstart', 2, 100, 600);
        assert.equal(stick.touchId, 2);
        assert.deepEqual([stick.baseVisual.position.x, stick.baseVisual.position.y], [100, 100]);
    });

    it('ThreeJSRenderer, with a tilted camera', () => {
        const canvas = createCanvas();
        const camera = new THREE.OrthographicCamera(-200, 200, 200, -200, 0.1, 1000);
        camera.position.set(0, -100, 200);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        const renderer = new ThreeJSRenderer(new THREE.Scene(), camera, { domElement: canvas });
        const manager = createManager();
        const stick = manager.createOnScreenDevice({ renderer })
            .createJoystick({ id: 'stick', position: { x: -120, y: -100, z: 0 }, size: 60, floating: true });
        const touch = createTouch(canvas);
        touch('touchstart', 1, 100, 150);
        // The ring is drawn under the finger
        const ndc = stick.baseVisual.position.clone().project(camera);
        assert.ok(Math.hypot((ndc.x + 1) * 200 - 100, (1 - ndc.y) * 200 - 150) < 1e-6);
        touch('touchmove', 1, 100, 60);
        assert.ok(Math.abs(manager.getStick('LEFT').x) < 1e-6);
        assert.equal(manager.getStick('LEFT').y, 1);
        touch('touchend', 1, 100, 60);
        assert.deepEqual(stick.baseVisual.position.toArray(), [-120, -100, 0]);
    });
});
