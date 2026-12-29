// How small and how big players can make a control, relative to the size that the game gave it
const MIN_SCALE = 0.5;
const MAX_SCALE = 2;
const MIN_PINCH = 30; // pixels between two fingers, closer ones would resize too fast

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// Keep a control between two edges, in any order, with some space to each. In the middle if it doesn't fit
function clampBetween(value, edge, otherEdge, space, otherSpace) {
    const direction = Math.sign(otherEdge - edge);
    const first = edge + space * direction;
    const last = otherEdge - otherSpace * direction;
    if ((last - first) * direction < 0) return (first + last) / 2;
    return clamp(value, Math.min(first, last), Math.max(first, last));
}

// Layouts are saved by games, so they can be old or broken
function parsePlace(place) {
    const horizontal = ['left', 'right'].find(edge => Number.isFinite(place?.[edge]));
    const vertical = ['top', 'bottom'].find(edge => Number.isFinite(place?.[edge]));
    return {
        ...(horizontal && vertical && { [horizontal]: place[horizontal], [vertical]: place[vertical] }),
        ...(Number.isFinite(place?.scale) && { scale: clamp(place.scale, MIN_SCALE, MAX_SCALE) })
    };
}

// Lets the player move and resize the controls of an OnScreenDevice.
// Places are the distances to the closest edges of the canvas, so they also make sense after it
// changes its size: { left or right, top or bottom, scale }
export class LayoutEditor {
    constructor(device) {
        this._device = device;
        this._places = new Map(); // control id -> place, only of the ones that the player changed
        this._grab = null; // the control that is being dragged, and its fingers
    }

    getLayout() {
        return Object.fromEntries([...this._places].map(([id, place]) => [id, { ...place }]));
    }

    setLayout(layout) {
        this._grab = null;
        this._places.clear();
        for (const [id, value] of Object.entries(layout ?? {})) {
            const place = parsePlace(value);
            if (Object.keys(place).length > 0) {
                this._places.set(id, place);
            }
        }
        for (const control of this._device.controls.values()) {
            this.apply(control);
        }
    }

    // The canvas or the camera can change at any time
    refresh() {
        for (const id of this._places.keys()) {
            const control = this._device.controls.get(id);
            if (control) this.apply(control);
        }
    }

    apply(control) {
        const place = this._places.get(control.id);
        if (!place) {
            control._arrange(null, 1);
            return;
        }

        const { left, right, top, bottom, scale = 1 } = place;
        if (left === undefined && right === undefined) {
            control._arrange(null, scale);
            return;
        }

        const edges = this._findEdges(control);
        if (!edges) return; // eg: the canvas is hidden

        const toRight = Math.sign(edges.right - edges.left);
        const toBottom = Math.sign(edges.bottom - edges.top);
        const position = this._keepInside(control, edges, scale, {
            x: left !== undefined ? edges.left + left * toRight : edges.right - right * toRight,
            y: top !== undefined ? edges.top + top * toBottom : edges.bottom - bottom * toBottom
        });
        control._arrange(position, scale, (edges.left + edges.right) / 2);
    }

    _keepInside(control, edges, scale, { x, y }) {
        const getSpace = (side) => control._getExtent(side) * control._ownSize * scale;
        return {
            x: clampBetween(x, edges.left, edges.right, getSpace('left'), getSpace('right')),
            y: clampBetween(y, edges.top, edges.bottom, getSpace('up'), getSpace('down'))
        };
    }

    // Edges of the canvas of a control, in world coordinates. Null if they can't be known
    _findEdges(control) {
        const { renderer } = this._device;
        const canvas = renderer.getCanvasForVisual?.(control.visual) ?? renderer.getCanvas();
        const { left, top, width, height } = renderer._getContentRect?.(canvas) ?? canvas.getBoundingClientRect();
        const middleX = left + width / 2;
        const middleY = top + height / 2;

        const edges = {
            left: this._toWorld(control, left, middleY)?.x,
            right: this._toWorld(control, left + width, middleY)?.x,
            top: this._toWorld(control, middleX, top)?.y,
            bottom: this._toWorld(control, middleX, top + height)?.y
        };
        const areKnown = Object.values(edges).every(Number.isFinite)
            && edges.left !== edges.right && edges.top !== edges.bottom;
        return areKnown ? edges : null;
    }

    _toWorld(control, screenX, screenY) {
        const canvasId = this._device.renderer.visualToCanvas?.get(control.visual?.id);
        return control._getWorldPosition(screenX, screenY, canvasId);
    }

    // Returns whether the finger is going to change a control
    start({ identifier, clientX: x, clientY: y }) {
        if (this._grab) {
            // A second finger resizes, it can be anywhere because small controls don't have space for two
            if (!this._grab.pinch) {
                const distance = Math.max(Math.hypot(x - this._grab.x, y - this._grab.y), MIN_PINCH);
                this._grab.pinch = { identifier, x, y, distance, scale: this._grab.scale };
            }
            return true;
        }

        const control = this._findControl(x, y);
        const world = control && this._toWorld(control, x, y);
        if (!world) return false;

        this._grab = {
            control,
            identifier,
            x,
            y,
            offsetX: control.position.x - world.x,
            offsetY: control.position.y - world.y,
            scale: this._places.get(control.id)?.scale ?? 1,
            pinch: null,
            hasChanged: false
        };
        return true;
    }

    _findControl(x, y) {
        const { controls, thumbRadius } = this._device;
        return [...controls.values()]
            .filter(control => control._isOver(x, y, thumbRadius))
            .sort((a, b) => a._getDistance(x, y) / a.size - b._getDistance(x, y) / b.size)[0];
    }

    move({ identifier, clientX: x, clientY: y }) {
        const grab = this._grab;
        const finger = [grab, grab?.pinch].find(finger => finger?.identifier === identifier);
        if (!finger || (finger.x === x && finger.y === y)) return;

        finger.x = x;
        finger.y = y;
        const { control, pinch } = grab;
        if (pinch) {
            const distance = Math.hypot(pinch.x - grab.x, pinch.y - grab.y);
            grab.scale = clamp(pinch.scale * distance / pinch.distance, MIN_SCALE, MAX_SCALE);
        }

        const world = this._toWorld(control, grab.x, grab.y);
        const edges = this._findEdges(control);
        if (!world || !edges) return;

        const position = this._keepInside(control, edges, grab.scale, {
            x: world.x + grab.offsetX,
            y: world.y + grab.offsetY
        });
        const [fromLeft, fromRight] = [edges.left, edges.right].map(edge => Math.abs(position.x - edge));
        const [fromTop, fromBottom] = [edges.top, edges.bottom].map(edge => Math.abs(position.y - edge));
        this._places.set(control.id, {
            ...(fromLeft <= fromRight ? { left: fromLeft } : { right: fromRight }),
            ...(fromTop <= fromBottom ? { top: fromTop } : { bottom: fromBottom }),
            ...(grab.scale !== 1 && { scale: grab.scale })
        });
        this.apply(control);
        grab.hasChanged = true;
    }

    end(identifier) {
        if (this._grab?.pinch?.identifier === identifier) {
            this._grab.pinch = null;
        } else if (this._grab?.identifier === identifier) {
            this.stop();
        }
    }

    // Let go of the control that is being dragged
    stop() {
        const grab = this._grab;
        this._grab = null;
        if (grab?.hasChanged) {
            this._device.emit('layoutchange', { device: this._device, layout: this.getLayout() });
        }
    }

    forget(control) {
        if (this._grab?.control === control) {
            this._grab = null;
        }
    }
}
