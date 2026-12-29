import { VisualControl } from "./VisualControl.js";
import { applyDeadzone } from "../core/Deadzone.js";
import { Slice } from "../core/Slice.js";
import { parseButtons } from "../core/StandardMapping.js";

const ACTIONS = ['up', 'down', 'left', 'right', 'tap', 'doubleTap'];

// Taps further apart than this are of two thumbs, in pixels of the page
const DOUBLE_TAP_REACH = 100;

// Joystick Control
export class JoystickVisualControl extends VisualControl {
    constructor(options) {
        super({ ...options, type: 'joystick' });

        this.axisX = options.axisX ?? 0;
        this.axisY = options.axisY ?? 1;
        this.deadzone = options.deadzone ?? 0.1;
        this.gateFactor = options.gateFactor ?? 1.1;
        this.color = options.color ?? 0x333333;
        this.knobColor = options.knobColor ?? options.color ?? 0x666666;

        // A floating joystick rests at its position, but comes to any finger that lands in its area.
        // The area is in fractions of the canvas, by default the half on the side of the stick
        this.floating = options.floating ?? false;
        const isRightStick = this.axisX === 2;
        this.area = {
            left: isRightStick ? 0.5 : 0,
            right: isRightStick ? 1 : 0.5,
            top: 0,
            bottom: 1,
            ...options.area
        };
        // Only for floating joysticks, players couldn't find the others
        this.hideUntilTouched = this.floating && (options.hideUntilTouched ?? false);
        // Get dragged along by a thumb that goes further than the knob can
        this.followThumb = options.followThumb ?? false;
        // Buttons that slices and taps press: up, down, left, right, tap and doubleTap -> button index
        this.buttons = parseButtons(options.buttons ?? {}, ACTIONS, 'joystick');
        // How far a thumb goes before it's a slice, in pixels of the page. Less than that is a tap
        this.sliceDistance = options.sliceDistance ?? 16;
        this._slice = null; // of the finger that holds it
        // How long after a tap another one can land to be a double tap, in milliseconds
        this.doubleTapTime = options.doubleTapTime ?? 300;
        this._lastTap = null; // where it was and when it lifted, if the next one can make it double
        this._isMirrored = false;
        this._heldCenter = null; // where the joystick is while it's held, if that's not its position

        // Same as the stick axes: right and up are positive
        this.currentValue = { x: 0, y: 0 };

        this.baseVisual = null;
        this.knobVisual = null;
        this._activeCanvasId = null;

    }

    _moveTo(position) {
        this._position = position;
        
        this._updateBasePosition();
        this._updateKnobPosition();
    }

    _resizeTo(size) {
        this._size = size;
        
        // Update base visual
        if (this.baseVisual && this.renderer) {
            this.renderer.updateVisual(this.baseVisual, {
                innerRadius: size * 0.8,
                outerRadius: size
            });
        }
        
        // Update knob visual
        if (this.knobVisual && this.renderer) {
            this.renderer.updateVisual(this.knobVisual, {
                radius: size * 0.3
            });
        }
        
        // Update knob position with new size
        this._updateKnobPosition();
    }

    _arrange(position, scale, middleX) {
        super._arrange(position, scale);
        // Players can move a floating joystick to the other side, its area goes with it
        this._isMirrored = position !== null
            && (position.x - middleX) * (this._ownPosition.x - middleX) < 0;
    }

    _createVisual() {
        if (this.renderer && this.renderer.createVisual) {
            // Create base ring
            this.baseVisual = this.renderer.createVisual('joystick-base', {
                position: this.position,
                innerRadius: this.size * 0.8,
                outerRadius: this.size,
                color: this.color,
                opacity: this.opacity ?? 0.5,
                visible: !this.hideUntilTouched
            });
            
            // Create knob
            this.knobVisual = this.renderer.createVisual('joystick-knob', {
                position: { ...this.position, z: (this.position.z || 0) + 0.01 },
                radius: this.size * 0.3,
                color: this.knobColor,
                opacity: this.opacity ?? 0.7,
                visible: !this.hideUntilTouched
            });
            this.visual = this.baseVisual;
        }
    }

    // Where the stick is right now, its position unless a finger took it somewhere else
    get _center() {
        return this._heldCenter ?? this._position;
    }

