import {describe, test, expect} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {loadRealSpellsDatabase} from '../__fixtures__/realDatabases.js';
import {SpellsDatabase} from './SpellsDatabase.js';

// pcap-derived: the NewCharacter spell list of one player in game 1.32.050.348616.
// synthetic: the channeling slot case, a three-entry catalog.

describe('SpellsDatabase', () => {
    test("@verified 2026-12-04: NewCharacter [43] ids resolve to the spells of the player's own gear, potion and food", async () => {
        const db = await loadRealSpellsDatabase();
        const params = normalizeParams((await loadFixture('players', 'spawn-spells')).messages[0].parameters);

        const names = params[43].filter(id => id >= 0).map(id => db.getSpellByIndex(id)?.uniqueName);

        expect(names).toEqual([
            'WHIRLING_STAFF', 'QSTAFF_COMBO', 'VAULT_ATTACK', 'BLOODLUST',
            'HELMET_FIREBREATH', 'SPRINTEOT', 'POTION_INVISIBILITY_P5', 'FOOD_LOAD_GATHER_P5',
        ]);
    });

    test('@verified 2026-12-04: a channeling slot resolves to null and the spells after it keep their index', async () => {
        const db = new SpellsDatabase();
        const realFetch = globalThis.fetch;
        globalThis.fetch = async () => ({ok: true, json: async () => [{n: 'A1'}, null, {n: 'P1'}]});
        try {
            await db.load('spells.min.json');
        } finally {
            globalThis.fetch = realFetch;
        }

        expect(db.getSpellByIndex(1)).toBeNull();
        expect(db.getSpellByIndex(2).uniqueName).toBe('P1');
    });
});
