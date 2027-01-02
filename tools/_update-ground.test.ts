import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';
import {groundOfZone, readWorld, updateGround, xmlTree} from './update-ground';

const collision = (rows: string[]) => Buffer.from([...rows].reverse().flatMap(row => [...row].flatMap(cell => [0, cell === '#' ? 1 : 0]))).toString('base64');

const SHAPES: Record<string, string[]> = {
    FIELD: Array(10).fill('..........'),
    ROCK: ['#'],
    FENCE: ['###'],
    NOTHING: ['.'],
    POSTS: ['#..#'],
    WALL: Array(10).fill('#'),
    WALL_WITH_A_HOLE: ['#', '#', '#', '#', '.', '#', '#', '#', '#', '#'],
    WALL_WITH_A_PASSAGE: ['#', '#', '#', '#', '.', '.', '#', '#', '#', '#'],
};
const INSIDE: Record<string, string> = {
    GATE: '<actionbuilding/><castlegate/>',
    POSTS: '<actionbuilding/><castlegate/>',
    SHOP: '<actionbuilding/>',
    DEN: '<mobspawnpoint mobname="WOLF"/>',
    FORTRESS_WALL: '<fortificationtileswitch><DEFAULT><T3><tile name="SHOP"/></T3></DEFAULT><ACTIVE><T5><tile name="FENCE"/></T5><T6><tile name="POSTS"/></T6></ACTIVE></fortificationtileswitch>',
};

function tile(name: string, shape = name) {
    const rows = SHAPES[shape];
    const type = shape === 'FIELD' ? 'Ground' : 'Object';
    return `<tile name="${name}" width="${rows[0].length}" height="${rows.length}" offset="0 0" type="${type}" collision="${shape}">${INSIDE[name] ?? ''}</tile>`;
}

const TILES = `<?xml version="1.0"?><tiles>
    <collisions>${Object.entries(SHAPES).map(([id, rows]) => `<c id="${id}" value="${collision(rows)}"/>`).join('')}</collisions>
    ${Object.keys(SHAPES).map(shape => tile(shape)).join('')}${tile('GATE', 'ROCK')}${tile('SHOP', 'ROCK')}${tile('DEN', 'NOTHING')}${tile('FORTRESS_WALL', 'NOTHING')}
    <compoundtile name="_TWO_ROCKS"><tile name="ROCK" pos="0 0 0"/><layer id="SNOW"><tile name="ROCK" pos="0 0 2"/></layer></compoundtile>
</tiles>`;

const MAPS = `<minimapgendata>
    <texturesgenerated><temp name="Plain" vMin="0 0" vMax="10 10"/><temp name="Clearing" vMin="0 0" vMax="3 2"/></texturesgenerated>
    <floodfillpositions><temp name="Plain" pos="1.5 1.5"/></floodfillpositions>
</minimapgendata>`;

const SPAWNS = '<randomspawnbehaviors><spawnbehavior name="WOLVES"><clustertype><mob name="WOLF"/><mob name="BIG_WOLF"/></clustertype></spawnbehavior></randomspawnbehaviors>';
const MOBS = [{u: 'WOLF', aggro: 1}, {u: 'BIG_WOLF', aggro: 1.5}, {u: 'RABBIT'}];

const world = readWorld(TILES, MAPS, SPAWNS, MOBS);

function ground(pieces: string, {instances = '', templates = {}, corner = 0}: {instances?: string, templates?: Record<string, string>, corner?: number} = {}) {
    const layout = xmlTree(`<cluster><templateinstance ref="Plain" pos="${corner} 0 ${corner}"><activelayer id="SUMMER"/></templateinstance>${instances}</cluster>`);
    const all = {Plain: `<tile name="FIELD" pos="0 0 0"/>${pieces}`, ...templates};
    const trees = new Map(Object.entries(all).map(([name, content]) => [name, xmlTree(`<template><tiles>${content}</tiles></template>`)]));
    const cells = groundOfZone({min: [corner, corner], max: [corner + 10, corner + 10]}, layout, trees, world);
    return Array.from({length: 10}, (_, row) => cells.slice((9 - row) * 10, (10 - row) * 10).join(''));
}

const row = (rows: string[], y: number) => rows[9 - y];

