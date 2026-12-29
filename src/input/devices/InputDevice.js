import { EventEmitter } from '../core/EventEmitter.js';
import { Button } from '../core/Button.js';

// Presses held at least this long are long presses
const LONG_PRESS_MS = 500;

// Base InputDevice class
export class InputDevice extends EventEmitter {
    constructor(id) {
        super();
        this.id = id;
        this.connected = false;
        this.timestamp = 0;

        this.axes = [];
        this._lastAxes = []; // as last reported by axischange
        this.buttons = [];
        this.mapping = 'standard';
    }

    // The button with this index, devices can have more than a standard gamepad
    _getButton(index) {
        while (this.buttons.length <= index) {
            this.buttons.push(new Button(this.buttons.length));
        }
        return this.buttons[index];
    }

    update(deltaTime) {
        this._updateButtons();
        this._updateAxes();
    }

    _updateAxes() {
        this.axes.forEach((value, axis) => {
            if (value === (this._lastAxes[axis] ?? 0)) return;

            this._lastAxes[axis] = value;
            this.emit('axischange', {
                axis: axis,
                value: value,
                device: this,
                timestamp: this.timestamp
            });
        });
    }

    _updateButtons() {
        this.timestamp = performance.now();

        // Commit every button first, so listeners see a consistent frame
        this.buttons.forEach(button => button.commit());

        this.buttons.forEach((button, index) => {
            const emit = (eventName, extra) => this.emit(eventName, {
                button: index,
                device: this,
                timestamp: this.timestamp,
                ...extra
            });

            if (button.justPressed) {
                emit('buttondown');
            }

            const duration = button.justReleased
                ? button.lastPressDuration
                : button.getPressedDuration();

            if (duration >= LONG_PRESS_MS && !button.longPressEmitted) {
                button.longPressEmitted = true;
                emit('buttonlongpress', { duration });
            }

            if (button.justReleased) {
                emit('buttonup', { duration });

                // Every press ends up as either a buttonpress or a buttonlongpress
                if (!button.longPressEmitted) {
                    emit('buttonpress', { duration });
                }
            }
        });
    }

    connect() {
        this.connected = true;
        this.emit('connected', { device: this });
    }

    disconnect() {
        if (!this.connected) return;

        this._releaseAll();
        this.connected = false;
        this.emit('disconnected', { device: this });
    }

    // Let go of every button and axis, so a game never waits for a buttonup that can't come
    _releaseAll() {
        this.axes.fill(0);
        this.buttons.forEach(button => button.update(false, false));

        // Twice, a press that no frame had seen yet is reported first and released after
        this._updateButtons();
        this._updateButtons();
        this._updateAxes();

        // Settle, in case a listener got us here in the middle of an update
        this.buttons.forEach(button => button.commit());
    }

    // Release everything the device holds. Subclasses with more to clean up should override this
    dispose() {
        this.disconnect();
    }

    getState() {
        return {
            id: this.id,
            connected: this.connected,
            timestamp: this.timestamp,
            mapping: this.mapping,
            axes: [...this.axes],
            buttons: this.buttons.map(btn => ({
                pressed: btn.pressed,
                touched: btn.touched,
                value: btn.value
            }))
        };
    }
}

