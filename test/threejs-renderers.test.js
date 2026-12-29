import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createManager } from './helpers/env.js';

const WIDTH = 800;
const HEIGHT = 400;

// Every file has to keep exporting ThreeJSRenderer, that is what existing code imports.
const RENDERERS = {};
for (const file of ['ThreeJSRenderer', 'ThreeJSRenderer3D', 'ThreeJSRenderer3DPerspective']) {
    RENDERERS[file] = (await import(`../src/input/renderers/${file}.js`)).ThreeJSRenderer;
}

function orthographic(...position) {
    const camera = new THREE.OrthographicCamera(-WIDTH / 2, WIDTH / 2, HEIGHT / 2, -HEIGHT / 2, 0.1, 1000);
    return place(camera, position);
}

function perspective(...position) {
    return place(new THREE.PerspectiveCamera(60, WIDTH / HEIGHT, 0.1, 1000), position);
}

function place(camera, position) {
    camera.position.set(...position);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return camera;
}

function setup(Renderer, camera) {
    const canvas = new EventTarget();
    canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: WIDTH, height: HEIGHT });
    const scene = new THREE.Scene();
    const renderer = new Renderer(scene, camera, { domElement: canvas });
    // Where a point of the controls plane is drawn on screen
    const toScreen = (x, y) => {
        const ndc = new THREE.Vector3(x, y, 0).project(camera);
        return { x: 10 + (ndc.x + 1) / 2 * WIDTH, y: 20 + (1 - ndc.y) / 2 * HEIGHT };
    };
    return { canvas, scene, renderer, toScreen };
}

function assertClose(actual, expected, message) {
    assert.ok(actual, `${message}: no position`);
    assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-6,
        `${message}: expected ${expected.x},${expected.y} but got ${actual.x},${actual.y}`);
}

const CAMERAS = {
    'orthographic camera': () => orthographic(0, 0, 100),
    'tilted orthographic camera': () => orthographic(0, -100, 200),
    'zoomed, off-centre orthographic camera': () => {
        const camera = orthographic(0, 0, 100);
        camera.position.x = 50;
        camera.zoom = 2;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        return camera;
    },
    'perspective camera': () => perspective(0, 0, 300),
    'tilted perspective camera': () => perspective(13.7, -141.3, 217.9)
};

