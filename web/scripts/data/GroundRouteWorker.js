import {spreadAround, spreadOverZone} from './GroundRoute.js';

let zone = null;

async function groundOf(name) {
    const file = await fetch(`/ao-bin-dumps/ground/${name}.bin`);
    return file.ok ? new Uint8Array(await file.arrayBuffer()) : null;
}

self.onmessage = async ({data: {name, bounds, exit, attackers, campEntered}, ports: [answer]}) => {
    const avoidsEnemies = attackers !== null;
    const asked = JSON.stringify([name, exit, avoidsEnemies, campEntered]);
    const cells = zone?.asked === asked ? zone.spread.cells : await groundOf(name);
    if (!cells) {
        answer.postMessage(null);
        return;
    }
    const start = performance.now();
    if (zone?.asked !== asked) zone = {asked, spread: spreadOverZone({cells, bounds}, exit, avoidsEnemies, campEntered)};
    const {left, bottom, width, dangers, costs, nextCells} = spreadAround(zone.spread, attackers ?? []);
    const ms = performance.now() - start;
    answer.postMessage({spread: {left, bottom, width, cells, dangers, costs, nextCells}, ms}, [dangers.buffer, costs.buffer, nextCells.buffer]);
};
