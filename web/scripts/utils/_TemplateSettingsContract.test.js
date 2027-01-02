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
    settingRadarTrace: 'Trace behind you',
    settingRadarTraceSeconds: 'Trace time',
    settingRadarTraceColor: 'Color',
    settingRadarPlayersBeside: 'Players beside radar',
    settingRadarKeepAwake: 'Keep screen awake',
    settingRadarResourceCount: 'Resource count',
    settingRadarResourceDistance: 'Resource distance',
    settingRadarResourceTierBadges: 'Tier color badges',
    settingUiRadarSettingsOpen: 'Radar settings',
    settingRouteAvoidEnemies: 'Enemies',
    settingRouteAvoidRed: 'Red zones',
    settingRouteAvoidBlack: 'Black zones',
    settingRouteCityPortals: 'City portals',
    settingRouteFastTravel: 'Fast travel',
    settingRouteSafePortals: 'S.A.F.E. portals',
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
    settingAlertFactionMartlock: 'Martlock',
    settingAlertFactionLymhurst: 'Lymhurst',
    settingAlertFactionBridgewatch: 'Bridgewatch',
    settingAlertFactionFortSterling: 'Fort Sterling',
    settingAlertFactionThetford: 'Thetford',
    settingAlertFactionCaerleon: 'Caerleon',
    settingResourcesFishingBiteSound: 'Sound alert',
    settingResourcesFishingBiteSoundFile: 'Sound',
    settingResourcesFishingBiteSoundVolume: 'Volume',
    settingEnemiesShowHealthBars: 'Health bars',
    settingResourcesShowHealthBars: 'Health bars',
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
    settingResourcesFishingOdds: 'Fish odds',
    settingResourcesFishingBiteWaves: 'Bite waves',
    settingLogToServer: 'Save browser logs',
    settingDebugBackendLogs: 'Save backend logs',
    settingDebugWsCoalescing: 'Merge updates per frame',
    settingMistsWisps: 'Wisps',
    settingMistsWispCages: 'Wisp cages',
    settingMistsKnightfallAbbey: 'Knightfall Abbey',
};

