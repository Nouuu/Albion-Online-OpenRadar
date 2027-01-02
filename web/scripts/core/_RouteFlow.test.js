import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {placesAlong, straysFrom} from '../__fixtures__/placesAlong.js';
import {receive as receiveMessage} from '../__fixtures__/receive.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {defaultZonesDatabase, installRealDatabasesOnWindow, loadRealGround, readJSON} from '../__fixtures__/realDatabases.js';
import {spreadFrom} from '../__fixtures__/spreadFrom.js';
import {lineFrom} from '../data/GroundRoute.js';
import {MapDrawing} from '../drawings/MapsDrawing.js';
import {RouteDrawing} from '../drawings/RouteDrawing.js';
import {TreasuresDrawing} from '../drawings/TreasuresDrawing.js';
import {MobsHandler} from '../handlers/MobsHandler.js';
import {RouteHandler} from '../handlers/RouteHandler.js';
import {MapH} from '../utils/Map.js';
import {OperationCodes} from '../utils/OperationCodes.js';
import settingsSync from '../utils/SettingsSync.js';
import * as EventRouter from './EventRouter.js';

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: src => ({src, width: 128, height: 128})}}));

const DESTINATION = 'settingRouteDestination';
const SAFE_PORTALS = 'settingRouteSafePortals';
const [THETFORD, DUSKLIGHT_FEN, FALSESTEP_MARSH] = ['0000', '0206', '0220'];
const [THETFORD_PORTAL, CONQUERORS_HALL, WIDEMOOR_ESTUARY] = ['0301', '0360-HALL-01', '0316'];
const [DRIFTWOOD_VALE, DROWNFIELD_RUT] = ['1321', '0332'];

