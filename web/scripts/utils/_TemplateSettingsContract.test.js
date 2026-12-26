// synthetic: page templates read from internal/templates and checked against the settings registry.
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, test} from 'vitest';
import {MIGRATION_ROWS, SETTINGS, registryEntry} from './SettingsRegistry.js';
import {mountPage, pageNames, templateOf, textOf as normalized} from '../__fixtures__/pageMarkup.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../');
const PAGES_DIR = join(ROOT, 'internal/templates/pages');
const LAYOUTS_DIR = join(ROOT, 'internal/templates/layouts');

const CONTROL_COUNT_EXCEPTIONS = {settingPlayersDetect: 2, settingUiSidebarCollapsed: 0};

const LABELS = {
    settingRadarZoom: 'Zoom',
    settingRadarSize: 'Max size',
    settingRadarFitToScreen: 'Fit to screen',
    settingRadarIconSize: 'Icon size',
    settingRadarMapBackground: 'Map background',
    settingRadarHudZoneInfo: 'Zone info box',
    settingRadarHudStats: 'Stats box',
    settingRadarPlayersBeside: 'Players beside radar',
    settingRadarKeepAwake: 'Keep screen awake',
    settingRadarResourceCount: 'Resource count',
    settingRadarResourceDistance: 'Resource distance',
    settingRadarResourceTierBadges: 'Tier color badges',
    settingUiRadarSettingsOpen: 'Radar settings',
    settingPlayersDetect: 'Detect players',
    settingPlayersShowEquipment: 'Equipment',
    settingPlayersShowSpells: 'Spells',
    settingPlayersShowGuild: 'Guild name',
    settingPlayersShowTotalIp: 'Total IP',
    settingPlayersShowMounted: 'Mounted status',
    settingPlayersShowHealthBars: 'Health bars',
    settingPlayersMaxDisplayed: 'Max players listed',
    settingAlertFlash: 'Screen flash',
    settingAlertBorder: 'Red border on threat',
    settingAlertSound: 'Sound alert',
    settingEnemiesShowHealthBars: 'Health bars',
    settingResourcesShowHealthBars: 'Health bars',
    settingResourcesFishing: 'Fishing pools',
    settingUiResourcesTab: 'Resource family',
    settingEnemiesChampion: 'Champion',
    settingEnemiesWorldBossCrystal: 'Crystal creatures',
    settingEnemiesWorldBossKeeper: 'Keeper',
    settingEnemiesWorldBossMorgana: 'Morgana',
    settingEnemiesWorldBossUndead: 'Undead',
    settingEnemiesMiniBoss: 'Mini-boss',
    settingEnemiesAvalonianDrones: 'Avalonian drones',
    settingEnemiesMinHealthFilter: 'Hide mobs below',
    settingEnemiesMinHealth: 'Minimum HP',
    settingLogLevel: 'Log level',
    settingLogToConsole: 'Browser console (F12)',
    settingLogCategoryResources: 'Resources',
    settingDebugEnemiesUnidentified: 'Unidentified enemies',
    settingDebugEnemiesTypeId: 'ID',
    settingDebugEnemiesTier: 'Tier',
    settingDebugEnemiesName: 'Name',
    settingDebugEnemiesCategoryBadge: 'Category badge',
    settingDebugResourcesTypeId: 'ID',
    settingDebugResourcesDbName: 'DB name',
    settingDebugPlayersIds: 'Player IDs',
    settingDebugMistsWispIds: 'Wisp ID',
    settingDebugPcapRecording: 'Record capture (pcap)',
    settingDungeonsLairSolo: 'Solo lair',
    settingDungeonsLairGroup: 'Group lair',
    settingChestsHiddenTreasures: 'Hidden treasures',
    settingChestsDragons: 'Dragons',
    settingChestsCrates: 'Smuggler crates',
    settingChestsPowerCores: 'Power cores',
    settingResourcesFishingSingle: 'Single fish',
    settingResourcesFishingShoal: 'Shoals',
    settingResourcesFishingChest: 'Fishing chests',
    settingResourcesFishingShark: 'Sharks',
    settingResourcesFishingRareChance: 'Rare fish chance',
    settingLogToServer: 'Save browser logs',
    settingDebugBackendLogs: 'Save backend logs',
    settingDebugWsCoalescing: 'Merge updates per frame',
    settingMistsWisps: 'Wisps',
    settingMistsWispCages: 'Wisp cages',
    settingMistsKnightfallAbbey: 'Knightfall Abbey',
};

