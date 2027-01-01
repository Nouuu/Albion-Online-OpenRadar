import {spreadFrom} from './GroundRoute.js';

self.onmessage = async ({data: {name, bounds, exit, attackers}, ports: [answer]}) => {
    const file = await fetch(`/ao-bin-dumps/ground/${name}.bin`);
    if (!file.ok) {
        answer.postMessage(null);
        return;
    }
    const cells = new Uint8Array(await file.arrayBuffer());
    const start = performance.now();
    const spread = spreadFrom({cells, bounds}, exit, attackers);
    const ms = performance.now() - start;
    answer.postMessage({spread, ms}, [cells.buffer, spread.dangers.buffer, spread.costs.buffer, spread.nextCells.buffer]);
};
