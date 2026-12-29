import { AbstractRenderer } from "./AbstractRenderer.js";

export class Canvas2DRenderer extends AbstractRenderer {
    constructor(canvas) {
        super();
        this.yDown = true;
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.visuals = new Map();
        this._renderPending = false;
        this.pixelRatio = 1; // canvas pixels per world unit, set by setSize()
    }
    
    // Size of the canvas on the page. It gets enough pixels to look sharp on the screen, while
    // positions and sizes of controls are in page pixels. Use it instead of canvas.width and height
    setSize(width, height, pixelRatio = window.devicePixelRatio || 1) {
        this.pixelRatio = pixelRatio;
        this.canvas.width = Math.round(width * pixelRatio);
        this.canvas.height = Math.round(height * pixelRatio);
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
        this.render(); // resizing a canvas clears it
    }
    
    screenToWorld(screenX, screenY) {
        const rect = this._getContentRect(this.canvas);
        const scaleX = this.canvas.width / rect.width / this.pixelRatio;
        const scaleY = this.canvas.height / rect.height / this.pixelRatio;

        return {
            x: (screenX - rect.left) * scaleX,
            y: (screenY - rect.top) * scaleY,
            canvasId: 'single'
        };
    }
    
    getCanvas() {
        return this.canvas;
    }
    
    // Helper to convert hex numbers to CSS color strings
    _toColorString(color) {
        if (typeof color === 'string') return color;
        if (typeof color === 'number') {
            return '#' + color.toString(16).padStart(6, '0');
        }
        return '#4444ff'; // default
    }
    
    createVisual(type, options) {
        const visual = {
            type,
            ...options,
            id: Date.now() + Math.random()
        };
        
        this.visuals.set(visual.id, visual);
        this.render();
        return visual;
    }
    
    updateVisual(visual, properties) {
        if (!visual || !this.visuals.has(visual.id)) return;
        
        Object.assign(visual, properties);
        // Batch render calls using requestAnimationFrame
        if (!this._renderPending) {
            this._renderPending = true;
            requestAnimationFrame(() => {
                this.render();
                this._renderPending = false;
            });
        }
    }
    
    removeVisual(visual) {
        if (visual && this.visuals.has(visual.id)) {
            this.visuals.delete(visual.id);
            this.render();
        }
    }
    
    render() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        for (const visual of this.visuals.values()) {
            if (visual.visible === false) continue;
            
            this.ctx.save();
            this.ctx.scale(this.pixelRatio, this.pixelRatio);
            
            switch(visual.type) {
                case 'button':
                    this.ctx.fillStyle = this._toColorString(visual.color);
                    this.ctx.globalAlpha = visual.opacity ?? 0.7;
                    this.ctx.beginPath();
                    this.ctx.arc(
                        visual.position.x,
                        visual.position.y,
                        visual.size * (visual.scale ?? 1),
                        0,
                        Math.PI * 2
                    );
                    this.ctx.fill();
                    
                    // Draw label
                    if (visual.label) {
                        this.ctx.fillStyle = this._toColorString(visual.labelColor ?? '#ffffff');
                        this.ctx.font = `bold ${visual.size * 1}px Arial`;
                        this.ctx.textAlign = 'center';
                        this.ctx.textBaseline = 'middle';
                        this.ctx.fillText(visual.label, visual.position.x, visual.position.y);
                    }
                    break;
                    
                case 'joystick-base':
                    this.ctx.strokeStyle = this._toColorString(visual.color);
                    this.ctx.lineWidth = visual.outerRadius - visual.innerRadius;
                    this.ctx.globalAlpha = visual.opacity ?? 0.5;
                    this.ctx.beginPath();
                    this.ctx.arc(
                        visual.position.x,
                        visual.position.y,
                        (visual.innerRadius + visual.outerRadius) / 2,
                        0,
                        Math.PI * 2
                    );
                    this.ctx.stroke();
                    break;
                    
                case 'joystick-knob':
                    this.ctx.fillStyle = this._toColorString(visual.color);
                    this.ctx.globalAlpha = visual.opacity ?? 0.7;
                    this.ctx.beginPath();
                    this.ctx.arc(
                        visual.position.x,
                        visual.position.y,
                        visual.radius,
                        0,
                        Math.PI * 2
                    );
                    this.ctx.fill();
                    break;
                default:
                    // Skip unknown types - makes it extensible
                    break;
            }
            
            this.ctx.restore();
        }
    }
}