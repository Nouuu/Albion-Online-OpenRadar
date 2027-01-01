// pcap-derived: router/change-cluster-bz.json (zone 0317, black), router/change-cluster.json (zone "0000", safe),
// players/spawn.json and harvestables/batch-spawn.json, replayed through real handlers and EventRouter.
import {describe, test, expect, beforeAll, beforeEach, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {loadCast, receive} from '../__fixtures__/fishingCast.js';
import * as EventRouter from '../core/EventRouter.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {OperationCodes} from './OperationCodes.js';

const here = dirname(fileURLToPath(import.meta.url));
const zonesJsonPath = join(here, '..', '..', 'ao-bin-dumps', 'zones.json');

function allTrue() {
    return {e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)};
}

vi.mock('./SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(),
        getFloat: vi.fn(),
        getNumber: vi.fn(),
        getJSON: vi.fn(() => allTrue()),
    },
}));

vi.mock('./ImageCache.js', () => ({
    default: {
        GetPreloadedImage: vi.fn(() => null),
        preloadImageAndAddToList: vi.fn(() => Promise.resolve()),
    },
}));

const {RadarRenderer} = await import('./RadarRenderer.js');
const {DrawingUtils} = await import('./DrawingUtils.js');
const {HarvestablesDrawing} = await import('../drawings/HarvestablesDrawing.js');
const {HarvestablesHandler} = await import('../handlers/HarvestablesHandler.js');
const {MobsHandler} = await import('../handlers/MobsHandler.js');
const {PlayersHandler} = await import('../handlers/PlayersHandler.js');
const {FishingHandler} = await import('../handlers/FishingHandler.js');
const {FishingDrawing} = await import('../drawings/FishingDrawing.js');
const settingsSync = (await import('./SettingsSync.js')).default;

beforeAll(() => {
    zonesDatabase.zones = JSON.parse(readFileSync(zonesJsonPath, 'utf8'));
});

function makeCanvas(size = 500) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
}

const DEFAULT_BOOL = {
    settingRadarHudZoneInfo: true,
    settingRadarHudStats: true,
    settingAlertBorder: false,
    settingAlertFlash: false,
    settingAlertSound: false,
    settingPlayersDetect: true,
};

function mockSettings({bool = {}, float = {}, number = {}} = {}) {
    const bools = {...DEFAULT_BOOL, ...bool};
    settingsSync.getBool.mockImplementation(key => bools[key] ?? false);
    settingsSync.getFloat.mockImplementation(key => float[key] ?? 1);
    settingsSync.getNumber.mockImplementation(key => number[key] ?? 500);
}

