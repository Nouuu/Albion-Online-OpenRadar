// synthetic, pcap-derived where the title says so
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {defaultZonesDatabase as zonesDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getJSON: vi.fn(() => null),
        getNumber: vi.fn(key => registryDefault(key)),
        getFloat: vi.fn(key => registryDefault(key)),
    },
}));

const {FishingDrawing} = await import('./FishingDrawing.js');
const {FishingHandler} = await import('../handlers/FishingHandler.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

function makePool({id = 1} = {}) {
    return {id, hX: 10, hY: 20, sizeSpawned: 1, kind: 'Fish', ocean: false};
}

describe('FishingDrawing render-time filter', () => {
    let drawing;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        drawing = new FishingDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.drawResourceCountBadge = vi.fn();
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {};
    });

    // @verified 2026-04-24: settingResourcesFishing=false hides every pool at render time.
    test('settingResourcesFishing=false draws nothing', () => {
        settingsSync.getBool.mockImplementation(() => false);
        drawing.draw(ctx, [makePool({id: 1}), makePool({id: 2})]);
        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-04-24: settingResourcesFishing=true renders pool icons.
    test('settingResourcesFishing=true draws pool icons', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceCount');
        drawing.draw(ctx, [makePool({id: 1})]);
        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'fish', 'Resources', 22);
    });

    test('@verified 2026-12-26: settingRadarResourceCount=false draws no count', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceCount');
        drawing.draw(ctx, [makePool()]);
        expect(drawing.drawResourceCountBadge).not.toHaveBeenCalled();
    });

    // @verified 2026-04-24: lastVisibleCount reflects rendered pools; zero when settingResourcesFishing is off.
    test('lastVisibleCount is zero when settingResourcesFishing is off', () => {
        settingsSync.getBool.mockImplementation(() => false);
        drawing.draw(ctx, [makePool({id: 1}), makePool({id: 2})]);
        expect(drawing.lastVisibleCount).toBe(0);
    });

    // @verified 2026-04-24: lastVisibleCount equals rendered pool count when settingResourcesFishing is on.
    test('lastVisibleCount equals rendered pool count when settingResourcesFishing is on', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceCount');
        drawing.draw(ctx, [makePool({id: 1}), makePool({id: 2}), makePool({id: 3})]);
        expect(drawing.lastVisibleCount).toBe(3);
    });
});

