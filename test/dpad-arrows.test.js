import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';
import { ThreeJSRenderer3D } from '../src/input/renderers/ThreeJSRenderer3D.js';

globalThis.requestAnimationFrame = () => {};

const AT = { x: 200, y: 200 };
const SIZE = 60;
const DOUBLE = 17; // the first button that gamepads don't have
const JUMPS = { left: 'DPAD_LEFT', right: 'DPAD_RIGHT', up: 'DPAD_UP', doubleUp: DOUBLE };

const three = (Renderer) => (canvas) => {
    const camera = new THREE.OrthographicCamera(0, 400, 400, 0, 0.1, 1000);
    camera.position.z = 100;
    camera.updateMatrixWorld();
    return new Renderer(new THREE.Scene(), camera, { domElement: canvas });
};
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
    const dpad = device.createDPad({ id: 'dpad', position: AT, size: SIZE, buttons: JUMPS, ...options });
    // dx to the right and dy up, from the center, in sizes of the D-pad
    const touch = (type, dx = 0, dy = 0) => {
        const event = new Event(type, { cancelable: true });
        event.changedTouches = [{ identifier: 1, clientX: AT.x + dx * SIZE, clientY: AT.y - dy * SIZE }];
        canvas.dispatchEvent(event);
        manager.update();
    };
    const pressed = () => Object.entries(dpad.buttons)
        .filter(([, button]) => manager.isButtonPressed(button)).map(([direction]) => direction).join('+');
    const downs = [];
    manager.on('buttondown', ({ button }) => downs.push(button));
    return { canvas, renderer, manager, device, dpad, touch, pressed, downs };
}

for (const [name, create] of Object.entries(RENDERERS)) {
    it(`a D-pad can have a double up arrow with ${name}`, () => {
        const { renderer, device, dpad, touch, pressed } = setup({ color: '#112233', activeColor: '#ffffff' }, create);
        const lit = () => Object.entries(dpad.arms)
            .filter(([, { material, color }]) => (material ? '#' + material.color.getHexString() : color) === '#ffffff')
            .map(([direction]) => direction).join('+');
        for (const [dx, dy, expected] of [
            [-0.7, 0, 'left'], [0.7, 0, 'right'], [0, 0.7, 'up'], [0, 1.4, 'doubleUp'],
            [0.5, 0.5, 'right+up'], [0.8, 1.3, 'right+doubleUp'], [-0.8, 1.3, 'left+doubleUp'], [0, -0.7, '']
        ]) {
            // Slides there, the corners next to the double arrow aren't part of it
            touch('touchstart', 0, 0.7);
            touch('touchmove', dx, dy);
            assert.equal(pressed(), expected);
            assert.equal(lit(), expected);
            touch('touchend');
            assert.equal(pressed(), '');
        }
        const parts = () => renderer.visuals?.size ?? renderer.scene.children.length;
        assert.equal(parts(), 4);
        device.removeControl('dpad');
        assert.equal(parts(), 0);
    });
}

