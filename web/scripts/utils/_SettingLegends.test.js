// synthetic: legends compared with the shipped game data, the files on disk and what the drawings paint.
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {defaultZonesDatabase, installRealDatabasesOnWindow, loadRealZonesDatabase, newMobParams, readJSON} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {LEGENDS, legendHtml} from './SettingLegends.js';
import {FAMILIES, SETTINGS} from './SettingsRegistry.js';
import settingsSync from './SettingsSync.js';
import {DrawingUtils} from './DrawingUtils.js';
import {ChestsDrawing} from '../drawings/ChestsDrawing.js';
import {DungeonsDrawing} from '../drawings/DungeonsDrawing.js';
import {FishingDrawing} from '../drawings/FishingDrawing.js';
import {MistsDungeonDrawing} from '../drawings/MistsDungeonDrawing.js';
import {MistsWispDrawing} from '../drawings/MistsWispDrawing.js';
import {MobsDrawing} from '../drawings/MobsDrawing.js';
import {WispCageDrawing} from '../drawings/WispCageDrawing.js';
import {DungeonsHandler} from '../handlers/DungeonsHandler.js';
import {FishingHandler} from '../handlers/FishingHandler.js';
import {MistsDungeonHandler} from '../handlers/MistsDungeonHandler.js';
import {MobsHandler} from '../handlers/MobsHandler.js';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IMAGES = join(WEB, 'images', 'Resources');
const images = key => LEGENDS[key].map(mark => mark.image).filter(Boolean).sort();
const ENCHANTS = [0, 1, 2, 3, 4];
const at = {hX: 0, hY: 0};

describe('legend marks', () => {
    test('@verified 2026-12-26: a settings page loads its legends without the handlers and drawings of the radar', () => {
        const loaded = new Set();
        const load = file => {
            if (loaded.has(file)) return;
            loaded.add(file);
            for (const [, path] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b[^;]*?from ['"](\.[^'"]+)['"]/gm)) load(join(dirname(file), path));
        };
        load(join(WEB, 'scripts', 'utils', 'SettingControls.js'));
        expect(loaded.size).toBeGreaterThan(5);
        expect([...loaded].filter(file => /[\\/](handlers|drawings)[\\/]/.test(file))).toEqual([]);
    });

    test('@verified 2026-12-26: every filter except the log areas has a legend, and every legend belongs to a setting or a note', () => {
        const keys = new Set(SETTINGS.map(entry => entry.key));
        expect(SETTINGS.filter(entry => entry.filter && !entry.key.startsWith('settingLogCategory') && !LEGENDS[entry.key]).map(entry => entry.key)).toEqual([]);
        expect(Object.keys(LEGENDS).filter(key => !keys.has(key))).toEqual(['unknownChest',
            ...FAMILIES.flatMap(family => [`rich${family}`, `area${family}`])]);
    });

    test('@verified 2026-12-26: every picture of a legend is on disk', () => {
        const missing = Object.values(LEGENDS).flat().filter(mark => mark.image && !existsSync(join(IMAGES, `${mark.image}.webp`)));
        expect(missing).toEqual([]);
    });

    test('@verified 2026-12-26: a picture of a legend has an empty text, so a missing file leaves no broken frame', () => {
        const host = document.createElement('div');
        host.innerHTML = legendHtml([{image: 'green'}, {color: '#00FF00'}]);
        expect(host.querySelector('img').getAttribute('alt')).toBe('');
        expect(host.querySelector('img').getAttribute('src')).toBe('/images/Resources/green.webp');
        expect(host.querySelectorAll('img, i')).toHaveLength(2);
    });
});

