import { EventEmitter } from '../core/EventEmitter.js';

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
        this.buttons = [];
        this.mapping = 'standard';
    }

    update(deltaTime) {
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
        this.connected = false;
        this.emit('disconnected', { device: this });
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

