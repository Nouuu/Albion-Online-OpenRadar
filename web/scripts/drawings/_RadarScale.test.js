// synthetic: one entity per kind drawn through its real drawing on a recording context, compared between radar sizes, zooms and icon sizes.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {
    installRealDatabasesOnWindow, loadRealZonesDatabase, newMobParams, defaultZonesDatabase as zonesDatabase,
} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

const radar = vi.hoisted(() => ({size: 500, zoom: 1, icon: 1}));

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: () => ({width: 100, height: 100}), preloadImageAndAddToList: () => Promise.resolve()}}));

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(key => !['settingRadarResourceTierBadges', 'settingEnemiesMinHealthFilter'].includes(key)),
        getJSON: vi.fn(() => Object.fromEntries([0, 1, 2, 3, 4].map(e => [`e${e}`, Array(8).fill(true)]))),
        getFloat: vi.fn(key => key === 'settingRadarIconSize' ? radar.icon : radar.zoom),
        getNumber: vi.fn(() => radar.size),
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
const {MapDrawing} = await import('./MapsDrawing.js');

const at = {hX: 12, hY: -7};

function mob(name) {
    const handler = new MobsHandler();
    handler.NewMobEvent(newMobParams(name));
    return handler.getMobList().map(m => Object.assign(m, at));
}

function node(position) {
    const handler = new HarvestablesHandler();
    handler.newHarvestableObject(1, {5: position, 6: -1, 7: 7, 8: [0, 0], 10: 9, 11: 0});
    return handler.getHarvestableList().map(n => Object.assign(n, at));
}

const LABELLED = {
    'a node with its badges and names': ctx => new HarvestablesDrawing().invalidate(ctx, node(14)),
    'a rich node with its halo': ctx => new HarvestablesDrawing().invalidate(ctx, node(19)),
    'a living resource with its bar': ctx => new MobsDrawing().invalidate(ctx, mob('T7_MOB_HIDE_STEPPE_RHINO')),
    'a boss with its bar, tier and name': ctx => new MobsDrawing().invalidate(ctx, mob('T8_MOB_MISTS_GRIFFIN')),
    'an enemy dot with its bar, tier and name': ctx => new MobsDrawing().invalidate(ctx, [{...at, type: EnemyType.Enemy, identified: true, tier: 5, name: 'T5_MOB_X', category: 'standard', typeId: 9, maxHealth: 900, getCurrentHP: () => 700}]),
    'a breakable chest with its name': ctx => new MobsDrawing().invalidate(ctx, mob('T5_MOB_ROAMING_SWAMP_CHEST')),
    'a fishing pool with its count': ctx => new FishingDrawing().draw(ctx, [{...at, sizeSpawned: 2, totalSize: 7}]),
    'a Mists portal with its id': ctx => new MistsWispDrawing().invalidate(ctx, [{...at, id: 12345, enchant: 1, type: 0}]),
};

const KINDS = {
    ...LABELLED,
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

const pictures = calls => calls.filter(([name]) => name === 'drawImage' || name === 'arc');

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
    test.each(Object.entries(KINDS))('@verified 2026-12-25: a radar twice as large, or a zoom twice as strong, draws %s twice as large and twice as far', (_, draw) => {
        const reference = record(draw);
        expectScaled(record(draw, {size: 1000}), reference, 2);
        expectScaled(record(draw, {size: 400}), reference, 0.8);
        expectScaled(record(draw, {zoom: 2}), reference, 2);
    });

    test.each(Object.entries(KINDS))('@verified 2026-12-25: at any scale the picture of %s keeps its proportion to the map', (_, draw) => {
        const reference = pictures(record(draw));
        for (const zoom of [0.1, 0.3, 0.6, 3]) expectScaled(pictures(record(draw, {zoom})), reference, zoom);
        expectScaled(pictures(record(draw, {size: 300})), reference, 0.6);
        expectScaled(pictures(record(draw, {size: 300, zoom: 0.5})), reference, 0.3);
    });
});

describe('the icon size', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: %s follows it around the same point, its labels too', (_, draw) => {
        const reference = around(record(draw));
        expectScaled(around(record(draw, {icon: 2})), reference, 2);
        expectScaled(pictures(around(record(draw, {icon: 0.5}))), pictures(reference), 0.5);
    });
});

describe('the map behind', () => {
    beforeEach(() => {
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        zonesDatabase.loaded = true;
    });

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

    test('@verified 2026-12-25: the zones used here include maps that are not centred on the origin', () => {
        expect(zonesDatabase.getMapAssetCenter('5000')).toEqual({x: 95, y: -5});
        expect(zonesDatabase.getMapAssetCenter('1006')).toEqual({x: 115, y: 115});
    });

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
});

describe('the labels', () => {
    const SCALES = [{}, {zoom: 0.1}, {zoom: 0.3}, {zoom: 2}, {size: 300}, {icon: 0.5}, {icon: 0.5, zoom: 0.3}, {icon: 2, size: 1000}];

    test.each(Object.entries(LABELLED))('@verified 2026-12-25: %s keeps the lines under it readable, off the picture and the bar, and apart from each other', (_, draw) => {
        const lines = [];
        const items = vi.spyOn(DrawingUtils.prototype, 'drawTextItems').mockImplementation((x, y, text, ctx, size) => lines.push([y, parseFloat(size)]));
        const text = vi.spyOn(DrawingUtils.prototype, 'drawText').mockImplementation(function (x, y) { lines.push([y, this.getScaledSize(12)]); });
        for (const settings of SCALES) {
            lines.length = 0;
            const calls = around(record(draw, settings));
            const {size, zoom, icon} = radar;
            const origin = size / 2 - (at.hX + at.hY) * Math.SQRT1_2 * 4 * zoom * size / 500;
            const bars = calls.filter(([name]) => name === 'strokeRect').map(([, , top, , height]) => top + height);
            let floor = origin + Math.max(11 * zoom * size / 500 * icon, ...bars);
            expect(lines.length).toBeGreaterThan(0);
            for (const [baseline, font] of lines) {
                expect(font).toBeGreaterThanOrEqual(6);
                expect(baseline - font * 0.72, JSON.stringify(settings)).toBeGreaterThanOrEqual(floor);
                floor = baseline;
            }
        }
        items.mockRestore();
        text.mockRestore();
    });

    test.each(Object.entries(LABELLED))('@verified 2026-12-25: at half icon size no text of %s is under 6 px', (_, draw) => {
        const fonts = record(draw, {icon: 0.5}).filter(([name]) => name === 'fillText').map(c => c[3]);
        expect(fonts.length).toBeGreaterThan(0);
        expect(Math.min(...fonts)).toBeGreaterThanOrEqual(6);
    });

    test('@verified 2026-12-25: the distance box of a node ends above the middle of its picture', () => {
        for (const settings of SCALES) {
            const calls = record(ctx => new DrawingUtils().drawDistanceIndicator(ctx, radar.size / 2, radar.size / 2, 60), settings);
            expect(Math.max(...calls.filter(([name]) => name === 'quadraticCurveTo').map(c => c[4])), JSON.stringify(settings)).toBeLessThan(0);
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
