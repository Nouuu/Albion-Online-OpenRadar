export function placesAlong(points, metersApart) {
    return points.slice(1).flatMap((to, i) => {
        const from = points[i];
        const count = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / metersApart);
        return Array.from({length: count}, (_, k) => ({x: from.x + (to.x - from.x) * k / count, y: from.y + (to.y - from.y) * k / count}));
    });
}

export function farthestFrom(points, others) {
    const places = placesAlong(points, 1);
    return Math.max(...placesAlong(others, 1).map(other => Math.min(...places.map(({x, y}) => Math.hypot(x - other.x, y - other.y)))));
}
