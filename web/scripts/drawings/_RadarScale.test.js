// synthetic: one entity per kind drawn through its real drawing on a recording context, compared between radar sizes, zooms and icon sizes.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';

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

    const local = (calls, factor) => {
        const [px, py] = [(at.hX * -0.785398 - at.hY * -0.785398) * 4 * factor, (at.hX * -0.785398 + at.hY * -0.785398) * 4 * factor];
        const PAIRS = {moveTo: 1, lineTo: 1, curve: 2, arc: 1, rect: 1, frame: 1, image: 1, text: 1};
        return calls.map(([name, ...values]) => [name, ...values.map((v, i) => i < PAIRS[name] * 2 ? v - (i % 2 ? py : px) : v)]);
    };

    test.each(Object.entries(KINDS))('@verified 2026-12-25: far out, %s stops shrinking, icon and labels together', (_, draw) => {
        expectScaled(local(record(draw, {zoom: 0.1}), 0.1), local(record(draw, {zoom: 0.7}), 0.7), 1);
    });
});

describe('the icon size', () => {
    test.each(Object.entries(KINDS))('@verified 2026-12-25: doubled, %s and its labels are twice as large around the same point', (_, draw) => {
        const [px, py] = [(at.hX * -0.785398 - at.hY * -0.785398) * 4, (at.hX * -0.785398 + at.hY * -0.785398) * 4];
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
