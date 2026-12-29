import { BaseCanvasRenderer } from "./BaseCanvasRenderer.js";

// Draws on several canvases, eg: one per player
export class CompositeCanvasRenderer extends BaseCanvasRenderer {
    constructor() {
        super();
        this.canvases = new Map(); // canvas id -> {canvas, ctx, pixelRatio}
        this.visualToCanvas = new Map(); // visual.id -> canvas id
        this.activeCanvasId = null; // canvas for new visuals, the first one if null
        this._canvasListeners = new Set();
    }
    
    addCanvas(id, canvas) {
        this.canvases.set(id, {
            canvas,
            ctx: canvas.getContext('2d'),
            pixelRatio: 1 // canvas pixels per world unit, set by setSize()
        });
        this._canvasListeners.forEach(callback => callback(canvas));
    }
    
    // Calls back with every canvas added from now on. Returns a function to stop it
    onCanvasAdded(callback) {
        this._canvasListeners.add(callback);
        return () => this._canvasListeners.delete(callback);
    }
    
    // Size of a canvas on the page. It gets enough pixels to look sharp on the screen, while
    // positions and sizes of controls are in page pixels. Use it instead of canvas.width and height
    setSize(canvasId, width, height, pixelRatio = window.devicePixelRatio || 1) {
        const data = this.canvases.get(canvasId);
        if (!data) {
            throw new Error(`No canvas with id "${canvasId}"`);
        }

        data.pixelRatio = pixelRatio;
        this._resizeCanvas(data.canvas, width, height, pixelRatio);
        this.render(); // resizing a canvas clears it
    }
    
    setActiveCanvas(canvasId) {
        this.activeCanvasId = canvasId;
    }
    
    screenToWorld(screenX, screenY) {
        // Find which canvas contains this point
        for (const id of this.canvases.keys()) {
            const { withinBounds, ...position } = this.screenToWorldForCanvas(id, screenX, screenY);
            if (withinBounds) return position;
        }
        return { x: screenX, y: screenY, canvasId: null };
    }

    screenToWorldForCanvas(canvasId, screenX, screenY) {
        const data = this.canvases.get(canvasId);
        if (!data) {
            return null;
        }

        const rect = data.canvas.getBoundingClientRect();
        return {
            ...this._toCanvasPosition(data.canvas, data.pixelRatio, screenX, screenY),
            canvasId,
            withinBounds:
                screenX >= rect.left && screenX <= rect.right &&
                screenY >= rect.top && screenY <= rect.bottom
        };
    }
    
    getCanvas() {
        // Return the active canvas if set, otherwise first canvas
        if (this.activeCanvasId && this.canvases.has(this.activeCanvasId)) {
            return this.canvases.get(this.activeCanvasId).canvas;
        }
        return this.canvases.values().next().value?.canvas;
    }

    getCanvasForVisual(visual) {
        return this.canvases.get(this.visualToCanvas.get(visual?.id))?.canvas ?? this.getCanvas();
    }

    getAllCanvases() {
        return Array.from(this.canvases.values()).map(data => data.canvas);
    }
    
    createVisual(type, options) {
        const visual = super.createVisual(type, options);
        this.visualToCanvas.set(visual.id, this.activeCanvasId || this.canvases.keys().next().value);
        this.render(); // again, now that it has a canvas
        return visual;
    }
    
    removeVisual(visual) {
        this.visualToCanvas.delete(visual?.id);
        super.removeVisual(visual);
    }
    
    render() {
        // Clear all canvases
        for (const { canvas, ctx } of this.canvases.values()) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        
        // Render each visual ONLY on its assigned canvas
        for (const visual of this.visuals.values()) {
            const data = this.canvases.get(this.visualToCanvas.get(visual.id));
            if (data) {
                this._drawVisual(data.ctx, data.pixelRatio, visual);
            }
        }
    }
}
