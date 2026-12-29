import { InputDevice } from "./InputDevice.js";
import { Button } from "../core/Button.js";
import { StandardMapping } from "../core/StandardMapping.js";

// Keys are KeyboardEvent.code values: positions on the keyboard, the same on every layout.
// They map to a StandardMapping button name, a button index, or a stick direction
export const DefaultKeys = {
    KeyW: 'LEFT_STICK_UP',
    KeyS: 'LEFT_STICK_DOWN',
    KeyA: 'LEFT_STICK_LEFT',
    KeyD: 'LEFT_STICK_RIGHT',
    ArrowUp: 'LEFT_STICK_UP',
    ArrowDown: 'LEFT_STICK_DOWN',
    ArrowLeft: 'LEFT_STICK_LEFT',
    ArrowRight: 'LEFT_STICK_RIGHT',
    Space: 'A',
    KeyJ: 'X',
    KeyK: 'B',
    KeyL: 'Y',
    KeyQ: 'LB',
    KeyE: 'RB',
    Enter: 'START'
};

const { LEFT_STICK_X, LEFT_STICK_Y, RIGHT_STICK_X, RIGHT_STICK_Y } = StandardMapping.axes;

const STICK_DIRECTIONS = {
    LEFT_STICK_UP: { axis: LEFT_STICK_Y, sign: 1 },
    LEFT_STICK_DOWN: { axis: LEFT_STICK_Y, sign: -1 },
    LEFT_STICK_LEFT: { axis: LEFT_STICK_X, sign: -1 },
    LEFT_STICK_RIGHT: { axis: LEFT_STICK_X, sign: 1 },
    RIGHT_STICK_UP: { axis: RIGHT_STICK_Y, sign: 1 },
    RIGHT_STICK_DOWN: { axis: RIGHT_STICK_Y, sign: -1 },
    RIGHT_STICK_LEFT: { axis: RIGHT_STICK_X, sign: -1 },
    RIGHT_STICK_RIGHT: { axis: RIGHT_STICK_X, sign: 1 }
};

let nextDeviceNumber = 1;

// Keyboard Input Device
export class KeyboardDevice extends InputDevice {
    constructor(options = {}) {
        super('keyboard-' + nextDeviceNumber++);

        // Initialize standard gamepad layout
        this.axes = [0, 0, 0, 0];
        this.buttons = [];
        for (let i = 0; i < 17; i++) {
            this.buttons.push(new Button(i));
        }

        this._targets = new Map(); // key code -> { button } or { axis, sign }
        for (const [code, name] of Object.entries(options.keys ?? DefaultKeys)) {
            this._targets.set(code, this._parseTarget(code, name));
        }
        this._heldKeys = new Set();

        this._onKeyDown = this._handleKeyDown.bind(this);
        this._onKeyUp = this._handleKeyUp.bind(this);
        this._onBlur = this._releaseKeys.bind(this);
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        window.addEventListener('blur', this._onBlur);
    }

    _parseTarget(code, name) {
        if (Object.hasOwn(STICK_DIRECTIONS, name)) return STICK_DIRECTIONS[name];

        const button = Object.hasOwn(StandardMapping.buttons, name) ? StandardMapping.buttons[name] : name;
        if (!Number.isInteger(button) || button < 0) {
            throw new Error(`Key "${code}" is mapped to "${name}", which is not a button or a stick direction`);
        }
        while (this.buttons.length <= button) {
            this.buttons.push(new Button(this.buttons.length));
        }
        return { button };
    }

    _handleKeyDown(event) {
        if (!this._targets.has(event.code) || this._isShortcut(event) || this._isTyping(event)) return;

        event.preventDefault(); // Space and arrows would scroll the page
        if (event.repeat) return;

        this._heldKeys.add(event.code);
        this._applyKeys();
    }

    _handleKeyUp(event) {
        // macOS doesn't report keys released while Cmd is held
        if (event.code?.startsWith('Meta')) {
            this._releaseKeys();
            return;
        }

        if (this._heldKeys.delete(event.code)) {
            event.preventDefault();
            this._applyKeys();
        }
    }

    // Ctrl and Alt can be game keys too, then they don't make a shortcut
    _isShortcut(event) {
        const isGameKey = (key) => this._targets.has(key + 'Left') || this._targets.has(key + 'Right');
        return event.metaKey
            || (event.ctrlKey && !isGameKey('Control'))
            || (event.altKey && !isGameKey('Alt'));
    }

    _isTyping(event) {
        const { target } = event;
        return Boolean(target?.isContentEditable || target?.closest?.('input, textarea, select'));
    }

    _releaseKeys() {
        this._heldKeys.clear();
        this._applyKeys();
    }

    _applyKeys() {
        const held = new Set([...this._heldKeys].map(code => this._targets.get(code)));
        const isHeld = (matches) => [...held].some(matches);

        for (const { button } of this._targets.values()) {
            if (button === undefined) continue;
            const pressed = isHeld(target => target.button === button);
            this.buttons[button].update(pressed, pressed);
        }

        const direction = (axis) =>
            isHeld(target => target.axis === axis && target.sign > 0)
            - isHeld(target => target.axis === axis && target.sign < 0);

        for (const [axisX, axisY] of [[LEFT_STICK_X, LEFT_STICK_Y], [RIGHT_STICK_X, RIGHT_STICK_Y]]) {
            const x = direction(axisX);
            const y = direction(axisY);
            const length = Math.hypot(x, y) || 1; // Diagonals are not faster
            this.axes[axisX] = x / length;
            this.axes[axisY] = y / length;
        }
    }

    dispose() {
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        window.removeEventListener('blur', this._onBlur);
        super.dispose();
    }
}
