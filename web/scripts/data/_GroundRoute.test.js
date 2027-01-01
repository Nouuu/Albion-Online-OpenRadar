import {describe, expect, test} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {loadRealGround, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {lineFrom, spreadFrom} from './GroundRoute.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const {zones} = loadRealZonesDatabase();

function groundUnder({cells, bounds: {min, max}}) {
    const width = max[0] - min[0];
    return ({x, y}) => cells[Math.floor(y - min[1]) * width + Math.floor(x - min[0])];
}

function twentyPlacesPerPiece(points) {
    return points.slice(1).flatMap((to, i) => {
        const from = points[i];
        return Array.from({length: 20}, (_, k) => ({x: from.x + (to.x - from.x) * k / 20, y: from.y + (to.y - from.y) * k / 20}));
    });
}

function wallsMet(points, ground) {
    const at = groundUnder(ground);
    const places = twentyPlacesPerPiece(points);
    return places.filter(({x, y}, i) => {
        const before = places[i - 1] ?? places[i];
        const betweenTwoWalls = !at({x, y: before.y}) && !at({x: before.x, y});
        return !at({x, y}) || betweenTwoWalls;
    });
}

function farthestFrom(points, others) {
    return Math.max(...others.map(other => Math.min(...points.map(point => distance(point, other)))));
}

function metersToWall(place, ground) {
    const at = groundUnder(ground);
    const around = Array.from({length: 11 * 11}, (_, i) => ({x: Math.floor(place.x) + i % 11 - 5, y: Math.floor(place.y) + Math.floor(i / 11) - 5}));
    const walls = around.filter(({x, y}) => !at({x, y}));
    const toWall = ({x, y}) => Math.hypot(Math.max(x - place.x, 0, place.x - x - 1), Math.max(y - place.y, 0, place.y - y - 1));
    return Math.min(...walls.map(toWall));
}

const VARIABLE = 2;
const DUSKLIGHT_FEN = '0206';
const EXIT_TO_FALSESTEP_MARSH = {x: -150.5, y: -380.5};

async function placesInDusklightFen() {
    const {messages} = await loadFixture('router', 'thetford-to-falsestep-marsh');
    const answers = messages.filter(({parameters}) => parameters[253] === 2);
    const from = messages.indexOf(answers[1]);
    const to = messages.indexOf(answers[2]);
    return messages.slice(from, to).filter(({kind}) => kind === 'request').map(({parameters: {1: [x, y]}}) => ({x, y}));
}

describe('line on the ground of a zone', () => {
    test('pcap-derived: in Dusklight Fen it goes from the player to the exit, as long as worked out by another calculation', async () => {
        const places = await placesInDusklightFen();
        const spread = spreadFrom(loadRealGround(DUSKLIGHT_FEN), EXIT_TO_FALSESTEP_MARSH);

        for (const [place, meters] of [[0, 799], [4, 560], [8, 280.5]]) {
            const line = lineFrom(spread, places[place]);
            expect(distance(line.points[0], places[place])).toBeLessThan(0.001);
            expect(distance(line.points.at(-1), EXIT_TO_FALSESTEP_MARSH)).toBeLessThan(7);
            expect(Math.abs(line.meters / meters - 1)).toBeLessThan(0.02);
        }
    });

    test.each([
        ['Dusklight Fen, one bridge', '0206'],
        ['Sleetwater Basin, bridges and fords', '0201'],
        ['Chillhag, most fords, 900 m wide', '0202'],
        ['Deepwood Gorge, places the game fills in several ways', '1327'],
        ['Windgrass Fields, free ground up to the border', '3333'],
        ['Black Monastery, free ground all around the border', '0356'],
        ['Redstone Pass, a passage', 'PSG-0055'],
    ])('synthetic: no line meets a wall, from 120 places to each exit of %s', (_, zone) => {
        const ground = loadRealGround(zone);
        const at = groundUnder(ground);
        const [left, bottom] = ground.bounds.min;
        const width = ground.bounds.max[0] - left;
        const places = Array.from({length: 120}, (_, i) => ({x: left + (i * 0.618034 % 1) * width, y: bottom + (i * 0.754878 % 1) * width})).filter(at);
        expect(places.length).toBeGreaterThan(30);
        for (const [, , x, y] of zones[zone].links) {
            const spread = spreadFrom(ground, {x, y});
            for (const place of places) {
                const {points} = lineFrom(spread, place);
                expect(wallsMet(points, ground), `from ${place.x} ${place.y} to ${x} ${y}`).toEqual([]);
                expect(distance(points.at(-1), {x, y})).toBeLessThan(7);
            }
        }
    }, 30000);

    test.each([
        ['Widemoor Delta', '0317', {x: -130.13962, y: 121.08733}, {x: -129.5, y: 128.5}],
        ['Bowscale Fell', '3208', {x: 302.22192, y: -164.62639}, {x: 297.5, y: -167.5}],
        ['Yew Wood', '1211', {x: 244.67139, y: -328.52856}, {x: 244.5, y: -326.5}],
    ])('pcap-derived: in %s the player stood on a blocked cell, the line leaves from the nearest free one', (_, zone, place, nearest) => {
        const ground = loadRealGround(zone);
        const [[, , x, y]] = zones[zone].links;

        const {points} = lineFrom(spreadFrom(ground, {x, y}), place);

        expect(points[0]).toEqual(nearest);
        expect(wallsMet(points, ground)).toEqual([]);
    });

    test('synthetic: across Deepwood Gorge the line leaves alone the places the game fills in several ways, 45 m longer than straight through', () => {
        const ground = loadRealGround('1327');
        const at = groundUnder(ground);

        const {points, meters} = lineFrom(spreadFrom(ground, {x: -375.5, y: 110.5}), {x: 60.5, y: 375.5});

        expect(twentyPlacesPerPiece(points).filter(place => at(place) === VARIABLE)).toEqual([]);
        expect(Math.abs(meters / 575 - 1)).toBeLessThan(0.02);
    });

    test('synthetic: across Murkweald it cuts 24 m of such a place, the way around is longer by more than that', () => {
        const ground = loadRealGround('1210');
        const at = groundUnder(ground);

        const {points, meters} = lineFrom(spreadFrom(ground, {x: 209.5, y: -375.5}), {x: -285.5, y: -328.5});
        const places = twentyPlacesPerPiece(points);
        const metersInside = meters * places.filter(place => at(place) === VARIABLE).length / places.length;

        expect(Math.abs(metersInside - 24)).toBeLessThan(3);
        expect(Math.abs(meters / 542 - 1)).toBeLessThan(0.02);
    });

    test('pcap-derived: across Dusklight Fen the line bends, it never breaks: one point per meter and, past the first ones, 15 degrees at most between two', async () => {
        const spread = spreadFrom(loadRealGround(DUSKLIGHT_FEN), EXIT_TO_FALSESTEP_MARSH);

        for (const place of await placesInDusklightFen()) {
            const {points} = lineFrom(spread, place);
            const pieces = points.slice(1).map((to, i) => ({x: to.x - points[i].x, y: to.y - points[i].y}));
            const turns = pieces.slice(1).map((piece, i) => Math.abs(Math.atan2(pieces[i].x * piece.y - pieces[i].y * piece.x, pieces[i].x * piece.x + pieces[i].y * piece.y)));
            expect(Math.max(...pieces.map(({x, y}) => Math.hypot(x, y)))).toBeLessThan(1.5);
            expect(Math.max(...turns.slice(6)) * 180 / Math.PI).toBeLessThan(15);
        }
    });

    test('synthetic: in the gates and on the bridge too, a long line keeps 1 m from the walls, but at its two ends', async () => {
        const ground = loadRealGround(DUSKLIGHT_FEN);

        const {points} = lineFrom(spreadFrom(ground, EXIT_TO_FALSESTEP_MARSH), {x: 70, y: 370});

        expect(Math.min(...points.slice(7, -7).map(point => metersToWall(point, ground)))).toBeGreaterThan(1);
    });

    test('synthetic: around a rock of Frostspring Volcano the line does not touch the corner of the wall', () => {
        const ground = loadRealGround('4351');

        const {points} = lineFrom(spreadFrom(ground, {x: 10.5, y: 249.5}), {x: 376.90466, y: -29.35378});

        expect(wallsMet(points, ground)).toEqual([]);
    });

    test.each([
        [-173.9, -349.1], [275.1, -330.1], [226.9, -323.9], [290.9, -304.1], [-20.1, -291.9], [-299.1, -279.9],
    ])('synthetic: a player close to a wall of Dusklight Fen, at %d %d: the line leaves without touching it', (x, y) => {
        const ground = loadRealGround(DUSKLIGHT_FEN);

        const {points} = lineFrom(spreadFrom(ground, EXIT_TO_FALSESTEP_MARSH), {x, y});

        expect(wallsMet(points, ground)).toEqual([]);
    });

    test('synthetic: on a walk of 100 m in Chillhag, one meter at a time and never straight: the rest of the line stays where it is', () => {
        const spread = spreadFrom(loadRealGround('0202'), {x: -413.5, y: -0.5});
        const walk = lineFrom(spread, {x: 142.5, y: -16.5}).points.map(({x, y}, i) => ({x, y: y + (i % 2 ? 0.3 : -0.3)}));

        let line;
        for (const place of walk.filter(({x}) => x < -100 && x > -200)) {
            const before = line;
            line = lineFrom(spread, place, before);
            if (before) expect(farthestFrom(before.points, line.points), `at ${place.x} ${place.y}`).toBeLessThan(2);
        }
    });

    test('synthetic: off the line in Dusklight Fen, another way is taken as soon as it saves 3 m', () => {
        const spread = spreadFrom(loadRealGround(DUSKLIGHT_FEN), EXIT_TO_FALSESTEP_MARSH);
        const walk = Array.from({length: 200}, (_, i) => ({x: 90 + i / 4, y: 104 - i / 4}));

        let line;
        const longer = walk.map(place => {
            line = lineFrom(spread, place, line);
            return line.meters - lineFrom(spread, place).meters;
        });

        expect(Math.max(...longer)).toBeLessThan(4);
        expect(longer.at(-1)).toBeLessThan(4);
    });
});
