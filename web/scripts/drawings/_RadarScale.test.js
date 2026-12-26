// synthetic

import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import sharp from 'sharp';
import {
    installRealDatabasesOnWindow, loadRealZonesDatabase, newMobParams, readJSON, defaultZonesDatabase as zonesDatabase,
} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

const radar = vi.hoisted(() => ({size: 500, zoom: 1, icon: 1, image: 100}));

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: () => ({width: radar.image, height: radar.image}), preloadImageAndAddToList: () => Promise.resolve()}}));

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(key => !['settingRadarResourceTierBadges', 'settingEnemiesMinHealthFilter'].includes(key)),
        getJSON: vi.fn(() => Object.fromEntries([0, 1, 2, 3, 4].map(e => [`e${e}`, Array(8).fill(true)]))),
        getFloat: vi.fn(key => key === 'settingRadarIconSize' ? radar.icon : radar.zoom),
        getNumber: vi.fn(() => radar.size),
    },
}));

const {DrawingUtils} = await import('../utils/DrawingUtils.js');
const {MobsHandler, EnemyType, findMistBoss} = await import('../handlers/MobsHandler.js');
const {HarvestablesHandler} = await import('../handlers/HarvestablesHandler.js');
const {MobsDrawing} = await import('./MobsDrawing.js');
const {HarvestablesDrawing} = await import('./HarvestablesDrawing.js');
const {ChestsDrawing} = await import('./ChestsDrawing.js');
const {DungeonsDrawing} = await import('./DungeonsDrawing.js');
const {FishingDrawing} = await import('./FishingDrawing.js');
const {WispCageDrawing} = await import('./WispCageDrawing.js');
const {MistsWispDrawing} = await import('./MistsWispDrawing.js');
const {MistsDungeonDrawing} = await import('./MistsDungeonDrawing.js');
const {MapDrawing} = await import('./MapsDrawing.js');

const at = {hX: 12, hY: -7};

function mobs(...names) {
    const handler = new MobsHandler();
    names.forEach((name, i) => handler.NewMobEvent(newMobParams(name, i + 1)));
    return handler.getMobList().map(m => Object.assign(m, at));
}

function nodes(...specs) {
    const handler = new HarvestablesHandler();
    specs.forEach(([position, tier, rare], i) => handler.newHarvestableObject(i + 1, {5: position, 6: -1, 7: tier, 8: [0, 0], 10: 9, 11: rare}));
    return handler.getHarvestableList().map(n => Object.assign(n, at));
}

function inT7Zone(draw) {
    const zone = vi.spyOn(zonesDatabase, 'getZone').mockReturnValue(readJSON('zones.json')['2342']);
    draw();
    zone.mockRestore();
}

const LABELLED = {
    'a node with its badges and names': ctx => new HarvestablesDrawing().invalidate(ctx, nodes([14, 7, 0])),
    'a rich node with its halo': ctx => new HarvestablesDrawing().invalidate(ctx, nodes([19, 7, 0])),
    'a living resource with its bar': ctx => new MobsDrawing().invalidate(ctx, mobs('T7_MOB_HIDE_STEPPE_RHINO')),
    'a boss with its bar, tier and name': ctx => new MobsDrawing().invalidate(ctx, mobs('T8_MOB_MISTS_GRIFFIN')),
    'an enemy dot with its bar, tier and name': ctx => new MobsDrawing().invalidate(ctx, [{...at, type: EnemyType.Enemy, identified: true, tier: 5, name: 'T5_MOB_X', category: 'standard', typeId: 9, maxHealth: 900, getCurrentHP: () => 700}]),
    'a breakable chest with its name': ctx => new MobsDrawing().invalidate(ctx, mobs('T5_MOB_ROAMING_SWAMP_CHEST')),
    'a fishing pool with its count': ctx => new FishingDrawing().draw(ctx, [{...at, kind: 'Fish', sizeSpawned: 2, totalSize: 7}]),
    'a Mists portal with its id': ctx => new MistsWispDrawing().invalidate(ctx, [{...at, id: 12345, enchant: 1, type: 0}]),
};

