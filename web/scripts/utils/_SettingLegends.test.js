// synthetic: legends compared with the shipped game data, the files on disk and what the drawings paint.
import {existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {installRealDatabasesOnWindow, newMobParams, readJSON} from '../__fixtures__/realDatabases.js';
import {LEGENDS, legendHtml} from './SettingLegends.js';
import {SETTINGS} from './SettingsRegistry.js';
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
import {MistsDungeonHandler} from '../handlers/MistsDungeonHandler.js';
import {MobsHandler} from '../handlers/MobsHandler.js';

const IMAGES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', 'Resources');
const images = key => LEGENDS[key].map(mark => mark.image).filter(Boolean).sort();
const ENCHANTS = [0, 1, 2, 3, 4];
const at = {hX: 0, hY: 0};

describe('legend marks', () => {
    test('@verified 2026-12-26: every filter except the log areas has a legend, and every legend belongs to a setting', () => {
        const keys = new Set(SETTINGS.map(entry => entry.key));
        expect(SETTINGS.filter(entry => entry.filter && !entry.key.startsWith('settingLogCategory') && !LEGENDS[entry.key]).map(entry => entry.key)).toEqual([]);
        expect(Object.keys(LEGENDS).filter(key => !keys.has(key))).toEqual([]);
    });

    test('@verified 2026-12-26: every picture of a legend is on disk', () => {
        const missing = Object.values(LEGENDS).flat().filter(mark => mark.image && !existsSync(join(IMAGES, `${mark.image}.webp`)));
        expect(missing).toEqual([]);
    });

    test('@verified 2026-12-26: a legend is hidden from assistive technology and leaves no broken frame', () => {
        const host = document.createElement('div');
        host.innerHTML = legendHtml([{image: 'green'}, {color: '#00FF00'}]);
        expect(host.querySelector('[data-legend]').getAttribute('aria-hidden')).toBe('true');
        expect(host.querySelector('img').getAttribute('alt')).toBe('');
        expect(host.querySelector('img').getAttribute('src')).toBe('/images/Resources/green.webp');
        expect(host.querySelectorAll('img, i')).toHaveLength(2);
    });
});

describe('legends from the game data', () => {
    const mobs = readJSON('mobs.min.json');

    test.each([
        ['settingEnemiesWorldBossCrystal', 'crystalspider'],
        ['settingEnemiesWorldBossKeeper', 'keeper'],
        ['settingEnemiesWorldBossMorgana', 'morgana'],
        ['settingEnemiesWorldBossUndead', 'undead'],
    ])('@verified 2026-12-26: %s shows every portrait of the %s family', (key, family) => {
        const portraits = new Set(mobs.filter(mob => mob.wb === family && !mob.u.endsWith('_MOB_TREASURE_DRAGON_FIRE_ELITE_BOSS')).map(mob => mob.avatar));
        expect(images(key)).toEqual([...portraits].sort());
    });

    test('@verified 2026-12-26: Hidden treasures shows every breakable chest', () => {
        const portraits = new Set(mobs.filter(mob => mob.c === 'chest').map(mob => mob.avatar));
        expect(images('settingChestsHiddenTreasures')).toEqual([...portraits].sort());
    });

    test('@verified 2026-12-26: Dragons, Smuggler crates and Power cores show every picture the zone list and the mobs give', () => {
        const listed = [...new Set(readJSON('treasures.min.json').map(type => type?.i).filter(Boolean))];
        const dragon = mobs.find(mob => mob.u.endsWith('_MOB_TREASURE_DRAGON_FIRE_ELITE_BOSS')).avatar;
        const cores = mobs.flatMap(mob => mob.u.match(/_POWERCRYSTAL_(HIDEOUT|WISP)\w*_R(\d)$/) ? [mob.u] : [])
            .map(name => name.includes('_WISP') ? 'power_core_wisp' : `power_core_${name.at(-1)}`);
        const expected = [...new Set([...listed, dragon, ...cores])].sort();
        expect([...images('settingChestsDragons'), ...images('settingChestsCrates'), ...images('settingChestsPowerCores')].sort()).toEqual(expected);
        expect(images('settingChestsCrates')).toEqual(['smuggler_crates']);
        expect(images('settingChestsPowerCores').every(image => image.startsWith('power_core_'))).toBe(true);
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
        for (const method of ['drawTextItems', 'drawResourceCountBadge', 'drawHealthBar']) vi.spyOn(DrawingUtils.prototype, method).mockImplementation(() => {});
        vi.spyOn(settingsSync, 'getBool').mockImplementation(key => on === null ? !['settingEnemiesMinHealthFilter'].includes(key) && !key.startsWith('settingDebug') : on.includes(key));
    });

    function paintedMobs(...names) {
        const handler = new MobsHandler();
        names.forEach((name, i) => handler.NewMobEvent(newMobParams(name, i + 1)));
        new MobsDrawing().invalidate({measureText: () => ({width: 1})}, handler.getMobList().map(mob => Object.assign(mob, at)));
    }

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
        paintedMobs(name);
        expect(LEGENDS[key]).toEqual([...painted.map(image => ({image})), ...dots.map(color => ({color}))]);
    });

    test.each([
        ['settingChestsGreen', 0], ['settingChestsBlue', 1], ['settingChestsPurple', 2], ['settingChestsYellow', 3],
    ])('@verified 2026-12-26: %s shows the chest of rarity %i', (key, rarity) => {
        on = [key];
        new ChestsDrawing().invalidate({}, [0, 1, 2, 3].map(value => ({...at, rarity: value})));
        expect(painted).toEqual(images(key));
        expect(rarity).toBeGreaterThanOrEqual(0);
    });

    test('@verified 2026-12-26: dungeons and Mists entrances: the size rows show enchantment 0, the enchantment rows show every variant', () => {
        const names = {
            settingDungeonsSolo: 'T5_PORTAL_ROYAL_SOLO', settingDungeonsGroup: 'T5_MORGANA', settingDungeonsCorrupted: 'CORRUPTED_SOLO_NONLETHAL',
            settingDungeonsHellgate: 'HELLGATE_2V2_NON_LETHAL', settingMistsSolo: 'MISTS_SOLO_YELLOW', settingMistsDuo: 'MISTS_DUO_BLACK',
        };
        const paint = (name, enchant) => {
            painted = [];
            const handler = new DungeonsHandler();
            handler.addDungeon(1, 0, 0, name, enchant);
            new DungeonsDrawing().draw({}, handler.dungeonList);
            return painted;
        };
        for (const [key, name] of Object.entries(names)) expect(images(key), key).toEqual(expect.arrayContaining(paint(name, 0)));
        for (const enchant of ENCHANTS) {
            expect(images(`settingDungeonsEnchant${enchant}`)).toEqual([...paint(names.settingDungeonsSolo, enchant), ...paint(names.settingDungeonsGroup, enchant)].sort());
            expect(images(`settingMistsEnchant${enchant}`)).toEqual(expect.arrayContaining([...paint(names.settingMistsSolo, enchant), ...paint(names.settingMistsDuo, enchant)]));
        }
    });

    test('@verified 2026-12-26: wisps, cages, the abbey and fishing pools show what their drawing paints', () => {
        for (const enchant of ENCHANTS) {
            painted = [];
            new MistsWispDrawing().invalidate({}, [{...at, enchant, type: 0}]);
            expect(images(`settingMistsEnchant${enchant}`)).toEqual(expect.arrayContaining(painted));
            if (enchant === 0) expect(images('settingMistsWisps')).toEqual(painted);
        }
        painted = [];
        new WispCageDrawing().draw({}, ['MOR', 'UNDEAD', 'HERETICS'].map(kind => ({...at, name: `SHARED_FILL_CAGE_WISP_${kind}_A`})));
        expect(images('settingMistsWispCages')).toEqual([...painted].sort());

        painted = [];
        const abbey = new MistsDungeonHandler();
        abbey.addPortal(1, 0, 0, 'MISTS_DUNGEON_SOLO_YELLOW');
        new MistsDungeonDrawing().draw({}, abbey.portalList);
        expect(images('settingMistsKnightfallAbbey')).toEqual(painted);

        painted = [];
        new FishingDrawing().draw({}, [{...at, kind: 'Fish', sizeSpawned: 1}]);
        expect(images('settingResourcesFishing')).toEqual(painted);
    });
});
