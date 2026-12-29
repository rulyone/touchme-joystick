import { VisualControl } from './VisualControl.js';
import { lighten } from './ButtonVisualControl.js';
import { StandardMapping, findButtonIndex } from '../core/StandardMapping.js';
import { DIRECTIONS, DOUBLES, POINT_SLOPE, measureDPadArm } from '../renderers/dpadArm.js';

const { DPAD_UP, DPAD_DOWN, DPAD_LEFT, DPAD_RIGHT } = StandardMapping.buttons;
const BUTTONS = { up: DPAD_UP, down: DPAD_DOWN, left: DPAD_LEFT, right: DPAD_RIGHT };

// How much of the way to a direction presses it. Gives the four diagonals and the
// four directions 45 degrees each
const DIAGONAL_REACH = Math.sin(Math.PI / 8);

// Double arrows start this far before the end of the normal ones, relative to the size. Leaving them
// takes longer, or a thumb between two arrows would press them again and again
const DOUBLE_ENTER = 0.02;
const DOUBLE_LEAVE = 0.18;

function parseButtons(buttons) {
    const parsed = {};
    for (const [direction, button] of Object.entries(buttons)) {
        if (!Object.hasOwn(DIRECTIONS, direction)) {
            throw new Error(`A D-pad has no "${direction}", only ${Object.keys(DIRECTIONS).join(', ')}`);
        }
        parsed[direction] = findButtonIndex(button);
        if (parsed[direction] === null) {
            throw new Error(`"${direction}" of a D-pad is mapped to "${button}", which is not a button`);
        }
    }
    if (Object.keys(parsed).length === 0) {
        throw new Error('A D-pad needs at least one button');
    }
    return parsed;
}

function parseSizes(sizes, buttons) {
    for (const [direction, size] of Object.entries(sizes)) {
        if (!Object.hasOwn(buttons, direction)) {
            throw new Error(`This D-pad has no "${direction}" to change its size`);
        }
        if (!Number.isFinite(size) || size <= 0) {
            throw new Error(`The size of "${direction}" of a D-pad has to be more than 0`);
        }
    }
    return Object.fromEntries(Object.keys(buttons).map(direction => [direction, sizes[direction] ?? 1]));
}

// D-pad Control. A thumb presses any of its directions, and slides between them
export class DPadVisualControl extends VisualControl {
    constructor(options) {
        super({ ...options, type: 'dpad' });

        this.color = options.color ?? 0x333333;
        this.activeColor = options.activeColor ?? lighten(this.color);
        this.diagonals = options.diagonals ?? true;
        this.deadzone = options.deadzone ?? 0.2; // center that presses nothing, relative to the size

        this.buttons = parseButtons(options.buttons ?? BUTTONS); // direction -> button index, it only has these arrows
        this._sizes = parseSizes(options.sizes ?? {}, this.buttons);
        this.arms = {}; // direction -> visual
        this.multiTouch = options.multiTouch ?? false; // every finger presses its own arrow
        this._fingers = new Map(); // touch id -> directions that it presses
    }

    // Of each arrow, relative to the others. The ones that are left out are 1
    set sizes(sizes) {
        this._sizes = parseSizes(sizes, this.buttons);
        this._updateVisuals({ size: this.size, sizes: this._sizes });
    }

    get sizes() {
        return { ...this._sizes };
    }

    _createVisual() {
        if (!this.renderer?.createVisual) return;

        for (const direction of Object.keys(this.buttons)) {
            this.arms[direction] = this.renderer.createVisual('dpad-arm', {
                direction,
                sizes: this._sizes,
                position: this.position,
                size: this.size,
                color: this.color,
                opacity: this.opacity
            });
        }
        this.visual = Object.values(this.arms)[0];
    }

    _getVisuals() {
        return Object.values(this.arms);
    }

    // Double and big arrows are out of the circle that the others are in
    _isOver(screenX, screenY, touchRadius = 0) {
        if (super._isOver(screenX, screenY, touchRadius)) return true;
        if (this._getDistance(screenX, screenY) === Infinity) return false; // on another canvas

        const { right, up } = this._getOffset(screenX, screenY);
        return Object.keys(this.buttons).some(direction => {
            const [dx, dy] = DIRECTIONS[direction];
            const { start, end, halfWidth } = measureDPadArm(direction, this._sizes);
            const along = right * dx + up * dy;
            const side = Math.abs(right * dy - up * dx);
            // The sides of a double arrow start before its center
            const first = direction in DOUBLES ? 0 : start - POINT_SLOPE * halfWidth;
            const beyond = Math.max(first * this.size - along, along - end * this.size, 0);
            return Math.hypot(beyond, Math.max(side - halfWidth * this.size, 0)) <= touchRadius;
        });
    }

    _getExtent(side) {
        // The arms to that side, and half of the width of the ones that go across
        const [sideX, sideY] = DIRECTIONS[side];
        return Math.max(...Object.keys(this.buttons).map(direction => {
            const [dx, dy] = DIRECTIONS[direction];
            const { end, halfWidth } = measureDPadArm(direction, this._sizes);
            const towards = dx * sideX + dy * sideY;
            if (towards === 0) return halfWidth;
            return towards > 0 ? end : 0;
        }));
    }

