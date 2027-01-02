// synthetic: hand-built upstream harvestables, spells.xml and treasuredistribution.xml shapes, tests the transforms only.
import {describe, expect, test} from 'vitest';
import {compoundTiles, diffHarvestablePositions, exitLinks, fastTravelLinks, minifyHarvestables, minifyMobs, minifySpellsXml, minifyTreasuresXml, portalTownLinks, resourceAreas, safePortals, tilePositions} from './update-ao-data';

const input = {
    'AO-Harvestables': {
        Harvestable: [
            {
                '@name': 'WOOD', '@resource': 'WOOD',
                Tier: {
                    '@tier': '4',
                    Charge: [{'@level': '0'}, {'@level': '1-3', '@yield': '2'}],
                },
            },
            {'@name': 'SILVERCOINS_NODE'},
            {
                '@name': 'FIBER', '@resource': 'FIBER',
                Tier: [
                    {'@tier': '3', Charge: {'@level': '1', '@yield': '5'}},
                    {'@tier': '5', Charge: [{'@level': '1', '@yield': '1'}, {'@level': '2-3', '@yield': '4'}]},
                ],
            },
        ],
    },
};

describe('minifyHarvestables', () => {
    test('@verified 2026-11-15: keeps input order and null resource, one entry per harvestable', () => {
        const out = minifyHarvestables(input);
        expect(out.map(e => e.n)).toEqual(['WOOD', 'SILVERCOINS_NODE', 'FIBER']);
        expect(out.map(e => e.r)).toEqual(['WOOD', null, 'FIBER']);
        expect(out[1].t).toEqual({});
    });

    test('@verified 2026-11-15: level 0 carries no yield and a level range expands to one yield per level', () => {
        expect(minifyHarvestables(input)[0].t['4'].y).toEqual([2, 2, 2]);
    });

    test('@verified 2026-11-15: single object or array Tier and Charge both parse, yields follow level order', () => {
        const fiber = minifyHarvestables(input)[2].t;
        expect(fiber['3'].y).toEqual([5]);
        expect(fiber['5'].y).toEqual([1, 4, 4]);
    });

    test('@verified 2026-11-15: a charge level without a yield attribute counts as yield 0', () => {
        const raw = {'AO-Harvestables': {Harvestable: {'@name': 'DEADRAT', '@resource': 'HIDE', Tier: {'@tier': '1', Charge: {'@level': '1-2'}}}}};
        expect(minifyHarvestables(raw)[0].t['1'].y).toEqual([0, 0]);
    });
});

describe('diffHarvestablePositions', () => {
    const list = (...names: string[]) => names.map(n => ({n}));
    const empty = {moved: [], added: [], removed: []};

    test('@verified 2026-11-15: identical lists give three empty arrays', () => {
        expect(diffHarvestablePositions(list('A', 'B'), list('A', 'B'))).toEqual(empty);
    });

    test('@verified 2026-11-15: an entry inserted at position 1 moves positions 1 and 2 and adds position 3', () => {
        expect(diffHarvestablePositions(list('A', 'B', 'C'), list('A', 'X', 'B', 'C'))).toEqual({
            moved: [{position: 1, from: 'B', to: 'X'}, {position: 2, from: 'C', to: 'B'}],
            added: [{position: 3, name: 'C'}],
            removed: [],
        });
    });

    test('@verified 2026-11-15: a dropped last entry is removed', () => {
        expect(diffHarvestablePositions(list('A', 'B', 'C'), list('A', 'B'))).toEqual({
            moved: [], added: [], removed: [{position: 2, name: 'C'}],
        });
    });
});

