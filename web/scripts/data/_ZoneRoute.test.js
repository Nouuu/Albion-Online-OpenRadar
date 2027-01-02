import {describe, expect, test} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {readJSON} from '../__fixtures__/realDatabases.js';
import {destinationsNamed, distanceLeft, zonesToCross} from './ZoneRoute.js';
import {OperationCodes} from '../utils/OperationCodes.js';

const zones = readJSON('zones.json');
const RED_AND_BLACK = ['red', 'black'];
const ON_FOOT = ['exit'];
const WITH_PORTALS = ['exit', 'portal', 'journey'];
const WITH_FAST_TRAVEL = ['exit', 'paidJourney', 'emptyBagJourney'];
const WITH_BOTH = [...WITH_PORTALS, 'paidJourney', 'emptyBagJourney'];

describe('zones to cross', () => {
    test('pcap-derived: from Thetford to Falsestep Marsh, the player left each zone by the exit of the Route', async () => {
        const {messages} = await loadFixture('router', 'thetford-to-falsestep-marsh');
        const stays = [];
        for (const {parameters} of messages) {
            if (parameters[253] === OperationCodes.Join) stays.push({zone: parameters[8], places: [parameters[9]]});
            if (parameters[253] === OperationCodes.Move) stays.at(-1).places.push(parameters[1]);
        }
        const [x, y] = stays[0].places[0];

        const steps = zonesToCross(zones, {zone: '0000', x, y}, '0220', RED_AND_BLACK, WITH_PORTALS);

        expect(steps.map(({zone}) => zone)).toEqual(stays.map(({zone}) => zone));
        for (const [i, {exit}] of steps.slice(0, -1).entries()) {
            const [lastX, lastY] = stays[i].places.at(-1);
            expect(Math.hypot(exit.x - lastX, exit.y - lastY)).toBeLessThan(8);
        }
        expect(steps.at(-1)).toEqual({zone: '0220'});
    });

    test.each([
        ['the south-east one', {x: 50, y: 50}, {x: 58, y: 58}],
        ['the north one', {x: 10, y: 80}, {x: 0, y: 89}],
    ])('synthetic: two exits of Thetford Portal lead to Widemoor Pool, the nearest is taken: %s', (_, at, exit) => {
        expect(zonesToCross(zones, {zone: '0301', ...at}, '0312', RED_AND_BLACK, WITH_PORTALS)).toMatchObject([{zone: '0301', exit}, {zone: '0312'}]);
    });

    test('synthetic: straight across Caerleon, the door of its bank lies on the way and is left alone', () => {
        const steps = zonesToCross(zones, {zone: '3003', x: 131, y: -25}, '3201', RED_AND_BLACK, WITH_PORTALS);
        expect(steps).toMatchObject([{zone: '3003', exit: {x: -111, y: -25}}, {zone: '3201'}]);
    });

    test.each([
        ["the Conquerors' Hall of Thetford would save 14 m on the way to Lymhurst", {zone: '0000', x: -63.5, y: 104.5}, '1000', RED_AND_BLACK, 12],
        ["a Smuggler's Den would save 65 m between two zones of the Outlands", {zone: '2356', x: 0, y: 0}, '2343', ['red'], 2],
    ])('synthetic: a Route never comes back to a zone it left: %s', (_, from, to, avoided, zonesLeft) => {
        const crossedZones = zonesToCross(zones, from, to, avoided, WITH_PORTALS).map(({zone}) => zone);
        expect(crossedZones).toHaveLength(zonesLeft + 1);
        expect(new Set(crossedZones).size).toBe(zonesLeft + 1);
    });

    const ROYAL_CITIES = {Thetford: '0000', Lymhurst: '1000', Bridgewatch: '2000', Martlock: '3004', 'Fort Sterling': '4000'};
    const CAERLEON = '3003';
    const crossed = (from, to, avoided = RED_AND_BLACK, kinds = WITH_PORTALS) => zonesToCross(zones, {zone: from, x: 0, y: 0}, to, avoided, kinds).slice(1, -1).map(({zone}) => zones[zone].pvpType);

    test.each(Object.entries(ROYAL_CITIES))('synthetic: %s is joined to the other royal cities without a red or a black zone', (_, city) => {
        for (const other of Object.values(ROYAL_CITIES).filter(id => id !== city)) {
            expect(crossed(city, other), `${city} to ${other}`).not.toContain('red');
            expect(crossed(city, other), `${city} to ${other}`).not.toContain('black');
        }
    });

    test.each(Object.entries(ROYAL_CITIES))('synthetic: from %s, Caerleon costs 3 red zones', (_, city) => {
        expect(crossed(city, CAERLEON).filter(pvpType => pvpType === 'red')).toHaveLength(3);
    });

    test.each([
        ['red and black avoided', ['red', 'black'], 11, 3, 7017],
        ['red avoided', ['red'], 11, 3, 7017],
        ['black avoided', ['black'], 7, 5, 4349],
        ['nothing avoided', [], 7, 5, 4349],
    ])('synthetic: from Thetford to Caerleon, %s: the zones left, the red ones, the meters', (_, avoided, zonesLeft, red, meters) => {
        const steps = zonesToCross(zones, {zone: '0000', x: 0, y: 0}, CAERLEON, avoided, WITH_PORTALS);
        expect(steps).toHaveLength(zonesLeft + 1);
        expect(crossed('0000', CAERLEON, avoided).filter(pvpType => pvpType === 'red')).toHaveLength(red);
        expect(Math.round(distanceLeft(steps, {x: 0, y: 0}))).toBe(meters);
    });

    test.each([
        ['avoided', RED_AND_BLACK, 4, 2917],
        ['allowed', ['red'], 5, 2610],
    ])('synthetic: from Lymhurst Portal to Stonemouth Bay, black %s: the black zones on the way, the meters', (_, avoided, black, meters) => {
        expect(crossed('1301', '3335', avoided).filter(pvpType => pvpType === 'black')).toHaveLength(black);
        expect(Math.round(distanceLeft(zonesToCross(zones, {zone: '1301', x: 0, y: 0}, '3335', avoided, WITH_PORTALS), {x: 0, y: 0}))).toBe(meters);
    });

    test('synthetic: the distance left goes down as the player walks to the exit', () => {
        const steps = zonesToCross(zones, {zone: '0220', x: -159, y: 231}, '0000', RED_AND_BLACK, WITH_PORTALS);
        const {exit} = steps[0];
        const atTheStart = distanceLeft(steps, {x: -159, y: 231});
        const atTheExit = distanceLeft(steps, exit);
        expect(atTheStart).toBeCloseTo(1058.5, 0);
        expect(atTheStart - atTheExit).toBeCloseTo(1.1 * Math.hypot(exit.x + 159, exit.y - 231), 6);
    });

    test('synthetic: measured on the ground, the meters of this zone take the place of its straight line, the zones ahead keep theirs', () => {
        const steps = zonesToCross(zones, {zone: '0220', x: -159, y: 231}, '0000', RED_AND_BLACK, WITH_PORTALS);
        const ahead = distanceLeft(steps, steps[0].exit);
        expect(distanceLeft(steps, {x: -159, y: 231}, 200)).toBeCloseTo(200 + ahead, 6);
    });

    test.each([
        ['Whitepeak Spring, on foot', '4348', ON_FOOT, 2],
        ['Greenshore Bay, on foot', '1355', ON_FOOT, 18],
        ['Greenshore Bay, back through the royal cities', '1355', WITH_PORTALS, 4],
    ])('synthetic: in the Outlands, from Thetford Portal to %s, as few black zones as possible', (_, zone, kinds, count) => {
        expect(crossed('0301', zone, RED_AND_BLACK, kinds).filter(pvpType => pvpType === 'black')).toHaveLength(count);
    });

    describe('by the city portals', () => {
        const LYMHURST = {zone: '1000', x: 0, y: 0};
        const THETFORD = {zone: '0000', x: 0, y: 0};
        const shortcuts = steps => steps.flatMap(({zone, kind}) => ['portal', 'journey'].includes(kind) ? [`${kind} from ${zones[zone].name}`] : []);

        test.each([
            ['Lymhurst to Windgrass Border, beside Martlock Portal, goes through Martlock', LYMHURST, '3318', RED_AND_BLACK, ['journey from Martlock'], 14, 0, 9363],
            ['the same with nothing avoided', LYMHURST, '3318', [], ['journey from Martlock'], 15, 0, 7284],
            ['Lymhurst to Stonemouth Bay leaves by Lymhurst Portal', LYMHURST, '3335', RED_AND_BLACK, ['journey from Lymhurst'], 6, 4, 3017],
            ['Thetford to Farshore Bay crosses no black zone', THETFORD, '2325', RED_AND_BLACK, ['journey from Bridgewatch'], 16, 0, 8786],
            ["the Conquerors' Hall of Thetford to Widemoor Estuary takes the Realmgate", {zone: '0360-HALL-01', x: 0, y: 0}, '0316', RED_AND_BLACK, ["portal from Conquerors' Hall Lvl. 1"], 2, 0, 129],
            ['Whitepeak Spring to Thetford comes back by Thetford Portal', {zone: '4348', x: 61, y: 350}, '0000', RED_AND_BLACK, ['journey from Thetford Portal'], 4, 2, 2301],
        ])('synthetic: %s', (_, from, to, avoided, by, zonesLeft, black, meters) => {
            const steps = zonesToCross(zones, from, to, avoided, WITH_PORTALS);
            expect(shortcuts(steps)).toEqual(by);
            expect(steps).toHaveLength(zonesLeft + 1);
            expect(steps.slice(1, -1).filter(({zone}) => zones[zone].pvpType === 'black')).toHaveLength(black);
            expect(Math.round(distanceLeft(steps, from))).toBe(meters);
        });

        test("pcap-derived: just out of the Realmgate of Thetford, the city is reached by the door of its hall, not by the Portal Town again", async () => {
            const {messages} = await loadFixture('router', 'realmgate-and-back-to-thetford');
            const [x, y] = messages.find(({parameters}) => parameters[8] === '0360-HALL-01').parameters[9];

            const steps = zonesToCross(zones, {zone: '0360-HALL-01', x, y}, '0000', RED_AND_BLACK, WITH_PORTALS);

            expect(steps.map(({zone}) => zones[zone].name)).toEqual(["Conquerors' Hall Lvl. 1", 'Thetford']);
            expect(Math.round(distanceLeft(steps, {x, y}))).toBe(81);
        });

        test('synthetic: on foot there is no way from Thetford to the Outlands, nor back', () => {
            expect(zonesToCross(zones, THETFORD, '2325', RED_AND_BLACK, ON_FOOT)).toBeNull();
            expect(zonesToCross(zones, {zone: '2325', x: 0, y: 0}, '0000', RED_AND_BLACK, ON_FOOT)).toBeNull();
        });

        test('real zones: each royal city has one Portal Town, joined by a Realmgate and by a free journey, and nothing else has any', () => {
            const joined = Object.values(zones).flatMap(({name, links = []}) => links.filter(([kind]) => ['portal', 'journey'].includes(kind)).map(([kind, to]) => `${name}, ${kind} to ${zones[to].name}`));
            expect(joined.sort()).toEqual(Object.keys(ROYAL_CITIES).flatMap(city => [
                `${city} Portal, journey to ${city}`, `${city} Portal, portal to Conquerors' Hall Lvl. 1`, `${city}, journey to ${city} Portal`, `Conquerors' Hall Lvl. 1, portal to ${city} Portal`,
            ]).sort());
        });
    });

    describe('synthetic: by the Travel Planner', () => {
        const CITIES = {...ROYAL_CITIES, Brecilien: '5000', Caerleon: CAERLEON};
        const kindsOf = steps => steps.map(({kind}) => kind).filter(Boolean);

        test.each(Object.entries(CITIES))('%s reaches each other city in one journey, never a chain, with an empty bag for Caerleon alone', (city, zone) => {
            for (const [otherCity, other] of Object.entries(CITIES).filter(([, id]) => id !== zone)) {
                const withCaerleon = [city, otherCity].includes('Caerleon');
                const steps = zonesToCross(zones, {zone, x: 0, y: 0}, other, RED_AND_BLACK, WITH_BOTH);
                expect(kindsOf(steps), `${city} to ${otherCity}`).toEqual([withCaerleon ? 'emptyBagJourney' : 'paidJourney']);
            }
        });

        test.each([
            ['Lymhurst to Falsestep Marsh goes on from Thetford', {zone: '1000', x: -31.214417, y: 15.974066}, '0220', WITH_FAST_TRAVEL, ['paidJourney', 'exit', 'exit'], 1013],
            ['Dusklight Fen to Lymhurst walks to the Travel Planner of Thetford', {zone: '0206', x: 70, y: 370.5}, '1000', WITH_FAST_TRAVEL, ['exit', 'paidJourney'], 114],
            ['Lymhurst to Windgrass Border takes a paid journey, then the free one', {zone: '1000', x: 0, y: 0}, '3318', WITH_BOTH, ['paidJourney', 'journey', 'exit'], 156],
            ['Falsestep Marsh to Thetford stays on foot, no journey would help', {zone: '0220', x: -159, y: 231}, '0000', WITH_BOTH, ['exit', 'exit'], 1058],
        ])('%s', (_, from, to, kinds, taken, meters) => {
            const steps = zonesToCross(zones, from, to, RED_AND_BLACK, kinds);
            expect(kindsOf(steps)).toEqual(taken);
            expect(Math.round(distanceLeft(steps, from))).toBe(meters);
        });

        test('from Brecilien there is a way to a royal city with the Travel Planner alone, and to the Outlands with the city portals too', () => {
            const brecilien = {zone: '5000', x: 0, y: 0};
            const wayTo = (to, kinds) => zonesToCross(zones, brecilien, to, RED_AND_BLACK, kinds)?.length ?? 0;
            expect([wayTo('1000', WITH_PORTALS), wayTo('1000', WITH_FAST_TRAVEL)]).toEqual([0, 2]);
            expect([wayTo('1355', WITH_PORTALS), wayTo('1355', WITH_FAST_TRAVEL), wayTo('1355', WITH_BOTH)]).toEqual([0, 0, 8]);
        });
    });

    describe('by the S.A.F.E. portals', () => {
        const WITH_SAFE_PORTALS = [...WITH_PORTALS, 'safe'];
        const THETFORD_PORTAL = {zone: '0301', x: 10, y: 0};
        const portalTaken = steps => steps.find(({kind}) => kind === 'safe')?.zone;

        test('pcap-derived: from where a player stood in Thetford Portal, the portal comes after the zones known, then the destination', () => {
            expect(zonesToCross(zones, THETFORD_PORTAL, '4337', ['red'], WITH_SAFE_PORTALS)).toEqual([
                {zone: '0301', kind: 'safe', exit: {x: -31, y: 76}, distance: Math.hypot(41, 76)},
                {zone: '4337'},
            ]);
        });

        test.each([
            ['18 m shorter on average, taken', 'Everwinter Passage', '4337', ['red'], '0301'],
            ['13 m longer on average, left alone', 'Driftwood Vale', '1321', ['red'], undefined],
            ['6.8 black zones on average instead of 7, taken, although it is 430 m longer', 'Shaleheath Steep', '3338', RED_AND_BLACK, '0301'],
            ['5.1 black zones on average instead of 5, left alone', 'Citadel of Ash', '2355', RED_AND_BLACK, undefined],
        ])('real zones: from Thetford Portal, %s: %s', (_, name, to, avoided, taken) => {
            expect(zones[to].name).toBe(name);
            expect(portalTaken(zonesToCross(zones, THETFORD_PORTAL, to, avoided, WITH_SAFE_PORTALS))).toBe(taken);
        });

        test('real zones: an arrival in the destination itself has nothing left to walk, which makes the portal 4 m shorter', () => {
            expect(zones['0301'].safePortal.arrivals).toContain('1321');
            expect(portalTaken(zonesToCross(zones, {zone: '0301', x: 5, y: 10}, '1321', ['red'], WITH_SAFE_PORTALS))).toBe('0301');
        });

        test('real zones: from Bridgewatch Portal to Widemoor Fen, the portal of Martlock Portal is the better one, 20 m shorter than without', () => {
            expect(portalTaken(zonesToCross(zones, {zone: '2301', x: 10, y: 0}, '0348', ['red'], WITH_SAFE_PORTALS))).toBe('3301');
        });

        test('real zones: from Lymhurst, the free journey to its Portal Town comes before the portal', () => {
            const steps = zonesToCross(zones, {zone: '1000', x: 10, y: 0}, '1357', [], WITH_SAFE_PORTALS);
            expect(steps.map(({zone, kind}) => [zones[zone].name, kind])).toEqual([['Lymhurst', 'journey'], ['Lymhurst Portal', 'safe'], ['Eldersleep', undefined]]);
        });

        test('real zones: without the switch the portal is never taken', () => {
            expect(portalTaken(zonesToCross(zones, THETFORD_PORTAL, '4337', ['red'], WITH_PORTALS))).toBeUndefined();
        });

        test('real zones: on foot no arrival has a way back to the royal continent, so the portal opens none', () => {
            expect(zonesToCross(zones, THETFORD_PORTAL, '0220', RED_AND_BLACK, ['exit', 'safe'])).toBeNull();
        });

        test('real zones: each Portal Town has 43 arrivals of its own, all in black zones a player can leave', () => {
            const portals = Object.values(zones).filter(({safePortal}) => safePortal);
            const arrivals = portals.flatMap(({safePortal}) => safePortal.arrivals);
            expect(portals.map(({name}) => name).sort()).toEqual(['Bridgewatch Portal', 'Fort Sterling Portal', 'Lymhurst Portal', 'Martlock Portal', 'Thetford Portal']);
            expect(portals.map(({safePortal}) => safePortal.arrivals.length)).toEqual([43, 43, 43, 43, 43]);
            expect(new Set(arrivals).size).toBe(215);
            expect(arrivals.filter(zone => zones[zone].pvpType !== 'black' || !zones[zone].links)).toEqual([]);
        });
    });

    test('pcap-derived: no way from a Mist, which is not in the list of zones', () => {
        expect(zonesToCross(zones, {zone: '@MISTS@0f579d32-36cb-44e4-a0f1-40b322cb24fc', x: 266, y: -296}, '0000', RED_AND_BLACK, WITH_PORTALS)).toBeNull();
    });
});

