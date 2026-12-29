// A touch that can become a slice: up, down, left or right. In pixels of the page, so the size of
// the control and the units of the world don't change how far a thumb has to go
export class Slice {
    constructor(x, y, time, distance) {
        this.direction = null; // only one for each touch, or going back to slice again would be another one
        this.landing = { x, y, time };
        this._distance = distance;
        this._last = { right: 0, up: 0, time };
    }

    // Returns when the thumb went far enough, only once. Null if it's not a slice yet, or it already was
    move(x, y, time) {
        if (this.direction !== null) return null;

        const last = this._last;
        const current = { right: x - this.landing.x, up: this.landing.y - y, time };
        this._last = current;

        // The longest side decides
        const side = Math.abs(current.right) > Math.abs(current.up) ? 'right' : 'up';
        const reached = Math.abs(current[side]);
        if (reached < this._distance) return null;

        const isPositive = current[side] > 0;
        this.direction = side === 'right'
            ? (isPositive ? 'right' : 'left')
            : (isPositive ? 'up' : 'down');

        // Browsers only say where the thumb is once per frame, it got there somewhere in between
        const before = isPositive ? last[side] : -last[side];
        return last.time + (time - last.time) * (this._distance - before) / (reached - before);
    }
}
