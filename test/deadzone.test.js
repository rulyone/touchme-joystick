import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { STICK_AT, createGamepadSetup, createPad, createTouchSetup } from './helpers/env.js';
import { GamepadDevice } from '../src/input/devices/GamepadDevice.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections

const RADIUS = 60 * 0.7; // how far the thumb moves for full tilt
const DEGREE = Math.PI / 180;

// Each one returns a function that tilts the left stick (0 to 1, angle in degrees) and reads it
const STICKS = {
    'touch joystick': () => {
        const { manager, touch } = createTouchSetup({ stickGateFactor: 1 });
        touch('touchstart', 1, STICK_AT);
        return (tilt, angle) => {
            touch('touchmove', 1, {
                x: STICK_AT.x + tilt * RADIUS * Math.cos(angle * DEGREE),
                y: STICK_AT.y + tilt * RADIUS * Math.sin(angle * DEGREE) // y grows upwards here
            });
            manager.update();
            return manager.getStick('LEFT');
        };
    },
    'gamepad': () => {
        const { manager, pad } = createGamepadSetup();
        return (tilt, angle) => {
            pad.axes = [tilt * Math.cos(angle * DEGREE), -tilt * Math.sin(angle * DEGREE), 0, 0];
            manager.update();
            return manager.getStick('LEFT');
        };
    }
};

const near = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} is not ${expected}`);

for (const [name, create] of Object.entries(STICKS)) {
    describe(`deadzone of a ${name}`, () => {
        it('ignores small movements in any direction', () => {
            const tilt = create();
            for (let angle = 0; angle < 360; angle += 15) {
                assert.deepEqual(tilt(0.099, angle), { x: 0, y: 0 }, `at ${angle} degrees`);
            }
        });

        it('has no jump at its edge', () => {
            const tilt = create();
            let previous = 0;
            for (let amount = 0; amount <= 1; amount += 0.01) {
                const { x } = tilt(amount, 0);
                assert.ok(x >= previous && x - previous < 0.012, `from ${previous} to ${x}`);
                previous = x;
            }
            near(tilt(0.55, 0).x, 0.5, 'halfway between the deadzone and full tilt');
        });

        it('keeps the direction, also close to straight', () => {
            const tilt = create();
            for (const amount of [0.15, 0.25, 0.5, 1]) {
                for (let angle = -179; angle < 180; angle += 1) {
                    const { x, y } = tilt(amount, angle);
                    near(Math.atan2(y, x) / DEGREE, angle, `tilt ${amount}`);
                }
            }
        });

        it('leaves full tilt as it is', () => {
            const tilt = create();
            for (let angle = 0; angle < 360; angle += 15) {
                const { x, y } = tilt(1, angle);
                near(x, Math.cos(angle * DEGREE), 'x');
                near(y, Math.sin(angle * DEGREE), 'y');
            }
        });
    });
}

it('a touch joystick keeps its gate shape at full tilt', () => {
    const { manager, touch } = createTouchSetup(); // 1.1 by default
    touch('touchstart', 1, STICK_AT);
    touch('touchmove', 1, { x: STICK_AT.x + 100, y: STICK_AT.y + 100 });
    const { x, y } = manager.getStick('LEFT');
    near(x, 1.1 * Math.SQRT1_2, 'x');
    near(y, 1.1 * Math.SQRT1_2, 'y');
});

it('a touch joystick is exactly straight when the thumb is', () => {
    const { manager, touch } = createTouchSetup();
    touch('touchstart', 1, STICK_AT);
    for (const [dx, dy, expected] of [[0, 50, { x: 0, y: 1 }], [0, -50, { x: 0, y: -1 }], [-50, 0, { x: -1, y: 0 }]]) {
        touch('touchmove', 1, { x: STICK_AT.x + dx, y: STICK_AT.y + dy });
        assert.deepEqual(manager.getStick('LEFT'), expected);
    }
});

describe('gamepad axes', () => {
    const read = (axes, options) => {
        const { pad } = createGamepadSetup({ axes });
        return new GamepadDevice(pad, options).axes;
    };

    it('have one deadzone per stick', () => {
        assert.deepEqual(read([1, 0, 0.05, -0.05]), [1, 0, 0, 0]);
        assert.deepEqual(read([0.05, -0.05, 1, 0]), [0, 0, 1, 0]);
    });

    it('can be any number', () => {
        assert.deepEqual(read([1]), [1]);
        assert.deepEqual(read([0, 0, 0, 0, 0.05, -1]), [0, 0, 0, 0, 0, -1]);
    });

    it('can have a deadzone of 0 or of everything', () => {
        assert.deepEqual(read([0.05, -0.02, 0, 0], { deadzone: 0 }), [0.05, 0.02, 0, 0]);
        assert.deepEqual(read([0.9, 0, 0, 0], { deadzone: 1 }), [0, 0, 0, 0]);
    });

    it('use a deadzone set after connecting', () => {
        const { manager, pad } = createGamepadSetup();
        manager.getGamepads()[0].deadzone = 0.3;
        pad.axes = createPad({ axes: [0.2, 0.2, 0, 0] }).axes;
        manager.update();
        assert.deepEqual(manager.getStick('LEFT'), { x: 0, y: 0 });
    });
});
