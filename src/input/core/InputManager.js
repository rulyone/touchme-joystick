import { EventEmitter } from "./EventEmitter.js";
import { OnScreenDevice } from "../devices/OnScreenDevice.js";
import { GamepadDevice } from "../devices/GamepadDevice.js";
import { KeyboardDevice, DefaultKeys } from "../devices/KeyboardDevice.js";
import { StandardMapping } from "./StandardMapping.js";

export { StandardMapping, DefaultKeys };

// Sticks tilted less than this could be drifting, instead of being used by the player
const USED_AXIS = 0.5;

// Main Input Manager
export class InputManager extends EventEmitter {
    constructor(options = {}) {
        super();
        // deadzone and invertYAxis are for every gamepad, the others for when they connect
        const { vibrateOnConnect = true, logConnections = true, ...gamepadOptions } = options.gamepad ?? {};
        this._vibrateOnConnect = vibrateOnConnect;
        this._logConnections = logConnections;
        this._gamepadOptions = gamepadOptions;

        this.devices = new Map();

        this.playerDevices = new Map(); // player index -> its devices, the last one assigned goes last

        this.lastUpdateTime = performance.now();

        // Check for native gamepad support
        this.supportsGamepad = 'getGamepads' in navigator;
        this._lookedForGamepads = false;

        if (this.supportsGamepad) {
            this._setupGamepadListeners();
        }
    }

    // Give a player one more device. They can use any of the ones they have
    assignDeviceToPlayer(deviceId, playerIndex) {
        const device = this.devices.get(deviceId);
        if (device) {
            const others = this.getPlayerDevices(playerIndex).filter(other => other !== device);
            this.playerDevices.set(playerIndex, [...others, device]);
            this.emit('playerdeviceassigned', { device, playerIndex });
        }
    }

    // Take a device from the players that have it. It stays connected
    unassignDevice(deviceId) {
        const device = this.devices.get(deviceId);
        for (const [playerIndex, devices] of [...this.playerDevices]) {
            if (devices.includes(device)) {
                this._unassign(device, playerIndex);
            }
        }
    }

    // Take every device from a player
    unassignPlayer(playerIndex) {
        for (const device of this.getPlayerDevices(playerIndex)) {
            this._unassign(device, playerIndex);
        }
    }

    _unassign(device, playerIndex) {
        const others = this.getPlayerDevices(playerIndex).filter(other => other !== device);
        if (others.length > 0) {
            this.playerDevices.set(playerIndex, others);
        } else {
            this.playerDevices.delete(playerIndex);
        }
        this.emit('playerdeviceunassigned', { device, playerIndex });
    }

    hasPlayerDevice(playerIndex) {
        return this.getPlayerDevices(playerIndex).some(device => device.connected);
    }

    // Get the last device assigned to a player
    getPlayerDevice(playerIndex) {
        return this.getPlayerDevices(playerIndex).at(-1);
    }

    // Get every device of a player
    getPlayerDevices(playerIndex) {
        return [...(this.playerDevices.get(playerIndex) ?? [])];
    }

    createOnScreenDevice(options) {
        if (!options.renderer) {
            throw new Error('No renderer provided for on screen device');
        }
        const device = new OnScreenDevice({
            ...options,
            inputManager: this
        });

        return this.addDevice(device);
    }

    createKeyboardDevice(options) {
        return this.addDevice(new KeyboardDevice(options));
    }