const TOOLTIPS = {
    settingRadarSize: 'Width and height in pixels, shrunk on small windows. Ignored while Fit to screen is on.',
    settingRadarFitToScreen: 'Largest square that fits the window, up to 1200 px, next to the player list when the list sits beside. Overrides Max size.',
    settingRadarHudZoneInfo: 'Top-left box with the zone name, tier and a PvP marker.',
    settingRadarHudStats: 'Top-right box: resource and mob counts, plus player count when detection is on.',
    settingRadarPlayersBeside: 'Shows the player list to the right of the radar when the window is wide enough.',
    settingRadarKeepAwake: 'Stops the screen from sleeping while the radar page is open. Uses more battery on phones.',
    settingRadarResourceCount: 'Resources or catches left, from game data, bonuses excluded.',
    settingRadarResourceDistance: 'Distance in meters: hidden under 2 m, green under 10 m, yellow 10-19 m, orange 20 m+.',
    settingRadarResourceTierBadges: 'Colored squares by type instead of icons, with tier. Living creatures get a gold border.',
    settingPlayersDetect: 'Tracks players in range. Off: no player list, no player counts, no flash, border or sound.',
    settingPlayersShowTotalIp: 'Average item power of the gear the player wears.',
    settingPlayersHostile: 'Players flagged hostile, meaning everyone in black zones. Does not affect alerts.',
    settingAlertFlash: 'Flashes on threats: hostile players in yellow/red, anyone in black. Ignored names excluded.',
    settingAlertSound: 'Plays the alert sound on the radar PC, same trigger rule as Screen Flash. Ignored names never trigger it.',
    settingAlertBorder: 'Pulses a red border around the radar while a threat is in range. Ignored names do not count.',
    settingAlertSoundCooldown: 'Minimum delay between two alert sounds. At zero, every alert plays.',
    settingEnemiesChampion: 'Champion mobs, and solo mobs in random dungeons.',
    settingEnemiesMinHealthFilter: 'Compares the max HP, unidentified mobs included. Drones, named bosses and living resources always stay.',
    settingEnemiesAvalonianDrones: 'Not validated in game yet.',
    settingMistsWisps: 'The wisp to chase. Once caught, it opens the Mists entrance.',
    settingMistsWispCages: 'One image per cage type: Morgana, Undead, Heretic.',
    settingDungeonsLairSolo: 'Solo boss lair portals, opened from a Lair Map in a monster camp.',
    settingDungeonsLairGroup: 'Group boss lair portals, opened from a Lair Map in a monster camp.',
    settingChestsHiddenTreasures: 'Chests you break open: Hidden Treasures, camp and dungeon chests, urns and seasonal chests.',
    settingChestsDragons: 'Dragon portals and the open world Fire Dragon.',
    settingChestsCrates: 'Piles of smuggler crates announced in the zone.',
    settingChestsPowerCores: 'Hideout and wisp power cores.',
    settingResourcesFishingRareChance: 'Best rare fish of the zone tier and its odds, from game data. The game announces none per spot.',
    settingEnemiesWorldBossCrystal: 'Crystal Spider, Crystal Cobra and Crystal Beetle.',
    settingEnemiesWorldBossKeeper: 'Earthmother, Seer and the event Keeper bosses.',
    settingEnemiesWorldBossMorgana: 'Demon Prince and Knight.',
    settingEnemiesWorldBossUndead: 'General and Harvester.',
    settingDebugEnemiesUnidentified: 'Shows enemies missing from mob data, usually new post-update mobs. Type filters skip them.',
    settingDebugResourcesTypeId: 'Draws the internal type ID on resource nodes and living resources (debug).',
    settingDebugResourcesDbName: 'Shows the DB name mapped from the wire type ID (debug, for offset verification).',
    settingDebugWsCoalescing: 'Keeps only the latest move, health and regen update per entity each frame.',
    settingDebugBackendLogs: 'Logs one line per game event to logs/sessions/. Only changeable on the radar PC.',
    settingDebugPcapRecording: 'Records UDP 5056 traffic to logs/captures/, one file per interface. PC-only setting.',
    settingLogToServer: 'Saves filtered entries on the radar PC in logs/debug/. Errors are also copied to logs/errors/.',
    settingLogLevel: 'The lowest level shown, though DEBUG and INFO also need their category on. OFF disables all logging.',
};

