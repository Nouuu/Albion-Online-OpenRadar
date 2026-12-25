// synthetic

import {existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadRealTreasuresDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';

const images = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', 'Resources');

describe('TreasuresDatabase on the shipped table', () => {
    let db;

    beforeEach(async () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        db = await loadRealTreasuresDatabase();
    });

    test('@verified 2026-12-25: every treasure the radar draws has its picture', () => {
        const areas = [...new Set(Object.values(loadRealZonesDatabase().zones).flatMap(zone => zone.areas ?? []).map(([family]) => `area_${family.toLowerCase()}`))];
        expect(areas.sort()).toEqual(['area_fiber', 'area_hide', 'area_log', 'area_ore', 'area_rock']);
        const names = areas.concat(db.types.flatMap(row => row?.i ?? (row?.h ? `${row.h.toLowerCase()}_${row.t}_0` : [])));
        expect(new Set(names.filter(name => !/_\d_\d$/.test(name))).size).toBe(15);
        expect(names.filter(name => !existsSync(join(images, `${name}.webp`)))).toEqual([]);
    });

    test('@verified 2026-12-25: the table holds 504 types, a number outside it is undefined and a type without a marker is null', () => {
        expect(db.at(0)).toBeNull();
        expect(db.at(1)).toBeNull();
        expect(db.at(503)).not.toBeUndefined();
        expect(db.at(504)).toBeUndefined();
        expect(db.at(-1)).toBeUndefined();
        expect(db.at(undefined)).toBeUndefined();
    });

    test('@verified 2026-12-25: a table that is not a list is refused', async () => {
        const realFetch = globalThis.fetch;
        globalThis.fetch = async () => ({ok: true, json: async () => ({})});
        await expect(db.load('x')).rejects.toThrow();
        globalThis.fetch = realFetch;
    });
});
