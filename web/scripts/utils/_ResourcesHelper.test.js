// synthetic: grid markup and line states checked against fabricated matrices, cells and pictures against the shipped game data.

import {existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, test} from 'vitest';
import {textOf} from '../__fixtures__/pageMarkup.js';
import {readJSON} from '../__fixtures__/realDatabases.js';
import {RESOURCE_CELLS, lineCells, lineState, resourceCard} from './ResourcesHelper.js';
import {FAMILIES, registryEntry} from './SettingsRegistry.js';

const IMAGES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', 'Resources');

function cardOf(key) {
    const card = document.createElement('section');
    card.innerHTML = resourceCard(registryEntry(key));
    return card;
}

describe('cells the game can match', () => {
    const named = key => RESOURCE_CELLS[key].map(({tier, enchant}) => `T${tier} E${enchant}`).sort();
    const items = new Set(JSON.stringify(readJSON('items.min.json')).match(/T\d_(?:FIBER|HIDE|WOOD|ORE|ROCK)(?:_LEVEL\d@\d)?(?=")/g));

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

describe('lineCells', () => {
    test('@verified 2026-12-26: a box stands for the whole card, one tier, one enchantment or one cell', () => {
        const key = 'settingResourcesStaticRock';
        expect(lineCells(key, {})).toEqual(RESOURCE_CELLS[key]);
        expect(lineCells(key, {tier: '2'})).toEqual([{tier: 2, enchant: 0}]);
        expect(lineCells(key, {enchant: '3'}).map(({tier}) => tier)).toEqual([4, 5, 6, 7, 8]);
        expect(lineCells(key, {enchant: '0'})).toHaveLength(8);
        expect(lineCells(key, {tier: '4', enchant: '1'})).toEqual([{tier: 4, enchant: 1}]);
        expect(lineCells(key, {enchant: '4'})).toEqual([]);
    });
});

describe('resourceCard', () => {
    test.each(Object.keys(RESOURCE_CELLS))('@verified 2026-12-26: %s draws its cells, each a checkbox named by tier and enchantment that holds its picture', key => {
        const cells = [...cardOf(key).querySelectorAll('.setting-cell input')];
        const drawn = cells.map(cell => ({tier: Number(cell.dataset.tier), enchant: Number(cell.dataset.enchant)}));
        const byName = ({tier, enchant}) => `T${tier} E${enchant}`;
        expect(drawn.map(byName).sort()).toEqual(RESOURCE_CELLS[key].map(byName).sort());
        cells.forEach((cell, i) => {
            expect([cell.type, cell.getAttribute('aria-label')]).toEqual(['checkbox', byName(drawn[i])]);
            const picture = cell.closest('label').querySelector('img');
            expect(picture.getAttribute('alt')).toBe('');
            expect(existsSync(join(IMAGES, picture.getAttribute('src').replace('/images/Resources/', ''))), picture.getAttribute('src')).toBe(true);
        });
    });

    test.each(Object.keys(RESOURCE_CELLS))('@verified 2026-12-26: %s has one box for all, one per tier and one per enchantment, none without a cell', key => {
        const names = selector => [...cardOf(key).querySelectorAll(selector)].map(box => box.getAttribute('aria-label'));
        const axis = (name, letter) => [...new Set(RESOURCE_CELLS[key].map(cell => cell[name]))].sort().map(value => `All ${letter}${value}`);
        expect(names('.setting-line [data-tier]')).toEqual(axis('tier', 'T'));
        expect(names('.setting-line [data-enchant]')).toEqual(axis('enchant', 'E'));
        expect(names('h2 input')).toEqual([key.replace(/^settingResources(Static|Living)(\w+)$/, 'All $1 $2')]);
    });

    test('@verified 2026-12-26: the title holds the box for all, the name, what the card is about and the count', () => {
        const title = cardOf('settingResourcesLivingOre').querySelector('h2');
        expect(title.querySelector('label > input[type="checkbox"]')).not.toBeNull();
        expect(textOf(title.querySelector('label > #label-settingResourcesLivingOre'))).toBe('Living');
        expect(title.querySelector('[data-info]').dataset.info).toBe('Creatures you kill, then harvest.');
        expect(title.lastElementChild.hasAttribute('data-count')).toBe(true);
    });

    test('@verified 2026-12-26: rich deposits and areas are explained on static cards, rich animals on living hide', () => {
        const notes = key => [...cardOf(key).querySelectorAll('.setting-note [data-legend]')].map(legend => [legend.dataset.legend, textOf(legend.parentElement)]);
        expect(notes('settingResourcesStaticWood')).toEqual([['richWood', 'Rich deposit'], ['areaWood', 'Resource area']]);
        expect(notes('settingResourcesLivingHide')).toEqual([['richHide', 'Rich animal']]);
        expect(notes('settingResourcesLivingWood')).toEqual([]);
    });
});
