import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, createManager } from './helpers/env.js';
import { CompositeCanvasRenderer } from '../src/input/renderers/CompositeCanvasRenderer.js';

globalThis.requestAnimationFrame = () => {};

const AT = { x: 100, y: 100 };

function touch(canvas, type, id, x, y) {
    const event = new Event(type, { cancelable: true });
    event.changedTouches = [{ identifier: id, clientX: x, clientY: y }];
    canvas.dispatchEvent(event);
    return event;
}

describe('canvases added after creating the device', () => {
    // One canvas per player, below each other
    const setup = () => {
        const manager = createManager();
        const renderer = new CompositeCanvasRenderer();
        const [first, late] = [createCanvas(), createCanvas({ top: 500 })];
        renderer.addCanvas('first', first);
        const device = manager.createOnScreenDevice({ renderer });
        device.createButton({ id: 'a', position: AT, size: 30, buttonIndex: 0 });

        const addLate = () => {
            renderer.addCanvas('late', late);
            renderer.setActiveCanvas('late');
        };
        return { manager, renderer, first, late, device, addLate };
    };

    it('react to touches', () => {
        const { manager, late, device, addLate } = setup();
        addLate();
        device.createButton({ id: 'b', position: AT, size: 30, buttonIndex: 1 });

        touch(late, 'touchstart', 1, 100, 600);
        manager.update();
        assert.deepEqual([manager.isButtonPressed('A'), manager.isButtonPressed('B')], [false, true]);
    });

    it('work for every device of the renderer', () => {
        const { manager, renderer, late, addLate } = setup();
        const other = manager.createOnScreenDevice({ renderer });
        addLate();
        other.createButton({ id: 'b', position: AT, size: 30, buttonIndex: 1 });
        touch(late, 'touchstart', 1, 100, 600);
        manager.update();
        assert.equal(manager.isButtonPressed('B'), true);
    });

    it('can be the first ones', () => {
        const manager = createManager();
        const renderer = new CompositeCanvasRenderer();
        const device = manager.createOnScreenDevice({ renderer });
        const canvas = createCanvas();
        renderer.addCanvas('only', canvas);
        device.createButton({ id: 'a', position: AT, size: 30, buttonIndex: 0 });
        touch(canvas, 'touchstart', 1, 100, 100);
        manager.update();
        assert.equal(manager.isButtonPressed('A'), true);
    });

    it('are left alone once the device is removed', () => {
        const { manager, device, first, late, addLate } = setup();
        addLate();
        manager.removeDevice(device.id);
        for (const canvas of [first, late]) {
            assert.equal(touch(canvas, 'touchstart', 1, 100, 100).defaultPrevented, false);
        }
    });

    it('are left alone if the device was removed before', () => {
        const { manager, device, late, addLate } = setup();
        manager.removeDevice(device.id);
        addLate();
        assert.equal(touch(late, 'touchstart', 1, 100, 600).defaultPrevented, false);
    });

    it('do not keep listeners on a canvas that was replaced', () => {
        const { manager, renderer, device, first } = setup();
        renderer.addCanvas('first', createCanvas());
        manager.removeDevice(device.id);
        assert.equal(touch(first, 'touchstart', 1, 100, 100).defaultPrevented, false);
    });
});