describe('Route, from the messages of the game to the sign on the radar', () => {
    let map;
    let routeHandler;

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        sessionStorage.clear();
        defaultZonesDatabase.zones = readJSON('zones.json');
        map = {id: -1};
        routeHandler = new RouteHandler(async () => null);
        EventRouter.reset();
        EventRouter.init({handlers: {routeHandler}, map, radarRenderer: null});
    });

    afterEach(() => [DESTINATION, SAFE_PORTALS].forEach(key => settingsSync.remove(key)));

    const receive = message => receiveMessage(message, () => routeHandler.Clear());

    function look() {
        const {x, y} = EventRouter.getLocalPlayerPosition();
        routeHandler.refresh(map, {x, y});
        const drawing = new TreasuresDrawing();
        drawing.interpolate(routeHandler.signs, x, y, 1);
        const ctx = createRecordingContext();
        drawing.draw(ctx, routeHandler.signs, {harvestables: [], mobs: [], chests: []});
        const picture = ctx.calls.find(([name]) => name === 'drawImage')?.[1].src;
        return {zone: map.id, picture, distance: ctx.calls.find(([name]) => name === 'fillText')?.[1]};
    }

    const trip = async () => (await loadFixture('router', 'thetford-to-falsestep-marsh')).messages;

    async function follow(messages) {
        const seen = [];
        for (const message of messages) {
            receive(message);
            if (message.parameters['253'] !== OperationCodes.ChangeCluster) seen.push(look());
        }
        return seen;
    }

    describe('on a page opened in the middle of a zone', () => {
        const WYRE_FOREST = '1213';
        const NEAR_FALSESTEP_MARSH = {1: [-148, -360], 4: 9.5, 253: OperationCodes.Move};
        const openPage = trail => EventRouter.route('zoneTrail', trail, () => routeHandler.Clear());
        const entryOfDusklightFen = async () => (await trip()).filter(({parameters}) => parameters['253'] === OperationCodes.Join)[1];

        test('pcap-derived zone, synthetic step: the way waits for the next step, then starts where the player stands, not at the door', async () => {
            const {kind, parameters} = await entryOfDusklightFen();
            settingsSync.set(DESTINATION, WYRE_FOREST);

            openPage([{code: kind, params: parameters}]);
            expect([look().picture, routeHandler.state]).toEqual([undefined, 'waiting']);

            receive({kind: 'request', parameters: NEAR_FALSESTEP_MARSH});
            look();
            expect(routeHandler.steps.slice(0, 2).map(({zone}) => zone)).toEqual([DUSKLIGHT_FEN, FALSESTEP_MARSH]);
        });

        test('pcap-derived zone, synthetic step: the connection lost and back while the player stands still, the Route starts at the next step', async () => {
            const {kind, parameters} = await entryOfDusklightFen();
            settingsSync.set(DESTINATION, WYRE_FOREST);
            openPage([{code: kind, params: parameters}]);
            look();

            openPage([{code: kind, params: parameters}]);
            expect([look().picture, routeHandler.state]).toEqual([undefined, 'waiting']);

            receive({kind: 'request', parameters: NEAR_FALSESTEP_MARSH});
            expect(look().picture).toBe('/images/Resources/exit_sw.webp');
        });

        test('pcap-derived, synthetic order: the connection lost and back while the next zone loads, a late step of the zone just left starts nothing', async () => {
            const messages = await trip();
            const change = messages.findIndex(({parameters}) => parameters['253'] === OperationCodes.ChangeCluster);
            const [lastStep, leaving, entry] = messages.slice(change - 1);
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            await follow(messages.slice(0, change + 1));

            openPage([{code: leaving.kind, params: leaving.parameters}]);
            receive(lastStep);
            expect(look()).toEqual({zone: DUSKLIGHT_FEN, picture: undefined, distance: undefined});

            receive(entry);
            expect(look()).toMatchObject({zone: DUSKLIGHT_FEN, distance: '783m'});
        });

        test('pcap-derived map request, synthetic step: in a zone the radar did not see, the Route starts once the map of the zone is opened', async () => {
            const [opened] = (await loadFixture('router', 'map-request-yellow')).messages;
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            openPage([]);
            receive({kind: 'request', parameters: {1: [20, 30], 4: 9.5, 253: OperationCodes.Move}});
            look();
            expect(routeHandler.state).toBe('paused');

            receive(opened);
            look();

            expect([routeHandler.state, routeHandler.steps[0].zone, routeHandler.steps.at(-1).zone]).toEqual(['underWay', '0210', FALSESTEP_MARSH]);
        });

        test.each([
            ['the zone comes after the first frames', async () => openPage([await entryOfDusklightFen()].map(({kind, parameters}) => ({code: kind, params: parameters})))],
            ['the map of an Unknown zone is opened', async () => {
                openPage([]);
                look();
                receive({kind: 'request', parameters: {0: DUSKLIGHT_FEN, 253: OperationCodes.GetClusterMapInfo}});
            }],
        ])('pcap-derived entry, synthetic map request: %s, the Route no longer says that the zone is unknown, it waits for the next step', async (_, learnZone) => {
            settingsSync.set(DESTINATION, WYRE_FOREST);
            look();
            expect([routeHandler.state, routeHandler.zone]).toEqual(['paused', -1]);

            await learnZone();
            look();

            expect([map.id, routeHandler.state]).toEqual([DUSKLIGHT_FEN, 'waiting']);
        });

        describe('the program started again after the player changed zone unseen', () => {
            const mapOfDusklightFen = {code: 'request', params: {0: DUSKLIGHT_FEN, 253: OperationCodes.GetClusterMapInfo}};
            const ride = zone => {
                receive({kind: 'response', parameters: {8: zone, 9: [300, 300], 253: OperationCodes.Join}});
                receive({kind: 'request', parameters: {1: [300, 300], 4: 9.5, 253: OperationCodes.Move}});
                look();
            };

            test.each([
                ['the page knew the zone before', () => ride('0201')],
                ['the page did not know it', () => {
                    ride('0201');
                    openPage([]);
                    receive({kind: 'request', parameters: {1: [300, 300], 4: 9.5, 253: OperationCodes.Move}});
                }],
            ])('synthetic: %s, the map of the new one is opened: the way starts at the next step, never from the last place of the zone before', (_, before) => {
                settingsSync.set(DESTINATION, WYRE_FOREST);
                before();

                openPage([mapOfDusklightFen]);
                expect(look().picture).toBeUndefined();

                receive({kind: 'request', parameters: NEAR_FALSESTEP_MARSH});
                look();
                expect(routeHandler.steps.slice(0, 2).map(({zone}) => zone)).toEqual([DUSKLIGHT_FEN, FALSESTEP_MARSH]);
            });

            test('synthetic: until its map is opened, the Route says at once that the zone is unknown', () => {
                settingsSync.set(DESTINATION, WYRE_FOREST);
                ride('0201');

                openPage([]);
                look();

                expect([routeHandler.state, routeHandler.zone]).toEqual(['paused', -1]);
            });
        });
    });

    test('pcap-derived: from Thetford to Falsestep Marsh, a sign shows the next exit of each zone, then the Route ends', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);

        const seen = await follow(await trip());
        const signs = zone => new Set(seen.filter(look => look.zone === zone).map(({picture}) => picture));

        expect(signs(THETFORD)).toEqual(new Set(['/images/Resources/exit_sw.webp']));
        expect(signs(DUSKLIGHT_FEN)).toEqual(new Set(['/images/Resources/exit_sw.webp']));
        expect(seen.at(-1)).toEqual({zone: FALSESTEP_MARSH, picture: undefined, distance: undefined});
        expect(settingsSync.get(DESTINATION)).toBe('');
    });

    test('pcap-derived: the far exit sits on the edge with its real distance, the near one on its spot without a distance', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);

        const inDusklightFen = (await follow(await trip())).filter(({zone}) => zone === DUSKLIGHT_FEN);

        expect(inDusklightFen[0].distance).toBe('783m');
        expect(inDusklightFen.at(-1).distance).toBeUndefined();
    });

    test('pcap-derived: while the next zone loads there is no sign: the position is still the one of the zone just left', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        const messages = await trip();
        const change = messages.findIndex(({parameters}) => parameters['253'] === OperationCodes.ChangeCluster);
        await follow(messages.slice(0, change - 1));

        receive(messages[change - 1]);
        receive(messages[change]);
        expect(look()).toEqual({zone: DUSKLIGHT_FEN, picture: undefined, distance: undefined});

        receive(messages[change + 1]);
        expect(look()).toMatchObject({zone: DUSKLIGHT_FEN, distance: '783m'});
    });

    const signsOf = seen => seen.map(({zone, picture}) => `${zone} ${picture?.split('/').at(-1)}`).filter((sign, i, all) => sign !== all[i - 1]);

    test('pcap-derived: from Thetford to the Outlands, the compass of the Travel Planner, then the exit of the Portal Town, each where the player left', async () => {
        settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);
        const {messages} = await loadFixture('router', 'thetford-to-widemoor-estuary');
        const left = [];
        const seen = [];
        for (const message of messages) {
            if (message.parameters['253'] === OperationCodes.ChangeCluster) left.push(routeHandler.signs.map(({hX, hY}) => Math.hypot(hX, hY))[0]);
            seen.push(...await follow([message]));
        }

        expect(signsOf(seen)).toEqual([`${THETFORD} travel_planner.webp`, `${THETFORD_PORTAL} exit_se.webp`, `${WIDEMOOR_ESTUARY} undefined`]);
        expect(left.map(distance => distance < 8)).toEqual([true, true]);
        expect(settingsSync.get(DESTINATION)).toBe('');
    });

    test('pcap-derived: in the hall the gate of the city leads to the Outlands, back in Thetford the Travel Planner does', async () => {
        settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);
        const {messages} = await loadFixture('router', 'realmgate-and-back-to-thetford');

        expect(signsOf(await follow(messages))).toEqual([
            `${THETFORD_PORTAL} exit_sw.webp`, `${CONQUERORS_HALL} realmgate_hall_thetford.webp`, `${THETFORD_PORTAL} exit_se.webp`, `${THETFORD} travel_planner.webp`,
        ]);
    });

    test('pcap-derived: the mark of the S.A.F.E. portal where the player left Thetford Portal, then the exit of the zone where they landed, then the portal again', async () => {
        settingsSync.setBool(SAFE_PORTALS, true);
        settingsSync.set(DESTINATION, DROWNFIELD_RUT);
        const {messages} = await loadFixture('router', 'safe-portal-and-back');

        expect(signsOf(await follow(messages))).toEqual([`${THETFORD_PORTAL} safe_portal.webp`, `${DRIFTWOOD_VALE} exit_ne.webp`, `${THETFORD_PORTAL} safe_portal.webp`]);
    });

    test('synthetic: the sign of a zone does not follow the player into a Mist', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        await follow((await trip()).slice(0, 10));
        map.id = '@MISTS@0f579d32-36cb-44e4-a0f1-40b322cb24fc';
        expect(look().picture).toBeUndefined();
    });

    test('pcap-derived: after a reload the sign waits for the first known position', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        map.id = DUSKLIGHT_FEN;
        expect(look().picture).toBeUndefined();

        const moves = (await trip()).filter(({kind}) => kind === 'request');
        receive(moves[3]);

        expect(look().picture).toBe('/images/Resources/exit_sw.webp');
    });

    test('synthetic: a wrong turn into Stinkhag starts the Route again from there, back through Dusklight Fen', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        await follow((await trip()).slice(0, 10));

        receive({kind: 'response', parameters: {8: '0205', 9: [405, -14], 253: OperationCodes.Join}});

        expect(look()).toMatchObject({zone: '0205', picture: '/images/Resources/exit_se.webp'});
    });

    test('pcap-derived: Stop takes the sign away at once, a new destination brings one back', async () => {
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        await follow((await trip()).slice(0, 2));
        settingsSync.set(DESTINATION, '');
        expect(look().picture).toBeUndefined();
        settingsSync.set(DESTINATION, '0203');
        expect(look().picture).toBe('/images/Resources/exit_se.webp');
    });
});

