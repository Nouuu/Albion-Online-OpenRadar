// synthetic: canvas points around a 500 px radar, placed by the pure function that pins far treasures on its edge.

import {describe, test, expect} from 'vitest';
import {placeMarkers} from './TreasuresDrawing.js';

const SIZE = 500;
const MARGIN = 40;
const SPACING = 40;
const place = (...points) => placeMarkers(points.map(([x, y]) => ({x, y})), SIZE, MARGIN, SPACING);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function expectApartOnTheEdge(markers) {
    for (const marker of markers) {
        expect(marker.inside).toBe(false);
        expect(Math.max(Math.abs(marker.x - 250), Math.abs(marker.y - 250))).toBeCloseTo(210, 6);
    }
    markers.forEach((a, i) => markers.slice(i + 1).forEach(b => expect(distance(a, b)).toBeGreaterThanOrEqual(SPACING - 1e-6)));
}

describe('placeMarkers', () => {
    test('@verified 2026-12-25: a treasure in view stays on its spot', () => {
        expect(place([250, 250], [300, 120], [41, 459])).toEqual([
            {x: 250, y: 250, inside: true}, {x: 300, y: 120, inside: true}, {x: 41, y: 459, inside: true},
        ]);
    });

    test.each([
        ['right', [2250, 250], [460, 250], 0],
        ['left', [-750, 250], [40, 250], Math.PI],
        ['top', [250, -1750], [250, 40], -Math.PI / 2],
        ['bottom right corner', [1250, 1250], [460, 460], Math.PI / 4],
        ['mostly right', [1250, 650], [460, 334], Math.atan2(400, 1000)],
        ['just past the edge', [461, 250], [460, 250], 0],
    ])('@verified 2026-12-25: a treasure out of view to the %s is pinned on the edge in its direction, the arrow points to it', (_, far, [x, y], angle) => {
        const [marker] = place(far);
        expect(marker.inside).toBe(false);
        expect(marker.x).toBeCloseTo(x, 6);
        expect(marker.y).toBeCloseTo(y, 6);
        expect(marker.angle).toBeCloseTo(angle, 6);
    });

    test.each([
        ['the same direction', [[2000, 700], [3000, 960]]],
        ['one corner', [[1250, 1250], [1300, 1250], [1250, 1300], [2250, 2250]]],
        ['the corner where the edge starts', [[-750, -750], [-760, -750], [-750, -760], [-1750, -1750]]],
        ['one spot', [[900, 250], [900, 250], [900, 250], [900, 250]]],
    ])('@verified 2026-12-25: treasures in %s sit side by side on the edge', (_, points) => {
        const markers = place(...points);
        expect(markers).toHaveLength(points.length);
        expectApartOnTheEdge(markers);
    });

    test('@verified 2026-12-25: each marker keeps the rank of its treasure, whatever the order around the edge', () => {
        const markers = place([-750, 250], [300, 300], [1250, 250]);
        expect(markers.map(m => Math.round(m.x))).toEqual([40, 300, 460]);
        expect(place()).toEqual([]);
    });
});
