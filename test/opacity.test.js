import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCanvas, createManager } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';
import { ThreeJSRenderer3D } from '../src/input/renderers/ThreeJSRenderer3D.js';

globalThis.requestAnimationFrame = () => {};

const RENDERERS = {
    Canvas2DRenderer: () => new Canvas2DRenderer(createCanvas()),
    ThreeJSRenderer: () => new ThreeJSRenderer(new THREE.Scene(), new THREE.OrthographicCamera(), { domElement: createCanvas() }),
    ThreeJSRenderer3D: () => new ThreeJSRenderer3D(new THREE.Scene(), new THREE.OrthographicCamera(), { domElement: createCanvas() })
};

for (const [name, create] of Object.entries(RENDERERS)) {
    it(`the opacity of controls can change with ${name}`, () => {
        const renderer = create();
        const manager = createManager();
        const context = { measureText: () => ({ width: 100 }), fillRect() {}, fillText() {} };
        document.createElement = () => ({ getContext: () => context });
        const device = manager.createOnScreenDevice({ renderer });
        const position = { x: 100, y: 100 };
        device.createButton({ id: 'button', position, size: 30, label: 'A' });
        device.createJoystick({ id: 'stick', position, size: 60 });
        device.createDPad({ id: 'dpad', position, size: 60 });

        const visuals = renderer.visuals ? [...renderer.visuals.values()] : renderer.scene.children;
        const opacities = () => {
            const all = visuals.flatMap((visual) => visual.material
                ? [visual, ...visual.children].map(({ material }) => material.transparent ? material.opacity : 1)
                : [visual.opacity]);
            return [...new Set(all)];
        };
        for (const opacity of [0.3, 0, 1, 0.5]) {
            for (const control of device.controls.values()) control.opacity = opacity;
            manager.update(); // draws highlights, which must not reset it
            assert.deepEqual(opacities(), [opacity]);
            assert.equal(device.controls.get('stick').opacity, opacity);
        }
    });
}
