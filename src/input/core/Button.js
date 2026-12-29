// Button class with state tracking
//
// Input arrives whenever the browser delivers it, but games read it once per frame.
// update() records raw input at any time; commit() publishes it at the start of a frame.
// pressed/prevPressed therefore only change in commit(), and stay stable for the whole frame.
export class Button {
    constructor(index) {
        this.index = index;
        this.pressed = false;
        this.touched = false;
        this.value = 0.0;

        this.prevPressed = false;
        this.prevTouched = false;

        this.pressStartTime = null;
        this.touchStartTime = null;
        this.lastPressDuration = 0;
        this.longPressEmitted = false;

        this._raw = { pressed: false, touched: false, value: 0.0 };
        this._rawPressTime = 0;
        this._rawReleaseTime = 0;
        this._togglePending = false; // raw input has differed from pressed since the last commit
    }

    // Record raw input. Visible through pressed/touched/value after the next commit().
    update(pressed, touched = false, value = null) {
        if (pressed && !this._raw.pressed) {
            this._rawPressTime = performance.now();
        } else if (!pressed && this._raw.pressed) {
            // Keep the first release of the current press, later taps must not extend it
            if (!(this.pressed && this._togglePending)) {
                this._rawReleaseTime = performance.now();
            }
        }

        // Stays set even if the change is undone before the next commit (eg: a very fast tap)
        if (pressed !== this.pressed) {
            this._togglePending = true;
        }

        this._raw.pressed = pressed;
        this._raw.touched = touched;
        this._raw.value = value !== null ? value : (pressed ? 1.0 : 0.0);
    }

    // Advance one frame
    commit() {
        this.prevPressed = this.pressed;
        this.prevTouched = this.touched;

        // A change that was already undone is still shown for one frame, the next commit catches up
        const pressed = this._togglePending ? !this.pressed : this.pressed;
        this._togglePending = pressed !== this._raw.pressed;

        this.pressed = pressed;
        this.touched = this._raw.touched || pressed;
        this.value = pressed === this._raw.pressed ? this._raw.value : (pressed ? 1.0 : 0.0);

        if (this.justPressed) {
            this.pressStartTime = this._rawPressTime;
            this.longPressEmitted = false;
        } else if (this.justReleased) {
            this.lastPressDuration = this._rawReleaseTime - this.pressStartTime;
            this.pressStartTime = null;
        }

        if (this.touched && !this.prevTouched) {
            this.touchStartTime = performance.now();
        } else if (!this.touched && this.prevTouched) {
            this.touchStartTime = null;
        }
    }

    get justPressed() {
        return this.pressed && !this.prevPressed;
    }

    get justReleased() {
        return !this.pressed && this.prevPressed;
    }

    // Duration of the current press, 0 if not pressed. See lastPressDuration for finished presses
    getPressedDuration() {
        if (this.pressStartTime === null) return 0;
        const end = this._togglePending ? this._rawReleaseTime : performance.now();
        return end - this.pressStartTime;
    }
}
