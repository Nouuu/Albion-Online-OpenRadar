// synthetic: one entity per kind drawn through its real drawing, measured on the shipped image files.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import sharp from 'sharp';
import {installRealDatabasesOnWindow, newMobParams} from '../__fixtures__/realDatabases.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(key => !['settingRadarResourceTierBadges', 'settingEnemiesMinHealthFilter'].includes(key) && !/^settingDebug|HealthBars$|settingRadarResource/.test(key)),
        getJSON: vi.fn(() => Object.fromEntries([0, 1, 2, 3, 4].map(e => [`e${e}`, Array(8).fill(true)]))),
        getFloat: vi.fn(() => 1),
        getNumber: vi.fn(() => 500),
    },
}));

const {DrawingUtils} = await import('../utils/DrawingUtils.js');
const {MobsHandler, EnemyType} = await import('../handlers/MobsHandler.js');
const {HarvestablesHandler} = await import('../handlers/HarvestablesHandler.js');
const {MobsDrawing} = await import('./MobsDrawing.js');
const {HarvestablesDrawing} = await import('./HarvestablesDrawing.js');
const {ChestsDrawing} = await import('./ChestsDrawing.js');
const {DungeonsDrawing} = await import('./DungeonsDrawing.js');
const {FishingDrawing} = await import('./FishingDrawing.js');
const {WispCageDrawing} = await import('./WispCageDrawing.js');
const {MistsWispDrawing} = await import('./MistsWispDrawing.js');
const {MistsDungeonDrawing} = await import('./MistsDungeonDrawing.js');

const images = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', 'Resources');

async function visibleSize(name, box) {
    const file = join(images, `${name}.webp`);
    const {width, height} = await sharp(file).metadata();
    const {info} = await sharp(file).trim().toBuffer({resolveWithObject: true});
    return Math.max(info.width, info.height) * box / Math.max(width, height);
}

function mobs(...names) {
    const handler = new MobsHandler();
    names.forEach((name, i) => handler.NewMobEvent(newMobParams(name, i + 1)));
    return handler.getMobList();
}

function nodes(...specs) {
    const handler = new HarvestablesHandler();
    specs.forEach(([position, tier, rare], i) => handler.newHarvestableObject(i + 1, {5: position, 6: -1, 7: tier, 8: [0, 0], 10: 1, 11: rare}));
    return handler.getHarvestableList();
}

const at = {hX: 0, hY: 0};
const enemy = {...at, type: EnemyType.Enemy, identified: true, tier: 5, maxHealth: 900, getCurrentHP: () => 900};
const STANDARD = {
    'resource nodes': ctx => new HarvestablesDrawing().invalidate(ctx, nodes([14, 7, 0], [27, 8, 4], [7, 5, 1], [0, 6, 0], [19, 7, 0])),
    'living resources': ctx => new MobsDrawing().invalidate(ctx, mobs('T7_MOB_HIDE_STEPPE_RHINO')),
    'breakable chests': ctx => new MobsDrawing().invalidate(ctx, mobs('T5_MOB_ROAMING_SWAMP_CHEST', 'T8_MOB_UNDEAD_CHEST_VETERAN')),
    'power cores': ctx => new MobsDrawing().invalidate(ctx, mobs(...[0, 1, 2, 3].map(r => `MOB_UNIQUE_POWERCRYSTAL_HIDEOUT_R${r}`), 'MOB_UNIQUE_POWERCRYSTAL_WISP_BLACK_R2')),
    'loot chests': ctx => new ChestsDrawing().invalidate(ctx, [-1, 0, 1, 2, 3].map(rarity => ({...at, rarity}))),
    'dungeons': ctx => new DungeonsDrawing().draw(ctx, ['dungeon_0', 'group_4', 'corrupt', 'hellgate', 'lair_solo', 'lair_group'].map(drawName => ({...at, drawName, settingKeys: []}))),
    'Mists portals': ctx => new MistsWispDrawing().invalidate(ctx, [{...at, enchant: 0, type: 0}, {...at, enchant: 4, type: 1}]),
    'the Knightfall Abbey': ctx => new MistsDungeonDrawing().draw(ctx, [{...at, drawName: 'mists_abbey'}]),
    'fishing pools': ctx => new FishingDrawing().draw(ctx, [{...at, sizeSpawned: 1, totalSize: 1}]),
    'wisp cages': ctx => new WispCageDrawing().draw(ctx, [at]),
};

describe('icon sizes on the map', () => {
    let drawn;
    let dots;

    beforeEach(() => {
        vi.restoreAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        drawn = [];
        dots = [];
        vi.spyOn(DrawingUtils.prototype, 'DrawCustomImage').mockImplementation((_, x, y, name, folder, size) => drawn.push([name, size]));
        vi.spyOn(DrawingUtils.prototype, 'drawFilledCircle').mockImplementation((_, x, y, radius) => dots.push(radius));
        vi.spyOn(DrawingUtils.prototype, 'drawHalo').mockImplementation(() => {});
        vi.spyOn(DrawingUtils.prototype, 'drawText').mockImplementation(() => {});
    });

    test.each(Object.entries(STANDARD))('@verified 2026-12-25: %s show 20 to 25 px of picture at the default scale', async (_, draw) => {
        draw({});
        expect(drawn.length).toBeGreaterThan(0);
        for (const [name, box] of drawn) {
            const size = await visibleSize(name, box);
            expect(size, name).toBeGreaterThanOrEqual(20);
            expect(size, name).toBeLessThanOrEqual(25);
        }
    });

    test('@verified 2026-12-25: Mists and world bosses stand out at 28 px', async () => {
        new MobsDrawing().invalidate({}, mobs('T8_MOB_MISTS_GRIFFIN', 'T8_MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS', 'T8_MOB_TREASURE_DRAGON_FIRE_ELITE_BOSS'));
        expect(drawn).toHaveLength(3);
        for (const [name, box] of drawn) expect(Math.round(await visibleSize(name, box)), name).toBe(28);
    });

    test('@verified 2026-12-25: an enemy dot is 10 px wide', () => {
        new MobsDrawing().invalidate({}, [enemy]);
        expect(dots).toEqual([5]);
    });
});
