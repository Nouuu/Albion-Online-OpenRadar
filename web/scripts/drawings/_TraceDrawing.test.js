import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));
const radar = vi.hoisted(() => ({settings: {}}));

vi.mock('../utils/SettingsSync.js', () => {
    const read = key => radar.settings[key] ?? registryDefault(key);
    return {default: {getBool: read, getNumber: read, getFloat: read, getJSON: read}};
});

const {RouteDrawing} = await import('./RouteDrawing.js');
const {TraceDrawing} = await import('./TraceDrawing.js');
const {RadarRenderer} = await import('../utils/RadarRenderer.js');

const PLAYER = {x: 100, y: -40};
const MAP_UNDER_THE_PLAYER = {hX: 100, hY: 40};
const TEN_METERS_TO_THE_SOUTH_EAST = {x: 110, y: -40};
const NOW = 100_000;

describe('synthetic: the trace behind the player', () => {
    const dot = seconds => ({...TEN_METERS_TO_THE_SOUTH_EAST, at: NOW - seconds * 1000});

    beforeEach(() => {
        radar.settings = {};
        vi.spyOn(performance, 'now').mockReturnValue(NOW);
    });
    afterEach(() => vi.restoreAllMocks());

    function dotsOf(trace, settings) {
        const ctx = createRecordingContext();
        radar.settings = settings;
        const dots = [];
        ctx.arc = (x, y, radius) => dots.push({x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, radius, shown: ctx.globalAlpha});
        new TraceDrawing().draw(ctx, trace, MAP_UNDER_THE_PLAYER);
        return dots;
    }

    test('each place ridden is a pale dot with a dark edge, at its place on the map', () => {
        const [edge, pale] = dotsOf([dot(1)], {});
        expect([edge.x, edge.y, pale.x, pale.y]).toEqual([278.3, 278.3, 278.3, 278.3]);
        expect([edge.radius, pale.radius]).toEqual([2.6, 1.8]);
    });

    test('it follows the radar size, the zoom and the icon size', () => {
        const [, pale] = dotsOf([dot(1)], {settingRadarSize: 1000, settingRadarZoom: 2, settingRadarIconSize: 0.5});
        expect(pale.radius).toBeCloseTo(3.6, 6);
    });

    test('it fades with age until nothing at 30 s', () => {
        const shown = dotsOf([dot(30), dot(20), dot(10), dot(0)], {}).filter((_, i) => i % 2).map(dot => Math.round(dot.shown * 100) / 100);
        expect(shown).toEqual([0, 0.28, 0.57, 0.85]);
    });

    test('it lies under the line of the Route', () => {
        const nothing = {draw() {}, invalidate() {}};
        const way = [PLAYER, TEN_METERS_TO_THE_SOUTH_EAST];
        const still = {line: {points: way, pieces: [{attacked: false, points: way}]}, lineBefore: null, shownAt: () => 1};
        const handlers = {
            routeHandler: {still, signs: [], trace: {dots: [dot(1)]}},
            treasuresHandler: {treasureList: []},
            harvestablesHandler: {}, mobsHandler: {}, chestsHandler: {}, wispCageHandler: {}, fishingHandler: {}, dungeonsHandler: {},
            playersHandler: {getFilteredPlayers: () => []},
        };
        const drawings = {
            traceDrawing: new TraceDrawing(), routeDrawing: new RouteDrawing(),
            mapsDrawing: nothing, harvestablesDrawing: nothing, mobsDrawing: nothing, chestsDrawing: nothing, playersDrawing: nothing,
            wispCageDrawing: nothing, mistsWispDrawing: nothing, fishingDrawing: nothing, dungeonsDrawing: nothing, treasuresDrawing: nothing,
        };
        const renderer = new RadarRenderer({handlers, drawings});
        renderer.map = MAP_UNDER_THE_PLAYER;
        renderer.contexts = {drawCanvas: createRecordingContext()};

        renderer.render();

        const names = renderer.contexts.drawCanvas.calls.map(([name]) => name);
        expect(names.lastIndexOf('fill')).toBeLessThan(names.indexOf('stroke'));
    });
});