    handleTouchStart(touch, screenX, screenY) {
        // It belongs to the finger that grabbed it until that finger lifts
        if (this.touchId !== null && !this.multiTouch) return;

        this._fingers.set(touch.identifier, []);
        this.touchId ??= touch.identifier;
        this._pressTowards(touch.identifier, screenX, screenY);
    }

    handleTouchMove(touch, screenX, screenY) {
        if (!this._isHeldBy(touch.identifier)) return;

        this._pressTowards(touch.identifier, screenX, screenY);
    }

    handleTouchEnd(touch) {
        if (!this._isHeldBy(touch.identifier)) return;

        this._press(touch.identifier, []);
        this._fingers.delete(touch.identifier);
        this.touchId = this._fingers.keys().next().value ?? null;
    }

    _isHeldBy(identifier) {
        return this._fingers.has(identifier);
    }

    _pressTowards(identifier, screenX, screenY) {
        const offset = this._getOffset(screenX, screenY);
        if (offset) {
            this._press(identifier, this._findDirections(offset.right, offset.up, this._fingers.get(identifier)));
        }
    }

    // From the center to a point on the screen, or null if that's not in the world
    _getOffset(screenX, screenY) {
        const canvasId = this.renderer.visualToCanvas?.get(this.visual?.id);
        const worldPos = this._getWorldPosition(screenX, screenY, canvasId);
        return worldPos && {
            right: worldPos.x - this.position.x,
            up: (worldPos.y - this.position.y) * (this.renderer.yDown ? -1 : 1)
        };
    }

    _findDirections(right, up, previous) {
        if (Math.hypot(right, up) <= this.deadzone * this.size) return [];

        const sideways = right > 0 ? 'right' : 'left';
        const upwards = up > 0 ? 'up' : 'down';
        const horizontal = this._findArrow(sideways, Math.abs(right), Math.abs(up), previous);
        const vertical = this._findArrow(upwards, Math.abs(up), Math.abs(right), previous);

        // Arrows meet at their inner corners, which aren't at 45 degrees if one of them is wider
        const x = Math.abs(right) / measureDPadArm(vertical ?? upwards, this._sizes).halfWidth;
        const y = Math.abs(up) / measureDPadArm(horizontal ?? sideways, this._sizes).halfWidth;
        const distance = Math.hypot(x, y);
        const directions = [];
        // An arrow also has the space in the center of the ones that are missing next to it
        const isOnlyVertical = !horizontal && x <= this.size;
        const isOnlyHorizontal = !vertical && y <= this.size;
        if (vertical && (y > distance * DIAGONAL_REACH || isOnlyVertical)) directions.push(vertical);
        if (horizontal && (x > distance * DIAGONAL_REACH || isOnlyHorizontal)) directions.push(horizontal);

        if (directions.length === 2 && !this.diagonals) {
            return [x > y ? horizontal : vertical];
        }
        return directions;
    }

    // The double arrow after the tip of the normal one. Undefined if this D-pad doesn't have it
    _findArrow(direction, along, side, previous) {
        const double = DOUBLES[direction];
        if (!(double in this.buttons)) {
            return direction in this.buttons ? direction : undefined;
        }

        // The end of the normal arrow is a point, and the double one goes around it
        const { end } = measureDPadArm(direction, this._sizes);
        const { halfWidth } = measureDPadArm(double, this._sizes);
        const border = (end - (previous.includes(double) ? DOUBLE_LEAVE : DOUBLE_ENTER)) * this.size;
        if (along + POINT_SLOPE * Math.min(side, halfWidth * this.size) >= border) return double;
        return direction in this.buttons ? direction : undefined;
    }

    // Change what a finger presses
    _press(identifier, directions) {
        const previous = this._fingers.get(identifier);
        this._fingers.set(identifier, directions);
        const isHeldByOther = (direction) => [...this._fingers].some(([other, held]) =>
            other !== identifier && held.includes(direction));

        for (const direction of previous) {
            if (!directions.includes(direction) && !isHeldByOther(direction)) {
                this._release(direction);
            }
        }
        for (const direction of directions) {
            if (previous.includes(direction)) continue;

            // Another finger on the same arrow is another tap
            if (isHeldByOther(direction)) {
                this._release(direction);
            }
            this._highlightArm(direction, true);
            this.emit('press', { buttonIndex: this.buttons[direction], touchId: identifier });
        }
    }

    _release(direction) {
        this._highlightArm(direction, false);
        this.emit('release', { buttonIndex: this.buttons[direction] });
    }

    _highlightArm(direction, pressed) {
        this.renderer?.updateVisual?.(this.arms[direction], {
            color: pressed ? this.activeColor : this.color,
            pressed
        });
    }

    updateVisualState(visualMode = 'touch-only', playerIndex = 0) {
        if (this.touchId !== null) return; // Don't update if being touched

        for (const [direction, buttonIndex] of Object.entries(this.buttons)) {
            this._highlightArm(direction, this._isShownPressed(buttonIndex, visualMode, playerIndex));
        }
    }
}
