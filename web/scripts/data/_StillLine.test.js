import {beforeAll, beforeEach, describe, expect, test} from 'vitest';
import {placesAlong} from '../__fixtures__/placesAlong.js';
import {loadRealGround} from '../__fixtures__/realDatabases.js';
import {spreadFrom} from '../__fixtures__/spreadFrom.js';
import {distance} from './GroundRoute.js';
import {StillLine} from './StillLine.js';

const EXIT_TO_FALSESTEP_MARSH = {x: -150.5, y: -380.5};
const ON_OPEN_GROUND = {x: -60, y: 30};
const RIDING = 10;
const SECOND = 1000;

const away = (place, points) => Math.min(...placesAlong(points, 0.1).map(other => distance(place, other)));

function turnsIn(points) {
    const apart = points.filter((point, i) => i === 0 || distance(point, points[i - 1]) > 0.01);
    const pieces = apart.slice(1).map((to, i) => ({x: to.x - apart[i].x, y: to.y - apart[i].y}));
    return pieces.slice(1).map((piece, i) => Math.abs(Math.atan2(pieces[i].x * piece.y - pieces[i].y * piece.x, pieces[i].x * piece.x + pieces[i].y * piece.y)) * 180 / Math.PI);
}

describe('synthetic: a line that lies still on the ground of Dusklight Fen', () => {
    let spread;
    let still;
    let way;

    beforeAll(() => {
        spread = spreadFrom(loadRealGround('0206'), EXIT_TO_FALSESTEP_MARSH, []);
    });

    beforeEach(() => {
        still = new StillLine();
        still.setSpread(spread);
        still.follow(ON_OPEN_GROUND, RIDING, 0);
        way = still.line.points;
    });

    const along = meters => placesAlong(way, 0.1)[Math.round(meters * 10)];
    const beside = (meters, aside) => {
        const [from, to] = [along(meters), along(meters + 1)];
        const length = distance(from, to);
        return {x: from.x - (to.y - from.y) / length * aside, y: from.y + (to.x - from.x) / length * aside};
    };

    test('it starts at the player, and past the point where it joins the way it lies where it lay', () => {
        const player = beside(10, 6);

        still.follow(player, RIDING, SECOND / 2);

        const {points} = still.line;
        expect(points[0]).toEqual(player);
        expect(away(points[5], way)).toBeGreaterThan(2);
        for (const place of placesAlong(points.slice(still.line.joinAt), 0.5)) expect(away(place, way)).toBeLessThan(0.1);
    });

    test('from the player it joins the way in one curve without a corner', () => {
        still.follow(beside(10, 6), RIDING, SECOND / 2);
        const near = still.line.points.filter(point => distance(point, still.line.points[0]) < 30);
        expect(Math.max(...turnsIn(near))).toBeLessThan(12);
    });

    test.each([
        ['on foot, at 2 m per second', 2, 12],
        ['at 10 m per second', 10, 20],
        ['at 20 m per second', 20, 25],
    ])('%s the curve joins %d m ahead', (_, speed, meters) => {
        still.follow(beside(10, 6), speed, SECOND / 2);
        const {points, joinAt} = still.line;
        const length = points.slice(1, joinAt).reduce((sum, point, i) => sum + distance(points[i], point), 0);
        expect(Math.abs(length - meters)).toBeLessThan(2.5);
    });

    test('what is passed does not come back when the player turns around', () => {
        still.follow(along(25), RIDING, SECOND / 2);
        still.follow(along(18), RIDING, SECOND / 2);
        expect(still.line.passed).toBeGreaterThan(0);
        expect(away(along(18), still.line.points.slice(still.line.joinAt))).toBeGreaterThan(15);
    });

    test('9 m beside it the way stays, 11 m beside it a new one is laid from the player', () => {
        still.follow(beside(10, 9), RIDING, SECOND / 2);
        expect(still.lineBefore).toBeNull();
        expect(away(along(60), still.line.points)).toBeLessThan(0.1);

        const player = beside(10, 11);
        still.follow(player, RIDING, SECOND / 2);
        expect(still.lineBefore).not.toBeNull();
        expect(still.line.gap).toBeLessThan(0.1);
        expect(still.line.points[0]).toEqual(player);
    });

    test('the line before goes out in 300 ms, and both leave from the player meanwhile', () => {
        const player = beside(10, 11);
        still.follow(player, RIDING, SECOND);
        const next = beside(11, 11);
        still.follow(next, RIDING, SECOND + 200);
        expect([still.line.points[0], still.lineBefore.points[0]]).toEqual([next, next]);
        expect(still.shownAt(SECOND + 150)).toBeCloseTo(0.5, 6);

        still.follow(next, RIDING, SECOND + 300);
        expect(still.lineBefore).toBeNull();
        expect(still.shownAt(SECOND + 300)).toBe(1);
    });

    test('a wall between the player and the way: a new one is laid at once, and it meets no wall', () => {
        const {cells, width, left, bottom} = spread;
        const isFree = ({x, y}) => cells[Math.floor(y - bottom) * width + Math.floor(x - left)] > 0;
        still = new StillLine();
        still.setSpread(spread);
        const [oneSideOfTheRock, otherSide] = [{x: 41, y: -84.5}, {x: 53.5, y: -84.5}];
        still.follow(oneSideOfTheRock, RIDING, 0);

        still.follow(otherSide, RIDING, 10);

        expect(placesAlong(still.line.points, 0.1).filter(place => !isFree(place))).toEqual([]);
    });

    test.each([
        ['Widemoor Delta', '0317', {x: -130.13962, y: 121.08733}, {x: 70, y: 354}],
        ['Bowscale Fell', '3208', {x: 302.22192, y: -164.62639}, {x: -380.5, y: 30.5}],
        ['Yew Wood', '1211', {x: 244.67139, y: -328.52856}, {x: -370.5, y: 79.5}],
    ])('a player stays on a blocked cell, as seen in %s: the way is laid once, and the line is fully shown after 300 ms', (_, zone, place, exit) => {
        still = new StillLine();
        still.setSpread(spreadFrom(loadRealGround(zone), exit, []));

        for (let now = 0; now <= 3 * SECOND; now += 33) {
            still.follow(place, RIDING, now);
            if (now > 300) expect([still.shownAt(now), still.lineBefore]).toEqual([1, null]);
        }

        expect(still.line.points[0]).toEqual(place);
    });

    test('an attacker comes on the way: another one is laid as soon as it is known, and it stays when the attacker stands beside', () => {
        const onTheWay = {...along(60), aggro: 5};
        const besideTheWay = {...beside(60, 20), aggro: 5};
        const ground = loadRealGround('0206');

        still.setSpread(spreadFrom(ground, EXIT_TO_FALSESTEP_MARSH, [besideTheWay]));
        still.follow(along(1), RIDING, 100);
        expect(still.lineBefore).toBeNull();

        still.setSpread(spreadFrom(ground, EXIT_TO_FALSESTEP_MARSH, [onTheWay]));
        still.follow(along(2), RIDING, 200);
        expect(still.lineBefore).not.toBeNull();
        expect(away(onTheWay, still.line.points)).toBeGreaterThan(5);
    });

    test.each([
        ['the bridge: the way over it is laid again, 100 m shorter', () => ({x: -101, y: -176, aggro: 5}), 100],
        ['open ground: the way around it is 10 m longer, it stays', () => ({...along(40), aggro: 20}), 0],
    ])('an attacker leaves %s', (_, attacker, metersSaved) => {
        still = new StillLine();
        still.setSpread(spreadFrom(loadRealGround('0206'), EXIT_TO_FALSESTEP_MARSH, [attacker()]));
        still.follow(ON_OPEN_GROUND, RIDING, 0);
        const around = still.line.meters;

        still.setSpread(spread);
        still.follow(ON_OPEN_GROUND, RIDING, SECOND);

        expect(around - still.line.meters).toBeCloseTo(metersSaved, -1);
    });

    test('the same attackers stand there: the line keeps its side, frame after frame', () => {
        const onTheWay = {...along(40), aggro: 5};
        still.setSpread(spreadFrom(loadRealGround('0206'), EXIT_TO_FALSESTEP_MARSH, [onTheWay]));
        still.follow(along(1), RIDING, 0);
        const aroundIt = still.line.points;
        for (let step = 1; step < 200; step++) {
            const [place] = placesAlong(aroundIt, 0.3).slice(step);
            const player = {x: place.x + (step % 2 ? 0.4 : -0.4), y: place.y};
            still.follow(player, RIDING, 400 + step * 33);
            expect(still.lineBefore).toBeNull();
        }
    });
});
