import { InputDevice } from "./InputDevice.js";
import { LayoutEditor } from "./LayoutEditor.js";
import { JoystickVisualControl } from "../widgets/JoystickVisualControl.js";
import { ButtonVisualControl } from "../widgets/ButtonVisualControl.js";
import { DPadVisualControl } from "../widgets/DPadVisualControl.js";
import { Button } from "../core/Button.js";

const PRESS_VIBRATION = 15; // milliseconds

let nextDeviceNumber = 1;

// Touch Input Device
export class OnScreenDevice extends InputDevice {
    constructor(options = {}) {
        super('touch-' + nextDeviceNumber++);

        this.renderer = options.renderer;
        this.inputManager = options.inputManager;

        this.thumbRadius = options.thumbRadius ?? 20;
        // If you want a perfectly rounded stick, use 1.0
        // If you want to emulate how PS4 stick behaves, use ~1.1
        // If you want to have a squared stick, use 1.414
        // Other values can give some weird behaviors, up to you how to manage this
        this.stickGateFactor = options.stickGateFactor ?? 1.1;
        // Whether a thumb that holds a joystick or a D-pad also presses the buttons it slides over
        this.stickPressesButtons = options.stickPressesButtons ?? false;
        // Whether the phone vibrates when a button is pressed. Can be a number of milliseconds
        this.vibrateOnPress = options.vibrateOnPress ?? false;
        // Whether the controls hide while the player uses another device, until they touch the screen
        this.autoHide = options.autoHide ?? false;
        this._visible = true; // what the game wants
        this._autoHidden = false;
        this._editing = false;
        this._layoutEditor = new LayoutEditor(this);
        
        // Initialize standard gamepad layout
        this.axes = [0, 0, 0, 0];
        this.buttons = [];
        for (let i = 0; i < 17; i++) {
            this.buttons.push(new Button(i));
        }

        this.controls = new Map();
        this.activeTouches = new Map();
        this._pressedControls = new Map(); // button index -> controls holding it
        this._uiTouchActive = false;
        this._canvases = new Set(); // every canvas with listeners

        this._setupEventListeners();
    }

    setThumbRadius(radius) {
        this.thumbRadius = radius;
    }

    set visible(visible) {
        this._visible = visible;
        this._autoHidden = false;
        this._updateVisibility();
    }

    // Whether the controls are on the screen right now
    get visible() {
        return this._editing || (this._visible && !this._autoHidden);
    }

    // While it's true the player drags the controls around, instead of pressing them
    set editing(editing) {
        if (editing === this._editing) return;

        this.controls.forEach(control => this._releaseControl(control));
        this._layoutEditor.stop();
        this._editing = editing;
        this._autoHidden = false;
        this._updateVisibility();
    }

    get editing() {
        return this._editing;
    }

    // What the player changed, an object that games can save as JSON
    getLayout() {
        return this._layoutEditor.getLayout();
    }

    // Null puts every control back where the game wants it
    setLayout(layout) {
        this._layoutEditor.setLayout(layout);
    }

    update(deltaTime) {
        this._layoutEditor.refresh();
        super.update(deltaTime);
    }

    _setAutoHidden(hidden) {
        if (hidden === this._autoHidden) return;

        this._autoHidden = hidden;
        this._updateVisibility();
    }

    _updateVisibility() {
        for (const control of this.controls.values()) {
            if (!this.visible) {
                this._releaseControl(control);
            }
            control._updateVisibility();
        }
    }

    // The player used another device
    _onOtherDeviceUsed() {
        if (!this.autoHide || this._editing) return;

        const isInUse = [...this.activeTouches].some(([identifier, { controls }]) =>
            identifier !== 'mouse' || controls.length > 0);
        if (!isInUse) {
            this._setAutoHidden(true);
        }
    }

    // Let go of a control, even if there are fingers on it
    _releaseControl(control) {
        for (const [identifier, touchData] of this.activeTouches) {
            if (!touchData.controls.includes(control)) continue;

            control.handleTouchEnd({ identifier });
            touchData.controls = touchData.controls.filter(other => other !== control);
        }
    }

    _getAvailableControls() {
        return [...this.controls.values()].filter(control => control._isAvailable());
    }

