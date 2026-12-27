import {describe, test, expect, beforeAll, afterEach} from 'vitest';
import {existsSync} from 'node:fs';
import zonesDatabase from './ZonesDatabase.js';
import {readJSON} from '../__fixtures__/realDatabases.js';
import {loadCast} from '../__fixtures__/fishingCast.js';
import {loadFixture} from '../__fixtures__/loader.js';
import {zoneFish, waitingFish, fishOnHook} from './FishOdds.js';

const T4_SWAMP = '0206';
const T5_SWAMP = '0220';
const T6_SWAMP = '0212';
const T7_SWAMP = '0338';
const MIST = '@MISTS@1';

const odds = fish => Object.fromEntries(fish.map(({picture, chance}) => [picture, Number(chance.toFixed(1))]));

const hookValuesOf = async scenario => {
    const {3: pullSpeed, 5: releaseSpeed} = (await loadCast(scenario)).find(({parameters}) => parameters[252] === 361).parameters;
    return {pullSpeed, releaseSpeed};
};

describe('FishOdds', () => {
    beforeAll(() => {
        zonesDatabase.zones = readJSON('zones.json');
    });

    afterEach(() => zonesDatabase.clearAllMistOverrides());

    describe('fish of a zone', () => {
        test.each([
            [2, '0004', {fish_1: 50, fish_2: 50}],
            [3, '0214', {fish_1: 26.7, fish_2: 26.7, fish_3: 26.7, fish_rare_swamp_3: 10, fish_rare_forest_3: 6.7, fish_rare_steppe_3: 3.3}],
            [4, T4_SWAMP, {fish_2: 26.7, fish_3: 26.7, fish_4: 26.7, fish_rare_swamp_3: 10, fish_rare_forest_3: 6.7, fish_rare_steppe_3: 3.3}],
            [5, T5_SWAMP, {
                fish_3: 26.7, fish_4: 26.7, fish_5: 26.7,
                fish_rare_swamp_3: 7.5, fish_rare_forest_3: 5, fish_rare_steppe_3: 2.5,
                fish_rare_swamp_5: 2.5, fish_rare_forest_5: 1.7, fish_rare_steppe_5: 0.8,
            }],
            [6, T6_SWAMP, {
                fish_4: 26.7, fish_5: 26.7, fish_6: 26.7,
                fish_rare_swamp_3: 7.5, fish_rare_forest_3: 5, fish_rare_steppe_3: 2.5,
                fish_rare_swamp_5: 2.5, fish_rare_forest_5: 1.7, fish_rare_steppe_5: 0.8,
            }],
            [7, T7_SWAMP, {
                fish_5: 26.7, fish_6: 26.7, fish_7: 26.7,
                fish_rare_swamp_3: 6.9, fish_rare_forest_3: 4.6, fish_rare_steppe_3: 2.3,
                fish_rare_swamp_5: 2.3, fish_rare_forest_5: 1.5, fish_rare_steppe_5: 0.8,
                fish_rare_swamp_7: 0.8, fish_rare_forest_7: 0.5, fish_rare_steppe_7: 0.3,
            }],
            [8, '0353', {
                fish_6: 22.2, fish_7: 22.2, fish_8: 22.2,
                fish_rare_swamp_3: 11.5, fish_rare_forest_3: 7.7, fish_rare_steppe_3: 3.8,
                fish_rare_swamp_5: 3.8, fish_rare_forest_5: 2.6, fish_rare_steppe_5: 1.3,
                fish_rare_swamp_7: 1.3, fish_rare_forest_7: 0.9, fish_rare_steppe_7: 0.4,
            }],
        ])('@verified 2026-12-27: tier %i (zone %s)', (tier, mapId, expected) => {
            expect(zonesDatabase.getZoneTier(mapId)).toBe(tier);
            expect(odds(zoneFish(mapId, false))).toEqual(expected);
        });

        test.each([
            ['forest', '1207', {fish_rare_forest_3: 10, fish_rare_steppe_3: 6.7, fish_rare_highlands_3: 3.3}],
            ['steppe', '2207', {fish_rare_steppe_3: 10, fish_rare_swamp_3: 6.7, fish_rare_mountain_3: 3.3}],
            ['highlands', '3206', {fish_rare_highlands_3: 10, fish_rare_mountain_3: 6.7, fish_rare_forest_3: 3.3}],
            ['mountain', '4204', {fish_rare_mountain_3: 10, fish_rare_highlands_3: 6.7, fish_rare_swamp_3: 3.3}],
            ['Roads of Avalon', 'TNL-001', {fish_rare_avalon_3: 20}],
        ])('@verified 2026-12-27: rares of the %s, its own first', (_, mapId, expected) => {
            const rares = zoneFish(mapId, false).filter(({rare}) => rare);

            expect(odds(rares)).toEqual(expected);
        });

        test('@verified 2026-12-27: a Mist has the Avalonian rares, once its tier is known', () => {
            expect(zoneFish(MIST, false)).toEqual([]);

            zonesDatabase.setMistTier(MIST, 5);

            expect(odds(zoneFish(MIST, false))).toEqual({
                fish_3: 26.7, fish_4: 26.7, fish_5: 26.7, fish_rare_avalon_3: 15, fish_rare_avalon_5: 5,
            });
        });

        test.each([
            ['a city', '0000', {fish_2: 26.7, fish_3: 26.7, fish_4: 26.7, fish_rare_swamp_3: 10, fish_rare_forest_3: 6.7, fish_rare_steppe_3: 3.3}],
            ['Brecilien', '5000', {fish_2: 26.7, fish_3: 26.7, fish_4: 26.7, fish_rare_avalon_3: 20}],
            ['an island', 'ISLAND-GUILD-0001a', {fish_1: 50, fish_2: 50}],
            ['the inside of a hideout', 'HIDEOUT-0001a', {fish_1: 50, fish_2: 50}],
        ])('@verified 2026-12-27: %s has its own list, whatever its tier', (_, mapId, expected) => {
            expect(zonesDatabase.getZoneTier(mapId)).toBe(1);
            expect(odds(zoneFish(mapId, false))).toEqual(expected);
        });

        test('@verified 2026-12-27: the sea has its own fish', () => {
            expect(odds(zoneFish(T5_SWAMP, true))).toEqual({
                fish_sea_3: 26.7, fish_sea_4: 26.7, fish_sea_5: 26.7, fish_rare_sea_3: 15, fish_rare_sea_5: 5,
            });
        });

        test.each(['DNG-UND-01-MAIN-002', '@RANDOMDUNGEON@1', '@MISTSDUNGEON@1', -1])('@verified 2026-12-27: no odds in %s', mapId => {
            expect(zoneFish(mapId, false)).toEqual([]);
        });
    });

    test('@verified 2026-12-27: while the float waits, the rares of a tier are one picture', () => {
        expect(odds(waitingFish(zoneFish(T5_SWAMP, false)))).toEqual({
            fish_3: 26.7, fish_4: 26.7, fish_5: 26.7, fish_rare_swamp_3: 15, fish_rare_swamp_5: 5,
        });
    });

    test.each([
        ['swamp', '0353', false], ['forest', '1353', false], ['steppe', '2354', false], ['highlands', '3353', false],
        ['mountain', '4353', false], ['Roads of Avalon', 'TNL-096', false], ['sea', '0353', true],
        ['swamp T5', T5_SWAMP, false], ['sea T5', T5_SWAMP, true], ['start town', '0004', false], ['sea of a start town', '0004', true],
    ])('@verified 2026-12-27: every fish has its picture (%s)', (_, mapId, atSea) => {
        const missing = zoneFish(mapId, atSea).filter(({picture}) => !existsSync(`web/images/Resources/${picture}.webp`));

        expect(missing).toEqual([]);
    });

    describe('fish on the hook', () => {
        test.each([
            ['win-t1', T4_SWAMP, {fish_2: 100}],
            ['win-t3', T5_SWAMP, {fish_3: 50, fish_4: 50}],
            ['win-t3', T6_SWAMP, {fish_4: 100}],
            ['win-t5', T5_SWAMP, {fish_5: 100}],
            ['win-t3-rare', T5_SWAMP, {fish_rare_swamp_3: 50, fish_rare_forest_3: 33.3, fish_rare_steppe_3: 16.7}],
            ['win-t5-rare', T5_SWAMP, {fish_rare_swamp_5: 50, fish_rare_forest_5: 33.3, fish_rare_steppe_5: 16.7}],
        ])('@verified 2026-12-27: pcap-derived: %s in zone %s', async (scenario, mapId, expected) => {
            const hooked = fishOnHook(zoneFish(mapId, false), await hookValuesOf(scenario));

            expect(odds(hooked)).toEqual(expected);
        });

        test.each([
            ['win-t1', 'fish_2'], ['win-t3', 'fish_4'], ['win-t5', 'fish_5'],
            ['win-t3-rare', 'fish_rare_swamp_3'], ['win-t5-rare', 'fish_rare_swamp_5'],
        ])('@verified 2026-12-27: pcap-derived: the fish received is among the ones shown (%s)', async (scenario, received) => {
            const {zone} = await loadFixture('fishing', `cast-${scenario}`);

            const hooked = fishOnHook(zoneFish(zone, false), await hookValuesOf(scenario));

            expect(hooked.map(({picture}) => picture)).toContain(received);
        });

        test('synthetic: values never seen leave the fish of no known family', () => {
            const hooked = fishOnHook(zoneFish(T7_SWAMP, false), {pullSpeed: 9, releaseSpeed: 9});

            expect(odds(hooked)).toEqual({fish_7: 94.5, fish_rare_swamp_7: 2.7, fish_rare_forest_7: 1.8, fish_rare_steppe_7: 0.9});
        });
    });
});
