const COST_OF_AVOIDED_ZONE = 1_000_000;
const COST_OF_SHORTCUT = 150;
const METERS_WALKED_PER_STRAIGHT_METER = 1.1;

function isBetter(way, best) {
    if (way.cost === best.cost) return way.steps.length < best.steps.length;
    return way.cost < best.cost;
}

export function zonesToCross(zones, from, to, avoided, kinds) {
    const waiting = [{...from, cost: 0, steps: []}];
    const entered = new Set();
    while (waiting.length > 0) {
        const best = waiting.reduce((best, way) => isBetter(way, best) ? way : best);
        waiting.splice(waiting.indexOf(best), 1);
        const {zone, x, y, cost, steps} = best;
        if (zone === to) return [...steps, {zone}];
        const entrance = `${zone} ${x} ${y}`;
        if (entered.has(entrance)) continue;
        entered.add(entrance);
        for (const [kind, next, exitX, exitY, arrivalX, arrivalY] of zones[zone]?.links ?? []) {
            if (!kinds.includes(kind)) continue;
            if (steps.some(step => step.zone === next)) continue;
            const avoidance = next !== to && avoided.includes(zones[next].pvpType) ? COST_OF_AVOIDED_ZONE : 0;
            const shortcut = kind === 'exit' ? 0 : COST_OF_SHORTCUT;
            const distance = Math.hypot(exitX - x, exitY - y);
            waiting.push({
                zone: next,
                x: arrivalX,
                y: arrivalY,
                cost: cost + avoidance + shortcut + distance,
                steps: [...steps, {zone, kind, exit: {x: exitX, y: exitY}, distance}],
            });
        }
    }
    return null;
}

export function distanceLeft(steps, {x, y}, metersOnTheGround) {
    const {exit} = steps[0];
    const here = metersOnTheGround ?? Math.hypot(exit.x - x, exit.y - y) * METERS_WALKED_PER_STRAIGHT_METER;
    const ahead = steps.slice(1, -1).reduce((sum, {distance}) => sum + distance, 0);
    return here + ahead * METERS_WALKED_PER_STRAIGHT_METER;
}

const DESTINATION_TYPES = [
    'SAFEAREA', 'STARTINGCITY', 'PLAYERCITY_SAFEAREA_01', 'PLAYERCITY_SAFEAREA_02', 'PLAYERCITY_BLACK', 'PLAYERCITY_BLACK_ROYAL',
    'PLAYERCITY_BLACK_REST', 'PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE',
];

function isDestination({type, links}) {
    return links && (type.startsWith('OPENPVP_') || DESTINATION_TYPES.includes(type));
}

export function destinationsNamed(zones, text) {
    const typed = text.toLowerCase();
    return Object.entries(zones)
        .filter(([, zone]) => isDestination(zone))
        .filter(([, {name}]) => name.toLowerCase().includes(typed))
        .sort(([, a], [, b]) => a.name.localeCompare(b.name));
}
