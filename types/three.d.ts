import type { Camera, Scene } from 'three';
import { AbstractRenderer } from './index.js';

/** Flat controls on the Z=0 plane of the scene. */
export class ThreeJSRenderer extends AbstractRenderer {
    /** The renderer is your WebGLRenderer, or any other with a canvas. */
    constructor(scene: Scene, camera: Camera, renderer: { domElement: HTMLCanvasElement });

    readonly scene: Scene;
    camera: Camera;

    getAllCanvases(): HTMLCanvasElement[];
}

/** Same as ThreeJSRenderer, with solid buttons. The scene needs lights. */
export class ThreeJSRenderer3D extends ThreeJSRenderer {}

/** Same as ThreeJSRenderer3D, but pauses window.controls (eg: OrbitControls) while a control is touched. */
export class ThreeJSRenderer3DPerspective extends ThreeJSRenderer3D {}
