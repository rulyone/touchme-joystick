import { InputDevice } from "./InputDevice.js";
import { JoystickVisualControl } from "../widgets/JoystickVisualControl.js";
import { ButtonVisualControl } from "../widgets/ButtonVisualControl.js";
import { Button } from "../core/Button.js";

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
        // Whether a thumb that holds a joystick also presses the buttons it slides over
        this.stickPressesButtons = options.stickPressesButtons ?? false;
        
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

        this._setupEventListeners();
    }

    setThumbRadius(radius) {
        this.thumbRadius = radius;
    }

    _normalizeRadius(touch) {        
        return {
            x: this.thumbRadius,
            y: this.thumbRadius
        };
    }

    _setupEventListeners() {
        // Better detection for CompositeCanvasRenderer
        if (this.renderer.getAllCanvases) {
            // CompositeCanvasRenderer - add listeners to all canvases
            const canvases = this.renderer.getAllCanvases();
            canvases.forEach(canvas => {
                this._addCanvasListeners(canvas);
            });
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
            target: e.target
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
            target: e.target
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
            target: e.target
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

        control.on('press', (data) => {
            if (data.buttonIndex !== undefined) {
                if (!this._pressedControls.has(data.buttonIndex)) {
                    this._pressedControls.set(data.buttonIndex, new Set());
                }
                this._pressedControls.get(data.buttonIndex).add(control);
                this.buttons[data.buttonIndex].update(true, true);
            }
        });

        control.on('release', (data) => {
            if (data.buttonIndex !== undefined) {
                const holding = this._pressedControls.get(data.buttonIndex);
                holding?.delete(control);

                // Another control with the same button may still be held
                if (!holding?.size) {
                    this.buttons[data.buttonIndex].update(false, false);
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
    
    createJoystick(options) {
        const joystick = new JoystickVisualControl({
            renderer: this.renderer,
            gateFactor: this.stickGateFactor,
            ...options
        });
        return this.addControl(joystick);
    }

    _handleTouchStart(event) {
        event.preventDefault();
        this._endLostTouches(event);

        for (let i = 0; i < event.changedTouches.length; i++) {
            const touch = event.changedTouches[i];
            const screenX = touch.clientX;
            const screenY = touch.clientY;

            // Normalize radius
            const normalizedRadius = this._normalizeRadius(touch);

            const touchedControls = [];

            for (const control of this.controls.values()) {
                if (!control.floating && control.containsPoint(screenX, screenY, normalizedRadius.x, normalizedRadius.y)) {
                    control.handleTouchStart(touch, screenX, screenY);
                    touchedControls.push(control);
                }
            }

            // Floating joysticks cover a big area, so they only get touches nothing else wants
            if (touchedControls.length === 0) {
                for (const control of this.controls.values()) {
                    if (control.floating && control.touchId === null && control.containsPoint(screenX, screenY)) {
                        control.handleTouchStart(touch, screenX, screenY);
                        touchedControls.push(control);
                        break;
                    }
                }
            }

            this.activeTouches.set(touch.identifier, {
                controls: touchedControls,
                startedOnControl: touchedControls.length > 0,
                lastX: screenX,
                lastY: screenY,
                radiusX: normalizedRadius.x,
                radiusY: normalizedRadius.y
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

            const touchData = this.activeTouches.get(touch.identifier);
            if (!touchData) continue;

            const normalizedRadius = this._normalizeRadius(touch);

            // A second finger can land on a held joystick, but only the one that grabbed it holds it
            const holdsStick = touchData.controls.some(control =>
                control.type === 'joystick' && control.touchId === touch.identifier);
            const canEnterButtons = this.stickPressesButtons || !holdsStick;

            // Check all controls for touch overlap
            for (const control of this.controls.values()) {
                const isCurrentlyTouched = touchData.controls.includes(control);
                const isNowTouched = control.containsPoint(screenX, screenY, normalizedRadius.x, normalizedRadius.y);

                if (control.type === 'button') {
                    if (!isCurrentlyTouched && isNowTouched) {
                        // New button entered
                        if (canEnterButtons) {
                            control.handleTouchStart(touch, screenX, screenY);
                            touchData.controls.push(control);
                        }
                    } else if (isCurrentlyTouched && !isNowTouched) {
                        // Button exited
                        control.handleTouchEnd(touch);
                        touchData.controls = touchData.controls.filter(c => c !== control);
                    } else if (isCurrentlyTouched) {
                        // Still touching - update position
                        control.handleTouchMove(touch, screenX, screenY);
                    }
                } else if (isCurrentlyTouched) {
                    // For non-buttons (joysticks), maintain existing behavior
                    control.handleTouchMove(touch, screenX, screenY);
                }
            }

            touchData.lastX = screenX;
            touchData.lastY = screenY;
        }
    }

    _handleTouchEnd(event) {
        event.preventDefault();

        for (let i = 0; i < event.changedTouches.length; i++) {
            this._endTouch(event.changedTouches[i]);
        }
        this._updateUITouch();
    }

    _endTouch(touch) {
        const touchData = this.activeTouches.get(touch.identifier);
        if (!touchData) return;

        touchData.controls.forEach(control => {
            control.handleTouchEnd(touch);
        });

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
        if (this.renderer.getAllCanvases) {
            const canvases = this.renderer.getAllCanvases();
            canvases.forEach(canvas => {
                this._removeCanvasListeners(canvas);
            });
        } else if (this.renderer.getCanvas) {
            const canvas = this.renderer.getCanvas();
            this._removeCanvasListeners(canvas);
        }

        // Only attached during a mouse drag
        if (this._boundHandlers) {
            document.removeEventListener('mousemove', this._boundHandlers.mouseMove);
            document.removeEventListener('mouseup', this._boundHandlers.mouseUp);
        }

        this.disconnect();
    }

    _removeCanvasListeners(canvas) {
        if (!canvas || !this._boundHandlers) return;

        canvas.removeEventListener('touchstart', this._boundHandlers.touchStart);
        canvas.removeEventListener('touchmove', this._boundHandlers.touchMove);
        canvas.removeEventListener('touchend', this._boundHandlers.touchEnd);
        canvas.removeEventListener('touchcancel', this._boundHandlers.touchEnd);
        canvas.removeEventListener('mousedown', this._boundHandlers.mouseDown);
    }
}