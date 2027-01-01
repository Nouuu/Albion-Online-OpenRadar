import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {loadRealGround, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {lineFrom, spreadFrom} from './GroundRoute.js';
import './GroundRouteWorker.js';

const {zones} = loadRealZonesDatabase();

function ask(zone, exit) {
    return new Promise(resolve => {
        self.onmessage({data: {name: zone, bounds: zones[zone].bounds, exit}, ports: [{postMessage: resolve}]});
    });
}

describe('synthetic: the calculation outside the display', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn(async path => {
            const name = path.match(/^\/ao-bin-dumps\/ground\/(.+)\.bin$/)[1];
            if (name === '0000') return new Response(null, {status: 404});
            return new Response(loadRealGround(name).cells);
        }));
    });

    afterEach(() => vi.unstubAllGlobals());

    test('it loads the ground of the zone, and answers with the same spread and the time it took', async () => {
        const exit = {x: -150.5, y: -380.5};
        const player = {x: 70, y: 370.49985};

        const {spread, ms} = await ask('0206', exit);

        expect(lineFrom(spread, player)).toEqual(lineFrom(spreadFrom(loadRealGround('0206'), exit), player));
        expect(ms).toBeGreaterThan(0);
    });

    test('a zone without a file has no spread', async () => {
        expect(await ask('0000', {x: -10.5, y: -52.5})).toBeNull();
    });
});
