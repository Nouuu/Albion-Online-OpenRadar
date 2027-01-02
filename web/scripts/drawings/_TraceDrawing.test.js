import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));
const radar = vi.hoisted(() => ({settings: {}}));

vi.mock('../utils/SettingsSync.js', () => {
    const read = key => radar.settings[key] ?? registryDefault(key);
    return {default: {get: read, getBool: read, getNumber: read, getFloat: read, getJSON: read}};
});

const {RouteDrawing} = await import('./RouteDrawing.js');
const {TraceDrawing} = await import('./TraceDrawing.js');
const {RadarRenderer} = await import('../utils/RadarRenderer.js');

const PLAYER = {x: 100, y: -40};
const MAP_UNDER_THE_PLAYER = {hX: 100, hY: 40};
const TEN_METERS_TO_THE_SOUTH_EAST = {x: 110, y: -40};
const NOW = 100_000;

describe('synthetic: the trace behind the player', () => {
    beforeEach(() => {
        radar.settings = {};
        vi.spyOn(performance, 'now').mockReturnValue(NOW);
    });
    afterEach(() => vi.restoreAllMocks());

    const straightRide = (meters, secondsAgo = () => 0, from = 0) => Array.from({length: Math.floor((meters - from) / 1.2)}, (_, i) => {
        const ridden = from + i * 1.2;
        return {x: PLAYER.x + ridden, y: PLAYER.y, meters: ridden, at: NOW - secondsAgo(ridden) * 1000};
    });
    const rodeSecondsAgo = seconds => straightRide(6, () => seconds);

    function dotsOf(places, settings = {}) {
        radar.settings = settings;
        const ctx = createRecordingContext();
        const circles = [];
        let path = [];
        ctx.beginPath = () => { path = []; };
        ctx.arc = (x, y, radius) => path.push({x, y, radius});
        ctx.fill = () => circles.push(...path.map(circle => ({...circle, color: ctx.fillStyle, shown: ctx.globalAlpha})));
        new TraceDrawing().draw(ctx, places, MAP_UNDER_THE_PLAYER);
        const isEdge = ({color}) => color.startsWith('rgba');
        const edges = circles.filter(isEdge);
        return circles.filter(circle => !isEdge(circle)).map((dot, i) => ({...dot, edge: edges[i]}));
    }

    const spaces = dots => dots.slice(1).map(({x, y}, i) => Math.round(Math.hypot(x - dots[i].x, y - dots[i].y) * 1000) / 1000);
    const numbersOf = color => color.match(/[\d.]+/g).map(Number).map(Math.round);

    test('at 100 %, a dot of 1.8 px with a dark edge every 4 m, which are 16 px', () => {
        const dots = dotsOf(straightRide(18));
        expect(dots.map(({radius, edge}) => [radius, edge.radius, edge.color])).toEqual(Array(4).fill([1.8, 2.6, 'rgba(0,0,0,0.55)']));
        expect(spaces(dots)).toEqual([16, 16, 16]);
        expect([dots[0].edge.x, dots[0].edge.y]).toEqual([dots[0].x, dots[0].y]);
        expect([dots[0].x, dots[0].y].map(Math.round)).toEqual([261, 261]);
    });

    const ZOOMS = [0.1, 0.3, 0.5, 1, 1.7, 2, 3];
    const ICON_SIZES = [0.5, 1, 2];
    test.each(ZOOMS.flatMap(zoom => ICON_SIZES.map(icon => [zoom, icon])))('zoom %f, icon size %f: the same dot and the same space on the screen', (settingRadarZoom, settingRadarIconSize) => {
        const dots = dotsOf(straightRide(200), {settingRadarZoom, settingRadarIconSize});
        expect(new Set(dots.map(({radius, edge}) => `${radius} ${edge.radius}`))).toEqual(new Set(['1.8 2.6']));
        expect(dots.length).toBeGreaterThan(3);
        expect(new Set(spaces(dots))).toEqual(new Set([16]));
    });

    test('closer, the trace shows more detail: 13 m between two dots at 30 %, 4 at 100 %, 2 at 200 %', () => {
        const metersBetween = settingRadarZoom => spaces(dotsOf(straightRide(50), {settingRadarZoom}))[0] / (4 * settingRadarZoom);
        expect([0.3, 1, 2].map(metersBetween).map(Math.round)).toEqual([13, 4, 2]);
    });

    test.each([300, 1000])('a radar of %i px shows the same picture, larger or smaller', settingRadarSize => {
        const scale = settingRadarSize / 500;
        const expected = dotsOf(straightRide(50)).map(({x, y, radius}) => [x * scale, y * scale, radius * scale].map(Math.round));
        expect(dotsOf(straightRide(50), {settingRadarSize}).map(({x, y, radius}) => [x, y, radius].map(Math.round))).toEqual(expected);
    });

    test.each(ZOOMS)('zoom %f: no dot moves while the player rides on and the oldest places go', settingRadarZoom => {
        const all = straightRide(400);
        const placesOnScreen = places => dotsOf(places, {settingRadarZoom}).map(({x}) => Math.round(x * 100));
        const before = placesOnScreen(all.slice(0, 250));
        for (let passed = 1; passed < 15; passed++) {
            const now = placesOnScreen(all.slice(passed, 250 + passed));
            const kept = now.filter(x => x <= before.at(-1));
            expect(kept.length).toBeGreaterThan(5);
            expect(before.slice(-kept.length)).toEqual(kept);
        }
    });

    test('a jump adds no meter, so no dot stands between its two ends', () => {
        const places = [...straightRide(3.7), {x: 130, y: -40, meters: 3.6, at: NOW}, {x: 131.2, y: -40, meters: 4.8, at: NOW}];
        expect(dotsOf(places).map(({x}) => Math.round((x - 250) / 4 / Math.SQRT1_2 + 100))).toEqual([130]);
    });

    test('a recent dot is bright, an old one is darker and paler, and still there just before it goes', () => {
        const [fresh, oldest] = [0, 30].map(seconds => dotsOf(rodeSecondsAgo(seconds))[0]);
        expect([numbersOf(fresh.color), fresh.shown]).toEqual([[232, 236, 242], 0.95]);
        expect(numbersOf(oldest.color)).toEqual([131, 135, 143]);
        expect(oldest.shown).toBeCloseTo(0.7, 6);
        expect(dotsOf(rodeSecondsAgo(30.1))).toEqual([]);
    });

    test('the age shows most in the first seconds, where two passages are told apart', () => {
        const [now, quarter, end] = [0, 7.5, 30].map(seconds => dotsOf(rodeSecondsAgo(seconds))[0].shown);
        expect((now - quarter) / (now - end)).toBeCloseTo(0.5, 6);
    });

    test('the longest trace at a gallop is painted in a few strokes, whatever its number of dots', () => {
        const ctx = createRecordingContext();
        radar.settings = {settingRadarTraceSeconds: 300};
        new TraceDrawing().draw(ctx, straightRide(3600, meters => 300 - meters / 12), MAP_UNDER_THE_PLAYER);
        const count = method => ctx.calls.filter(([name]) => name === method).length;
        expect(count('arc')).toBeGreaterThan(30);
        expect(count('fill')).toBeLessThan(50);
    });

    test.each([0.1, 1, 3])('zoom %f: a dot out of the radar costs nothing, every dot inside is there', settingRadarZoom => {
        const ride = straightRide(3600);
        const dots = dotsOf(ride, {settingRadarZoom});
        const isInside = ({x, y}) => Math.max(Math.abs(x - 250), Math.abs(y - 250)) <= 250;
        const metersToTheCorner = 250 * Math.SQRT2 / (4 * settingRadarZoom);
        expect(dots.filter(isInside)).toHaveLength(Math.floor(metersToTheCorner * settingRadarZoom / 4));
        expect(dots.length).toBeLessThan(dots.filter(isInside).length + 3);
    });

    test('a change of the time applies to the dots already there', () => {
        const ride = straightRide(80, meters => (80 - meters) * 2);
        const dotsWith = settingRadarTraceSeconds => dotsOf(ride, {settingRadarTraceSeconds}).length;
        expect([10, 30, 120, 300].map(dotsWith)).toEqual([1, 3, 15, 19]);
    });

    test.each([['Pale', [232, 236, 242]], ['Pink', [255, 91, 224]], ['Violet', [166, 107, 255]], ['Turquoise', [31, 224, 200]]])('the color %s applies to the dots already there', (settingRadarTraceColor, color) => {
        expect(dotsOf(rodeSecondsAgo(0), {settingRadarTraceColor}).map(dot => numbersOf(dot.color))).toEqual([color]);
    });

    test('with the switch off nothing is drawn, on again the trace is back as it would be', () => {
        const ride = straightRide(50);
        expect(dotsOf(ride, {settingRadarTrace: false})).toEqual([]);
        expect(dotsOf(ride, {settingRadarTrace: true})).toHaveLength(12);
    });

    test('it lies under the line of the Route', () => {
        const nothing = {draw() {}, invalidate() {}};
        const way = [PLAYER, TEN_METERS_TO_THE_SOUTH_EAST];
        const still = {line: {points: way, pieces: [{attacked: false, points: way}]}, lineBefore: null, shownAt: () => 1};
        const handlers = {
            routeHandler: {still, signs: []},
            traceHandler: {places: straightRide(6)},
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