describe('minifySpellsXml', () => {
    const names = (xml: string) => minifySpellsXml(xml).map(spell => spell?.n ?? null);

    test('@verified 2026-12-04: interleaved types keep document order and colortag takes no slot', () => {
        const xml = '\uFEFF<?xml version="1.0"?><spells><!-- <activespell uniquename="COMMENTED"/> -->'
            + '<colortag name="RED" color="FF0000"/><passivespell uniquename="P1"/>'
            + '<activespell uniquename="A1" uisprite="ICON_A1"></activespell><togglespell uniquename="T1"/></spells>';
        expect(minifySpellsXml(xml)).toEqual([
            {n: 'P1', t: 'passivespell'},
            {n: 'A1', t: 'activespell', i: 'ICON_A1'},
            {n: 'T1', t: 'togglespell'},
        ]);
    });

    test('@verified 2026-12-04: an activespell with a channelingspell child takes the next slot as null', () => {
        const xml = '<spells><activespell uniquename="A1"><channelingspell duration="1"/></activespell>'
            + '<passivespell uniquename="P1"/></spells>';
        expect(names(xml)).toEqual(['A1', null, 'P1']);
    });

    test('@verified 2026-12-04: a togglespell with a channelingspell child takes the next slot as null', () => {
        const xml = '<spells><togglespell uniquename="T1"><channelingspell/></togglespell><passivespell uniquename="P1"/></spells>';
        expect(names(xml)).toEqual(['T1', null, 'P1']);
    });

    test('@verified 2026-12-04: a channelingspell on the last spell still appends its slot', () => {
        const xml = '<spells><activespell uniquename="A1"><channelingspell><x/></channelingspell></activespell></spells>';
        expect(names(xml)).toEqual(['A1', null]);
    });

    test('@verified 2026-12-04: a channelingspell nested deeper than a direct child takes no slot', () => {
        const xml = '<spells><activespell uniquename="A1"><x><channelingspell/></x></activespell></spells>';
        expect(names(xml)).toEqual(['A1']);
    });

    test('@verified 2026-12-04: an empty or unbalanced spells.xml throws instead of writing a short catalog', () => {
        expect(() => minifySpellsXml('')).toThrow();
        expect(() => minifySpellsXml('<spells><passivespell uniquename="P1"/>')).toThrow();
    });
});

describe('minifyMobs world boss marker', () => {
    const mob = (display?: unknown) => ({'@uniquename': 'T8_MOB_X', '@tier': '8', ...(display ? {MinimapDisplay: display} : {})});
    const wbOf = (display?: unknown) => minifyMobs({Mobs: {Mob: [mob(display)]}})[0].wb;

    test('@verified 2026-12-05: a worldboss minimap marker gives wb with the family', () => {
        expect(wbOf({'@minimapmarker': 'minimap_icon_worldboss_keeper'})).toBe('keeper');
    });

    test('@verified 2026-12-05: MinimapDisplay as an array still gives wb', () => {
        expect(wbOf([{'@minimapmarker': 'minimap_icon_worldboss_morgana'}])).toBe('morgana');
    });

    test('@verified 2026-12-05: a plain boss marker gives no wb key', () => {
        const row = minifyMobs({Mobs: {Mob: [mob({'@minimapmarker': 'minimap_icon_boss'})]}})[0];
        expect('wb' in row).toBe(false);
    });

    test('@verified 2026-12-05: no MinimapDisplay gives no wb key', () => {
        const row = minifyMobs({Mobs: {Mob: [mob()]}})[0];
        expect('wb' in row).toBe(false);
    });
});

describe('the radius under which a mob attacks', () => {
    const row = (name: string, hostility: string, radius: string) => minifyMobs({Mobs: {Mob: [{'@uniquename': name, '@tier': '5', '@npchostility': hostility, '@aggroradius': radius}]}})[0];

    test.each([
        ['a roaming soldier', 'T5_MOB_ROAMING_KEEPER_FANATIC_SPEAR_CHAMPION', '5', 5],
        ['a giant, who strikes with spells only', 'T5_MOB_ROAMING_KEEPER_GIANT_CHAMPION', '5', 5],
        ['a wolf', 'MOB_DYNAMIC_WOLF', '5', 5],
        ['a bear to skin', 'T8_MOB_HIDE_FOREST_DIREBEAR_SMALL', '5', 5],
        ['a scavenger, with a radius of decimals', 'T3_MOB_HERETIC_SCAVENGER', '0.1', 0.1],
    ])('%s has one', (_, name, radius, aggro) => {
        expect(row(name, 'hostile', radius).aggro).toBe(aggro);
    });

    test.each([
        ['a peaceful animal', 'T3_MOB_HIDE_SWAMP_GIANTTOAD', 'hostile', '0'],
        ['the guard of a city', 'T4_MOB_CITY_CAMP_CAERLEON_GUARD_MALE', 'guard', '5'],
        ['a Mists wisp', 'MOB_UNIQUE_MISTS_PORTAL_WISP', 'hostile', '5'],
        ['a power core', 'MOB_UNIQUE_POWERCRYSTAL_WISP_YELLOW_R0', 'hostile', '20'],
    ])('%s has none', (_, name, hostility, radius) => {
        expect('aggro' in row(name, hostility, radius)).toBe(false);
    });
});

