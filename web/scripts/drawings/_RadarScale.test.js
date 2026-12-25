// synthetic: one entity per kind drawn through its real drawing on a recording context, compared between radar sizes, zooms and icon sizes.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {installRealDatabasesOnWindow, loadRealZonesDatabase, defaultZonesDatabase as zonesDatabase} from '../__fixtures__/realDatabases.js';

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
const {MistsWispDrawing} = await import('./MistsWispDrawing.js');
const {MapDrawing} = await import('./MapsDrawing.js');

const at = {hX: 12, hY: -7};

function mobs(...names) {
    const handler = new MobsHandler();
    names.forEach((name, i) => handler.NewMobEvent({0: i + 1, 1: window.mobsDatabase.getTypeIdByName(name), 2: 200, 7: [0, 0], 13: 5000, 34: 0}));
    return handler.getMobList().map(mob => Object.assign(mob, at));
}

function nodes(...positions) {
    const handler = new HarvestablesHandler();
    positions.forEach((position, i) => handler.newHarvestableObject(i + 1, {5: position, 6: -1, 7: 7, 8: [0, 0], 10: 9, 11: 0}));
    return handler.getHarvestableList().map(node => Object.assign(node, at));
}

const KINDS = {
    'a node with its badges and names': ctx => new HarvestablesDrawing().invalidate(ctx, nodes(14, 19)),
    'a living resource with its bar': ctx => new MobsDrawing().invalidate(ctx, mobs('T7_MOB_HIDE_STEPPE_RHINO')),
    'a boss with its bar, tier and name': ctx => new MobsDrawing().invalidate(ctx, mobs('T8_MOB_MISTS_GRIFFIN')),
    'an enemy dot with its bar, tier and name': ctx => new MobsDrawing().invalidate(ctx, [{...at, type: EnemyType.Enemy, identified: true, tier: 5, name: 'T5_MOB_X', category: 'standard', typeId: 9, maxHealth: 900, getCurrentHP: () => 700}]),
    'a breakable chest with its name': ctx => new MobsDrawing().invalidate(ctx, mobs('T5_MOB_ROAMING_SWAMP_CHEST')),
    'a chest': ctx => new ChestsDrawing().invalidate(ctx, [{...at, rarity: 2}]),
    'a dungeon': ctx => new DungeonsDrawing().draw(ctx, [{...at, drawName: 'dungeon_0', settingKeys: []}]),
    'a fishing pool with its count': ctx => new FishingDrawing().draw(ctx, [{...at, sizeSpawned: 2, totalSize: 7}]),
    'a Mists portal with its id': ctx => new MistsWispDrawing().invalidate(ctx, [{...at, id: 12345, enchant: 1, type: 0}]),
};

function record(draw, settings) {
    Object.assign(radar, {size: 500, zoom: 1, icon: 1}, settings);
    const center = radar.size / 2;
    const seen = [];
    const px = font => parseFloat(font.match(/([\d.]+)px/)[1]);
    const point = name => (x, y) => seen.push([name, x - center, y - center]);
    const ctx = {
        font: '10px Arial',
        save() {}, restore() {}, beginPath() {}, closePath() {}, fill() {}, stroke() {}, scale() {}, rotate() {}, translate() {},
        createLinearGradient: () => ({addColorStop() {}}),
        createRadialGradient: () => ({addColorStop() {}}),
        measureText(text) { return {width: String(text).length * px(this.font) * 0.6}; },
        moveTo: point('moveTo'), lineTo: point('lineTo'),
        quadraticCurveTo: (a, b, x, y) => seen.push(['curve', a - center, b - center, x - center, y - center]),
        arc: (x, y, r) => seen.push(['arc', x - center, y - center, r]),
        fillRect: (x, y, w, h) => seen.push(['rect', x - center, y - center, w, h]),
        strokeRect: (x, y, w, h) => seen.push(['frame', x - center, y - center, w, h]),
        drawImage: (image, x, y, w, h) => seen.push(['image', x - center, y - center, w, h]),
        fillText(text, x, y) { seen.push(['text', x - center, y - center, px(this.font)]); },
    };
    draw(ctx);
    return seen;
}

function expectScaled(actual, reference, factor) {
    expect(actual.map(c => c[0])).toEqual(reference.map(c => c[0]));
    actual.forEach((call, i) => call.slice(1).forEach((value, j) =>
        expect(value, `${call[0]} ${i}.${j}`).toBeCloseTo(reference[i][j + 1] * factor, 4)));
}

beforeEach(() => {
    window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
    installRealDatabasesOnWindow();
});

describe('the radar size', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: a radar twice as large draws %s twice as large and twice as far', (_, draw) => {
        const reference = record(draw);
        expect(reference.length).toBeGreaterThan(0);
        expectScaled(record(draw, {size: 1000}), reference, 2);
        expectScaled(record(draw, {size: 400}), reference, 0.8);
    });

    test('@verified 2026-12-25: the map background follows with the same factor', () => {
        const draw = size => {
            Object.assign(radar, {size, zoom: 1, icon: 1});
            const drawing = new MapDrawing();
            drawing.DrawImageMap = vi.fn();
            drawing.draw({}, {id: '3305', hX: 40, hY: -25});
            const [, x, y, , width] = drawing.DrawImageMap.mock.calls[0];
            return [x, y, width];
        };
        const reference = draw(500);
        draw(1000).forEach((value, i) => expect(value).toBeCloseTo(reference[i] * 2, 6));
    });
});

