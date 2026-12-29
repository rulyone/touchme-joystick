import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createManager, createRenderer, createGamepadSetup } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections
globalThis.requestAnimationFrame = () => {};

const SIZE = 400;

function createCanvas() {
    const canvas = new EventTarget();
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    return Object.assign(canvas, {
        width: SIZE,
        height: SIZE,
        getContext: () => context,
        getBoundingClientRect: () => ({ left: 0, top: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE })
    });
}

// Each setup puts the stick in the middle of a 400x400 screen
const SETUPS = {
    Canvas2DRenderer: () => {
        const canvas = createCanvas();
        return { canvas, renderer: new Canvas2DRenderer(canvas), position: { x: 200, y: 200 } };
    },
    CompositeCanvasRenderer: () => {
        const canvas = createCanvas();
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return { canvas, renderer, position: { x: 200, y: 200 } };
    },
    ThreeJSRenderer: () => {
        const canvas = createCanvas();
        const camera = new THREE.OrthographicCamera(-200, 200, 200, -200, 0.1, 1000);
        camera.position.z = 100;
        camera.updateMatrixWorld();
        const renderer = new ThreeJSRenderer(new THREE.Scene(), camera, { domElement: canvas });
        return { canvas, renderer, position: { x: 0, y: 0 } };
    }
};

// Screen offsets, y grows downwards
const DIRECTIONS = {
    up: { screen: [0, -50], stick: { x: 0, y: 1 } },
    down: { screen: [0, 50], stick: { x: 0, y: -1 } },
    left: { screen: [-50, 0], stick: { x: -1, y: 0 } },
    right: { screen: [50, 0], stick: { x: 1, y: 0 } }
};

for (const [name, createSetup] of Object.entries(SETUPS)) {
    describe(`stick direction with ${name}`, () => {
        function setup() {
            const { canvas, renderer, position } = createSetup();
            const manager = createManager();
            const joystick = manager.createOnScreenDevice({ renderer })
                .createJoystick({ id: 'stick', position, size: 60 });
            const touch = (type, [dx, dy]) => {
                const event = new Event(type, { cancelable: true });
                event.changedTouches = [{ identifier: 1, clientX: 200 + dx, clientY: 200 + dy }];
                canvas.dispatchEvent(event);
            };
            // Knob offset from the centre as seen on screen, y grows downwards
            const knobOnScreen = () => {
                const { x, y } = joystick.knobVisual.position;
                const down = name === 'ThreeJSRenderer' ? -1 : 1;
                return [Math.sign(x - joystick.position.x), Math.sign(y - joystick.position.y) * down + 0];
            };
            return { manager, joystick, touch, knobOnScreen };
        }

        for (const [direction, { screen, stick }] of Object.entries(DIRECTIONS)) {
            it(`reads ${direction} as ${stick.x},${stick.y} and draws the knob there`, () => {
                const { manager, touch, knobOnScreen } = setup();
                touch('touchstart', screen);
                const start = manager.getStick('LEFT');
                assert.deepEqual([Math.sign(start.x), Math.sign(start.y)], [stick.x, stick.y]);
                touch('touchmove', screen);
                assert.deepEqual(manager.getStick('LEFT'), stick);
                assert.deepEqual(knobOnScreen(), screen.map(Math.sign));
                manager.update();
                assert.deepEqual(knobOnScreen(), screen.map(Math.sign));
            });
        }

        it('keeps the knob on the same side when the control moves', () => {
            const { joystick, touch, knobOnScreen } = setup();
            touch('touchstart', [0, 0]);
            touch('touchmove', DIRECTIONS.up.screen);
            joystick.position = { x: joystick.position.x + 30, y: joystick.position.y + 30 };
            assert.deepEqual(knobOnScreen(), [0, -1]);
        });

        it('can mirror a physical stick', () => {
            const { joystick, knobOnScreen } = setup();
            joystick.inputManager = {
                getStick: () => ({ x: 0, y: 1 }),
                getStickForPlayer: () => ({ x: 0, y: 1 })
            };
            for (const mode of ['all-inputs', 'player-device']) {
                joystick.updateVisualState(mode);
                assert.deepEqual(knobOnScreen(), [0, -1], mode);
            }
        });
    });
}

it('reads up on a gamepad as 1', () => {
    const { manager } = createGamepadSetup({ axes: [0, -1, 0, 0] }); // browsers report up as -1
    manager.update();
    assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 1 });
});

it('treats custom renderers as y-up unless they say otherwise', () => {
    const readUpperTouch = (options) => {
        const renderer = Object.assign(createRenderer(), options);
        const manager = createManager();
        manager.createOnScreenDevice({ renderer })
            .createJoystick({ id: 'stick', position: { x: 0, y: 0 }, size: 60 });
        const event = new Event('touchstart', { cancelable: true });
        event.changedTouches = [{ identifier: 1, clientX: 0, clientY: 30 }]; // world y = 30
        renderer.canvas.dispatchEvent(event);
        return Math.sign(manager.getStick('LEFT').y);
    };
    assert.equal(readUpperTouch({}), 1);
    assert.equal(readUpperTouch({ yDown: true }), -1);
});
