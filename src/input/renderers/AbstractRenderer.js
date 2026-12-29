export class AbstractRenderer {
    constructor() {
        // Set to true if y grows downwards in this renderer's world, like in a canvas.
        // Sticks always report up as +1, this tells them which way up is
        this.yDown = false;
    }
    
    // Convert screen coordinates to world coordinates {x, y}, or null if there is no such point
    screenToWorld(screenX, screenY) {
        throw new Error('screenToWorld must be implemented by subclass');
    }
    
    // Get canvas element
    getCanvas() {
        throw new Error('getCanvas must be implemented by subclass');
    }
    
    // Canvas a visual is drawn on, for renderers with more than one
    getCanvasForVisual(visual) {
        return this.getCanvas();
    }
    
    // Visual methods (optional for renderers to implement)
    createVisual(type, options) { return null; }
    updateVisual(visual, properties) { }
    removeVisual(visual) { }
    setUITouchActive(active) {} //useful to disable certain behaviors like OrbitControls if touching a button
}