    _setupEventListeners() {
        // Better detection for CompositeCanvasRenderer
        if (this.renderer.getAllCanvases) {
            // CompositeCanvasRenderer - add listeners to all canvases
            const canvases = this.renderer.getAllCanvases();
            canvases.forEach(canvas => {
                this._addCanvasListeners(canvas);
            });
            this._stopWaitingForCanvases = this.renderer.onCanvasAdded?.(canvas => this._addCanvasListeners(canvas));
        } else if (this.renderer.getCanvas) {
            // Single canvas renderer
            const canvas = this.renderer.getCanvas();
            this._addCanvasListeners(canvas);
        } else {
            console.error('Renderer does not provide canvas access methods');
        }
    }

    _addCanvasListeners(canvas) {
        if (!canvas) {
            console.error('Canvas is null or undefined');
            return;
        }

        // Create bound handlers if they don't exist
        if (!this._boundHandlers) {
            this._boundHandlers = {
                touchStart: this._handleTouchStart.bind(this),
                touchMove: this._handleTouchMove.bind(this),
                touchEnd: this._handleTouchEnd.bind(this),
                mouseDown: this._handleMouseDown.bind(this),
                mouseMove: this._handleMouseMove.bind(this),
                mouseUp: this._handleMouseUp.bind(this)
            };
        }

        this._canvases.add(canvas);

        // Touch events
        canvas.addEventListener('touchstart', this._boundHandlers.touchStart, { passive: false });
        canvas.addEventListener('touchmove', this._boundHandlers.touchMove, { passive: false });
        canvas.addEventListener('touchend', this._boundHandlers.touchEnd, { passive: false });
        canvas.addEventListener('touchcancel', this._boundHandlers.touchEnd, { passive: false });
        
        // Only mousedown on canvas - move and up will be handled at document level
        canvas.addEventListener('mousedown', this._boundHandlers.mouseDown);
    }

    _handleMouseDown(e) {
        const touch = {
            identifier: 'mouse',
            clientX: e.clientX,
            clientY: e.clientY,
            target: e.target
        };
        this._handleTouchStart({ 
            preventDefault: () => e.preventDefault(), 
            changedTouches: [touch],
            target: e.target,
            timeStamp: e.timeStamp
        });
        
        // Add document-level listeners for mouse move and up
        document.addEventListener('mousemove', this._boundHandlers.mouseMove);
        document.addEventListener('mouseup', this._boundHandlers.mouseUp);
    }


    _handleMouseMove(e) {
        if (!this.activeTouches.has('mouse')) return;
        
        const touch = {
            identifier: 'mouse',
            clientX: e.clientX,
            clientY: e.clientY,
            target: e.target
        };
        this._handleTouchMove({ 
            preventDefault: () => e.preventDefault(), 
            changedTouches: [touch],
            target: e.target,
            timeStamp: e.timeStamp
        });
    }


    _handleMouseUp(e) {
        const touch = { 
            identifier: 'mouse',
            target: e.target
        };
        this._handleTouchEnd({ 
            preventDefault: () => e.preventDefault(), 
            changedTouches: [touch],
            target: e.target,
            timeStamp: e.timeStamp
        });
        
        // Remove document-level listeners
        document.removeEventListener('mousemove', this._boundHandlers.mouseMove);
        document.removeEventListener('mouseup', this._boundHandlers.mouseUp);
    }


    addControl(control) {
        if (this.controls.has(control.id)) {
            throw new Error(`Control with id "${control.id}" already exists`);
        }

        this.controls.set(control.id, control);

        control.inputManager = this.inputManager;
        control.parentDevice = this;
        control._createVisual();
        this._layoutEditor.apply(control);
        if (!control._isAvailable()) {
            control._updateVisibility();
        }

        control.on('press', (data) => {
            if (data.buttonIndex !== undefined) {
                if (!this._pressedControls.has(data.buttonIndex)) {
                    this._pressedControls.set(data.buttonIndex, new Set());
                }
                this._pressedControls.get(data.buttonIndex).add(control);
                this._getButton(data.buttonIndex).update(true, true);
                this._vibratePress();
            }
        });

        control.on('release', (data) => {
            if (data.buttonIndex !== undefined) {
                const holding = this._pressedControls.get(data.buttonIndex);
                holding?.delete(control);

                // Another control with the same button may still be held
                if (!holding?.size) {
                    this._getButton(data.buttonIndex).update(false, false);
                }
            }
        });

        control.on('change', (data) => {
            if (data.axisX !== undefined) {
                this.axes[data.axisX] = data.x;
            }
            if (data.axisY !== undefined) {
                this.axes[data.axisY] = data.y;
            }
        });

        return control;
    }

