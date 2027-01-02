import {afterEach, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest';
import {alertsOf, turnAlertsOn} from '../__fixtures__/alerts.js';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {cardAfter, openPlayerList} from '../__fixtures__/playerCard.js';
import {defaultZonesDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {FishingDrawing} from '../drawings/FishingDrawing.js';
import {FishingHandler} from '../handlers/FishingHandler.js';
import {PlayersHandler} from '../handlers/PlayersHandler.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';
import {OperationCodes} from '../utils/OperationCodes.js';
import {RadarRenderer} from '../utils/RadarRenderer.js';
import {resetAllSettings} from '../utils/SettingControls.js';
import settingsSync from '../utils/SettingsSync.js';
import * as EventRouter from './EventRouter.js';

const CITIES = ['Martlock', 'Lymhurst', 'Bridgewatch', 'Fort Sterling', 'Thetford', 'Caerleon'];
const RAISED = {flash: true, border: true, sound: true};
const NOTHING = {flash: false, border: false, sound: false};
const ONLY_BORDER = {flash: false, border: true, sound: false};
const [PASSIVE, MARTLOCK, LYMHURST, THETFORD, HOSTILE] = [0, 1, 2, 5, 255];

const SEEN = [
    {scenario: 'martlock-in-red', city: 'Martlock', zone: 'red'},
    {scenario: 'martlock-in-yellow', city: 'Martlock', zone: 'yellow'},
    {scenario: 'lymhurst-in-yellow', city: 'Lymhurst', zone: 'yellow'},
    {scenario: 'bridgewatch-in-yellow', city: 'Bridgewatch', zone: 'yellow'},
    {scenario: 'fort-sterling-in-yellow', city: 'Fort Sterling', zone: 'yellow'},
    {scenario: 'thetford-in-yellow', city: 'Thetford', zone: 'yellow'},
];

describe('alert on Enemy factions', () => {
    let playersHandler;
    let renderer;

    beforeAll(() => {
        defaultZonesDatabase.zones = loadRealZonesDatabase().zones;
    });

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        playersHandler = new PlayersHandler();
        const handlers = {playersHandler, fishingHandler: new FishingHandler()};
        const map = {id: -1, hX: 0, hY: 0};
        renderer = new RadarRenderer({handlers, drawings: {fishingDrawing: new FishingDrawing()}, drawingUtils: new DrawingUtils()});
        renderer.setMap(map);
        renderer.contexts = {uiCanvas: createRecordingContext({width: 500, height: 500})};
        delete window.currentMapId;
        EventRouter.reset();
        EventRouter.init({handlers, map, radarRenderer: renderer});
        turnAlertsOn();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        resetAllSettings();
        settingsSync.remove('settingIgnoreList');
        document.body.innerHTML = '';
    });

    const tick = (...cities) => cities.forEach(city => settingsSync.setBool(`settingAlertFaction${city.replace(' ', '')}`, true));
    const untick = (...cities) => cities.forEach(city => settingsSync.setBool(`settingAlertFaction${city.replace(' ', '')}`, false));

    const send = messages => messages.forEach(({kind, parameters}) => EventRouter.route(kind, normalizeParams(parameters), vi.fn()));

    const arriveIn = zone => send([{kind: 'response', parameters: {253: OperationCodes.Join, 8: zone, 9: [0, 0]}}]);

    const messagesOf = async scenario => (await loadFixture('players', scenario)).messages;

    const alerts = () => alertsOf(renderer);

    test.each(SEEN)('pcap-derived: a player of $city in a $zone zone raises the flash, the border and the sound once the city is ticked', async ({scenario, city}) => {
        tick(city);
        send(await messagesOf(scenario));
        expect(alerts()).toEqual(RAISED);
    });

    test.each([
        {place: 'a safe zone', zones: ['0000']},
        {place: 'an Unknown zone', zones: []},
        {place: 'a Mist whose PvP type is unknown', zones: ['@MISTS@seen']},
    ])('pcap-derived player, synthetic place: a Faction player of a ticked city raises nothing in $place', async ({zones}) => {
        const [, spawn] = await messagesOf('thetford-in-yellow');
        tick('Thetford');
        zones.forEach(arriveIn);
        send([spawn]);
        expect(alerts()).toEqual(NOTHING);
    });

    test.each(SEEN)('pcap-derived: a player of $city in a $zone zone raises nothing while only the five other cities are ticked', async ({scenario, city}) => {
        untick(city);
        send(await messagesOf(scenario));
        expect(alerts()).toEqual(NOTHING);
    });

    test.each(SEEN)('pcap-derived: a player of $city in a $zone zone raises nothing with no city ticked', async ({scenario}) => {
        untick(...CITIES);
        send(await messagesOf(scenario));
        expect(alerts()).toEqual(NOTHING);
    });

    test.each([
        {title: 'raises the alerts once Caerleon is ticked', untick: [], raised: RAISED},
        {title: 'raises nothing while only the five other cities are ticked', untick: ['Caerleon'], raised: NOTHING},
    ])('synthetic flag: no capture holds a player of Caerleon, a made-up one $title', async ({untick: off, raised}) => {
        const [join, spawn] = await messagesOf('martlock-in-yellow');
        untick(...off);
        send([join, {...spawn, parameters: {...spawn.parameters, 53: 6}}]);
        expect(alerts()).toEqual(raised);
    });

    test('pcap-derived player, synthetic place: every player raises the alerts in a black zone with no city ticked', async () => {
        const [, spawn] = await messagesOf('thetford-in-yellow');
        untick(...CITIES);
        arriveIn('0317');
        send([spawn]);
        expect(alerts()).toEqual(RAISED);
    });

    test.each([
        {title: 'on the ignore list', key: 'settingIgnoreList', value: ['XXXXXXXXXXX']},
        {title: 'with Detect players off', key: 'settingPlayersDetect', value: false},
    ])('pcap-derived: a player of an Enemy faction raises nothing $title', async ({key, value}) => {
        tick('Martlock');
        settingsSync.setJSON(key, value);
        send(await messagesOf('martlock-in-yellow'));
        expect(alerts()).toEqual(NOTHING);
    });

    test('pcap-derived players, synthetic clock: a second player of an Enemy faction plays no sound during the cooldown, a third one after it does', async () => {
        const [join, first] = await messagesOf('martlock-in-yellow');
        const [, second] = await messagesOf('thetford-in-yellow');
        const [, third] = await messagesOf('lymhurst-in-yellow');
        const clock = vi.spyOn(Date, 'now');
        const soundsAt = (at, messages) => {
            clock.mockReturnValue(at);
            send(messages);
            return fetch.mock.calls.length;
        };
        tick('Martlock', 'Thetford', 'Lymhurst');

        expect([soundsAt(10000, [join, first]), soundsAt(10499, [second]), soundsAt(10500, [third])]).toEqual([1, 1, 2]);
        clock.mockRestore();
    });

    test.each(SEEN)('pcap-derived: the card of a player of $city in a $zone zone stays in the Faction list and names the city, ticked or not', async ({scenario, city}) => {
        openPlayerList();
        const [join, spawn] = await messagesOf(scenario);
        send([join]);
        const before = await cardAfter(spawn.parameters, playersHandler);
        const shown = before.outerHTML;
        expect(before.parentElement.id).toBe('factionList');
        expect(before.textContent).toContain(`⚔ ${city}`);

        openPlayerList();
        tick(city);
        const after = await cardAfter(spawn.parameters, playersHandler);
        expect([after.parentElement.id, after.outerHTML]).toEqual(['factionList', shown]);
    });

    describe('when a player in range changes', () => {
        const YELLOW = '3203';
        const RED = '3208';
        const BLACK = '0317';
        const UNKNOWN = '@MISTS@seen';

        async function alertsOfChange(zone, from, to) {
            const [, spawn, change] = await messagesOf('joins-thetford');
            vi.spyOn(Date, 'now').mockReturnValue(0);
            arriveIn(zone);
            send([{...spawn, parameters: {...spawn.parameters, 53: from}}]);
            document.body.innerHTML = '';
            fetch.mockClear();
            Date.now.mockReturnValue(10000);
            send([{...change, parameters: {...change.parameters, 1: to}}]);
            return alerts();
        }

        beforeEach(() => { untick(...CITIES); tick('Martlock', 'Thetford'); });
        afterEach(() => vi.restoreAllMocks());

        test('pcap-derived: a player who joins a ticked city inside a city raises nothing', async () => {
            send(await messagesOf('joins-thetford'));
            expect(playersHandler.playersList[0].faction).toBe(THETFORD);
            expect(alerts()).toEqual(NOTHING);
        });

        test.each([
            {zone: 'yellow', id: YELLOW},
            {zone: 'red', id: RED},
        ])('pcap-derived change, synthetic $zone zone: a player who joins a ticked city raises the alerts', async ({id}) => {
            expect(await alertsOfChange(id, PASSIVE, THETFORD)).toEqual(RAISED);
        });

        test.each([
            {title: 'from one Enemy faction to another', from: MARTLOCK, to: THETFORD, raised: ONLY_BORDER},
            {title: 'from hostile to an Enemy faction', from: HOSTILE, to: THETFORD, raised: ONLY_BORDER},
            {title: 'from an Enemy faction to passive', from: THETFORD, to: PASSIVE, raised: NOTHING},
            {title: 'from passive to a city that is not ticked', from: PASSIVE, to: LYMHURST, raised: NOTHING},
        ])('pcap-derived change, synthetic flags: no flash and no sound when a player goes $title', async ({from, to, raised}) => {
            expect(await alertsOfChange(YELLOW, from, to)).toEqual(raised);
        });

        test.each([
            {place: 'yellow', id: YELLOW},
            {place: 'red', id: RED},
            {place: 'black', id: BLACK},
            {place: 'unknown', id: UNKNOWN},
        ])('pcap-derived change, synthetic flags: a player of an Enemy faction who turns hostile raises the alerts where the PvP type is $place', async ({id}) => {
            expect(await alertsOfChange(id, THETFORD, HOSTILE)).toEqual(RAISED);
        });

        test('pcap-derived change, synthetic flags: a passive player who turns hostile in a black zone raises the alerts again', async () => {
            expect(await alertsOfChange(BLACK, PASSIVE, HOSTILE)).toEqual(RAISED);
        });

        test.each([
            {place: 'black', id: BLACK, raised: ONLY_BORDER},
            {place: 'unknown', id: UNKNOWN, raised: NOTHING},
        ])('pcap-derived change: no flash and no sound when a player joins a ticked city where the PvP type is $place', async ({id, raised}) => {
            expect(await alertsOfChange(id, PASSIVE, THETFORD)).toEqual(raised);
        });
    });
});