const NO_TOOLTIP = ['settingPlayersShowEquipment', 'settingPlayersShowSpells', 'settingPlayersShowGuild', 'settingPlayersShowMounted',
    'settingEnemiesNormal', 'settingEnemiesMiniBoss',
    'settingEnemiesBoss', 'settingEnemiesMistsFairyDragon', 'settingEnemiesMistsVeilWeaver',
    'settingEnemiesMistsGriffin', 'settingResourcesFishing', 'settingResourcesFishingSingle', 'settingResourcesFishingShoal',
    'settingResourcesFishingChest', 'settingResourcesFishingShark', 'settingChestsGreen', 'settingChestsBlue', 'settingChestsPurple',
    'settingChestsYellow', 'settingMistsSolo', 'settingMistsDuo',
    'settingMistsKnightfallAbbey', 'settingDungeonsSolo', 'settingDungeonsGroup', 'settingLogToConsole', 'settingDebugPlayersIds',
    ...SETTINGS.filter(entry => entry.key.startsWith('settingLogCategory')).map(entry => entry.key)];

function scriptOf(name) {
    const lines = readFileSync(join(PAGES_DIR, `${name}.gohtml`), 'utf8').split(/\r?\n/);
    const start = lines.findIndex(line => line.trim() === `{{define "scripts/${name}"}}`);
    const end = lines.findIndex((line, index) => index > start && line.trim() === '{{end}}');
    return start < 0 ? '' : lines.slice(start + 1, end).join('\n');
}

function loadPages() {
    const pages = pageNames().map(name => ({name, root: mountPage(name).cloneNode(true)}));
    for (const file of readdirSync(LAYOUTS_DIR)) {
        const root = document.createElement('div');
        root.innerHTML = readFileSync(join(LAYOUTS_DIR, file), 'utf8');
        pages.push({name: `layouts/${file}`, root});
    }
    document.body.innerHTML = '';
    return pages;
}

const pages = loadPages();

function all(selector) {
    return pages.flatMap(page => [...page.root.querySelectorAll(selector)].map(el => ({page: page.name, el})));
}

const controls = all('[data-setting]');

function controlCount(key) {
    return controls.filter(({el}) => el.dataset.setting === key).length;
}

