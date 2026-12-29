import { BaseCanvasRenderer } from "./BaseCanvasRenderer.js";

export class Canvas2DRenderer extends BaseCanvasRenderer {
    constructor(canvas) {
        super();
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.pixelRatio = 1; // canvas pixels per world unit, set by setSize()
    }
    
    // Size of the canvas on the page. It gets enough pixels to look sharp on the screen, while
    // positions and sizes of controls are in page pixels. Use it instead of canvas.width and height
    setSize(width, height, pixelRatio = window.devicePixelRatio || 1) {
        this.pixelRatio = pixelRatio;
        this._resizeCanvas(this.canvas, width, height, pixelRatio);
        this.render(); // resizing a canvas clears it
    }
    
    screenToWorld(screenX, screenY) {
        return {
            ...this._toCanvasPosition(this.canvas, this.pixelRatio, screenX, screenY),
            canvasId: 'single'
        };
    }
    
    getCanvas() {
        return this.canvas;
    }
    
    render() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        for (const visual of this.visuals.values()) {
            this._drawVisual(this.ctx, this.pixelRatio, visual);
        }
    }
}
