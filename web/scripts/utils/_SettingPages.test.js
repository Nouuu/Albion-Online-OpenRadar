// synthetic: the pages built from setting rows, read from their templates.
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, test} from 'vitest';
import {layoutOf, mountPage, pageNames, templateOf, textOf} from '../__fixtures__/pageMarkup.js';
import {applyPreset} from './SettingControls.js';
import {FAMILIES, RESOURCE_TABS, SETTINGS, registryEntry} from './SettingsRegistry.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../');

const sources = (dir, extension) => readdirSync(join(ROOT, dir), {recursive: true}).map(file => `${dir}/${file.replaceAll('\\', '/')}`)
    .filter(file => file.endsWith(extension) && !/\/(_|vendors)/.test(file)).map(file => [file, readFileSync(join(ROOT, file), 'utf8')]);
const TEMPLATES = sources('internal/templates', '.gohtml');
const SCRIPTS = sources('web/scripts', '.js');
const CSS = readFileSync(join(ROOT, 'web/styles/input.css'), 'utf8');

const levels = prefix => [0, 1, 2, 3, 4].map(level => `${prefix}Enchant${level}`);

// One line per section: its name, then its groups of rows. A group title comes first when it has one.
const PAGES = {
    enemies: {
        title: 'Enemies',
        presets: true,
        sections: [
            ['Mobs', ['settingEnemiesNormal', 'settingEnemiesChampion', 'settingEnemiesMiniBoss', 'settingEnemiesBoss', 'settingEnemiesAvalonianDrones']],
            ['Named bosses',
                ['Open world', 'settingEnemiesWorldBossCrystal', 'settingEnemiesWorldBossKeeper', 'settingEnemiesWorldBossMorgana', 'settingEnemiesWorldBossUndead'],
                ['Mists', 'settingEnemiesMistsFairyDragon', 'settingEnemiesMistsVeilWeaver', 'settingEnemiesMistsGriffin']],
            ['Health', ['settingEnemiesShowHealthBars', 'settingEnemiesMinHealthFilter']],
        ],
    },
    ignorelist: {title: 'Ignore list', sections: [['Ignored names']]},
    settings: {
        title: 'Settings',
        sections: [
            ['Network'],
            ['Logs', ['settingLogLevel'],
                ['Where logs go', 'settingLogToConsole', 'settingLogToServer', 'settingDebugBackendLogs', 'settingDebugPcapRecording'],
                ['Areas kept in DEBUG and INFO', ...['System', 'Network', 'Map', 'Players', 'Mobs', 'Resources', 'Dungeons', 'Fishing'].map(area => `settingLogCategory${area}`)]],
            ['Debug Advanced',
                ['Enemies', 'settingDebugEnemiesUnidentified', 'settingDebugEnemiesTypeId', 'settingDebugEnemiesTier', 'settingDebugEnemiesName', 'settingDebugEnemiesCategoryBadge'],
                ['Resources', 'settingDebugResourcesTypeId', 'settingDebugResourcesDbName'],
                ['Players, Mists, traffic', 'settingDebugPlayersIds', 'settingDebugMistsWispIds', 'settingDebugWsCoalescing']],
            ['Danger zone'],
        ],
    },
    players: {
        title: 'Players',
        sections: [
            ['Detection', ['settingPlayersDetect'], ['Listed players', 'settingPlayersHostile', 'settingPlayersFaction', 'settingPlayersPassive'], ['settingPlayersMaxDisplayed']],
            ['Player cards', ['settingPlayersShowEquipment', 'settingPlayersShowSpells', 'settingPlayersShowGuild', 'settingPlayersShowTotalIp',
                'settingPlayersShowMounted', 'settingPlayersShowHealthBars']],
            ['Alerts',
                ['Enemy factions, for yellow and red zones', 'settingAlertFactionMartlock', 'settingAlertFactionLymhurst', 'settingAlertFactionBridgewatch',
                    'settingAlertFactionFortSterling', 'settingAlertFactionThetford', 'settingAlertFactionCaerleon'],
                ['Screen', 'settingAlertFlash', 'settingAlertBorder'],
                ['Sound', 'settingAlertSound', 'settingAlertSoundFile', 'settingAlertSoundVolume', 'settingAlertSoundCooldown']],
        ],
    },
    resources: {
        title: 'Resources',
        sections: [
            ['Health', ['settingResourcesShowHealthBars']],
        ],
    },
    chests: {
        title: 'Chests Experimental',
        presets: true,
        sections: [
            ['Loot chests by rarity', ['settingChestsGreen', 'settingChestsBlue', 'settingChestsPurple', 'settingChestsYellow']],
            ['Treasures', ['settingChestsHiddenTreasures', 'settingChestsDragons', 'settingChestsCrates', 'settingChestsPowerCores']],
        ],
    },
    dungeons: {
        title: 'Dungeons & Mists',
        presets: true,
        sections: [
            ['Dungeon entrances',
                ['Show', 'settingDungeonsSolo', 'settingDungeonsGroup', 'settingDungeonsCorrupted', 'settingDungeonsHellgate',
                    'settingDungeonsLairSolo', 'settingDungeonsLairGroup'],
                ['Enchantment, for solo and group dungeons', ...levels('settingDungeons')]],
            ['Mists',
                ['Show', 'settingMistsWisps', 'settingMistsWispCages', 'settingMistsKnightfallAbbey'],
                ['Group size, for wisps and entrances', 'settingMistsSolo', 'settingMistsDuo'],
                ['Enchantment, for wisps and entrances', ...levels('settingMists')]],
        ],
    },
};

