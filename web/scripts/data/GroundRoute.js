const BLOCKED = 0;
const VARIABLE_PLACE = 2;
const COSTS_BESIDE_A_WALL = [0, 4, 2];
const COST_OF_OPEN_GROUND = 1;
const TIMES_IN_A_VARIABLE_PLACE = 2;
const NOT_REACHED = -1;
const SAME = 0.01;
const METERS_ROUNDED = 7;
const METERS_SAVED_BY_ANOTHER_WAY = 3;

const STEPS = [[1, 0], [2, 1], [1, 1], [1, 2]].flatMap(([x, y]) => [[x, y], [-y, x], [-x, -y], [y, -x]]);

function distance(from, to) {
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

function costsOf(cells, width) {
    return cellsToNearestWall(cells, width).map((away, cell) => {
        const cost = COSTS_BESIDE_A_WALL[away] ?? COST_OF_OPEN_GROUND;
        return cells[cell] === VARIABLE_PLACE ? cost * TIMES_IN_A_VARIABLE_PLACE : cost;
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

function stepIn(width, [x, y]) {
    const to = y * width + x;
    const first = Math.abs(x) >= Math.abs(y) ? Math.sign(x) : Math.sign(y) * width;
    return {to, first, second: to - first, length: Math.hypot(x, y)};
}

export function spreadFrom({cells, bounds}, exit) {
    const [left, bottom] = bounds.min;
    const width = bounds.max[0] - left;
    const costs = costsOf(cells, width);
    const steps = STEPS.map(step => stepIn(width, step));
    const totals = new Float32Array(cells.length).fill(Infinity);
    const nextCells = new Int32Array(cells.length).fill(NOT_REACHED);
    const settled = new Uint8Array(cells.length);

    const end = nearestCell(width, {x: exit.x - left, y: exit.y - bottom}, cell => costs[cell] > 0);
    totals[end] = 0;
    nextCells[end] = end;
    const waiting = [[end]];
    for (let now = 0; now < waiting.length; now++) {
        for (const cell of waiting[now] ?? []) {
            if (settled[cell]) continue;
            settled[cell] = 1;
            for (const {to, first, second, length} of steps) {
                const from = cell + to;
                if (settled[from] || !costs[from] || !costs[cell + first] || !costs[cell + second]) continue;
                const cost = (costs[cell] + costs[cell + first] + costs[cell + second] + costs[from]) / 4;
                const total = totals[cell] + cost * length;
                if (total >= totals[from]) continue;
                totals[from] = total;
                nextCells[from] = cell;
                (waiting[Math.floor(total)] ??= []).push(from);
            }
        }
    }
    return {left, bottom, width, cells, costs, nextCells};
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

function costOfWay(spread, corners) {
    return corners.slice(1).reduce((sum, corner, i) => sum + costOfStraight(spread, corners[i], corner), 0);
}

function restOfWay(spread, start, cornersBefore) {
    const corners = [...cornersBefore];
    while (corners.length > 1 && costOfWay(spread, [start, corners[1]]) <= costOfWay(spread, [start, corners[0], corners[1]])) {
        corners.shift();
    }
    return [start, ...corners];
}

function steadyCorners(spread, corners, before) {
    if (!before) return corners;
    const rest = restOfWay(spread, corners[0], before.corners);
    const saved = costOfWay(spread, rest) - costOfWay(spread, corners);
    return saved < METERS_SAVED_BY_ANOTHER_WAY ? rest : corners;
}

function everyMeter(corners) {
    const points = corners.slice(1).flatMap((to, i) => {
        const from = corners[i];
        const count = Math.ceil(distance(from, to));
        return Array.from({length: count}, (_, k) => ({
            x: from.x + (to.x - from.x) * k / count,
            y: from.y + (to.y - from.y) * k / count,
        }));
    });
    return [...points, corners.at(-1)];
}

function averageAround(points, i, reach) {
    let x = 0;
    let y = 0;
    for (let k = i - reach; k <= i + reach; k++) {
        x += points[k].x;
        y += points[k].y;
    }
    return {x: x / (2 * reach + 1), y: y / (2 * reach + 1)};
}

function isClear(spread, from, to) {
    return costOfStraight(spread, from, to) < Infinity;
}

function roundedAt(spread, points, i, before) {
    const {cells, width} = spread;
    const kindAt = place => cells[cellAt(place, width)];
    const most = Math.min(METERS_ROUNDED, i, points.length - 1 - i);
    for (let reach = most; reach > 0; reach--) {
        const middle = averageAround(points, i, reach);
        const onSameKind = kindAt(middle) === kindAt(points[i]);
        if (onSameKind && isClear(spread, before, middle) && isClear(spread, middle, points[i + 1])) return middle;
    }
    return points[i];
}

function rounded(spread, points) {
    const line = [];
    for (const i of points.keys()) line.push(roundedAt(spread, points, i, line.at(-1)));
    return line;
}

export function lineFrom(spread, position, before) {
    const {left, bottom, width, nextCells} = spread;
    const place = {x: position.x - left, y: position.y - bottom};
    const cell = nearestCell(width, place, cell => nextCells[cell] >= 0);
    const start = cell === cellAt(place, width) ? place : centerOf(cell, width);
    const corners = steadyCorners(spread, cornersFrom(spread, start, cell), before);
    const points = rounded(spread, everyMeter(corners));
    const meters = points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);
    return {corners, points: points.map(({x, y}) => ({x: x + left, y: y + bottom})), meters};
}
