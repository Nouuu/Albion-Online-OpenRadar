import {describe, expect, test} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {readJSON} from '../__fixtures__/realDatabases.js';
import {destinationsNamed, zonesToCross} from './ZoneRoute.js';

const zones = readJSON('zones.json');

describe('zones to cross', () => {
    test('pcap-derived: from Thetford to Falsestep Marsh, the player left each zone by the exit of the Route', async () => {
        const {messages} = await loadFixture('router', 'thetford-to-falsestep-marsh');
        const stays = [];
        for (const {parameters} of messages) {
            if (parameters[253] === 2) stays.push({zone: parameters[8], places: [parameters[9]]});
            if (parameters[253] === 22) stays.at(-1).places.push(parameters[1]);
        }
        const [x, y] = stays[0].places[0];

        const steps = zonesToCross(zones, {zone: '0000', x, y}, '0220');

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
        expect(zonesToCross(zones, {zone: '0301', ...at}, '0312')).toEqual([{zone: '0301', exit}, {zone: '0312'}]);
    });

    test('synthetic: straight across Caerleon, the door of its bank lies on the way and is left alone', () => {
        const steps = zonesToCross(zones, {zone: '3003', x: 131, y: -25}, '3201');
        expect(steps).toEqual([{zone: '3003', exit: {x: -111, y: -25}}, {zone: '3201'}]);
    });

    const ROYAL_CITIES = {Thetford: '0000', Lymhurst: '1000', Bridgewatch: '2000', Martlock: '3004', 'Fort Sterling': '4000'};
    const CAERLEON = '3003';
    const crossed = (from, to) => zonesToCross(zones, {zone: from, x: 0, y: 0}, to).slice(1, -1).map(({zone}) => zones[zone].pvpType);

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
        ['Whitepeak Spring', '4348', 2],
        ['Greenshore Bay', '1355', 18],
    ])('synthetic: in the Outlands, from Thetford Portal to %s, as few black zones as possible', (_, zone, count) => {
        expect(crossed('0301', zone).filter(pvpType => pvpType === 'black')).toHaveLength(count);
    });

    test('synthetic: no way without a city portal from Thetford to the Outlands', () => {
        expect(zonesToCross(zones, {zone: '0000', x: 0, y: 0}, '2325')).toBeNull();
    });

    test('pcap-derived: no way from a Mist, which is not in the list of zones', () => {
        expect(zonesToCross(zones, {zone: '@MISTS@0f579d32-36cb-44e4-a0f1-40b322cb24fc', x: 266, y: -296}, '0000')).toBeNull();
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
        expect(zonesToCross(zones, {zone: '1000', x: 0, y: 0}, '1010')).toBeNull();
    });
});
