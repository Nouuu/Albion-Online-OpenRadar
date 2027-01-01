import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {receive as receiveMessage} from '../__fixtures__/receive.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {defaultZonesDatabase, readJSON} from '../__fixtures__/realDatabases.js';
import {TreasuresDrawing} from '../drawings/TreasuresDrawing.js';
import {RouteHandler} from '../handlers/RouteHandler.js';
import settingsSync from '../utils/SettingsSync.js';
import * as EventRouter from './EventRouter.js';

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: src => ({src, width: 128, height: 128})}}));

const DESTINATION = 'settingRouteDestination';
const [THETFORD, DUSKLIGHT_FEN, FALSESTEP_MARSH] = ['0000', '0206', '0220'];
const [THETFORD_PORTAL, CONQUERORS_HALL, WIDEMOOR_ESTUARY] = ['0301', '0360-HALL-01', '0316'];

describe('Route, from the messages of the game to the sign on the radar', () => {
    let map;
    let routeHandler;

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        sessionStorage.clear();
        defaultZonesDatabase.zones = readJSON('zones.json');
        map = {id: -1};
        routeHandler = new RouteHandler();
        EventRouter.reset();
        EventRouter.init({handlers: {routeHandler}, map, radarRenderer: null});
    });

    afterEach(() => settingsSync.remove(DESTINATION));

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
            if (message.parameters['253'] !== 41) seen.push(look());
        }
        return seen;
    }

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
        const change = messages.findIndex(({parameters}) => parameters['253'] === 41);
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
            if (message.parameters['253'] === 41) left.push(routeHandler.signs.map(({hX, hY}) => Math.hypot(hX, hY))[0]);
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

        receive({kind: 'response', parameters: {8: '0205', 9: [405, -14], 253: 2}});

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