describe('sizes of the arrows of a D-pad', () => {
    const { ThreeJSRenderer: create } = RENDERERS;
    const box = (dpad, direction) => new THREE.Box3().setFromObject(dpad.arms[direction]);
    const measure = (dpad, direction) => {
        const { x, y } = box(dpad, direction).getSize(new THREE.Vector3());
        return [x, y].map((length) => Math.round(length * 100) / 100);
    };
    // Points spread over what is drawn of an arrow, in sizes of the D-pad from its center
    const pointsOf = (dpad, direction) => {
        const { attributes: { position }, index } = dpad.arms[direction].geometry;
        const at = (i) => new THREE.Vector3().fromBufferAttribute(position, index.getX(i));
        const points = [];
        for (let i = 0; i < index.count; i += 3) {
            const corners = [at(i), at(i + 1), at(i + 2)];
            for (const weights of [[1, 1, 1], [8, 1, 1], [1, 8, 1], [1, 1, 8]]) {
                const total = weights.reduce((sum, weight) => sum + weight);
                const point = new THREE.Vector3();
                corners.forEach((corner, n) => point.addScaledVector(corner, weights[n] / total / dpad.size));
                points.push(point);
            }
        }
        return points;
    };

    it('are all 1 by default', () => {
        const { dpad } = setup({}, create);
        assert.deepEqual(dpad.sizes, { left: 1, right: 1, up: 1, doubleUp: 1 });
    });

    it('makes one arrow bigger, the others stay the same', () => {
        const normal = setup({}, create).dpad;
        const { dpad } = setup({ sizes: { doubleUp: 1.5 } }, create);
        assert.deepEqual(dpad.sizes, { left: 1, right: 1, up: 1, doubleUp: 1.5 });
        const [width, height] = measure(normal, 'doubleUp');
        assert.deepEqual(measure(dpad, 'doubleUp'), [width * 1.5, height * 1.5].map((length) => Math.round(length * 100) / 100));
        for (const direction of ['left', 'right', 'up']) assert.deepEqual(measure(dpad, direction), measure(normal, direction));
    });

    it('presses the arrow that is under the finger, with any sizes', () => {
        for (const sizes of [
            {}, { doubleUp: 2 }, { up: 2 }, { left: 2 }, { left: 0.5, right: 0.5 }, { up: 0.5, doubleUp: 0.5 },
            { left: 2, right: 0.6, up: 0.7, doubleUp: 1.8 }, { left: 1.4, right: 1.4, up: 1.2, doubleUp: 0.6 }
        ]) {
            for (const buttons of [JUMPS, undefined]) {
                const own = Object.fromEntries(Object.entries(sizes).filter(([direction]) => buttons || direction !== 'doubleUp'));
                // Without space around it, or a finger next to an arrow would be on it too
                const { device, dpad, touch, manager } = setup({ sizes: own, buttons, diagonals: false }, create);
                device.thumbRadius = 0;
                for (const direction of Object.keys(dpad.buttons)) {
                    for (const { x, y } of pointsOf(dpad, direction)) {
                        if (Math.hypot(x, y) < 0.21) continue; // the center presses nothing
                        touch('touchstart', x, y);
                        const pressed = Object.keys(dpad.buttons).filter((name) => manager.isButtonPressed(dpad.buttons[name]));
                        assert.deepEqual(pressed, [direction], `${x}, ${y} with ${JSON.stringify(own)}`);
                        touch('touchend');
                    }
                }
            }
        }
    });

    it('never draws one arrow over another', () => {
        for (const sizes of [{ left: 2, right: 0.6, up: 0.7, doubleUp: 1.8 }, { up: 2, doubleUp: 0.5 }, { left: 0.5, doubleUp: 2 }]) {
            const { dpad } = setup({ sizes }, create);
            for (const arm of Object.values(dpad.arms)) arm.updateMatrixWorld();
            for (const direction of Object.keys(dpad.arms)) {
                for (const point of pointsOf(dpad, direction)) {
                    const from = new THREE.Vector3(AT.x + point.x * SIZE, AT.y + point.y * SIZE, 10);
                    const hits = new THREE.Raycaster(from, new THREE.Vector3(0, 0, -1)).intersectObjects(Object.values(dpad.arms));
                    assert.equal(hits.length, 1, `${direction} ${JSON.stringify(point)} with ${JSON.stringify(sizes)}`);
                }
            }
        }
    });

    for (const [name, createRenderer] of Object.entries(RENDERERS)) {
        it(`can change while playing with ${name}`, () => {
            const { dpad, touch, pressed } = setup({}, createRenderer);
            touch('touchstart', 0, 2.1);
            assert.equal(pressed(), '');
            touch('touchend');
            dpad.sizes = { doubleUp: 2 };
            touch('touchstart', 0, 2.1);
            assert.equal(pressed(), 'doubleUp');
            touch('touchend');
            dpad.sizes = {};
            assert.deepEqual(dpad.sizes, { left: 1, right: 1, up: 1, doubleUp: 1 });
            for (const arm of Object.values(dpad.arms)) {
                assert.deepEqual((arm.userData ?? arm).sizes, dpad.sizes);
            }
        });
    }

    it('grows with the whole D-pad', () => {
        const { dpad } = setup({ sizes: { doubleUp: 1.5 } }, create);
        const before = measure(dpad, 'doubleUp');
        dpad.size = SIZE * 2;
        assert.deepEqual(measure(dpad, 'doubleUp'), before.map((length) => length * 2));
    });

    it('stays on the canvas when players arrange it', () => {
        const { device, dpad, touch } = setup({ sizes: { doubleUp: 2, left: 1.5 } }, create);
        device.editing = true;
        touch('touchstart', 0, 0);
        for (const [dx, dy] of [[-9, 9], [9, 9], [9, -9], [-9, -9]]) {
            touch('touchmove', dx, dy);
            for (const direction of Object.keys(dpad.arms)) {
                const { min, max } = box(dpad, direction);
                assert.ok(min.x > -0.01 && min.y > -0.01 && max.x < 400.01 && max.y < 400.01, `${direction} at ${dx}, ${dy}`);
            }
        }
    });

    it('tells about mistakes', () => {
        for (const sizes of [{ jump: 1 }, { down: 2 }, { up: 0 }, { up: -1 }, { up: '2' }, { up: NaN }]) {
            assert.throws(() => setup({ sizes }), /D-pad/, JSON.stringify(sizes));
        }
        const { dpad } = setup();
        assert.throws(() => { dpad.sizes = { up: 0 }; }, /D-pad/);
        assert.deepEqual(dpad.sizes, { left: 1, right: 1, up: 1, doubleUp: 1 });
    });
});