describe('what a fishing spot shows', () => {
    const RARE = '#D8A0FF';
    let pictures;
    let badges;

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceCount');
    });

    afterEach(() => {
        zonesDatabase.clearAllMistOverrides();
        window.currentMapId = undefined;
    });

    function show(zone, ...spots) {
        window.currentMapId = zone;
        const handler = new FishingHandler();
        for (const spot of spots) handler.newFishEvent(spot);
        const drawing = new FishingDrawing();
        const picture = vi.spyOn(drawing, 'DrawCustomImage').mockImplementation(() => {});
        const badge = vi.spyOn(drawing, 'drawResourceCountBadge').mockImplementation(() => {});
        drawing.draw({}, handler.fishes);
        pictures = picture.mock.calls.map(([, , , name]) => name);
        badges = badge.mock.calls.map(([, , , text, position, color]) => [text, position, color]);
    }

    const spot = (kind, id = 1) => ({0: id, 1: [0, 0], 2: 1, 3: 0, 4: `FishingNode${kind}`});
    const captured = async id => normalizeParams((await loadFixture('fishing', 'kinds')).messages.find(m => m.parameters['0'] === id).parameters);

    test.each([
        ['a single fish', 46, ['fish_7'], [['T7 1.5%', 'top-right', RARE]]],
        ['a shoal, tile drawn twice', 48, ['fish_7', 'fish_7'], [['T7 1.5%', 'top-right', RARE]]],
        ['a chest marked with the bobber', 396, ['green', 'fish'], []],
    ])('@verified 2026-12-26: pcap-derived: in a T7 zone, %s', async (_, id, expectedPictures, expectedBadges) => {
        show('2342', await captured(id));
        expect(pictures).toEqual(expectedPictures);
        expect(badges).toEqual(expectedBadges);
    });

    test('@verified 2026-12-26: a sea shoal in a T8 zone shows the sea fish and its best rare', () => {
        show('4357', spot('OceanSwarm'));
        expect(pictures).toEqual(['fish_sea_8', 'fish_sea_8']);
        expect(badges).toEqual([['T7 2.5%', 'top-right', RARE]]);
    });

    test('@verified 2026-12-26: a Roads map with room for a hideout is an open T6 zone', () => {
        show('TNL-151', spot('Fish'));
        expect(pictures).toEqual(['fish_6']);
        expect(badges).toEqual([['T5 5%', 'top-right', RARE]]);
    });

    test.each([
        ['a player island', 'ISLAND-PLAYER-0001a'],
        ['a guild island', 'ISLAND-GUILD-0001a'],
        ['the inside of a hideout', 'HIDEOUT-0001a'],
    ])('@verified 2026-12-26: %s, T1 in the zone file, gives fish up to T2 and no rare one', (_, zone) => {
        show(zone, spot('OceanSwarm'));
        expect(pictures).toEqual(['fish_sea_2', 'fish_sea_2']);
        expect(badges).toEqual([]);
    });

    test('@verified 2026-12-26: a shark has its own tile and no rare chance', () => {
        show('2342', spot('OceanShark'));
        expect(pictures).toEqual(['fish_shark']);
        expect(badges).toEqual([]);
    });

    test.each([
        ['an unknown zone', undefined],
        ['the Mists', '@MISTS@1'],
    ])('@verified 2026-12-26: %s keeps the bobber, without a rare chance', (_, zone) => {
        zonesDatabase.setMistOverride('@MISTS@1', '2342');
        show(zone, spot('Fish'), spot('Swarm', 2));
        expect(pictures).toEqual(['fish', 'fish']);
        expect(badges).toEqual([]);
    });

    test.each([
        ['settingResourcesFishingSingle', ['fish_7', 'fish_7', 'green', 'fish', 'fish_shark']],
        ['settingResourcesFishingShoal', ['fish_7', 'green', 'fish', 'fish_shark']],
        ['settingResourcesFishingChest', ['fish_7', 'fish_7', 'fish_7', 'fish_shark']],
        ['settingResourcesFishingShark', ['fish_7', 'fish_7', 'fish_7', 'green', 'fish']],
    ])('@verified 2026-12-26: %s off hides that kind only', (off, expected) => {
        settingsSync.getBool.mockImplementation(key => key !== off && key !== 'settingRadarResourceCount');
        show('2342', spot('Fish', 1), spot('Swarm', 2), spot('Chest', 3), spot('OceanShark', 4));
        expect(pictures).toEqual(expected);
    });

    test('@verified 2026-12-26: pcap-derived: a shoal partly fished shows what is left', async () => {
        settingsSync.getBool.mockImplementation(() => true);
        show('2342', await captured(1904));
        expect(badges).toEqual([['T7 1.5%', 'top-right', RARE], [2, undefined, undefined]]);
    });

    test('@verified 2026-12-26: pcap-derived: an empty shoal is not drawn, and comes back once refilled', async () => {
        const empty = await captured(1323);
        show('2342', empty);
        expect(pictures).toEqual([]);
        show('2342', empty, {...empty, 2: 1, 3: 4});
        expect(pictures).toEqual(['fish_sea_7', 'fish_sea_7']);
    });

    test('@verified 2026-12-26: the badge gives the best rare fish of the zone tier and its odds', () => {
        const shown = [1, 2, 3, 4, 5, 6, 7, 8].map(tier => {
            zonesDatabase.zones = {1: {tier, type: 'OPENPVP_RED'}};
            show('1', spot('Fish'));
            return badges[0]?.[0];
        });
        expect(shown).toEqual([undefined, undefined, 'T3 20%', 'T3 20%', 'T5 5%', 'T5 5%', 'T7 1.5%', 'T7 2.5%']);
    });

    test('@verified 2026-12-26: the rare chance has its own setting', () => {
        settingsSync.getBool.mockImplementation(key => !['settingResourcesFishingRareChance', 'settingRadarResourceCount'].includes(key));
        show('2342', spot('Fish'));
        expect(pictures).toEqual(['fish_7']);
        expect(badges).toEqual([]);
    });

    test('@verified 2026-12-26: every picture exists, for each tier and water', () => {
        const names = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(tier => {
            zonesDatabase.zones = {1: {tier, type: 'OPENPVP_RED'}};
            show('1', spot('Fish', 1), spot('OceanSwarm', 2), spot('Chest', 3), spot('OceanShark', 4));
            return pictures;
        });
        expect(names).toContain('fish_2');
        expect(names).toContain('fish_sea_8');
        expect(names.filter(name => !existsSync(join(import.meta.dirname, '../../images/Resources', `${name}.webp`)))).toEqual([]);
    });
});