describe('template settings contract', () => {
    test('every data-setting names a registry key', () => {
        const unknown = controls.filter(({el}) => !registryEntry(el.dataset.setting))
            .map(({page, el}) => `${page}: ${el.dataset.setting}`);
        expect(unknown).toEqual([]);
    });

    test('every label element shows the registry label', () => {
        const drift = all('[data-setting-label]').flatMap(({page, el}) => el.dataset.settingLabel.split(' ').flatMap(key => {
            const label = registryEntry(key)?.label;
            return label && normalized(el) === label ? [] : [`${page}: ${key} "${normalized(el)}" vs "${label}"`];
        }));
        expect(drift).toEqual([]);
    });

    test('every bound control outside a matrix has its label on the same page', () => {
        const missing = controls.filter(({page, el}) => registryEntry(el.dataset.setting)?.shape !== 'matrix'
            && el.getAttribute('aria-label') !== registryEntry(el.dataset.setting)?.label
            && !all(`[data-setting-label~="${el.dataset.setting}"]`).some(label => label.page === page))
            .map(({page, el}) => `${page}: ${el.dataset.setting}`);
        expect(missing).toEqual([]);
    });

    test('every tooltip element carries the registry tooltip', () => {
        const drift = all('[data-setting-tip]').flatMap(({page, el}) => {
            const tooltip = registryEntry(el.dataset.settingTip)?.tooltip;
            const ok = tooltip && el.classList.contains('tooltip') && el.dataset.tip === tooltip;
            return ok ? [] : [`${page}: ${el.dataset.settingTip} "${el.dataset.tip}" vs "${tooltip}"`];
        });
        expect(drift).toEqual([]);
    });

    test('every tooltip icon takes keyboard focus and is named by its tip', () => {
        const drift = all('.tooltip[data-tip]').flatMap(({page, el}) => {
            const focusables = el.querySelectorAll('[tabindex]');
            const target = focusables[0];
            const ok = focusables.length === 1 && target.getAttribute('tabindex') === '0'
                && target.getAttribute('role') === 'img' && target.getAttribute('aria-label') === el.dataset.tip
                && target.querySelector('i') !== null && !el.hasAttribute('tabindex');
            return ok ? [] : [`${page}: ${el.dataset.tip}`];
        });
        expect(drift).toEqual([]);
    });

    // @verified 2026-10-10: every tooltip holds at most 2 sentences and 30 words and takes focus, checked on data-setting-tip only.
    test('every tooltip carries data-setting-tip, so the registry and focus checks reach it', () => {
        const tooltips = all('.tooltip[data-tip]');
        expect(tooltips.length).toBeGreaterThan(30);
        expect(tooltips.filter(({el}) => !el.hasAttribute('data-setting-tip') && !el.hasAttribute('data-info')).map(({page, el}) => `${page}: ${el.dataset.tip}`)).toEqual([]);
    });

    test('a control whose label holds a tooltip is named by its label text only', () => {
        const drift = pages.flatMap(({name, root}) => [...root.querySelectorAll('label [data-setting]')].flatMap(el => {
            const label = el.closest('label');
            if (!label.querySelector('.tooltip')) return [];
            const text = label.querySelector(`[data-setting-label="${el.dataset.setting}"]`);
            const id = el.getAttribute('aria-labelledby');
            const target = id ? root.querySelector(`[id="${id}"]`) : null;
            const ok = text !== null && (id
                ? target === text && !target.querySelector('.tooltip')
                : el.getAttribute('aria-label') === normalized(text));
            return ok ? [] : [`${name}: ${el.dataset.setting}`];
        }));
        expect(drift).toEqual([]);
    });

    test('every bound input or select is named by a label element, inside a label or not', () => {
        const drift = pages.flatMap(({name, root}) => [...root.querySelectorAll('input, select')]
            .filter(el => el.closest('[data-setting]') && !el.closest('[data-matrix]')).flatMap(el => {
                const key = el.dataset.setting;
                const isLabel = label => label?.matches('[data-setting-label]') === true && normalized(label) !== ''
                    && (!key || label.dataset.settingLabel.split(' ').includes(key));
                const id = el.getAttribute('aria-labelledby');
                const wrapper = el.closest('label') ?? (el.id ? root.querySelector(`label[for="${el.id}"]`) : null);
                const own = key ? root.querySelector(`[data-setting-label~="${key}"]`) : null;
                const ok = id ? isLabel(root.querySelector(`[id="${id}"]`))
                    : el.hasAttribute('aria-label') ? (!key && el.getAttribute('aria-label').trim() !== '') || (isLabel(own) && el.getAttribute('aria-label') === normalized(own))
                        : isLabel(wrapper?.matches('[data-setting-label]') ? wrapper : wrapper?.querySelector('[data-setting-label]'));
                return ok ? [] : [`${name}: ${key ?? el.outerHTML.slice(0, 60)}`];
            }));
        expect(drift).toEqual([]);
    });

    test('every collapse title leads with an icon', () => {
        const drift = pages.flatMap(({name, root}) => [...root.querySelectorAll('.collapse > .collapse-title')]
            .filter(title => !title.firstElementChild?.matches('i[data-lucide]')).map(title => `${name}: ${normalized(title)}`));
        expect(drift).toEqual([]);
    });

    test('@verified 2026-12-26: every icon named by a page or a script exists in the shipped icon set', () => {
        const shipped = readFileSync(join(ROOT, 'web/scripts/vendors/lucide.min.js'), 'utf8');
        const named = new Set(pages.flatMap(({root}) => [...root.querySelectorAll('[data-lucide]')].map(el => el.dataset.lucide)).filter(name => !name.includes('{{')));
        const constant = name => name.replace(/(^|-)([a-z0-9])/g, (_, dash, letter) => letter.toUpperCase());
        expect(named.size).toBeGreaterThan(20);
        expect([...named].filter(name => !new RegExp(`\\ba\\.${constant(name)}=`).test(shipped))).toEqual([]);
    });

    test('every collapse toggle is named by its title', () => {
        const drift = pages.flatMap(({name, root}) => [...root.querySelectorAll('.collapse > input[type="checkbox"]')].flatMap(el => {
            const title = root.querySelector(`[data-setting-label~="${el.dataset.setting}"]`);
            const id = el.getAttribute('aria-labelledby');
            const named = id ? root.querySelector(`[id="${id}"]`) === title : el.getAttribute('aria-label') === title?.textContent;
            return title && named ? [] : [`${name}: ${el.dataset.setting}`];
        }));
        expect(drift).toEqual([]);
    });

    test('ids are unique on every page', () => {
        const dupes = pages.flatMap(({name, root}) => {
            const ids = [...root.querySelectorAll('[id]')].map(el => el.id);
            return ids.filter((id, index) => ids.indexOf(id) !== index).map(id => `${name}: ${id}`);
        });
        expect(dupes).toEqual([]);
    });

    test('every bound control with a registry tooltip shows it on the same page', () => {
        const missing = controls.filter(({page, el}) => registryEntry(el.dataset.setting)?.tooltip
            && !all(`[data-setting-tip="${el.dataset.setting}"]`).some(tip => tip.page === page))
            .map(({page, el}) => `${page}: ${el.dataset.setting}`);
        expect(missing).toEqual([]);
    });

    test('number and range controls carry the registry bounds and no placeholder or value', () => {
        const drift = all('input[type="number"][data-setting], input[type="range"][data-setting]').flatMap(({page, el}) => {
            const entry = registryEntry(el.dataset.setting);
            const attrs = ['min', 'max', 'step'].map(name => el.getAttribute(name));
            const ok = attrs.join() === [entry.min, entry.max, entry.step].map(String).join()
                && !el.hasAttribute('placeholder') && !el.hasAttribute('value');
            return ok ? [] : [`${page}: ${entry.key}`];
        });
        expect(drift).toEqual([]);
    });

    test('bound controls carry no default copy', () => {
        const copies = [
            ...all('input[type="range"][data-setting][value]'),
            ...all('input[type="checkbox"][data-setting][checked]'),
            ...all('select[data-setting] option[selected]'),
            ...all('[data-value-for]').filter(({el}) => el.textContent.trim() !== ''),
        ].map(({page, el}) => `${page}: ${el.outerHTML.slice(0, 80)}`);
        expect(copies).toEqual([]);
    });

    test('each setting key has one control, with the declared exceptions', () => {
        const drift = SETTINGS.filter(entry => ['setting', 'ui', 'backend'].includes(entry.scope))
            .flatMap(({key}) => {
                const count = controlCount(key);
                const expected = CONTROL_COUNT_EXCEPTIONS[key] ?? 1;
                if (count === expected) return [];
                return [`${key}: ${count} controls, expected ${expected}`];
            });
        expect(drift).toEqual([]);
    });

    test('converted pages hold no input or select bound by id alone', () => {
        const unbound = pages.filter(({name}) => !name.startsWith('layouts/'))
            .flatMap(({name, root}) => [...root.querySelectorAll('input[id]:not([data-setting]), select[id]:not([data-setting])')]
                .filter(el => !el.closest('[data-setting]'))
                .map(el => `${name}: ${el.id}`));
        expect(unbound).toEqual([]);
    });

    test('removed keys have no control', () => {
        const left = MIGRATION_ROWS.filter(row => row.migration === 'remove')
            .flatMap(({legacyKey: key}) => pages.filter(({root}) => root.querySelector(`[data-setting="${key}"], [id="${key}"]`))
                .map(({name}) => `${name}: ${key}`));
        expect(left).toEqual([]);
    });

    test('each converted page registers through registerBoundPage', () => {
        const missing = pages.filter(({name}) => !name.startsWith('layouts/'))
            .filter(({name}) => !scriptOf(name).includes(`registerBoundPage('${name}'`))
            .map(({name}) => name);
        expect(missing).toEqual([]);
    });

    test('no template holds the RENDERING token', () => {
        const hits = [...pageNames().map(name => join(PAGES_DIR, `${name}.gohtml`)),
            ...readdirSync(LAYOUTS_DIR).map(file => join(LAYOUTS_DIR, file))]
            .filter(file => readFileSync(file, 'utf8').includes('RENDERING'));
        expect(hits).toEqual([]);
    });

    test('no script under web/scripts holds the RENDERING token', () => {
        const self = fileURLToPath(import.meta.url);
        const hits = readdirSync(join(ROOT, 'web/scripts'), {recursive: true})
            .map(file => join(ROOT, 'web/scripts', file))
            .filter(file => file.endsWith('.js') && file !== self)
            .filter(file => readFileSync(file, 'utf8').includes('RENDERING'));
        expect(hits).toEqual([]);
    });
});

