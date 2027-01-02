const BLOCKED = 0;
const VARIABLE_PLACE = 2;
const BIG_CAMP = 3;
const COSTS_BESIDE_A_WALL = [0, 4, 2];
const COST_OF_OPEN_GROUND = 1;
const TIMES_IN_A_VARIABLE_PLACE = 2;
export const METERS_KEPT_FROM_AN_ATTACKER = 3;
const METERS_BETWEEN_PARTS_OF_A_CAMP = 25;
const NEAR = 1;
const ATTACKED = 2;
const TIMES_IN_DANGER = {[NEAR]: 15, [ATTACKED]: 200};
const NOT_REACHED = -1;
const SAME = 0.01;
const METERS_ROUNDED = 7;
const SMALLEST_BEND = 0.5;
const PIECES_OF_A_BEND = 8;
const METERS_LOOKED_AHEAD = 30;

const LONGEST_STEP = 2;
const CELLS_OF_A_STEP = 4;
const STEPS = [[1, 0], [2, 1], [1, 1], [1, 2]].flatMap(([x, y]) => [[x, y], [-y, x], [-x, -y], [y, -x]]);

export function distance(from, to) {
    const x = to.x - from.x;
    const y = to.y - from.y;
    return Math.sqrt(x * x + y * y);
}

function cellsToNearestWall(cells, width) {
    const away = new Uint8Array(cells.length);
    const oneMoreThan = (...beside) => 1 + Math.min(COSTS_BESIDE_A_WALL.length, ...beside);
    for (let y = 1; y < width - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const cell = y * width + x;
            if (cells[cell] === BLOCKED) continue;
            away[cell] = oneMoreThan(away[cell - 1], away[cell - width - 1], away[cell - width], away[cell - width + 1]);
        }
    }
    for (let cell = cells.length - 1; cell >= 0; cell--) {
        if (away[cell] === 0) continue;
        away[cell] = Math.min(away[cell], oneMoreThan(away[cell + 1], away[cell + width - 1], away[cell + width], away[cell + width + 1]));
    }
    return away;
}

function costsOf(cells, width, dangers) {
    return Uint16Array.from(cellsToNearestWall(cells, width), (away, cell) => {
        const cost = COSTS_BESIDE_A_WALL[away] ?? COST_OF_OPEN_GROUND;
        const place = cells[cell] === VARIABLE_PLACE ? TIMES_IN_A_VARIABLE_PLACE : 1;
        const danger = TIMES_IN_DANGER[dangers[cell]] ?? 1;
        return cost * place * danger;
    });
}

function centerOf(cell, width) {
    return {x: cell % width + 0.5, y: Math.floor(cell / width) + 0.5};
}

function cellAt({x, y}, width) {
    return Math.floor(y) * width + Math.floor(x);
}

function nearestWithin(meters, width, place, isUsable) {
    const left = Math.max(0, Math.floor(place.x) - meters);
    const right = Math.min(width - 1, Math.floor(place.x) + meters);
    const bottom = Math.floor(place.y) - meters;
    let nearest = null;
    let shortest = meters;
    for (let y = bottom; y <= bottom + 2 * meters; y++) {
        for (let x = left; x <= right; x++) {
            const cell = y * width + x;
            if (!isUsable(cell)) continue;
            const away = distance(place, centerOf(cell, width));
            if (away > shortest) continue;
            nearest = cell;
            shortest = away;
        }
    }
    return nearest;
}

function nearestCell(width, place, isUsable) {
    const own = cellAt(place, width);
    if (isUsable(own)) return own;
    let nearest = null;
    for (let meters = 2; nearest === null; meters *= 2) nearest = nearestWithin(meters, width, place, isUsable);
    return nearest;
}

function campsOf(cells) {
    return cells.map(kind => kind === BIG_CAMP ? ATTACKED : 0);
}

function leaveOutCamp(dangers, width, entrance) {
    const squareOf = cell => Math.floor(cell / width / METERS_BETWEEN_PARTS_OF_A_CAMP) * width + Math.floor(cell % width / METERS_BETWEEN_PARTS_OF_A_CAMP);
    const marked = new Set();
    dangers.forEach((danger, cell) => {
        if (danger) marked.add(squareOf(cell));
    });
    const camp = new Set([squareOf(entrance)]);
    for (const square of camp) {
        const around = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1].map(step => square + step);
        for (const other of around.filter(other => marked.has(other))) camp.add(other);
    }
    dangers.forEach((danger, cell) => {
        if (danger && camp.has(squareOf(cell))) dangers[cell] = 0;
    });
}

