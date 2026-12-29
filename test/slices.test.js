import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { advance, createCanvas, createManager, createRenderer } from './helpers/env.js';
import { Canvas2DRenderer } from '../src/input/renderers/Canvas2DRenderer.js';
import { ThreeJSRenderer } from '../src/input/renderers/ThreeJSRenderer.js';

globalThis.requestAnimationFrame = () => {};

const BUTTONS = { up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT', tap: 'A' };
const NAMES = { 0: 'tap', 1: 'double', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const LANDS = [100, 200];

function setup(options, { renderer = createRenderer(), device: deviceOptions } = {}) {
    const canvas = renderer.getCanvas();
    const manager = createManager();
    const device = manager.createOnScreenDevice({ renderer, ...deviceOptions });
    const stick = device.createJoystick({
        id: 'stick', position: { x: 80, y: 320 }, size: 60, floating: true, buttons: BUTTONS, ...options
    });
    const heard = []; // from the joystick
    const presses = []; // from the manager, once per frame
    for (const type of ['slice', 'lift']) stick.on(type, (data) => heard.push({ type, ...data }));
    manager.on('buttondown', ({ button }) => presses.push(NAMES[button] ?? button));
    manager.on('buttonup', ({ button }) => presses.push('-' + (NAMES[button] ?? button)));

    const send = (target, type, time, properties) => {
        const event = Object.assign(new Event(type, { cancelable: true }), properties);
        Object.defineProperty(event, 'timeStamp', { value: time });
        target.dispatchEvent(event);
    };
    const touch = (type, x, y, time = 0, id = 1) =>
        send(canvas, type, time, { changedTouches: [{ identifier: id, clientX: x, clientY: y }] });
    // Lands, goes that far in a single event, and lifts
    const flick = (right, down, end = 'touchend') => {
        const [x, y] = LANDS;
        touch('touchstart', x, y);
        touch('touchmove', x + right, y + down);
        touch(end, x + right, y + down);
    };
    const frames = () => {
        for (let i = 0; i < 3; i++) manager.update();
        return presses.splice(0);
    };
    return { manager, device, stick, canvas, heard, touch, flick, frames, send };
}

describe('slices of a joystick', () => {
    it('press the button of their direction until the thumb lifts', () => {
        for (const [direction, right, down] of [['up', 0, -40], ['down', 0, 40], ['left', -40, 0], ['right', 40, 0]]) {
            const { touch, frames } = setup();
            touch('touchstart', ...LANDS);
            assert.deepEqual(frames(), []);
            touch('touchmove', LANDS[0] + right, LANDS[1] + down);
            assert.deepEqual(frames(), [direction]);
            touch('touchend', LANDS[0] + right, LANDS[1] + down);
            assert.deepEqual(frames(), ['-' + direction]);
        }
    });

    it('are seen even if they start and end between two frames', () => {
        const { flick, frames } = setup();
        flick(0, -90);
        assert.deepEqual(frames(), ['up', '-up']);
    });

    it('go to the longest side', () => {
        const { flick, frames } = setup();
        flick(30, -40);
        assert.deepEqual(frames(), ['up', '-up']);
        flick(-40, -30);
        assert.deepEqual(frames(), ['left', '-left']);
    });

    it('are only one for each touch, however far the thumb goes', () => {
        const { touch, frames, heard } = setup({ followThumb: true });
        touch('touchstart', ...LANDS);
        for (const x of [140, 190, 100, 20, 100]) touch('touchmove', x, 200);
        touch('touchmove', 100, 50);
        assert.deepEqual(frames(), ['right']);
        touch('touchend', 100, 50);
        assert.deepEqual(frames(), ['-right']);
        assert.deepEqual(heard.map(({ type }) => type), ['slice', 'lift']);
        touch('touchstart', ...LANDS);
        touch('touchmove', 60, 200);
        assert.deepEqual(frames(), ['left']);
    });

    it('need 16 pixels, or as many as the game wants', () => {
        const isSlice = (options, pixels) => {
            const { flick, heard } = setup(options);
            flick(pixels, 0);
            return heard.some(({ type }) => type === 'slice');
        };
        assert.deepEqual([isSlice({}, 15), isSlice({}, 16)], [false, true]);
        assert.deepEqual([isSlice({ sliceDistance: 30 }, 29), isSlice({ sliceDistance: 30 }, 30)], [false, true]);

        const { stick, flick, frames } = setup();
        stick.sliceDistance = 50;
        flick(40, 0);
        assert.deepEqual(frames(), ['tap', '-tap']);
    });

    it('need the same distance on the screen for any size, renderer and units', () => {
        const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100); // 100 pixels for each unit
        camera.position.z = 10;
        camera.updateMatrixWorld();
        const canvas = createCanvas();
        canvas.width = canvas.height = 1200; // 3 for each pixel of the page
        const cases = {
            small: () => setup({ size: 10 }),
            big: () => setup({ size: 150 }),
            canvas: () => setup({}, { renderer: new Canvas2DRenderer(canvas) }),
            three: () => setup({ position: { x: -1, y: -1 }, size: 0.5 },
                { renderer: new ThreeJSRenderer(new THREE.Scene(), camera, { domElement: createCanvas() }) })
        };
        for (const [name, create] of Object.entries(cases)) {
            const { flick, frames } = create();
            flick(0, -15);
            assert.deepEqual(frames(), ['tap', '-tap'], name);
            flick(0, -16);
            assert.deepEqual(frames(), ['up', '-up'], name);
        }
    });

    it('start where the thumb lands, also on a joystick that does not float', () => {
        const { touch, frames } = setup({ floating: false });
        touch('touchstart', 80 + 40, 320); // already tilted
        assert.deepEqual(frames(), []);
        touch('touchmove', 80 + 20, 320); // still on the right of the center
        assert.deepEqual(frames(), ['left']);
    });

    it('say when the thumb got there, between the last two events', () => {
        const { touch, heard } = setup();
        touch('touchstart', 100, 200, 1000);
        touch('touchmove', 100, 192, 1010);
        touch('touchmove', 100, 160, 1026); // 8 more pixels of 32
        touch('touchend', 100, 160, 1050);
        assert.deepEqual(heard, [
            { type: 'slice', direction: 'up', time: 1014 },
            { type: 'lift', direction: 'up', canceled: false, doubleTap: false, time: 1050 }
        ]);
    });

    it('leave the stick working', () => {
        const { manager, touch } = setup();
        touch('touchstart', ...LANDS);
        touch('touchmove', 142, 200);
        assert.deepEqual(manager.getStick('LEFT'), { x: 1, y: 0 });
        touch('touchend', 142, 200);
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
    });

    it('work with the mouse', () => {
        const { canvas, send, frames, heard } = setup();
        send(canvas, 'mousedown', 100, { clientX: 100, clientY: 200 });
        send(document, 'mousemove', 110, { clientX: 132, clientY: 200 });
        send(document, 'mouseup', 120, { clientX: 132, clientY: 200 });
        assert.deepEqual(frames(), ['right', '-right']);
        assert.deepEqual(heard.map(({ time }) => time), [105, 120]);
    });
});

describe('taps on a joystick', () => {
    it('press their button when the thumb lifts', () => {
        const { touch, frames, heard } = setup();
        touch('touchstart', ...LANDS, 10);
        touch('touchmove', 105, 195, 20);
        assert.deepEqual(frames(), []);
        touch('touchend', 105, 195, 30);
        assert.deepEqual(frames(), ['tap', '-tap']);
        assert.deepEqual(heard, [{ type: 'lift', direction: null, canceled: false, doubleTap: false, time: 30 }]);
    });

    it('vibrate like any other button', () => {
        const vibrations = [];
        navigator.vibrate = (ms) => vibrations.push(ms);
        const { flick } = setup({}, { device: { vibrateOnPress: true } });
        flick(0, 0);
        flick(40, 0);
        delete navigator.vibrate;
        assert.equal(vibrations.length, 2);
    });

    it('are not the touches that the browser or the game take away', () => {
        const takeAway = {
            browser: ({ touch }) => touch('touchcancel', ...LANDS),
            lost: ({ touch }) => touch('touchstart', 390, 390), // same finger, its touchend never came
            hidden: ({ device }) => { device.visible = false; },
            editing: ({ device }) => { device.editing = true; }
        };
        for (const [name, end] of Object.entries(takeAway)) {
            const all = setup();
            all.touch('touchstart', ...LANDS);
            advance(5);
            end(all);
            assert.deepEqual(all.frames(), [], name);
            assert.deepEqual(all.heard, [{ type: 'lift', direction: null, canceled: true, doubleTap: false, time: performance.now() }], name);
        }
    });

    it('release a slice that is taken away', () => {
        const { flick, frames, heard } = setup();
        flick(0, -40, 'touchcancel');
        assert.deepEqual(frames(), ['up', '-up']);
        assert.equal(heard.at(-1).canceled, true);
    });
});

describe('double taps on a joystick', () => {
    // Each tap: when it lands and where. It takes 50 ms to lift
    const tapAt = (options, ...taps) => {
        const all = setup({ buttons: { ...BUTTONS, doubleTap: 'B' }, ...options });
        for (const [time, x = 100, y = 200] of taps) {
            all.touch('touchstart', x, y, time);
            all.touch('touchend', x, y, time + 50);
            all.pressed = [...(all.pressed ?? []), ...all.frames().filter((name) => !name.startsWith('-'))];
        }
        return all;
    };

    it('press tap and then doubleTap', () => {
        const { pressed, heard } = tapAt({}, [0], [200]);
        assert.deepEqual(pressed, ['tap', 'double']);
        assert.deepEqual(heard.map(({ doubleTap }) => doubleTap), [false, true]);
    });

    it('are two taps without a button for them', () => {
        const { pressed, heard } = tapAt({ buttons: BUTTONS }, [0], [200]);
        assert.deepEqual(pressed, ['tap', 'tap']);
        assert.equal(heard.at(-1).doubleTap, true); // the event always says it
    });

    it('start again after the second tap', () => {
        assert.deepEqual(tapAt({}, [0], [150], [300], [450], [600]).pressed, ['tap', 'double', 'tap', 'double', 'tap']);
    });

    it('have to be soon after the first one lifts', () => {
        assert.deepEqual(tapAt({}, [0], [350]).pressed, ['tap', 'double']);
        assert.deepEqual(tapAt({}, [0], [351]).pressed, ['tap', 'tap']);
        assert.deepEqual(tapAt({}, [0], [351], [600]).pressed, ['tap', 'tap', 'double'], 'the late one can be the first');
        assert.deepEqual(tapAt({ doubleTapTime: 100 }, [0], [150], [301]).pressed, ['tap', 'double', 'tap']);
        assert.deepEqual(tapAt({ doubleTapTime: 100 }, [0], [151]).pressed, ['tap', 'tap']);
    });

    it('have to be in the same place, or two thumbs would do them', () => {
        assert.deepEqual(tapAt({}, [0, 60, 200], [150, 160, 200]).pressed, ['tap', 'double']);
        assert.deepEqual(tapAt({ area: { right: 1 } }, [0, 60], [150, 340], [300, 60], [450, 340]).pressed, ['tap', 'tap', 'tap', 'tap']);
    });

    it('have nothing in between', () => {
        const between = {
            slice: ({ touch }) => { touch('touchmove', 140, 200, 110); touch('touchend', 140, 200, 120); },
            canceled: ({ touch }) => touch('touchcancel', 100, 200, 120)
        };
        for (const [name, end] of Object.entries(between)) {
            const all = tapAt({}, [0]);
            all.touch('touchstart', 100, 200, 100);
            end(all);
            all.frames();
            all.touch('touchstart', 100, 200, 170);
            all.touch('touchend', 100, 200, 200);
            assert.deepEqual(all.frames(), ['tap', '-tap'], name);
        }
    });

    it('can end in a slice, which is only a slice', () => {
        const { touch, frames } = tapAt({}, [0]);
        touch('touchstart', 100, 200, 150);
        touch('touchmove', 100, 150, 170);
        touch('touchend', 100, 150, 190);
        assert.deepEqual(frames(), ['up', '-up']);
    });

    it('are seen even if both taps come between two frames', () => {
        const { touch, heard } = setup({ buttons: { ...BUTTONS, doubleTap: 'B' } });
        for (const time of [0, 8]) {
            touch('touchstart', 100, 200, time);
            touch('touchend', 100, 200, time + 4);
        }
        assert.deepEqual(heard.map(({ doubleTap }) => doubleTap), [false, true]);
    });
});

describe('buttons of a joystick', () => {
    it('are optional, all of them or some', () => {
        const none = setup({ buttons: undefined });
        none.flick(0, 0);
        none.flick(40, 0);
        assert.deepEqual(none.frames(), []);
        assert.deepEqual(none.heard.map(({ type }) => type), ['lift', 'slice', 'lift']);

        const some = setup({ buttons: { up: 20 } });
        some.flick(0, 0);
        some.flick(40, 0);
        some.flick(0, -40);
        assert.deepEqual(some.frames(), [20, '-20']);
        assert.deepEqual(some.stick.buttons, { up: 20 });
    });

    it('have to exist', () => {
        for (const buttons of [{ jump: 'A' }, { up: 'Z' }, { tap: -1 }]) {
            assert.throws(() => setup({ buttons }), /joystick/, JSON.stringify(buttons));
        }
    });

    it('can be released by the game while it hears about a slice', () => {
        const { device, stick, touch, flick, frames, heard } = setup();
        stick.once('slice', () => { device.visible = false; });
        flick(40, 0);
        assert.deepEqual(frames(), ['right', '-right']);
        assert.deepEqual(heard.map(({ type }) => type), ['slice', 'lift']);

        device.visible = true;
        touch('touchstart', ...LANDS);
        stick.once('change', () => { device.visible = false; }); // it moved, and the slice comes after it
        touch('touchmove', 140, 200);
        touch('touchend', 140, 200);
        assert.deepEqual(frames(), []);
    });
});

it('change says when the touch happened', () => {
    const { stick, touch } = setup();
    const times = [];
    stick.on('change', ({ time }) => times.push(time));
    touch('touchstart', ...LANDS, 10);
    touch('touchmove', 110, 200, 20);
    touch('touchend', 110, 200, 30);
    assert.deepEqual(times, [10, 20, 30]);
});
