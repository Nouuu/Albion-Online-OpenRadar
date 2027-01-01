import {readdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {describe, expect, test} from 'vitest';
import {loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';

const folder = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'ao-bin-dumps', 'ground');
const files = readdirSync(folder);
const database = loadRealZonesDatabase();
const zones = Object.entries(database.zones);
const fileOf = id => `${database.getMapImageName(id)}.bin.gz`;
const withoutFile = among => among.filter(([id]) => !files.includes(fileOf(id))).map(([, {name}]) => name).sort();

describe('ground data of the zones', () => {
    test('every linked open world zone has its file, but seven whose ground is not known', () => {
        const openWorld = zones.filter(([, {type, links}]) => links && /^(OPENPVP_|SAFEAREA|TUTORIAL)/.test(type));

        expect(withoutFile(openWorld)).toEqual([
            'Eldersleep', 'Eye of the Forest', 'Forgotten Woods', 'Inis Mon', 'Mountain Fort', 'The Cove', 'The Lighthouse',
        ]);
    });

    test('every passage has its file', () => {
        const passages = zones.filter(([, {type}]) => type.startsWith('PASSAGE_'));

        expect(withoutFile(passages)).toEqual([]);
    });

    test('every file holds one cell per meter of its zone', () => {
        const zoneOfFile = new Map(zones.map(([id, zone]) => [fileOf(id), zone]));

        for (const name of files) {
            const {min, max} = zoneOfFile.get(name).bounds;
            const ground = gunzipSync(readFileSync(join(folder, name)));
            expect(ground, name).toHaveLength((max[0] - min[0]) * (max[1] - min[1]));
        }
    });
});
