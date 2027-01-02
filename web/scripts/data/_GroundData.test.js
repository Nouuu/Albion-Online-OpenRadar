import {readdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {describe, expect, test} from 'vitest';
import {groundUnder, loadRealGround, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';

const folder = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'ao-bin-dumps', 'ground');
const files = readdirSync(folder);
const database = loadRealZonesDatabase();
const zones = Object.entries(database.zones);
const fileOf = id => `${database.getMapImageName(id)}.bin.gz`;
const groundOf = name => gunzipSync(readFileSync(join(folder, name)));
const withoutFile = among => among.filter(([id]) => !files.includes(fileOf(id))).map(([, {name}]) => name).sort();

const BLOCKED = 0;
const CAMP = 3;
const ZONES_WITH_A_CAMP = `
    0005 0201 0202 0204 0205 0210 0211 0213 0214 0216 0307 0309 0314 0317 0323 0329 0335 0342 0347 0353 0355 0356 0357
    0359 1007 1201 1202 1205 1208 1210 1212 1215 1216 1217 1218 1220 1308 1311 1316 1322 1334 1337 1338 1342 1343 1344 1349
    1356 1357 1358 2009 2202 2204 2205 2210 2211 2213 2214 2215 2217 2221 2318 2320 2321 2324 2325 2332 2335 2336 2339 2340 2342
    2343 2346 2354 2355 2356 2357 2358 2359 2360 3203 3207 3209 3210 3211 3215 3218 3221 3245 3315 3316 3318 3322 3332
    3336 3337 3339 3346 3348 3351 3353 3354 3356 3358 3359 4201 4202 4203 4206 4208 4210 4218 4223 4305 4306 4311 4322
    4324 4332 4340 4341 4343 4347 4348 4350 4351 4354 PSG-0004 PSG-0008 PSG-0009 PSG-0028 PSG-0031 PSG-0034 PSG-0036
    PSG-0050 PSG-H-0002
`.trim().split(/\s+/);

describe('ground data of the zones', () => {
    test('every linked open world zone has its file, but the four of the tutorial', () => {
        const openWorld = zones.filter(([, {type, links}]) => links && /^(OPENPVP_|SAFEAREA|TUTORIAL)/.test(type));

        expect(withoutFile(openWorld)).toEqual(['Forgotten Woods', 'Mountain Fort', 'The Cove', 'The Lighthouse']);
    });

    test('every passage has its file', () => {
        const passages = zones.filter(([, {type}]) => type.startsWith('PASSAGE_'));

        expect(withoutFile(passages)).toEqual([]);
    });

    test('every file holds one cell per meter of its zone', () => {
        const zoneOfFile = new Map(zones.map(([id, zone]) => [fileOf(id), zone]));

        for (const name of files) {
            const {min, max} = zoneOfFile.get(name).bounds;
            expect(groundOf(name), name).toHaveLength((max[0] - min[0]) * (max[1] - min[1]));
        }
    });

    test('there is free ground in the square of 15 m around every exit', () => {
        const isFar = (at, x, y) => !Array.from({length: 15 * 15}, (_, i) => ({x: x + i % 15 - 7, y: y + Math.floor(i / 15) - 7})).some(at);
        const far = zones.filter(([id, {links}]) => links && files.includes(fileOf(id))).flatMap(([id, {links, bounds}]) => {
            const at = groundUnder({cells: groundOf(fileOf(id)), bounds});
            return links.filter(([, , x, y]) => isFar(at, x, y)).map(([, to]) => `${id} to ${to}`);
        });

        expect(far).toEqual([]);
    });

    test('the zones where mobs that attack have a fixed place, and no other, hold ground marked as a camp', () => {
        const marked = files.filter(name => groundOf(name).includes(CAMP));

        expect(marked).toEqual(ZONES_WITH_A_CAMP.map(fileOf));
    });

    test.each([
        ['a ruin, Tharcal Fissure', '4206', 29560],
        ['a base, Wailing Bulwark', '2356', 53000],
        ['a camp of a starting zone, Chillhag', '0202', 13168],
        ['a passage', 'PSG-0050', 6151],
        ['the elite camp of Inis Mon', '1007', 34691],
    ])('the marked ground of %s', (_, id, meters) => {
        expect(groundOf(fileOf(id)).filter(cell => cell === CAMP)).toHaveLength(meters);
    });

    test.each([
        ['a tree of one meter, Dusklight Fen', '0206', {x: 99.5, y: 61.5}],
        ['a tree of two meters, Aspenwood', '1220', {x: -339, y: -28}],
        ['the tower of a faction outpost, Bonepool Marsh', '0212', {x: 234, y: 6}],
        ['a repair shop, Inis Mon', '1007', {x: -105, y: 246}],
    ])('the ground is blocked under %s', (_, id, place) => {
        expect(groundUnder(loadRealGround(id))(place)).toBe(BLOCKED);
    });

    test.each([
        ['the gate of a castle, which opens, Greenshore Peninsula', '1307', {x: -85, y: -5}],
        ['a wooden bridge between two railings, Deathreach Priory', '0359', {x: -51, y: -174}],
    ])('the ground is free under %s', (_, id, place) => {
        expect(groundUnder(loadRealGround(id))(place)).not.toBe(BLOCKED);
    });
});