    removeControl(controlId) {
        const control = this.controls.get(controlId);
        if (control) {
            this._layoutEditor.forget(control);
            control.dispose();
            this.controls.delete(controlId);
        }
    }

    createButton(options) {
        const button = new ButtonVisualControl({
            renderer: this.renderer,
            ...options
        });
        return this.addControl(button);
    }
    
    _vibratePress() {
        if (!this.vibrateOnPress) return;
        // Browsers don't allow it until the player has tapped the page once
        if (navigator.userActivation?.hasBeenActive === false) return;

        navigator.vibrate?.(this.vibrateOnPress === true ? PRESS_VIBRATION : this.vibrateOnPress);
    }

    createJoystick(options) {
        const joystick = new JoystickVisualControl({
            renderer: this.renderer,
            gateFactor: this.stickGateFactor,
            ...options
        });
        return this.addControl(joystick);
    }

    createDPad(options) {
        const dpad = new DPadVisualControl({
            renderer: this.renderer,
            ...options
        });
        return this.addControl(dpad);
    }

    _handleTouchStart(event) {
        event.preventDefault();
        this._endLostTouches(event);

        if (this._editing) {
            for (const touch of event.changedTouches) {
                const startedOnControl = this._layoutEditor.start(touch);
                this.activeTouches.set(touch.identifier, { controls: [], startedOnControl, isIgnored: true });
            }
            this._updateUITouch();
            return;
        }

        // A touch that brings the controls back doesn't press them, the player couldn't see them.
        // Clicks don't bring them back, players use the mouse along with the keyboard
        const bringsBack = this._autoHidden && event.changedTouches[0]?.identifier !== 'mouse';
        const available = bringsBack ? [] : this._getAvailableControls();
        if (bringsBack) {
            this._setAutoHidden(false);
        }

        for (let i = 0; i < event.changedTouches.length; i++) {
            const touch = event.changedTouches[i];
            const screenX = touch.clientX;
            const screenY = touch.clientY;

            const touchedControls = [];

            for (const control of available) {
                if (!control.floating && control.containsPoint(screenX, screenY, this.thumbRadius, this.thumbRadius)) {
                    control.handleTouchStart(touch, screenX, screenY, event.timeStamp);
                    touchedControls.push(control);
                }
            }

            // Floating joysticks cover a big area, so they only get touches nothing else wants
            if (touchedControls.length === 0) {
                const candidates = available.filter(control =>
                    control.floating && control.touchId === null && control.containsPoint(screenX, screenY));
                // Players can arrange several on the same side
                if (candidates.some(control => control._isArranged)) {
                    candidates.sort((a, b) => a._getDistance(screenX, screenY) - b._getDistance(screenX, screenY));
                }
                if (candidates.length > 0) {
                    candidates[0].handleTouchStart(touch, screenX, screenY, event.timeStamp);
                    touchedControls.push(candidates[0]);
                }
            }

            this.activeTouches.set(touch.identifier, {
                controls: touchedControls,
                startedOnControl: touchedControls.length > 0,
                isIgnored: bringsBack // until it lifts
            });
        }
        this._updateUITouch();
    }

    // Tell the renderer when the first finger lands on a control, and when the last one lifts.
    // A finger that slides off its control still counts, or it would start to move the camera
    _updateUITouch() {
        const active = [...this.activeTouches.values()].some(touch => touch.startedOnControl);
        if (active === this._uiTouchActive) return;

        this._uiTouchActive = active;
        if (this.renderer.setUITouchActive) {
            this.renderer.setUITouchActive(active);
        }
    }