function markDanger(dangers, {x, y, aggro}, {left, bottom, width}) {
    const attacker = {x: x - left, y: y - bottom};
    const reach = aggro + METERS_KEPT_FROM_AN_ATTACKER;
    for (let row = Math.floor(attacker.y - reach); row <= attacker.y + reach; row++) {
        for (let column = Math.floor(attacker.x - reach); column <= attacker.x + reach; column++) {
            const away = distance(attacker, {x: column + 0.5, y: row + 0.5});
            if (away > reach) continue;
            const cell = row * width + column;
            dangers[cell] = Math.max(dangers[cell], away < aggro ? ATTACKED : NEAR);
        }
    }
}

function stepsIn(width) {
    const along = ([x, y]) => Math.abs(x) >= Math.abs(y) ? Math.sign(x) : Math.sign(y) * width;
    const to = Int32Array.from(STEPS, ([x, y]) => y * width + x);
    const first = Int32Array.from(STEPS, along);
    const second = to.map((cell, k) => cell - first[k]);
    const share = Float64Array.from(STEPS, ([x, y]) => Math.hypot(x, y) / CELLS_OF_A_STEP);
    return {to, first, second, share};
}

function costOfStep(costs, cell, {to, first, second, share}, k) {
    const a = costs[cell + first[k]];
    const b = costs[cell + second[k]];
    const c = costs[cell + to[k]];
    if (!a || !b || !c) return Infinity;
    return (costs[cell] + a + b + c) * share[k];
}

function settle(waiting, {costs, totals, nextCells}, steps, settled) {
    const order = [];
    for (let now = 0; now < waiting.length; now++) {
        for (const cell of waiting[now] ?? []) {
            if (settled[cell]) continue;
            settled[cell] = 1;
            order.push(cell);
            for (let k = 0; k < STEPS.length; k++) {
                const from = cell + steps.to[k];
                if (settled[from]) continue;
                const total = totals[cell] + costOfStep(costs, cell, steps, k);
                if (total >= totals[from]) continue;
                totals[from] = total;
                nextCells[from] = cell;
                (waiting[Math.floor(total)] ??= []).push(from);
            }
        }
    }
    return order;
}

export function isInCamp({left, bottom, width, cells}, {x, y}, wasInCamp) {
    const place = {x: x - left, y: y - bottom};
    const isMarked = cell => cells[cell] === BIG_CAMP;
    if (!wasInCamp) return isMarked(cellAt(place, width));
    return nearestWithin(METERS_BETWEEN_PARTS_OF_A_CAMP, width, place, isMarked) !== null;
}

export function spreadOverZone({cells, bounds}, exit, avoidsEnemies, campEntered) {
    const [left, bottom] = bounds.min;
    const width = bounds.max[0] - left;
    const dangers = avoidsEnemies ? campsOf(cells) : new Uint8Array(cells.length);
    if (campEntered) leaveOutCamp(dangers, width, cellAt({x: campEntered.x - left, y: campEntered.y - bottom}, width));
    const costs = costsOf(cells, width, dangers);
    const totals = new Float32Array(cells.length).fill(Infinity);
    const nextCells = new Int32Array(cells.length).fill(NOT_REACHED);
    const end = nearestCell(width, {x: exit.x - left, y: exit.y - bottom}, cell => costs[cell] > 0);
    totals[end] = 0;
    nextCells[end] = end;
    const spread = {left, bottom, width, cells, dangers, costs, totals, nextCells};
    return {...spread, order: settle([[end]], spread, stepsIn(width), new Uint8Array(cells.length))};
}

function surroundings(attackers, {left, bottom, width, cells}) {
    const near = new Uint8Array(cells.length);
    for (const {x, y, aggro} of attackers) {
        const reach = Math.ceil(aggro + METERS_KEPT_FROM_AN_ATTACKER + LONGEST_STEP);
        for (let row = Math.floor(y - bottom) - reach; row <= y - bottom + reach; row++) {
            const middle = row * width + Math.floor(x - left);
            near.fill(1, Math.max(0, middle - reach), Math.max(0, middle + reach + 1));
        }
    }
    return near;
}

