import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {receive as receiveMessage} from '../__fixtures__/receive.js';
import {installRecordingContext} from '../__fixtures__/recordingContext.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';
import {RadarRenderer} from '../utils/RadarRenderer.js';
import * as EventRouter from './EventRouter.js';

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: src => ({src}), preloadImageAndAddToList: () => Promise.resolve()}}));

const DOT = 'dot';
const QUARTER_TURN = Math.PI / 2;
const MOVE = 22;
const FIRST_MOVE = 1;

const inDegrees = angle => angle * 180 / Math.PI;
const gapBetween = (a, b) => Math.abs((inDegrees(a - b) % 360 + 540) % 360 - 180);

function wayAheadOnRadar(from, to) {
    const radar = new DrawingUtils();
    const spotLeftBehind = {posX: from[0], posY: from[1], hX: 0, hY: 0};
    radar.interpolateEntity(spotLeftBehind, to[0], to[1], 1);
    const behind = radar.transformPoint(spotLeftBehind.hX, spotLeftBehind.hY);
    const center = radar.getCanvasCenter();
    return Math.atan2(center - behind.y, center - behind.x);
}

describe('Arrow of the player, from the messages of the game to the radar', () => {
    let messages;
    let renderer;
    let getContext;

    beforeEach(async () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        sessionStorage.clear();
        getContext = installRecordingContext();
        document.body.innerHTML = ['mapCanvas', 'drawCanvas', 'ourPlayerCanvas', 'uiCanvas']
            .map(id => `<canvas id="${id}" width="500" height="500"></canvas>`).join('');
        ({messages} = await loadFixture('router', 'turns-in-the-mists'));
        const handlers = {routeHandler: {}};
        renderer = new RadarRenderer({handlers, drawings: {}, drawingUtils: new DrawingUtils()});
        renderer.initialize();
        EventRouter.reset();
        EventRouter.init({handlers, map: {id: -1}, radarRenderer: renderer});
    });

    afterEach(() => {
        renderer.stop();
        getContext.mockRestore();
        document.body.innerHTML = '';
    });

    const receive = message => receiveMessage(message, vi.fn());
    const playerCalls = () => renderer.contexts.ourPlayerCanvas.calls;

    function look() {
        const calls = playerCalls();
        const lastPicture = calls.slice(calls.findLastIndex(([name]) => name === 'clearRect'));
        if (lastPicture.some(([name]) => name === 'arc')) return DOT;
        return lastPicture.find(([name]) => name === 'rotate')[1];
    }

    const lookAfterEach = list => list.map(message => {
        receive(message);
        renderer.canvasManager.turnArrow(2);
        return look();
    });

    test('pcap-derived: the dot stays until the first request of the player, then the arrow takes its place', () => {
        expect(look()).toBe(DOT);
        expect(lookAfterEach(messages.slice(0, FIRST_MOVE))).toEqual([DOT]);

        receive(messages[FIRST_MOVE]);

        expect(look()).not.toBe(DOT);
        expect(playerCalls().filter(([name]) => name === 'drawImage').at(-1)[1].src).toBe('/images/Resources/player_arrow.webp');
    });

    test('pcap-derived: in each of the 8 directions the arrow points where the next step goes on the turned radar', () => {
        const looks = lookAfterEach(messages);
        const steps = messages.flatMap(({parameters: from}, i) => {
            const to = messages[i + 1]?.parameters;
            if (from['253'] !== MOVE || to?.['253'] !== MOVE) return [];
            const length = Math.hypot(to['1'][0] - from['1'][0], to['1'][1] - from['1'][1]);
            const isStraight = Math.abs(to['2'] - from['2']) < 0.5;
            const isOneStep = length > 0.5 && length < 2;
            return isStraight && isOneStep ? [{nose: looks[i] - QUARTER_TURN, ahead: wayAheadOnRadar(from['1'], to['1'])}] : [];
        });

        expect(new Set(steps.map(({ahead}) => (Math.round(inDegrees(ahead) / 45) + 8) % 8)).size).toBe(8);
        expect(Math.max(...steps.map(({nose, ahead}) => gapBetween(nose, ahead)))).toBeLessThan(3);
    });

    test('pcap-derived: the arrow keeps its way while the player stands still and while the next zone opens', () => {
        const looks = lookAfterEach(messages);
        const [lastStep, standing] = [4, 5];
        const sanctuary = messages.findLastIndex(({kind}) => kind === 'response');

        expect(messages[standing].parameters['1']).toEqual(messages[lastStep].parameters['1']);
        expect(gapBetween(looks[standing], looks[lastStep])).toBeLessThan(0.1);
        expect(looks[sanctuary]).toBe(looks[sanctuary - 1]);
    });

    test('pcap-derived: a first request without a heading is a player who faces the top right of the radar', () => {
        const withoutHeading = messages.at(-2);
        expect(withoutHeading.parameters).not.toHaveProperty('2');

        receive(withoutHeading);

        expect(inDegrees(look())).toBeCloseTo(45);
    });

    test('pcap-derived: the player turns on the spot, the arrow turns too', async () => {
        const [before, after] = (await loadFixture('router', 'turn-on-the-spot')).messages;
        expect(after.parameters['1']).toEqual(before.parameters['1']);

        const [first, second] = lookAfterEach([before, after]);

        expect(inDegrees(second - first)).toBeCloseTo(after.parameters['2'] - before.parameters['2']);
    });

    test('pcap-derived: a request with the same heading and a frame without a turn draw nothing', () => {
        const [lastStep, sameHeading] = messages.slice(4, 6);
        expect(sameHeading.parameters['2']).toBe(lastStep.parameters['2']);
        lookAfterEach(messages.slice(0, 5));
        playerCalls().length = 0;

        receive(sameHeading);
        renderer.canvasManager.turnArrow(1);
        renderer.canvasManager.clearDynamicLayers();

        expect(playerCalls()).toEqual([]);
    });
});
