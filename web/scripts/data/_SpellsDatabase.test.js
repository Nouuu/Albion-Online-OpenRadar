import {describe, test, expect} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {loadRealSpellsDatabase} from '../__fixtures__/realDatabases.js';

// pcap-derived: the NewCharacter spell list of one player in game 1.32.050.348616.
// upstream: the channeling slot after ICEBLOCK2 in the committed spells.xml catalog.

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

    test('@verified 2026-12-04: the channeling slot after ICEBLOCK2 resolves to null and the next spell keeps its index', async () => {
        const db = await loadRealSpellsDatabase();

        expect(db.getSpellByIndex(4030).uniqueName).toBe('ICEBLOCK2');
        expect(db.getSpellByIndex(4031)).toBeNull();
        expect(db.getSpellByIndex(4032).uniqueName).toBe('HELMET_FIREBREATH');
    });
});