for (const [name, Renderer] of Object.entries(RENDERERS)) {
    describe(name, () => {
        for (const [cameraName, createCamera] of Object.entries(CAMERAS)) {
            it(`finds the touched point with a ${cameraName}`, () => {
                const { renderer, toScreen } = setup(Renderer, createCamera());
                for (let x = -150; x <= 150; x += 7) {
                    for (let y = -90; y <= 90; y += 7) {
                        const screen = toScreen(x, y);
                        assertClose(renderer.screenToWorld(screen.x, screen.y), { x, y }, `touch at ${x},${y}`);
                    }
                }
            });
        }

        it('returns null when a perspective touch misses the controls plane', () => {
            const camera = perspective(0, -300, 20);
            const { renderer } = setup(Renderer, camera);
            assert.equal(renderer.screenToWorld(10 + WIDTH / 2, 20), null); // above the horizon
        });

        it('follows a finger past the point where a tilted orthographic camera dips below the plane', () => {
            const { renderer, toScreen } = setup(Renderer, orthographic(0, -100, 100));
            const screen = toScreen(0, -400);
            assertClose(renderer.screenToWorld(screen.x, screen.y), { x: 0, y: -400 }, 'drag');
        });

        it('resizes buttons and joysticks', () => {
            const { renderer } = setup(Renderer, orthographic(0, 0, 100));
            const at = { x: 0, y: 0 };
            const radius = (mesh) => {
                mesh.geometry.computeBoundingBox();
                return Math.round(mesh.geometry.boundingBox.max.x);
            };
            const button = renderer.createVisual('button', { position: at, size: 10, color: 0xff0000 });
            const base = renderer.createVisual('joystick-base', { position: at, innerRadius: 16, outerRadius: 20, color: 0 });
            const knob = renderer.createVisual('joystick-knob', { position: at, radius: 6, color: 0 });
            assert.deepEqual([button, base, knob].map(radius), [10, 20, 6]);

            renderer.updateVisual(button, { size: 30 });
            renderer.updateVisual(base, { innerRadius: 40, outerRadius: 50 });
            renderer.updateVisual(knob, { radius: 15 });
            assert.deepEqual([button, base, knob].map(radius), [30, 50, 15]);
        });

        it('frees GPU resources when visuals are resized or removed', () => {
            const { scene, renderer } = setup(Renderer, orthographic(0, 0, 100));
            const visual = renderer.createVisual('button', { position: { x: 0, y: 0 }, size: 10, color: 0xff0000 });
            const disposed = [];
            const track = (label, resource) => resource.addEventListener('dispose', () => disposed.push(label));

            track('old geometry', visual.geometry);
            renderer.updateVisual(visual, { size: 20 });
            assert.deepEqual(disposed, ['old geometry']);

            track('geometry', visual.geometry);
            track('material', visual.material);
            renderer.removeVisual(visual);
            assert.deepEqual(disposed, ['old geometry', 'geometry', 'material']);
            assert.equal(scene.children.length, 0);
        });

        describe('button labels', () => {
            // Text is drawn on a canvas, 100 pixels per letter here
            const drawn = [];
            const createLabelled = (options) => {
                drawn.length = 0;
                globalThis.document = {
                    createElement: () => ({
                        getContext: () => ({
                            measureText: (text) => ({ width: text.length * 100 }),
                            fillRect() {},
                            fillText: (text) => drawn.push(text)
                        })
                    })
                };
                const { scene, renderer } = setup(Renderer, orthographic(0, 0, 100));
                const visual = renderer.createVisual('button', {
                    position: { x: 40, y: 20 }, size: 10, color: 0xff0000, label: 'B', labelColor: '#00ff00', ...options
                });
                const box = () => {
                    scene.updateMatrixWorld(true);
                    return new THREE.Box3().setFromObject(visual.children[0]);
                };
                return { scene, renderer, visual, label: visual.children[0], box };
            };

            it('are drawn in their color', () => {
                const { label } = createLabelled();
                assert.deepEqual(drawn, ['B']);
                assert.equal(label.material.color.getHex(), 0x00ff00);
            });

            it('are flat, centred and in front of the button', () => {
                const { scene, visual, box } = createLabelled();
                const { min, max } = box();
                const center = box().getCenter(new THREE.Vector3());
                assert.ok(Math.hypot(center.x - 40, center.y - 20) < 1e-6, `at ${center.x},${center.y}`);
                assert.ok(max.z - min.z < 1e-6, 'faces the camera');
                assert.ok(max.x - min.x > 1 && max.y - min.y > 1, 'is not seen from its side');

                visual.remove(visual.children[0]);
                scene.updateMatrixWorld(true);
                assert.ok(min.z > new THREE.Box3().setFromObject(visual).max.z);
            });

            it('read from left to right, with the top up', () => {
                const { label, box } = createLabelled();
                box(); // updates the matrices
                const direction = (x, y) => new THREE.Vector3(x, y, 0).transformDirection(label.matrixWorld);
                assert.ok(direction(1, 0).x > 0.999);
                assert.ok(direction(0, 1).y > 0.999);
            });

            it('are wider with more letters, and as tall', () => {
                const size = ({ box }) => box().getSize(new THREE.Vector3());
                const [short, long] = [size(createLabelled()), size(createLabelled({ label: 'JUMP' }))];
                assert.ok(long.x > short.x * 2);
                assert.equal(long.y.toFixed(6), short.y.toFixed(6));
            });

            it('follow the size of the button, and stay in front', () => {
                const { renderer, visual, box } = createLabelled();
                const before = box().getSize(new THREE.Vector3());
                renderer.updateVisual(visual, { size: 30 });
                const after = box().getSize(new THREE.Vector3());
                assert.ok(Math.abs(after.x / before.x - 3) < 1e-6);

                const { z } = box().min;
                visual.geometry.computeBoundingBox();
                const button = visual.geometry.boundingBox.clone().applyMatrix4(visual.matrixWorld);
                assert.ok(z > button.max.z);
            });

            it('are left out when empty', () => {
                assert.equal(createLabelled({ label: '' }).label, undefined);
                assert.equal(createLabelled({ label: undefined }).label, undefined);
                assert.deepEqual(drawn, []);
            });

            it('free their GPU resources', () => {
                const { renderer, visual, label } = createLabelled();
                const disposed = [];
                for (const name of ['geometry', 'material']) {
                    label[name].addEventListener('dispose', () => disposed.push(name));
                }
                label.material.alphaMap.addEventListener('dispose', () => disposed.push('texture'));
                renderer.removeVisual(visual);
                assert.deepEqual(disposed.sort(), ['geometry', 'material', 'texture']);
            });
        });

        it('applies black and z = 0', () => {
            const { renderer } = setup(Renderer, orthographic(0, 0, 100));
            const visual = renderer.createVisual('button', { position: { x: 0, y: 0, z: 5 }, size: 10, color: 0xff0000 });
            renderer.updateVisual(visual, { color: 0x000000 });
            assert.equal(visual.material.color.getHex(), 0x000000);
            renderer.updateVisual(visual, { position: { x: 1, y: 2 } });
            assert.deepEqual(visual.position.toArray(), [1, 2, 5]);
            renderer.updateVisual(visual, { position: { x: 1, y: 2, z: 0 } });
            assert.deepEqual(visual.position.toArray(), [1, 2, 0]);
        });
    });
}

describe('controls in the orbit demo layout', () => {
    const STICK = { x: -200, y: -120 };

    function createStick(camera, position = STICK) {
        const { canvas, renderer, toScreen } = setup(RENDERERS.ThreeJSRenderer3DPerspective, camera);
        const manager = createManager();
        const device = manager.createOnScreenDevice({ renderer });
        device.createJoystick({ id: 'stick', position, size: 60 });
        const touch = (type, { x, y }) => {
            const event = new Event(type, { cancelable: true });
            event.changedTouches = [{ identifier: 1, clientX: x, clientY: y }];
            canvas.dispatchEvent(event);
        };
        return { manager, touch, toScreen };
    }

    it('centres the joystick where it is drawn', () => {
        const { manager, touch, toScreen } = createStick(orthographic(0, -100, 200));
        touch('touchstart', toScreen(STICK.x, STICK.y));
        const { x, y } = manager.getStick('LEFT');
        assert.ok(Math.hypot(x, y) < 1e-6, `stick at ${x},${y}`);
    });

    it('holds the stick when a perspective drag leaves the controls plane', () => {
        const position = { x: 60, y: 0 };
        const { manager, touch, toScreen } = createStick(perspective(0, -300, 20), position);
        touch('touchstart', toScreen(position.x, position.y));
        touch('touchmove', toScreen(position.x + 60, position.y));
        assert.equal(manager.getStick('LEFT').x, 1);
        touch('touchmove', { x: 10 + WIDTH, y: 20 });
        assert.equal(manager.getStick('LEFT').x, 1);
    });
});
