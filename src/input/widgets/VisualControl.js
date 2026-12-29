import { EventEmitter } from "../core/EventEmitter.js";

// Generic control base class
export class VisualControl extends EventEmitter {
    constructor(options = {}) {
        super();

        // Enforce unique ID
        if (!options.id) {
            throw new Error('Control requires an id option. Must be unique');
        }

        if (!options.position) {
            throw new Error('Control requires a position option with {x, y} coordinates');
        }

        this.id = options.id;
        this.type = options.type ?? 'button';
        this.renderer = options.renderer;

        this._position = options.position;
        this._size = options.size ?? 1;
        // Where the game wants the control, the player can have it somewhere else
        this._ownPosition = this._position;
        this._ownSize = this._size;
        this._isArranged = false;
        this._scale = 1;
        this._opacity = options.opacity; // each renderer has its own default
        this._visible = options.visible ?? true;

        this.visual = null;
        this.touchId = null;
        this.isActive = false;

    }

    set position(newPos) {
        this._ownPosition = newPos;
        if (!this._isArranged) {
            this._moveTo(newPos);
        }
    }

    get position() {
        return this._position;
    }

    set size(newSize) {
        this._ownSize = newSize;
        this._resizeTo(newSize * this._scale);
    }

    get size() {
        return this._size;
    }

    _moveTo(position) {
        this._position = position;
        this._updateVisuals({ position });
    }

    _resizeTo(size) {
        this._size = size;
        this._updateVisuals({ size });
    }

    // Put the control where the player wants it, or back to its own position if that's null
    _arrange(position, scale) {
        const { x, y } = position ?? this._ownPosition;
        this._isArranged = position !== null;
        if (x !== this._position.x || y !== this._position.y) {
            this._moveTo({ ...this._ownPosition, x, y });
        }
        if (scale !== this._scale) {
            this._scale = scale;
            this._resizeTo(this._ownSize * scale);
        }
    }

    set opacity(newOpacity) {
        this._opacity = newOpacity;
        this._updateVisuals({ opacity: newOpacity });
    }

    get opacity() {
        return this._opacity;
    }

    // Players can't press hidden controls. Hiding the device hides all of its controls too
    set visible(visible) {
        this._visible = visible;
        if (!visible) {
            this.parentDevice?._releaseControl(this);
        }
        this._updateVisibility();
    }

    get visible() {
        return this._visible;
    }

    _isAvailable() {
        if (this.parentDevice?.editing) return true; // players also arrange the hidden ones

        return this._visible && (this.parentDevice?.visible ?? true);
    }

    _updateVisibility() {
        this._updateVisuals({ visible: this._isAvailable() });
    }

    // Everything the renderer draws for this control
    _getVisuals() {
        return [this.visual];
    }

    _updateVisuals(properties) {
        for (const visual of this._getVisuals()) {
            if (visual) this.renderer?.updateVisual(visual, properties);
        }
    }

    _createVisual() {

        if (this.renderer && this.renderer.createVisual) {
            this.visual = this.renderer.createVisual(this.type, {
                position: this.position,
                size: this.size,
                color: this.color,
                opacity: this.opacity,
                label: this.label,
                labelColor: this.labelColor
            });
        }
    }

    containsPoint(screenX, screenY, touchRadiusX = 0, touchRadiusY = 0) {
        return this._isOver(screenX, screenY, Math.max(touchRadiusX, touchRadiusY));
    }

    _isOver(screenX, screenY, touchRadius = 0) {
        return this._getDistance(screenX, screenY) <= this.size + touchRadius;
    }

    // How far it's drawn from its center to the left, right, up or down. Relative to the size
    _getExtent(side) {
        return 1;
    }

    // From the center of the control, in world units. Infinity on another canvas
    _getDistance(screenX, screenY) {
        if (!this.renderer) return Infinity;
        const controlCanvasId = this.renderer.visualToCanvas?.get(this.visual?.id);

        let worldPos = null;
        if (controlCanvasId && typeof this.renderer.screenToWorldForCanvas === 'function') {
            worldPos = this.renderer.screenToWorldForCanvas(controlCanvasId, screenX, screenY);
            if (worldPos && worldPos.withinBounds === false) {
                return Infinity;
            }
        }

        if (!worldPos) {
            worldPos = this.renderer.screenToWorld(screenX, screenY);

            if (controlCanvasId && worldPos.canvasId && worldPos.canvasId !== controlCanvasId) {
                return Infinity;
            }
        }

        if (!worldPos) {
            return Infinity;
        }

        const dx = worldPos.x - this.position.x;
        const dy = worldPos.y - this.position.y;
        
        return Math.sqrt(dx * dx + dy * dy);
    }

    _getWorldPosition(screenX, screenY, canvasId) {
        if (canvasId && typeof this.renderer?.screenToWorldForCanvas === 'function') {
            const pos = this.renderer.screenToWorldForCanvas(canvasId, screenX, screenY);
            if (pos) {
                return pos;
            }
        }

        return this.renderer?.screenToWorld?.(screenX, screenY) || null;
    }

    updateVisualState() {
        // Override in subclasses
    }

    // Whether a button has to look pressed while nobody touches this control
    _isShownPressed(buttonIndex, visualMode, playerIndex) {
        switch(visualMode) {
            case 'all-inputs':
                // Show input from ANY device
                return this.inputManager?.isButtonPressed(buttonIndex) ?? false;

            case 'player-device':
                // Show input from the devices of a player
                return this.inputManager?.isButtonPressedForPlayer(buttonIndex, playerIndex) ?? false;

            case 'touch-only':
            default:
                // Only show touch input
                return this.parentDevice?.buttons[buttonIndex]?.pressed ?? false;
        }
    }

    _isHeldBy(identifier) {
        return this.touchId === identifier;
    }

    handleTouchStart(touch, screenX, screenY) {
        // Override in subclasses
    }

    handleTouchMove(touch, screenX, screenY) {
        // Override in subclasses
    }

    handleTouchEnd(touch) {
        // Override in subclasses
    }

    setHighlight(active) {
        if (this.renderer && this.renderer.updateVisual) {
            this.renderer.updateVisual(this.visual, {
                color: active ? this.activeColor : this.color,
                scale: active ? 1.2 : 1.0
            });
        }
    }

    dispose() {
        if (this.renderer && this.renderer.removeVisual) {
            this._getVisuals().forEach(visual => this.renderer.removeVisual(visual));
        }
    }

}
