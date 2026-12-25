// synthetic: one entity per kind drawn through its real drawing, measured on the shipped image files.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import sharp from 'sharp';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';

const scale = vi.hoisted(() => ({icon: 1}));

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: () => ({width: 100, height: 50}), preloadImageAndAddToList: () => Promise.resolve()}}));

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(key => !['settingRadarResourceTierBadges', 'settingEnemiesMinHealthFilter'].includes(key) && !/^settingDebug|HealthBars$|settingRadarResource/.test(key)),
        getJSON: vi.fn(() => Object.fromEntries([0, 1, 2, 3, 4].map(e => [`e${e}`, Array(8).fill(true)]))),
        getFloat: vi.fn(key => key === 'settingRadarIconSize' ? scale.icon : 1),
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
    names.forEach((name, i) => handler.NewMobEvent({
        0: i + 1, 1: window.mobsDatabase.getTypeIdByName(name), 2: 255, 7: [0, 0], 13: 5000, 34: 0,
    }));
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
        scale.icon = 1;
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
        new MobsDrawing().invalidate({}, mobs('T8_MOB_MISTS_GRIFFIN', 'T8_MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS'));
        expect(drawn).toHaveLength(2);
        for (const [name, box] of drawn) expect(Math.round(await visibleSize(name, box)), name).toBe(28);
    });

    test('@verified 2026-12-25: an enemy dot is 10 px wide', () => {
        new MobsDrawing().invalidate({}, [enemy]);
        expect(dots).toEqual([5]);
    });
});

describe('the Icon size setting', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
    });

    function measure(draw, iconSize) {
        scale.icon = iconSize;
        const sizes = [];
        const ctx = {
            save() {}, restore() {}, beginPath() {}, fill() {}, stroke() {}, fillText() {},
            createRadialGradient: () => ({addColorStop() {}}),
            measureText: () => ({width: 1}),
            arc: (x, y, radius) => sizes.push(radius),
            drawImage: (image, x, y, width, height) => sizes.push(width, height),
        };
        draw(ctx);
        return sizes;
    }

    test.each([
        ...Object.entries(STANDARD),
        ['bosses', ctx => new MobsDrawing().invalidate(ctx, mobs('T8_MOB_MISTS_GRIFFIN', 'T8_MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS'))],
        ['enemy dots', ctx => new MobsDrawing().invalidate(ctx, [enemy])],
    ])('@verified 2026-12-25: %s follow it, halo included', (_, draw) => {
        const normal = measure(draw, 1);
        expect(normal.length).toBeGreaterThan(0);
        expect(measure(draw, 2)).toEqual(normal.map(size => size * 2));
        expect(measure(draw, 0.5)).toEqual(normal.map(size => size / 2));
    });

    test('@verified 2026-12-25: an image keeps its proportions', () => {
        const [width, height] = measure(ctx => new FishingDrawing().draw(ctx, [{...at, sizeSpawned: 1, totalSize: 1}]), 1);
        expect([width, height]).toEqual([22, 11]);
    });
});