describe('multiTouch of a D-pad', () => {
    const THUMBS = { left: [-0.7, 0], right: [0.7, 0], up: [0, 0.7], doubleUp: [0, 1.4] };
    const thumbs = (options) => {
        const all = setup({ diagonals: false, multiTouch: true, ...options });
        const { canvas, manager } = all;
        const act = (type) => (id, direction = 'up') => {
            const [dx, dy] = THUMBS[direction];
            const event = new Event(type, { cancelable: true });
            event.changedTouches = [{ identifier: id, clientX: AT.x + dx * SIZE, clientY: AT.y - dy * SIZE }];
            canvas.dispatchEvent(event);
            manager.update();
            manager.update();
        };
        return { ...all, down: act('touchstart'), slide: act('touchmove'), lift: act('touchend') };
    };

    it('is off by default', () => {
        const { down, downs } = thumbs({ multiTouch: undefined });
        down(1, 'left');
        down(2, 'up');
        assert.deepEqual(downs, [14]);
    });

    it('takes a tap before the other thumb lifts', () => {
        const { down, lift, downs, pressed } = thumbs();
        down(1, 'left');
        down(2, 'doubleUp');
        assert.equal(pressed(), 'left+doubleUp');
        lift(1);
        assert.equal(pressed(), 'doubleUp');
        down(1, 'right');
        lift(2);
        lift(1);
        assert.equal(pressed(), '');
        assert.deepEqual(downs, [14, DOUBLE, 15]);
    });

    it('counts two taps on the same arrow', () => {
        const { manager, down, lift, downs, pressed } = thumbs();
        const ups = [];
        manager.on('buttonup', ({ button }) => ups.push(button));
        down(1, 'up');
        down(2, 'up');
        assert.deepEqual(downs, [12, 12]);
        lift(1);
        assert.equal(pressed(), 'up'); // the other one still holds it
        assert.deepEqual(ups, [12]);
        lift(2);
        assert.deepEqual(ups, [12, 12]);
    });

    it('lets every thumb slide on its own', () => {
        const { down, slide, pressed } = thumbs();
        down(1, 'left');
        down(2, 'up');
        slide(2, 'doubleUp');
        assert.equal(pressed(), 'left+doubleUp');
        slide(1, 'right');
        assert.equal(pressed(), 'right+doubleUp');
    });

    it('does not press the buttons that the second thumb slides over', () => {
        const { manager, device, down, slide, pressed } = thumbs();
        device.createButton({ id: 'a', position: { x: AT.x + 0.7 * SIZE, y: AT.y }, size: 5, buttonIndex: 0, label: '' });
        down(1, 'left');
        down(2, 'up');
        slide(2, 'right');
        assert.equal(pressed(), 'left+right');
        assert.equal(manager.isButtonPressed('A'), false);
    });

    it('releases everything when it hides', () => {
        const { device, manager, down, slide, pressed } = thumbs();
        down(1, 'left');
        down(2, 'up');
        device.visible = false;
        manager.update();
        assert.equal(pressed(), '');
        slide(2, 'right');
        assert.equal(pressed(), '');
        assert.equal(device.controls.get('dpad').touchId, null);
    });
});

