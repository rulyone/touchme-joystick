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
    
    // Where the content of a canvas is on the page, {left, top, width, height}. Unlike
    // getBoundingClientRect() it leaves out the CSS border, nothing is drawn there
    _getContentRect(canvas) {
        const rect = canvas.getBoundingClientRect();
        if (!canvas.offsetWidth || !canvas.offsetHeight) return rect;
        
        // The rect includes CSS transforms, the other sizes don't
        const zoomX = rect.width / canvas.offsetWidth;
        const zoomY = rect.height / canvas.offsetHeight;
        return {
            left: rect.left + canvas.clientLeft * zoomX,
            top: rect.top + canvas.clientTop * zoomY,
            width: canvas.clientWidth * zoomX,
            height: canvas.clientHeight * zoomY
        };
    }
    
    // Canvas a visual is drawn on, for renderers with more than one
    getCanvasForVisual(visual) {
        return this.getCanvas();
    }
    
    // Visual methods (optional for renderers to implement).
    // Types are button, joystick-base, joystick-knob and dpad-arm. A D-pad has an arm for each direction,
    // sizes has the relative size of all of them.
    // Don't draw a visual while its visible property is false
    createVisual(type, options) { return null; }
    updateVisual(visual, properties) { }
    removeVisual(visual) { }
    setUITouchActive(active) {} //useful to disable certain behaviors like OrbitControls if touching a button
}