// Minimal browser stand-ins so the input code can run under Node.
import { mock } from 'node:test';

let now = 1000;
mock.method(performance, 'now', () => now);

export function advance(ms) {
    now += ms;
}

const pads = [];
Object.defineProperty(globalThis, 'navigator', {
    value: { getGamepads: () => pads },
    configurable: true
});

const { InputManager } = await import('../../src/input/core/InputManager.js');

const BUTTON_EVENTS = ['buttondown', 'buttonup', 'buttonpress', 'buttonlongpress'];

// InputManager listens on window for gamepads; a fresh one keeps tests isolated.
function createManager() {
    globalThis.window = new EventTarget();
    return new InputManager();
}

function recordEvents(manager) {
    const events = [];
    for (const type of BUTTON_EVENTS) {
        manager.on(type, ({ button, duration }) => events.push({ type, button, duration }));
    }
    return events;
}

// A manager with one on-screen button (index 0) driven by real touch events.
export function createTouchSetup() {
    const canvas = new EventTarget();
    const renderer = {
        getCanvas: () => canvas,
        screenToWorld: (x, y) => ({ x, y }),
        createVisual: () => ({}),
        updateVisual() {},
        removeVisual() {}
    };
    const manager = createManager();
    const device = manager.createOnScreenDevice({ renderer });
    manager.assignDeviceToPlayer(device.id, 0);
    device.createButton({ id: 'a', position: { x: 100, y: 100 }, size: 30, buttonIndex: 0 });

    const fire = (type) => {
        const event = new Event(type, { cancelable: true });
        event.changedTouches = [{ identifier: 1, clientX: 100, clientY: 100 }];
        canvas.dispatchEvent(event);
    };

    return {
        manager,
        events: recordEvents(manager),
        press: () => fire('touchstart'),
        release: () => fire('touchend')
    };
}

// A manager with one physical gamepad, connected through the window event.
export function createGamepadSetup({ held = false } = {}) {
    const button = (pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 });
    const pad = {
        index: 0,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => button(held && i === 0))
    };
    pads[0] = pad;

    const manager = createManager();
    const events = recordEvents(manager);
    const connected = new Event('gamepadconnected');
    connected.gamepad = pad;
    window.dispatchEvent(connected);

    return {
        manager,
        events,
        press: () => { pad.buttons[0] = button(true); },
        release: () => { pad.buttons[0] = button(false); }
    };
}
