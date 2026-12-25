export function placeMarkers(points, size, margin, spacing) {
    const center = size / 2;
    const half = center - margin;
    const side = 2 * half;
    const edge = 4 * side;

    const along = (dx, dy) => {
        if (Math.abs(dy) >= Math.abs(dx)) return dy < 0 ? half - half * dx / dy : 2 * side + half - half * dx / dy;
        return dx > 0 ? side + half + half * dy / dx : 3 * side + half + half * dy / dx;
    };
    const spot = position => {
        const p = (position + edge) % edge;
        const offset = p % side - half;
        return [[offset, -half], [half, offset], [-offset, half], [-half, -offset]][Math.floor(p / side)];
    };

    const markers = points.map(({x, y}) => ({x, y, inside: Math.max(Math.abs(x - center), Math.abs(y - center)) <= half}));
    const far = markers.filter(marker => !marker.inside)
        .map(marker => ({marker, target: {x: marker.x, y: marker.y}, position: along(marker.x - center, marker.y - center)}))
        .sort((a, b) => a.position - b.position);

    const gap = spacing * Math.SQRT2;
    const before = i => far[i].position - (far.at(i - 1).position - (i ? 0 : edge));
    const first = far.reduce((best, _, i) => before(i) > before(best) ? i : best, 0);
    let last = -Infinity;
    for (let k = 0; k < far.length; k++) {
        const {marker, target, position} = far[(first + k) % far.length];
        last = Math.max(first + k < far.length ? position : position + edge, last + gap);
        const [dx, dy] = spot(last);
        marker.x = center + dx;
        marker.y = center + dy;
        marker.angle = Math.atan2(target.y - marker.y, target.x - marker.x);
    }
    return markers;
}
