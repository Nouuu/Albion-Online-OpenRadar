// synthetic: hand-built upstream harvestables and spells.xml shapes, tests the transforms only.
import {describe, expect, test} from 'vitest';
import {diffHarvestablePositions, minifyHarvestables, minifyMobs, minifySpellsXml} from './update-ao-data';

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