function outline(section) {
    const groups = [];
    let title = [];
    for (const child of section.lastElementChild.querySelectorAll('h3, .setting-list, [class^="setting-grid"]')) {
        const keys = [...child.querySelectorAll('[data-row]')].map(row => row.dataset.row);
        if (child.matches('h3')) title = [textOf(child)];
        else if (keys.length) {
            groups.push([...title, ...keys]);
            title = [];
        }
    }
    return [[...section.querySelector('h2').children].map(textOf).filter(Boolean).join(' '), ...groups];
}

describe.each(Object.keys(PAGES))('%s page', name => {
    const root = mountPage(name);
    const page = PAGES[name];
    const sections = [...root.querySelectorAll('.setting-page > section')];

    test('@verified 2026-12-26: has its title, a line on what it holds, and its presets', () => {
        const head = root.querySelector('.setting-page > header.page-head');
        expect(textOf(head.querySelector('h1'))).toBe(page.title);
        expect(textOf(head.querySelector('h1 + p')).length).toBeGreaterThan(10);
        expect(head.querySelector('[data-presets]') !== null).toBe(page.presets === true);
    });

    test.runIf(page.presets)('@verified 2026-12-26: All and Clear write exactly the filters of the page', () => {
        const rows = [...root.querySelectorAll('[data-row]')].map(row => row.dataset.row).filter(key => registryEntry(key).filter);
        const written = [];
        applyPreset(root, 'all', {setBool: key => written.push(key)});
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
        const template = templateOf(name).replace(/<h3>.*<\/h3>/g, '');
        expect(template).not.toMatch(/data-setting="|data-setting-label=|data-tip=|\bmin="|\bmax="/);
        const labels = [...root.querySelectorAll('[data-setting-label]')].map(el => registryEntry(el.dataset.settingLabel).label).filter(label => label.length > 6);
        expect(labels.filter(label => template.includes(`>${label}<`))).toEqual([]);
    });
});

describe('spacing and text scale', () => {
    const SPACING = /^-?(?:[mp][xytrblse]?|gap-[xy]|gap(?!-[xy]-)|space-[xy])-(?!s(?:3|5|8|13|21|34|55)$|0$|auto$|px$)/;
    const TEXT = /^text-(?:xs|sm|base|lg|\d?xl|\[\d.*)$/;
    const classesOf = source => [...source.matchAll(/class(?:Name)?\s*=\s*["'`]([^"'`]*)["'`]/g)].flatMap(([, list]) => list.split(/\s+/))
        .map(name => name.replace(/^(?:[^[\]:]+:|\[[^\]]*]:)+/, ''));

    const markup = [...TEMPLATES, ...SCRIPTS].map(([file, source]) => [file, classesOf(source)]).filter(([, classes]) => classes.length);

    test.each(markup)('@verified 2026-12-26: %s uses the named steps only', (_, classes) => {
        expect(classes.filter(className => SPACING.test(className) || TEXT.test(className))).toEqual([]);
    });

    test('@verified 2026-12-26: no script assembles a color class from pieces: the style build only keeps names it reads whole', () => {
        const pieced = SCRIPTS.flatMap(([file, source]) => source.match(/\b(?:bg|text|border|btn|badge|status)-\$\{[^}]*}/g)?.map(found => `${file}: ${found}`) ?? []);
        expect(pieced).toEqual([]);
    });

    test('@verified 2026-12-26: the menu, the header, the player cards and the messages are held to the scale too', () => {
        const files = markup.map(([file]) => file.split('/').at(-1));
        expect(files).toEqual(expect.arrayContaining(['sidebar.gohtml', 'header.gohtml', 'base.gohtml', 'radar.gohtml', 'PlayerListRenderer.js', 'Toast.js']));
    });

    test('@verified 2026-12-26: the setting styles use the named steps only', () => {
        const classes = [...CSS.split('@layer utilities {')[1].matchAll(/@apply ([^;]+);/g)].flatMap(([, list]) => list.split(/\s+/));
        expect(classes.length).toBeGreaterThan(50);
        expect(classes.filter(className => SPACING.test(className) || TEXT.test(className))).toEqual([]);
    });

    test('@verified 2026-12-26: the theme holds the seven spacing steps and the four text sizes, in rem', () => {
        const steps = [...CSS.matchAll(/--spacing-s(\d+): ([\d.]+)rem;/g)].map(([, name, rem]) => [Number(name), rem * 16]);
        expect(steps).toEqual([3, 5, 8, 13, 21, 34, 55].map(px => [px, px]));
        const sizes = [...CSS.matchAll(/--text-(\w+): ([\d.]+)rem;/g)].map(([, name, rem]) => [name, rem * 16]);
        expect(sizes).toEqual([['note', 13], ['body', 16], ['section', 21], ['page', 34]]);
    });
});

describe('every page', () => {
    test('@verified 2026-12-26: is held to the outline of this file: the radar panel has its own, further down', () => {
        expect([...Object.keys(PAGES), 'radar'].sort()).toEqual(pageNames().sort());
    });

    test('@verified 2026-12-26: a group holds filters only or switches only, so its boxes look alike', () => {
        const mixed = pageNames().flatMap(name => [...mountPage(name).querySelectorAll('.setting-list, [class^="setting-grid"]')]
            .map(group => [...group.querySelectorAll('[data-row]')].map(row => registryEntry(row.dataset.row)).filter(({type}) => type === 'bool'))
            .filter(rows => new Set(rows.map(({filter}) => filter)).size > 1).map(rows => rows.map(({key}) => key)));
        expect(mixed).toEqual([]);
    });

    test('@verified 2026-12-26: every setting is read by some code, a switch that changes nothing is a lie', () => {
        const code = SCRIPTS.filter(([file]) => !/Setting(sRegistry|Legends)\.js$/.test(file)).map(([, source]) => source).join('\n');
        const unread = SETTINGS.filter(({key, scope}) => scope === 'setting' && !new RegExp(`['"\`]${key.replace(/\d$/, '')}['"\`$]`).test(code)).map(({key}) => key);
        expect(unread).toEqual([]);
    });
});

describe('one layout for the rows', () => {
    test.each(pageNames())('@verified 2026-12-26: on the %s page, settings of one group sit in a grid, a list is for a row on its own', name => {
        const groups = [...mountPage(name).querySelectorAll('.setting-list, [class^="setting-grid"]')]
            .map(group => [group.classList[0], [...group.querySelectorAll('[data-row]')].map(row => row.dataset.row)]).filter(([, rows]) => rows.length);
        expect(groups.filter(([layout, rows]) => (layout === 'setting-list') !== (rows.length === 1))).toEqual([]);
    });
});

describe('one size for buttons and fields', () => {
    test('@verified 2026-12-26: every button that shows a word, on a page, in the header or in a script, is the small one', () => {
        const sizes = [...TEMPLATES, ...SCRIPTS]
            .flatMap(([file, source]) => [...source.matchAll(/class="(btn [^"]*)"/g)].map(([, classes]) => [file, classes.split(' ')]))
            .filter(([, classes]) => !classes.includes('btn-square'));
        expect(sizes.length).toBeGreaterThan(8);
        expect(sizes.filter(([, classes]) => !classes.includes('btn-sm') || !classes.includes('text-note'))).toEqual([]);
    });

    test.each(pageNames())('@verified 2026-12-26: every field and list of the %s page is the small one', name => {
        const fields = [...mountPage(name).querySelectorAll('.input, .select')].filter(el => !el.matches('.input-sm, .select-sm')).map(el => el.outerHTML.slice(0, 80));
        expect(fields).toEqual([]);
    });
});

describe('one primary color', () => {
    test.each(pageNames())('@verified 2026-12-26: the %s page has one primary button at most', name => {
        expect(mountPage(name).querySelectorAll('.btn-primary').length).toBeLessThanOrEqual(1);
    });

    test('@verified 2026-12-26: the header buttons are plain, picture in picture turns primary only while it is on', () => {
        const header = layoutOf('header');
        expect([...header.matchAll(/<button id="(\w+)" class="([^"]*)"/g)].map(([, id, classes]) => [id, classes.includes('btn-primary')]))
            .toEqual([['pipToggleBtn', false], ['fullscreenToggleBtn', false]]);
        expect(header).toContain("pipBtn.classList.toggle('btn-primary', isActive)");
    });
});

describe('radar settings panel', () => {
    const root = mountPage('radar');
    const panel = root.querySelector('#radarSettingsPanel');

    test('@verified 2026-12-26: holds View, Map and Resources on the map, under the canvas and inside its card', () => {
        expect(outline(panel)).toEqual(['Radar settings',
            ['View', 'settingRadarZoom', 'settingRadarIconSize', 'settingRadarSize', 'settingRadarFitToScreen', 'settingRadarPlayersBeside', 'settingRadarKeepAwake'],
            ['Map', 'settingRadarMapBackground', 'settingRadarHudZoneInfo', 'settingRadarHudStats', 'settingRadarTrace'],
            ['Resources on the map', 'settingRadarResourceCount', 'settingRadarResourceDistance', 'settingRadarResourceTierBadges']]);
        expect(panel.previousElementSibling.id).toBe('routePanel');
        expect(panel.querySelector('input').dataset.setting).toBe('settingUiRadarSettingsOpen');
    });

    test('synthetic: the Route sits between the canvas and the radar settings, its destination and Stop in the head, its field, its zones, what it avoids and its shortcuts inside', () => {
        const route = root.querySelector('#routePanel');
        expect(outline(route)).toEqual(['Route Stop', ['Avoid', 'settingRouteAvoidEnemies', 'settingRouteAvoidRed', 'settingRouteAvoidBlack'], ['Shortcuts', 'settingRouteCityPortals', 'settingRouteFastTravel', 'settingRouteSafePortals']]);
        expect(route.previousElementSibling.id).toBe('canvasContainer');
        const [, , destination, stop, warnings] = route.querySelector('h2').children;
        expect([destination.hidden, stop.hidden, textOf(stop), warnings.dataset.head, warnings.childNodes.length]).toEqual([true, true, 'Stop', 'below', 0]);
        const [search, zones] = route.querySelector('.collapse-content').children;
        expect([search.dataset.setting, search.querySelector('input').type, zones.tagName]).toEqual(['settingRouteDestination', 'search', 'OL']);
    });

    test('@verified 2026-12-26: only the row that keeps the screen awake hides with a mouse', () => {
        const hidden = [...root.querySelectorAll('[data-row]')].filter(row => row.classList.contains('pointer-fine:hidden')).map(row => row.dataset.row);
        expect(hidden).toEqual(['settingRadarKeepAwake']);
    });

    test('@verified 2026-12-26: two player cards share a row: the grid takes off the same gap as the one it draws', () => {
        const rule = root.querySelector('style').textContent.match(/\[data-sections="1"] \.player-cards \{([^}]*)}/)[1];
        expect(rule).toContain('calc((100% - var(--spacing-s13)) / 2)');
        const lists = [...root.querySelectorAll('.player-cards')];
        expect(lists.map(list => list.classList.contains('gap-s13'))).toEqual([true, true, true]);
    });

    test('@verified 2026-12-26: the counters and the lists give each player type the same name', () => {
        const names = ['Hostile', 'Faction', 'Passive'];
        expect([...root.querySelectorAll('#playerStats .stat-title')].map(textOf)).toEqual(names);
        expect(names.map(name => textOf(root.querySelector(`#players${name} span`)))).toEqual(names);
    });

    test('@verified 2026-12-26: the player list keeps its own Detect players switch', () => {
        expect(root.querySelector('#playersSection [data-row="settingPlayersDetect"] input')).not.toBeNull();
    });
});

describe('resources page details', () => {
    const root = mountPage('resources');

    test('@verified 2026-12-26: each family tab opens its static and its living card, which do not fold', () => {
        const panels = FAMILIES.map(family => root.querySelector(`[data-panel="${family}"]`));
        expect(panels.map(panel => [...panel.children].map(card => card.dataset.matrix)))
            .toEqual(FAMILIES.map(family => [`settingResourcesStatic${family}`, `settingResourcesLiving${family}`]));
        expect(panels.flatMap(panel => [...panel.querySelectorAll('.collapse')])).toEqual([]);
    });

    test('@verified 2026-12-27: each tab has its panel, in the same order', () => {
        const names = attribute => [...root.querySelectorAll(`[data-${attribute}]`)].map(el => el.dataset[attribute]);
        expect([names('tab'), names('panel')]).toEqual([RESOURCE_TABS, RESOURCE_TABS]);
    });

    test('@verified 2026-12-27: the Fishing tab opens the pools and the minigame', () => {
        const cards = [...root.querySelector('[data-panel="Fishing"]').children];
        expect(cards.map(outline)).toEqual([
            ['Pools', ['settingResourcesFishingSingle', 'settingResourcesFishingShoal', 'settingResourcesFishingChest', 'settingResourcesFishingShark']],
            ['Fishing minigame',
                ['Screen', 'settingResourcesFishingOdds', 'settingResourcesFishingBiteWaves'],
                ['Bite sound', 'settingResourcesFishingBiteSound', 'settingResourcesFishingBiteSoundFile', 'settingResourcesFishingBiteSoundVolume']],
        ]);
        expect(cards.map(card => card.querySelector('input').dataset.setting)).toEqual(['settingUiResourcesPoolsOpen', 'settingUiResourcesMinigameOpen']);
    });
});

describe('ignore list page details', () => {
    const root = mountPage('ignorelist');

    test('@verified 2026-12-26: one card holds the field, then the names', () => {
        const card = root.querySelector('section[data-setting="settingIgnoreList"]');
        expect(card.classList.contains('collapse')).toBe(false);
        expect(card.querySelector('[data-ignore-input]').compareDocumentPosition(card.querySelector('[data-ignore-items]'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        expect(card.querySelector('h2 > [data-ignore-count]')).not.toBeNull();
    });
});

describe('settings page details', () => {
    const REASON = 'Only the PC running the radar can change this.';
    const PC_ONLY = ['settingDebugBackendLogs', 'settingDebugPcapRecording'];

    test.each([['the radar PC', true], ['a device of the network', false]])('@verified 2026-12-26: on %s, what only the radar PC may change is locked accordingly', (_, host) => {
        const root = mountPage('settings', {host});
        for (const key of PC_ONLY) {
            const row = root.querySelector(`[data-row="${key}"]`);
            expect([row.querySelector('input').disabled, textOf(row).includes(REASON)], key).toEqual([!host, !host]);
        }
        const locked = [...root.querySelectorAll('[data-row] input:disabled')].map(el => el.dataset.setting);
        expect(locked).toEqual(host ? [] : PC_ONLY);
        expect(root.querySelector('#network-section').hasAttribute('data-locked')).toBe(!host);
    });

    test('@verified 2026-12-26: the eight log areas share one info icon, on their title', () => {
        const root = mountPage('settings');
        const title = [...root.querySelectorAll('h3')].find(h3 => textOf(h3) === 'Areas kept in DEBUG and INFO');
        expect(title.querySelector('[data-info]').dataset.tip).toBe('Only the ticked areas log DEBUG and INFO. WARN and above are not filtered.');
        expect(title.nextElementSibling.querySelectorAll('[data-info]')).toHaveLength(0);
    });
});

describe('players page details', () => {
    const root = mountPage('players');

    test('@verified 2026-12-26: says why players are not on the map, with a link that opens apart', () => {
        const note = root.querySelector('.setting-callout');
        expect(textOf(note)).toMatch(/^Why can't I see players on the radar\? The game says who is around you, not where they are\./);
        const link = note.querySelector('a');
        expect([textOf(link), link.target, link.rel]).toEqual(['Learn more', '_blank', 'noopener noreferrer']);
    });
});

describe('chests page details', () => {
    const root = mountPage('chests');
    const [loot, treasures] = [...root.querySelectorAll('.setting-page > section')].map(section => section.lastElementChild);

    test('@verified 2026-12-26: the title says what Experimental means', () => {
        expect(root.querySelector('h1 [data-info]').dataset.tip).toBe('Chest detection is still being worked on. Some chests may look wrong or not show at all.');
    });

    test('@verified 2026-12-26: the loot chests end with the picture of an unknown chest and when it shows', () => {
        const note = loot.lastElementChild;
        expect(note.firstElementChild.dataset.legend).toBe('unknownChest');
        expect(textOf(note)).toBe('Rarity not known yet. These show as soon as one color is on.');
    });

    test('@verified 2026-12-26: the treasures end with what the edge of the radar shows', () => {
        expect(textOf(treasures.lastElementChild)).toBe('While they are far, the treasures the zone announces sit on the edge of the radar, with an arrow, their distance and the time left.');
    });
});