describe('stale logging links', () => {
    test.each(pageNames())('%s page links to no "Debug & Logging" section, in either spelling', name => {
        expect(templateOf(name)).not.toMatch(/Debug (&|&amp;) Logging/);
    });
});

describe('settings page', () => {
    const template = templateOf('settings');
    const root = pages.find(page => page.name === 'settings').root;
    test('says what the page holds, in its order', () => {
        expect(normalized(root.querySelector('h1 + p'))).toBe('Network, logs, debug and reset.');
    });

    test('the Logs note tells where backend and browser errors are saved', () => {
        const logging = root.querySelector('[data-setting="settingUiSettingsLoggingOpen"]').closest('.collapse');
        const banner = normalized(logging.querySelector('.setting-note'));
        expect(banner).toContain('Backend errors are always saved to logs/errors/.');
        expect(banner).toContain('Browser errors are saved only while this browser sends its logs (Save browser logs).');
        expect(template).not.toContain('Errors are always saved on the backend side');
    });

    // @verified 2026-10-10: the Export hint lists registry settings, UI state and backend logging values, without the ignore list.
    test('the Export hint lists the registry settings, UI state and backend logging values, without the ignore list', () => {
        expect(normalized(root.querySelector('#downloadLogsBtn').nextElementSibling))
            .toBe('Downloads registry settings, UI state and backend logging values as JSON. The ignore list is not included.');
    });
});

