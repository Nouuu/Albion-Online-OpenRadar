// synthetic: zone ids picked by hand. Reads the real zones.json and the shipped
// web/images/Maps folder; only canvas, settings and image cache are stubbed.

import {describe, test, expect, beforeAll, beforeEach, vi} from 'vitest';
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import sharp from 'sharp';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {OperationCodes} from '../utils/OperationCodes.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getFloat: vi.fn(() => null),
        getNumber: vi.fn(() => 500),
        getJSON: vi.fn(() => null),
    },
}));

vi.mock('../utils/ImageCache.js', () => ({
    default: {
        GetPreloadedImage: vi.fn(() => ({width: 800, height: 800})),
        preloadImageAndAddToList: vi.fn(() => Promise.resolve()),
    },
}));

const {MapDrawing} = await import('./MapsDrawing.js');
const zonesDatabase = (await import('../data/ZonesDatabase.js')).default;
const imageCache = (await import('../utils/ImageCache.js')).default;
const EventRouter = await import('../core/EventRouter.js');
const {MobsHandler} = await import('../handlers/MobsHandler.js');
const {HarvestablesHandler} = await import('../handlers/HarvestablesHandler.js');
const {ChestsHandler} = await import('../handlers/ChestsHandler.js');

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, '..', '..');

function buildCtx() {
    return {
        width: 500,
        height: 500,
        fillStyle: '',
        fillRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        scale: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        drawImage: vi.fn(),
    };
}

function drawAt(zoneId, x, y) {
    const ctx = buildCtx();
    const drawing = new MapDrawing();
    drawing.getZoomLevel = vi.fn(() => 1.0);
    drawing.getCanvasCenter = vi.fn(() => 250);
    drawing.draw(ctx, {id: zoneId, hX: x, hY: -y});
    return ctx;
}

function requestedSrc(zoneId) {
    drawAt(zoneId, 0, 0);
    return imageCache.GetPreloadedImage.mock.calls[0][0];
}

beforeAll(() => {
    zonesDatabase.zones = JSON.parse(readFileSync(join(webRoot, 'ao-bin-dumps', 'zones.json'), 'utf8'));
});

beforeEach(() => {
    vi.clearAllMocks();
    zonesDatabase.clearAllMistOverrides();
});

describe('MapsDrawing requests the image shipped on disk', () => {
    test.each([
        ['Avalon road', 'TNL-201', 'TNL-001'],
        ['numbered passage', 'PSG-0039#2', 'PSG-0039'],
        ['zone whose id equals its file prefix', '1000', '1000'],
        ['Knightfall Abbey', '@MISTSDUNGEON@abc', 'DNG-MISTS-UND-WIP-01-01'],
    ])('%s %s', (_label, zoneId, imageName) => {
        const src = requestedSrc(zoneId);

        expect(src).toBe(`/images/Maps/${imageName}.webp`);
    });

    test.each([
        ['Mists with a known origin, before their first landmark', '@MISTS@abc', '3316'],
        ['Mists entered before the radar started', '@MISTS@def', null],
        ['random dungeon', '@RANDOMDUNGEON@abc', null],
        ['island entered before the radar started', '@ISLAND@abc', null],
    ])('%s: no map, so no image is requested', (_label, id, origin) => {
        if (origin) zonesDatabase.setMistOverride(id, origin);

        const ctx = drawAt(id, 0, 0);

        expect(imageCache.GetPreloadedImage).not.toHaveBeenCalled();
        expect(imageCache.preloadImageAndAddToList).not.toHaveBeenCalled();
        expect(ctx.drawImage).not.toHaveBeenCalled();
    });

    test('every zone but one test zone has its image, and every image has its zone', () => {
        const slots = Object.values(zonesDatabase.zones).flatMap(zone => zone.slots ?? []);
        const heights = zone => [...new Set(slots.filter(([, , , half]) => half === zone.bounds.max[0]).map(([, , height]) => height))];
        const wanted = new Set(Object.entries(zonesDatabase.zones).flatMap(([id, zone]) => zone.landmarks && !zone.slots
            ? heights(zone).map(height => `${id}-${height}.webp`) : [`${zonesDatabase.getMapImageName(id)}.webp`]));
        const shipped = new Set(readdirSync(join(webRoot, 'images', 'Maps')));

        expect([...wanted].filter(name => !shipped.has(name))).toEqual(['1900-DynamicTest.webp']);
        expect([...shipped].filter(name => !wanted.has(name))).toEqual([]);
    });

    test('every image is a square: it covers the whole square of its zone', async () => {
        const folder = join(webRoot, 'images', 'Maps');
        const sizes = await Promise.all(readdirSync(folder).map(async name => ({name, ...await sharp(join(folder, name)).metadata()})));

        expect(sizes.filter(({width, height}) => width !== height).map(({name}) => name)).toEqual([]);
    });
});

// pcap-derived
test('@verified 2026-12-27: the messages of a Mist draw its plan, then its camp over it', async () => {
    installRealDatabasesOnWindow();
    const map = {id: '0220', hX: 0, hY: 0};
    const mobsHandler = new MobsHandler();
    EventRouter.init({handlers: {mobsHandler, harvestablesHandler: new HarvestablesHandler(mobsHandler), chestsHandler: new ChestsHandler()}, map});
    EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@x', 9: [0, 0]}, vi.fn());

    const {messages} = await loadFixture('mists', 'camp');
    messages.forEach(({parameters}) => EventRouter.onEvent(normalizeParams(parameters)));
    const ctx = drawAt(map.id, 0, 0);

    expect(mobsHandler.mobsList).toHaveLength(1);
    expect(imageCache.GetPreloadedImage.mock.calls.map(([src]) => src)).toEqual(['/images/Maps/MISTS-013.webp', '/images/Maps/MISTS-M-PVE-UND-CAMP-03-16.webp']);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
});

describe('MapsDrawing puts the player on the right pixel', () => {
    // pcap-derived positions
    test.each([
        ['player island', 'ISLAND-PLAYER-SWAMP-0001f', 172.2, 71.0],
        ['Knightfall Abbey', '@MISTSDUNGEON@abc', 106.2, 200.7],
        ['Avalon road', 'TNL-032', -429.7, 281.5],
        ['city market', '0007', -4.8, 99.3],
        ["smuggler's den", 'BLACKBANK-2342', -31.2, 1.6],
    ])('%s', (_label, zoneId, x, y) => {
        const ctx = drawAt(zoneId, x, y);

        const [, left, top, width, height] = ctx.drawImage.mock.calls[0];
        const [shiftX, shiftY] = ctx.translate.mock.calls.at(-1);
        const {bounds} = zonesDatabase.zones[zonesDatabase.getMapImageName(zoneId)];
        const side = bounds.max[0] - bounds.min[0];
        expect((-shiftX - left) / width).toBeCloseTo((x - bounds.min[0]) / side, 6);
        expect((-shiftY - top) / height).toBeCloseTo((y - bounds.min[1]) / side, 6);
    });
});
