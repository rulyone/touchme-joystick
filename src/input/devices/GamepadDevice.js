import { InputDevice } from "./InputDevice.js";
import { Button } from "../core/Button.js";
import { applyDeadzone } from "../core/Deadzone.js";

// Gamepad Input Device
export class GamepadDevice extends InputDevice {
    constructor(gamepad, options) {
        super('gamepad-' + gamepad.index);

        options = options || {};
        
        this.gamepadIndex = gamepad.index;
        this.gamepad = gamepad;
        
        // Initialize axes and buttons based on the gamepad
        this.axes = new Array(gamepad.axes.length).fill(0);
        this.buttons = [];
        
        // Create button instances matching the gamepad
        for (let i = 0; i < gamepad.buttons.length; i++) {
            this.buttons.push(new Button(i));
        }
        
        // Configuration
        this.deadzone = options.deadzone ?? 0.1;
        this.invertYAxis = options.invertYAxis !== undefined ? options.invertYAxis : true; // Default to true
        this.axisThreshold = options.axisThreshold ?? 0.5; // For treating axes as buttons (triggers)
        
        // Copy initial state
        this._updateFromGamepad();
    }
    
    _updateFromGamepad() {
        // Get the latest gamepad state
        const gamepads = navigator.getGamepads();
        const gamepad = gamepads[this.gamepadIndex];
        
        if (!gamepad) {
            this.disconnect();
            return;
        }
        
        this.gamepad = gamepad;
        
        // Update axes
        for (let i = 0; i < gamepad.axes.length; i++) {
            const value = gamepad.axes[i];
            const isInverted = this.invertYAxis && (i === 1 || i === 3);
            this.axes[i] = isInverted ? 0 - value : value; // -value would turn 0 into -0
        }

        // Apply the deadzone, the first four axes are two sticks
        for (let i = 0; i < this.axes.length; i++) {
            if (i < 4 && i + 1 < this.axes.length) {
                const { x, y } = applyDeadzone(this.axes[i], this.axes[i + 1], this.deadzone);
                this.axes[i] = x;
                this.axes[++i] = y;
            } else {
                this.axes[i] = applyDeadzone(this.axes[i], 0, this.deadzone).x;
            }
        }
        
        // Update buttons
        for (let i = 0; i < gamepad.buttons.length; i++) {
            const gpButton = gamepad.buttons[i];
            this.buttons[i].update(
                gpButton.pressed,
                gpButton.touched || gpButton.pressed,
                gpButton.value
            );
        }
    }
    
    update(deltaTime) {
        this._updateFromGamepad();
        
        // Call parent update to handle button and axis events
        super.update(deltaTime);
    }
    
    vibrate(duration = 200, weakMagnitude = 0.5, strongMagnitude = 1.0) {
        if (this.gamepad.vibrationActuator) {
            this.gamepad.vibrationActuator.playEffect('dual-rumble', {
                startDelay: 0,
                duration: duration,
                weakMagnitude: weakMagnitude,
                strongMagnitude: strongMagnitude
            });
        }
    }
}