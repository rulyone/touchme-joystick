import { ThreeJSRenderer3D } from "./ThreeJSRenderer3D.js";

// Same as ThreeJSRenderer3D, but pauses window.controls (eg: OrbitControls) while a control is touched
export class ThreeJSRenderer3DPerspective extends ThreeJSRenderer3D {
    // To disable OrbitControls if eg: a button is being touched
    setUITouchActive(active) {
        // Store reference to controls if provided
        if (window.controls) {
            window.controls.enabled = !active;
        }
    }
}

// Name used before this class had its own
export { ThreeJSRenderer3DPerspective as ThreeJSRenderer };
