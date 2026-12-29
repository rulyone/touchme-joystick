import { VisualControl } from './VisualControl.js';
import { StandardMapping } from '../core/StandardMapping.js';

// Name of a button if it's short enough to fit in it, like A or LB but not START
function getDefaultLabel(buttonIndex) {
    const names = Object.keys(StandardMapping.buttons);
    const name = names.find(name => StandardMapping.buttons[name] === buttonIndex);
    return name?.length <= 2 ? name : '';
}

// 35% closer to white. Returns colors other than hex numbers and hex strings as they are
function lighten(color) {
    if (typeof color === 'string') {
        const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
        if (!hex) return color;

        const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
        return '#' + lighten(parseInt(full, 16)).toString(16).padStart(6, '0');
    }

    const channel = (shift) => {
        const value = (color >> shift) & 0xff;
        return Math.round(value + (0xff - value) * 0.35) << shift;
    };
    return channel(16) | channel(8) | channel(0);
}

// Generic Button Control
export class ButtonVisualControl extends VisualControl {
    constructor(options) {
        super({ ...options, type: 'button' });

        this.buttonIndex = options.buttonIndex ?? 0;
        this.label = options.label ?? getDefaultLabel(this.buttonIndex);
        this.color = options.color ?? 0x4444ff;
        this.activeColor = options.activeColor ?? lighten(this.color);
        this.labelColor = options.labelColor ?? '#ffffff';

        this.isTouched = false;
        this._touchIds = new Set(); // every finger on this button
    }

    handleTouchStart(touch, screenX, screenY) {
        this._touchIds.add(touch.identifier);
        if (this.isTouched) return; // already held by another finger

        this.touchId = touch.identifier;
        this.isTouched = true;
        this.setHighlight(true);

        this.emit('press', {
            buttonIndex: this.buttonIndex,
            touchId: this.touchId
        });
    }


    handleTouchMove(touch, screenX, screenY) {
    }

    handleTouchEnd(touch) {
        if (!this._touchIds.delete(touch.identifier)) return;

        if (this._touchIds.size > 0) {
            // Still held by another finger
            this.touchId = this._touchIds.values().next().value;
            return;
        }

        this.touchId = null;
        this.isTouched = false;
        this.setHighlight(false);

        this.emit('release', {
            buttonIndex: this.buttonIndex,
            touchId: touch.identifier
        });
    }

    updateVisualState(visualMode = 'touch-only', playerIndex = 0) {
        if (this.touchId !== null) return; // Don't update if being touched
        
        let isPressed = false;
        
        switch(visualMode) {
            case 'all-inputs':
                // Show input from ANY device
                if (this.inputManager) {
                    isPressed = this.inputManager.isButtonPressed(this.buttonIndex);
                }
                break;
                
            case 'player-device':
                // Show input from specific player's device
                if (this.inputManager) {
                    isPressed = this.inputManager.isButtonPressedForPlayer(this.buttonIndex, playerIndex);
                }
                break;
                
            case 'touch-only':
            default:
                // Only show touch input
                if (this.parentDevice) {
                    isPressed = this.parentDevice.buttons[this.buttonIndex]?.pressed || false;
                }
                break;
        }
        
        this.setHighlight(isPressed);
    }

}