describe('synthetic: the ground of a zone', () => {
    test('everything is free on a field without an object', () => {
        expect(ground('')).toEqual(Array(10).fill('1111111111'));
    });

    test('an object blocks its cells, turned by quarters, and a tilted one turns around its second angle', () => {
        expect(row(ground('<tile name="FENCE" pos="5 0 5"/>'), 5)).toBe('1111100011');
        expect(row(ground('<tile name="FENCE" pos="5 0 5" roty="180"/>'), 4)).toBe('1100011111');

        const upright = ground('<tile name="FENCE" pos="5 0 5" rot="1.5 89 359"/>');

        expect([1, 2, 3, 4, 5].map(y => row(upright, y))).toEqual(['1111111111', '1111101111', '1111101111', '1111101111', '1111111111']);
    });

    test('the pieces of a group stand where the group stands, in its active layers only', () => {
        expect(row(ground('<compoundtile name="_TWO_ROCKS" pos="5 0 5"/>'), 7)).toBe('1111111111');

        const snow = ground('<compoundtile name="_TWO_ROCKS" pos="5 0 5" roty="90" activelayers="SNOW"/>');

        expect(row(snow, 4)).toBe('1111101011');
    });

    test('a layer of the zone that is not active holds nothing', () => {
        expect(row(ground('<layer id="SUMMER"><tile name="ROCK" pos="2 0 5"/></layer><layer id="WINTER"><tile name="ROCK" pos="7 0 5"/></layer>'), 5)).toBe('1101111111');
    });

    test('a shop is a wall, a gate opens, and the list of both at the head of the file is not read twice', () => {
        const members = '<criticalscenemembers><criticalscenemember layerId="WINTER"><tile name="ROCK" pos="1 0 5"/></criticalscenemember></criticalscenemembers>';

        expect(row(ground(`${members}<criticaltile name="SHOP" pos="3 0 5"/><criticaltile name="GATE" pos="6 0 5"/>`), 5)).toBe('1110111111');
    });

    test('a gate drawn open keeps its two posts', () => {
        expect(row(ground('<criticaltile name="POSTS" pos="3 0 5"/>'), 5)).toBe('1110110111');
    });

    test('a wall of a fortress stands at the tier it starts with, and one without a tier is not built', () => {
        const wall = (tier: string) => row(ground(`<criticaltile name="FORTRESS_WALL" pos="3 0 5"><fortificationtileswitch initialtier="${tier}"/></criticaltile>`), 5);

        expect(wall('T5')).toBe('1110001111');
        expect(wall('NONE')).toBe('1111111111');
    });

    test('the cells count from the lowest x and y of the zone', () => {
        expect(row(ground('<tile name="ROCK" pos="2 0 5"/>', {corner: -405}), 5)).toBe('1101111111');
    });

    test('what a wall cuts off is blocked', () => {
        expect(ground('<tile name="WALL" pos="6 0 0"/>')).toEqual(Array(10).fill('1111110000'));
    });

    test('a passage of two cells leads to the other side', () => {
        const rows = ground('<tile name="WALL_WITH_A_PASSAGE" pos="6 0 0"/>');

        expect(row(rows, 4)).toBe('1111111111');
        expect(row(rows, 8)).toBe('1111110111');
    });

    test('a hole of one cell is free and leads nowhere', () => {
        const rows = ground('<tile name="WALL_WITH_A_HOLE" pos="6 0 0"/>');

        expect(row(rows, 5)).toBe('1111111000');
        expect(row(rows, 8)).toBe('1111110000');
    });

    test('a corner of one cell in width is free to its end', () => {
        expect(row(ground('<tile name="FENCE" pos="6 0 6"/><tile name="FENCE" pos="6 0 4"/><tile name="ROCK" pos="9 0 5"/>'), 5)).toBe('1111111110');
    });

    test('there is nothing to walk on without a field', () => {
        const rows = ground('', {templates: {Plain: '<tile name="FIELD" pos="0 0 4"/>'}});

        expect(row(rows, 3)).toBe('0000000000');
        expect(row(rows, 4)).toBe('1111111111');
    });

    test('a place that the game fills in several ways is marked where it is free', () => {
        const rows = ground('', {instances: '<templateinstance ref="Clearing" pos="4 0 8" rot="90" dyn="true"/>', templates: {Clearing: '<tile name="ROCK" pos="0 0 0"/>'}});

        expect([8, 7, 6, 5, 4].map(y => row(rows, y))).toEqual(['1111111111', '1111021111', '1111221111', '1111221111', '1111111111']);
    });

    test('the mobs that attack mark the ground around their fixed place, by the widest radius of their group and 3 m', () => {
        const at = (spawn: string) => ground(`<tile name="SPAWN" pos="5 0 5"><mobspawnpoint ${spawn}/></tile>`).join('').replaceAll('1', '').length;

        expect(at('mobname="RABBIT"')).toBe(0);
        expect(at('mobname="WOLF"')).toBe(52);
        expect(at('spawnbehavior="WOLVES"')).toBe(60);
    });

    test('a den marks the ground too, but not in a place that the game fills in several ways', () => {
        const marked = (rows: string[]) => rows.join('').includes('3');
        const den = '<tile name="DEN" pos="1 0 1"/>';

        expect(marked(ground(den))).toBe(true);
        expect(marked(ground('', {instances: '<templateinstance ref="Clearing" pos="4 0 4" dyn="true"/>', templates: {Clearing: den}}))).toBe(false);
    });
});

