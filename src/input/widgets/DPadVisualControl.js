import { VisualControl } from './VisualControl.js';
import { lighten } from './ButtonVisualControl.js';
import { StandardMapping } from '../core/StandardMapping.js';

const { DPAD_UP, DPAD_DOWN, DPAD_LEFT, DPAD_RIGHT } = StandardMapping.buttons;
const BUTTONS = { up: DPAD_UP, down: DPAD_DOWN, left: DPAD_LEFT, right: DPAD_RIGHT };

// How much of the way to a direction presses it. Gives the four diagonals and the
// four directions 45 degrees each
const DIAGONAL_REACH = Math.sin(Math.PI / 8);

// D-pad Control. One thumb presses any of its directions, and slides between them
export class DPadVisualControl extends VisualControl {
    constructor(options) {
        super({ ...options, type: 'dpad' });

        this.color = options.color ?? 0x333333;
        this.activeColor = options.activeColor ?? lighten(this.color);
        this.diagonals = options.diagonals ?? true;
        this.deadzone = options.deadzone ?? 0.2; // center that presses nothing, relative to the size

        this.arms = {}; // direction -> visual
        this._pressed = []; // directions
    }

    _createVisual() {
        if (!this.renderer?.createVisual) return;

        for (const direction of Object.keys(BUTTONS)) {
            this.arms[direction] = this.renderer.createVisual('dpad-arm', {
                direction,
                position: this.position,
                size: this.size,
                color: this.color,
                opacity: this.opacity
            });
        }
        this.visual = this.arms.up;
    }

    _getVisuals() {
        return Object.values(this.arms);
    }

    handleTouchStart(touch, screenX, screenY) {
        // It belongs to the finger that grabbed it until that finger lifts
        if (this.touchId !== null) return;

        this.touchId = touch.identifier;
        this._pressTowards(screenX, screenY);
    }

    handleTouchMove(touch, screenX, screenY) {
        if (this.touchId !== touch.identifier) return;

        this._pressTowards(screenX, screenY);
    }

    handleTouchEnd(touch) {
        if (this.touchId !== touch.identifier) return;

        this.touchId = null;
        this._press([]);
    }

    _pressTowards(screenX, screenY) {
        const canvasId = this.renderer.visualToCanvas?.get(this.visual?.id);
        const worldPos = this._getWorldPosition(screenX, screenY, canvasId);
        if (!worldPos) return;

        const right = worldPos.x - this.position.x;
        const up = (worldPos.y - this.position.y) * (this.renderer.yDown ? -1 : 1);
        this._press(this._findDirections(right, up));
    }

    _findDirections(right, up) {
        const distance = Math.hypot(right, up);
        if (distance <= this.deadzone * this.size) return [];

        const horizontal = right > 0 ? 'right' : 'left';
        const vertical = up > 0 ? 'up' : 'down';
        if (!this.diagonals) {
            return [Math.abs(right) > Math.abs(up) ? horizontal : vertical];
        }

        const directions = [];
        if (Math.abs(up) > distance * DIAGONAL_REACH) directions.push(vertical);
        if (Math.abs(right) > distance * DIAGONAL_REACH) directions.push(horizontal);
        return directions;
    }

    _press(directions) {
        const previous = this._pressed;
        this._pressed = directions;

        for (const direction of previous.filter(direction => !directions.includes(direction))) {
            this._highlightArm(direction, false);
            this.emit('release', { buttonIndex: BUTTONS[direction] });
        }
        for (const direction of directions.filter(direction => !previous.includes(direction))) {
            this._highlightArm(direction, true);
            this.emit('press', { buttonIndex: BUTTONS[direction], touchId: this.touchId });
        }
    }

    _highlightArm(direction, pressed) {
        this.renderer?.updateVisual?.(this.arms[direction], {
            color: pressed ? this.activeColor : this.color,
            pressed
        });
    }

    updateVisualState(visualMode = 'touch-only', playerIndex = 0) {
        if (this.touchId !== null) return; // Don't update if being touched

        for (const [direction, buttonIndex] of Object.entries(BUTTONS)) {
            this._highlightArm(direction, this._isShownPressed(buttonIndex, visualMode, playerIndex));
        }
    }
}