describe('RadarRenderer HUD gates and zone guard', () => {
    let map;
    let handlers;
    let renderer;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        EventRouter.reset();
        zonesDatabase.clearAllMistOverrides();

        map = {id: -1, hX: 0, hY: 0};
        handlers = {playersHandler: new PlayersHandler(), fishingHandler: new FishingHandler()};
        renderer = new RadarRenderer({handlers, drawings: {fishingDrawing: new FishingDrawing()}, drawingUtils: new DrawingUtils()});
        renderer.setMap(map);
        ctx = createRecordingContext(makeCanvas(500));
        renderer.contexts = {uiCanvas: ctx};

        EventRouter.init({handlers, map, radarRenderer: renderer});
    });

    // @verified 2026-09-24: pcap-derived. router/change-cluster-bz.json sets zone 0317 (black); players/spawn.json
    // feeds 8 passive players who all count as threats in a black zone, arming the border and the flash.
    test('zone info and stats off leaves only rings, threat border and flash', async () => {
        mockSettings({bool: {
            settingRadarHudZoneInfo: false, settingRadarHudStats: false,
            settingAlertBorder: true, settingAlertFlash: true,
        }});

        const bz = await loadFixture('router', 'change-cluster-bz');
        EventRouter.onResponse(normalizeParams(bz.messages[0].parameters), vi.fn());
        expect(map.id).toBe('0317');

        const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(1000);
        const spawn = await loadFixture('players', 'spawn');
        for (const message of spawn.messages) {
            EventRouter.onEvent(normalizeParams(message.parameters));
        }
        nowSpy.mockReturnValue(1150);

        renderer.renderUI();

        const strokeRects = ctx.calls.filter(c => c[0] === 'strokeRect');
        expect(strokeRects).toEqual([['strokeRect', 3, 3, 494, 494]]);

        const fillRects = ctx.calls.filter(c => c[0] === 'fillRect');
        expect(fillRects).toEqual([['fillRect', 0, 0, 500, 500]]);

        expect(ctx.calls.some(c => (c[0] === 'fillRect' || c[0] === 'strokeRect') && c[1] === 10 && c[2] === 10)).toBe(false);
        expect(ctx.calls.some(c => c[0] === 'fillText' && c[1] === '10m')).toBe(true);

        nowSpy.mockRestore();
    });

    // @verified 2026-09-24: zone info alone off leaves the stats box (y=10, x!=10) intact.
    test('zone info off alone hides only the zone box', () => {
        renderer.setMap({id: '0317'});
        mockSettings({bool: {settingRadarHudZoneInfo: false, settingRadarHudStats: true}});

        renderer.renderUI();

        expect(ctx.calls.some(c => c[0] === 'strokeRect' && c[1] === 10 && c[2] === 10)).toBe(false);
        expect(ctx.calls.some(c => c[0] === 'strokeRect' && c[2] === 10 && c[1] !== 10)).toBe(true);
    });

    test('@verified 2026-12-27: the zone box of a Mist gives its tier once a creature of the Mists is received', async () => {
        mockSettings();
        installRealDatabasesOnWindow();
        handlers.mobsHandler = new MobsHandler();
        const {messages} = await loadFixture('mists', 'faction-mobs');
        EventRouter.onResponse({253: OperationCodes.Join, 8: '0220', 9: [0, 0]}, vi.fn());
        EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@x', 9: [0, 0]}, vi.fn());
        const box = () => {
            ctx.calls.length = 0;
            renderer.renderUI();
            return ctx.calls.filter(c => c[0] === 'fillText').map(c => String(c[1])).find(text => text.startsWith('Mist of'));
        };

        expect(box()).not.toContain('(T');
        EventRouter.onEvent(normalizeParams(messages[0].parameters));
        expect(box()).toContain('Mist of Falsestep Marsh (T5)');
    });

    test('@verified 2026-12-27: pcap-derived: the waves and the band of a bite are drawn before the corner boxes', async () => {
        mockSettings({bool: {settingResourcesFishingOdds: true, settingResourcesFishingBiteWaves: true}});
        EventRouter.onResponse({253: OperationCodes.Join, 8: '0220', 9: [0, 0]}, vi.fn());
        renderer.renderUI();
        expect(ctx.calls.filter(c => c[0] === 'fill')).toEqual([]);

        (await loadCast('win-t5-rare')).slice(0, 4).forEach(receive);
        ctx.calls.length = 0;
        renderer.renderUI();

        const order = ctx.calls.filter(c => c[0] === 'fill' || c[0] === 'fillText').map(c => String(c[1]));
        const zoneBox = order.findIndex(text => text.startsWith('Falsestep Marsh'));
        expect(order.lastIndexOf('evenodd')).toBeLessThan(order.indexOf('BITE!'));
        expect(order.indexOf('BITE!')).toBeLessThan(zoneBox);
        expect(order).toContain('27%');
    });

    // @verified 2026-10-10: zone info off draws no zone name text, the counters stay.
    test('zone info off draws no zone name fillText', () => {
        renderer.setMap({id: '0317'});
        mockSettings({bool: {settingRadarHudZoneInfo: false, settingRadarHudStats: true}});

        renderer.renderUI();

        const texts = ctx.calls.filter(c => c[0] === 'fillText').map(c => String(c[1]));
        expect(texts.some(text => text.includes(zonesDatabase.getZone('0317').name))).toBe(false);
        expect(texts.some(text => text.includes('resources'))).toBe(true);
    });

    // @verified 2026-09-24: stats alone off leaves the zone box (10,10) intact.
    test('stats off alone hides only the stats box', () => {
        renderer.setMap({id: '0317'});
        mockSettings({bool: {settingRadarHudZoneInfo: true, settingRadarHudStats: false}});

        renderer.renderUI();

        expect(ctx.calls.some(c => c[0] === 'strokeRect' && c[1] === 10 && c[2] === 10)).toBe(true);
        expect(ctx.calls.some(c => c[0] === 'strokeRect' && c[2] === 10 && c[1] !== 10)).toBe(false);
    });

    // @verified 2026-10-10: stats off draws no counter text, the zone name stays.
    test('stats off draws no counter fillText', () => {
        renderer.setMap({id: '0317'});
        mockSettings({bool: {settingRadarHudZoneInfo: true, settingRadarHudStats: false}});

        renderer.renderUI();

        const texts = ctx.calls.filter(c => c[0] === 'fillText').map(c => String(c[1]));
        expect(texts.some(text => /players|resources|mobs/.test(text))).toBe(false);
        expect(texts.some(text => text.includes(zonesDatabase.getZone('0317').name))).toBe(true);
    });

    // @verified 2026-10-10: pcap-derived. players/spawn.json in zone 0317 holds 8 players; Max players caps the
    // list cards, not the HUD count, and detection off drops the players row.
    test.each([
        [true, '👥 8 players'],
        [false, null],
    ])('stats box after players/spawn.json with detection %s and Max players 2 reads %s', async (detect, row) => {
        mockSettings({
            bool: {settingPlayersDetect: detect, settingPlayersPassive: true, settingPlayersFaction: true, settingPlayersHostile: true},
            number: {settingPlayersMaxDisplayed: 2},
        });
        const bz = await loadFixture('router', 'change-cluster-bz');
        EventRouter.onResponse(normalizeParams(bz.messages[0].parameters), vi.fn());
        const spawn = await loadFixture('players', 'spawn');
        for (const message of spawn.messages) {
            EventRouter.onEvent(normalizeParams(message.parameters));
        }

        renderer.renderStatsBox(ctx);

        const texts = ctx.calls.filter(c => c[0] === 'fillText').map(c => String(c[1]));
        if (row) expect(texts).toContain(row);
        else expect(texts.some(text => text.includes('players'))).toBe(false);
        expect(texts.some(text => text.includes('resources'))).toBe(true);
    });

    // @verified 2026-09-24: pcap-derived. router/change-cluster.json message[0] carries zone "0000", a valid
    // zone id distinct from the -1 sentinel, and must draw the zone box.
    test('zone "0000" draws the zone box', async () => {
        mockSettings();
        const fix = await loadFixture('router', 'change-cluster');
        EventRouter.onResponse(normalizeParams(fix.messages[0].parameters), vi.fn());
        expect(map.id).toBe('0000');

        renderer.renderZoneInfo(ctx);

        expect(ctx.calls.some(c => c[0] === 'strokeRect' && c[1] === 10 && c[2] === 10)).toBe(true);
    });

    const zoneTexts = () => ctx.calls.filter(c => c[0] === 'fillText').map(c => String(c[1]));

    // pcap-derived
    test('event 521 puts the time left on the zone name line', async () => {
        mockSettings();
        EventRouter.onResponse({253: OperationCodes.Join, 8: '0344', 9: [0, 0]}, vi.fn());
        EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@x', 9: [0, 0]}, vi.fn());
        const fix = await loadFixture('router', 'patch-2026-10-12');
        EventRouter.onEvent(normalizeParams(fix.messages.find(m => m.parameters['252'] === 521).parameters));
        const clock = vi.spyOn(Date, 'now').mockReturnValue(zonesDatabase.getMistClosingTime(map.id) - 754000);

        renderer.renderZoneInfo(ctx);

        expect(zoneTexts()).toEqual([expect.stringMatching(/^Mist of .+ ⏳ 12:34$/)]);
        clock.mockRestore();
    });

    // synthetic
    test.each([
        ['no closing time', undefined],
        ['an unreadable closing time', NaN],
        ['a closing time that comes back empty from the session', null],
        ['a closing time that is reached', 1_000_000],
    ])('%s draws the zone name alone', (_, closesAt) => {
        const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
        mockSettings();
        map.id = '0317';
        zonesDatabase.setMistClosingTime('0317', closesAt);

        renderer.renderZoneInfo(ctx);

        expect(zoneTexts()[0]).not.toContain('⏳');
        clock.mockRestore();
    });

    describe('what the radar does not know', () => {
        const LIMIT = 'Alerts only for hostile players';
        const join = zone => EventRouter.onResponse({253: OperationCodes.Join, 8: zone, 9: [0, 0]}, vi.fn());

        const boxTexts = ({calls}) => calls.filter(([name, , x]) => name === 'fillText' && x === 18);

        function boxLines(settingRadarHudZoneInfo) {
            mockSettings({bool: {settingRadarHudZoneInfo, settingRadarHudStats: false}});
            ctx.calls.length = 0;
            renderer.renderUI();
            return boxTexts(ctx).map(([, text]) => text);
        }

        test.each([['on', true], ['off', false]])('synthetic: the Unknown zone is said, and the radar asks for its map, with the Zone info box %s', (_, isShown) => {
            expect(boxLines(isShown)).toEqual(['Zone unknown ❔', 'Open this zone\'s map in game', LIMIT]);
        });

        test('pcap-derived, synthetic zone before: a Mist entered from Brecilien gives its tier and its time left while the choice was not seen, and only the warning with the Zone info box off', async () => {
            installRealDatabasesOnWindow();
            handlers.mobsHandler = new MobsHandler();
            const [entry, joined] = (await loadFixture('mists', 'unseen-origin')).messages;
            const tier7Mob = (await loadFixture('mists', 'faction-mobs')).messages[3];
            joined.parameters['4'] = '5001';
            for (const {kind, parameters} of [entry, joined, tier7Mob]) EventRouter.route(kind, normalizeParams(parameters), vi.fn());
            const clock = vi.spyOn(Date, 'now').mockReturnValue(zonesDatabase.getMistClosingTime(map.id) - 754000);

            expect(boxLines(true)).toEqual(['Mist of Brecilien (T7) ❔ ⏳ 12:34', 'PvP type unknown', LIMIT]);
            expect(boxLines(false)).toEqual(['PvP type unknown ❔', LIMIT]);
            clock.mockRestore();
        });

        test.each([
            ['a Knightfall Abbey', '@MISTSDUNGEON@c21e6e24', 'Knightfall Abbey ❔'],
            ['a random dungeon', '@RANDOMDUNGEON@75f0cd5b', 'Dungeon ❔'],
            ['a zone that is not in the zone data', '9999', '9999 ❔'],
        ])('synthetic: %s is named, and only the warning stays with the Zone info box off', (_, zone, name) => {
            join(zone);

            expect(boxLines(true)).toEqual([name, 'PvP type unknown', LIMIT]);
            expect(boxLines(false)).toEqual(['PvP type unknown ❔', LIMIT]);
        });

        test.each([
            [300, [16, 26, 36], 37],
            [500, [16, 32, 48], 58],
            [1000, [16, 32, 48], 58],
        ])('synthetic: on a radar of %i px the white box holds its three lines', (size, lines, height) => {
            mockSettings({bool: {settingRadarHudStats: false}});
            const canvas = createRecordingContext(makeCanvas(size));
            renderer.contexts = {uiCanvas: canvas};
            join('@MISTSDUNGEON@c21e6e24');

            renderer.renderUI();

            expect(boxTexts(canvas).map(([, , , y]) => y)).toEqual(lines);
            const widest = 18 + canvas.measureText(LIMIT).width + 8;
            expect(canvas.calls.filter(([name]) => name === 'strokeRect')).toEqual([['strokeRect', 10, 10, widest - 10, height]]);
            expect([canvas.strokeStyle, canvas.fillStyle]).toEqual(['#ffffff', '#ffffff']);
        });
    });
});

