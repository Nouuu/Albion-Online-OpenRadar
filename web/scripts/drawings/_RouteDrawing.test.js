import {beforeEach, describe, expect, test, vi} from 'vitest';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));
const radar = vi.hoisted(() => ({settings: {}}));

vi.mock('../utils/SettingsSync.js', () => {
    const read = key => radar.settings[key] ?? registryDefault(key);
    return {default: {getBool: read, getNumber: read, getFloat: read, getJSON: read}};
});

const {RouteDrawing} = await import('./RouteDrawing.js');

const PLAYER = {x: 100, y: -40};
const MAP_UNDER_THE_PLAYER = {hX: 100, hY: 40};
const TEN_METERS_TO_THE_SOUTH_EAST = {x: 110, y: -40};
const THEN_TEN_TO_THE_NORTH_EAST = {x: 110, y: -30};

const WAY = [PLAYER, TEN_METERS_TO_THE_SOUTH_EAST, THEN_TEN_TO_THE_NORTH_EAST];

const lineOf = points => ({points, pieces: [{attacked: false, points}]});
const stillWith = parts => ({line: lineOf(WAY), lineBefore: null, shownAt: () => 1, ...parts});

function draw(settings = {}, still = stillWith({})) {
    radar.settings = settings;
    const ctx = createRecordingContext();
    const strokes = [];
    const stroke = ctx.stroke;
    ctx.stroke = () => {
        strokes.push({color: ctx.strokeStyle, width: ctx.lineWidth, shown: ctx.globalAlpha});
        stroke();
    };
    new RouteDrawing().draw(ctx, {still}, MAP_UNDER_THE_PLAYER);
    const points = ctx.calls.filter(([name]) => name === 'moveTo' || name === 'lineTo').map(([, x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    return {points, strokes, calls: ctx.calls};
}

describe('synthetic: the line of the Route', () => {
    beforeEach(() => {
        radar.settings = {};
    });

    test('it leaves from the middle of the radar, south-east is down to the right, north-east is up to the right', () => {
        expect(draw().points.slice(0, 3)).toEqual([[250, 250], [278.3, 278.3], [306.6, 250]]);
    });

    test('it is blue with a dark edge, the edge under the blue', () => {
        expect(draw().strokes).toEqual([{color: 'rgba(0,0,0,0.7)', width: 7.5, shown: 1}, {color: '#4FB4FF', width: 4.5, shown: 1}]);
    });

    test.each([
        ['radar 300 px', {settingRadarSize: 300}, [167, 167], 2.7],
        ['radar 1000 px', {settingRadarSize: 1000}, [556.6, 556.6], 9],
        ['zoom 30 %', {settingRadarZoom: 0.3}, [258.5, 258.5], 1.35],
        ['zoom 200 %', {settingRadarZoom: 2}, [306.6, 306.6], 9],
        ['icon size 50 %', {settingRadarIconSize: 0.5}, [278.3, 278.3], 2.25],
        ['icon size 200 %', {settingRadarIconSize: 2}, [278.3, 278.3], 9],
    ])('%s: where it goes follows the map, its width follows the icons', (_, settings, place, width) => {
        const {points, strokes} = draw(settings);
        expect(points[1]).toEqual(place);
        expect(strokes[1].width).toBeCloseTo(width, 6);
    });

    test('the part inside the radius of an attacker is a red dashed line, at the scale of the icons, the rest stays blue', () => {
        const pieces = [{attacked: false, points: WAY.slice(0, 2)}, {attacked: true, points: WAY.slice(1)}];

        const {strokes, calls} = draw({settingRadarZoom: 2}, stillWith({line: {points: WAY, pieces}}));

        expect(strokes.map(({color}) => color)).toEqual(['rgba(0,0,0,0.7)', '#4FB4FF', '#FF3B30']);
        expect(calls.filter(([name]) => name === 'setLineDash').map(([, dashes]) => dashes)).toEqual([[], [], [14, 8]]);
    });

    test('while a new line comes in, the one before goes out', () => {
        const {strokes} = draw({}, stillWith({lineBefore: lineOf(WAY.slice(0, 2)), shownAt: () => 0.25}));
        expect(strokes.filter(({color}) => color === '#4FB4FF').map(({shown}) => shown)).toEqual([0.75, 0.25]);
    });

    test('nothing is drawn without a line', () => {
        const ctx = createRecordingContext();
        new RouteDrawing().draw(ctx, {still: stillWith({line: null})}, MAP_UNDER_THE_PLAYER);
        expect(ctx.calls.filter(([name]) => name === 'stroke')).toEqual([]);
    });
});
