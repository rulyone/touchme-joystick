import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, createManager } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';

globalThis.requestAnimationFrame = () => {};

const RENDERERS = {
    Canvas2DRenderer: () => new Canvas2DRenderer(createCanvas()),
    CompositeCanvasRenderer: () => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', createCanvas());
        return renderer;
    }
};

for (const [name, create] of Object.entries(RENDERERS)) {
    it(`${name} draws every control, even if they are created at the same time`, (t) => {
        // Ids used to come from these, and two equal ones left a control out
        t.mock.method(Date, 'now', () => 1800000000000);
        t.mock.method(Math, 'random', () => 0.5);
        const renderer = create();
        const device = createManager().createOnScreenDevice({ renderer });
        const position = { x: 100, y: 100 };
        device.createButton({ id: 'button', position, size: 30 });
        device.createJoystick({ id: 'stick', position, size: 60 });
        device.createDPad({ id: 'dpad', position, size: 60 });
        assert.equal(renderer.visuals.size, 1 + 2 + 4);
        device.removeControl('button');
        assert.equal(renderer.visuals.size, 2 + 4);
    });
}