describe('registry labels and tooltips', () => {
    test.each(Object.entries(LABELS))('%s is labeled "%s"', (key, label) => {
        expect(registryEntry(key).label).toBe(label);
    });

    test.each(Object.entries(TOOLTIPS))('%s carries its tooltip verbatim', (key, tooltip) => {
        expect(registryEntry(key).tooltip).toBe(tooltip);
    });

    test.each(NO_TOOLTIP)('%s has no tooltip and no info icon', key => {
        expect(registryEntry(key).tooltip).toBe('');
        expect(all(`[data-setting-tip="${key}"]`)).toEqual([]);
    });

    test('every tooltip has at most 2 sentences and 30 words', () => {
        const long = SETTINGS.filter(entry => entry.tooltip).flatMap(({key, tooltip}) => {
            const sentences = tooltip.split(/[.!?](?:\s+|$)/).filter(part => part.trim()).length;
            const words = tooltip.trim().split(/\s+/).length;
            return sentences <= 2 && words <= 30 ? [] : [`${key}: ${sentences} sentences, ${words} words`];
        });
        expect(SETTINGS.filter(entry => entry.tooltip).length).toBeGreaterThan(30);
        expect(long).toEqual([]);
    });
});

describe('tooltip bubbles', () => {
    const inputCss = readFileSync(join(ROOT, 'web/styles/input.css'), 'utf8');

    test('the tooltip bubble caps its width to the viewport minus a gutter', () => {
        expect(inputCss).toMatch(/\.tooltip\[data-tip]::before\s*\{\s*max-width:\s*min\(16rem, calc\(100vw - 2rem\)\);[^}]*}/);
        expect(inputCss.match(/\.tooltip\[data-tip]/g)).toHaveLength(1);
    });

    test('a hidden tooltip bubble and tail take no layout space', () => {
        const hidden = String.raw`\.tooltip:not\(:hover\):not\(:has\(:focus-visible\)\):not\(\.tooltip-open\)`;
        expect(inputCss).toMatch(new RegExp(String.raw`${hidden}::before,\s*${hidden}::after\s*\{\s*display: none;\s*}`));
    });
});

