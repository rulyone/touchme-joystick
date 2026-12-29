import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager, createTouchSetup, BUTTON_AT, STICK_AT } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';
import { ThreeJSRenderer3D } from '../src/input/renderers/ThreeJSRenderer3D.js';

globalThis.requestAnimationFrame = () => {};

const near = (actual, expected, message) => {
    for (const axis of ['x', 'y']) {
        assert.ok(Math.abs(actual[axis] - expected[axis]) < 1e-6,
            `${message ?? ''} ${JSON.stringify(actual)} instead of ${JSON.stringify(expected)}`);
    }
};
const resize = (canvas, width, height) => {
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: height, width, height });
};

// A button at 100, 100 with size 30 and a stick at 300, 100 with size 60, on a canvas of 400x400
function setup(options) {
    const all = createTouchSetup(options);
    const { device, touch } = all;
    const button = device.controls.get('a');
    const stick = device.controls.get('stick');
    const drag = (from, to, id = 1) => {
        touch('touchstart', id, from);
        touch('touchmove', id, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
        touch('touchmove', id, to);
        touch('touchend', id, to);
    };
    const layouts = [];
    device.on('layoutchange', ({ layout }) => layouts.push(layout));
    return { ...all, button, stick, drag, layouts };
}

function editing(options) {
    const all = setup(options);
    all.device.editing = true;
    return all;
}

describe('arranging controls', () => {
    it('is off by default', () => {
        const { device, button, drag, layouts } = setup();
        assert.equal(device.editing, false);
        drag(BUTTON_AT, { x: 200, y: 200 });
        assert.deepEqual(button.position, BUTTON_AT);
        assert.deepEqual(device.getLayout(), {});
        assert.deepEqual(layouts, []);
    });

    it('drags controls without pressing them', () => {
        const { manager, button, stick, touch, events } = editing();
        touch('touchstart', 1, { x: 105, y: 98 }); // not in its center
        touch('touchmove', 1, { x: 155, y: 178 });
        manager.update();
        near(button.position, { x: 150, y: 180 });
        touch('touchend', 1, { x: 155, y: 178 });
        touch('touchstart', 1, STICK_AT);
        touch('touchmove', 1, { x: 300, y: 300 });
        manager.update();
        near(stick.position, { x: 300, y: 300 });
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
        assert.deepEqual(events, []);
    });

    it('presses them where they are afterwards', () => {
        const { manager, device, drag, touch } = editing();
        drag(BUTTON_AT, { x: 100, y: 300 });
        device.editing = false;
        const isPressedAt = (point) => {
            touch('touchstart', 1, point);
            manager.update();
            const pressed = manager.isButtonPressed('A');
            touch('touchend', 1, point);
            manager.update();
            return pressed;
        };
        assert.equal(isPressedAt(BUTTON_AT), false);
        assert.equal(isPressedAt({ x: 100, y: 300 }), true);
    });

    it('remembers the distance to the closest edges', () => {
        const { device, drag } = editing();
        drag(BUTTON_AT, { x: 330, y: 80 });
        drag(STICK_AT, { x: 90, y: 310 });
        assert.deepEqual(device.getLayout(), { a: { right: 70, top: 80 }, stick: { left: 90, bottom: 90 } });
    });

    it('can be saved and restored', () => {
        const first = editing();
        first.drag(BUTTON_AT, { x: 330, y: 80 });
        const saved = JSON.stringify(first.device.getLayout());
        const second = setup();
        second.device.setLayout(JSON.parse(saved));
        near(second.button.position, { x: 330, y: 80 });
        near(second.stick.position, STICK_AT);
        assert.deepEqual(second.device.getLayout(), first.device.getLayout());
        assert.deepEqual(second.layouts, []); // only for changes of the player
    });

    it('arranges controls that are created later', () => {
        const { device } = setup();
        device.setLayout({ late: { right: 50, bottom: 60, scale: 1.5 } });
        const late = device.createButton({ id: 'late', position: { x: 10, y: 10 }, size: 20 });
        near(late.position, { x: 350, y: 340 });
        assert.equal(late.size, 30);
    });

    it('keeps the layout when the screen rotates', () => {
        const { manager, canvas, button, stick, drag } = editing();
        drag(BUTTON_AT, { x: 340, y: 320 });
        resize(canvas, 800, 300);
        manager.update();
        near(button.position, { x: 740, y: 220 });
        near(stick.position, STICK_AT); // the game places the ones that the player didn't move
    });

    it('wins over the game, until the layout is reset', () => {
        const { manager, device, button, drag } = editing();
        drag(BUTTON_AT, { x: 200, y: 330 });
        button.position = { x: 120, y: 120 };
        button.size = 40;
        manager.update();
        near(button.position, { x: 200, y: 330 });
        assert.equal(button.size, 40);
        device.setLayout(null);
        near(button.position, { x: 120, y: 120 });
        assert.deepEqual(device.getLayout(), {});
    });

    it('resizes a control with a second finger', () => {
        const { manager, device, button, touch, layouts } = editing();
        touch('touchstart', 1, BUTTON_AT);
        touch('touchstart', 2, { x: 200, y: 100 }); // anywhere, small controls don't have space for two
        touch('touchmove', 2, { x: 250, y: 100 });
        assert.equal(button.size, 45);
        near(button.position, BUTTON_AT);
        touch('touchend', 2, { x: 250, y: 100 });
        assert.equal(layouts.length, 0); // still held
        touch('touchend', 1, BUTTON_AT);
        assert.equal(layouts.length, 1);
        assert.deepEqual(device.getLayout(), { a: { left: 100, top: 100, scale: 1.5 } });
        button.size = 20; // eg: the game has smaller controls on small screens
        manager.update();
        assert.equal(button.size, 30);
    });

    it('limits how small and how big they get', () => {
        const { button, touch } = editing();
        touch('touchstart', 1, BUTTON_AT);
        touch('touchstart', 2, { x: 150, y: 100 });
        touch('touchmove', 2, { x: 390, y: 100 });
        assert.equal(button.size, 60);
        touch('touchmove', 2, { x: 101, y: 100 });
        assert.equal(button.size, 15);
    });

    it('keeps controls on the canvas', () => {
        const { manager, canvas, button, drag } = editing();
        drag(BUTTON_AT, { x: 1000, y: -50 });
        near(button.position, { x: 370, y: 30 });
        drag({ x: 370, y: 30 }, { x: 200, y: 200 });
        resize(canvas, 120, 40); // too low for it
        manager.update();
        near(button.position, { x: 90, y: 20 });
    });

    it('tells the game when the player changed something', () => {
        const { device, drag, touch, layouts } = editing();
        touch('touchstart', 1, BUTTON_AT);
        touch('touchend', 1, BUTTON_AT);
        drag({ x: 200, y: 300 }, { x: 250, y: 300 }); // nothing there
        assert.equal(layouts.length, 0);
        drag(BUTTON_AT, { x: 200, y: 200 });
        assert.deepEqual(layouts, [device.getLayout()]);
        touch('touchstart', 1, { x: 200, y: 200 });
        touch('touchmove', 1, { x: 210, y: 200 });
        device.editing = false; // while dragging
        assert.equal(layouts.length, 2);
        touch('touchmove', 1, { x: 300, y: 200 });
        near(device.controls.get('a').position, { x: 210, y: 200 });
    });

    it('releases what is held when it starts', () => {
        const { manager, device, press, events } = setup();
        press();
        manager.update();
        device.editing = true;
        manager.update();
        assert.deepEqual(events.map(({ type }) => type), ['buttondown', 'buttonup', 'buttonpress']);
    });

    it('shows every control', () => {
        const { manager, device, renderer, button } = setup({ autoHide: true });
        const waiting = device.createJoystick({ id: 'waiting', position: { x: 80, y: 320 }, size: 50, floating: true, hideUntilTouched: true });
        const areDrawn = () => [...renderer.visuals].every(({ visible }) => visible !== false);
        button.visible = false;
        device.visible = false;
        device.editing = true;
        assert.equal(device.visible, true);
        assert.equal(areDrawn(), true);
        const keyboard = manager.createKeyboardDevice();
        keyboard.buttons[0].update(true, true);
        manager.update();
        assert.equal(areDrawn(), true);
        device.editing = false;
        assert.equal(device.visible, false);
        assert.equal(button.visible, false);
        assert.equal(waiting.baseVisual.visible, false);
    });

    it('picks the closest one', () => {
        const { device, button, drag } = editing();
        const close = device.createButton({ id: 'close', position: { x: 150, y: 100 }, size: 30, buttonIndex: 1 });
        drag({ x: 130, y: 100 }, { x: 130, y: 200 });
        near(button.position, BUTTON_AT);
        near(close.position, { x: 150, y: 200 });
    });

    it('works with the mouse', () => {
        const { canvas, button, mouse } = editing();
        mouse(canvas, 'mousedown', BUTTON_AT);
        mouse(document, 'mousemove', { x: 200, y: 250 });
        mouse(document, 'mouseup', { x: 200, y: 250 });
        near(button.position, { x: 200, y: 250 });
    });

    it('does not move the camera meanwhile', () => {
        const { renderer, touch } = editing();
        const active = [];
        renderer.setUITouchActive = (value) => active.push(value);
        touch('touchstart', 1, BUTTON_AT);
        touch('touchmove', 1, { x: 200, y: 200 });
        touch('touchend', 1, { x: 200, y: 200 });
        assert.deepEqual(active, [true, false]);
        touch('touchstart', 1, { x: 200, y: 380 });
        assert.deepEqual(active, [true, false]);
    });

    it('can remove a control while it is dragged', () => {
        const { device, touch, layouts } = editing();
        touch('touchstart', 1, BUTTON_AT);
        device.removeControl('a');
        touch('touchmove', 1, { x: 200, y: 200 });
        touch('touchend', 1, { x: 200, y: 200 });
        assert.deepEqual(layouts, []);
    });

    it('ignores what it does not understand', () => {
        const { device, button, stick } = setup();
        for (const layout of [undefined, null, 'text', 7, [], { a: null }, { a: 'left' }, { a: { left: '50', top: 50 } },
            { a: { left: NaN, top: 50 } }, { a: { left: 50 } }, { a: { scale: 'big' } }, { other: { left: 1, top: 1 } }]) {
            device.setLayout(layout);
            near(button.position, BUTTON_AT, JSON.stringify(layout));
            assert.equal(button.size, 30);
        }
        device.setLayout({ a: { left: 50, top: 60, scale: 100 }, stick: { scale: 0 } });
        near(button.position, { x: 60, y: 60 }); // as close to the edge as its size allows
        assert.equal(button.size, 60);
        assert.equal(stick.size, 30);
        near(stick.position, STICK_AT);
    });

    describe('with floating joysticks', () => {
        const REST = { x: 80, y: 320 };
        const floating = () => {
            const all = editing();
            const { device } = all;
            device.removeControl('stick');
            return { ...all, move: device.createJoystick({ id: 'move', position: REST, size: 50, floating: true }) };
        };

        it('drags them from where they rest', () => {
            const { move, drag } = floating();
            drag({ x: 80, y: 200 }, { x: 120, y: 200 }); // in its area
            near(move.position, REST);
            drag(REST, { x: 120, y: 300 });
            near(move.position, { x: 120, y: 300 });
        });

        it('takes touches on the other side after moving there', () => {
            const { manager, device, move, drag, touch } = floating();
            drag(REST, { x: 320, y: 320 });
            device.editing = false;
            const tilt = (x, y) => {
                touch('touchstart', 1, { x, y });
                touch('touchmove', 1, { x: x + 30, y });
                manager.update();
                const value = manager.getStick('LEFT').x;
                touch('touchend', 1, { x, y });
                return value;
            };
            assert.ok(tilt(300, 200) > 0);
            assert.equal(tilt(60, 200), 0);
            near(move.position, { x: 320, y: 320 });
        });

        it('gives a touch to the closest of two on the same side', () => {
            const { manager, device, drag, touch } = floating();
            device.createJoystick({ id: 'aim', position: { x: 320, y: 320 }, size: 50, floating: true, axisX: 2, axisY: 3 });
            drag({ x: 320, y: 320 }, { x: 80, y: 200 }); // above the other, on the left
            device.editing = false;
            touch('touchstart', 1, { x: 90, y: 230 });
            touch('touchmove', 1, { x: 120, y: 230 });
            manager.update();
            assert.ok(manager.getStick('RIGHT').x > 0);
            assert.equal(manager.getStick('LEFT').x, 0);
        });
    });
});

const three = (Renderer, createCamera) => (canvas) => {
    const camera = createCamera();
    camera.updateMatrixWorld();
    return new Renderer(new THREE.Scene(), camera, { domElement: canvas });
};
const orthographic = () => {
    const camera = new THREE.OrthographicCamera(-200, 200, 200, -200, 0.1, 1000);
    camera.position.z = 100;
    return camera;
};
const perspective = () => {
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.z = 200 / Math.tan(Math.PI / 6); // sees 400 units at the controls
    return camera;
};
const RENDERERS = {
    Canvas2DRenderer: [(canvas) => new Canvas2DRenderer(canvas), (x, y) => ({ x, y })],
    CompositeCanvasRenderer: [(canvas) => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return renderer;
    }, (x, y) => ({ x, y })],
    'ThreeJSRenderer, orthographic': [three(ThreeJSRenderer, orthographic), (x, y) => ({ x: x - 200, y: 200 - y })],
    'ThreeJSRenderer3D, perspective': [three(ThreeJSRenderer3D, perspective), (x, y) => ({ x: x - 200, y: 200 - y })]
};
for (const [name, [create, toWorld]] of Object.entries(RENDERERS)) {
    it(`players can arrange controls with ${name}`, () => {
        const canvas = createCanvas();
        const manager = createManager();
        const device = manager.createOnScreenDevice({ renderer: create(canvas) });
        const controls = [
            [device.createButton({ id: 'button', position: toWorld(100, 100), size: 30, label: '' }), [100, 100], [330, 340]],
            [device.createJoystick({ id: 'stick', position: toWorld(300, 100), size: 50 }), [300, 100], [80, 90]],
            [device.createDPad({ id: 'dpad', position: toWorld(200, 250), size: 50 }), [200, 250], [80, 330]]
        ];
        const touch = (type, [clientX, clientY]) => {
            const event = new Event(type, { cancelable: true });
            event.changedTouches = [{ identifier: 1, clientX, clientY }];
            canvas.dispatchEvent(event);
        };
        device.editing = true;
        for (const [control, from, to] of controls) {
            touch('touchstart', from);
            touch('touchmove', to);
            touch('touchend', to);
            manager.update();
            near(control.position, toWorld(...to));
            for (const visual of control._getVisuals()) near(visual.position, toWorld(...to));
        }
        const layout = device.getLayout();
        const rounded = Object.fromEntries(Object.entries(layout).map(([id, place]) =>
            [id, Object.fromEntries(Object.entries(place).map(([edge, distance]) => [edge, Math.round(distance)]))]));
        assert.deepEqual(rounded, {
            button: { right: 70, bottom: 60 },
            stick: { left: 80, top: 90 },
            dpad: { left: 80, bottom: 70 }
        });
    });
}
