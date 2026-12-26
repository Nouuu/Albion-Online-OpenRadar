// synthetic: the pages built from setting rows, read from their templates.
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, test} from 'vitest';
import {CONVERTED} from '../__fixtures__/convertedPages.js';
import {mountPage} from '../__fixtures__/pageMarkup.js';
import {registryDefault, registryEntry} from './SettingsRegistry.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../');
const templateOf = name => readFileSync(join(ROOT, 'internal/templates/pages', `${name}.gohtml`), 'utf8');
const text = el => el.textContent.replace(/\s+/g, ' ').trim();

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
};

function outline(section) {
    const groups = [];
    for (const child of section.lastElementChild.children) {
        const keys = [...child.querySelectorAll('[data-row]')].map(row => row.dataset.row);
        if (child.matches('h3')) groups.push([text(child)]);
        else if (keys.length) groups.at(-1)?.length === 1 ? groups.at(-1).push(...keys) : groups.push(keys);
    }
    return [text(section.querySelector('h2 [data-setting-label], h2')), ...groups];
}

describe.each(CONVERTED)('%s page', name => {
    const root = mountPage(name).cloneNode(true);
    const page = PAGES[name];
    const sections = [...root.querySelectorAll('.setting-page > section')];

    test('@verified 2026-12-26: has its title, a line on what it holds, and its presets', () => {
        const head = root.querySelector('.setting-page > header.page-head');
        expect(text(head.querySelector('h1'))).toBe(page.title);
        expect(text(head.querySelector('h1 + p')).length).toBeGreaterThan(10);
        expect(head.querySelector('[data-presets]')?.dataset.presets).toBe(page.presets);
    });

    test('@verified 2026-12-26: holds its sections, groups and rows in order', () => {
        expect(sections.map(outline)).toEqual(page.sections);
    });

    test('@verified 2026-12-26: folds its sections only when it has several, each bound to its open key', () => {
        for (const section of sections) {
            const toggle = section.querySelector(':scope > input[type="checkbox"]');
            expect(section.classList.contains('collapse')).toBe(sections.length > 1);
            if (sections.length < 2) expect(toggle).toBeNull();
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

describe('enemies page details', () => {
    const root = mountPage('enemies').cloneNode(true);

    test('@verified 2026-12-26: Health ends with links to the Logging and Debug sections of Settings', () => {
        const links = [...root.querySelector('.setting-page > section:last-child').lastElementChild.querySelectorAll('.setting-note a')];
        expect(links.map(a => [a.getAttribute('href'), text(a)])).toEqual([['/settings', 'Settings > Logging'], ['/settings', 'Settings > Debug']]);
    });

    test('@verified 2026-12-26: the minimum HP sits in the row of its switch', () => {
        const field = root.querySelector('[data-setting="settingEnemiesMinHealth"]');
        expect(field.closest('[data-row]').dataset.row).toBe('settingEnemiesMinHealthFilter');
        expect(registryDefault('settingEnemiesMinHealthFilter')).toBe(false);
    });
});