describe('buttons of a D-pad', () => {
    it('is the D-pad of a gamepad by default', () => {
        const { dpad } = setup({ buttons: undefined });
        assert.deepEqual(dpad.buttons, { up: 12, down: 13, left: 14, right: 15 });
        assert.deepEqual(Object.keys(dpad.arms), ['up', 'down', 'left', 'right']);
    });

    it('can be any others, by name or by index', () => {
        const { dpad, touch, manager } = setup({ buttons: { left: 14, right: 'DPAD_RIGHT', up: 'A' } });
        assert.deepEqual(dpad.buttons, { left: 14, right: 15, up: 0 });
        touch('touchstart', 0, 0.7);
        assert.equal(manager.isButtonPressed('A'), true);
        assert.equal(manager.isButtonPressed('DPAD_UP'), false);
    });

    it('tells about mistakes', () => {
        for (const buttons of [{ up: 'JUMP' }, { up: -1 }, { up: undefined }, { jump: 'A' }, {}, { toString: 1 }]) {
            assert.throws(() => setup({ buttons }), /D-pad/, JSON.stringify(buttons));
        }
    });

    it('jumps and then double jumps without lifting the thumb', () => {
        const { touch, downs, pressed } = setup();
        touch('touchstart', 0, 0.6);
        for (const dy of [0.8, 1, 1.2, 1.5, 3]) touch('touchmove', 0, dy);
        assert.deepEqual(downs, [12, DOUBLE]);
        assert.equal(pressed(), 'doubleUp');
    });

    it('can start on the double arrow', () => {
        const { touch, downs } = setup();
        touch('touchstart', 0, 1.5);
        assert.deepEqual(downs, [DOUBLE]);
    });

    it('does not take touches around it that belong to the game', () => {
        const { touch, manager, device } = setup();
        for (const [dx, dy] of [[1.3, 1.6], [0, 2.2], [0, -1.6]]) {
            touch('touchstart', dx, dy);
            assert.equal(device.controls.get('dpad').touchId, null, `${dx}, ${dy}`);
            touch('touchend');
        }
        assert.equal(manager.isButtonPressed(DOUBLE), false);
    });

    it('does not jump again when the thumb shakes between both arrows', () => {
        const { touch, downs } = setup();
        touch('touchstart', 0, 0.7);
        for (let i = 0; i < 10; i++) touch('touchmove', 0, i % 2 ? 1 : 1.08);
        assert.deepEqual(downs, [12, DOUBLE]);
        touch('touchmove', 0, 0.7); // on purpose
        assert.deepEqual(downs, [12, DOUBLE, 12]);
    });

    it('works without diagonals', () => {
        const { touch, pressed } = setup({ diagonals: false });
        touch('touchstart', 0, 0.7);
        for (const [dx, dy, expected] of [[0.2, 1.4, 'doubleUp'], [0.9, 0.5, 'right'], [0.8, -0.9, 'right'], [0.01, -0.9, '']]) {
            touch('touchmove', dx, dy);
            assert.equal(pressed(), expected, `${dx}, ${dy}`);
        }
    });

    it('can have double arrows in other directions', () => {
        const { touch, pressed } = setup({ buttons: { left: 14, right: 15, doubleLeft: 18, doubleRight: 19 } });
        touch('touchstart', 0.7, 0);
        assert.equal(pressed(), 'right');
        touch('touchmove', 1.4, 0);
        assert.equal(pressed(), 'doubleRight');
        touch('touchmove', -1.4, 0.1);
        assert.equal(pressed(), 'doubleLeft');
    });

    it('stays on the canvas with its double arrow when players arrange it', () => {
        const { device, dpad, touch } = setup();
        device.editing = true;
        touch('touchstart', 0, 0);
        touch('touchmove', 0, 10);
        const top = dpad.position.y;
        assert.ok(top >= SIZE * 1.5 && top <= SIZE * 1.8, `${top}`);
        touch('touchmove', 0, -10);
        assert.ok(dpad.position.y >= 400 - SIZE && dpad.position.y < 400); // nothing below its center row
        touch('touchend');
        device.editing = false;
    });

    it('leaves no hole where it has no arrow', () => {
        const area = (dpad) => Object.values(dpad.arms).reduce((sum, { geometry }) => {
            const at = (i) => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i));
            for (let i = 0; i < geometry.index.count; i += 3) sum += new THREE.Triangle(at(i), at(i + 1), at(i + 2)).getArea();
            return sum;
        }, 0) / SIZE ** 2;
        const three = setup({ buttons: { left: 14, right: 15, up: 12 } }, RENDERERS.ThreeJSRenderer);
        const cross = setup({ buttons: undefined }, RENDERERS.ThreeJSRenderer);
        // The down arrow, without the triangle in the center that left and right fill
        assert.ok(Math.abs(area(cross.dpad) - area(three.dpad) - 0.66 * 0.66) < 0.03, `${area(cross.dpad)}, ${area(three.dpad)}`);
    });

    it('draws the double arrow above the other one', () => {
        const { dpad } = setup({}, RENDERERS.ThreeJSRenderer);
        const box = (direction) => new THREE.Box3().setFromObject(dpad.arms[direction]);
        const isAbove = () => ['min', 'max'].every((side) => box('doubleUp')[side].y > box('up')[side].y + dpad.size * 0.4);
        assert.ok(isAbove());
        assert.ok(Math.abs(box('doubleUp').max.y - (AT.y + SIZE * 1.65)) < 1e-6);
        assert.ok(Math.abs(box('doubleUp').getCenter(new THREE.Vector3()).x - AT.x) < 1e-6);
        dpad.size = SIZE * 2;
        assert.ok(isAbove());
    });
});