    containsPoint(screenX, screenY, touchRadiusX, touchRadiusY) {
        if (!this.floating) {
            return super.containsPoint(screenX, screenY, touchRadiusX, touchRadiusY);
        }
        if (this._isArranged && this._isOver(screenX, screenY)) {
            return true;
        }

        const canvas = this.renderer.getCanvasForVisual?.(this.baseVisual) ?? this.renderer.getCanvas();
        const rect = canvas.getBoundingClientRect();
        const fromLeft = (screenX - rect.left) / rect.width;
        const x = this._isMirrored ? 1 - fromLeft : fromLeft;
        const y = (screenY - rect.top) / rect.height;
        return x >= this.area.left && x <= this.area.right
            && y >= this.area.top && y <= this.area.bottom;
    }

    handleTouchStart(touch, screenX, screenY, time) {
        // The stick belongs to the finger that grabbed it until that finger lifts
        if (this.touchId !== null) return;

        const expectedCanvasId = this.renderer?.visualToCanvas?.get(this.baseVisual?.id);
        const worldPos = this._getWorldPosition(screenX, screenY, expectedCanvasId);

        if (!worldPos) {
            return;
        }

        if (expectedCanvasId && worldPos.canvasId && worldPos.canvasId !== expectedCanvasId) {
            return;
        }

        this.touchId = touch.identifier;
        this._activeCanvasId = expectedCanvasId || worldPos.canvasId || null;
        this._slice = new Slice(screenX, screenY, time, this.sliceDistance);

        if (this.floating) {
            this._heldCenter = { ...this._position, x: worldPos.x, y: worldPos.y };
            this._updateBasePosition();
            this._updateVisibility();
        }

        // Thumbs also reach the stick from outside of the ring, it stays centered until they move
        const offset = this._getOffset(worldPos);
        if (Math.hypot(offset.x, offset.y) <= this.size) {
            this._setValueFromOffset(offset, time);
        }

        this.isActive = true;
    }

    handleTouchMove(touch, screenX, screenY, time) {
        if (this.touchId !== touch.identifier) return;

        this._tiltTowards(screenX, screenY, time);

        // The game can release the joystick while it hears about the change
        const sliceTime = this._slice?.move(screenX, screenY, time) ?? null;
        if (sliceTime !== null) {
            const { direction } = this._slice;
            this._press(direction);
            this.emit('slice', { direction, time: sliceTime });
        }
    }

    _tiltTowards(screenX, screenY, time) {
        const targetCanvasId = this._activeCanvasId || this.renderer?.visualToCanvas?.get(this.baseVisual?.id);
        const worldPos = this._getWorldPosition(screenX, screenY, targetCanvasId);

        if (!worldPos) {
            return;
        }

        if (this.followThumb) {
            this._follow(worldPos);
        }
        this._setValueFromOffset(this._getOffset(worldPos), time);
    }

    // Move just enough to have the thumb at full tilt, so it can turn around right away
    _follow({ x, y }) {
        const center = this._center;
        const distance = Math.hypot(x - center.x, y - center.y);
        const maxDist = this.size * 0.7;
        if (distance <= maxDist) return;

        const step = 1 - maxDist / distance;
        this._heldCenter = {
            ...center,
            x: center.x + (x - center.x) * step,
            y: center.y + (y - center.y) * step
        };
        this._updateBasePosition();
    }

    _press(action) {
        if (action in this.buttons) {
            this.emit('press', { buttonIndex: this.buttons[action], touchId: this.touchId });
        }
    }

    _release(action) {
        if (action in this.buttons) {
            this.emit('release', { buttonIndex: this.buttons[action] });
        }
    }

    _setValueFromOffset({ x: offsetX, y: offsetY }, time) {
        const maxDist = this.size * 0.7;
        
        // Start with circular coordinates, 1 is as far as the knob goes
        const reach = Math.max(Math.hypot(offsetX, offsetY), maxDist);
        let x = offsetX / reach;
        let y = offsetY / reach;
        
        // Apply the "rounded rectangle" transformation
        // Factor between 1.0 (circle) and 1.414 (square)
        // 1.1 gives a nice rounded rectangle like PS4/Xbox controllers
        const mFactor = this.gateFactor;
        
        x *= mFactor;
        y *= mFactor;
        
        // Clamp back to -1 to 1 range
        x = Math.max(-1, Math.min(1, x));
        y = Math.max(-1, Math.min(1, y));
        
        this.currentValue = applyDeadzone(x, y, this.deadzone);

        this._updateKnobPosition();

        this.emit('change', {
            axisX: this.axisX,
            axisY: this.axisY,
            x: this.currentValue.x,
            y: this.currentValue.y,
            time
        });
    }

