// Ignores a stick until it's tilted more than the deadzone (0 to 1). From there it grows from 0,
// so there is no jump, and keeps its direction. Full tilt stays as it is
export function applyDeadzone(x, y, deadzone) {
    const tilt = Math.hypot(x, y);
    if (tilt <= deadzone) return { x: 0, y: 0 };
    if (tilt >= 1) return { x, y };

    const scale = (tilt - deadzone) / ((1 - deadzone) * tilt);
    return { x: x * scale, y: y * scale };
}
