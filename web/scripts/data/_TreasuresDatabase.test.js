// pcap-derived: type numbers of captured zone treasure lists, read from the shipped table.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadRealTreasuresDatabase} from '../__fixtures__/realDatabases.js';

describe('TreasuresDatabase on the shipped table', () => {
    let db;

    beforeEach(async () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        db = await loadRealTreasuresDatabase();
    });

    test.each([
        [5, 'a small dragon portal of a black zone, 25 minutes from start to close', {i: 'dragon_portal_small', s: 1500}],
        [6, 'a medium dragon portal', {i: 'dragon_portal_medium', s: 3900}],
        [7, 'a large dragon portal', {i: 'dragon_portal_big', s: 11100}],
        [14, 'smuggler crates', {i: 'smuggler_crates'}],
        [18, 'smuggler crates', {i: 'smuggler_crates'}],
        [107, 'a veteran chest', {c: 1}],
        [124, 'a rock deposit T5', {h: 'Rock', t: 5}],
        [130, 'a hide animal T6', {h: 'Hide', t: 6, a: 1}],
        [132, 'an ore deposit T6', {h: 'Ore', t: 6}],
        [138, 'the rock deposit T7 later seen as node 25584', {h: 'Rock', t: 7}],
        [140, 'the fiber deposit T7 later seen as node 17530', {h: 'Fiber', t: 7}],
        [143, 'a wood deposit T8', {h: 'Log', t: 8}],
        [145, 'a rock deposit T8', {h: 'Rock', t: 8}],
        [254, 'a locked ore deposit T8', {h: 'Ore', t: 8}],
        [262, 'the power core later seen as mob 17859', {i: 'power_core_0'}],
    ])('@verified 2026-12-25: type %i is %s', (index, _, treasure) => {
        expect(db.at(index)).toEqual(treasure);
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