const KINDS = {
    ...LABELLED,
    'a shoal and a fishing chest in a T7 zone': ctx => inT7Zone(() => new FishingDrawing().draw(ctx, ['Swarm', 'Chest'].map(kind => ({...at, kind, sizeSpawned: 2, totalSize: 5})))),
    'a chest': ctx => new ChestsDrawing().invalidate(ctx, [{...at, rarity: 2}]),
    'a dungeon': ctx => new DungeonsDrawing().draw(ctx, [{...at, drawName: 'dungeon_0', settingKeys: []}]),
    'a wisp cage': ctx => new WispCageDrawing().draw(ctx, [at]),
    'the Knightfall Abbey': ctx => new MistsDungeonDrawing().draw(ctx, [{...at, drawName: 'mists_abbey'}]),
};

const COORDINATES = {moveTo: 2, lineTo: 2, arc: 2, fillRect: 2, strokeRect: 2, drawImage: 2, fillText: 2, quadraticCurveTo: 4};
const SIZES = {arc: 1, fillRect: 2, strokeRect: 2, drawImage: 2, fillText: 1};

function record(draw, settings) {
    Object.assign(radar, {size: 500, zoom: 1, icon: 1}, settings);
    const ctx = createRecordingContext();
    ctx.fillText = (text, x, y) => ctx.calls.push(['fillText', x, y, parseFloat(ctx.font.match(/([\d.]+)px/)[1])]);
    draw(ctx);
    return ctx.calls.filter(([name]) => name in COORDINATES).map(([name, ...values]) => {
        const numbers = values.filter(value => typeof value === 'number').slice(0, COORDINATES[name] + (SIZES[name] ?? 0));
        return [name, ...numbers.map((value, i) => i < COORDINATES[name] ? value - radar.size / 2 : value)];
    });
}

const around = calls => {
    const scale = 4 * radar.zoom * radar.size / 500 * Math.SQRT1_2;
    const point = [(at.hY - at.hX) * scale, -(at.hX + at.hY) * scale];
    return calls.map(([name, ...values]) => [name, ...values.map((value, i) => i < COORDINATES[name] ? value - point[i % 2] : value)]);
};

function expectScaled(actual, reference, factor) {
    expect(reference.length).toBeGreaterThan(0);
    expect(actual.map(c => c[0])).toEqual(reference.map(c => c[0]));
    actual.forEach((call, i) => call.slice(1).forEach((value, j) =>
        expect(value, `${call[0]} ${i}.${j}`).toBeCloseTo(reference[i][j + 1] * factor, 4)));
}

beforeEach(() => {
    window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
    installRealDatabasesOnWindow();
});

describe('the radar size and the zoom', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: %s keeps its proportion to the map at any scale, its labels and bars too', (_, draw) => {
        const reference = record(draw);
        for (const zoom of [0.1, 0.3, 0.6, 2, 3]) expectScaled(record(draw, {zoom}), reference, zoom);
        for (const size of [300, 400, 1000]) expectScaled(record(draw, {size}), reference, size / 500);
        expectScaled(record(draw, {size: 300, zoom: 0.5}), reference, 0.3);
    });
});

describe('the icon size', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: %s follows it around the same point, its labels and bars too', (_, draw) => {
        const reference = around(record(draw));
        for (const icon of [0.5, 2]) expectScaled(around(record(draw, {icon})), reference, icon);
    });
});

