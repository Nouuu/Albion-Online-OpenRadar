import {describe, expect, test} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {placesAlong} from '../__fixtures__/placesAlong.js';
import {loadRealGround, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {spreadFrom} from '../__fixtures__/spreadFrom.js';
import {lineAlong, lineFrom, spreadAround, spreadOverZone} from './GroundRoute.js';
import {OperationCodes} from '../utils/OperationCodes.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const {zones} = loadRealZonesDatabase();

function groundUnder({cells, bounds: {min, max}}) {
    const width = max[0] - min[0];
    return ({x, y}) => cells[Math.floor(y - min[1]) * width + Math.floor(x - min[0])];
}

function wallsMet(points, ground) {
    const at = groundUnder(ground);
    const places = placesAlong(points, 0.05);
    return places.filter(({x, y}, i) => {
        const before = places[i - 1] ?? places[i];
        return !at({x, y}) || !at({x, y: before.y}) || !at({x: before.x, y});
    });
}

function turnsIn(points) {
    const apart = points.filter((point, i) => i === 0 || distance(point, points[i - 1]) > 0.01);
    const pieces = apart.slice(1).map((to, i) => ({x: to.x - apart[i].x, y: to.y - apart[i].y}));
    return pieces.slice(1).map((piece, i) => Math.atan2(pieces[i].x * piece.y - pieces[i].y * piece.x, pieces[i].x * piece.x + pieces[i].y * piece.y) * 180 / Math.PI);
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
    const answers = messages.filter(({parameters}) => parameters[253] === OperationCodes.Join);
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
    }, 20_000);

    test('synthetic: across Deepwood Gorge the line leaves alone the places the game fills in several ways, 45 m longer than straight through', () => {
        const ground = loadRealGround('1327');
        const at = groundUnder(ground);

        const {points, meters} = lineFrom(spreadFrom(ground, {x: -375.5, y: 110.5}), {x: 60.5, y: 375.5});

        expect(placesAlong(points, 0.05).filter(place => at(place) === VARIABLE)).toEqual([]);
        expect(Math.abs(meters / 575 - 1)).toBeLessThan(0.02);
    });

    test('synthetic: across Murkweald it cuts 24 m of such a place, the way around is longer by more than that', () => {
        const ground = loadRealGround('1210');
        const at = groundUnder(ground);

        const {points, meters} = lineFrom(spreadFrom(ground, {x: 209.5, y: -375.5}), {x: -285.5, y: -328.5});
        const places = placesAlong(points, 0.05);
        const metersInside = meters * places.filter(place => at(place) === VARIABLE).length / places.length;

        expect(Math.abs(metersInside - 24)).toBeLessThan(3);
        expect(Math.abs(meters / 542 - 1)).toBeLessThan(0.02);
    });

    test('pcap-derived: across Dusklight Fen the line bends, it never breaks: 15 degrees at most from one piece to the next', async () => {
        const spread = spreadFrom(loadRealGround(DUSKLIGHT_FEN), EXIT_TO_FALSESTEP_MARSH);

        for (const place of await placesInDusklightFen()) {
            expect(Math.max(...turnsIn(lineFrom(spread, place).points).map(Math.abs))).toBeLessThan(15);
        }
    });

    test('pcap-derived: around the corner of a variable place of Drownfield Quag the line turns to one side only', () => {
        const spread = spreadFrom(loadRealGround('0340'), {x: 380.5, y: -150.5});

        const {points} = lineFrom(spread, {x: -57.83886, y: 78.394196});
        const turnsThere = turnsIn(points.filter(point => distance(point, points[0]) < 70));

        expect(turnsThere.filter(turn => turn < -1)).toEqual([]);
        expect(Math.max(...turnsThere)).toBeLessThan(35);
    });

    test('synthetic: in the gates and on the bridge too, a long line keeps 1 m from the walls, but at its two ends', async () => {
        const ground = loadRealGround(DUSKLIGHT_FEN);

        const {points} = lineFrom(spreadFrom(ground, EXIT_TO_FALSESTEP_MARSH), {x: 70, y: 370});

        expect(Math.min(...placesAlong(points, 1).slice(7, -7).map(place => metersToWall(place, ground)))).toBeGreaterThan(1);
    });

    test.each([
        ['Frostspring Volcano', '4351', {x: 376.90466, y: -29.35378}, {x: 10.5, y: 249.5}],
        ['Oakcopse', '1204', {x: -16.5, y: -344.5}, {x: -375.5, y: 0.5}],
        ['Windripple Fen', '0204', {x: 32.5, y: -378.5}, {x: -380.5, y: -29.5}],
        ['Mudfoot Mounds', '0337', {x: 9.5, y: -266.5}, {x: -159.5, y: 380.5}],
    ])('synthetic: in %s the line does not touch the corner of a wall', (_, zone, place, exit) => {
        const ground = loadRealGround(zone);

        const {points} = lineFrom(spreadFrom(ground, exit), place);

        expect(wallsMet(points, ground)).toEqual([]);
    });

    test.each([
        [-173.9, -349.1], [275.1, -330.1], [226.9, -323.9], [290.9, -304.1], [-20.1, -291.9], [-299.1, -279.9],
    ])('synthetic: a player close to a wall of Dusklight Fen, at %d %d: the line leaves without touching it', (x, y) => {
        const ground = loadRealGround(DUSKLIGHT_FEN);

        const {points} = lineFrom(spreadFrom(ground, EXIT_TO_FALSESTEP_MARSH), {x, y});

        expect(wallsMet(points, ground)).toEqual([]);
    });

    describe('synthetic: what lies behind the attackers is worked out again, the rest of the zone once', () => {
        function costOfWay({costs, nextCells, width}, cell) {
            let cost = 0;
            let steps = 0;
            for (let to = cell; nextCells[to] !== to; to = nextCells[to]) {
                if (steps++ > width * 4) return Infinity;
                const next = nextCells[to];
                const x = to % width - next % width;
                const y = Math.floor(to / width) - Math.floor(next / width);
                const first = Math.abs(x) >= Math.abs(y) ? Math.sign(x) : Math.sign(y) * width;
                cost += (costs[next] + costs[next + first] + costs[to - first] + costs[to]) / 4 * Math.hypot(x, y);
            }
            return cost;
        }

        test.each([
            ['Dusklight Fen', '0206'], ['Sleetwater Basin', '0201'], ['Deepwood Gorge', '1327'], ['Windgrass Fields', '3333'], ['Redstone Pass', 'PSG-0055'],
        ])('in %s, 40 attackers leave each place with the cost of its own way, and no place beside it offers a cheaper one', (_, zone) => {
            const ground = loadRealGround(zone);
            const [left, bottom] = ground.bounds.min;
            const width = ground.bounds.max[0] - left;
            const at = groundUnder(ground);
            const spots = (count, a, b) => Array.from({length: count}, (_, i) => ({x: left + Math.floor((i * a + 0.3) % 1 * width) + 0.5, y: bottom + Math.floor((i * b + 0.6) % 1 * width) + 0.5}));
            const attackers = spots(40, 0.618034, 0.754878).filter(place => at(place) === 1).map(place => ({...place, aggro: 5}));
            const [[, , x, y]] = zones[zone].links;
            const zoneSpread = spreadOverZone(ground, {x, y}, true);
            const around = spreadAround(zoneSpread, attackers);
            const {costs, totals, nextCells} = around;
            const reached = Array.from(nextCells.keys()).filter(cell => nextCells[cell] >= 0);
            const cheaperBeside = reached.filter(cell => [1, -1, width, -width].some(step => costs[cell + step] && totals[cell + step] + (costs[cell + step] + costs[cell]) / 2 < totals[cell] - 0.1));

            expect(attackers.length).toBeGreaterThan(8);
            expect(reached.length).toBe(zoneSpread.nextCells.filter(next => next >= 0).length);
            expect(cheaperBeside).toEqual([]);
            for (const cell of reached.filter((_, i) => i % 997 === 0)) {
                expect(Math.abs(costOfWay(around, cell) - totals[cell]), `cell ${cell}`).toBeLessThan(1);
            }
            expect(spreadAround(zoneSpread, []).nextCells).toEqual(zoneSpread.nextCells);
        }, 20_000);
    });

    describe('around attackers', () => {
        const AXE_THROWER = {x: 330.77, y: -100.59, aggro: 5};
        const UNPROVEN = {x: 319.95, y: -91, aggro: 5};
        const EXIT_TO_WILLOWSIGH_MARSH = {x: -70.5, y: -380.5};
        const ENTRANCE = {x: 363.09583, y: -81.17134};
        const seenFrom = (place, spread) => lineAlong(spread, {points: lineFrom(spread, place).points, passed: 0}, place, 12);
        const closestTo = ({x, y}, points) => Math.min(...placesAlong(points, 0.25).map(place => Math.hypot(place.x - x, place.y - y)));
        const lineAmong = attackers => seenFrom(ENTRANCE, spreadFrom(loadRealGround('0201'), EXIT_TO_WILLOWSIGH_MARSH, attackers));

        test('pcap-derived: two of them stand on the way at the door of Sleetwater Basin, the line passes outside of their radius and a margin of 3 m', () => {
            expect(closestTo(AXE_THROWER, lineAmong(null).points)).toBeLessThan(5);

            const {points, pieces} = lineAmong([AXE_THROWER, UNPROVEN]);

            expect(closestTo(AXE_THROWER, points)).toBeGreaterThan(7);
            expect(closestTo(UNPROVEN, points)).toBeGreaterThan(7);
            expect(pieces.map(({attacked}) => attacked)).toEqual([false]);
            expect(wallsMet(points, loadRealGround('0201'))).toEqual([]);
        });

        test.each([-120, -140, -155])('synthetic: one of them on the bridge and another way through the fords, twice as long: the line takes it, from y %i too', y => {
            const onTheBridge = {x: -99, y: -170, aggro: 5};
            const spread = spreadFrom(loadRealGround(DUSKLIGHT_FEN), EXIT_TO_FALSESTEP_MARSH, [onTheBridge]);

            const {points, pieces, meters} = seenFrom({x: -99, y}, spread);

            expect(pieces.map(({attacked}) => attacked)).toEqual([false]);
            expect(closestTo(onTheBridge, points)).toBeGreaterThan(5);
            expect(meters).toBeGreaterThan(450);
        });

        test('synthetic: one of them in the gorge of the exit, no way around: the line goes through and the part inside the radius is marked, not the margin', () => {
            const inTheGorge = {x: -151, y: -374, aggro: 8};
            const spread = spreadFrom(loadRealGround(DUSKLIGHT_FEN), EXIT_TO_FALSESTEP_MARSH, [inTheGorge]);

            const {pieces} = seenFrom({x: -130, y: -330}, spread);

            expect(pieces.map(({attacked}) => attacked)).toEqual([false, true]);
            const [before, marked] = pieces.map(({points}) => points);
            for (const point of marked.slice(1)) expect(distance(point, inTheGorge)).toBeLessThan(9);
            expect(distance(marked[0], inTheGorge)).toBeGreaterThan(7);
            expect(before.at(-1)).toEqual(marked[0]);
        });

        test('synthetic: a big camp written in the ground costs as much, and nothing when enemies are not avoided', () => {
            const ground = loadRealGround('0201');
            const [left, bottom] = ground.bounds.min;
            const width = ground.bounds.max[0] - left;
            for (let y = -111; y < -91; y++) for (let x = 321; x < 341; x++) {
                const cell = (y - bottom) * width + x - left;
                if (ground.cells[cell] === 1) ground.cells[cell] = 3;
            }
            const through = attackers => closestTo({x: 331, y: -101}, lineFrom(spreadFrom(ground, EXIT_TO_WILLOWSIGH_MARSH, attackers), ENTRANCE).points);

            expect(through(null)).toBeLessThan(5);
            expect(through([])).toBeGreaterThan(9);
        });

        test('synthetic: the known camp the player stands in does not count, another one of Redlake still does', () => {
            const ground = loadRealGround('1208');
            const [STANDING_IN_A_CAMP, EXIT_BEHIND_ANOTHER] = [{x: -298.5, y: -220.5}, {x: 250.5, y: -380.5}];
            const isMarked = groundUnder(ground);
            const metersInCamps = (attackers, campEntered) => {
                const {points} = lineFrom(spreadFrom(ground, EXIT_BEHIND_ANOTHER, attackers, campEntered), STANDING_IN_A_CAMP);
                const marked = placesAlong(points, 1).filter(place => isMarked(place) === 3);
                const here = marked.filter(place => distance(place, STANDING_IN_A_CAMP) < 50).length;
                return [here, marked.length - here];
            };

            const [straightOut, throughTheOther] = metersInCamps(null);
            expect(throughTheOther).toBeGreaterThan(20);

            expect(straightOut).toBeGreaterThan(20);
            expect(metersInCamps([], STANDING_IN_A_CAMP)).toEqual([straightOut, 0]);
        });
    });
});