describe('fixed points of the plans and camps of the Mists', () => {
    const compounds = compoundTiles('<tiles><compoundtile name="_MISTS_GREEN_30x30_A"><layer id="4" name="ROAM"><tile name="ROAMING_MEDIUM_NODE" pos="-10 0 10" /></layer>'
        + '<layer id="11" name="WISP"><tile name="WISP_SPAWN_TREE_D" pos="-0.5 4 -2.5" roty="90" /></layer><tile name="ROCK_NODE" pos="1 0 2" /></compoundtile>'
        + '<compoundtile name="_FOREST_30x30_A"><tile name="ROCK_NODE" pos="0 0 0" /></compoundtile></tiles>');
    const placed = (attrs: string, wanted = /WISP/) => tilePositions(`<template><tiles><compoundtile name="_MISTS_GREEN_30x30_A" ${attrs} /></tiles></template>`, compounds, wanted);

    test('@verified 2026-12-27: a tile stands at its position, once: a border exit is listed twice', () => {
        const xml = '<criticalscenemember><tile name="MistsBorderExit" pos="355.5 4 29.5" roty="180"><mistsborderexit size="15 15" spawnpos="15.00006 -6.3E-06" /></tile></criticalscenemember>'
            + '<tiles><criticaltile name="MistsBorderExit" pos="355.5 4 29.5" roty="180" id="mistsborderexit_03" type="mistsborderexit" /><tile name="ROCK" pos="1 0 1" /></tiles>';
        expect(tilePositions(xml, compounds, /MistsBorderExit/)).toEqual([[355.5, 29.5]]);
    });

    test.each([
        ['', [99.5, -52.5]],
        ['roty="90"', [97.5, -49.5]],
        ['roty="180"', [100.5, -47.5]],
        ['roty="270"', [102.5, -50.5]],
    ])('@verified 2026-12-27: a tile turns with the compound tile that holds it: %s', (roty, position) => {
        expect(placed(`pos="100 8 -50" ${roty} activelayers="2 4 11"`)).toEqual([position]);
    });

    test('@verified 2026-12-27: only the active layers of a compound tile count, and what is in no layer', () => {
        expect(placed('pos="0 0 0" activelayers="4"')).toEqual([]);
        expect(placed('pos="0 0 0" activelayers="4"', /NODE/)).toEqual([[-10, 10], [1, 2]]);
        expect(placed('pos="0 0 0"', /NODE/)).toEqual([[1, 2]]);
    });

    test('@verified 2026-12-27: positions keep one decimal', () => {
        expect(placed('pos="-95.00001 8 3.74" activelayers=""', /ROCK/)).toEqual([[-94, 5.7]]);
    });

    test('@verified 2026-12-27: compound tiles of the other biomes are left out', () => {
        expect([...compounds.keys()]).toEqual(['_MISTS_GREEN_30x30_A']);
    });
});