const noOneElse = () => ({
    playersHandler: {removePlayer() {}, updateLocalPlayerPosition() {}},
    dungeonsHandler: {removeDungeon() {}},
    chestsHandler: {removeChest() {}},
    fishingHandler: {removeFish() {}},
    wispCageHandler: {removeCage() {}},
    harvestablesHandler: {removeHarvestable() {}},
});

describe('Route, from the messages of the game to the line on the ground', () => {
    const MIDDLE = 250;
    const AVOID_RED = 'settingRouteAvoidRed';
    let map;
    let routeHandler;
    let asked;

    function workOut({name, exit, attackers, campEntered}) {
        const ground = loadRealGround(name);
        return ground && {spread: spreadFrom(ground, exit, attackers, campEntered), ms: 24};
    }

    function start(spreadOver) {
        routeHandler = new RouteHandler(spreadOver);
        EventRouter.reset();
        EventRouter.init({handlers: {routeHandler}, map, radarRenderer: null});
    }

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        sessionStorage.clear();
        defaultZonesDatabase.zones = readJSON('zones.json');
        map = new MapH(-1);
        asked = [];
        start(async request => workOut(request));
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
    });

    afterEach(() => [DESTINATION, AVOID_RED].forEach(key => settingsSync.remove(key)));

    const receive = message => receiveMessage(message, () => routeHandler.Clear());
    const trip = async () => (await loadFixture('router', 'thetford-to-falsestep-marsh')).messages;
    const answersCome = () => new Promise(resolve => setTimeout(resolve));

    function frame() {
        const {x, y} = EventRouter.getLocalPlayerPosition();
        new MapDrawing().interpolate(map, x, y, 1);
        routeHandler.refresh(map, {x, y});
        const ctx = createRecordingContext();
        new RouteDrawing().draw(ctx, {still: routeHandler.still}, map);
        const line = ctx.calls.filter(([name]) => name === 'lineTo').map(([, x, y]) => ({x, y}));
        const treasuresDrawing = new TreasuresDrawing();
        treasuresDrawing.interpolate(routeHandler.signs, x, y, 1);
        ctx.calls.length = 0;
        treasuresDrawing.draw(ctx, routeHandler.signs, {harvestables: [], mobs: [], chests: []});
        const sign = ctx.calls.find(([name]) => name === 'drawImage');
        return {zone: map.id, line, sign: sign && {x: sign[2] + sign[4] / 2, y: sign[3] + sign[5] / 2}};
    }

    async function follow(messages) {
        const seen = [];
        for (const message of messages) {
            receive(message);
            if (message.parameters['253'] === OperationCodes.ChangeCluster) continue;
            frame();
            await answersCome();
            seen.push(frame());
        }
        return seen;
    }

    test('pcap-derived: in Dusklight Fen a line leaves from the player at every position, and nothing stands on the edge', async () => {
        const inDusklightFen = (await follow(await trip())).filter(({zone}) => zone === DUSKLIGHT_FEN);

        expect(inDusklightFen).toHaveLength(13);
        for (const {line} of inDusklightFen) {
            expect(line[0].x).toBeCloseTo(MIDDLE, 3);
            expect(line[0].y).toBeCloseTo(MIDDLE, 3);
        }
        expect(inDusklightFen.slice(0, 10).map(({sign}) => sign)).toEqual(Array(10).fill(undefined));
    });

    test('pcap-derived: every point of these lines is on free ground, and their length falls as the player rides', async () => {
        const {cells, bounds: {min, max}} = loadRealGround(DUSKLIGHT_FEN);
        const groundAt = ({x, y}) => cells[Math.floor(y - min[1]) * (max[0] - min[0]) + Math.floor(x - min[0])];
        const lengths = [];
        for (const message of await trip()) {
            await follow([message]);
            if (map.id !== DUSKLIGHT_FEN || map.loading) continue;
            expect(routeHandler.line.points.filter(point => !groundAt(point))).toEqual([]);
            lengths.push(routeHandler.line.meters);
        }

        const [atTheStart, halfway, atTheExit] = [lengths[0], lengths[5], lengths.at(-1)];
        expect(Math.abs(atTheStart / 799 - 1)).toBeLessThan(0.02);
        expect(Math.abs(halfway / 560 - 1)).toBeLessThan(0.02);
        expect(atTheExit).toBeLessThan(12);
    });

    test('pcap-derived: once the exit is in view, its sign stands at the end of the line', async () => {
        const last = (await follow(await trip())).filter(({zone}) => zone === DUSKLIGHT_FEN).at(-1);
        const end = last.line.at(-1);

        expect(Math.hypot(last.sign.x - end.x, last.sign.y - end.y)).toBeLessThan(7 * 4);
    });

    test('pcap-derived: in Thetford, whose ground is not known, the sign stays on the edge and nothing is written in the log', async () => {
        const inThetford = (await follow((await trip()).slice(0, 3)));

        expect(inThetford.map(({line}) => line)).toEqual([[], [], []]);
        expect(inThetford.every(({sign}) => sign)).toBe(true);
        for (const write of Object.values(window.logger)) expect(write).not.toHaveBeenCalledWith('MAP', 'RouteGroundMeasured', expect.anything());
    });

    test('pcap-derived: the log tells the time of the calculation', async () => {
        await follow((await trip()).slice(0, 6));

        expect(window.logger.info).toHaveBeenCalledWith('MAP', 'RouteGroundMeasured', {zone: DUSKLIGHT_FEN, ms: 24});
    });

    describe('an answer that comes too late is dropped', () => {
        const asNotYetAnswered = async () => {
            start(request => new Promise(resolve => asked.push(() => resolve(workOut(request)))));
            await follow((await trip()).slice(0, 6));
            expect(frame().line).toEqual([]);
        };
        const answerToTheFirst = async () => {
            asked.at(1)();
            await answersCome();
        };

        test('pcap-derived: it comes in time, the line shows', async () => {
            await asNotYetAnswered();
            await answerToTheFirst();
            expect(frame().line.length).toBeGreaterThan(100);
        });

        test('pcap-derived: the player has left the zone', async () => {
            await asNotYetAnswered();
            receive((await trip()).at(-2));
            await answerToTheFirst();
            expect(frame().line).toEqual([]);
        });

        test('synthetic: another destination, behind another exit', async () => {
            await asNotYetAnswered();
            settingsSync.set(DESTINATION, '0205');
            frame();
            await answerToTheFirst();
            expect(frame().line).toEqual([]);
        });

        test('synthetic: no destination any more', async () => {
            await asNotYetAnswered();
            settingsSync.set(DESTINATION, '');
            frame();
            await answerToTheFirst();
            expect(frame().line).toEqual([]);
        });

        test('synthetic: a switch changed, the answer to the new question counts', async () => {
            await asNotYetAnswered();
            settingsSync.setBool(AVOID_RED, false);
            frame();
            await answerToTheFirst();
            expect(frame().line).toEqual([]);
            asked.at(2)();
            await answersCome();
            expect(frame().line.length).toBeGreaterThan(100);
        });

        test('synthetic: the radar page is left', async () => {
            await asNotYetAnswered();
            routeHandler.Clear();
            await answerToTheFirst();
            expect(routeHandler.line).toBeNull();
            expect(routeHandler.isGroundKnown).toBe(false);
        });
    });

    test('pcap-derived place, synthetic step without its speed: the line stays', async () => {
        await follow((await trip()).slice(0, 7));
        const {meters} = routeHandler.line;
        const {x, y} = EventRouter.getLocalPlayerPosition();

        receive({kind: 'request', parameters: {1: [x, y], 253: OperationCodes.Move}});
        frame();

        expect(routeHandler.line.meters / meters).toBeCloseTo(1, 1);
    });

    test('synthetic: Stop takes the line away at once', async () => {
        await follow((await trip()).slice(0, 7));
        settingsSync.set(DESTINATION, '');
        expect(frame().line).toEqual([]);
    });

    describe('pcap-derived: a ride of 44 s across Cairn Camain, that does not try to follow the line', () => {
        const CAIRN_FIDAIR = '4214';
        let now;

        beforeEach(() => {
            settingsSync.set(DESTINATION, CAIRN_FIDAIR);
            now = 0;
            vi.spyOn(performance, 'now').mockImplementation(() => now);
        });

        afterEach(() => vi.restoreAllMocks());

        async function ride(each = () => {}) {
            const {messages} = await loadFixture('router', 'ride-across-cairn-camain');
            await follow(messages.slice(0, 2));
            const start = messages[1].parameters[0];
            for (const message of messages.slice(2)) {
                now = (message.parameters[0] - start) / 10_000;
                receive(message);
                frame();
                const [x, y] = message.parameters[1];
                each({x, y});
            }
        }

        test('the line always starts at the player, and ahead it moves only when a new way is laid', async () => {
            let ahead = null;
            let newWays = 0;
            await ride(player => {
                const {points, joinAt} = routeHandler.line;
                expect(Math.hypot(points[0].x - player.x, points[0].y - player.y)).toBeLessThan(0.001);
                if (ahead && straysFrom(ahead, points.slice(joinAt), 0.6)) newWays++;
                ahead = points.slice(joinAt);
            });
            expect(newWays).toBeGreaterThan(4);
            expect(newWays).toBeLessThan(15);
        });

        test.each([
            ['another zone', () => receive({kind: 'response', parameters: {0: CAIRN_FIDAIR, 253: OperationCodes.ChangeCluster, 255: 13}})],
            ['Stop', () => settingsSync.set(DESTINATION, '')],
        ])('%s: no line is left', async (_, leave) => {
            await ride();
            expect(routeHandler.line).not.toBeNull();
            leave();
            frame();
            expect([routeHandler.line, routeHandler.still.lineBefore]).toEqual([null, null]);
        });

        test('synthetic: on entering a zone there is no line while the map still slides to the new place', async () => {
            const {messages} = await loadFixture('router', 'ride-across-cairn-camain');
            await follow(messages.slice(0, 2));
            receive({kind: 'response', parameters: {0: '4213', 253: OperationCodes.ChangeCluster, 255: 13}});
            receive({kind: 'response', parameters: {8: '4213', 9: [-300, 200], 253: OperationCodes.Join}});
            const {x, y} = EventRouter.getLocalPlayerPosition();
            new MapDrawing().interpolate(map, x, y, 0.3);
            routeHandler.refresh(map, {x, y});
            await answersCome();
            routeHandler.refresh(map, {x, y});
            expect(routeHandler.line).toBeNull();

            new MapDrawing().interpolate(map, x, y, 1);
            routeHandler.refresh(map, {x, y});
            expect(routeHandler.line.points[0]).toEqual({x: -300, y: 200});
        });
    });

    describe('enemies on the way', () => {
        const [SLEETWATER_BASIN, WILLOWSIGH_MARSH] = ['0201', '0203'];
        const AVOID_ENEMIES = 'settingRouteAvoidEnemies';
        let mobsHandler;
        let answers;
        let avoided;

        beforeEach(() => {
            installRealDatabasesOnWindow();
            mobsHandler = new MobsHandler();
            answers = 0;
            routeHandler = new RouteHandler(async request => {
                answers++;
                avoided = request.attackers?.map(({id}) => id);
                return workOut(request);
            });
            EventRouter.reset();
            EventRouter.init({handlers: {routeHandler, mobsHandler, ...noOneElse()}, map, radarRenderer: null});
            settingsSync.set(DESTINATION, WILLOWSIGH_MARSH);
        });

        afterEach(() => settingsSync.remove(AVOID_ENEMIES));

        const tick = async () => {
            frame();
            routeHandler.watchAttackers(mobsHandler.attackers());
            await answersCome();
            frame();
        };
        const clear = () => [routeHandler, mobsHandler].forEach(handler => handler.Clear());
        const hear = message => receiveMessage(message, clear);
        const play = async scenario => {
            const {messages} = await loadFixture('router', scenario);
            let rides = 0;
            for (const message of messages) {
                hear(message);
                if (message.kind !== 'request') continue;
                frame();
                if (rides++ % 10 === 0) await tick();
            }
        };
        const closest = () => Math.min(...mobsHandler.attackers().flatMap(({posX, posY}) => placesAlong(routeHandler.line.points, 0.5).map(({x, y}) => Math.hypot(x - posX, y - posY))));

        test('pcap-derived: at the door of Sleetwater Basin, a Keeper and an axe thrower stand on the line, it leaves their radius of 5 m', async () => {
            const {messages} = await loadFixture('router', 'enemies-at-the-door-of-sleetwater-basin');
            const [join] = messages;
            hear(join);
            frame();
            await answersCome();
            for (const message of messages.filter(({kind}) => kind === 'event').slice(0, 6)) hear(message);
            frame();
            expect(mobsHandler.attackers().map(({aggro}) => aggro)).toEqual([5, 5]);
            expect(closest()).toBeLessThan(5);

            await tick();

            expect(closest()).toBeGreaterThan(5);
            expect(routeHandler.line.pieces.some(({attacked}) => attacked)).toBe(false);
            expect(map.id).toBe(SLEETWATER_BASIN);
        });

        test('pcap-derived: with the switch off the line goes straight through them, and on again it leaves them at once', async () => {
            settingsSync.setBool(AVOID_ENEMIES, false);
            const {messages} = await loadFixture('router', 'enemies-at-the-door-of-sleetwater-basin');
            hear(messages[0]);
            for (const message of messages.filter(({kind}) => kind === 'event').slice(0, 6)) hear(message);
            await tick();
            await tick();
            expect(closest()).toBeLessThan(5);

            settingsSync.setBool(AVOID_ENEMIES, true);
            frame();
            await answersCome();
            frame();

            expect(closest()).toBeGreaterThan(5);
        });

        test('pcap-derived: the switch turned on between two frames, when the enemies are looked at first: nothing breaks, the next frame leaves them', async () => {
            settingsSync.setBool(AVOID_ENEMIES, false);
            const {messages} = await loadFixture('router', 'enemies-at-the-door-of-sleetwater-basin');
            hear(messages[0]);
            frame();
            await answersCome();
            for (const message of messages.filter(({kind}) => kind === 'event').slice(0, 6)) hear(message);

            settingsSync.setBool(AVOID_ENEMIES, true);
            routeHandler.watchAttackers(mobsHandler.attackers());
            frame();
            await answersCome();
            frame();

            expect(closest()).toBeGreaterThan(5);
        });

        test('pcap-derived: across Cairn Gorm, an enemy out of sight is remembered, and forgotten once its place is in sight and empty', async () => {
            const inSight = () => mobsHandler.attackers().map(({id}) => id);
            await play('enemies-across-cairn-gorm');
            await tick();
            const remembered = routeHandler.attackers.filter(({id}) => !inSight().includes(id));
            const {x, y} = EventRouter.getLocalPlayerPosition();

            expect(remembered.length).toBeGreaterThan(3);
            for (const attacker of remembered) expect(Math.hypot(attacker.x - x, attacker.y - y)).toBeGreaterThanOrEqual(40);
            expect(routeHandler.attackers).toHaveLength(new Set([...remembered.map(({id}) => id), ...inSight()]).size);

            const {x: itsX, y: itsY} = remembered[0];
            hear({kind: 'request', parameters: {1: [itsX + 30, itsY], 253: OperationCodes.Move}});
            await tick();
            expect(routeHandler.attackers.some(({id}) => id === remembered[0].id)).toBe(false);
        }, 20_000);

        test('pcap-derived ride, synthetic Stop and new destination: the enemies out of sight are still remembered, and the new line leaves them too', async () => {
            const PEN_GARN = '4201';
            await play('enemies-across-cairn-gorm');
            await tick();
            const inSight = mobsHandler.attackers().map(({id}) => id);
            const outOfSight = () => routeHandler.attackers.filter(({id}) => !inSight.includes(id));
            const remembered = outOfSight();
            expect(remembered.length).toBeGreaterThan(3);

            settingsSync.set(DESTINATION, '');
            frame();
            settingsSync.set(DESTINATION, PEN_GARN);
            await tick();

            expect(outOfSight()).toEqual(remembered);
            const places = placesAlong(routeHandler.line.points, 0.5);
            expect(remembered.filter(({x, y, aggro}) => places.some(place => Math.hypot(place.x - x, place.y - y) < aggro))).toEqual([]);
        }, 20_000);

        test('synthetic: an enemy is ignored from the moment the player is inside its radius until they are out of its margin', async () => {
            const {messages} = await loadFixture('router', 'enemies-at-the-door-of-sleetwater-basin');
            hear(messages[0]);
            for (const message of messages.filter(({kind}) => kind === 'event').slice(0, 6)) hear(message);
            const axeThrower = mobsHandler.attackers().find(({name}) => name.endsWith('AXE_THROWER'));
            const standAt = async meters => {
                hear({kind: 'request', parameters: {1: [axeThrower.posX + meters, axeThrower.posY], 4: 10, 253: OperationCodes.Move}});
                await tick();
                await tick();
                return avoided.includes(axeThrower.id);
            };

            expect(await standAt(20)).toBe(true);
            expect(await standAt(6)).toBe(true);
            expect(await standAt(4)).toBe(false);
            expect(await standAt(7)).toBe(false);
            expect(await standAt(9)).toBe(true);
        }, 20_000);

        test('pcap-derived: the same enemies around, the calculation does not run again', async () => {
            const {messages} = await loadFixture('router', 'enemies-at-the-door-of-sleetwater-basin');
            hear(messages[0]);
            for (const message of messages.filter(({kind}) => kind === 'event').slice(0, 6)) hear(message);
            await tick();
            await tick();
            const asked = answers;
            for (let i = 0; i < 5; i++) await tick();
            expect(answers).toBe(asked);
        });

        test('pcap-derived: another zone, nobody is remembered', async () => {
            await play('enemies-across-cairn-gorm');
            expect(routeHandler.attackers.length).toBeGreaterThan(0);
            hear({kind: 'response', parameters: {0: SLEETWATER_BASIN, 253: OperationCodes.ChangeCluster, 255: 13}});
            expect(routeHandler.attackers).toEqual([]);
        }, 20_000);

        describe('synthetic: straight through the known camp of Windripple Fen, 417 m with its yards', () => {
            const [WINDRIPPLE_FEN, GWAN_GORGE] = ['0204', '4210'];
            const METERS_APART = 6;
            const DOOR = {x: 379.5, y: 9.5};
            const EXIT_TO_GWAN_GORGE = {x: -380.5, y: -29.5};
            const ground = loadRealGround(WINDRIPPLE_FEN);
            const straight = placesAlong(lineFrom(spreadFrom(ground, EXIT_TO_GWAN_GORGE, null), DOOR).points, 1).filter((_, i) => i % METERS_APART === 0);
            const [left, bottom] = ground.bounds.min;
            const isMarked = ({x, y}) => ground.cells[Math.floor(y - bottom) * (ground.bounds.max[0] - left) + Math.floor(x - left)] === 3;
            const entrance = straight.findIndex(isMarked);
            const wayOut = straight.findLastIndex(isMarked);

            async function ride(places) {
                const linesBehind = [];
                for (const [i, {x, y}] of places.entries()) {
                    hear({kind: 'request', parameters: {1: [x, y], 4: 9.5, 253: OperationCodes.Move}});
                    await tick();
                    const next = places[i + 1];
                    const ahead = routeHandler.line.points.find(point => Math.hypot(point.x - x, point.y - y) > METERS_APART);
                    if (next && (ahead.x - x) * (next.x - x) + (ahead.y - y) * (next.y - y) < 0) linesBehind.push(i);
                }
                return linesBehind;
            }

            beforeEach(async () => {
                settingsSync.set(DESTINATION, GWAN_GORGE);
                hear({kind: 'response', parameters: {8: WINDRIPPLE_FEN, 9: [DOOR.x, DOOR.y], 253: OperationCodes.Join}});
                await tick();
            });

            test('before it the line goes around, inside it goes straight on, and the zone is worked out again once on the way in and once 25 m after the way out', async () => {
                await ride(straight.slice(entrance - 5, entrance - 2));
                expect(routeHandler.line.points.filter(isMarked)).toEqual([]);
                expect(answers).toBe(1);

                const linesBehind = await ride(straight.slice(entrance, wayOut));
                expect(linesBehind).toEqual([]);
                expect(answers).toBe(2);

                await ride(straight.slice(wayOut, wayOut + 8));
                expect(answers).toBe(3);
            }, 20_000);

            test('in and out at its edge: the line keeps its side, and the zone is not worked out again', async () => {
                const inAndOut = Array.from({length: 10}, (_, i) => straight[entrance - i % 2]);
                expect(inAndOut.slice(0, 2).map(isMarked)).toEqual([true, false]);
                await ride(inAndOut.slice(0, 1));
                const {points, joinAt} = routeHandler.line;

                await ride(inAndOut);

                expect(straysFrom(points, routeHandler.line.points.slice(joinAt), 0.6)).toBe(false);
                expect(answers).toBe(2);
            });

            test('with the switch off, the way in and the way out change nothing', async () => {
                settingsSync.setBool(AVOID_ENEMIES, false);
                await tick();
                expect(answers).toBe(2);

                await ride([straight[entrance - 3], straight[entrance], straight[entrance + 3], straight[wayOut + 8]]);

                expect(answers).toBe(2);
            });
        });
    });
});