    _handleTouchMove(event) {
        event.preventDefault();

        for (let i = 0; i < event.changedTouches.length; i++) {
            const touch = event.changedTouches[i];
            const screenX = touch.clientX;
            const screenY = touch.clientY;

            if (this._editing) {
                this._layoutEditor.move(touch);
                continue;
            }

            const touchData = this.activeTouches.get(touch.identifier);
            if (!touchData || touchData.isIgnored) continue;

            // A second finger can land on a held joystick, but only the one that grabbed it holds it
            const holdsStick = touchData.controls.some(control =>
                control.type !== 'button' && control._isHeldBy(touch.identifier));
            const canEnterButtons = this.stickPressesButtons || !holdsStick;

            // Check all controls for touch overlap
            for (const control of this._getAvailableControls()) {
                const isCurrentlyTouched = touchData.controls.includes(control);
                const isNowTouched = control.containsPoint(screenX, screenY, this.thumbRadius, this.thumbRadius);

                if (control.type === 'button') {
                    if (!isCurrentlyTouched && isNowTouched) {
                        // New button entered
                        if (canEnterButtons) {
                            control.handleTouchStart(touch, screenX, screenY, event.timeStamp);
                            touchData.controls.push(control);
                        }
                    } else if (isCurrentlyTouched && !isNowTouched) {
                        // Button exited
                        control.handleTouchEnd(touch);
                        touchData.controls = touchData.controls.filter(c => c !== control);
                    } else if (isCurrentlyTouched) {
                        // Still touching - update position
                        control.handleTouchMove(touch, screenX, screenY, event.timeStamp);
                    }
                } else if (isCurrentlyTouched) {
                    // For non-buttons (joysticks and D-pads), maintain existing behavior
                    control.handleTouchMove(touch, screenX, screenY, event.timeStamp);
                }
            }
        }
    }

    _handleTouchEnd(event) {
        event.preventDefault();

        // Browsers cancel touches, eg: when a notification or a system gesture takes them
        const liftTime = event.type === 'touchcancel' ? undefined : event.timeStamp;
        for (let i = 0; i < event.changedTouches.length; i++) {
            this._endTouch(event.changedTouches[i], liftTime);
        }
        this._updateUITouch();
    }

    _endTouch(touch, liftTime) {
        const touchData = this.activeTouches.get(touch.identifier);
        if (!touchData) return;

        touchData.controls.forEach(control => {
            control.handleTouchEnd(touch, liftTime);
        });

        this._layoutEditor.end(touch.identifier);
        this.activeTouches.delete(touch.identifier);
    }

    // Browsers can drop a touchend (eg: when an alert opens), which would leave its controls held
    _endLostTouches(event) {
        const started = Array.from(event.changedTouches, touch => touch.identifier);
        const onScreen = event.touches && Array.from(event.touches, touch => touch.identifier);

        for (const identifier of [...this.activeTouches.keys()]) {
            const isReused = started.includes(identifier);
            const isGone = onScreen && identifier !== 'mouse' && !onScreen.includes(identifier);
            if (isReused || isGone) {
                this._endTouch({ identifier });
            }
        }
    }

    dispose() {
        // Clean up all controls
        for (const control of this.controls.values()) {
            control.dispose();
        }
        this.controls.clear();
        this.activeTouches.clear();
        this._pressedControls.clear();
        this._updateUITouch();

        // Remove event listeners from all canvases
        this._stopWaitingForCanvases?.();
        this._canvases.forEach(canvas => this._removeCanvasListeners(canvas));
        this._canvases.clear();

        // Only attached during a mouse drag
        if (this._boundHandlers) {
            document.removeEventListener('mousemove', this._boundHandlers.mouseMove);
            document.removeEventListener('mouseup', this._boundHandlers.mouseUp);
        }

        this.disconnect();
    }

    _removeCanvasListeners(canvas) {
        canvas.removeEventListener('touchstart', this._boundHandlers.touchStart);
        canvas.removeEventListener('touchmove', this._boundHandlers.touchMove);
        canvas.removeEventListener('touchend', this._boundHandlers.touchEnd);
        canvas.removeEventListener('touchcancel', this._boundHandlers.touchEnd);
        canvas.removeEventListener('mousedown', this._boundHandlers.mouseDown);
    }
}