describe('the zoom', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: doubled, it draws %s twice as large and twice as far', (_, draw) => {
        expectScaled(record(draw, {zoom: 2}), record(draw), 2);
    });

    test.each(Object.entries(KINDS))('@verified 2026-12-25: at any scale the picture of %s keeps its proportion to the map', (_, draw) => {
        const pictures = settings => record(draw, settings).filter(([name]) => name === 'image' || name === 'arc');
        const reference = pictures({});
        expect(reference.length).toBeGreaterThan(0);
        for (const zoom of [0.1, 0.3, 0.6, 3]) expectScaled(pictures({zoom}), reference, zoom);
        expectScaled(pictures({size: 300}), reference, 0.6);
        expectScaled(pictures({size: 300, zoom: 0.5}), reference, 0.3);
    });
});

describe('the map behind', () => {
    beforeEach(() => {
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        zonesDatabase.loaded = true;
    });

    test('@verified 2026-12-25: the zones used here include maps that are not centred on the origin', () => {
        expect(zonesDatabase.getMapAssetCenter('5000')).toEqual({x: 95, y: -5});
        expect(zonesDatabase.getMapAssetCenter('1006')).toEqual({x: 115, y: 115});
    });

    function onCanvas(zone, player, worldX, worldY) {
        const map = {id: zone, hX: 0, hY: 0};
        const drawing = new MapDrawing();
        drawing.interpolate(map, player.x, player.y, 1);
        let m = [1, 0, 0, 1, 0, 0];
        const mul = ([a, b, c, d, e, f]) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
        let at;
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
                at = {x: m[0] * u + m[2] * v + m[4], y: m[1] * u + m[3] * v + m[5]};
            },
        }, map);
        return at;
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
});

describe('the lines under a picture', () => {
    const SCALES = [{}, {zoom: 0.1}, {zoom: 0.3}, {zoom: 2}, {size: 300}, {icon: 0.5}, {icon: 0.5, zoom: 0.3}, {icon: 2, size: 1000}];
    const ONE = {...KINDS, 'a node with its badges and names': ctx => new HarvestablesDrawing().invalidate(ctx, nodes(14))};
    const {'a chest': _chest, 'a dungeon': _dungeon, ...LABELLED} = ONE;

    test.each(Object.entries(LABELLED))('@verified 2026-12-25: %s keeps them readable, off the picture and apart from each other', (_, draw) => {
        const lines = [];
        const items = vi.spyOn(DrawingUtils.prototype, 'drawTextItems').mockImplementation((x, y, text, ctx, size) => lines.push([y, parseFloat(size)]));
        const text = vi.spyOn(DrawingUtils.prototype, 'drawText').mockImplementation(function (x, y) { lines.push([y, this.getScaledFontSize(12, 8)]); });
        for (const settings of SCALES) {
            lines.length = 0;
            const calls = record(draw, settings);
            const {size, zoom, icon} = radar;
            const scale = zoom * size / 500;
            const y = size / 2 - (at.hX + at.hY) * Math.SQRT1_2 * 4 * scale;
            const bars = calls.filter(([name]) => name === 'frame').map(([, , top, , height]) => top + height + size / 2);
            let floor = Math.max(y + 11 * scale * icon, ...bars);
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

    test('@verified 2026-12-25: the distance box of a node ends above the middle of its picture', () => {
        for (const settings of SCALES) {
            const calls = record(ctx => new DrawingUtils().drawDistanceIndicator(ctx, radar.size / 2, radar.size / 2, 60), settings);
            expect(Math.max(...calls.filter(([name]) => name === 'curve').map(c => c[4])), JSON.stringify(settings)).toBeLessThan(0);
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

describe('the icon size', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: doubled, %s and its labels are twice as large around the same point', (_, draw) => {
        const [px, py] = [(at.hY - at.hX) * Math.SQRT1_2 * 4, -(at.hX + at.hY) * Math.SQRT1_2 * 4];
        const around = calls => calls.map(([name, ...v]) => {
            const points = {curve: 4}[name] ?? 2;
            return [name, ...v.map((value, i) => i < points ? value - (i % 2 ? py : px) : value)];
        });
        expectScaled(around(record(draw, {icon: 2})), around(record(draw)), 2);
    });

    test.each([0.5, 1, 2])('@verified 2026-12-25: at a factor of %d the tier and the name sit under the health bar, not on it', (icon) => {
        for (const kind of ['a boss with its bar, tier and name', 'an enemy dot with its bar, tier and name']) {
            const calls = record(KINDS[kind], {icon});
            const bar = calls.find(c => c[0] === 'frame');
            const barBottom = bar[2] + bar[4];
            const labels = calls.filter(c => c[0] === 'text' && c[2] > bar[2] + bar[4] / 2 + 0.001);
            expect(labels.length).toBeGreaterThanOrEqual(3);
            for (const [, , baseline, font] of labels) expect(baseline - font * 0.72, kind).toBeGreaterThanOrEqual(barBottom);
        }
    });

    test.each(Object.entries(KINDS))('@verified 2026-12-25: halved, no label of %s is drawn under 6 px', (_, draw) => {
        const fonts = record(draw, {icon: 0.5}).filter(c => c[0] === 'text').map(c => c[3]);
        for (const font of fonts) expect(font).toBeGreaterThanOrEqual(6);
    });
});
