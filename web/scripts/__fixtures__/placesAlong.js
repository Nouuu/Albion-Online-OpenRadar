import {distance} from '../data/GroundRoute.js';

export function placesAlong(points, metersApart) {
    return points.slice(1).flatMap((to, i) => {
        const from = points[i];
        const count = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / metersApart);
        return Array.from({length: count}, (_, k) => ({x: from.x + (to.x - from.x) * k / count, y: from.y + (to.y - from.y) * k / count}));
    });
}

export function straysFrom(points, others, meters) {
    const places = placesAlong(points, 1);
    return placesAlong(others, 1).some(other => !places.some(place => distance(place, other) <= meters));
}
