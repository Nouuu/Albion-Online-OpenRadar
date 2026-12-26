// synthetic: the pages built from setting rows, read from their templates.
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, test} from 'vitest';
import {CONVERTED} from '../__fixtures__/convertedPages.js';
import {mountPage, templateOf, textOf} from '../__fixtures__/pageMarkup.js';
import {applyPreset} from './SettingControls.js';
import {FAMILIES, registryEntry} from './SettingsRegistry.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../');

const levels = prefix => [0, 1, 2, 3, 4].map(level => `${prefix}Enchant${level}`);

// One line per section: its name, then its groups of rows. A group title comes first when it has one.
const PAGES = {
    enemies: {
        title: 'Enemies',
        presets: 'Enemies',
        sections: [
            ['Mobs', ['settingEnemiesNormal', 'settingEnemiesChampion', 'settingEnemiesMiniBoss', 'settingEnemiesBoss', 'settingEnemiesAvalonianDrones']],
            ['Named bosses',
                ['Open world', 'settingEnemiesWorldBossCrystal', 'settingEnemiesWorldBossKeeper', 'settingEnemiesWorldBossMorgana', 'settingEnemiesWorldBossUndead'],
                ['Mists Experimental', 'settingEnemiesMistsFairyDragon', 'settingEnemiesMistsVeilWeaver', 'settingEnemiesMistsGriffin']],
            ['Health', ['settingEnemiesShowHealthBars', 'settingEnemiesMinHealthFilter']],
        ],
    },
    resources: {
        title: 'Resources',
        sections: [
            ['Fishing and health bars',
                ['Fishing', 'settingResourcesFishing', 'settingResourcesFishingRareChance'],
                ['Kinds of fishing pools', 'settingResourcesFishingSingle', 'settingResourcesFishingShoal', 'settingResourcesFishingChest', 'settingResourcesFishingShark'],
                ['Living creatures', 'settingResourcesShowHealthBars']],
        ],
    },
    chests: {
        title: 'Chests Experimental',
        presets: 'Chests',
        sections: [
            ['Loot chests by rarity', ['settingChestsGreen', 'settingChestsBlue', 'settingChestsPurple', 'settingChestsYellow']],
            ['Treasures', ['settingChestsHiddenTreasures', 'settingChestsDragons', 'settingChestsCrates', 'settingChestsPowerCores']],
        ],
    },
    dungeons: {
        title: 'Dungeons & Mists',
        presets: 'Dungeons & Mists',
        sections: [
            ['Dungeon entrances',
                ['Show', 'settingDungeonsSolo', 'settingDungeonsGroup', 'settingDungeonsCorrupted', 'settingDungeonsHellgate',
                    'settingDungeonsLairSolo', 'settingDungeonsLairGroup'],
                ['Enchantment of the solo and group dungeons', ...levels('settingDungeons')]],
            ['Mists',
                ['Show', 'settingMistsWisps', 'settingMistsWispCages', 'settingMistsKnightfallAbbey'],
                ['Group size of the wisps and their entrances', 'settingMistsSolo', 'settingMistsDuo'],
                ['Enchantment of the wisps and their entrances', ...levels('settingMists')]],
        ],
    },
};

function outline(section) {
    const groups = [];
    let title = [];
    for (const child of section.lastElementChild.children) {
        const keys = [...child.querySelectorAll('[data-row]')].map(row => row.dataset.row);
        if (child.matches('h3')) title = [textOf(child)];
        else if (keys.length) {
            groups.push([...title, ...keys]);
            title = [];
        }
    }
    return [textOf(section.querySelector('h2')), ...groups];
}