    // Without a liftTime the player didn't lift the thumb: the browser or the game took it away
    handleTouchEnd(touch, liftTime) {
        if (this.touchId === touch.identifier) {
            const { direction, landing } = this._slice;
            const canceled = liftTime === undefined;
            const time = liftTime ?? performance.now();
            const isTap = direction === null && !canceled;
            const doubleTap = isTap && this._isSoonAfterTap(landing);
            this._lastTap = isTap && !doubleTap ? { x: landing.x, y: landing.y, time } : null;
            this._slice = null;
            this.touchId = null;
            this.isActive = false;
            this.currentValue = { x: 0, y: 0 };
            this._activeCanvasId = null;

            if (this._heldCenter) {
                this._heldCenter = null;
                this._updateBasePosition();
                this._updateVisibility();
            }
            this._updateKnobPosition();

            this.emit('change', {
                axisX: this.axisX,
                axisY: this.axisY,
                x: 0,
                y: 0,
                time
            });

            if (direction !== null) {
                this._release(direction);
            } else if (isTap) {
                // Without a button for double taps, they are two taps
                const action = doubleTap && 'doubleTap' in this.buttons ? 'doubleTap' : 'tap';
                this._press(action);
                this._release(action);
            }
            this.emit('lift', { direction, canceled, doubleTap, time });
        }
    }

    _isSoonAfterTap({ x, y, time }) {
        const tap = this._lastTap;
        return tap !== null
            && time - tap.time <= this.doubleTapTime
            && Math.hypot(x - tap.x, y - tap.y) <= DOUBLE_TAP_REACH;
    }

    _updateVisibility() {
        const isWaiting = this.hideUntilTouched && this.touchId === null && !this.parentDevice?.editing;
        this._updateVisuals({ visible: this._isAvailable() && !isWaiting });
    }

    _updateBasePosition() {
        if (this.baseVisual && this.renderer) {
            this.renderer.updateVisual(this.baseVisual, {
                position: this._center
            });
        }
    }

    _updateKnobPosition() {
        if (this.knobVisual && this.renderer && this.renderer.updateVisual) {
            const maxDist = this.size * 0.7;
            const up = this.renderer.yDown ? -1 : 1;
            this.renderer.updateVisual(this.knobVisual, {
                position: {
                    x: this._center.x + this.currentValue.x * maxDist,
                    y: this._center.y + this.currentValue.y * maxDist * up,
                    z: (this._center.z || 0) + 0.01
                }
            });
        }
    }

    updateVisualState(visualMode = 'touch-only', playerIndex = 0) {
        if (this.touchId !== null) return; // Don't update if being touched
        
        let x = 0, y = 0;
        
        switch(visualMode) {
            case 'all-inputs':
                // Show input from ANY device
                if (this.inputManager) {
                    const stick = this.axisX === 0 ? 'LEFT' : 'RIGHT';
                    const stickValue = this.inputManager.getStick(stick);
                    x = stickValue.x;
                    y = stickValue.y;
                }
                break;
                
            case 'player-device':
                // Show input from specific player's device
                if (this.inputManager) {
                    const stick = this.axisX === 0 ? 'LEFT' : 'RIGHT';
                    const stickValue = this.inputManager.getStickForPlayer(stick, playerIndex);
                    x = stickValue.x;
                    y = stickValue.y;
                }
                break;
                
            case 'touch-only':
            default:
                // Only show touch input (use parentDevice state)
                if (this.parentDevice) {
                    x = this.parentDevice.axes[this.axisX] || 0;
                    y = this.parentDevice.axes[this.axisY] || 0;
                }
                break;
        }
        
        this.currentValue.x = x;
        this.currentValue.y = y;
        this._updateKnobPosition();
    }

    // Offset from the center of the stick, with up as positive
    _getOffset(worldPos) {
        return {
            x: worldPos.x - this._center.x,
            y: this.renderer.yDown
                ? this._center.y - worldPos.y
                : worldPos.y - this._center.y
        };
    }

    _getVisuals() {
        return [this.baseVisual, this.knobVisual];
    }

}
