import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, createManager } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';

globalThis.requestAnimationFrame = () => {};

// Each one returns a renderer for a canvas that takes 400x400 screen pixels
const RENDERERS = {
    Canvas2DRenderer: (canvas) => {
        const renderer = new Canvas2DRenderer(canvas);
        return { renderer, setSize: (...size) => renderer.setSize(...size) };
    },
    CompositeCanvasRenderer: (canvas) => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return { renderer, setSize: (...size) => renderer.setSize('main', ...size) };
    }
};

const BUTTON_AT = { x: 200, y: 200 };
const SIZE = 30;
const THUMB = 20;

for (const [name, create] of Object.entries(RENDERERS)) {
    describe(`${name}.setSize()`, () => {
        const setup = () => {
            const manager = createManager(); // also replaces window
            const canvas = createCanvas();
            const scales = [];
            const context = new Proxy({}, {
                get: (_, method) => (...args) => { if (method === 'scale') scales.push(args); },
                set: () => true
            });
            canvas.getContext = () => context;
            const { renderer, setSize } = create(canvas);
            const device = manager.createOnScreenDevice({ renderer });
            const button = device.createButton({ id: 'a', position: BUTTON_AT, size: SIZE, buttonIndex: 0 });
            const reaches = (distance) =>
                button.containsPoint(BUTTON_AT.x + distance, BUTTON_AT.y, THUMB, THUMB);
            return { canvas, renderer, setSize, reaches, scales };
        };

        it('gives the canvas more pixels, but the same size on screen', () => {
            const { canvas, setSize } = setup();
            setSize(400, 300, 2.5);
            assert.deepEqual([canvas.width, canvas.height], [1000, 750]);
            assert.deepEqual([canvas.style.width, canvas.style.height], ['400px', '300px']);
        });

        it('uses the pixel ratio of the screen by default', () => {
            const { canvas, setSize } = setup();
            window.devicePixelRatio = 3;
            setSize(400, 400);
            assert.equal(canvas.width, 1200);
        });

        for (const ratio of [1, 2, 3]) {
            it(`keeps positions, sizes and the thumb in screen pixels at ${ratio}x`, () => {
                const { renderer, setSize, reaches, scales } = setup();
                setSize(400, 400, ratio);
                const { x, y } = renderer.screenToWorld(120, 80);
                assert.deepEqual([Math.round(x), Math.round(y)], [120, 80]);
                assert.equal(reaches(SIZE + THUMB - 1), true);
                assert.equal(reaches(SIZE + THUMB + 1), false);
                assert.deepEqual(scales.at(-1), [ratio, ratio]); // and draws them that big
            });
        }

        it('is optional, positions are canvas pixels without it', () => {
            const { canvas, renderer, scales } = setup();
            canvas.width = canvas.height = 800;
            const { x, y } = renderer.screenToWorld(120, 80);
            assert.deepEqual([x, y], [240, 160]);
            assert.deepEqual(scales.at(-1), [1, 1]);
        });
    });
}

it('CompositeCanvasRenderer.setSize() only changes its canvas', () => {
    const [one, two] = [createCanvas(), createCanvas({ top: 500 })];
    const renderer = new CompositeCanvasRenderer();
    renderer.addCanvas('one', one);
    renderer.addCanvas('two', two);
    renderer.setSize('two', 400, 400, 3);

    assert.deepEqual([one.width, two.width], [400, 1200]);
    assert.equal(renderer.screenToWorld(100, 100).x, 100);
    assert.equal(renderer.screenToWorldForCanvas('two', 100, 600).x, 100);
    assert.throws(() => renderer.setSize('three', 400, 400), /three/);
});