describe.each(CONVERTED)('%s page', name => {
    const root = mountPage(name).cloneNode(true);
    const page = PAGES[name];
    const sections = [...root.querySelectorAll('.setting-page > section')];

    test('@verified 2026-12-26: has its title, a line on what it holds, and its presets', () => {
        const head = root.querySelector('.setting-page > header.page-head');
        expect(textOf(head.querySelector('h1'))).toBe(page.title);
        expect(textOf(head.querySelector('h1 + p')).length).toBeGreaterThan(10);
        expect(head.querySelector('[data-presets]')?.dataset.presets).toBe(page.presets);
    });

    test.runIf(page.presets)('@verified 2026-12-26: All and Clear write exactly the filters of the page', () => {
        const rows = [...root.querySelectorAll('[data-row]')].map(row => row.dataset.row).filter(key => registryEntry(key).filter);
        const written = [];
        applyPreset(page.presets, 'all', {setBool: key => written.push(key)});
        expect(written.sort()).toEqual(rows.sort());
    });

    test('@verified 2026-12-26: holds its sections, groups and rows in order', () => {
        expect(sections.map(outline)).toEqual(page.sections);
    });

    test('@verified 2026-12-26: folds its sections only when it has several, each bound to its open key', () => {
        for (const section of sections) {
            const toggle = section.querySelector(':scope > input[type="checkbox"]');
            const several = root.querySelectorAll('section').length > 1;
            expect(section.classList.contains('collapse')).toBe(several);
            if (!several) expect(toggle).toBeNull();
            else expect(toggle.dataset.setting).toMatch(/^settingUi[A-Z]\w*Open$/);
        }
    });

    test('@verified 2026-12-26: the template names settings by key and copies nothing from the registry', () => {
        const template = templateOf(name);
        expect(template).not.toMatch(/data-setting="|data-setting-label=|data-setting-tip=|data-tip=|\bmin="|\bmax="/);
        const labels = [...root.querySelectorAll('[data-setting-label]')].map(el => registryEntry(el.dataset.settingLabel).label).filter(label => label.length > 6);
        expect(labels.filter(label => template.includes(`>${label}<`))).toEqual([]);
    });
});

describe('spacing and text scale', () => {
    const SPACING = /^-?(?:[mp][xytrblse]?|gap-[xy]|gap(?!-[xy]-)|space-[xy])-(?!s(?:3|5|8|13|21|34|55)$|0$|auto$|px$)/;
    const TEXT = /^text-(?:xs|sm|base|lg|\d?xl|\[\d.*)$/;
    const classesOf = source => [...source.matchAll(/class(?:Name)?\s*=\s*["'`]([^"'`]*)["'`]/g)].flatMap(([, list]) => list.split(/\s+/))
        .map(name => name.replace(/^(?:[^[\]:]+:|\[[^\]]*]:)+/, ''));

    test.each(CONVERTED)('@verified 2026-12-26: %s uses the named steps only', name => {
        expect(classesOf(templateOf(name)).filter(className => SPACING.test(className) || TEXT.test(className))).toEqual([]);
    });

    test('@verified 2026-12-26: the setting styles use the named steps only', () => {
        const css = readFileSync(join(ROOT, 'web/styles/input.css'), 'utf8').split('@layer utilities {')[1];
        const classes = [...css.matchAll(/@apply ([^;]+);/g)].flatMap(([, list]) => list.split(/\s+/));
        expect(classes.length).toBeGreaterThan(50);
        expect(classes.filter(className => SPACING.test(className) || TEXT.test(className))).toEqual([]);
    });

    test('@verified 2026-12-26: the theme holds the seven spacing steps and the four text sizes, in rem', () => {
        const css = readFileSync(join(ROOT, 'web/styles/input.css'), 'utf8');
        const steps = [...css.matchAll(/--spacing-s(\d+): ([\d.]+)rem;/g)].map(([, name, rem]) => [Number(name), rem * 16]);
        expect(steps).toEqual([3, 5, 8, 13, 21, 34, 55].map(px => [px, px]));
        const sizes = [...css.matchAll(/--text-(\w+): ([\d.]+)rem;/g)].map(([, name, rem]) => [name, rem * 16]);
        expect(sizes).toEqual([['note', 13], ['body', 16], ['section', 21], ['page', 34]]);
    });
});

describe('resources page details', () => {
    const root = mountPage('resources').cloneNode(true);

    test('@verified 2026-12-26: each family tab opens its static and its living card, which do not fold', () => {
        const panels = [...root.querySelectorAll('[data-panel]')].map(panel => [panel.dataset.panel, ...[...panel.children].map(card => card.dataset.matrix)]);
        expect(panels).toEqual(FAMILIES.map(family => [family, `settingResourcesStatic${family}`, `settingResourcesLiving${family}`]));
        expect([...root.querySelectorAll('[data-tab]')].map(tab => tab.dataset.tab)).toEqual(panels.map(([family]) => family));
        expect(root.querySelectorAll('[data-panel] .collapse')).toHaveLength(0);
    });
});

describe('chests page details', () => {
    const root = mountPage('chests').cloneNode(true);
    const [loot, treasures] = [...root.querySelectorAll('.setting-page > section')].map(section => section.lastElementChild);

    test('@verified 2026-12-26: the title says what Experimental means', () => {
        expect(root.querySelector('h1 [data-info]').dataset.tip).toBe('Chests detection is still a work in progress. Some elements may not display correctly or at all.');
    });

    test('@verified 2026-12-26: the loot chests end with the picture of an unknown chest and when it shows', () => {
        const note = loot.lastElementChild;
        expect(note.firstElementChild.dataset.legend).toBe('unknownChest');
        expect(textOf(note)).toBe('Rarity not known yet: drawn as soon as one rarity is on.');
    });

    test('@verified 2026-12-26: the treasures end with what the edge of the radar shows', () => {
        expect(textOf(treasures.lastElementChild)).toBe('Treasures announced by the zone sit on the edge of the radar while they are far, with an arrow, a distance and the time left.');
    });
});

describe('enemies page details', () => {
    const root = mountPage('enemies').cloneNode(true);

    test('@verified 2026-12-26: Health ends with links to the Logging and Debug sections of Settings', () => {
        const links = [...root.querySelector('.setting-page > section:last-child').lastElementChild.querySelectorAll('.setting-note a')];
        expect(links.map(a => [a.getAttribute('href'), textOf(a)])).toEqual([['/settings', 'Settings > Logging'], ['/settings', 'Settings > Debug']]);
    });
});
