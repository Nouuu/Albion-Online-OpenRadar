import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {mountPage, textOf} from '../__fixtures__/pageMarkup.js';
import {defaultZonesDatabase, loadRealGround, readJSON} from '../__fixtures__/realDatabases.js';
import {receive} from '../__fixtures__/receive.js';
import * as EventRouter from '../core/EventRouter.js';
import {spreadFrom} from '../__fixtures__/spreadFrom.js';
import {RouteHandler} from '../handlers/RouteHandler.js';
import {OperationCodes} from './OperationCodes.js';
import {initRoutePanel} from './RoutePanel.js';
import {bindSettingControls} from './SettingControls.js';
import settingsSync from './SettingsSync.js';

const KEYS = ['settingRouteDestination', 'settingRouteAvoidRed', 'settingRouteCityPortals', 'settingRouteFastTravel', 'settingRouteAvoidBlack', 'settingRouteSafePortals', 'settingUiRouteOpen'];
const [DESTINATION, AVOID_RED, CITY_PORTALS, FAST_TRAVEL, AVOID_BLACK, SAFE_PORTALS] = KEYS;
const [THETFORD, FALSESTEP_MARSH, CAERLEON, WIDEMOOR_ESTUARY, BRECILIEN, YEW_WOOD] = ['0000', '0220', '3003', '0316', '5000', '1211'];
const PICK = 'Pick where you go. The radar draws the way from where you stand.';
const WAITING = 'Waiting for your next step';
const ZONE_UNKNOWN = 'Paused in an unknown zone, open its map in game';
const TO_FALSESTEP_MARSH = ['1Thetford (T1)safe', '2Dusklight Fen (T4)safe', '3Falsestep Marsh (T5)yellow'];

