import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';
import { ThreeJSRenderer3D } from '../src/input/renderers/ThreeJSRenderer3D.js';

let frames = [];
globalThis.requestAnimationFrame = (callback) => frames.push(callback);

// A 2D context that keeps the [color, opacity] of everything drawn since it was last cleared
function createRecorder() {
    const context = new Proxy({
        drawn: [],
        clearRect() { this.drawn.length = 0; },
        fill() { this.drawn.push([this.fillStyle, this.globalAlpha]); },
        stroke() { this.drawn.push([this.strokeStyle, this.globalAlpha]); }
    }, { get: (target, name) => target[name] ?? (() => {}) });
    return context;
}

function setupCanvas(create) {
    const canvas = createCanvas();
    const context = createRecorder();
    canvas.getContext = () => context;
    const shown = () => {
        const pending = frames;
        frames = [];
        pending.forEach((callback) => callback());
        return [...context.drawn];
    };
    return { canvas, renderer: create(canvas), shown };
}

function setupThree(Renderer) {
    const canvas = createCanvas();
    const camera = new THREE.OrthographicCamera(0, 400, 400, 0, 0.1, 1000);
    camera.position.z = 100;
    camera.updateMatrixWorld();
    const scene = new THREE.Scene();
    const shown = () => scene.children.filter((mesh) => mesh.visible)
        .map(({ material }) => ['#' + material.color.getHexString(), material.transparent ? material.opacity : 1]);
    return { canvas, renderer: new Renderer(scene, camera, { domElement: canvas }), shown };
}

// shown() lists the [color, opacity] of every visible part, in the order they were created
const RENDERERS = {
    Canvas2DRenderer: () => setupCanvas((canvas) => new Canvas2DRenderer(canvas)),
    CompositeCanvasRenderer: () => setupCanvas((canvas) => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return renderer;
    }),
    ThreeJSRenderer: () => setupThree(ThreeJSRenderer),
    ThreeJSRenderer3D: () => setupThree(ThreeJSRenderer3D)
};

const AT = { x: 100, y: 200 };
const DEFAULT_STICK = [['#333333', 0.5], ['#666666', 0.7]];

for (const [name, create] of Object.entries(RENDERERS)) {
    describe(`control style with ${name}`, () => {
        const setup = () => {
            const { canvas, renderer, shown } = create();
            const manager = createManager();
            const device = manager.createOnScreenDevice({ renderer });
            const touch = (type, id, x, y) => {
                const event = new Event(type, { cancelable: true });
                event.changedTouches = [{ identifier: id, clientX: x, clientY: y }];
                canvas.dispatchEvent(event);
                manager.update();
            };
            const createStick = (options) => device.createJoystick({ id: 'stick', position: AT, size: 60, ...options });
            const createButton = (options) => device.createButton({
                id: 'button', position: AT, size: 30, label: '', color: '#ff0000', activeColor: '#00ff00', ...options
            });
            return { manager, shown, touch, createStick, createButton };
        };

        it('joysticks look the same without options', () => {
            const { shown, createStick } = setup();
            createStick();
            assert.deepEqual(shown(), DEFAULT_STICK);
        });

        it('joysticks can have a color, for the knob too', () => {
            for (const color of [0xff8800, '#ff8800']) {
                const { shown, createStick } = setup();
                createStick({ color });
                assert.deepEqual(shown(), [['#ff8800', 0.5], ['#ff8800', 0.7]]);
            }
        });

        it('the knob can have its own color', () => {
            const { shown, createStick } = setup();
            createStick({ color: '#ffffff', knobColor: 0x000000 });
            assert.deepEqual(shown(), [['#ffffff', 0.5], ['#000000', 0.7]]);
        });

        it('joysticks can have an opacity', () => {
            for (const opacity of [0, 0.25, 1]) {
                const { shown, createStick } = setup();
                createStick({ opacity });
                assert.deepEqual(shown(), [['#333333', opacity], ['#666666', opacity]]);
            }
        });

        it('buttons can have an opacity, also while pressed', () => {
            const { shown, touch, createButton } = setup();
            createButton({ opacity: 0.25 });
            assert.deepEqual(shown(), [['#ff0000', 0.25]]);
            touch('touchstart', 1, AT.x, 400 - AT.y);
            assert.deepEqual(shown(), [['#00ff00', 0.25]]);
        });

        it('buttons look the same without options', () => {
            const { shown, createButton } = setup();
            createButton();
            assert.deepEqual(shown(), [['#ff0000', name === 'ThreeJSRenderer3D' ? 1 : 0.7]]);
        });

        it('a floating joystick can be hidden until it is touched', () => {
            const { manager, shown, touch, createStick } = setup();
            createStick({ floating: true, hideUntilTouched: true });
            manager.update();
            assert.deepEqual(shown(), []);

            touch('touchstart', 1, 150, 100);
            assert.deepEqual(shown(), DEFAULT_STICK);
            touch('touchmove', 1, 192, 100);
            assert.deepEqual(shown(), DEFAULT_STICK);
            assert.equal(manager.getStick('LEFT').x, 1);

            touch('touchend', 1, 192, 100);
            assert.deepEqual(shown(), []);
            touch('touchstart', 2, 50, 300);
            assert.deepEqual(shown(), DEFAULT_STICK);
        });

        it('stays hidden when it is moved or resized', () => {
            const { shown, createStick } = setup();
            const stick = createStick({ floating: true, hideUntilTouched: true });
            stick.position = { x: 50, y: 50 };
            stick.size = 40;
            assert.deepEqual(shown(), []);
        });

        it('other fingers do not hide it', () => {
            const { shown, touch, createStick } = setup();
            createStick({ floating: true, hideUntilTouched: true });
            touch('touchstart', 1, 150, 100);
            touch('touchstart', 2, 50, 300);
            touch('touchend', 2, 50, 300);
            assert.deepEqual(shown(), DEFAULT_STICK);
        });

        it('only floating joysticks can be hidden, players could not find the others', () => {
            const { shown, createStick } = setup();
            createStick({ hideUntilTouched: true });
            assert.deepEqual(shown(), DEFAULT_STICK);
        });
    });
}

it('labels of Three.js buttons have the opacity of the button', () => {
    for (const Renderer of [ThreeJSRenderer, ThreeJSRenderer3D]) {
        const { renderer } = setupThree(Renderer);
        const context = { measureText: () => ({ width: 100 }), fillRect() {}, fillText() {} };
        globalThis.document = { createElement: () => ({ getContext: () => context }) };
        const button = renderer.createVisual('button', { position: AT, size: 30, color: 0, label: 'A', opacity: 0.25 });
        assert.equal(button.children[0].material.opacity, 0.25);
    }
});