describe('synthetic: names typed by the player', () => {
    const found = text => destinationsNamed(zones, text).map(([, {name}]) => name);

    test.each([
        ['a royal city and its Portal Town', 'thetford', ['Thetford', 'Thetford Portal']],
        ['Caerleon alone, without its market and its bank', 'Caerleon', ['Caerleon']],
        ['Brecilien, before the zones named after it', 'brecilien', ['Brecilien', 'Brecilien Copse', 'Brecilien Grove', 'Brecilien Thicket', 'Brecilien Weald']],
        ['a city of the Outlands', "merlyn's", ["Merlyn's Rest"]],
        ['a starting town', 'swamp cross', ['Swamp Cross']],
        ['an open world zone, by a part of its name', 'light fen', ['Dusklight Fen']],
        ['no underground passage', 'redstone pass', []],
        ["no Conquerors' Hall", 'conquerors', []],
        ['no zone without an exit', 'veganimtest', []],
        ['nothing for a name with a mistake', 'lymhrst', []],
    ])('%s', (_, text, names) => {
        expect(found(text)).toEqual(names);
    });

    test('names come in alphabetical order', () => {
        const names = found('marsh');
        expect(names.length).toBeGreaterThan(6);
        expect(names).toEqual([...names].sort());
    });

    test('a tutorial zone is not proposed: no exit joins it to the rest of the world', () => {
        expect(found('mountain fort')).toEqual([]);
        expect(zonesToCross(zones, {zone: '1000', x: 0, y: 0}, '1010', RED_AND_BLACK, WITH_PORTALS)).toBeNull();
    });
});
