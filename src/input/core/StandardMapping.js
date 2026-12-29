// Standard Gamepad button mapping
export const StandardMapping = {
    buttons: {
        A: 0,
        B: 1,
        X: 2,
        Y: 3,
        LB: 4,
        RB: 5,
        LT: 6,
        RT: 7,
        SELECT: 8,
        START: 9,
        LS: 10,
        RS: 11,
        DPAD_UP: 12,
        DPAD_DOWN: 13,
        DPAD_LEFT: 14,
        DPAD_RIGHT: 15,
        HOME: 16
    },
    axes: {
        LEFT_STICK_X: 0,
        LEFT_STICK_Y: 1,
        RIGHT_STICK_X: 2,
        RIGHT_STICK_Y: 3
    }
};

// Index of a button by its name, or by its own index. Null if there is no such button
export function findButtonIndex(button) {
    const index = Object.hasOwn(StandardMapping.buttons, button) ? StandardMapping.buttons[button] : button;
    return Number.isInteger(index) && index >= 0 ? index : null;
}

// Index of the button of each part of a control, eg: { up: 'DPAD_UP' } of a D-pad
export function parseButtons(buttons, parts, control) {
    const parsed = {};
    for (const [part, button] of Object.entries(buttons)) {
        if (!parts.includes(part)) {
            throw new Error(`A ${control} has no "${part}", only ${parts.join(', ')}`);
        }
        parsed[part] = findButtonIndex(button);
        if (parsed[part] === null) {
            throw new Error(`"${part}" of a ${control} is mapped to "${button}", which is not a button`);
        }
    }
    return parsed;
}
