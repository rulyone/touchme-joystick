import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, createManager } from './helpers/env.js';
import * as THREE from 'three';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';

globalThis.requestAnimationFrame = () => {};

const RADIUS = 60 * 0.7; // how far the knob goes
const HOME = { x: 80, y: 320 }; // on screen, in both renderers

const RENDERERS = {
    Canvas2DRenderer: (canvas) => ({ renderer: new Canvas2DRenderer(canvas), toWorld: (y) => y }),
    ThreeJSRenderer: (canvas) => {
        const camera = new THREE.OrthographicCamera(0, 400, 400, 0, 0.1, 1000);
        camera.position.z = 100;
        camera.updateMatrixWorld();
        return { renderer: new ThreeJSRenderer(new THREE.Scene(), camera, { domElement: canvas }), toWorld: (y) => 400 - y };
    }
};

for (const [name, create] of Object.entries(RENDERERS)) {
    describe(`followThumb with ${name}`, () => {
        const setup = (options) => {
            const canvas = createCanvas();
            const { renderer, toWorld } = create(canvas);
            const manager = createManager();
            const stick = manager.createOnScreenDevice({ renderer }).createJoystick({
                id: 'stick', position: { x: HOME.x, y: toWorld(HOME.y) }, size: 60, floating: true, followThumb: true, ...options
            });
            const touch = (type, x, y, id = 1) => {
                const event = new Event(type, { cancelable: true });
                event.changedTouches = [{ identifier: id, clientX: x, clientY: y }];
                canvas.dispatchEvent(event);
            };
            const onScreen = ({ position }) => [Math.round(position.x), Math.round(toWorld(position.y))];
            const value = () => {
                const { x, y } = manager.getStick('LEFT');
                return [+x.toFixed(3), +y.toFixed(3)];
            };
            return { stick, touch, value, ring: () => onScreen(stick.baseVisual), knob: () => onScreen(stick.knobVisual) };
        };

        it('stays where it is while the thumb is inside', () => {
            const { touch, ring } = setup();
            touch('touchstart', 100, 200);
            touch('touchmove', 100 + RADIUS - 1, 200);
            assert.deepEqual(ring(), [100, 200]);
        });

        it('is dragged along by the thumb, at full tilt', () => {
            const { touch, ring, knob, value } = setup();
            touch('touchstart', 100, 200);
            touch('touchmove', 200, 200);
            assert.deepEqual(ring(), [200 - RADIUS, 200]);
            assert.deepEqual(knob(), [200, 200]);
            assert.deepEqual(value(), [1, 0]);

            touch('touchmove', 200 - RADIUS, 50); // up from the new center
            assert.deepEqual(ring(), [200 - RADIUS, 50 + RADIUS]);
            assert.deepEqual(value(), [0, 1]);
        });

        it('turns around as soon as the thumb does', () => {
            const turn = (options) => {
                const { touch, value } = setup(options);
                touch('touchstart', 100, 200);
                touch('touchmove', 250, 200);
                touch('touchmove', 250 - 2 * RADIUS, 200);
                return value()[0];
            };
            assert.equal(turn(), -1);
            assert.equal(turn({ followThumb: false }), 1); // the thumb is still on the right of it
        });

        it('goes back when the thumb lifts, and starts from the next touch', () => {
            const { touch, ring, value } = setup();
            touch('touchstart', 100, 200);
            touch('touchmove', 250, 200);
            touch('touchend', 250, 200);
            assert.deepEqual(ring(), [HOME.x, HOME.y]);
            assert.deepEqual(value(), [0, 0]);
            touch('touchstart', 60, 100);
            assert.deepEqual(ring(), [60, 100]);
            assert.deepEqual(value(), [0, 0]);
        });

        it('works for joysticks that are not floating', () => {
            const { touch, ring, value } = setup({ floating: false });
            touch('touchstart', HOME.x, HOME.y);
            assert.deepEqual(ring(), [HOME.x, HOME.y]);
            touch('touchmove', HOME.x + 100, HOME.y);
            assert.deepEqual(ring(), [HOME.x + 100 - RADIUS, HOME.y]);
            assert.deepEqual(value(), [1, 0]);

            touch('touchstart', HOME.x, HOME.y, 2); // another finger where it was
            assert.deepEqual(ring(), [HOME.x + 100 - RADIUS, HOME.y]);
            touch('touchend', HOME.x + 100, HOME.y);
            assert.deepEqual(ring(), [HOME.x, HOME.y]);
        });

        it('is off by default', () => {
            const { stick, touch, ring } = setup({ followThumb: undefined });
            assert.equal(stick.followThumb, false);
            touch('touchstart', 100, 200);
            touch('touchmove', 300, 200);
            assert.deepEqual(ring(), [100, 200]);
        });
    });
}
