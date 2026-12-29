// Sizes of an arm, relative to the D-pad. Its length is 1
const HALF_WIDTH = 0.33;
const GAP = 0.03; // from the center, keeps the arms apart
const CORNER = 0.1;

// Where each arm points to, up is positive
const DIRECTIONS = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };

// Outline of an arm of a D-pad that is centered at x, y. Four of them make a cross.
// The path can be the context of a canvas or a THREE.Shape
export function traceDPadArm(path, direction, x, y, size, yDown) {
    const [dx, dy] = DIRECTIONS[direction];
    const up = yDown ? -1 : 1;
    // Distance from the center towards the tip of the arm, and to its side
    const point = (along, side) => [
        x + (dx * along + dy * side) * size,
        y + (dy * along - dx * side) * size * up
    ];

    path.moveTo(...point(GAP, 0));
    path.lineTo(...point(GAP + HALF_WIDTH, HALF_WIDTH));
    path.lineTo(...point(1 - CORNER, HALF_WIDTH));
    path.quadraticCurveTo(...point(1, HALF_WIDTH), ...point(1, HALF_WIDTH - CORNER));
    path.lineTo(...point(1, CORNER - HALF_WIDTH));
    path.quadraticCurveTo(...point(1, -HALF_WIDTH), ...point(1 - CORNER, -HALF_WIDTH));
    path.lineTo(...point(GAP + HALF_WIDTH, -HALF_WIDTH));
    path.closePath();
}
