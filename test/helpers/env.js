// Minimal browser stand-ins so the input code can run under Node.
import { mock } from 'node:test';

let now = 1000;
mock.method(performance, 'now', () => now);

export function advance(ms) {
    now += ms;
}

export const pads = []; // what navigator.getGamepads() returns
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
    pads.length = 0;
    return new InputManager();
}

function recordEvents(manager) {
    const events = [];
    for (const type of BUTTON_EVENTS) {
        manager.on(type, ({ button, duration }) => events.push({ type, button, duration }));
    }
    return events;
}

// A 400x400 canvas at the top left of the page.
export function createCanvas({ left = 0, top = 0 } = {}) {
    const context = new Proxy({}, { get: () => () => {}, set: () => true });
    return Object.assign(new EventTarget(), {
        width: 400,
        height: 400,
        style: {},
        getContext: () => context,
        getBoundingClientRect: () => ({ left, top, right: left + 400, bottom: top + 400, width: 400, height: 400 })
    });
}

// A renderer whose screen and world coordinates match, and that keeps track of its visuals.
export function createRenderer() {
    const canvas = createCanvas();
    const visuals = new Set();
    return {
        canvas,
        visuals,
        getCanvas: () => canvas,
        screenToWorld: (x, y) => ({ x, y }),
        createVisual: (type, { position }) => {
            const visual = { type, position };
            visuals.add(visual);
            return visual;
        },
        updateVisual: (visual, properties) => Object.assign(visual, properties),
        removeVisual: (visual) => visuals.delete(visual)
    };
}

export const BUTTON_AT = { x: 100, y: 100 };
export const STICK_AT = { x: 300, y: 100 };

// A manager with one on-screen device, assigned to player 0, that has a button (index 0)
// and a left joystick, driven by touch events.
export function createTouchSetup(options) {
    const renderer = createRenderer();
    const { canvas } = renderer;
    const manager = createManager();
    const device = manager.createOnScreenDevice({ renderer, ...options });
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

const padButton = (pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 });

export function createPad({ index = 0, held = false, axes = [0, 0, 0, 0] } = {}) {
    return {
        index,
        axes,
        buttons: Array.from({ length: 17 }, (_, i) => padButton(held && i === 0))
    };
}

export function plugIn(pad) {
    pads[pad.index] = pad;
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
}

export function unplug(pad) {
    pads[pad.index] = null;
    window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: pad }));
}

// A manager with one physical gamepad, connected through the window event.
export function createGamepadSetup(options) {
    const manager = createManager();
    const events = recordEvents(manager);
    const pad = createPad(options);
    plugIn(pad);

    return {
        manager,
        events,
        pad,
        press: () => { pad.buttons[0] = padButton(true); },
        release: () => { pad.buttons[0] = padButton(false); }
    };
}
