import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';

// 400x400 of content inside of a border. A CSS transform can make all of it bigger on the page
function createBorderedCanvas({ x, y, right, bottom, zoom = 1 }) {
    const [width, height] = [x + 400 + right, y + 400 + bottom];
    const rect = { left: 50, top: 30, width: width * zoom, height: height * zoom };
    return Object.assign(createCanvas(), {
        clientLeft: x, clientTop: y, clientWidth: 400, clientHeight: 400, offsetWidth: width, offsetHeight: height,
        getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height })
    });
}

// Each one returns how to find the position in the content, from its top left corner
const RENDERERS = {
    Canvas2DRenderer: (canvas) => {
        const renderer = new Canvas2DRenderer(canvas);
        return (x, y) => renderer.screenToWorld(x, y);
    },
    'CompositeCanvasRenderer.screenToWorld()': (canvas) => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return (x, y) => renderer.screenToWorld(x, y);
    },
    'CompositeCanvasRenderer.screenToWorldForCanvas()': (canvas) => {
        const renderer = new CompositeCanvasRenderer();
        renderer.addCanvas('main', canvas);
        return (x, y) => renderer.screenToWorldForCanvas('main', x, y);
    },
    ThreeJSRenderer: (canvas) => {
        const camera = new THREE.OrthographicCamera(0, 400, 0, -400, 0.1, 1000);
        camera.position.z = 100;
        camera.updateMatrixWorld();
        const renderer = new ThreeJSRenderer(new THREE.Scene(), camera, { domElement: canvas });
        return (x, y) => {
            const position = renderer.screenToWorld(x, y);
            return { x: position.x, y: -position.y };
        };
    }
};

describe('touches on a canvas with a CSS border', () => {
    for (const [name, create] of Object.entries(RENDERERS)) {
        for (const [borderName, border] of Object.entries({
            'an even border': { x: 10, y: 10, right: 10, bottom: 10 },
            'a border on one side': { x: 25, y: 0, right: 0, bottom: 0 },
            'a border and a CSS transform': { x: 10, y: 10, right: 10, bottom: 10, zoom: 1.5 },
            'no border': { x: 0, y: 0, right: 0, bottom: 0 }
        })) {
            it(`${name} with ${borderName}`, () => {
                const { zoom = 1 } = border;
                const find = create(createBorderedCanvas(border));
                for (const [x, y] of [[0, 0], [200, 200], [400, 400], [70, 310]]) {
                    const actual = find(50 + (border.x + x) * zoom, 30 + (border.y + y) * zoom);
                    assert.ok(Math.hypot(actual.x - x, actual.y - y) < 1e-6,
                        `expected ${x},${y} but got ${actual.x},${actual.y}`);
                }
            });
        }
    }
});
