import { AbstractRenderer } from "./AbstractRenderer.js";
import { traceDPadArm } from "./dpadArm.js";

let nextVisualId = 1;

// What the renderers for 2D canvases have in common. They have to implement render()
export class BaseCanvasRenderer extends AbstractRenderer {
    constructor() {
        super();
        this.yDown = true;
        this.visuals = new Map();
        this._renderPending = false;
    }
    
    render() {
        throw new Error('render must be implemented by subclass');
    }
    
    createVisual(type, options) {
        const visual = {
            type,
            ...options,
            id: nextVisualId++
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
    
    // Give a canvas a size on the page, and enough pixels to look sharp on the screen
    _resizeCanvas(canvas, width, height, pixelRatio) {
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
    }
    
    // Position on a canvas of a point of the screen
    _toCanvasPosition(canvas, pixelRatio, screenX, screenY) {
        const rect = this._getContentRect(canvas);
        return {
            x: (screenX - rect.left) * canvas.width / rect.width / pixelRatio,
            y: (screenY - rect.top) * canvas.height / rect.height / pixelRatio
        };
    }
    
    // Helper to convert hex numbers to CSS color strings
    _toColorString(color) {
        if (typeof color === 'string') return color;
        if (typeof color === 'number') {
            return '#' + color.toString(16).padStart(6, '0');
        }
        return '#4444ff'; // default
    }
    
    _drawVisual(ctx, pixelRatio, visual) {
        if (visual.visible === false) return;
        
        const drawCircle = (radius) => {
            ctx.beginPath();
            ctx.arc(visual.position.x, visual.position.y, radius, 0, Math.PI * 2);
        };
        
        ctx.save();
        ctx.scale(pixelRatio, pixelRatio);
        
        switch(visual.type) {
            case 'button':
                ctx.fillStyle = this._toColorString(visual.color);
                ctx.globalAlpha = visual.opacity ?? 0.7;
                drawCircle(visual.size * (visual.scale ?? 1));
                ctx.fill();
                
                if (visual.label) {
                    ctx.fillStyle = this._toColorString(visual.labelColor ?? '#ffffff');
                    ctx.font = `bold ${visual.size}px Arial`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(visual.label, visual.position.x, visual.position.y);
                }
                break;
                
            case 'joystick-base':
                ctx.strokeStyle = this._toColorString(visual.color);
                ctx.lineWidth = visual.outerRadius - visual.innerRadius;
                ctx.globalAlpha = visual.opacity ?? 0.5;
                drawCircle((visual.innerRadius + visual.outerRadius) / 2);
                ctx.stroke();
                break;
                
            case 'joystick-knob':
                ctx.fillStyle = this._toColorString(visual.color);
                ctx.globalAlpha = visual.opacity ?? 0.7;
                drawCircle(visual.radius);
                ctx.fill();
                break;
                
            case 'dpad-arm':
                ctx.fillStyle = this._toColorString(visual.color);
                ctx.globalAlpha = visual.opacity ?? 0.7;
                ctx.beginPath();
                traceDPadArm(ctx, visual.direction, visual.position.x, visual.position.y, visual.size, this.yDown);
                ctx.fill();
                break;
                
            // Skip unknown types - makes it extensible
        }
        
        ctx.restore();
    }
}