export function spreadAround(zoneSpread, attackers) {
    const {width, cells, order} = zoneSpread;
    const near = surroundings(attackers, zoneSpread);
    const dangers = zoneSpread.dangers.slice();
    for (const attacker of attackers) markDanger(dangers, attacker, zoneSpread);
    const spread = {...zoneSpread, dangers, costs: zoneSpread.costs.slice(), totals: zoneSpread.totals.slice(), nextCells: zoneSpread.nextCells.slice()};
    const {costs, totals, nextCells} = spread;

    const settled = new Uint8Array(cells.length).fill(1);
    const behind = [];
    for (const cell of order) {
        if (dangers[cell] && !zoneSpread.dangers[cell]) costs[cell] *= TIMES_IN_DANGER[dangers[cell]];
        const isBehind = near[cell] || !settled[nextCells[cell]];
        if (!isBehind || nextCells[cell] === cell) continue;
        settled[cell] = 0;
        totals[cell] = Infinity;
        behind.push(cell);
    }

    const steps = stepsIn(width);
    const waiting = [];
    for (const cell of behind) {
        for (let k = 0; k < STEPS.length; k++) {
            const next = cell - steps.to[k];
            if (!settled[next]) continue;
            const total = totals[next] + costOfStep(costs, next, steps, k);
            if (total >= totals[cell]) continue;
            totals[cell] = total;
            nextCells[cell] = next;
        }
        if (totals[cell] < Infinity) (waiting[Math.floor(totals[cell])] ??= []).push(cell);
    }
    settle(waiting, spread, steps, settled);
    return spread;
}

function costOfStraight({width, costs}, from, to) {
    const length = distance(from, to);
    const perX = length / (to.x - from.x);
    const perY = length / (to.y - from.y);
    const stepX = Math.sign(perX);
    const stepY = Math.sign(perY);
    let x = Math.floor(from.x);
    let y = Math.floor(from.y);
    let walked = 0;
    let cost = 0;
    while (walked < length) {
        const cell = y * width + x;
        if (!costs[cell]) return Infinity;
        const borderX = (x + Math.max(stepX, 0) - from.x) * perX;
        const borderY = (y + Math.max(stepY, 0) - from.y) * perY;
        const border = Math.min(borderX, borderY, length);
        const throughCorner = border < length && Math.abs(borderX - borderY) < SAME;
        if (throughCorner && !(costs[cell + stepX] && costs[cell + stepY * width])) return Infinity;
        cost += costs[cell] * (border - walked);
        walked = border;
        if (borderX === border) x += stepX;
        if (borderY === border) y += stepY;
    }
    return cost;
}

function cornersFrom(spread, start, cell) {
    const {width, nextCells} = spread;
    const path = [start, centerOf(cell, width)];
    while (nextCells[cell] !== cell) {
        cell = nextCells[cell];
        path.push(centerOf(cell, width));
    }
    const corners = [path.at(-1)];
    let costLeft = 0;
    for (let i = path.length - 2; i >= 0; i--) {
        const costToNext = costOfStraight(spread, path[i], path[i + 1]);
        const straight = costOfStraight(spread, path[i], corners[0]);
        if (straight <= costToNext + costLeft + SAME) {
            costLeft = straight;
        } else {
            corners.unshift(path[i + 1]);
            costLeft = costToNext;
        }
    }
    return [start, ...corners];
}

function isClear(spread, points) {
    return points.slice(1).every((point, i) => costOfStraight(spread, points[i], point) < Infinity);
}

function between(from, to, share) {
    return {x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share};
}

function curve(before, corner, after, meters) {
    const start = between(corner, before, meters / distance(corner, before));
    const end = between(corner, after, meters / distance(corner, after));
    return Array.from({length: PIECES_OF_A_BEND + 1}, (_, k) => {
        const share = k / PIECES_OF_A_BEND;
        return between(between(start, corner, share), between(corner, end, share), share);
    });
}

function isOnSameGround({cells, dangers, width}, corner, points) {
    const at = cellAt(corner, width);
    return points.map(point => cellAt(point, width)).every(cell => cells[cell] === cells[at] && dangers[cell] === dangers[at]);
}

function bendAt(spread, before, corner, after) {
    const most = Math.min(METERS_ROUNDED, distance(before, corner) / 2, distance(corner, after) / 2);
    for (let meters = most; meters > SMALLEST_BEND; meters /= 2) {
        const points = curve(before, corner, after, meters);
        if (isOnSameGround(spread, corner, points)) return points;
    }
    return [corner];
}