describe('Route panel, on the radar page and the real zones', () => {
    let panel;
    let activation;
    let map;
    let routeHandler;

    const open = () => {
        const root = mountPage('radar');
        activation = new AbortController();
        bindSettingControls(root, activation.signal);
        initRoutePanel(root, routeHandler, activation.signal);
        panel = root.querySelector('#routePanel');
    };
    const frame = () => routeHandler.refresh(map, EventRouter.getLocalPlayerPosition());
    const play = messages => messages.forEach(message => {
        receive(message, () => routeHandler.Clear());
        frame();
    });
    const answers = code => ({parameters}) => parameters[253] === code;
    const messagesOf = async scenario => (await loadFixture('router', scenario)).messages;
    const goTo = zone => {
        settingsSync.set(DESTINATION, zone);
        frame();
    };

    const field = () => panel.querySelector('input[type="search"]');
    const type = text => {
        field().value = text;
        field().dispatchEvent(new Event('input', {bubbles: true}));
    };
    const proposed = () => [...panel.querySelectorAll('[data-destination]')];
    const note = () => textOf(panel.querySelector('.setting-note'));
    const searching = () => !panel.querySelector('[data-route-search]').hidden;
    const title = () => [...panel.querySelector('h2').children].filter(el => !el.hidden).map(textOf).filter(Boolean);
    const facts = () => textOf(panel.querySelector('h2 [data-route-facts]'));
    const zones = () => [...panel.querySelectorAll('ol > li')].map(textOf);
    const warnings = () => [...panel.querySelectorAll('h2 [data-route-warnings] > .setting-tag')].map(textOf);
    const stop = () => panel.querySelector('h2 [data-route-stop]');

    beforeEach(() => {
        vi.useFakeTimers();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        sessionStorage.clear();
        defaultZonesDatabase.zones = readJSON('zones.json');
        map = {id: -1};
        routeHandler = new RouteHandler(async () => null);
        EventRouter.reset();
        EventRouter.init({handlers: {routeHandler}, map, radarRenderer: null});
        open();
    });

    afterEach(() => {
        activation.abort();
        KEYS.forEach(key => settingsSync.remove(key));
        document.body.innerHTML = '';
        vi.useRealTimers();
    });

    describe('synthetic: picking a destination', () => {
        test('without a Route, the field waits for a name', () => {
            expect([searching(), title(), proposed().length, note()]).toEqual([true, ['Route'], 0, PICK]);
        });

        test('a name proposes six zones at most, each with its tier and its color, and says how many match', () => {
            type('marsh');
            expect(proposed().map(textOf).slice(0, 2)).toEqual(['Bonepool Marsh (T6)yellow', 'Falsestep Marsh (T5)yellow']);
            expect(proposed()).toHaveLength(6);
            expect(note()).toBe('12 zones match. Type more letters to see the others.');
        });

        test('few zones match: they are all there, without a word', () => {
            type('thetford');
            expect(proposed().map(textOf)).toEqual(['Thetford (T1)safe', 'Thetford Portal (T1)safe']);
            expect(note()).toBe('');
        });

        test('no zone has this name, then the field is emptied', () => {
            type('lymhrst');
            expect([proposed().length, note()]).toEqual([0, 'No zone or city has this name. Check the spelling.']);
            type(' ');
            expect([proposed().length, note()]).toEqual([0, PICK]);
        });

        test('a click on a zone starts the Route, Stop ends it', () => {
            type('falsestep');
            proposed()[0].click();
            frame();
            expect(settingsSync.get(DESTINATION)).toBe(FALSESTEP_MARSH);
            expect([searching(), title()]).toEqual([false, [`Route to Falsestep Marsh (T5) ${ZONE_UNKNOWN}`, 'Stop']]);

            stop().click();
            frame();
            expect(settingsSync.get(DESTINATION)).toBe('');
            expect([searching(), title(), field().value, proposed().length, note()]).toEqual([true, ['Route'], '', 0, PICK]);
        });

        test('a destination kept from before shows when the page opens', () => {
            activation.abort();
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            open();
            expect([searching(), title()]).toEqual([false, [`Route to Falsestep Marsh (T5) ${WAITING}`, 'Stop']]);
        });

        test('a destination that left the game data brings the field back', () => {
            goTo('GONE');
            expect([searching(), title()]).toEqual([true, ['Route']]);
        });
    });

    describe('under way', () => {
        test('pcap-derived: the zones to cross, how many are left, how far, how long, from Thetford to the arrival', async () => {
            const trip = await messagesOf('thetford-to-falsestep-marsh');
            const change = trip.findIndex(answers(OperationCodes.ChangeCluster));
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);

            play(trip.slice(0, 1));
            expect([facts(), zones()]).toEqual(['2 zones left, 912 m', TO_FALSESTEP_MARSH]);

            play(trip.slice(1, change));
            vi.advanceTimersByTime(1500);
            expect(facts()).toBe('2 zones left, 885 m, 1 min');

            play(trip.slice(change, change + 1));
            expect([facts(), zones()]).toEqual(['2 zones left, 885 m, 1 min', TO_FALSESTEP_MARSH]);

            play(trip.slice(change + 1, change + 2));
            expect([facts(), zones()]).toEqual(['1 zone left, 861 m, 1 min', ['1Dusklight Fen (T4)safe', '2Falsestep Marsh (T5)yellow']]);

            play(trip.slice(change + 2));
            frame();
            expect([searching(), title(), zones()]).toEqual([true, ['Route'], []]);
        });

        test('pcap-derived: in Dusklight Fen, whose ground is known, the meters are those of the line, 799 by another calculation', async () => {
            routeHandler.spreadOver = async ({name, exit}) => ({spread: spreadFrom(loadRealGround(name), exit), ms: 24});
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            const trip = await messagesOf('thetford-to-falsestep-marsh');
            const change = trip.findIndex(answers(OperationCodes.ChangeCluster));
            play(trip.slice(change, change + 3));
            const {x, y} = EventRouter.getLocalPlayerPosition();
            Object.assign(map, {hX: x, hY: -y});

            await vi.advanceTimersByTimeAsync(0);
            frame();
            vi.advanceTimersByTime(1500);

            const [, meters] = facts().match(/^1 zone left, (\d+) m, 1 min$/);
            expect(Math.abs(meters / 799 - 1)).toBeLessThan(0.02);
        });

        test('pcap-derived place, synthetic step without its speed: the time left hides, the distance stays', async () => {
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            play((await messagesOf('thetford-to-falsestep-marsh')).slice(0, 2));
            vi.advanceTimersByTime(1500);
            expect(facts()).toBe('2 zones left, 912 m, 2 min');

            play([{kind: 'request', parameters: {1: [-10, -20.750141], 253: OperationCodes.Move}}]);
            vi.advanceTimersByTime(1500);
            expect(facts()).toBe('2 zones left, 912 m');
        });

        test('pcap-derived: a long way is told in kilometers', async () => {
            settingsSync.set(DESTINATION, CAERLEON);
            play((await messagesOf('thetford-to-falsestep-marsh')).slice(0, 2));
            vi.advanceTimersByTime(1500);
            expect(facts()).toBe('11 zones left, 7.0 km, 12 min');
        });

        test('pcap-derived: with red zones allowed the way changes at once, shorter and through five of them', async () => {
            settingsSync.set(DESTINATION, CAERLEON);
            play((await messagesOf('thetford-to-falsestep-marsh')).slice(0, 2));
            const red = () => zones().filter(zone => zone.endsWith('red')).length;
            expect([zones().length, red()]).toEqual([12, 3]);

            panel.querySelector(`[data-setting="${AVOID_RED}"]`).click();
            frame();

            expect([facts(), zones().length, red()]).toEqual(['7 zones left, 4.4 km, 8 min', 8, 5]);
        });

        test('pcap-derived: after a reload, the panel waits for the first step to know where the player stands', async () => {
            map.id = '0206';
            goTo(FALSESTEP_MARSH);
            expect([facts(), zones()]).toEqual([WAITING, []]);

            play((await messagesOf('thetford-to-falsestep-marsh')).filter(({kind}) => kind === 'request').slice(3, 4));
            expect(zones()).toHaveLength(2);
        });

        test('pcap-derived: with the section folded, the destination, its figures and Stop stay in the head', async () => {
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            play((await messagesOf('thetford-to-falsestep-marsh')).slice(0, 1));
            settingsSync.setBool('settingUiRouteOpen', false);

            expect(panel.querySelector(':scope > input').checked).toBe(false);
            expect(title()).toEqual(['Route to Falsestep Marsh (T5) 2 zones left, 912 m', 'Stop']);
            expect(stop().closest('.collapse-content')).toBeNull();
        });

        test('pcap-derived: Stop answers at once while the next zone loads', async () => {
            const trip = await messagesOf('thetford-to-falsestep-marsh');
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            play(trip.slice(0, trip.findIndex(answers(OperationCodes.ChangeCluster)) + 1));
            expect(map.loading).toBe(true);

            stop().click();
            frame();

            expect([searching(), title()]).toEqual([true, ['Route']]);
        });
    });

    describe('paused, then under way again', () => {
        test.each([
            ['a Mist', 'mist-and-back', FALSESTEP_MARSH, THETFORD, 'Paused in the Mists, goes on when you leave', 3, '2 zones left, 1.1 km, 3 min'],
            ['a random dungeon', 'dungeon-and-back', '1355', '1307', 'Paused in a dungeon, goes on when you leave', 2, '1 zone left, 584 m, 1 min'],
            ['the Roads of Avalon', 'roads-and-back', '4348', '4317', 'Paused on the Roads of Avalon, goes on when you leave', 2, '1 zone left, 231 m, 1 min'],
        ])('pcap-derived: %s', async (_, scenario, start, destination, pause, count, figures) => {
            const messages = await messagesOf(scenario);
            const [enter, leave] = messages.flatMap((message, i) => answers(OperationCodes.Join)(message) ? i : []);
            map.id = start;
            settingsSync.set(DESTINATION, destination);
            play(messages.slice(0, enter));
            expect(zones()).toHaveLength(count);

            play(messages.slice(enter, leave));
            vi.advanceTimersByTime(1500);
            expect([facts(), zones(), routeHandler.signs, settingsSync.get(DESTINATION)]).toEqual([pause, [], [], destination]);

            play(messages.slice(leave, leave + 1));
            expect([facts(), zones().length]).toEqual([figures, count]);
        });

        test.each([
            ['a zone the radar does not know yet', -1, ZONE_UNKNOWN],
            ['the dungeon of a zone', 'DNG-UND-01-MAIN-002', 'Paused in a dungeon, goes on when you leave'],
            ['Knightfall Abbey', '@MISTSDUNGEON@bc595586', 'Paused in the Mists, goes on when you leave'],
            ['an island', 'ISLAND-PLAYER-SWAMP-0001f', 'Paused here, goes on when you leave'],
        ])('synthetic: in %s', (_, zone, pause) => {
            map.id = zone;
            goTo(THETFORD);
            expect(facts()).toBe(pause);
        });
    });

    describe('by the city portals', () => {
        const startOf = async scenario => (await messagesOf(scenario)).slice(0, 2);
        const cityPortals = () => panel.querySelector(`[data-setting="${CITY_PORTALS}"]`);

        test('pcap-derived: the free journey says where it leads, without a word on a price, from Thetford to the arrival in the Outlands', async () => {
            const trip = await messagesOf('thetford-to-widemoor-estuary');
            const [, portalTown, arrival] = trip.flatMap((message, i) => answers(OperationCodes.Join)(message) ? i : []);
            settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);

            play(trip.slice(0, 1));
            expect([facts(), zones()]).toEqual(['2 zones left, 150 m', ['1Thetford (T1)safeTravel Planner to Thetford Portal', '2Thetford Portal (T1)safe', '3Widemoor Estuary (T5)black']]);

            play(trip.slice(1, portalTown + 1));
            expect([facts(), zones()]).toEqual(['1 zone left, 82 m, 1 min', ['1Thetford Portal (T1)safe', '2Widemoor Estuary (T5)black']]);

            play(trip.slice(portalTown + 1, arrival + 1));
            frame();
            expect([searching(), title(), zones()]).toEqual([true, ['Route'], []]);
        });

        test("pcap-derived: in the Conquerors' Hall, the Realmgate says where it leads", async () => {
            const trip = await messagesOf('realmgate-and-back-to-thetford');
            settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);

            play(trip.slice(0, trip.findIndex(({parameters}) => parameters[8] === '0360-HALL-01') + 1));

            expect(facts()).toBe('2 zones left, 104 m, 1 min');
            expect(zones()).toEqual(["1Conquerors' Hall Lvl. 1 (T1)safeCity portal to Thetford Portal", '2Thetford Portal (T1)safe', '3Widemoor Estuary (T5)black']);
        });

        test('pcap-derived: turned off, the head names the switch that opens a way, turned on again the way is there at once', async () => {
            settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);
            play(await startOf('thetford-to-widemoor-estuary'));
            expect(cityPortals().checked).toBe(true);

            cityPortals().click();
            frame();
            expect([title(), zones(), routeHandler.signs]).toEqual([['Route to Widemoor Estuary (T5) No way there, turn on City portals', 'Stop'], [], []]);

            cityPortals().click();
            frame();
            expect(zones()).toHaveLength(3);
        });
    });

    describe('by the Travel Planner', () => {
        const stopsOf = (trip, code) => trip.flatMap((message, i) => answers(code)(message) ? i : []);
        const paid = () => zones().filter(zone => zone.includes('Paid'));

        test.each([
            ['Lymhurst to Thetford, then on foot to Falsestep Marsh', 'journey-lymhurst-to-thetford', FALSESTEP_MARSH,
                '3 zones left, 1.0 km on foot', '1Lymhurst (T1)safeTravel Planner to Thetford Paid', '2 zones left, 965 m, 1 min', TO_FALSESTEP_MARSH],
            ['Thetford to Lymhurst, then Yew Wood', 'journey-thetford-to-lymhurst', YEW_WOOD,
                '2 zones left, 167 m on foot', '1Thetford (T1)safeTravel Planner to Lymhurst Paid', '1 zone left, 112 m, 1 min', ['1Lymhurst (T1)safe', '2Yew Wood (T5)yellow']],
            ['Brecilien to Lymhurst, then Yew Wood', 'journey-brecilien-to-lymhurst', YEW_WOOD,
                '2 zones left, 237 m on foot', '1Brecilien (T1)safeTravel Planner to Lymhurst Paid', '1 zone left, 112 m, 1 min', ['1Lymhurst (T1)safe', '2Yew Wood (T5)yellow']],
        ])('pcap-derived: %s: the player left by the Travel Planner, and the Route goes on from the city of arrival', async (_, scenario, destination, before, step, after, zonesAfter) => {
            const trip = await messagesOf(scenario);
            const [change] = stopsOf(trip, OperationCodes.ChangeCluster);
            const [, arrival] = stopsOf(trip, OperationCodes.Join);
            settingsSync.setBool(FAST_TRAVEL, true);
            settingsSync.set(DESTINATION, destination);

            play(trip.slice(0, 1));
            expect([facts(), zones()[0]]).toEqual([before, step]);

            play(trip.slice(1, change));
            const [{sign, posX, posY}] = routeHandler.signs;
            const {x, y} = EventRouter.getLocalPlayerPosition();
            expect([sign, Math.hypot(posX - x, posY - y) < 8]).toEqual(['travel_planner', true]);

            play(trip.slice(change, arrival + 1));
            expect([facts(), zones()]).toEqual([after, zonesAfter]);
        });

        test('pcap-derived: Lymhurst to Falsestep Marsh, the Route ends where the player went', async () => {
            settingsSync.setBool(FAST_TRAVEL, true);
            settingsSync.set(DESTINATION, FALSESTEP_MARSH);
            play(await messagesOf('journey-lymhurst-to-thetford'));
            expect([searching(), title()]).toEqual([true, ['Route']]);
        });

        test('pcap-derived: off by default, no step is paid, turned on the Route changes at once', async () => {
            settingsSync.set(DESTINATION, '1000');
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            expect([zones().length, paid()]).toEqual([13, []]);

            panel.querySelector(`[data-setting="${FAST_TRAVEL}"]`).click();
            frame();

            expect(zones()).toEqual(['1Thetford (T1)safeTravel Planner to Lymhurst Paid', '2Lymhurst (T1)safe']);
        });

        test('pcap-derived: the time left never breaks between its number and its unit', async () => {
            settingsSync.setBool(FAST_TRAVEL, true);
            settingsSync.set(DESTINATION, '1000');
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            vi.advanceTimersByTime(1500);
            expect(panel.querySelector('[data-route-facts]').textContent).toBe('1 zone left, 63 m on foot, 1\u00A0min');
        });

        test('pcap-derived: to Caerleon the bag is empty', async () => {
            settingsSync.setBool(FAST_TRAVEL, true);
            settingsSync.set(DESTINATION, CAERLEON);
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            expect(zones()).toEqual(['1Thetford (T1)safeTravel Planner to Caerleon, empty bag Paid', '2Caerleon (T7)safe']);
        });

        test.each([
            ['Brecilien', 'with the portals on', {[CITY_PORTALS]: true}, BRECILIEN, 'Fast travel'],
            ['Brecilien', 'with both off', {[CITY_PORTALS]: false}, BRECILIEN, 'Fast travel'],
            ['the Outlands', 'with both off', {[CITY_PORTALS]: false}, WIDEMOOR_ESTUARY, 'City portals'],
            ['the Outlands', 'with fast travel on', {[CITY_PORTALS]: false, [FAST_TRAVEL]: true}, WIDEMOOR_ESTUARY, 'City portals'],
        ])('pcap-derived: no way from Thetford to %s %s, the head names the switch that opens one', async (_, __, switches, destination, name) => {
            Object.entries(switches).forEach(([key, on]) => settingsSync.setBool(key, on));
            settingsSync.set(DESTINATION, destination);
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            expect([facts(), zones()]).toEqual([`No way there, turn on ${name}`, []]);

            goTo(FALSESTEP_MARSH);
            expect([facts().slice(0, 12), zones()]).toEqual(['2 zones left', TO_FALSESTEP_MARSH]);
        });

        test('pcap-derived: from Brecilien to the Outlands both switches are needed, and the head names both', async () => {
            settingsSync.setBool(CITY_PORTALS, false);
            settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);
            play((await messagesOf('journey-brecilien-to-lymhurst')).slice(0, 2));
            expect(facts()).toBe('No way there, turn on City portals and Fast travel');
        });

        test('synthetic: from a tutorial zone nothing opens a way, and no switch is named', () => {
            map.id = '1010';
            receive({kind: 'request', parameters: {1: [-181, 212], 4: 5.5, 253: OperationCodes.Move}});
            goTo(THETFORD);
            expect([facts(), zones()]).toEqual(['No way there from where you are', []]);
        });

        test('pcap-derived: turned on then off on the way, the Route takes the journey, then goes back to the same zones on foot', async () => {
            settingsSync.set(DESTINATION, '1000');
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            vi.advanceTimersByTime(1500);
            const onFoot = [facts(), zones(), routeHandler.signs];
            const fastTravel = panel.querySelector(`[data-setting="${FAST_TRAVEL}"]`);

            fastTravel.click();
            frame();
            expect([facts(), paid().length]).toEqual(['1 zone left, 63 m on foot, 1 min', 1]);

            fastTravel.click();
            frame();
            expect([facts(), zones(), routeHandler.signs]).toEqual(onFoot);
        });
    });

    describe('by a S.A.F.E. portal', () => {
        const [DROWNFIELD_RUT, ELDERSLEEP, ARTHURS_REST] = ['0332', '1357', '4300'];
        const AT_RANDOM = 'Arrival at randomblackThe Route starts again from there';
        const IN_THETFORD_PORTAL = ['1Thetford Portal (T1)safeS.A.F.E. portal Paid', AT_RANDOM];

        test('pcap-derived: to the portal, then on from the zone where the player landed, then from Thetford Portal again after the way back', async () => {
            const trip = await messagesOf('safe-portal-and-back');
            const [, landed, back] = trip.flatMap((message, i) => answers(OperationCodes.Join)(message) ? i : []);
            settingsSync.setBool(SAFE_PORTALS, true);
            settingsSync.set(DESTINATION, DROWNFIELD_RUT);

            play(trip.slice(0, 2));
            vi.advanceTimersByTime(1500);
            expect([facts(), zones()]).toEqual(['95 m to the S.A.F.E. portal, 1 min', IN_THETFORD_PORTAL]);

            play(trip.slice(2, landed - 1));
            const [{sign, posX, posY}] = routeHandler.signs;
            const {x, y} = EventRouter.getLocalPlayerPosition();
            expect([sign, Math.hypot(posX - x, posY - y) < 8]).toEqual(['safe_portal', true]);

            play(trip.slice(landed - 1, landed + 2));
            vi.advanceTimersByTime(1500);
            expect([facts(), zones(), warnings()]).toEqual(['4 zones left, 3.0 km, 5 min', [
                '1Driftwood Vale (T5)black', '2Murdergulch Trail (T7)black', '3Murdergulch Cross (T5)black', '4Murdergulch Divide (T8)black', '5Drownfield Rut (T6)black',
            ], ['4 black zones']]);

            play(trip.slice(landed + 2, back + 1));
            expect([facts(), zones()]).toEqual(['0 m to the S.A.F.E. portal, 1 min', IN_THETFORD_PORTAL]);
        });

        test('pcap-derived: from Lymhurst, the zones before the portal are told, and the meters go to the portal', async () => {
            settingsSync.setBool(SAFE_PORTALS, true);
            settingsSync.setBool(AVOID_BLACK, false);
            settingsSync.set(DESTINATION, ELDERSLEEP);
            play((await messagesOf('journey-lymhurst-to-thetford')).slice(0, 1));
            expect([facts(), zones()]).toEqual(['145 m to the S.A.F.E. portal', ['1Lymhurst (T1)safeTravel Planner to Lymhurst Portal', '2Lymhurst Portal (T1)safeS.A.F.E. portal Paid', AT_RANDOM]]);
        });

        test('pcap-derived: off by default, and turned on then off the same zones come back', async () => {
            settingsSync.set(DESTINATION, DROWNFIELD_RUT);
            play((await messagesOf('safe-portal-and-back')).slice(0, 2));
            const onFoot = [zones(), warnings(), routeHandler.signs];
            expect([zones().length, warnings()]).toEqual([8, ['7 black zones']]);
            const safePortals = panel.querySelector(`[data-setting="${SAFE_PORTALS}"]`);

            safePortals.click();
            frame();
            expect(zones()).toEqual(IN_THETFORD_PORTAL);

            safePortals.click();
            frame();
            expect([zones(), warnings(), routeHandler.signs]).toEqual(onFoot);
        });

        test('pcap-derived: turned on, a zone the portal does not make nearer stays on foot', async () => {
            settingsSync.setBool(SAFE_PORTALS, true);
            settingsSync.set(DESTINATION, WIDEMOOR_ESTUARY);
            play((await messagesOf('safe-portal-and-back')).slice(0, 1));
            expect([zones(), warnings()]).toEqual([['1Thetford Portal (T1)safe', '2Widemoor Estuary (T5)black'], ['1 black zone']]);
        });

        test('pcap-derived: the black zones are told without a number, for the arrival is in one and how many follow is not known', async () => {
            settingsSync.setBool(SAFE_PORTALS, true);
            settingsSync.set(DESTINATION, DROWNFIELD_RUT);
            play((await messagesOf('safe-portal-and-back')).slice(0, 1));
            expect(warnings()).toEqual(['Paid', 'Black zones']);
        });

        test('synthetic: from Caerleon to a safe city of the Outlands, the red zones before the portal are told without a number too', () => {
            [AVOID_RED, AVOID_BLACK].forEach(key => settingsSync.setBool(key, false));
            settingsSync.setBool(SAFE_PORTALS, true);
            settingsSync.set(DESTINATION, ARTHURS_REST);
            play([{kind: 'response', parameters: {8: CAERLEON, 9: [19, 21], 253: OperationCodes.Join}}]);
            expect(warnings()).toEqual(['Paid', 'Red zones', 'Black zones']);
        });
    });

    describe('warnings in the head', () => {
        const joins = trip => trip.flatMap((message, i) => answers(OperationCodes.Join)(message) ? i : []);
        const [LYMHURST, SHIFTSHADOW_EXPANSE, WHITEPEAK_SPRING] = ['1000', '2205', '4348'];
        const setAll = switches => Object.entries(switches).forEach(([key, on]) => settingsSync.setBool(key, on));
        const AVOID_NOTHING = {[AVOID_RED]: false, [AVOID_BLACK]: false};

        test.each([
            ['on foot to Lymhurst, none', LYMHURST, {}, []],
            ['a paid journey to Lymhurst', LYMHURST, {[FAST_TRAVEL]: true}, ['Paid']],
            ['three red zones to Caerleon, although they are avoided', CAERLEON, {}, ['3 red zones']],
            ['five red zones to Caerleon when nothing is avoided', CAERLEON, AVOID_NOTHING, ['5 red zones']],
            ['Fast travel on to a zone that no journey helps to reach, none', FALSESTEP_MARSH, {[FAST_TRAVEL]: true}, []],
            ['the destination counts, a black zone', WIDEMOOR_ESTUARY, {}, ['1 black zone']],
        ])('pcap-derived: from Thetford, %s', async (_, destination, switches, expected) => {
            setAll(switches);
            settingsSync.set(DESTINATION, destination);
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            expect(warnings()).toEqual(expected);
        });

        test.each([
            ['avoided', {}, ['Paid', '1 red zone', '2 black zones']],
            ['not avoided', AVOID_NOTHING, ['Paid', '3 red zones', '2 black zones']],
        ])('pcap-derived: from a black zone, which does not count, to a red one, both %s: the three warnings', async (_, switches, expected) => {
            map.id = WHITEPEAK_SPRING;
            setAll({...switches, [FAST_TRAVEL]: true});
            settingsSync.set(DESTINATION, SHIFTSHADOW_EXPANSE);
            play((await messagesOf('roads-and-back')).slice(0, 1));
            expect(warnings()).toEqual(expected);
        });

        test('pcap-derived: the warning goes away with the last black zone, then with the paid journey', async () => {
            settingsSync.setBool(FAST_TRAVEL, true);
            settingsSync.set(DESTINATION, LYMHURST);
            const out = await messagesOf('out-of-the-outlands');
            const [, widemoorEstuary, thetfordPortal] = joins(out);

            play(out.slice(0, widemoorEstuary));
            expect(warnings()).toEqual(['Paid', '1 black zone']);
            play(out.slice(widemoorEstuary, thetfordPortal + 1));
            expect(warnings()).toEqual(['Paid']);

            settingsSync.set(DESTINATION, YEW_WOOD);
            const journey = await messagesOf('journey-thetford-to-lymhurst');
            play(journey.slice(0, 1));
            expect(warnings()).toEqual(['Paid']);
            play(journey.slice(1));
            expect(warnings()).toEqual([]);
        });

        test('synthetic: the warning goes away with the last red zone', () => {
            settingsSync.set(DESTINATION, LYMHURST);
            const join = (zone, place) => play([{kind: 'response', parameters: {8: zone, 9: place, 253: OperationCodes.Join}}]);
            join(CAERLEON, [19, 21]);
            const redZones = routeHandler.steps.filter(({zone}) => defaultZonesDatabase.getZone(zone).pvpType === 'red');
            expect(warnings()).toEqual(['3 red zones']);

            join(redZones.at(-1).zone, [19, 21]);
            expect(warnings()).toEqual([]);
        });

        test('pcap-derived: a switch changes the warnings at once, Stop takes them away', async () => {
            settingsSync.set(DESTINATION, CAERLEON);
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            panel.querySelector(`[data-setting="${FAST_TRAVEL}"]`).click();
            frame();
            expect(warnings()).toEqual(['Paid']);

            stop().click();
            frame();
            expect(warnings()).toEqual([]);
        });

        test('pcap-derived: no way and a pause warn of nothing', async () => {
            settingsSync.set(DESTINATION, BRECILIEN);
            play((await messagesOf('journey-thetford-to-lymhurst')).slice(0, 2));
            expect(warnings()).toEqual([]);

            settingsSync.set(DESTINATION, CAERLEON);
            frame();
            expect(warnings()).toEqual(['3 red zones']);
            map.id = '@MISTS@0f579d32-36cb-44e4-a0f1-40b322cb24fc';
            frame();
            expect(warnings()).toEqual([]);
        });

        test('pcap-derived: each warning has its mark beside its words: coins, or the dot of the color', async () => {
            map.id = WHITEPEAK_SPRING;
            settingsSync.setBool(FAST_TRAVEL, true);
            settingsSync.set(DESTINATION, SHIFTSHADOW_EXPANSE);
            play((await messagesOf('roads-and-back')).slice(0, 1));
            const marks = [...panel.querySelectorAll('h2 [data-route-warnings] > .setting-tag')].map(tag => tag.firstElementChild);
            expect(marks[0].dataset.lucide).toBe('coins');
            expect(marks.slice(1).map(mark => [mark.classList.contains('setting-dot'), mark.style.background])).toEqual([[true, '#ff3b30'], [true, '#05070d']]);
        });
    });

    test('synthetic: the switches that cost silver carry the same badge as the head, the free one does not', () => {
        const tagOf = key => panel.querySelector(`[data-row="${key}"] .setting-tag`);
        for (const key of [FAST_TRAVEL, SAFE_PORTALS]) {
            expect(textOf(tagOf(key))).toBe('Paid');
            expect(tagOf(key).firstElementChild.dataset.lucide).toBe('coins');
        }
        expect(tagOf(CITY_PORTALS)).toBeNull();
    });

    test('synthetic: leaving the page stops the clock of the panel', () => {
        expect(vi.getTimerCount()).toBe(1);
        activation.abort();
        expect(vi.getTimerCount()).toBe(0);
    });
});
