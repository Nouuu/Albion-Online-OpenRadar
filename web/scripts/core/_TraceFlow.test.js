import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {receive as receiveMessage} from '../__fixtures__/receive.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {defaultZonesDatabase, readJSON} from '../__fixtures__/realDatabases.js';
import {MapDrawing} from '../drawings/MapsDrawing.js';
import {TraceDrawing} from '../drawings/TraceDrawing.js';
import {RouteHandler} from '../handlers/RouteHandler.js';
import {TraceHandler} from '../handlers/TraceHandler.js';
import {MapH} from '../utils/Map.js';
import {OperationCodes} from '../utils/OperationCodes.js';
import settingsSync from '../utils/SettingsSync.js';
import * as EventRouter from './EventRouter.js';

const FRAME_MS = 1000 / 30;
const MIDDLE = 250;

describe('the trace behind the player, from the messages of the game to the dots on the radar', () => {
    let now;
    let map;
    let traceHandler;

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        sessionStorage.clear();
        defaultZonesDatabase.zones = readJSON('zones.json');
        now = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        map = new MapH(-1);
        traceHandler = new TraceHandler();
        EventRouter.reset();
        EventRouter.init({handlers: {traceHandler, routeHandler: new RouteHandler(async () => null)}, map, radarRenderer: null});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        settingsSync.remove('settingRouteDestination');
    });

    const messagesOf = async scenario => (await loadFixture('router', scenario)).messages;
    const receive = message => receiveMessage(message, () => traceHandler.Clear());

    function look(ms) {
        for (const end = now + ms; now < end;) {
            now += FRAME_MS;
            const {x, y} = EventRouter.getLocalPlayerPosition();
            new MapDrawing().interpolate(map, x, y, FRAME_MS / 100);
            traceHandler.refresh(map, {x, y});
        }
    }

    function dots() {
        const ctx = createRecordingContext();
        new TraceDrawing().draw(ctx, traceHandler.places, map);
        const pale = ctx.calls.filter(([name, , , radius]) => name === 'arc' && radius === 1.8);
        const pixelsPerMeter = 4 * settingsSync.getFloat('settingRadarZoom') * Math.SQRT1_2;
        return pale.map(([, left, top]) => {
            const [toTheRight, up] = [(left - MIDDLE) / pixelsPerMeter, (MIDDLE - top) / pixelsPerMeter];
            return {x: map.hX - (up - toTheRight) / 2, y: (up + toTheRight) / 2 - map.hY};
        });
    }

    const rounded = places => places.map(({x, y}) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);

    test('pcap-derived: in a dungeon and without a Route, the 10 m ridden have a dot at 4 and at 8 m', async () => {
        const [, , enter, atTheDoor, further] = await messagesOf('dungeon-and-back');
        receive(enter);
        look(3000);
        receive(atTheDoor);
        look(1000);
        receive(further);
        look(1000);

        expect(map.id).toMatch(/^@RANDOMDUNGEON@/);
        expect(rounded(dots())).toEqual([[27.2, 21.5], [29.9, 24.5]]);
    });

    test('pcap-derived: what is sent between the way out of a zone and the way into the next leaves nothing', async () => {
        const messages = await messagesOf('dungeon-and-back');
        for (const message of messages.slice(2, 5)) {
            receive(message);
            look(1000);
        }
        expect(dots()).toHaveLength(2);

        receive(messages[5]);
        look(500);
        receive({kind: 'request', parameters: {1: [40, 25.8], 253: OperationCodes.Move}});
        look(500);

        expect(map.loading).toBe(true);
        expect(traceHandler.places).toEqual([]);
    });

    test('synthetic: when the page opens, nothing joins the middle of the map to the first known position', () => {
        look(500);
        receive({kind: 'request', parameters: {1: [9, 9], 253: OperationCodes.Move}});
        look(1000);
        expect(dots()).toEqual([]);
    });

    const walk = async meters => {
        const {x, y} = EventRouter.getLocalPlayerPosition();
        for (let ridden = 1; ridden <= meters; ridden++) {
            receive({kind: 'request', parameters: {1: [x + ridden, y], 253: OperationCodes.Move}});
            look(100);
        }
        look(500);
    };

    test.each([
        ['in the open world', 'ride-across-cairn-camain', 0, /^4213$/],
        ['in a city', 'thetford-to-falsestep-marsh', 0, /^0000$/],
        ['in a dungeon', 'dungeon-and-back', 2, /^@RANDOMDUNGEON@/],
        ['in the Mists', 'mist-and-back', 2, /^@MISTS@/],
        ['in a Knightfall Abbey', 'turns-in-the-mists', 23, /^@MISTSDUNGEON@/],
        ['on the Roads of Avalon', 'roads-and-back', 3, /^TNL-032$/],
    ])('synthetic: 17 m on foot %s leave four dots', async (_, scenario, entry, zone) => {
        receive((await messagesOf(scenario))[entry]);
        look(3000);
        const {x, y} = EventRouter.getLocalPlayerPosition();
        await walk(17);
        expect(String(map.id)).toMatch(zone);
        expect(rounded(dots())).toEqual(rounded([4, 8, 12, 16].map(meters => ({x: x + meters, y}))));
    });

    test('pcap-derived: in an Unknown zone the trace is there too', async () => {
        const [, ...moves] = await messagesOf('ride-across-cairn-camain');
        for (const move of moves.slice(0, 20)) {
            receive(move);
            look(400);
        }
        expect(map.id).toBe(-1);
        expect(dots().length).toBeGreaterThan(5);
    });

    test('pcap-derived steps, synthetic way out: the program started again while the next zone loads, the dots are back with the next steps', async () => {
        const [, ...moves] = await messagesOf('ride-across-cairn-camain');
        receive({kind: 'response', parameters: {0: '4213', 253: OperationCodes.ChangeCluster}});
        look(500);

        EventRouter.route('zoneTrail', [], () => traceHandler.Clear());
        for (const move of moves.slice(0, 20)) {
            receive(move);
            look(400);
        }

        expect(dots().length).toBeGreaterThan(5);
    });

    describe('pcap-derived: a ride of 53 s across Cairn Camain', () => {
        const JUMP = 20;
        const [SECONDS, ZOOM] = ['settingRadarTraceSeconds', 'settingRadarZoom'];
        let ridden;

        beforeEach(() => settingsSync.setNumber(SECONDS, 300));
        afterEach(() => [SECONDS, ZOOM].forEach(key => settingsSync.remove(key)));

        async function ride() {
            const [enter, ...moves] = await messagesOf('ride-across-cairn-camain');
            ridden = moves.map(({parameters: {1: [x, y]}}) => ({x, y}));
            receive(enter);
            look(3000);
            for (const [i, move] of moves.entries()) {
                receive(move);
                const next = moves[i + 1] ?? move;
                look((next.parameters[0] - move.parameters[0]) / 10_000);
            }
            look(500);
        }

        const metersTo = ({x, y}, [from, to]) => {
            const [alongX, alongY] = [to.x - from.x, to.y - from.y];
            const part = Math.min(1, Math.max(0, ((x - from.x) * alongX + (y - from.y) * alongY) / (alongX ** 2 + alongY ** 2 || 1)));
            return Math.hypot(x - from.x - part * alongX, y - from.y - part * alongY);
        };
        const metersToTheRide = dot => Math.min(...ridden.slice(1).map((to, i) => metersTo(dot, [ridden[i], to])));

        test('every dot lies on the way really ridden, 4 m after the one before', async () => {
            await ride();
            const trace = dots();
            expect(trace.length).toBeGreaterThan(20);
            for (const dot of trace) expect(metersToTheRide(dot)).toBeLessThan(1);
            const gaps = trace.slice(1).map(({x, y}, i) => Math.hypot(x - trace[i].x, y - trace[i].y));
            expect(Math.max(...gaps)).toBeLessThan(4.01);
            expect(gaps.filter(gap => gap > 3.8).length / gaps.length).toBeGreaterThan(0.9);
        });

        test('synthetic: a jump inside the zone keeps the dots before it and puts none on the way', async () => {
            await ride();
            const {x, y} = ridden.at(-1);
            const there = {x: x - 1.5 * JUMP, y: y + JUMP};
            const beforeTheJump = () => rounded(dots()).filter(([left, up]) => Math.hypot(left - x, up - y) < JUMP);
            const before = beforeTheJump();
            expect(before.length).toBeGreaterThan(3);

            receive({kind: 'request', parameters: {1: [there.x, there.y], 253: OperationCodes.Move}});
            look(1000);
            expect(beforeTheJump()).toEqual(before);
            expect(dots().filter(dot => metersTo(dot, [{x, y}, there]) < 0.5 && dot.x < x - 1)).toEqual([]);

            receive({kind: 'request', parameters: {1: [there.x - 10, there.y], 253: OperationCodes.Move}});
            look(1000);
            const after = dots().filter(dot => dot.x < x - JUMP);
            expect(after.length).toBeGreaterThan(1);
            for (const dot of after) expect(Math.abs(dot.y - there.y)).toBeLessThan(0.1);
            for (const dot of after) expect(dot.x).toBeLessThan(there.x);
        });

        test('by default the dots of the last 30 s show, a longer time brings back the older ones at once, a shorter one takes dots away', async () => {
            await ride();
            settingsSync.setNumber(ZOOM, 0.5);
            const all = rounded(dots());
            settingsSync.remove(SECONDS);
            const ofThirtySeconds = rounded(dots());
            settingsSync.setNumber(SECONDS, 10);
            const ofTenSeconds = rounded(dots());
            expect(all.length).toBeGreaterThan(ofThirtySeconds.length);
            expect(ofThirtySeconds.length).toBeGreaterThan(ofTenSeconds.length);
            expect(ofTenSeconds.length).toBeGreaterThan(0);
            expect(all.slice(-ofThirtySeconds.length)).toEqual(ofThirtySeconds);
            expect(all.slice(-ofTenSeconds.length)).toEqual(ofTenSeconds);
        });

        test('another zone empties it', async () => {
            await ride();
            expect(dots().length).toBeGreaterThan(0);
            receive({kind: 'response', parameters: {0: '4214', 253: OperationCodes.ChangeCluster, 255: 13}});
            look(FRAME_MS);
            expect(dots()).toEqual([]);
        });

        test('synthetic: in the next zone, no dot while the map slides to the new place', async () => {
            await ride();
            receive({kind: 'response', parameters: {0: '4214', 253: OperationCodes.ChangeCluster, 255: 13}});
            receive({kind: 'response', parameters: {8: '4214', 9: [-300, 200], 253: OperationCodes.Join}});
            for (let frame = 0; frame < 60; frame++) {
                look(FRAME_MS);
                expect(dots()).toEqual([]);
            }
            expect(traceHandler.places.map(({x, y}) => [x, y])).toEqual([[-300, 200]]);
        });

        test('synthetic: a player who stands still adds no dot', async () => {
            await ride();
            const before = rounded(dots());
            look(5000);
            expect(rounded(dots())).toEqual(before);
        });

        test('synthetic: what is older than the longest time of the settings is forgotten, so the list has an end', async () => {
            await ride();
            const {x, y} = ridden.at(-1);
            for (let lap = 0; lap < 8; lap++) {
                for (let meters = 0; meters < 500; meters += 1.25) {
                    const along = lap % 2 ? 500 - meters : meters;
                    receive({kind: 'request', parameters: {1: [x + along, y], 253: OperationCodes.Move}});
                    look(100);
                }
            }
            const [oldest] = traceHandler.places;
            expect(now - oldest.at).toBeLessThanOrEqual(300_000);
            expect(traceHandler.places.length).toBeLessThan(300 * 12.5);
            look(301_000);
            expect(traceHandler.places).toEqual([]);
        });

        test.each([
            ['Stop', ['']],
            ['a new destination', ['0000']],
            ['an arrival', ['4213']],
        ])('synthetic: %s changes nothing in the trace', async (_, [destination]) => {
            const routeHandler = new RouteHandler(async () => null);
            settingsSync.set('settingRouteDestination', '4214');
            await ride();
            routeHandler.refresh(map, EventRouter.getLocalPlayerPosition());
            expect(routeHandler.state).toBe('underWay');
            const before = rounded(dots());

            settingsSync.set('settingRouteDestination', destination);
            routeHandler.refresh(map, EventRouter.getLocalPlayerPosition());
            look(100);

            expect(routeHandler.steps[0]?.zone === '4213').toBe(destination === '0000');
            expect(rounded(dots())).toEqual(before);
        });
    });
});
