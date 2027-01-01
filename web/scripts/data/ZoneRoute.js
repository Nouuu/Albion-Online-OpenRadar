const COST_OF_AVOIDED_ZONE = 1_000_000;

function isAvoided({pvpType}) {
    return pvpType === 'red' || pvpType === 'black';
}

export function zonesToCross(zones, from, to) {
    const waiting = [{...from, cost: 0, steps: []}];
    const entered = new Set();
    while (waiting.length > 0) {
        waiting.sort((a, b) => b.cost - a.cost);
        const {zone, x, y, cost, steps} = waiting.pop();
        if (zone === to) return [...steps, {zone}];
        const entrance = `${zone} ${x} ${y}`;
        if (entered.has(entrance)) continue;
        entered.add(entrance);
        for (const [, next, exitX, exitY, arrivalX, arrivalY] of zones[zone]?.links ?? []) {
            const avoidance = next !== to && isAvoided(zones[next]) ? COST_OF_AVOIDED_ZONE : 0;
            waiting.push({
                zone: next,
                x: arrivalX,
                y: arrivalY,
                cost: cost + avoidance + Math.hypot(exitX - x, exitY - y),
                steps: [...steps, {zone, exit: {x: exitX, y: exitY}}],
            });
        }
    }
    return null;
}