describe('RadarRenderer and DrawingUtils single zoom source', () => {
    let renderer;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        renderer = new RadarRenderer({handlers: {fishingHandler: new FishingHandler()}, drawings: {}, drawingUtils: new DrawingUtils()});
    });

    // @verified 2026-09-24: getZoomLevel is the single zoom source, no innerWidth override.
    test('getZoomLevel ignores innerWidth and returns the registry zoom', () => {
        window.innerWidth = 390;
        mockSettings({float: {settingRadarZoom: 2}});

        expect(renderer.drawingUtils.getZoomLevel()).toBe(2);
    });

    function ringsAt(size, zoom) {
        mockSettings({float: {settingRadarZoom: zoom}, number: {settingRadarSize: size}});
        const canvas = createRecordingContext(makeCanvas(size));
        renderer.renderDistanceRings(canvas);
        const labels = canvas.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
        return Object.fromEntries(canvas.calls.filter(c => c[0] === 'arc').map((c, i) => [labels[i], c[3]]));
    }

    test.each([[400, 1], [500, 1], [500, 0.5], [1000, 1], [1000, 0.5]])('@verified 2026-12-25: radar %i px, zoom %d: an entity 10 m away sits on the 10 m ring', (size, zoom) => {
        const rings = ringsAt(size, zoom);
        const units = renderer.drawingUtils.metersToGameUnits(10);
        const point = renderer.drawingUtils.transformPoint(units, 0);

        expect(renderer.drawingUtils.convertGameUnitsToMeters(units)).toBe(10);
        expect(rings['10m']).toBeCloseTo(Math.hypot(point.x - size / 2, point.y - size / 2), 6);
        expect(rings['5m']).toBeCloseTo(rings['10m'] / 2, 6);
    });

    test('@verified 2026-12-25: a ring that does not fit in the radar is not drawn, whatever the window width', () => {
        window.innerWidth = 390;
        expect(Object.keys(ringsAt(500, 1))).toEqual(['5m', '10m', '20m']);
        expect(Object.keys(ringsAt(500, 1.5))).toEqual(['5m', '10m']);
        expect(Object.keys(ringsAt(500, 3))).toEqual(['5m']);
    });

    test.each([300, 500, 1000])('@verified 2026-12-25: radar %i px, any zoom: ring labels stay inside the radar, off the player dot and apart from each other', (size) => {
        for (const zoom of [0.1, 0.2, 0.3, 0.4, 0.5, 1, 2, 3]) {
            mockSettings({float: {settingRadarZoom: zoom}, number: {settingRadarSize: size}});
            const canvas = createRecordingContext(makeCanvas(size));
            let free = size / 2 + size / 100;
            canvas.fillText = (text, x) => {
                const width = canvas.measureText(text).width;
                const start = canvas.textAlign === 'right' ? x - width : x;
                expect(start, `${text} at zoom ${zoom}`).toBeGreaterThanOrEqual(free);
                free = start + width;
            };
            renderer.renderDistanceRings(canvas);
            expect(free).toBeLessThan(size);
        }
    });

    test('@verified 2026-12-25: a larger radar keeps the zone box and the counters at their size, in their corners', () => {
        renderer.setMap({id: '3305'});
        const boxes = size => {
            const canvas = createRecordingContext(makeCanvas(size));
            renderer.contexts = {uiCanvas: canvas};
            mockSettings({number: {settingRadarSize: size}});
            renderer.renderUI();
            expect(canvas.calls.filter(c => c[0] === 'scale')).toEqual([]);
            return canvas.calls.filter(c => c[0] === 'fillRect').map(c => c.slice(1));
        };
        const [zone, stats] = boxes(500);
        expect(boxes(1000)).toEqual([zone, [stats[0] + 500, ...stats.slice(1)]]);
    });

    // @verified 2026-09-24: pcap-derived. harvestables/batch-spawn.json fed through the real handler; doubling
    // the registry zoom must double every drawn entity's pixel offset from the canvas center.
    test('harvestable draw offsets from center double when zoom doubles', async () => {
        installRealDatabasesOnWindow();
        const handler = new HarvestablesHandler();
        const fixture = await loadFixture('harvestables', 'batch-spawn');
        for (const message of fixture.messages) {
            handler.newSimpleHarvestableObject(normalizeParams(message.parameters));
        }

        const drawing = new HarvestablesDrawing();
        drawing.interpolate(handler.harvestableList, 0, 0, 1);

        mockSettings({float: {settingRadarZoom: 1}});
        const ctxZoom1 = createRecordingContext(makeCanvas(500));
        drawing.invalidate(ctxZoom1, handler.harvestableList);
        const arcsZoom1 = ctxZoom1.calls.filter(c => c[0] === 'arc');

        mockSettings({float: {settingRadarZoom: 2}});
        const ctxZoom2 = createRecordingContext(makeCanvas(500));
        drawing.invalidate(ctxZoom2, handler.harvestableList);
        const arcsZoom2 = ctxZoom2.calls.filter(c => c[0] === 'arc');

        expect(arcsZoom1.length).toBeGreaterThan(0);
        expect(arcsZoom2).toHaveLength(arcsZoom1.length);

        const center = 250;
        for (let i = 0; i < arcsZoom1.length; i++) {
            const [, x1, y1] = arcsZoom1[i];
            const [, x2, y2] = arcsZoom2[i];
            expect(x2 - center).toBeCloseTo((x1 - center) * 2, 5);
            expect(y2 - center).toBeCloseTo((y1 - center) * 2, 5);
        }
    });
});
