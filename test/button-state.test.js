import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { advance, createTouchSetup, createGamepadSetup } from './helpers/env.js';

mock.method(console, 'log', () => {}); // InputManager logs gamepad connections

const types = (events) => events.map((e) => e.type);

// Behaviour every device must share.
for (const [name, createSetup] of [['touch', createTouchSetup], ['gamepad', createGamepadSetup]]) {
    describe(`${name} button state`, () => {
        it('reports justPressed for exactly one frame after update()', () => {
            const { manager, press } = createSetup();
            manager.update();
            assert.equal(manager.isButtonJustPressed('A'), false);

            press();
            manager.update();
            assert.equal(manager.isButtonPressed('A'), true);
            assert.equal(manager.isButtonJustPressed('A'), true);
            assert.equal(manager.isButtonJustPressedForPlayer('A', 0), true);

            manager.update();
            assert.equal(manager.isButtonPressed('A'), true);
            assert.equal(manager.isButtonJustPressed('A'), false);
        });

        it('reports justReleased for exactly one frame after update()', () => {
            const { manager, press, release } = createSetup();
            press();
            manager.update();
            assert.equal(manager.isButtonJustReleased('A'), false);

            release();
            manager.update();
            assert.equal(manager.isButtonPressed('A'), false);
            assert.equal(manager.isButtonJustReleased('A'), true);
            assert.equal(manager.isButtonJustReleasedForPlayer('A', 0), true);

            manager.update();
            assert.equal(manager.isButtonJustReleased('A'), false);
        });

        it('emits buttondown, buttonup and buttonpress for a short press', () => {
            const { manager, events, press, release } = createSetup();
            press();
            manager.update();
            advance(120);
            release();
            manager.update();

            assert.deepEqual(events, [
                { type: 'buttondown', button: 0, duration: undefined },
                { type: 'buttonup', button: 0, duration: 120 },
                { type: 'buttonpress', button: 0, duration: 120 }
            ]);
        });

        it('emits buttonlongpress once per hold, and no buttonpress', () => {
            const { manager, events, press, release } = createSetup();
            for (let hold = 0; hold < 2; hold++) {
                events.length = 0;
                press();
                manager.update();
                advance(600);
                manager.update();
                advance(600);
                manager.update();
                release();
                manager.update();

                assert.deepEqual(types(events), ['buttondown', 'buttonlongpress', 'buttonup']);
                assert.equal(events[2].duration, 1200);
            }
        });

        it('classifies a hold that passes the threshold between frames as a long press', () => {
            const { manager, events, press, release } = createSetup();
            press();
            manager.update();
            advance(510);
            release();
            manager.update();
            assert.deepEqual(types(events), ['buttondown', 'buttonlongpress', 'buttonup']);
        });

        it('tracks press duration while held and resets it on release', () => {
            const { manager, press, release } = createSetup();
            press();
            manager.update();
            advance(80);
            assert.equal(manager.getButtonPressDuration('A'), 80);
            release();
            manager.update();
            assert.equal(manager.getButtonPressDuration('A'), 0);
        });
    });
}

describe('touches that start and end between frames', () => {
    it('reports a tap as pressed for one frame, then released', () => {
        const { manager, events, press, release } = createTouchSetup();
        press();
        advance(5);
        release();

        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
        assert.equal(manager.isButtonJustPressed('A'), true);
        assert.deepEqual(types(events), ['buttondown']);

        advance(16);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), false);
        assert.equal(manager.isButtonJustReleased('A'), true);
        assert.deepEqual(types(events), ['buttondown', 'buttonup', 'buttonpress']);
        assert.equal(events[1].duration, 5);
    });

    it('does not turn a tap into a long press when the next frame is late', () => {
        const { manager, events, press, release } = createTouchSetup();
        press();
        advance(5);
        release();
        advance(2000);
        manager.update();
        manager.update();
        assert.deepEqual(types(events), ['buttondown', 'buttonup', 'buttonpress']);
    });

    it('reports a release and re-press as a new press', () => {
        const { manager, events, press, release } = createTouchSetup();
        press();
        manager.update();
        advance(100);
        release();
        advance(4);
        press();

        manager.update();
        assert.equal(manager.isButtonJustReleased('A'), true);
        manager.update();
        assert.equal(manager.isButtonJustPressed('A'), true);
        assert.deepEqual(types(events), ['buttondown', 'buttonup', 'buttonpress', 'buttondown']);
        assert.equal(events[1].duration, 100);
    });

    it('keeps two quick taps separate when the second starts before the first is released on screen', () => {
        const { manager, events, press, release } = createTouchSetup();
        press();
        advance(5);
        release();
        manager.update();
        advance(50);
        press();
        manager.update();
        manager.update();
        advance(30);
        release();
        manager.update();
        assert.deepEqual(types(events), [
            'buttondown', 'buttonup', 'buttonpress',
            'buttondown', 'buttonup', 'buttonpress'
        ]);
        assert.deepEqual([events[1].duration, events[4].duration], [5, 30]);
    });

    it('measures a press up to its own release, not a later tap', () => {
        const { manager, events, press, release } = createTouchSetup();
        press();
        manager.update();
        advance(5);
        release();
        advance(2000);
        press();
        release();
        manager.update();
        assert.deepEqual(types(events), ['buttondown', 'buttonup', 'buttonpress']);
        assert.equal(events[1].duration, 5);
    });

    it('does not replay a backlog of taps made while updates were paused', () => {
        const { manager, events, press, release } = createTouchSetup();
        for (let i = 0; i < 20; i++) {
            press();
            release();
        }
        for (let i = 0; i < 10; i++) manager.update();
        assert.deepEqual(types(events), ['buttondown', 'buttonup', 'buttonpress']);
    });
});

it('pairs buttondown with buttonup for a gamepad button held while connecting', () => {
    const { manager, events, release } = createGamepadSetup({ held: true });
    manager.update();
    release();
    manager.update();
    assert.deepEqual(types(events), ['buttondown', 'buttonup', 'buttonpress']);
});
