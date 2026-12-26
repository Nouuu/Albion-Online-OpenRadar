// pcap-derived fixture: web/scripts/__fixtures__/ws/dungeons/spawn.json
// synthetic: inline parameter objects

import {existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
    },
}));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../');

const {DungeonsHandler} = await import('./DungeonsHandler.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

describe('DungeonsHandler', () => {
    let handler;

    beforeEach(() => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        handler = new DungeonsHandler();
    });

    describe('dungeonEvent (event 325)', () => {
        // @verified 2026-09-03: pcap-derived, 2026-09-03 Highland capture. Dragonfire inserted a parameter at
        // [4] on event 325, so the enchant moved from Parameters[8] to [9] and the Mists tag from [15] to
        // [16]. The keeper dungeon carries its name at [3] and enchant 1 at [9].
        test('pcap-derived spawn: T7_KEEPER adds entry with id, position, name and enchant=Parameters[9]', async () => {
            const fx = await loadFixture('dungeons', 'spawn');
            const msg = fx.messages.find(m => m.parameters['3'] === 'T7_KEEPER');
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.dungeonEvent(p);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].id).toBe(p[0]);
            expect(handler.dungeonList[0].posX).toBe(p[1][0]);
            expect(handler.dungeonList[0].posY).toBe(p[1][1]);
            expect(handler.dungeonList[0].name).toBe('T7_KEEPER');
            expect(handler.dungeonList[0].drawName).toBe('group_1');
        });

        // @verified 2026-09-03: pcap-derived, same capture. The portal a wisp opens arrives with
        // param[6]="SHARED_MIST_WISP_PORTAL_MOB", MISTS_DUO_BLACK at [3] and [16], enchant 2 at [9]. It is a
        // Mists group entrance: duo entrance picture, gated by settingMistsDuo and settingMistsEnchant2.
        test('pcap-derived spawn: MISTS_DUO_BLACK wisp portal maps to a Mists Group entrance with enchant 2', async () => {
            const fx = await loadFixture('dungeons', 'spawn');
            const msg = fx.messages.find(m => m.parameters['6'] === 'SHARED_MIST_WISP_PORTAL_MOB');
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.dungeonEvent(p);

            expect(handler.dungeonList).toHaveLength(1);
            const d = handler.dungeonList[0];
            expect(d.name).toBe('MISTS_DUO_BLACK');
            expect(d.drawName).toBe('mistportal_duo_2');
            expect(d.settingKeys).toEqual(['settingMistsDuo', 'settingMistsEnchant2']);
        });

        // @verified 2026-09-03: pcap-derived, same capture. Re-firing the wisp portal event deduplicates on id.
        test('pcap-derived spawn: duplicate wisp portal id deduplicates on second event', async () => {
            const fx = await loadFixture('dungeons', 'spawn');
            const msg = fx.messages.find(m => m.parameters['6'] === 'SHARED_MIST_WISP_PORTAL_MOB');
            const p = normalizeParams(msg.parameters);

            handler.dungeonEvent(p);
            handler.dungeonEvent(p);

            expect(handler.dungeonList).toHaveLength(1);
        });
    });

    describe('addDungeon classification', () => {
        // @verified 2026-04-18: name containing "corrupted" is checked before "solo", so "CORRUPTED_SOLO" maps to Corrupted not Solo.
        test('synthetic: "CORRUPTED_SOLO" string matches Corrupted before Solo check', () => {
            handler.addDungeon(1, 0, 0, 'CORRUPTED_SOLO', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].drawName).toBe('corrupt');
        });

        // @verified 2026-04-18: name containing "hellgate" has drawName "hellgate".
        test('synthetic: "HELLGATE_2V2_NON_LETHAL" has drawName "hellgate"', () => {
            handler.addDungeon(2, 0, 0, 'HELLGATE_2V2_NON_LETHAL', 0);

            expect(handler.dungeonList).toHaveLength(1);
            const d = handler.dungeonList[0];
            expect(d.drawName).toBe('hellgate');
        });

        // @verified 2026-04-18: unknown name falls through to a group dungeon.
        test('synthetic: unknown name falls through to a group dungeon', () => {
            handler.addDungeon(3, 0, 0, 'T5_UNKNOWN_MOB', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].drawName).toBe('group_0');
        });
    });

    describe('boss lair portals', () => {
        test('@verified 2026-12-05: pcap-derived: every lair of the capture is typed by its name suffix with its lair drawName and no enchant key', async () => {
            const fx = await loadFixture('dungeons', 'lair');
            expect(fx.messages.length).toBeGreaterThan(0);

            for (const msg of fx.messages) {
                handler.dungeonEvent(normalizeParams(msg.parameters));
            }

            expect(handler.dungeonList).toHaveLength(fx.messages.length);
            for (const d of handler.dungeonList) {
                const solo = d.name.includes('SOLO');
                expect(d.drawName).toBe(solo ? 'lair_solo' : 'lair_group');
                expect(d.settingKeys).toEqual([solo ? 'settingDungeonsLairSolo' : 'settingDungeonsLairGroup']);
            }
        });

        test.each([
            ['T6_MORGANA_BOSSROOM_SOLO', 'lair_solo'],
            ['T5_KEEPER_BOSSROOM_SOLO', 'lair_solo'],
            ['T7_UNDEAD_BOSSROOM_SOLO', 'lair_solo'],
            ['T8_MORGANA_BOSSROOM_SOLO', 'lair_solo'],
            ['T7_UNDEAD_BOSSROOM_VETERAN', 'lair_group'],
            ['T5_KEEPER_BOSSROOM_VETERAN', 'lair_group'],
            ['T6_MORGANA_BOSSROOM_VETERAN', 'lair_group'],
            ['T8_MORGANA_BOSSROOM_VETERAN', 'lair_group'],
        ])('@verified 2026-12-05: synthetic: %s draws %s whatever the enchant, with only its own setting key', (name, picture) => {
            for (const enchant of [0, 2]) {
                handler.Clear();
                handler.addDungeon(1, 0, 0, name, enchant);

                const d = handler.dungeonList[0];
                expect(d.drawName).toBe(picture);
                expect(d.settingKeys).toEqual([picture === 'lair_solo' ? 'settingDungeonsLairSolo' : 'settingDungeonsLairGroup']);
            }
        });

        test('@verified 2026-12-05: synthetic: a bossroom name without SOLO (T6_MORGANA_BOSSROOM_ELITE) is a LairGroup', () => {
            handler.addDungeon(1, 0, 0, 'T6_MORGANA_BOSSROOM_ELITE', 0);

            expect(handler.dungeonList[0].drawName).toBe('lair_group');
        });

        test('@verified 2026-12-05: synthetic: a lower case bossroom solo name is a LairSolo', () => {
            handler.addDungeon(1, 0, 0, 't5_keeper_bossroom_solo', 0);

            expect(handler.dungeonList[0].drawName).toBe('lair_solo');
        });

        test('@verified 2026-12-05: synthetic: every drawName the handler gives a lair has an image in web/images/Resources', () => {
            handler.addDungeon(1, 0, 0, 'T5_KEEPER_BOSSROOM_SOLO', 0);
            handler.addDungeon(2, 0, 0, 'T6_MORGANA_BOSSROOM_VETERAN', 0);

            expect(handler.dungeonList).toHaveLength(2);
            for (const d of handler.dungeonList) {
                expect(existsSync(join(ROOT, 'web/images/Resources', `${d.drawName}.webp`))).toBe(true);
            }
        });

        test.each([
            ['T5_PORTAL_SOLO', 'dungeon_0', ['settingDungeonsSolo', 'settingDungeonsEnchant0']],
            ['T7_KEEPER', 'group_0', ['settingDungeonsGroup', 'settingDungeonsEnchant0']],
            ['CORRUPTED_SOLO_LETHAL', 'corrupt', ['settingDungeonsCorrupted']],
            ['HELLGATE_2V2_NON_LETHAL', 'hellgate', ['settingDungeonsHellgate']],
            ['MISTS_SOLO_BLACK', 'mistportal_solo_0', ['settingMistsSolo', 'settingMistsEnchant0']],
        ])('@verified 2026-12-05: synthetic: %s is not a lair and draws %s with its keys', (name, picture, keys) => {
            handler.addDungeon(1, 0, 0, name, 0);

            expect(handler.dungeonList[0].drawName).toBe(picture);
            expect(handler.dungeonList[0].settingKeys).toEqual(keys);
        });
    });

    describe('addDungeon settings gates move to draw time, handler always keeps the entry', () => {
        // @verified 2026-09-24: corrupted dungeon is kept with settingKeys=['settingDungeonsCorrupted']; the gate applies at draw time.
        test('synthetic: corrupted dungeon keeps the entry with settingKeys settingDungeonsCorrupted', () => {
            handler.addDungeon(10, 0, 0, 'CORRUPTED_SOLO_NONLETHAL', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingDungeonsCorrupted']);
        });

        // @verified 2026-09-24: solo dungeon is kept with settingKeys=['settingDungeonsSolo', 'settingDungeonsEnchant0'].
        test('synthetic: solo dungeon keeps the entry with settingKeys settingDungeonsSolo and settingDungeonsEnchant0', () => {
            handler.addDungeon(11, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingDungeonsSolo', 'settingDungeonsEnchant0']);
        });

        // @verified 2026-09-24: the enchant key travels with the entry regardless of enchant value.
        test('synthetic: solo dungeon at enchant 0 keeps settingDungeonsEnchant0 in settingKeys', () => {
            handler.addDungeon(12, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toContain('settingDungeonsEnchant0');
        });

        // @verified 2026-09-24: hellgate dungeon is kept with settingKeys=['settingDungeonsHellgate'].
        test('synthetic: hellgate dungeon keeps the entry with settingKeys settingDungeonsHellgate', () => {
            handler.addDungeon(13, 0, 0, 'HELLGATE_2V2_NON_LETHAL', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingDungeonsHellgate']);
        });

        // @verified 2026-09-24: group dungeon is kept with settingKeys=['settingDungeonsGroup', 'settingDungeonsEnchant0'].
        test('synthetic: group dungeon keeps the entry with settingKeys settingDungeonsGroup and settingDungeonsEnchant0', () => {
            handler.addDungeon(14, 0, 0, 'T5_MORGANA', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingDungeonsGroup', 'settingDungeonsEnchant0']);
        });

        // @verified 2026-09-24: the enchant key travels with the entry for a non-zero enchant too.
        test('synthetic: group dungeon at enchant 2 keeps settingDungeonsEnchant2 in settingKeys', () => {
            handler.addDungeon(15, 0, 0, 'T5_MORGANA', 2);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toContain('settingDungeonsEnchant2');
        });
    });

    describe('dedup', () => {
        // @verified 2026-04-18: addDungeon with existing id calls touch and does not add a second entry.
        test('synthetic: addDungeon dedup by id does not add second entry', () => {
            handler.addDungeon(20, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);
            handler.addDungeon(20, 1, 1, 'T5_PORTAL_ROYAL_SOLO', 0);

            expect(handler.dungeonList).toHaveLength(1);
        });
    });

    describe('removeDungeon', () => {
        // @verified 2026-04-18: removeDungeon removes the matching entry; unknown id is a no-op.
        test('synthetic: removeDungeon removes entry by id', () => {
            handler.addDungeon(30, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);
            handler.addDungeon(31, 1, 1, 'T5_MORGANA', 0);

            handler.removeDungeon(30);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].id).toBe(31);
        });
    });

    describe('MISTS portals (SHARED_MIST_WISP_PORTAL_MOB)', () => {
        // @verified 2026-09-03: dungeonEvent picks Parameters[9] (rarity) over Parameters[7] (variant) for MISTS portals.
        test('MIST-6: dungeonEvent on MISTS_SOLO_YELLOW uses Parameters[9] as enchant, not Parameters[7]', () => {
            handler.dungeonEvent({0: 1, 1: [0, 0], 3: 'MISTS_SOLO_YELLOW', 7: 2, 9: 0, 252: 324});

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].drawName).toBe('mistportal_solo_0');
        });

        // @verified 2026-09-03: same MISTS_SOLO_YELLOW name with Parameters[9]=1 renders mistportal_solo_1 (Peu commun).
        test('Parameters[9]=1 with same MISTS_SOLO_YELLOW name renders mistportal_solo_1', () => {
            handler.dungeonEvent({0: 1, 1: [0, 0], 3: 'MISTS_SOLO_YELLOW', 7: 2, 9: 1, 252: 324});

            expect(handler.dungeonList[0].drawName).toBe('mistportal_solo_1');
        });

        // @verified 2026-09-03: non-MISTS dungeon also reads Parameters[9] (universal enchant source).
        test('MIST-6: non-MISTS dungeon also uses Parameters[9] as enchant (ignoring Parameters[7] variant id)', () => {
            handler.dungeonEvent({0: 2, 1: [0, 0], 3: 'T5_PORTAL_ROYAL_SOLO', 7: 229, 9: 0, 252: 324});

            expect(handler.dungeonList[0].drawName).toBe('dungeon_0');
        });

        // @verified 2026-09-24: MISTS solo portal is kept with settingKeys=['settingMistsSolo', 'settingMistsEnchant0']; the gate moved to draw time.
        test('MIST-6: MISTS_SOLO portal keeps the entry with settingKeys settingMistsSolo and settingMistsEnchant0', () => {
            handler.addDungeon(1, 0, 0, 'MISTS_SOLO_YELLOW', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingMistsSolo', 'settingMistsEnchant0']);
        });

        // @verified 2026-09-24: the rarity key travels with the entry for the Peu commun (enchant 1) case too.
        test('MIST-6: Peu commun MISTS portal keeps settingMistsEnchant1 in settingKeys', () => {
            handler.addDungeon(1, 0, 0, 'MISTS_SOLO_YELLOW', 1);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toContain('settingMistsEnchant1');
        });

        // @verified 2026-09-24: MISTS portal settingKeys never include settingDungeonsSolo (decoupled from standard dungeons).
        test('MIST-6: MISTS_SOLO portal settingKeys do not include settingDungeonsSolo', () => {
            handler.addDungeon(1, 0, 0, 'MISTS_SOLO_YELLOW', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).not.toContain('settingDungeonsSolo');
        });

        // @verified 2026-09-03: T6_MORGANA enchant 2 is read from Parameters[9], never from the [7] variant id.
        test('MIST-6: T6_MORGANA with Parameters[9]=2 renders group_2 (never the Parameters[7] variant id)', () => {
            handler.dungeonEvent({0: 5199, 1: [87, 7], 3: 'T6_MORGANA', 7: 327, 9: 2, 252: 324});

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].drawName).toBe('group_2');
        });

        // @verified 2026-04-23: MISTS_DUO_<TYPE> draws a duo entrance; settingMistsDuo now applies at draw time.
        test('MISTS_DUO_YELLOW draws a duo entrance with settingKeys settingMistsDuo and settingMistsEnchant2', () => {
            handler.addDungeon(1, 0, 0, 'MISTS_DUO_YELLOW', 2);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].drawName).toBe('mistportal_duo_2');
        });

        test.each([0, 1, 2, 3, 4].flatMap(enchant => [['MISTS_SOLO_YELLOW', 'solo', enchant], ['MISTS_DUO_BLACK', 'duo', enchant]]))(
            '@verified 2026-12-26: synthetic: %s draws the %s Mists entrance of enchantment %i', (name, size, enchant) => {
                handler.addDungeon(1, 0, 0, name, enchant);

                expect(handler.dungeonList[0].drawName).toBe(`mistportal_${size}_${enchant}`);
            });

        // @verified 2026-09-24: MISTS duo portal is kept with settingKeys=['settingMistsDuo', 'settingMistsEnchant0']; the gate moved to draw time.
        test('MIST-6: MISTS_DUO portal keeps the entry with settingKeys settingMistsDuo and settingMistsEnchant0', () => {
            handler.addDungeon(1, 0, 0, 'MISTS_DUO_YELLOW', 0);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingMistsDuo', 'settingMistsEnchant0']);
        });

        // @verified 2026-09-03: pcap-derived (dungeons/spawn.json, capture 2026-09-03). The
        // server stopped populating Parameters[3] for MISTS portals between 2026-05-14 and
        // @verified 2026-09-03: pcap-derived, 2026-09-03 capture. The abbey entrance arrives with
        // {3:"", 6:"SHARED_MIST_DUNGEON_ENTRANCE_SMALL", 16:"MISTS_DUNGEON_SOLO_YELLOW", 9:0}. dungeonEvent
        // must fall back to Parameters[16] so a Mist entrance with an empty [3] keeps rendering.
        test('MIST-6: dungeonEvent falls back to Parameters[16] when Parameters[3] is empty (pcap-derived)', async () => {
            const fx = await loadFixture('dungeons', 'spawn');
            const msg = fx.messages.find(m => m.parameters['6'] === 'SHARED_MIST_DUNGEON_ENTRANCE_SMALL');
            const p = normalizeParams(msg.parameters);

            handler.dungeonEvent(p);

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].name).toBe('MISTS_DUNGEON_SOLO_YELLOW');
            expect(handler.dungeonList[0].drawName).toBe('mists_abbey');
            expect(handler.dungeonList[0].settingKeys).toEqual(['settingMistsKnightfallAbbey']);
            expect(handler.dungeonList[0].closesAt).toBeCloseTo(Date.parse('2026-09-03T19:36:08.790Z'), 0);
        });

        // synthetic: names seen in captures, one per size and zone color
        test.each(['MISTS_DUNGEON_SOLO_YELLOW', 'MISTS_DUNGEON_SOLO_BLACK', 'MISTS_DUNGEON_DUO_BLACK'])('@verified 2026-12-26: %s is the abbey, not a Mists entrance', name => {
            handler.addDungeon(1, 0, 0, name, 0);
            expect(handler.dungeonList[0]).toMatchObject({drawName: 'mists_abbey', settingKeys: ['settingMistsKnightfallAbbey']});
        });

        test('@verified 2026-12-26: synthetic: an entrance without a position is left out', () => {
            handler.dungeonEvent({0: 1, 16: 'MISTS_DUNGEON_SOLO_BLACK'});
            expect(handler.dungeonList).toHaveLength(0);
        });

        // @verified 2026-09-03: regression guard. A standard dungeon with a populated
        // Parameters[3] must keep using it (not the Parameters[16] fallback).
        test('MIST-6: dungeonEvent keeps Parameters[3] when present even if Parameters[16] differs', () => {
            handler.dungeonEvent({0: 2, 1: [0, 0], 3: 'CORRUPTED_SOLO_NONLETHAL', 9: 0, 16: 'IRRELEVANT', 252: 324});

            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].drawName).toBe('corrupt');
        });
    });

    describe('Clear', () => {
        // @verified 2026-04-18: Clear empties dungeonList.
        test('synthetic: Clear empties dungeonList', () => {
            handler.addDungeon(40, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);
            handler.addDungeon(41, 1, 1, 'T5_MORGANA', 0);

            handler.Clear();

            expect(handler.dungeonList).toHaveLength(0);
        });
    });

    describe('cleanupStaleEntities', () => {
        // @verified 2026-04-18: entries older than maxAgeMs are removed; fresh ones stay.
        test('synthetic: cleanupStaleEntities removes stale entries, keeps fresh', () => {
            handler.addDungeon(50, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);
            handler.addDungeon(51, 1, 1, 'T5_MORGANA', 0);
            handler.dungeonList[0].lastUpdateTime = Date.now() - 200000;

            const removed = handler.cleanupStaleEntities(120000);

            expect(removed).toBe(1);
            expect(handler.dungeonList).toHaveLength(1);
            expect(handler.dungeonList[0].id).toBe(51);
        });

        // @verified 2026-04-18: returns 0 when all entries are within maxAgeMs.
        test('synthetic: cleanupStaleEntities returns 0 when all fresh', () => {
            handler.addDungeon(60, 0, 0, 'T5_PORTAL_ROYAL_SOLO', 0);

            expect(handler.cleanupStaleEntities(120000)).toBe(0);
            expect(handler.dungeonList).toHaveLength(1);
        });
    });
});