describe('the map behind', () => {
    beforeEach(() => {
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        zonesDatabase.loaded = true;
    });

    afterEach(() => { radar.image = 100; });

    function onCanvas(zone, player, worldX, worldY) {
        const map = {id: zone, hX: 0, hY: 0};
        const drawing = new MapDrawing();
        drawing.interpolate(map, player.x, player.y, 1);
        let m = [1, 0, 0, 1, 0, 0];
        const mul = ([a, b, c, d, e, f]) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
        let spot;
        drawing.draw({
            save() {}, restore() {}, fillRect() {},
            scale: (x, y) => mul([x, 0, 0, y, 0, 0]),
            translate: (x, y) => mul([1, 0, 0, 1, x, y]),
            rotate: r => mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
            drawImage(image, x, y, width, height) {
                const extent = zonesDatabase.getMapAssetExtent(zone);
                const center = zonesDatabase.getMapAssetCenter(zone);
                const u = x + width * (0.5 + (worldX - center.x) / extent);
                const v = y + height * (0.5 + (worldY - center.y) / extent);
                spot = {x: m[0] * u + m[2] * v + m[4], y: m[1] * u + m[3] * v + m[5]};
            },
        }, map);
        return spot;
    }

    test.each([
        ['3305', {x: 0, y: 0}, [25, 40]],
        ['3305', {x: -120, y: 85}, [-90, 60]],
        ['1355', {x: 210, y: -40}, [180, -75]],
        ['5000', {x: 12, y: 30}, [60, -8]],
        ['1006', {x: 100, y: 120}, [130, 95]],
    ])('@verified 2026-12-25: in zone %s a thing is drawn on its own spot of the map', (zone, player, [posX, posY]) => {
        for (const settings of [{}, {size: 1000}, {size: 300, zoom: 0.5}, {zoom: 2, icon: 2}]) {
            Object.assign(radar, {size: 500, zoom: 1, icon: 1}, settings);
            const drawing = new DrawingUtils();
            const thing = {posX, posY, hX: 0, hY: 0};
            drawing.interpolateEntity(thing, player.x, player.y, 1);
            const spot = onCanvas(zone, player, posX, posY);
            const drawn = drawing.transformPoint(thing.hX, thing.hY);
            expect(drawn.x).toBeCloseTo(spot.x, 3);
            expect(drawn.y).toBeCloseTo(spot.y, 3);
        }
    });

    test.each([
        ['0208', 'the fiber field', [195, -215], [204, -216]],
        ['0208', 'the faction outpost', [-90, -200], [-88, -201]],
        ['0323', 'the Morgana dungeon', [360, 160], [373, 168]],
        ['1307', 'the south exit', [-80, -360], [-78, -364]],
        ['2312', 'the middle of the zone', [0, 0], [4, 4]],
    ])('@verified 2026-12-25: old 500 px image of zone %s: %s, painted off its spot in the file, is drawn on it', (zone, _, [posX, posY], painted) => {
        radar.image = 500;
        const drawing = new DrawingUtils();
        const thing = {posX, posY, hX: 0, hY: 0};
        drawing.interpolateEntity(thing, 0, 0, 1);
        const drawn = drawing.transformPoint(thing.hX, thing.hY);
        const spot = onCanvas(zone, {x: 0, y: 0}, ...painted);
        expect(Math.hypot(spot.x - drawn.x, spot.y - drawn.y) / drawing.getPixelsPerUnit()).toBeLessThan(1);
    });
});

describe('the labels', () => {
    test.each(Object.entries(LABELLED))('@verified 2026-12-25: %s has the lines under it off the picture and the bar, and apart from each other', (_, draw) => {
        const lines = [];
        const items = vi.spyOn(DrawingUtils.prototype, 'drawTextItems').mockImplementation((x, y, text, ctx, size) => lines.push([y, parseFloat(size)]));
        const text = vi.spyOn(DrawingUtils.prototype, 'drawText').mockImplementation(function (x, y) { lines.push([y, this.getScaledSize(12)]); });
        const bars = around(record(draw)).filter(([name]) => name === 'strokeRect').map(([, , top, , height]) => top + height);
        items.mockRestore();
        text.mockRestore();

        let floor = 250 - (at.hX + at.hY) * Math.SQRT1_2 * 4 + Math.max(11, ...bars);
        expect(lines.length).toBeGreaterThan(0);
        for (const [baseline, font] of lines) {
            expect(baseline - font * 0.72).toBeGreaterThanOrEqual(floor);
            floor = baseline;
        }
    });
});

describe('the ring around a cluster', () => {
    const cluster = {count: 2, type: 'Ore', tier: 7, x: 12, y: -7, resources: [{hX: 12, hY: -7, count: 9}, {hX: 14, hY: -7, count: 9}]};

    test('@verified 2026-12-25: it follows the map at any scale, without a failed drawing', () => {
        vi.useFakeTimers({now: 0});
        const rings = settings => record(ctx => new DrawingUtils().drawClusterRingsFromCluster(ctx, cluster), settings).map(c => c[3]);
        const reference = rings({});
        expect(reference).toHaveLength(2);
        for (const zoom of [0.1, 0.3, 2]) rings({zoom}).forEach((radius, i) => expect(Math.abs(radius - reference[i] * zoom)).toBeLessThanOrEqual(1));
        expect(Math.min(...rings({zoom: 0.1}))).toBeGreaterThan(0);
        expect(window.logger.error).not.toHaveBeenCalled();
        vi.useRealTimers();
    });
});

