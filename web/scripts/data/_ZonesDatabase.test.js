import {describe, test, expect, beforeAll, beforeEach, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import zonesDatabase, {ZonesDatabase} from './ZonesDatabase.js';

const here = dirname(fileURLToPath(import.meta.url));
const zonesJsonPath = join(here, '..', '..', 'ao-bin-dumps', 'zones.json');

beforeAll(() => {
    zonesDatabase.zones = JSON.parse(readFileSync(zonesJsonPath, 'utf8'));
});

describe('ZonesDatabase mist overrides', () => {
    beforeEach(() => {
        zonesDatabase.clearAllMistOverrides();
    });

    // @verified 2026-04-29: source: session log 2026-04-26T14-33-25.jsonl event 519
    // @MISTS@9f9a62f3-... Parameters[4]="3316" (Battlebrae Flatland, BZ T5). The tier of the origin is
    // dropped (0): the Mist has its own, read from its mobs.
    test('setMistOverride from BZ origin synthesizes a black-zone clone without tier', () => {
        const ok = zonesDatabase.setMistOverride('@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5', '3316');

        expect(ok).toBe(true);
        const zone = zonesDatabase.getZone('@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5');
        expect(zone).toEqual(expect.objectContaining({
            pvpType: 'black',
            tier: 0,
            type: 'MISTS',
            name: 'Mist of Battlebrae Flatland',
            originZoneId: '3316'
        }));
        expect(zonesDatabase.getPvpType('@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5')).toBe('black');
        expect(zonesDatabase.getZoneName('@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5'))
            .toBe('Mist of Battlebrae Flatland');
        expect(zonesDatabase.getZoneTier('@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5')).toBe(0);
    });

    // @verified 2026-04-29: source: fixture mists/player-joined-info.json Parameters[4]="0212"
    // (Bonepool Marsh, yellow Royal T6). Pairs with the BZ test for variant coverage.
    test('setMistOverride from yellow Royal origin inherits yellow pvpType, tier dropped', () => {
        const ok = zonesDatabase.setMistOverride('@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434', '0212');

        expect(ok).toBe(true);
        expect(zonesDatabase.getPvpType('@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434')).toBe('yellow');
        expect(zonesDatabase.getZoneTier('@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434')).toBe(0);
    });

    // @verified 2026-04-29: synthetic. Origin id absent from zones.json.
    test('setMistOverride returns false on unknown origin', () => {
        const ok = zonesDatabase.setMistOverride('@MISTS@deadbeef', '99999_unknown_zone');

        expect(ok).toBe(false);
        expect(zonesDatabase.getZone('@MISTS@deadbeef')).toBeNull();
        expect(zonesDatabase.getPvpType('@MISTS@deadbeef')).toBe('safe');
    });

    // @verified 2026-04-29: synthetic. Independence between override map and base zones map.
    test('real zones unaffected by registered overrides', () => {
        zonesDatabase.setMistOverride('@MISTS@x', '3316');

        expect(zonesDatabase.getPvpType('3316')).toBe('black');
        expect(zonesDatabase.getZoneName('3316')).toBe('Battlebrae Flatland');
        expect(zonesDatabase.getPvpType('1000')).toBe('safe');
        expect(zonesDatabase.getZoneName('1000')).toBe('Lymhurst');
    });

    // @verified 2026-04-29: synthetic.
    test('clearMistOverride removes only the targeted entry', () => {
        zonesDatabase.setMistOverride('@MISTS@x', '3316');
        zonesDatabase.setMistOverride('@MISTS@y', '0212');

        zonesDatabase.clearMistOverride('@MISTS@x');

        expect(zonesDatabase.getZone('@MISTS@x')).toBeNull();
        expect(zonesDatabase.getPvpType('@MISTS@y')).toBe('yellow');
    });

    // @verified 2026-04-29: synthetic.
    test('clearAllMistOverrides empties the override map', () => {
        zonesDatabase.setMistOverride('@MISTS@x', '3316');
        zonesDatabase.setMistOverride('@MISTS@y', '0212');

        zonesDatabase.clearAllMistOverrides();

        expect(zonesDatabase.getZone('@MISTS@x')).toBeNull();
        expect(zonesDatabase.getZone('@MISTS@y')).toBeNull();
    });

    // @verified 2026-04-29: synthetic. Mist-to-Mist transition path.
    test('setMistOverride replaces previous entry on duplicate key', () => {
        zonesDatabase.setMistOverride('@MISTS@x', '3316');
        expect(zonesDatabase.getPvpType('@MISTS@x')).toBe('black');

        zonesDatabase.setMistOverride('@MISTS@x', '0212');

        expect(zonesDatabase.getPvpType('@MISTS@x')).toBe('yellow');
    });

    // @verified 2026-05-22: capture 14-07-27 sequence 2204 (Deadvein Gully, red) -> @MISTS@4860a8f8
    // (portal MISTS_SOLO_BLACK). Red zones are lethal full-loot (game rule), and Mists entered from
    // them are lethal black. Origin inheritance must map red -> black so the threat gate treats any
    // player as hostile inside the Mist.
    test('setMistOverride from a red origin forces black (Mists from red zones are lethal)', () => {
        zonesDatabase.setMistOverride('@MISTS@from-red', '2204');

        expect(zonesDatabase.getPvpType('@MISTS@from-red')).toBe('black');
    });

    // @verified 2026-05-22: explicit forcedPvpType still wins over the red->black inheritance map.
    test('setMistOverride red origin with explicit forcedPvpType keeps the forced value', () => {
        zonesDatabase.setMistOverride('@MISTS@from-red-forced', '2204', 'yellow');

        expect(zonesDatabase.getPvpType('@MISTS@from-red-forced')).toBe('yellow');
    });

    // @verified 2026-05-22: a @MISTSDUNGEON@ override (Knightfall Abbey) is labelled distinctly
    // from a plain Mist so the in-abbey banner reads "Knightfall Abbey (Mist of X)".
    test('setMistOverride on a @MISTSDUNGEON@ id labels it as Knightfall Abbey', () => {
        zonesDatabase.setMistOverride('@MISTSDUNGEON@abc', '0220', 'yellow');

        expect(zonesDatabase.getZoneName('@MISTSDUNGEON@abc')).toBe('Knightfall Abbey (Mist of Falsestep Marsh)');
        expect(zonesDatabase.getPvpType('@MISTSDUNGEON@abc')).toBe('yellow');
    });

    // @verified 2026-05-22: a plain @MISTS@ override keeps the "Mist of X" label (regression guard).
    test('setMistOverride on a plain @MISTS@ id keeps the Mist of X label', () => {
        zonesDatabase.setMistOverride('@MISTS@plain', '0220');

        expect(zonesDatabase.getZoneName('@MISTS@plain')).toBe('Mist of Falsestep Marsh');
    });

    // @verified 2026-05-12: source captures A/C/D op 473 param[2] discriminant.
    // Brecilien city origin (safe) with explicit pvpType override = black for lethal Mists.
    test('setMistOverride accepts forcedPvpType overriding origin pvpType', () => {
        const ok = zonesDatabase.setMistOverride('@MISTS@brec-letal', '5001', 'black');

        expect(ok).toBe(true);
        expect(zonesDatabase.getPvpType('@MISTS@brec-letal')).toBe('black');
        expect(zonesDatabase.getZoneName('@MISTS@brec-letal')).toBe('Mist of Brecilien');
    });

    // @verified 2026-05-12: backward compatibility check.
    test('setMistOverride without forcedPvpType keeps origin pvpType', () => {
        const ok = zonesDatabase.setMistOverride('@MISTS@brec-default', '5001');

        expect(ok).toBe(true);
        expect(zonesDatabase.getPvpType('@MISTS@brec-default')).toBe('safe');
    });
});

describe('ZonesDatabase Avalon Roads pvpType', () => {
    // @verified 2026-05-07: source: Albion Online wiki (Roads of Avalon page) and live capture
    // 2026-05-07T13-08-37 op 2 Join mapId="TNL-013". zones.json tags TUNNEL_ROYAL as
    // pvpType:"safe" but the wiki rule is that all Avalon Roads are full-loot PvP (black).
    test('TUNNEL_ROYAL is forced to black despite zones.json safe tag', () => {
        expect(zonesDatabase.getPvpType('TNL-013')).toBe('black');
        expect(zonesDatabase.isBlackZone('TNL-013')).toBe(true);
        expect(zonesDatabase.isSafeZone('TNL-013')).toBe(false);
    });

    // @verified 2026-05-07: same wiki rule. zones.json tags TUNNEL_ROYAL_RED as red, must be black.
    test('TUNNEL_ROYAL_RED is forced to black despite zones.json red tag', () => {
        expect(zonesDatabase.getPvpType('TNL-023')).toBe('black');
        expect(zonesDatabase.isBlackZone('TNL-023')).toBe(true);
        expect(zonesDatabase.isRedZone('TNL-023')).toBe(false);
    });

    // @verified 2026-09-04: issue #187. TNL-151 is Quaent-Vynsum, map file
    // TNL-151_RDS_RO_AUTO_T6_AVA_AVA, a Roads map that carries a hideout. The 2026-05-07 test
    // asserted safe here, reading TUNNEL_HIDEOUT as a hideout interior. Interiors are the separate
    // HIDEOUT-NNNNx family, checked below.
    test('TUNNEL_HIDEOUT is forced to black, it is a Roads map carrying a hideout', () => {
        expect(zonesDatabase.getPvpType('TNL-151')).toBe('black');
        expect(zonesDatabase.isBlackZone('TNL-151')).toBe(true);
    });

    // @verified 2026-09-04: issue #187. Same family, deep variant.
    test('TUNNEL_HIDEOUT_DEEP is forced to black', () => {
        expect(zonesDatabase.getPvpType('TNL-154')).toBe('black');
    });

    // @verified 2026-09-04: the intent behind the 2026-05-07 comment, applied to the entries it
    // actually meant. A hideout interior is not a PvP zone.
    test('HIDEOUT interiors keep safe pvpType', () => {
        expect(zonesDatabase.getPvpType('HIDEOUT-0001a')).toBe('safe');
        expect(zonesDatabase.isSafeZone('HIDEOUT-0001a')).toBe(true);
    });

    // @verified 2026-09-04: every Roads entry, not a sample. A data refresh that adds a Roads
    // family fails here instead of in a player's session.
    test('every TUNNEL_ family in the shipped database classifies as black', () => {
        const roads = Object.entries(zonesDatabase.zones)
            .filter(([, zone]) => String(zone.type).startsWith('TUNNEL_'));
        const wrong = roads
            .filter(([id]) => zonesDatabase.getPvpType(id) !== 'black')
            .map(([id, zone]) => `${id} ${zone.type} ${zone.pvpType}`);

        expect(roads.length).toBeGreaterThan(0);
        expect(wrong).toEqual([]);
    });

    // @verified 2026-09-04: the Roads set and the RDS map-file set are the same 400 entries, so
    // keying the rule on the type name covers exactly the Roads and nothing else.
    test('TUNNEL_ types and RDS map files describe the same zones', () => {
        const byType = Object.keys(zonesDatabase.zones)
            .filter(id => String(zonesDatabase.zones[id].type).startsWith('TUNNEL_')).sort();
        const byFile = Object.keys(zonesDatabase.zones)
            .filter(id => String(zonesDatabase.zones[id].file).includes('_RDS_')).sort();

        expect(byType).toEqual(byFile);
    });

    // @verified 2026-05-07: regression guard. TUNNEL_LOW already correctly black in zones.json,
    // make sure the post-processor does not break the working entries.
    test('TUNNEL_LOW remains black (regression guard)', () => {
        expect(zonesDatabase.getPvpType('TNL-058')).toBe('black');
    });

    // @verified 2026-05-07: regression guard. TUNNEL_BLACK_LOW already black in zones.json.
    test('TUNNEL_BLACK_LOW remains black (regression guard)', () => {
        expect(zonesDatabase.getPvpType('TNL-031')).toBe('black');
    });

    // @verified 2026-05-07: regression guard. Non-tunnel zones keep their original pvpType.
    test('non-tunnel zones unaffected by Avalon override', () => {
        expect(zonesDatabase.getPvpType('1000')).toBe('safe');
        expect(zonesDatabase.getPvpType('0212')).toBe('yellow');
        expect(zonesDatabase.getPvpType('3316')).toBe('black');
    });
});

describe('ZonesDatabase unresolved map ids', () => {
    beforeEach(() => {
        zonesDatabase.forgetUnresolved();
        window.logger = {debug: () => {}, info: () => {}, warn: vi.fn(), error: () => {}};
    });

    // @verified 2026-09-04: an id the database cannot place answers safe, which disables the threat
    // gate, the flash and the sound at once. Silent is the one thing it must not be.
    test('an unknown map id is recorded', () => {
        expect(zonesDatabase.getZone('NOPE-9999')).toBeNull();

        expect(window.logger.warn).toHaveBeenCalledWith(
            expect.anything(), 'ZoneUnresolved', expect.objectContaining({mapId: 'NOPE-9999'}));
    });

    // @verified 2026-09-04: zone lookups run per detection and per frame, so one record per id.
    test('the same unknown id is recorded once', () => {
        for (let i = 0; i < 5; i++) zonesDatabase.getZone('NOPE-9999');

        expect(window.logger.warn).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-09-04: a resolvable id must stay silent, including one resolved by the
    // compound-id fallback.
    test('a resolvable id is not recorded', () => {
        zonesDatabase.getZone('TNL-151');
        zonesDatabase.getZone('1000');

        expect(window.logger.warn).not.toHaveBeenCalled();
    });
});

describe('ZonesDatabase map asset extent', () => {
    beforeAll(() => {
        zonesDatabase.zones['TEST_OFFSET_BOUNDS'] = {
            name: 'Test Offset Bounds', type: 'PLAYERCITY_BLACK_NOFURNITURE',
            pvpType: 'safe', tier: 1, file: 'TEST_OFFSET_BOUNDS',
            bounds: {min: [-80, -160], max: [90, 10]}
        };
        zonesDatabase.zones['TEST_TINY_NORTH_BOUNDS'] = {
            name: 'Test Tiny North Bounds', type: 'PLAYERCITY_SAFEAREA_NOFURNITURE',
            pvpType: 'safe', tier: 1, file: 'TEST_TINY_NORTH_BOUNDS',
            bounds: {min: [-55, 40], max: [45, 140]}
        };
        zonesDatabase.zones['TEST_NO_BOUNDS'] = {
            name: 'Test No Bounds', type: 'OPENPVP_BLACK',
            pvpType: 'black', tier: 6, file: 'TEST_NO_BOUNDS'
        };
        zonesDatabase.zones['TEST_BAD_BOUNDS'] = {
            name: 'Test Bad Bounds', type: 'OPENPVP_BLACK',
            pvpType: 'black', tier: 6, file: 'TEST_BAD_BOUNDS',
            bounds: {min: ['nope', null], max: [10, 10]}
        };
    });

    // @verified 2026-05-14: synthetic. 5002 Bank shape: bounds (-80,-160)..(90,10),
    // width 170, height 170. extent = max(width, height) = 170.
    test('extent is max(width, height) of bounds rectangle', () => {
        expect(zonesDatabase.getMapAssetExtent('TEST_OFFSET_BOUNDS')).toBe(170);
    });

    // @verified 2026-05-14: synthetic. 0007 Tetford Market shape: bounds (-55,40)..(45,140),
    // width 100, height 100. extent = 100.
    test('extent uses bounds rectangle dimension regardless of offset from origin', () => {
        expect(zonesDatabase.getMapAssetExtent('TEST_TINY_NORTH_BOUNDS')).toBe(100);
    });

    // @verified 2026-05-14: synthetic. No bounds field falls back to legacy 825 (matches the
    // outdoor baseline for zones that predate the bounds field in our pipeline).
    test('defaults to 825 when no bounds field is present', () => {
        expect(zonesDatabase.getMapAssetExtent('TEST_NO_BOUNDS')).toBe(825);
    });

    // @verified 2026-05-14: synthetic. Defensive fallback against malformed upstream data.
    test('defaults to 825 when the bounds field is malformed', () => {
        expect(zonesDatabase.getMapAssetExtent('TEST_BAD_BOUNDS')).toBe(825);
    });

    // @verified 2026-05-14: synthetic. Aligns with getZone(null) returning null.
    test('defaults to 825 for an unknown zone id', () => {
        expect(zonesDatabase.getMapAssetExtent('UNKNOWN_ZONE')).toBe(825);
    });
});

describe('ZonesDatabase map asset center', () => {
    // @verified 2026-05-14: synthetic. bounds midpoint = ((-80+90)/2, (-160+10)/2) = (5, -75).
    test('center is the bounds midpoint for asymmetric bounds', () => {
        expect(zonesDatabase.getMapAssetCenter('TEST_OFFSET_BOUNDS')).toEqual({x: 5, y: -75});
    });

    // @verified 2026-05-14: synthetic. bounds midpoint = ((-55+45)/2, (40+140)/2) = (-5, 90).
    test('center for Y-asymmetric bounds (market-shaped)', () => {
        expect(zonesDatabase.getMapAssetCenter('TEST_TINY_NORTH_BOUNDS')).toEqual({x: -5, y: 90});
    });

    // @verified 2026-05-14: synthetic. No bounds field -> origin (0, 0).
    test('center defaults to (0, 0) when no bounds', () => {
        expect(zonesDatabase.getMapAssetCenter('TEST_NO_BOUNDS')).toEqual({x: 0, y: 0});
    });

    // @verified 2026-05-14: synthetic. Unknown zone -> origin.
    test('center defaults to (0, 0) for an unknown zone', () => {
        expect(zonesDatabase.getMapAssetCenter('UNKNOWN_ZONE')).toEqual({x: 0, y: 0});
    });

    // @verified 2026-05-14: real zones.json. 5001 bounds (-200,-200)..(200,200) midpoint (0, 0).
    test('Brecilien plaza 5001 -> center (0, 0) (symmetric bounds)', () => {
        expect(zonesDatabase.getMapAssetCenter('5001')).toEqual({x: 0, y: 0});
    });

    // @verified 2026-05-14: 5002 bounds (-80,-160)..(90,10) midpoint (5, -75).
    test('Brecilien Bank 5002 -> center (5, -75)', () => {
        expect(zonesDatabase.getMapAssetCenter('5002')).toEqual({x: 5, y: -75});
    });

    // @verified 2026-05-14: 5003 bounds (-80,-10)..(90,160) midpoint (5, 75).
    test('Brecilien Market 5003 -> center (5, 75)', () => {
        expect(zonesDatabase.getMapAssetCenter('5003')).toEqual({x: 5, y: 75});
    });

    // @verified 2026-05-14: 0007 bounds (-55,40)..(45,140) midpoint (-5, 90).
    test('Tetford Market 0007 -> center (-5, 90)', () => {
        expect(zonesDatabase.getMapAssetCenter('0007')).toEqual({x: -5, y: 90});
    });

    // @verified 2026-05-14: outdoor 3316 bounds (-415,-415)..(415,415) midpoint (0, 0).
    test('Battlebrae Flatland 3316 -> center (0, 0)', () => {
        expect(zonesDatabase.getMapAssetCenter('3316')).toEqual({x: 0, y: 0});
    });
});

describe('ZonesDatabase asset extent from real zones.json', () => {
    // @verified 2026-05-14: cluster.xml minimapBoundsMin/Max for 5001 = (-200,-200)..(200,200);
    // width 400, height 400. extent = 400.
    test('Brecilien plaza 5001 -> extent 400', () => {
        expect(zonesDatabase.getMapAssetExtent('5001')).toBe(400);
    });

    // @verified 2026-05-14: 5000 bounds = (-255,-355)..(445,345); width 700, height 700.
    test('Brecilien main 5000 -> extent 700', () => {
        expect(zonesDatabase.getMapAssetExtent('5000')).toBe(700);
    });

    // @verified 2026-05-14: 5002 bounds = (-80,-160)..(90,10); width 170, height 170.
    test('Brecilien Bank 5002 -> extent 170', () => {
        expect(zonesDatabase.getMapAssetExtent('5002')).toBe(170);
    });

    // @verified 2026-05-14: 5003 bounds = (-80,-10)..(90,160); width 170, height 170.
    test('Brecilien Market 5003 -> extent 170', () => {
        expect(zonesDatabase.getMapAssetExtent('5003')).toBe(170);
    });

    // @verified 2026-05-14: 0007 bounds = (-55,40)..(45,140); width 100, height 100.
    test('Tetford Market 0007 -> extent 100', () => {
        expect(zonesDatabase.getMapAssetExtent('0007')).toBe(100);
    });

    // @verified 2026-05-14: outdoor 3316 bounds = (-415,-415)..(415,415); width 830, height 830.
    test('Battlebrae Flatland 3316 (outdoor) -> extent 830', () => {
        expect(zonesDatabase.getMapAssetExtent('3316')).toBe(830);
    });

    // @verified 2026-05-14: 1000 bounds = (-305,-305)..(295,295); width 600, height 600.
    test('Lymhurst 1000 -> extent 600', () => {
        expect(zonesDatabase.getMapAssetExtent('1000')).toBe(600);
    });
});

describe('ZonesDatabase map image name', () => {
    beforeEach(() => {
        zonesDatabase.clearAllMistOverrides();
    });

    // Real zones.json: Avalon road TNL-201 ships its image as TNL-001 (file prefix), not as its id.
    test('Avalon road uses the file prefix, not the zone id', () => {
        expect(zonesDatabase.getMapImageName('TNL-201')).toBe('TNL-001');
    });

    test('numbered passage uses the file prefix', () => {
        expect(zonesDatabase.getMapImageName('PSG-0039#2')).toBe('PSG-0039');
    });

    test('zone whose id equals its file prefix is unchanged', () => {
        expect(zonesDatabase.getMapImageName('1000')).toBe('1000');
    });
});

// synthetic instance ids on the real zones.json
// synthetic: two points of plan 1 turned once, each one also on another plan
test('@verified 2026-12-27: the landmarks of a Mist name its plan together', () => {
    zonesDatabase.clearAllMistOverrides();

    zonesDatabase.addMistLandmark('@MISTS@abc', [99.5, 297.5]);
    expect(zonesDatabase.getMapImageName('@MISTS@abc')).toBeNull();
    zonesDatabase.addMistLandmark('@MISTS@abc', [110.5, 232.5]);

    expect(zonesDatabase.getMapImageName('@MISTS@abc')).toBe('MISTS-001');
    expect(zonesDatabase.getMapTurns('@MISTS@abc')).toBe(1);
});

test('@verified 2026-12-27: synthetic: a restored Mist draws nothing when the zones did not load', () => {
    const empty = new ZonesDatabase();
    empty.mists.set('@MISTS@abc', {plans: [{zoneId: 'MISTS-001', turns: 1, hits: 1}]});

    empty.addMistObjects('@MISTS@abc', [[1, 2]]);

    expect(empty.getMapImageName('@MISTS@abc')).toBeNull();
    expect(empty.getMapCamps('@MISTS@abc')).toEqual([]);
});

// synthetic: wisps of a camp that can stand in plan 1. The game data puts none of them on that plan, one of them on plan 6
test('@verified 2026-12-27: the wisps of a camp do not change the map of a Mist for long', () => {
    zonesDatabase.clearAllMistOverrides();
    const planAfter = position => {
        zonesDatabase.addMistLandmark('@MISTS@abc', position);
        return zonesDatabase.getMapImageName('@MISTS@abc');
    };

    expect(planAfter([-45.5, -57.5])).toBe('MISTS-006');
    expect(planAfter([355.5, 29.5])).toBeNull();
    expect(planAfter([-355.5, 30.5])).toBe('MISTS-001');
    expect(planAfter([-182.5, -55.5])).toBe('MISTS-001');
});

describe('ZonesDatabase instanced zones', () => {
    beforeEach(() => {
        zonesDatabase.clearAllMistOverrides();
        zonesDatabase.setInstanceZone('@ISLAND@abc', 'ISLAND-PLAYER-SWAMP-0001f');
    });

    test('an instance answers with the name, bounds and image of its zone', () => {
        expect(zonesDatabase.getZone('@ISLAND@abc')).toBe(zonesDatabase.zones['ISLAND-PLAYER-SWAMP-0001f']);
        expect(zonesDatabase.getMapImageName('@ISLAND@abc')).toBe('ISLAND-PLAYER-SWAMP-0001f');
        expect(zonesDatabase.getMapAssetExtent('@ISLAND@abc')).toBe(360);
        expect(zonesDatabase.getMapAssetCenter('@ISLAND@abc')).toEqual({x: 210, y: 110});
    });

    test('a lethal Hellgate instance is a black zone', () => {
        const [lethal] = Object.entries(zonesDatabase.zones).find(([, z]) => z.type === 'DUNGEON_HELL_5V5_LETHAL');
        zonesDatabase.setInstanceZone('@HELL@abc', lethal);
        expect(zonesDatabase.isBlackZone('@HELL@abc')).toBe(true);
    });

    test('a zone sent as something other than text gives no zone instead of an error', () => {
        zonesDatabase.setInstanceZone('@ISLAND@abc', [1, 2]);
        expect(zonesDatabase.getZone('@ISLAND@abc')).toBeNull();
    });

    test.each([['with a known origin', true], ['entered before the radar started', false]])(
        'every Knightfall Abbey shares one map, %s', (_label, hasOrigin) => {
            if (hasOrigin) zonesDatabase.setMistOverride('@MISTSDUNGEON@abc', '3316');
            expect(zonesDatabase.getMapImageName('@MISTSDUNGEON@abc')).toBe('DNG-MISTS-UND-WIP-01-01');
            expect(zonesDatabase.getMapAssetExtent('@MISTSDUNGEON@abc')).toBe(860);
            expect(zonesDatabase.getMapAssetCenter('@MISTSDUNGEON@abc')).toEqual({x: 0, y: 100});
        });
});

test('@verified 2026-12-25: -1, the map before the first zone, is no zone and logs no warning', () => {
    window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
    zonesDatabase.unresolved.clear();
    expect(zonesDatabase.getZone(-1)).toBeNull();
    expect(window.logger.warn).not.toHaveBeenCalled();
});