describe('minifyTreasuresXml', () => {
    const DRAGONS = '<dragonarea><entrancetypes><entrancetype name="BLACK_SMALL" locktime="900" lifetime="600" despawntime="300"/></entrancetypes></dragonarea>';
    const DEFINITIONS = '<Section>'
        + '<TreasureHarvestable uniquename="NEVER_PLACED_T4" tier="4" harvestable="ORE_TREASURE" minimapicon="treasure_resource_ore"/>'
        + '<TreasureHarvestable uniquename="WOOD_T5" tier="5" harvestable="WOOD_TREASURE" minimapicon="treasure_resource_wood"/>'
        + '<TreasureHarvestable uniquename="MISTS_ROCK_T6" tier="6" harvestable="ROCK_TREASURE"/></Section>'
        + '<Section><TreasureMob uniquename="HIDE_T7" mob="T7_MOB_TREASURE_RHINO" minimapicon="treasure_resource_hide"/>'
        + '<TreasureMob uniquename="LOCKED_T8" mob="T8_MOB_UNIQUE_TREASURE_FIBER_SWAMP_RED_LEVEL4_LOCKED" minimapicon="treasure_resource_fiber_locked" showmoblifetime="true"/>'
        + '<TreasureMob uniquename="CORE" mob="X" minimapicon="minimap_hideout_power_core_rare_storm" showmoblifetime="true"><Rarities/></TreasureMob>'
        + '<TreasureMob uniquename="STATUE" mob="X" minimapicon="treasure_anniversary_statue_legendary" showmoblifetime="true"/></Section>'
        + '<Section><TreasureLootchest uniquename="SOLO" chestcategory="Chest" minimapicon="treasure_chest_solo"/>'
        + '<TreasureLootchest uniquename="CORE" chestcategory="Chest" minimapicon="hell_treasure_chest_small"/>'
        + '<TreasureLootchest uniquename="CASTLE_RARE" chestcategory="OutpostChest" minimapicon="treasure_chest_castle_legendary_locked"/></Section>'
        + '<Section><TreasureMob uniquename="CRATES" minimapicon="smuggler_crates"/></Section>'
        + '<Section><TreasureDragonAreaEntrance uniquename="PORTAL" entrancetype="BLACK_SMALL" minimapicon="dragons_portal_small"/></Section>';
    const file = (references: string) => `<?xml version="1.0"?><TreasureDistribution><GameobjectDistribution>${references}</GameobjectDistribution>${DEFINITIONS}</TreasureDistribution>`;
    const table = (references: string) => minifyTreasuresXml(file(references), DRAGONS);

    test('@verified 2026-12-25: two fixed slots, then each treasure at its first reference, whatever its kind and depth', () => {
        const out = table('<Distribute><ClusterTier><Event><TreasureMob name="HIDE_T7"/><TreasureHarvestable name="WOOD_T5"/><None/></Event></ClusterTier></Distribute>'
            + '<!-- <TreasureLootchest name="SOLO"/> --><Distribute><TreasureHarvestable name="WOOD_T5"/><TreasureLootchest name="SOLO"/></Distribute>');
        expect(out.slice(0, 5)).toEqual([null, null, {h: 'Hide', t: 7, a: 1}, {h: 'Log', t: 5}, {c: 1, l: 0}]);
    });

    test('@verified 2026-12-25: treasures no zone refers to come after, in the order of their definitions', () => {
        const out = table('<Distribute><TreasureHarvestable name="WOOD_T5"/></Distribute>');
        expect(out).toHaveLength(2 + 12);
        expect(out[3]).toEqual({h: 'Ore', t: 4});
        expect(out.at(-1)).toEqual({i: 'dragon_portal_small', l: 900, s: 600});
    });

    test('@verified 2026-12-25: one name in two kinds is two entries', () => {
        const out = table('<Distribute><TreasureLootchest name="CORE"/><TreasureMob name="CORE"/></Distribute>');
        expect(out.slice(2, 4)).toEqual([{c: 1, l: 0}, {i: 'power_core_2', u: 1}]);
    });

    test('@verified 2026-12-25: a locked deposit is a static one of its family, a kind without a marker keeps its slot, a chest named after its rarity carries it', () => {
        const out = table('<Distribute><TreasureMob name="LOCKED_T8"/><TreasureHarvestable name="MISTS_ROCK_T6"/><TreasureMob name="STATUE"/><TreasureLootchest name="CASTLE_RARE"/><TreasureLootchest name="SOLO"/></Distribute>');
        expect(out.slice(2, 7)).toEqual([{h: 'Fiber', t: 8, u: 1}, null, null, {c: 1, l: 0, r: 2}, {c: 1, l: 0}]);
    });

    test('@verified 2026-12-26: what opens at a set time carries its lock in seconds, or says that the list gives its unlock time, an animal has neither', () => {
        const out = table('<Distribute><TreasureLootchest name="SOLO"/><TreasureMob name="CRATES"/><TreasureDragonAreaEntrance name="PORTAL"/><TreasureMob name="CORE"/><TreasureMob name="HIDE_T7"/></Distribute>');
        expect(out.slice(2, 7)).toEqual([{c: 1, l: 0}, {i: 'smuggler_crates', l: 0}, {i: 'dragon_portal_small', l: 900, s: 600}, {i: 'power_core_2', u: 1}, {h: 'Hide', t: 7, a: 1}]);
    });

    test('@verified 2026-12-25: a file without references, or a portal without its times, throws instead of writing a wrong table', () => {
        expect(() => minifyTreasuresXml('', DRAGONS)).toThrow();
        expect(() => table('')).toThrow();
        expect(() => minifyTreasuresXml(file('<Distribute><TreasureLootchest name="SOLO"/></Distribute>'), '<dragonarea/>')).toThrow();
        expect(() => table('<Distribute><TreasureLootchest name="UNKNOWN"/></Distribute>')).toThrow();
    });
});

