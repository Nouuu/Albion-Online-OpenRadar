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

function makePool({id}) {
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

    // @verified 2026-04-24: every pool in range is drawn when settingResourcesFishing is on.
    test('settingResourcesFishing=true draws one picture per pool', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceCount');
        drawing.draw(ctx, [makePool({id: 1}), makePool({id: 2}), makePool({id: 3})]);
        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(3);
    });
});

describe('what a fishing spot shows', () => {
    const ZONES_T1_TO_T8 = ['1000', '1006', '1201', '1207', '1007', '1203', '1210', '1353'];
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
        badges = badge.mock.calls.map(([, , , text]) => text);
    }

    const spot = (kind, id = 1) => ({0: id, 1: [0, 0], 2: 1, 3: 0, 4: `FishingNode${kind}`});
    const captured = async id => normalizeParams((await loadFixture('fishing', 'kinds')).messages.find(m => m.parameters['0'] === id).parameters);

    test.each([
        ['a single fish', 46, ['fish_7']],
        ['a shoal, tile drawn twice', 48, ['fish_7', 'fish_7']],
        ['a chest with a fish on it, without the glow of a loot chest', 396, ['fish_chest']],
    ])('@verified 2026-12-27: pcap-derived: in a T7 zone, %s, and no odds on the spot', async (_, id, expectedPictures) => {
        show('2342', await captured(id));
        expect(pictures).toEqual(expectedPictures);
        expect(badges).toEqual([]);
    });

    test('@verified 2026-12-26: a sea shoal in a T8 zone shows the sea fish', () => {
        show('4357', spot('OceanSwarm'));
        expect(pictures).toEqual(['fish_sea_8', 'fish_sea_8']);
    });

    test('@verified 2026-12-26: a Roads map with room for a hideout is an open T6 zone', () => {
        show('TNL-151', spot('Fish'));
        expect(pictures).toEqual(['fish_6']);
    });

    test.each([
        ['a player island', 'ISLAND-PLAYER-0001a'],
        ['a guild island', 'ISLAND-GUILD-0001a'],
        ['the inside of a hideout', 'HIDEOUT-0001a'],
    ])('@verified 2026-12-26: %s, T1 in the zone file, gives fish up to T2', (_, zone) => {
        show(zone, spot('OceanSwarm'));
        expect(pictures).toEqual(['fish_sea_2', 'fish_sea_2']);
    });

    test('@verified 2026-12-26: a shark has its own tile', () => {
        show('2342', spot('OceanShark'));
        expect(pictures).toEqual(['fish_shark']);
    });

    test.each([
        ['an unknown zone', undefined],
        ['a Mist of unknown tier', '@MISTS@1'],
    ])('@verified 2026-12-26: %s shows a plain fish', (_, zone) => {
        zonesDatabase.setMistOverride('@MISTS@1', '2342');
        show(zone, spot('Fish'), spot('Swarm', 2));
        expect(pictures).toEqual(['fish', 'fish']);
    });

    test('@verified 2026-12-27: a Mist of known tier shows its fish', () => {
        zonesDatabase.setMistOverride('@MISTS@1', '2342');
        zonesDatabase.setMistTier('@MISTS@1', 5);
        show('@MISTS@1', spot('Fish'));
        expect(pictures).toEqual(['fish_5']);
    });

    test.each([
        ['settingResourcesFishingSingle', ['fish_7', 'fish_7', 'fish_chest', 'fish_shark']],
        ['settingResourcesFishingShoal', ['fish_7', 'fish_chest', 'fish_shark']],
        ['settingResourcesFishingChest', ['fish_7', 'fish_7', 'fish_7', 'fish_shark']],
        ['settingResourcesFishingShark', ['fish_7', 'fish_7', 'fish_7', 'fish_chest']],
    ])('@verified 2026-12-26: %s off hides that kind only', (off, expected) => {
        settingsSync.getBool.mockImplementation(key => key !== off && key !== 'settingRadarResourceCount');
        show('2342', spot('Fish', 1), spot('Swarm', 2), spot('Chest', 3), spot('OceanShark', 4));
        expect(pictures).toEqual(expected);
    });

    test('@verified 2026-12-26: pcap-derived: a shoal partly fished shows what is left', async () => {
        settingsSync.getBool.mockImplementation(() => true);
        show('2342', await captured(1904));
        expect(badges).toEqual([2]);
    });

    test('@verified 2026-12-26: pcap-derived: an empty shoal is not drawn, and comes back once refilled', async () => {
        const empty = await captured(1323);
        show('2342', empty);
        expect(pictures).toEqual([]);
        show('2342', empty, {...empty, 2: 1, 3: 4});
        expect(pictures).toEqual(['fish_sea_7', 'fish_sea_7']);
    });

    test('@verified 2026-12-26: every picture exists, for each tier and water', () => {
        const names = ZONES_T1_TO_T8.flatMap(zone => {
            show(zone, spot('Fish', 1), spot('OceanSwarm', 2), spot('Chest', 3), spot('OceanShark', 4));
            return pictures;
        });
        expect(names).toContain('fish_2');
        expect(names).toContain('fish_sea_8');
        expect(names.filter(name => !existsSync(join(import.meta.dirname, '../../images/Resources', `${name}.webp`)))).toEqual([]);
    });
});
