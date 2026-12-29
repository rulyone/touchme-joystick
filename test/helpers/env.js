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

// The input code listens on window and document; fresh ones keep tests isolated.
export function createManager() {
    globalThis.window = new EventTarget();
    globalThis.document = new EventTarget();
    return new InputManager();
}

function recordEvents(manager) {
    const events = [];
    for (const type of BUTTON_EVENTS) {
        manager.on(type, ({ button, duration }) => events.push({ type, button, duration }));
    }
    return events;
}

// A renderer whose screen and world coordinates match, and that keeps track of its visuals.
export function createRenderer() {
    const canvas = new EventTarget();
    const visuals = new Set();
    return {
        canvas,
        visuals,
        getCanvas: () => canvas,
        screenToWorld: (x, y) => ({ x, y }),
        createVisual: (type) => {
            const visual = { type };
            visuals.add(visual);
            return visual;
        },
        updateVisual() {},
        removeVisual: (visual) => visuals.delete(visual)
    };
}

export const BUTTON_AT = { x: 100, y: 100 };
export const STICK_AT = { x: 300, y: 100 };

// A manager with one on-screen device, assigned to player 0, that has a button (index 0)
// and a left joystick, driven by touch events.
export function createTouchSetup() {
    const renderer = createRenderer();
    const { canvas } = renderer;
    const manager = createManager();
    const device = manager.createOnScreenDevice({ renderer });
    manager.assignDeviceToPlayer(device.id, 0);
    device.createButton({ id: 'a', position: BUTTON_AT, size: 30, buttonIndex: 0 });
    device.createJoystick({ id: 'stick', position: STICK_AT, size: 60 });

    // onScreen lists the ids of every finger still down, like TouchEvent.touches
    const touch = (type, id, { x, y }, onScreen) => {
        const event = new Event(type, { cancelable: true });
        event.changedTouches = [{ identifier: id, clientX: x, clientY: y }];
        if (onScreen) event.touches = onScreen.map((identifier) => ({ identifier }));
        canvas.dispatchEvent(event);
        return event;
    };
    const mouse = (target, type, { x, y }) => {
        const event = new Event(type, { cancelable: true });
        Object.assign(event, { clientX: x, clientY: y });
        target.dispatchEvent(event);
        return event;
    };

    return {
        manager,
        device,
        renderer,
        canvas,
        touch,
        mouse,
        events: recordEvents(manager),
        press: () => touch('touchstart', 1, BUTTON_AT),
        release: () => touch('touchend', 1, BUTTON_AT)
    };
}

// A manager with one physical gamepad, connected through the window event.
export function createGamepadSetup({ held = false, axes = [0, 0, 0, 0] } = {}) {
    const button = (pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 });
    const pad = {
        index: 0,
        axes,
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
