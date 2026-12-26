// synthetic: grid markup and line states checked against fabricated matrices, cells against the shipped game data.

import {describe, expect, test} from 'vitest';
import {readJSON} from '../__fixtures__/realDatabases.js';
import {RESOURCE_CELLS, generateResourceGrid, lineState, tierState} from './ResourcesHelper.js';

function parse(html) {
    const div = document.createElement('div');
    div.innerHTML = html;
    return div;
}

describe('cells the game can match', () => {
    const FAMILIES = ['Fiber', 'Hide', 'Wood', 'Ore', 'Rock'];
    const named = key => RESOURCE_CELLS[key].map(({tier, enchant}) => `T${tier} E${enchant}`).sort();
    const items = new Set(JSON.stringify(readJSON('items.min.json')).match(/T\d_(?:FIBER|HIDE|WOOD|ORE|ROCK)(?:_LEVEL\d@\d)?(?=")/g));

    test('@verified 2026-12-26: the ten matrices have 133 static and 127 living cells', () => {
        const counts = kind => FAMILIES.map(family => RESOURCE_CELLS[`settingResources${kind}${family}`].length);
        expect(counts('Static')).toEqual([27, 28, 28, 27, 23]);
        expect(counts('Living')).toEqual([26, 28, 26, 26, 21]);
    });

    test.each(FAMILIES)('@verified 2026-12-26: a static cell of %s exists exactly when the game has the item', family => {
        const shipped = [...items].filter(name => name.includes(`_${family.toUpperCase()}`)).map(name => `T${name[1]} E${name.split('@')[1] ?? 0}`);
        expect(named(`settingResourcesStatic${family}`)).toEqual(shipped.sort());
    });

    test.each(FAMILIES)('@verified 2026-12-26: a living cell of %s exists exactly when a creature of that tier gives an item of that enchantment', family => {
        const loot = new RegExp(`^${family.toUpperCase()}(_|$)`);
        const tiers = new Set(readJSON('mobs.min.json').filter(mob => loot.test(mob?.l ?? '')).map(mob => mob.lt));
        const shipped = named(`settingResourcesStatic${family}`).filter(cell => tiers.has(Number(cell[1])));
        expect(named(`settingResourcesLiving${family}`)).toEqual(shipped);
    });
});

describe('lineState', () => {
    const matrix = {e0: [true, false, false, true], e1: [true, false, false, false]};

    test('@verified 2026-12-26: a line is all, some or none of its cells, the other cells are not read', () => {
        const [t4e0, t4e1, t3e0] = [{tier: 4, enchant: 0}, {tier: 4, enchant: 1}, {tier: 3, enchant: 0}];
        expect(lineState(matrix, [t4e0])).toBe('all');
        expect(lineState(matrix, [t4e0, t4e1])).toBe('some');
        expect(lineState(matrix, [t4e1, t3e0])).toBe('none');
    });
});

describe('generateResourceGrid', () => {
    test('renders the registry label as heading', () => {
        const grid = parse(generateResourceGrid({key: 'settingResourcesStaticFiber', label: 'Static'}));

        expect(grid.querySelector('h4').textContent).toContain('Static');
    });

    test('leads the Static heading with a pick and the Living heading with a leaf', () => {
        const heading = label => parse(generateResourceGrid({key: `settingResources${label}Fiber`, label})).querySelector('h4');

        expect(heading('Static').firstElementChild.textContent).toBe('⛏️');
        expect(heading('Living').firstElementChild.textContent).toBe('🌿');
    });

    test('renders e0 for every tier, e1 to e4 only for T4 to T8', () => {
        const grid = parse(generateResourceGrid({key: 'settingResourcesStaticFiber', label: 'Static'}));

        for (let tier = 0; tier < 8; tier++) {
            expect(grid.querySelector(`[data-enchant="e0"][data-tier="${tier}"]`)).not.toBeNull();
        }
        for (const enchant of ['e1', 'e2', 'e3', 'e4']) {
            for (let tier = 0; tier < 3; tier++) {
                expect(grid.querySelector(`[data-enchant="${enchant}"][data-tier="${tier}"]`)).toBeNull();
            }
            for (let tier = 3; tier < 8; tier++) {
                expect(grid.querySelector(`[data-enchant="${enchant}"][data-tier="${tier}"]`)).not.toBeNull();
            }
        }
    });

    // @verified 2026-10-10: a control is named by its label alone; a cell reads as its tier header and enchant row label.
    test('names every cell by its tier and enchant, as the headers show them', () => {
        const grid = parse(generateResourceGrid({key: 'settingResourcesStaticFiber', label: 'Static'}));
        const headers = [...grid.querySelectorAll('span')].map(span => span.textContent.trim());
        const cells = [...grid.querySelectorAll('[data-enchant]')];

        expect(cells).toHaveLength(28);
        for (const cell of cells) {
            const [tier, enchant] = [`T${Number(cell.dataset.tier) + 1}`, cell.dataset.enchant.toUpperCase()];
            expect(headers).toContain(tier);
            expect(headers).toContain(enchant);
            expect(cell.getAttribute('aria-label')).toBe(`${tier} ${enchant}`);
        }
    });

    test('cells and tier buttons carry no ids', () => {
        const grid = parse(generateResourceGrid({key: 'settingResourcesStaticFiber', label: 'Static'}));

        expect(grid.querySelectorAll('[id]')).toHaveLength(0);
    });

    test('tier buttons carry data-tier-toggle 0 to 7 and no onclick', () => {
        const grid = parse(generateResourceGrid({key: 'settingResourcesStaticFiber', label: 'Static'}));
        const toggles = [...grid.querySelectorAll('[data-tier-toggle]')].map(b => b.dataset.tierToggle);

        expect(toggles).toEqual(['0', '1', '2', '3', '4', '5', '6', '7']);
        expect(grid.querySelector('[onclick]')).toBeNull();
    });
});

describe('tierState', () => {
    function matrixOf(overrides) {
        const base = Object.fromEntries(['e0', 'e1', 'e2', 'e3', 'e4'].map(e => [e, Array(8).fill(false)]));
        return {...base, ...overrides};
    }

    test('T1 to T3 read e0 only, hidden e1 to e4 cells do not change the glyph', () => {
        const matrix = matrixOf({
            e0: [true, false, false, false, false, false, false, false],
            e1: [true, true, true, false, false, false, false, false],
        });

        expect(tierState(matrix, 0)).toBe('all');
        expect(tierState(matrix, 1)).toBe('none');
    });

    test('T4 to T8 read every rendered enchant', () => {
        const matrix = matrixOf({
            e0: [false, false, false, true, true, true, true, true],
            e1: [false, false, false, true, true, true, true, true],
            e2: [false, false, false, true, true, true, true, true],
            e3: [false, false, false, true, true, true, true, true],
            e4: [false, false, false, true, false, true, true, true],
        });

        expect(tierState(matrix, 3)).toBe('all');
        expect(tierState(matrix, 4)).toBe('some');
    });

    test('a tier with every rendered cell off is none', () => {
        const matrix = matrixOf({});

        expect(tierState(matrix, 0)).toBe('none');
        expect(tierState(matrix, 3)).toBe('none');
    });
});