describe('resourceAreas', () => {
    const marker = (type: string, pos: string) => ({'@type': type, '@pos': pos});

    test('@verified 2026-12-25: the resource markers of a zone give their family and their spot, whether there are none, one or several', () => {
        expect(resourceAreas({minimapmarkers: {marker: marker('Fiber', '192 -202')}})).toEqual([['Fiber', 192, -202]]);
        expect(resourceAreas({minimapmarkers: {marker: [marker('Bank', '1 2'), marker('Wood', '-3.5 4'), marker('Stone', '5 -6')]}})).toEqual([['Log', -3.5, 4], ['Rock', 5, -6]]);
        expect(resourceAreas({minimapmarkers: {marker: marker('Bank', '1 2')}})).toBeUndefined();
        expect(resourceAreas({})).toBeUndefined();
    });
});

describe('exitLinks', () => {
    const exit = (id: string, target: string, pos: string) => ({'@id': id, '@targetid': target, '@pos': pos});
    const zone = (id: string, type: string, exits: unknown) => ({'@id': id, '@type': type, exits: {exit: exits}});

    test('synthetic ids on real places: an exit says where it leads, where it stands and where it arrives', () => {
        const links = exitLinks([
            zone('0000', 'PLAYERCITY_SAFEAREA_01', exit('THETFORD', 'DUSKLIGHT@0206', '-10.5 -52.5')),
            zone('0206', 'SAFEAREA', [exit('DUSKLIGHT', 'THETFORD@0000', '69.5 385.5'), exit('SOUTH', 'NORTH@0220', '-150.5 -380.5')]),
            zone('0220', 'OPENPVP_YELLOW', exit('NORTH', 'SOUTH@0206', '-229.5 380.5')),
        ]);
        expect(Object.fromEntries(links)).toEqual({
            '0000': [['exit', '0206', -10.5, -52.5, 69.5, 385.5]],
            '0206': [['exit', '0000', 69.5, 385.5, -10.5, -52.5], ['exit', '0220', -150.5, -380.5, -229.5, 380.5]],
            '0220': [['exit', '0206', -229.5, 380.5, -150.5, -380.5]],
        });
    });

    test('synthetic ids on real places: nothing leads into a dungeon, out of one, or to a place the other zone does not have', () => {
        const links = exitLinks([
            zone('0220', 'OPENPVP_YELLOW', exit('CRYPT', 'UP@DNG-UND-01-MAIN-004', '-340 -296')),
            zone('DNG-UND-01-MAIN-004', 'DUNGEON_SAFEAREA', exit('UP', 'CRYPT@0220', '139.5 -153.5')),
            zone('4215', 'OPENPVP_RED', exit('TUNNEL', 'LADDER@CenterCity-DNG-01', '-140 -250')),
            zone('CenterCity-DNG-01', 'PASSAGE_RED', exit('LADDER', 'TUNNEL@4215', '84 545')),
            zone('PSG-0003', 'PASSAGE_RED', exit('ADIT', 'GONE@3208', '-15.5 191.5')),
            zone('3208', 'OPENPVP_RED', []),
        ]);
        expect(links.size).toBe(0);
    });
});