const TOOLTIPS = {
    settingRadarSize: 'Width and height of the radar, smaller when the window has no room for it. Does nothing while Fit to screen is on.',
    settingRadarFitToScreen: 'Makes the radar as large as the window allows, up to 1200 px, and leaves room for the player list when it sits beside. Max size is then ignored.',
    settingRadarHudZoneInfo: 'Zone name, tier and PvP marker, and the time left in the Mists. When off, the box still shows up while the zone or its PvP type is unknown.',
    settingRadarHudStats: 'Resource and mob counts in the top right corner, and player count while detection is on.',
    settingRadarPlayersBeside: 'Shows the player list to the right of the radar when the window is wide enough.',
    settingRadarKeepAwake: 'Stops the screen from sleeping while the radar page is open. Uses more battery on phones.',
    settingRadarResourceCount: 'How much is left to gather or catch, going by the game data. Your bonuses are not counted.',
    settingRadarResourceDistance: 'In meters: green under 30, yellow from 30 to 59, orange from 60. Hidden when you are within 6 m.',
    settingRadarResourceTierBadges: 'Colored squares with the tier instead of pictures, one color per resource. Living creatures have a gold border.',
    settingRouteAvoidEnemies: 'The line goes around camps and mobs that attack on sight. With no way around, that part is red.',
    settingRouteAvoidRed: 'Crosses as few as possible. On foot from a royal city, Caerleon takes at least three.',
    settingRouteAvoidBlack: 'Same rule as red zones.',
    settingRouteCityPortals: "The portal in the Conquerors' Hall of each royal city, or the free journey to its Portal Town.",
    settingRouteFastTravel: 'Journeys of the Travel Planner between cities. They cost silver, more with a full bag.',
    settingRouteSafePortals: 'From a Portal Town to a random zone of the Outlands, when that is better on average. They cost silver, more with a full bag.',
    settingPlayersDetect: 'Lists the players around you. When it is off, you get no list, no count and no alerts.',
    settingPlayersShowTotalIp: 'Average item power of the gear the player wears.',
    settingPlayersHostile: 'Players flagged hostile, which means everyone in black zones. You still get alerts for them when this is off.',
    settingAlertFlash: 'Flashes when a threat shows up: a hostile player or an enemy faction in yellow and red zones, anyone in black zones. Ignored names never count.',
    settingAlertSound: 'Played on the radar PC, for the same threats as the screen flash.',
    settingResourcesFishingBiteSound: 'Played on the radar PC when a fish bites.',
    settingAlertBorder: 'A red border pulses around the radar for as long as a threat is in range. Same threats as the screen flash.',
    settingAlertSoundCooldown: 'Shortest time between two sounds. At zero, every alert plays one.',
    settingEnemiesChampion: 'Also covers the solo mobs of random dungeons.',
    settingEnemiesMinHealthFilter: 'Goes by max HP, for unidentified mobs too. Drones, named bosses and living resources always stay.',
    settingMistsWisps: 'Catch one and it opens an entrance to the Mists.',
    settingMistsWispCages: 'Each type has its own picture: Morgana, Undead or Heretic.',
    settingDungeonsLairSolo: 'Boss lair opened with a Lair Map, in a monster camp.',
    settingDungeonsLairGroup: 'Boss lair opened with a Lair Map, in a monster camp.',
    settingChestsHiddenTreasures: 'Chests you break open: Hidden Treasures, camp and dungeon chests, urns and seasonal chests.',
    settingChestsDragons: 'Dragon portals and the open world Fire Dragon.',
    settingChestsCrates: 'Piles the game announces in the zone.',
    settingChestsPowerCores: 'Hideout and wisp power cores.',
    settingResourcesFishingOdds: 'At the bottom of the radar while you fish: what can bite, then what is on the hook.',
    settingResourcesFishingBiteWaves: 'Water rises around the radar when a fish bites. You have 3 seconds to pull.',
    settingEnemiesWorldBossCrystal: 'Crystal Spider, Crystal Cobra and Crystal Beetle.',
    settingEnemiesWorldBossKeeper: 'Earthmother, Seer and the event Keeper bosses.',
    settingEnemiesWorldBossMorgana: 'Demon Prince and Knight.',
    settingEnemiesWorldBossUndead: 'General and Harvester.',
    settingDebugEnemiesUnidentified: 'Mobs the radar does not know, usually new ones after a game update. The type filters do not apply to them.',
    settingDebugResourcesTypeId: 'Internal type ID, written on static and living resources.',
    settingDebugResourcesDbName: 'Name the radar finds for that ID. Use it to check that its data still matches the game.',
    settingDebugWsCoalescing: 'Between two frames, keeps only the last move, health and regen update of each entity.',
    settingDebugBackendLogs: 'Writes one line per game event to logs/sessions/.',
    settingDebugPcapRecording: 'Records the game traffic (UDP 5056) to logs/captures/, one file per interface.',
    settingLogToServer: 'Writes what passes the level and the areas to logs/debug/ on the radar PC. Errors also go to logs/errors/.',
    settingLogLevel: 'Lowest level that is kept, nothing with OFF. DEBUG and INFO also need their area ticked below.',
};

const NO_TOOLTIP = ['settingPlayersShowEquipment', 'settingPlayersShowSpells', 'settingPlayersShowGuild', 'settingPlayersShowMounted',
    'settingPlayersShowHealthBars',
    'settingEnemiesNormal', 'settingEnemiesMiniBoss',
    'settingEnemiesBoss', 'settingEnemiesAvalonianDrones', 'settingEnemiesMistsFairyDragon', 'settingEnemiesMistsVeilWeaver',
    'settingEnemiesMistsGriffin', 'settingResourcesFishingSingle', 'settingResourcesFishingShoal',
    'settingResourcesFishingChest', 'settingResourcesFishingShark', 'settingChestsGreen', 'settingChestsBlue', 'settingChestsPurple',
    'settingChestsYellow', 'settingMistsSolo', 'settingMistsDuo',
    'settingMistsKnightfallAbbey', 'settingDungeonsSolo', 'settingDungeonsGroup', 'settingLogToConsole', 'settingDebugPlayersIds',
    ...SETTINGS.filter(entry => /^setting(LogCategory|AlertFaction)/.test(entry.key)).map(entry => entry.key)];