describe('the pictures', () => {
    const images = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', 'Resources');

    async function visibleSize(name, box) {
        const file = join(images, `${name}.webp`);
        const {width, height} = await sharp(file).metadata();
        const {info} = await sharp(file).trim().toBuffer({resolveWithObject: true});
        return Math.max(info.width, info.height) * box / Math.max(width, height);
    }

    const STANDARD = {
        'resource nodes': ctx => new HarvestablesDrawing().invalidate(ctx, nodes([14, 7, 0], [27, 8, 4], [7, 5, 1], [0, 6, 0], [19, 7, 0])),
        'living resources': ctx => new MobsDrawing().invalidate(ctx, mobs('T7_MOB_HIDE_STEPPE_RHINO')),
        'breakable chests': ctx => new MobsDrawing().invalidate(ctx, mobs('T5_MOB_ROAMING_SWAMP_CHEST', 'T8_MOB_UNDEAD_CHEST_VETERAN')),
        'power cores': ctx => new MobsDrawing().invalidate(ctx, mobs(...[0, 1, 2, 3].map(r => `MOB_UNIQUE_POWERCRYSTAL_HIDEOUT_R${r}`), 'MOB_UNIQUE_POWERCRYSTAL_WISP_BLACK_R2')),
        'loot chests': ctx => new ChestsDrawing().invalidate(ctx, [-1, 0, 1, 2, 3].map(rarity => ({...at, rarity}))),
        'dungeons': ctx => new DungeonsDrawing().draw(ctx, ['dungeon_0', 'group_4', 'corrupt', 'hellgate', 'lair_solo', 'lair_group'].map(drawName => ({...at, drawName, settingKeys: []}))),
        'Mists portals': ctx => new MistsWispDrawing().invalidate(ctx, [{...at, enchant: 0, type: 0}, {...at, enchant: 4, type: 1}]),
        'the Knightfall Abbey': ctx => new MistsDungeonDrawing().draw(ctx, [{...at, drawName: 'mists_abbey'}]),
        'fishing pools': ctx => new FishingDrawing().draw(ctx, [{...at, kind: 'Fish', sizeSpawned: 1, totalSize: 1}]),
        'fishing spots of a T7 zone': ctx => inT7Zone(() => new FishingDrawing().draw(ctx, ['Fish', 'Swarm', 'Shark'].map(kind => ({...at, kind, sizeSpawned: 1, totalSize: 1})))),
        'wisp cages': ctx => new WispCageDrawing().draw(ctx, [at]),
    };

    test.each(Object.entries(STANDARD))('@verified 2026-12-25: %s show 20 to 25 px of picture at the default scale', async (_, draw) => {
        Object.assign(radar, {size: 500, zoom: 1, icon: 1});
        const picture = vi.spyOn(DrawingUtils.prototype, 'DrawCustomImage').mockImplementation(() => {});
        draw(createRecordingContext());
        const drawn = picture.mock.calls.map(([, , , name, , size]) => [name, size]);
        picture.mockRestore();

        expect(drawn.length).toBeGreaterThan(0);
        for (const [name, box] of drawn) {
            const size = await visibleSize(name, box);
            expect(size, name).toBeGreaterThanOrEqual(20);
            expect(size, name).toBeLessThanOrEqual(25);
        }
    });

    test.each([
        ...['T8_MOB_MISTS_FAIRYDRAGON', 'T8_MOB_MISTS_GRIFFIN', 'T8_MOB_MISTS_SPIDER'].map(name => findMistBoss(name).icon),
        ...new Set(readJSON('mobs.min.json').filter(m => m.wb || m.c === 'chest').map(m => m.avatar)),
        'DRAGONFIRE1',
    ])('@verified 2026-12-25: %s fills its image, no empty margin shrinks it on the radar', async (name) => {
        expect(await visibleSize(name, 1)).toBeGreaterThanOrEqual(0.95);
    });
});