function rounded(spread, corners) {
    const bends = corners.slice(1, -1).map((corner, i) => bendAt(spread, corners[i], corner, corners[i + 2]));
    return [corners[0], ...bends.flat(), corners.at(-1)];
}

function piecesOf({dangers, width}, points) {
    const isAttacked = place => dangers[cellAt(place, width)] === ATTACKED;
    const pieces = [{attacked: isAttacked(points[0]), points: [points[0]]}];
    for (let i = 1; i < points.length; i++) {
        const count = Math.ceil(distance(points[i - 1], points[i]));
        for (let k = 1; k <= count; k++) {
            const place = between(points[i - 1], points[i], k / count);
            const piece = pieces.at(-1);
            piece.points.push(place);
            if (isAttacked(place) !== piece.attacked) pieces.push({attacked: !piece.attacked, points: [place]});
        }
    }
    return pieces;
}

function lengthOf(points) {
    return points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);
}

function onGround({left, bottom}, points) {
    return points.map(({x, y}) => ({x: x - left, y: y - bottom}));
}

function inZone({left, bottom}, points) {
    return points.map(({x, y}) => ({x: x + left, y: y + bottom}));
}

export function lineFrom(spread, position) {
    const {width, nextCells} = spread;
    const [place] = onGround(spread, [position]);
    const cell = nearestCell(width, place, cell => nextCells[cell] >= 0);
    const start = cell === cellAt(place, width) ? place : centerOf(cell, width);
    const points = inZone(spread, rounded(spread, cornersFrom(spread, start, cell)));
    return {points, meters: lengthOf(points)};
}

function shareNearestTo(position, from, to) {
    const length = distance(from, to);
    if (length === 0) return 0;
    const share = ((position.x - from.x) * (to.x - from.x) + (position.y - from.y) * (to.y - from.y)) / (length * length);
    return Math.min(1, share);
}

function nearestOn({points, passed}, position) {
    let nearest = {gap: Infinity};
    let looked = 0;
    for (let i = Math.min(Math.floor(passed), points.length - 2); i < points.length - 1 && looked < METERS_LOOKED_AHEAD; i++) {
        const [from, to] = [points[i], points[i + 1]];
        const share = Math.max(0, passed - i, shareNearestTo(position, from, to));
        const place = between(from, to, share);
        const gap = distance(place, position);
        if (gap < nearest.gap) nearest = {passed: i + share, place, gap};
        looked += distance(from, to);
    }
    return nearest;
}

function firstMeters(points, meters) {
    const first = [];
    let walked = 0;
    for (let i = 1; i < points.length; i++) {
        const length = distance(points[i - 1], points[i]);
        const here = Math.min(length, meters - walked);
        const count = Math.ceil(here);
        for (let k = 0; k < count; k++) {
            first.push({...between(points[i - 1], points[i], k / count * here / length), walked: walked + k / count * here});
        }
        walked += here;
        if (walked >= meters) return {first, rest: [between(points[i - 1], points[i], here / length), ...points.slice(i)]};
    }
    return {first, rest: points.slice(-1)};
}

export function lineAlong(spread, way, position, metersToJoin) {
    const {passed, place, gap} = nearestOn(way, position);
    const ahead = [place, ...way.points.slice(Math.floor(passed) + 1)];
    const {first, rest} = firstMeters(ahead, metersToJoin);
    const curve = first.map(({x, y, walked}) => {
        const aside = (1 - walked / metersToJoin) ** 2;
        return {x: x + (position.x - place.x) * aside, y: y + (position.y - place.y) * aside};
    });
    const points = [...curve, ...rest];
    const pieces = piecesOf(spread, onGround(spread, points)).map(({attacked, points}) => ({attacked, points: inZone(spread, points)}));
    const outOfTheWall = onGround(spread, [...curve, rest[0]]);
    while (!spread.costs[cellAt(outOfTheWall[0], spread.width)]) outOfTheWall.shift();
    const meetsWall = !isClear(spread, outOfTheWall);
    return {passed, gap, meetsWall, points, joinAt: curve.length, pieces, meters: lengthOf(points)};
}

export function metersNearEnemies(spread, points) {
    const {dangers, width} = spread;
    const places = onGround(spread, points);
    return places.slice(1).reduce((sum, to, i) => {
        const count = Math.ceil(distance(places[i], to));
        const cells = Array.from({length: count}, (_, k) => cellAt(between(places[i], to, k / count), width));
        return sum + cells.filter(cell => dangers[cell]).length;
    }, 0);
}