describe('synthetic: the refresh of the ground files', () => {
    const bounds = {min: [0, 0] as [number, number], max: [10, 10] as [number, number]};
    const zone = (type: string, tier: number, file: string, links?: unknown[]) => ({type, tier, file, bounds, links});
    const ZONES = {
        '0206': zone('SAFEAREA', 5, '0206_WRL', [1]),
        '0207': zone('SAFEAREA', 5, '0207_WRL'),
        'TNL-001': zone('TUNNEL_ROYAL', 5, 'TNL-001_WRL', [1]),
        'PSG-0050': zone('PASSAGE_SAFEAREA', 5, 'PSG-0050_WRL'),
        'PSG-0050#1': zone('PASSAGE_SAFEAREA', 5, 'PSG-0050_WRL'),
    };
    const LAYOUT = '<cluster><templateinstance ref="Plain" pos="0 0 0"/></cluster>';
    const TEMPLATE = '<template><tiles><tile name="FIELD" pos="0 0 0"/></tiles></template>';
    const ROCK = '<template><tiles><tile name="ROCK" pos="0 0 0"/></tiles></template>';
    const WITH_A_ROCK = '<cluster><templateinstance ref="Plain" pos="0 0 0"/><templateinstance ref="Rock" pos="5 0 5"/></cluster>';
    const SOURCE: Record<string, string> = {
        'cluster/tiles.xml': TILES, 'minimapgendata.xml': MAPS, 'randomspawnbehaviors.xml': SPAWNS,
        'cluster/0206_WRL.cluster.xml': LAYOUT, 'cluster/PSG-0050_WRL.cluster.xml': LAYOUT,
        'templates/GREEN/Plain.template.xml': TEMPLATE,
    };
    let folder: string;
    const refresh = (source = SOURCE) => updateGround(ZONES, MOBS, folder, async file => {
        if (!(file in source)) throw new Error(`Failed to download ${file}: File not found (404)`);
        return source[file];
    });

    beforeEach(() => {
        folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ground-'));
    });

    afterEach(() => {
        fs.rmSync(folder, {recursive: true});
    });

    test('a zone with exits and a passage get one file each, copies and other zones none', async () => {
        expect(await refresh()).toEqual({new: ['0206', 'PSG-0050'], changed: [], same: [], gone: [], failed: []});
        expect(fs.readdirSync(folder)).toEqual(['0206.bin.gz', 'PSG-0050.bin.gz']);
    });

    test('a file is written again when its cells change only', async () => {
        await refresh();

        expect(await refresh()).toMatchObject({changed: [], same: ['0206', 'PSG-0050']});
        expect(await refresh({...SOURCE, 'cluster/0206_WRL.cluster.xml': WITH_A_ROCK, 'templates/RED/Rock.template.xml': ROCK})).toMatchObject({changed: ['0206'], same: ['PSG-0050']});
    });

    test('a file cut short is written again', async () => {
        await refresh();
        const file = path.join(folder, '0206.bin.gz');
        const whole = fs.readFileSync(file);

        for (const length of [0, 12]) {
            fs.writeFileSync(file, whole.subarray(0, length));
            expect(await refresh()).toMatchObject({changed: ['0206'], failed: []});
            expect(fs.readFileSync(file)).toEqual(whole);
        }
    });

    test.each([[3, 'GREEN'], [4, 'GREEN'], [5, 'RED'], [6, 'RED'], [7, 'DEAD'], [8, 'DEAD']])('a black zone of tier %i has the look %s', async (tier, look) => {
        const asked: string[] = [];
        await updateGround({'0300': zone('OPENPVP_BLACK_1', tier, '0206_WRL', [1])}, MOBS, folder, async file => {
            asked.push(file);
            return SOURCE[file] ?? TEMPLATE;
        });

        expect(asked.filter(file => file.startsWith('templates/'))).toEqual([`templates/${look}/Plain.template.xml`]);
    });

    test('the file of a zone that the game no longer has goes away', async () => {
        fs.writeFileSync(path.join(folder, '9999.bin.gz'), '');

        expect(await refresh()).toMatchObject({gone: ['9999']});
        expect(fs.readdirSync(folder)).toEqual(['0206.bin.gz', 'PSG-0050.bin.gz']);
    });

    test.each([
        ['is missing', undefined],
        ['is cut short', '<cluster><templateinstance ref="Plain" pos="0 0 0"/>'],
        ['names a template that cannot be downloaded', '<cluster><templateinstance ref="Cut" pos="0 0 0"/></cluster>'],
    ])('a zone whose layout %s keeps its file and is named', async (_, layout) => {
        await refresh();
        const before = fs.readFileSync(path.join(folder, '0206.bin.gz'));
        const done = await updateGround(ZONES, MOBS, folder, async file => {
            if (file === 'templates/RED/Cut.template.xml') throw new Error('connection cut');
            const source: Record<string, string | undefined> = {...SOURCE, 'cluster/0206_WRL.cluster.xml': layout, 'templates/GREEN/Cut.template.xml': ROCK};
            if (!source[file]) throw new Error('File not found (404)');
            return source[file];
        });

        expect(done).toMatchObject({same: ['PSG-0050'], changed: [], gone: [], failed: ['0206']});
        expect(fs.readFileSync(path.join(folder, '0206.bin.gz'))).toEqual(before);
    });
});