    _setupGamepadListeners() {
        this._onGamepadConnected = (e) => {
            this._log('Physical gamepad connected:', e.gamepad);
            this._handleGamepadConnected(e.gamepad);
        };

        this._onGamepadDisconnected = (e) => {
            this._log('Physical gamepad disconnected:', e.gamepad);
            this._handleGamepadDisconnected(e.gamepad);
        };

        window.addEventListener('gamepadconnected', this._onGamepadConnected);
        window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);
    }

    _log(...message) {
        if (this._logConnections) {
            console.log(...message);
        }
    }

    // Gamepads that connected before this manager existed don't send an event anymore.
    // Done on the first update, when the game has its listeners and players set up
    _findConnectedGamepads() {
        let gamepads = [];
        try {
            gamepads = Array.from(navigator.getGamepads());
        } catch (error) {
            // Not allowed on this page (eg: an iframe without the gamepad permission)
        }

        for (const gamepad of gamepads) {
            if (gamepad) this._handleGamepadConnected(gamepad);
        }
    }

    _handleGamepadConnected(gamepad) {
        // Check if we already have this gamepad by looking for its device ID
        const gamepadId = 'gamepad-' + gamepad.index;
        const existing = this.devices.get(gamepadId);
        if (existing?.connected) {
            return;
        }
        if (existing) {
            this.removeDevice(gamepadId); // it vanished without a disconnection event
        }

        // Create new GamepadDevice device
        const gamepadDevice = new GamepadDevice(gamepad, this._gamepadOptions);
        this.addDevice(gamepadDevice);

        // Auto-assign to next available player slot
        let playerIndex = null;
        for (let i = 0; i < 4; i++) { // Support up to 4 players
            if (!this.playerDevices.has(i)) {
                this.assignDeviceToPlayer(gamepadDevice.id, i);
                playerIndex = i;
                this._log(`Assigned gamepad to Player ${i + 1}`);
                
                // Vibrate to confirm assignment
                if (this._vibrateOnConnect) {
                    gamepadDevice.vibrate(200, 0.5, 1.0);
                }
                break;
            }
        }

        // Emit connection event with assignment info
        this.emit('gamepadconnected', { 
            device: gamepadDevice, 
            gamepad: gamepad,
            playerIndex: playerIndex
        });

        if (playerIndex === null && this._logConnections) {
            console.warn('No available player slots for gamepad');
        }

    }

    _handleGamepadDisconnected(gamepad) {
        const gamepadId = 'gamepad-' + gamepad.index;
        const device = this.devices.get(gamepadId);
        if (device) {
            const playerIndex = this._getPlayerIndex(device);

            this.removeDevice(device.id);
            
            this.emit('gamepaddisconnected', { 
                device: device, 
                gamepad: gamepad,
                playerIndex: playerIndex
            });
        }
    }

    addDevice(device) {
        this.devices.set(device.id, device);
        device.connect();

        // Forward all device events with player info
        const events = ['buttondown', 'buttonup', 'buttonpress', 'buttonlongpress', 'axischange'];
        events.forEach(eventName => {
            device.on(eventName, (data) => {
                this.emit(eventName, { ...data, device, playerIndex: this._getPlayerIndex(device) });
            });
        });

        device.on('buttondown', () => this._onDeviceUsed(device));
        device.on('axischange', ({ value }) => {
            if (Math.abs(value) > USED_AXIS) this._onDeviceUsed(device);
        });
        device.on('disconnected', () => {
            this._findControlsReplacedBy(device).forEach(onScreen => onScreen._setAutoHidden(false));
        });

        return device;
    }

    _onDeviceUsed(device) {
        this._findControlsReplacedBy(device).forEach(onScreen => onScreen._onOtherDeviceUsed());
    }

    // The touch controls that a player doesn't need while they use this device.
    // Devices without a player can be used by anyone
    _findControlsReplacedBy(device) {
        if (device instanceof OnScreenDevice) return [];

        const players = this._getPlayerIndexes(device);
        return this.getOnScreenDevices().filter(onScreen => {
            const others = this._getPlayerIndexes(onScreen);
            return players.length === 0 || others.length === 0 || others.some(index => players.includes(index));
        });
    }

    _getPlayerIndexes(device) {
        return [...this.playerDevices.keys()].filter(index => this.playerDevices.get(index).includes(device));
    }

    // First player this device belongs to, or null
    _getPlayerIndex(device) {
        return this._getPlayerIndexes(device)[0] ?? null;
    }

    update() {
        const now = performance.now();
        const deltaTime = now - this.lastUpdateTime;
        this.lastUpdateTime = now;

        if (this.supportsGamepad && !this._lookedForGamepads) {
            this._lookedForGamepads = true;
            this._findConnectedGamepads();
        }

        // Update all devices
        for (const device of this.devices.values()) {
            if (device.connected) {
                device.update(deltaTime);
                
                // Update visual controls for OnScreenDevices
                if (device instanceof OnScreenDevice) {

                    for (const control of device.controls.values()) {
                        control.updateVisualState();
                    }
                }
            }
        }
    }

    // This button on each of the devices that are connected and have it
    _findButtons(devices, button) {
        const buttonIndex = typeof button === 'string' ? StandardMapping.buttons[button] : button;
        return devices
            .filter(device => device.connected && device.buttons[buttonIndex])
            .map(device => device.buttons[buttonIndex]);
    }

    // Longest press on any of the devices
    _findPressDuration(devices, button) {
        return Math.max(0, ...this._findButtons(devices, button).map(btn => btn.getPressedDuration()));
    }

    // Value furthest from 0 on any of the devices
    _findAxis(devices, axis) {
        const axisIndex = typeof axis === 'string' ? StandardMapping.axes[axis] : axis;
        return devices
            .filter(device => device.connected)
            .map(device => device.axes[axisIndex] || 0)
            .reduce((max, value) => Math.abs(value) > Math.abs(max) ? value : max, 0);
    }

    // Stick that is tilted the most on any of the devices
    _findStick(devices, stick) {
        const [xAxis, yAxis] = stick === 'LEFT' ? [0, 1] : [2, 3];
        return devices
            .filter(device => device.connected)
            .map(device => ({ x: device.axes[xAxis] || 0, y: device.axes[yAxis] || 0 }))
            .reduce((max, value) => Math.hypot(value.x, value.y) > Math.hypot(max.x, max.y) ? value : max, { x: 0, y: 0 });
    }

    // Any connected device
    isButtonPressed(button) {
        return this._findButtons(this.getDevices(), button).some(btn => btn.pressed);
    }

    isButtonJustPressed(button) {
        return this._findButtons(this.getDevices(), button).some(btn => btn.justPressed);
    }

    isButtonJustReleased(button) {
        return this._findButtons(this.getDevices(), button).some(btn => btn.justReleased);
    }

    getButtonPressDuration(button) {
        return this._findPressDuration(this.getDevices(), button);
    }

    getAxis(axis) {
        return this._findAxis(this.getDevices(), axis);
    }

    getStick(stick = 'LEFT') {
        return this._findStick(this.getDevices(), stick);
    }

    // Any connected device of a player
    isButtonPressedForPlayer(button, playerIndex) {
        return this._findButtons(this.getPlayerDevices(playerIndex), button).some(btn => btn.pressed);
    }

    isButtonJustPressedForPlayer(button, playerIndex) {
        return this._findButtons(this.getPlayerDevices(playerIndex), button).some(btn => btn.justPressed);
    }

    isButtonJustReleasedForPlayer(button, playerIndex) {
        return this._findButtons(this.getPlayerDevices(playerIndex), button).some(btn => btn.justReleased);
    }

    getButtonPressDurationForPlayer(button, playerIndex) {
        return this._findPressDuration(this.getPlayerDevices(playerIndex), button);
    }

    getAxisForPlayer(axis, playerIndex) {
        return this._findAxis(this.getPlayerDevices(playerIndex), axis);
    }

    getStickForPlayer(stick = 'LEFT', playerIndex) {
        return this._findStick(this.getPlayerDevices(playerIndex), stick);
    }

    getPlayerInput(playerIndex) {
        if (!this.hasPlayerDevice(playerIndex)) return null;
        
        return {
            // Methods bound to this player
            isButtonPressed: (button) => this.isButtonPressedForPlayer(button, playerIndex),
            isButtonJustPressed: (button) => this.isButtonJustPressedForPlayer(button, playerIndex),
            isButtonJustReleased: (button) => this.isButtonJustReleasedForPlayer(button, playerIndex),
            getButtonPressDuration: (button) => this.getButtonPressDurationForPlayer(button, playerIndex),
            getAxis: (axis) => this.getAxisForPlayer(axis, playerIndex),
            getStick: (stick) => this.getStickForPlayer(stick, playerIndex),
            device: this.getPlayerDevice(playerIndex),
            devices: this.getPlayerDevices(playerIndex)
        };
    }

    // Get all connected devices
    getDevices() {
        return Array.from(this.devices.values());
    }

    // Get devices by type
    getGamepads() {
        return this.getDevices().filter(device => device instanceof GamepadDevice);
    }

    getKeyboards() {
        return this.getDevices().filter(device => device instanceof KeyboardDevice);
    }

    getOnScreenDevices() {
        return this.getDevices().filter(device => device instanceof OnScreenDevice);
    }

    removeDevice(deviceId) {
        const device = this.devices.get(deviceId);
        if (device) {
            // First, so the buttonup of anything still held reaches the game with its player
            device.dispose();

            this.unassignDevice(deviceId);
            this.devices.delete(deviceId);
        }
    }

    // Remove every device and listener. The manager can't be used afterwards
    dispose() {
        for (const deviceId of [...this.devices.keys()]) {
            this.removeDevice(deviceId);
        }

        if (this.supportsGamepad) {
            window.removeEventListener('gamepadconnected', this._onGamepadConnected);
            window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);
        }
        this._lookedForGamepads = true;

        this.removeAllListeners();
    }

    // Vibrate the active device (if supported)
    vibrate(duration = 200, weakMagnitude = 0.5, strongMagnitude = 1.0) {
        for (const device of this.devices.values()) {
            if (device.connected && device.vibrate) {
                device.vibrate(duration, weakMagnitude, strongMagnitude);
            }
        }
    }

    // Vibrate every device of a player
    vibrateForPlayer(playerIndex, duration = 200, weakMagnitude = 0.5, strongMagnitude = 1.0) {
        for (const device of this.getPlayerDevices(playerIndex)) {
            if (device.connected && device.vibrate) {
                device.vibrate(duration, weakMagnitude, strongMagnitude);
            }
        }
    }

}