describe('portalTownLinks', () => {
    const zone = (id: string, type: string, places: any) => ({'@id': id, '@type': type, ...places});
    const planner = (id: string, pos: string, to: string[]) => {
        const connections = to.map(target => ({'@to': target, '@costmodifier': '0'}));
        return {travelpoints: {travelpoint: {'@id': id, '@pos': pos, connections: {connection: connections.length > 1 ? connections : connections[0]}}}};
    };
    const gate = (pos: string) => ({portalexits: {portalexit: {'@id': 'BEAM', '@pos': pos, '@targetid': 'GATE@0360-HALL-01'}}});

    test('synthetic ids on real places: a Portal Town is joined to its hall by the Realmgate and to its city by the free journey, both ways', () => {
        expect(portalTownLinks([
            zone('0000', 'PLAYERCITY_SAFEAREA_01', planner('THETFORD', '-2 36', ['MARTLOCK@3004', 'PORTAL@0301'])),
            zone('3004', 'PLAYERCITY_SAFEAREA_01', planner('MARTLOCK', '5 53', ['THETFORD@0000', 'PORTAL@3301'])),
            zone('0360-HALL-01', 'PLAYERCITY_BLACK_ROYAL_NOFURNITURE_HALL_OF_FAME', {portalentrances: {portalentrance: {'@id': 'GATE', '@pos': '-26 26'}}}),
            zone('0301', 'PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE', {...gate('0 0'), ...planner('PORTAL', '49 21', ['THETFORD@0000'])}),
            zone('0302', 'STARTAREA', gate('150 150')),
            zone('1010', 'SAFEAREA_TUTORIAL', planner('FORT', '-181 212', ['SWAMP@0004'])),
        ])).toEqual([
            ['0301', ['portal', '0360-HALL-01', 0, 0, -26, 26]],
            ['0360-HALL-01', ['portal', '0301', -26, 26, 0, 0]],
            ['0301', ['journey', '0000', 49, 21, -2, 36]],
            ['0000', ['journey', '0301', -2, 36, 49, 21]],
        ]);
    });
});

describe('fastTravelLinks', () => {
    const city = (id: string, pos: string, to: string[]) => ({
        '@id': id, travelpoints: {travelpoint: {'@id': `PLANNER_${id}`, '@pos': pos, connections: {connection: to.map(zone => ({'@to': `PLANNER_${zone}@${zone}`}))}}},
    });

    test('real places, shortened lists: any city the Travel Planner of Caerleon offers is joined to any other, even when its own list leaves it out', () => {
        const links = fastTravelLinks([
            city('0000', '-2 36', ['3003', '0301', '5000']),
            city('1000', '-30 51', ['3003', '1301', '5000']),
            city('3003', '19 21', ['1000', '0000', '5000']),
            city('5000', '-46 -16', ['0000', '1000', '3003']),
            city('0301', '49 21', ['0000']),
            city('0004', '63 117', ['3002']),
            {'@id': '0206'},
        ]);
        const from = (zone: string) => links.filter(([id]) => id === zone).map(([, link]) => link);

        expect(from('1000')).toEqual([
            ['emptyBagJourney', '3003', -30, 51, 19, 21],
            ['paidJourney', '0000', -30, 51, -2, 36],
            ['paidJourney', '5000', -30, 51, -46, -16],
        ]);
        expect(from('0000')).toContainEqual(['paidJourney', '1000', -2, 36, -30, 51]);
        expect(from('3003').map(([kind, zone]) => [kind, zone])).toEqual([['emptyBagJourney', '1000'], ['emptyBagJourney', '0000'], ['emptyBagJourney', '5000']]);
        expect(links).toHaveLength(12);
    });
});

describe('safePortals', () => {
    test('real places, shortened lists: a Portal Town has its S.A.F.E. portal where the map marks it, with the zones where it can land', () => {
        const marker = (type: string, pos: string) => ({'@type': type, '@pos': pos});
        const portal = (town: string, ...arrivals: string[]) => ({'@cluster': town, destination: arrivals.map(zone => ({'@cluster': zone}))});
        const source = {outlandsteleportationportals: {destinationselection: {portal: [portal('0301', '4348', '2327', '1321'), portal('1301', '4350', '4345')]}}};

        expect(safePortals(source, [
            {'@id': '0000', minimapmarkers: {marker: marker('Bank', '-19.5 51.5')}},
            {'@id': '0301', minimapmarkers: {marker: [marker('Bank', '-19.5 51.5'), marker('outlands_teleportation_portal', '-31 76'), marker('Marketplace', '-64 26')]}},
            {'@id': '1301', minimapmarkers: {marker: [marker('Harbor', '42.94 20.29'), marker('outlands_teleportation_portal', '-31 76')]}},
        ])).toEqual({
            '0301': {at: [-31, 76], arrivals: ['4348', '2327', '1321']},
            '1301': {at: [-31, 76], arrivals: ['4350', '4345']},
        });
    });
});