function loadPages() {
    const pages = pageNames().map(name => ({name, root: mountPage(name)}));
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
    test('every label element shows the registry label', () => {
        const drift = all('[data-setting-label]').flatMap(({page, el}) => {
            const {settingLabel: key} = el.dataset;
            const label = registryEntry(key)?.label;
            return label && normalized(el) === label ? [] : [`${page}: ${key} "${normalized(el)}" vs "${label}"`];
        });
        expect(drift).toEqual([]);
    });

    test('every bound control outside a matrix has its label on the same page', () => {
        const missing = controls.filter(({page, el}) => registryEntry(el.dataset.setting)?.shape !== 'matrix'
            && el.getAttribute('aria-label') !== registryEntry(el.dataset.setting)?.label
            && !all(`[data-setting-label="${el.dataset.setting}"]`).some(label => label.page === page))
            .map(({page, el}) => `${page}: ${el.dataset.setting}`);
        expect(missing).toEqual([]);
    });

    test('@verified 2026-12-26: every tooltip is built from an info mark, none is written by hand', () => {
        const tooltips = all('.tooltip[data-tip]');
        expect(tooltips.length).toBeGreaterThan(30);
        expect(tooltips.filter(({el}) => !el.hasAttribute('data-info')).map(({page, el}) => `${page}: ${el.dataset.tip}`)).toEqual([]);
    });

    test('@verified 2026-12-26: every bound input or select is named by the label of its setting, a control without a key by its own text', () => {
        const drift = pages.flatMap(({name, root}) => [...root.querySelectorAll('input, select')]
            .filter(el => el.closest('[data-setting]') && !el.closest('[data-matrix]')).filter(el => {
                const key = el.dataset.setting;
                const label = root.querySelector(`[id="${el.getAttribute('aria-labelledby')}"]`);
                return key ? label?.dataset.settingLabel !== key || !normalized(label) : !el.getAttribute('aria-label')?.trim();
            }).map(el => `${name}: ${el.dataset.setting ?? el.outerHTML.slice(0, 60)}`));
        expect(drift).toEqual([]);
    });

    test('@verified 2026-12-26: every icon named by a page or a script exists in the shipped icon set', () => {
        const shipped = readFileSync(join(ROOT, 'web/scripts/vendors/lucide.min.js'), 'utf8');
        const named = new Set(pages.flatMap(({root}) => [...root.querySelectorAll('[data-lucide]')].map(el => el.dataset.lucide)).filter(name => !name.includes('{{')));
        const constant = name => name.replace(/(^|-)([a-z0-9])/g, (_, dash, letter) => letter.toUpperCase());
        expect(named.size).toBeGreaterThan(20);
        expect([...named].filter(name => !new RegExp(`\\ba\\.${constant(name)}=`).test(shipped))).toEqual([]);
    });

    test('ids are unique on every page', () => {
        const dupes = pages.flatMap(({name, root}) => {
            const ids = [...root.querySelectorAll('[id]')].map(el => el.id);
            return ids.filter((id, index) => ids.indexOf(id) !== index).map(id => `${name}: ${id}`);
        });
        expect(dupes).toEqual([]);
    });

    test('every bound control with a registry tooltip shows it on the same page', () => {
        const tips = new Set(all('[data-info]').map(({page, el}) => `${page}: ${el.dataset.tip}`));
        const missing = controls.filter(({page, el}) => registryEntry(el.dataset.setting)?.tooltip && !tips.has(`${page}: ${registryEntry(el.dataset.setting).tooltip}`))
            .map(({page, el}) => `${page}: ${el.dataset.setting}`);
        expect(missing).toEqual([]);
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
        expect(banner).toContain('Backend errors are always saved in logs/errors/, browser errors only while Save browser logs is on.');
        expect(template).not.toContain('Errors are always saved on the backend side');
    });

    // @verified 2026-10-10: the Export hint lists registry settings, UI state and backend logging values, without the ignore list.
    test('the Export hint lists the registry settings, UI state and backend logging values, without the ignore list', () => {
        expect(normalized(root.querySelector('#downloadLogsBtn').nextElementSibling))
            .toBe('Downloads a JSON file with your settings, open sections, backend log options and browser details. Your ignore list is not in it.');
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
        expect(all(`[data-row="${key}"] [data-info]`)).toEqual([]);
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

describe('checkbox animation', () => {
    test('@verified 2026-12-27: only the boxes one can see are animated, not the wide one that folds a section', () => {
        const css = readFileSync(join(ROOT, 'web/styles/app.css'), 'utf8');
        const [, selector] = css.match(/^([^\s{}][^{}]*)\{ animation: checkmark/m);
        const root = mountPage('players');
        root.querySelectorAll('input[type="checkbox"]').forEach(box => box.setAttribute('checked', ''));

        const animated = [...root.querySelectorAll(selector.trim())];

        expect(animated.length).toBeGreaterThan(5);
        expect(animated.filter(box => box.matches('.collapse > input'))).toEqual([]);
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
