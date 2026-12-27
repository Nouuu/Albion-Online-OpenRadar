// synthetic: hand-built upstream harvestables, spells.xml and treasuredistribution.xml shapes, tests the transforms only.
import {describe, expect, test} from 'vitest';
import {diffHarvestablePositions, minifyHarvestables, minifyMobs, minifySpellsXml, minifyTreasuresXml, resourceAreas} from './update-ao-data';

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