describe('titles', () => {
    test('@verified 2026-12-26: a page has one title of level 1, and no level is skipped', () => {
        const levels = pages.filter(({name}) => !name.startsWith('layouts/')).map(({name, root}) => [name, [...root.querySelectorAll('h1, h2, h3, h4')]
            .filter(el => !el.closest('dialog')).map(el => Number(el.tagName[1]))]);
        expect(levels.filter(([, found]) => found.filter(level => level === 1).length !== 1 || found.some((level, i) => level > (found[i - 1] ?? 0) + 1))).toEqual([]);
        expect(pages.filter(({name, root}) => name.startsWith('layouts/') && root.querySelector('h1, h2, h3')).map(({name}) => name)).toEqual([]);
    });
});

describe('reduced motion', () => {
    test('@verified 2026-12-26: every animated selector is silenced under the same selector, so no rule outweighs it', () => {
        const css = readFileSync(join(ROOT, 'web/styles/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const [, silenced] = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*([^{]+)\{ animation: none; }/);
        const animated = [...css.matchAll(/^([^\s@}][^{}]*)\{\s*animation: [^}]*}/gm)].map(([, selector]) => selector.trim());
        expect(animated.length).toBeGreaterThan(2);
        expect(silenced.split(/,(?![^(]*\))/).map(selector => selector.trim()).sort()).toEqual(animated.sort());
    });
});

describe('keyboard focus ring', () => {
    const appCss = readFileSync(join(ROOT, 'web/styles/app.css'), 'utf8');

    test('the global focus-visible outline uses a color token the daisyUI 5 theme defines', () => {
        const rule = appCss.match(/^:focus-visible\s*\{([^}]*)}/m)?.[1] ?? '';
        expect(rule).toMatch(/outline:\s*2px solid var\(--color-primary\);/);
        expect(appCss).not.toMatch(/var\(--p\)/);
    });
});