describe('legends against the drawings', () => {
    let painted;
    let dots;
    let on;

    beforeEach(() => {
        installRealDatabasesOnWindow();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        painted = [];
        dots = [];
        on = null;
        vi.restoreAllMocks();
        vi.spyOn(DrawingUtils.prototype, 'DrawCustomImage').mockImplementation((ctx, x, y, image) => painted.push(image));
        vi.spyOn(DrawingUtils.prototype, 'drawFilledCircle').mockImplementation((ctx, x, y, radius, color) => dots.push(color));
        for (const method of ['drawTextItems', 'drawHealthBar']) vi.spyOn(DrawingUtils.prototype, method).mockImplementation(() => {});
        vi.spyOn(settingsSync, 'getBool').mockImplementation(key => on === null ? !['settingEnemiesMinHealthFilter'].includes(key) && !key.startsWith('settingDebug') : on.includes(key));
    });

    function paint(draw) {
        painted = [];
        draw();
        return [...new Set(painted)].sort();
    }

    function paintMobs(...names) {
        const handler = new MobsHandler();
        names.forEach((name, i) => handler.NewMobEvent(newMobParams(name, i + 1)));
        return paint(() => new MobsDrawing().invalidate(createRecordingContext(), handler.getMobList().map(mob => Object.assign(mob, at))));
    }

    test.each([
        'settingEnemiesWorldBossCrystal', 'settingEnemiesWorldBossKeeper', 'settingEnemiesWorldBossMorgana', 'settingEnemiesWorldBossUndead',
        'settingChestsHiddenTreasures', 'settingChestsPowerCores',
    ])('@verified 2026-12-26: %s shows every picture it lets through', key => {
        on = [key];
        const special = readJSON('mobs.min.json').filter(mob => mob.wb || mob.c === 'chest' || mob.u.includes('_POWERCRYSTAL_'));
        expect(images(key)).toEqual(paintMobs(...special.map(mob => mob.u)));
    });

    test('@verified 2026-12-26: Dragons, Smuggler crates and Power cores show every picture the zone list gives', () => {
        const listed = readJSON('treasures.min.json').map(type => type?.i).filter(Boolean);
        expect([...images('settingChestsDragons'), ...images('settingChestsCrates'), ...images('settingChestsPowerCores')].sort()).toEqual([...new Set(listed)].sort());
        expect(images('settingChestsCrates')).toEqual(['smuggler_crates']);
    });

    test.each([
        ['settingEnemiesNormal', 'T5_MOB_ROAMING_MORGANA_CROSSBOWMAN'],
        ['settingEnemiesChampion', 'T5_MOB_ROAMING_KEEPER_FANATIC_SPEAR_CHAMPION'],
        ['settingEnemiesMiniBoss', 'T5_MOB_RD_STATUE_SECOND_PLACE'],
        ['settingEnemiesBoss', 'T5_MOB_TR_KEEPER_WITCH_BOSS'],
        ['settingEnemiesAvalonianDrones', 'T6_MOB_ROAMING_AVALON_TREASURE_MINION_RARE'],
        ['settingEnemiesMistsFairyDragon', 'T8_MOB_MISTS_FAIRYDRAGON'],
        ['settingEnemiesMistsVeilWeaver', 'T8_MOB_MISTS_SPIDER'],
        ['settingEnemiesMistsGriffin', 'T8_MOB_MISTS_GRIFFIN'],
    ])('@verified 2026-12-26: %s shows what the radar paints for %s', (key, name) => {
        expect(LEGENDS[key]).toEqual([...paintMobs(name).map(image => ({image})), ...dots.map(color => ({color}))]);
    });

    test.each(['settingChestsGreen', 'settingChestsBlue', 'settingChestsPurple', 'settingChestsYellow'])('@verified 2026-12-26: %s shows the only chest it lets through', key => {
        on = [key];
        expect(images(key)).toEqual(paint(() => new ChestsDrawing().invalidate({}, [0, 1, 2, 3].map(rarity => ({...at, rarity})))));
    });

    test('@verified 2026-12-26: the note on unknown chests shows what the radar paints for them', () => {
        expect(images('unknownChest')).toEqual(paint(() => new ChestsDrawing().invalidate({}, [{...at, rarity: -1}])));
    });

    const paintEntrance = (name, enchant) => paint(() => {
        const handler = new DungeonsHandler();
        handler.addDungeon(1, 0, 0, name, enchant);
        new DungeonsDrawing().draw({}, handler.dungeonList);
    });
    const paintWisp = enchant => paint(() => new MistsWispDrawing().invalidate({}, [{...at, enchant, type: 0}]));

    test.each([
        ['settingDungeonsSolo', 'T5_PORTAL_ROYAL_SOLO'],
        ['settingDungeonsGroup', 'T5_MORGANA'],
        ['settingDungeonsCorrupted', 'CORRUPTED_SOLO_NONLETHAL'],
        ['settingDungeonsHellgate', 'HELLGATE_2V2_NON_LETHAL'],
        ['settingDungeonsLairSolo', 'T6_MORGANA_BOSSROOM_SOLO'],
        ['settingDungeonsLairGroup', 'T6_MORGANA_BOSSROOM_VETERAN'],
    ])('@verified 2026-12-26: %s shows the entrance of %s', (key, name) => {
        expect(images(key)).toEqual(paintEntrance(name, 0));
    });

    test('@verified 2026-12-26: Solo and Duo Mists show the wisp and the entrance it opens', () => {
        expect(images('settingMistsSolo')).toEqual([...paintWisp(0), ...paintEntrance('MISTS_SOLO_YELLOW', 0)].sort());
        expect(images('settingMistsDuo')).toEqual([...paintWisp(0), ...paintEntrance('MISTS_DUO_BLACK', 0)].sort());
        expect(images('settingMistsWisps')).toEqual(paintWisp(0));
    });

    test.each(ENCHANTS)('@verified 2026-12-26: the rows of enchantment %i show everything of that level', enchant => {
        expect(images(`settingDungeonsEnchant${enchant}`)).toEqual([...paintEntrance('T5_PORTAL_ROYAL_SOLO', enchant), ...paintEntrance('T5_MORGANA', enchant)].sort());
        expect(images(`settingMistsEnchant${enchant}`)).toEqual([...paintWisp(enchant), ...paintEntrance('MISTS_SOLO_YELLOW', enchant), ...paintEntrance('MISTS_DUO_BLACK', enchant)].sort());
    });

    describe('fishing spots of a T6 zone', () => {
        const T6_ZONE = '1203';
        const spots = ['Fish', 'OceanFish', 'Swarm', 'OceanSwarm', 'Chest', 'OceanShark'].map((name, i) => ({0: i + 1, 1: [0, 0], 2: 1, 3: 0, 4: `FishingNode${name}`}));

        beforeEach(() => {
            defaultZonesDatabase.zones = loadRealZonesDatabase().zones;
            window.currentMapId = T6_ZONE;
        });
        afterEach(() => { window.currentMapId = undefined; });

        function drawSpots() {
            const handler = new FishingHandler();
            spots.forEach(spot => handler.newFishEvent(spot));
            new FishingDrawing().draw(createRecordingContext(), handler.fishes);
        }

        test.each(['Single', 'Shoal', 'Chest', 'Shark'])('@verified 2026-12-26: %s shows every picture the radar paints for that kind, as many times', kind => {
            const key = `settingResourcesFishing${kind}`;
            on = ['settingResourcesFishing', key];
            drawSpots();
            const host = document.createElement('div');
            host.innerHTML = legendHtml(LEGENDS[key]);
            expect(painted.length).toBeGreaterThan(0);
            expect([...host.querySelectorAll('img')].map(img => img.getAttribute('src').match(/(\w+)\.webp$/)[1])).toEqual(painted);
        });

        test('@verified 2026-12-26: the two tiles of a shoal overlap in its sample as they do on the radar', () => {
            on = ['settingResourcesFishing', 'settingResourcesFishingShoal'];
            drawSpots();
            const [[, x1, y1, , , size], [, x2, y2]] = vi.mocked(DrawingUtils.prototype.DrawCustomImage).mock.calls;
            const tile = new DrawingUtils().getScaledSize(size);
            const [, rest, last] = readFileSync(join(WEB, 'styles', 'input.css'), 'utf8').match(/\.sample-shoal \{\s*@apply relative size-s34;\s*& img \{([^}]*)}\s*& img \+ img \{([^}]*)}/);
            expect([rest, last].map(rule => ['top-0', 'right-0', 'bottom-0', 'left-0'].filter(side => rule.includes(side)))).toEqual([['top-0', 'right-0'], ['bottom-0', 'left-0']]);
            expect([x1 > x2, y1 < y2]).toEqual([true, true]);
            expect(rest.match(/size-\[(\d+)px]/)[1] / 34).toBeCloseTo(tile / (tile + x1 - x2), 1);
        });

        test('@verified 2026-12-26: Rare fish chance shows the badge the radar puts on a fish', () => {
            on = ['settingResourcesFishing', 'settingResourcesFishingSingle', 'settingResourcesFishingRareChance'];
            const badge = vi.spyOn(DrawingUtils.prototype, 'drawResourceCountBadge').mockImplementation(() => {});
            drawSpots();
            const [, , , text, , ink] = badge.mock.calls[0];
            expect(LEGENDS.settingResourcesFishingRareChance).toEqual([{...LEGENDS.settingRadarResourceCount[0], text, ink}]);
            expect(legendHtml(LEGENDS.settingResourcesFishingRareChance)).toContain(`color: ${ink}`);
        });
    });

    test('@verified 2026-12-26: a rich deposit shows the halo of the radar around its picture, an area its own picture', () => {
        const stops = [];
        const ctx = {...createRecordingContext(), createRadialGradient: () => ({addColorStop: (at, color) => stops.push(color)})};
        new MobsDrawing().drawHalo(ctx, 0, 0);
        const sample = readFileSync(join(WEB, 'styles', 'input.css'), 'utf8').match(/\.sample-halo \{([^}]*)}/)[1];
        const [r, g, b] = stops[0].match(/\d+/g);
        expect(sample).toContain(`rgb(${r} ${g} ${b})`);
        expect(LEGENDS.richWood).toEqual([{image: 'log_6_1', sample: 'halo'}]);
        const areas = [...new Set(Object.values(window.zonesDatabase?.zones ?? readJSON('zones.json')).flatMap(zone => zone.areas ?? []).map(([name]) => `area_${name.toLowerCase()}`))];
        expect(FAMILIES.flatMap(family => images(`area${family}`)).sort()).toEqual(areas.sort());
    });

    test('@verified 2026-12-26: the samples of count, distance and tier badges have the colors the radar draws', () => {
        const drawing = new DrawingUtils();
        const fills = draw => {
            const colors = [];
            const ctx = Object.defineProperty({...createRecordingContext(), createLinearGradient: () => ({addColorStop: (at, color) => colors.push(color)})},
                'fillStyle', {set(color) { if (typeof color === 'string') colors.push(color); }, get: () => ''});
            draw(ctx);
            return colors[0];
        };
        const samples = key => LEGENDS[key].map(({color, text}) => [text, color]);
        expect(samples('settingRadarResourceCount')).toEqual([['5', fills(ctx => drawing.drawResourceCountBadge(ctx, 0, 0, 5))]]);
        expect(samples('settingRadarResourceDistance')).toEqual([['8m', fills(ctx => drawing.drawDistanceIndicator(ctx, 0, 0, 8 * 3))]]);
        expect(samples('settingRadarResourceTierBadges')).toEqual([['T6', fills(ctx => drawing.drawResourceBadge(ctx, 0, 0, 26, 'Ore', 6, 0, false))]]);
    });

    test('@verified 2026-12-26: Health bars of Players shows the bar of a healthy player card', () => {
        const card = readFileSync(join(WEB, 'scripts', 'core', 'PlayerListRenderer.js'), 'utf8').match(/pct > 60 \? 'bg-gradient-to-r ([^']+)'/)[1];
        const sample = readFileSync(join(WEB, 'styles', 'input.css'), 'utf8').match(/\.sample-card-health \{([\s\S]*?content-[\s\S]*?})/)[1];
        expect(sample).toContain(card);
        expect(LEGENDS.settingPlayersShowHealthBars).toEqual([{sample: 'card-health'}]);
    });

    test('@verified 2026-12-26: the health sample is filled like the bar of a healthy enemy', () => {
        vi.mocked(DrawingUtils.prototype.drawHealthBar).mockRestore();
        const stops = [];
        new MobsDrawing().drawHealthBar({...createRecordingContext(), createLinearGradient: () => ({addColorStop: (at, color) => stops.push(color)})}, 0, 0, 80, 100);
        const sample = readFileSync(join(WEB, 'styles', 'input.css'), 'utf8').match(/\.sample-health \{([^}]*)}/)[1];
        expect(stops).toHaveLength(2);
        for (const color of stops) expect(sample.toUpperCase()).toContain(color);
    });

    test('@verified 2026-12-26: cages, the abbey and fishing pools show what their drawing paints', () => {
        const cages = ['MOR', 'UNDEAD', 'HERETICS'].map(kind => ({...at, name: `SHARED_FILL_CAGE_WISP_${kind}_A`}));
        expect(images('settingMistsWispCages')).toEqual(paint(() => new WispCageDrawing().draw({}, cages)));

        const abbey = new MistsDungeonHandler();
        abbey.addPortal(1, 0, 0, 'MISTS_DUNGEON_SOLO_YELLOW');
        expect(images('settingMistsKnightfallAbbey')).toEqual(paint(() => new MistsDungeonDrawing().draw({}, abbey.portalList)));

        expect(images('settingResourcesFishing')).toEqual(paint(() => new FishingDrawing().draw(createRecordingContext(), [{...at, kind: 'Fish', sizeSpawned: 1}])));
    });
});
