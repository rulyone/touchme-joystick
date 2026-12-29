// Sizes of an arm, relative to the D-pad. It ends at 1, unless its D-pad has arms of different sizes
const HALF_WIDTH = 0.33;
const GAP = 0.03; // from the center, keeps the arms apart
const LENGTH = 1 - HALF_WIDTH - GAP; // without the part between the arms next to it
const CORNER = 0.1;

// A double arm goes after the one with the same direction. Both end in a point then, like ︽
const POINT = 0.22; // how much the point sticks out
const POINTED_LENGTH = 0.72;
const DOUBLE_GAP = 0.08;
const DOUBLE_LENGTH = 0.49;

// Where each arm points to, up is positive
export const DIRECTIONS = {
    up: [0, 1],
    down: [0, -1],
    left: [-1, 0],
    right: [1, 0],
    doubleUp: [0, 1],
    doubleDown: [0, -1],
    doubleLeft: [-1, 0],
    doubleRight: [1, 0]
};
export const DOUBLES = { up: 'doubleUp', down: 'doubleDown', left: 'doubleLeft', right: 'doubleRight' };
const SINGLES = Object.fromEntries(Object.entries(DOUBLES).map(([single, double]) => [double, single]));
const CROSS = { up: 1, down: 1, left: 1, right: 1 };

export const POINT_SLOPE = POINT / HALF_WIDTH;

// The arm on a side of another one: 1 is to the right of it, -1 to the left
function getNeighbor(direction, side) {
    const [dx, dy] = DIRECTIONS[direction];
    return Object.keys(DOUBLES).find(name => DIRECTIONS[name][0] === dy * side && DIRECTIONS[name][1] === -dx * side);
}

// Half of the width of an arm, and where it starts and ends from the center. Relative to the size of
// the D-pad. Sizes has the relative size of each of its arms, 1 by default
export function measureDPadArm(direction, sizes) {
    const scale = sizes[direction] ?? 1;
    const halfWidth = HALF_WIDTH * scale;

    if (direction in SINGLES) {
        const start = measureDPadArm(SINGLES[direction], sizes).end + DOUBLE_GAP;
        return { halfWidth, start, end: start + DOUBLE_LENGTH * scale };
    }

    const isPointed = DOUBLES[direction] in sizes;
    const neighbors = [1, -1].map(side => sizes[getNeighbor(direction, side)] ?? 1);
    const start = HALF_WIDTH * Math.max(...neighbors) + GAP;
    return { halfWidth, start, end: start + (isPointed ? POINTED_LENGTH : LENGTH) * scale };
}

// Outline of an arm of a D-pad that is centered at x, y. Its sizes tell which other arms it has.
// The path can be the context of a canvas or a THREE.Shape
export function traceDPadArm(path, { direction, sizes = CROSS }, x, y, size, yDown) {
    const [dx, dy] = DIRECTIONS[direction];
    const up = yDown ? -1 : 1;
    // Distance from the center towards the tip of the arm, and to its side
    const point = (along, side) => [
        x + (dx * along + dy * side) * size,
        y + (dy * along - dx * side) * size * up
    ];
    const { halfWidth, start, end } = measureDPadArm(direction, sizes);
    const shoulder = end - POINT_SLOPE * halfWidth;

    if (direction in SINGLES) {
        path.moveTo(...point(start, 0));
        path.lineTo(...point(start - POINT_SLOPE * halfWidth, halfWidth));
        path.lineTo(...point(shoulder, halfWidth));
        path.lineTo(...point(end, 0));
        path.lineTo(...point(shoulder, -halfWidth));
        path.lineTo(...point(start - POINT_SLOPE * halfWidth, -halfWidth));
        path.closePath();
        return;
    }

    // Arms leave space for the ones next to them, and fill it if there is none
    const getInnerCorner = (side) => {
        const neighbor = getNeighbor(direction, side);
        return neighbor in sizes ? GAP + HALF_WIDTH * sizes[neighbor] : GAP;
    };

    path.moveTo(...point(GAP, 0));
    path.lineTo(...point(getInnerCorner(1), halfWidth));
    if (DOUBLES[direction] in sizes) {
        path.lineTo(...point(shoulder, halfWidth));
        path.lineTo(...point(end, 0));
        path.lineTo(...point(shoulder, -halfWidth));
    } else {
        const corner = CORNER * (sizes[direction] ?? 1);
        path.lineTo(...point(end - corner, halfWidth));
        path.quadraticCurveTo(...point(end, halfWidth), ...point(end, halfWidth - corner));
        path.lineTo(...point(end, corner - halfWidth));
        path.quadraticCurveTo(...point(end, -halfWidth), ...point(end - corner, -halfWidth));
    }
    path.lineTo(...point(getInnerCorner(-1), -halfWidth));
    path.closePath();
}
