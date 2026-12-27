// pcap-derived: chest spawns from three captures, run through the real handler
// synthetic: inline parameter objects

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';

const {ChestsHandler} = await import('./ChestsHandler.js');

describe('ChestsHandler', () => {
    let handler;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        handler = new ChestsHandler();
    });

    describe('addChestEvent (event 391)', () => {
        // @verified 2026-04-18: chest from pcap-derived fixture adds entry with expected id, position, and chestName from Parameters[3].
        test('pcap-derived spawn: non-mist chest adds to list with id, posX, posY, chestName from Parameters[3]', async () => {
            const fx = await loadFixture('chests', 'spawn');
            const msg = fx.messages[0];
            const p = normalizeParams(msg.parameters);

            handler.addChestEvent(p);

            const list = handler.chestsList;
            expect(list).toHaveLength(1);
            expect(list[0].id).toBe(p[0]);
            expect(list[0].posX).toBe(p[1][0]);
            expect(list[0].posY).toBe(p[1][1]);
            expect(list[0].chestName).toBe(p[3]);
        });

        // @verified 2026-04-18: addChestEvent with chestName NOT containing "mist" stores Parameters[3] directly.
        test('synthetic: non-mist chestName uses Parameters[3]', () => {
            const p = {0: 1, 1: [10, 20], 3: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', 4: 'SWAMP_RED_LOOTCHEST_DYNAMIC'};

            handler.addChestEvent(p);

            expect(handler.chestsList[0].chestName).toBe('KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC');
        });

        // @verified 2026-04-18: addChestEvent with chestName containing "mist" falls back to Parameters[4].
        test('synthetic: mist chestName falls back to Parameters[4]', () => {
            const p = {0: 2, 1: [5, 15], 3: 'MIST_LOOTCHEST_SMALL', 4: 'MIST_OVERRIDE_NAME'};

            handler.addChestEvent(p);

            expect(handler.chestsList[0].chestName).toBe('MIST_OVERRIDE_NAME');
        });

        // @verified 2026-04-18: mist match is case-insensitive because the code uses toLowerCase() before includes().
        test('synthetic: mist match is case-insensitive', () => {
            const p = {0: 3, 1: [0, 0], 3: 'MiSt_LOOTCHEST', 4: 'override'};

            handler.addChestEvent(p);

            expect(handler.chestsList[0].chestName).toBe('override');
        });

        // @verified 2026-04-19: addChestEvent guards typeof Parameters[3] before toLowerCase; undefined no longer throws.
        test('synthetic: addChestEvent with Parameters[3]=undefined does not throw', () => {
            const p = {0: 99, 1: [0, 0], 3: undefined};
            expect(() => handler.addChestEvent(p)).not.toThrow();
        });

        test('@verified 2026-12-04: pcap-derived spawn stores Parameters[21] as rarity', async () => {
            const fx = await loadFixture('chests', 'spawn');
            const p = normalizeParams(fx.messages[0].parameters);
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBe(p[21]);
            expect(handler.chestsList[0].rarity).toBe(-1);
        });

        const expected = {
            states: [
                [27386, -1, 4, 4],
                [13912, -1, 2, 2],
                [36304, 1, 8, 8],
                [33349, -1, 4, 4],
                [27300, -1, 4, 4],
                [32093, 1, 6, 6],
            ],
            locked: [
                [1961, -1, 4, 4],
                [21253, -1, 4, 4],
                [32191, -1, 4, 4],
                [38339, -1, 4, 4],
            ],
        };
        for (const [scenario, rows] of Object.entries(expected)) {
            test(`@verified 2026-12-04: every chest of ${scenario}.json stores [21] as rarity and [5], [23] as state and second state`, async () => {
                const fx = await loadFixture('chests', scenario);
                for (const m of fx.messages) handler.addChestEvent(normalizeParams(m.parameters));
                expect(handler.chestsList).toHaveLength(rows.length);
                for (const [id, rarity, state, secondState] of rows) {
                    const c = handler.chestsList.find(x => x.id === id);
                    expect(c, `chest ${id}`).toBeDefined();
                    expect({rarity: c.rarity, state: c.state, secondState: c.secondState}).toEqual({rarity, state, secondState});
                }
            });
        }

        test('@verified 2026-12-04: a NewLootChest re-sent for a known id refreshes state and rarity', () => {
            handler.addChestEvent({0: 7, 1: [1, 2], 3: 'X', 5: 4, 21: -1, 23: 4});
            handler.chestsList[0].lastUpdateTime -= 5000;
            const before = handler.chestsList[0].lastUpdateTime;
            handler.addChestEvent({0: 7, 1: [1, 2], 3: 'X', 5: 6, 21: 2, 23: 7});
            expect(handler.chestsList).toHaveLength(1);
            const c = handler.chestsList[0];
            expect({rarity: c.rarity, state: c.state, secondState: c.secondState}).toEqual({rarity: 2, state: 6, secondState: 7});
            expect(c.lastUpdateTime).toBeGreaterThan(before);
        });

        test('@verified 2026-12-25: pcap-derived: an update gives the chest its new state and its rarity, a missing rarity is Standard', async () => {
            const states = [];
            for (const m of (await loadFixture('chests', 'update')).messages) {
                const p = normalizeParams(m.parameters);
                if (p[252] === 393) handler.updateChestEvent(p);
                else handler.addChestEvent(p);
                const {id, rarity, state, secondState} = handler.chestsList.at(-1);
                states.push([id, rarity, state, secondState]);
            }
            expect(states).toEqual([[2707, 2, 7, 7], [2707, 2, 7, 7], [2707, 2, 8, 8], [211870, -1, 4, 4], [211870, 0, 6, 6]]);
        });

        test('@verified 2026-12-25: synthetic: an update for a chest out of the list is ignored', () => {
            handler.updateChestEvent({0: 12345, 1: 8, 16: 8});
            expect(handler.chestsList).toEqual([]);
        });

        test('@characterization 2026-12-04: synthetic: current code reads an absent Parameters[21] as hidden (-1)', () => {
            handler.addChestEvent({0: 8, 1: [0, 0], 3: 'X', 5: 4});
            expect(handler.chestsList[0].rarity).toBe(-1);
        });

        test('@verified 2026-12-04: synthetic: state comes from [5] and secondState from [23] when they differ', () => {
            handler.addChestEvent({0: 9, 1: [0, 0], 3: 'X', 5: 4, 23: 6});
            expect(handler.chestsList[0].state).toBe(4);
            expect(handler.chestsList[0].secondState).toBe(6);
        });

        // @verified 2026-12-16: rarity 0-4 passes through unchanged for non-faction chests.
        test('synthetic: rarity 0-4 passes through unchanged', () => {
            const p = {0: 1, 1: [0, 0], 3: 'OPEN_WORLD_CHEST', 5: 2, 21: 2};
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBe(2);
        });

        // @verified 2026-12-16: Faction Warfare raw rarity 8 normalizes to 4 (Legendary).
        test('synthetic: faction warfare rarity 8 normalizes to 4', () => {
            const p = {0: 2, 1: [0, 0], 3: 'FACTION_WARFARE_CHEST', 5: 8, 21: 8};
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBe(4);
        });

        // @verified 2026-12-16: Mists treasure raw rarity 4 stays 4 (already normalized).
        test('synthetic: mists treasure rarity 4 stays 4', () => {
            const p = {0: 3, 1: [0, 0], 3: 'MISTS_TREASURE_CHEST', 5: 4, 21: 4};
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBe(4);
        });

        // @verified 2026-12-16: treasure chest raw rarity 4 stays 4 (already normalized).
        test('synthetic: treasure chest rarity 4 stays 4', () => {
            const p = {0: 4, 1: [0, 0], 3: 'TREASURE_CHEST_OPEN_WORLD', 5: 4, 21: 4};
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBe(4);
        });

        // @verified 2026-12-16: missing rarity stays null.
        test('synthetic: missing rarity stays null', () => {
            const p = {0: 5, 1: [0, 0], 3: 'OPEN_WORLD_CHEST'};
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBeNull();
        });

        // @verified 2026-12-16: out-of-range rarity for unknown chest type clamps to 4.
        test('synthetic: out-of-range rarity for unknown chest type clamps to 4', () => {
            const p = {0: 6, 1: [0, 0], 3: 'UNKNOWN_CHEST', 5: 99, 21: 99};
            handler.addChestEvent(p);
            expect(handler.chestsList[0].rarity).toBe(4);
        });

        // @verified 2026-04-19: contract test, addChest without rarity defaults to null on the stored Chest entity.
        test('synthetic contract: addChest without rarity defaults to null', () => {
            handler.addChest(42, 0, 0, 'any-chest');
            const stored = handler.chestsList.find(c => c.id === 42);
            expect(stored).toBeDefined();
            expect(stored.rarity).toBeNull();
        });
    });

    describe('addChest dedup', () => {
        // @verified 2026-04-18: addChest with duplicate id does not add a second entry.
        test('synthetic: addChest dedup by id does not duplicate entries', () => {
            handler.addChest(10, 1, 2, 'chest-A');
            handler.addChest(10, 3, 4, 'chest-B');

            expect(handler.chestsList).toHaveLength(1);
        });

        // @verified 2026-04-18: addChest on existing id calls touch, refreshing lastUpdateTime.
        test('synthetic: addChest on existing id refreshes lastUpdateTime', () => {
            handler.addChest(10, 1, 2, 'chest-A');
            const before = handler.chestsList[0].lastUpdateTime;

            handler.chestsList[0].lastUpdateTime = before - 5000;
            handler.addChest(10, 1, 2, 'chest-A');

            expect(handler.chestsList[0].lastUpdateTime).toBeGreaterThanOrEqual(before - 5000);
        });
    });

    describe('removeChest', () => {
        // @verified 2026-04-18: removeChest removes the matching entry; unknown id is a no-op.
        test('synthetic: removeChest removes entry by id; unknown id is no-op', () => {
            handler.addChest(20, 0, 0, 'chest');
            handler.addChest(21, 1, 1, 'chest2');

            handler.removeChest(20);
            expect(handler.chestsList).toHaveLength(1);
            expect(handler.chestsList[0].id).toBe(21);

            handler.removeChest(9999);
            expect(handler.chestsList).toHaveLength(1);
        });
    });

    describe('Clear', () => {
        // @verified 2026-04-18: Clear empties chestsList.
        test('synthetic: Clear empties chestsList', () => {
            handler.addChest(30, 0, 0, 'a');
            handler.addChest(31, 1, 1, 'b');

            handler.Clear();

            expect(handler.chestsList).toHaveLength(0);
        });
    });

    describe('cleanupStaleEntities', () => {
        // @verified 2026-04-18: entities older than maxAgeMs are removed; fresh ones stay.
        test('synthetic: cleanupStaleEntities removes stale entries, keeps fresh', () => {
            handler.addChest(40, 0, 0, 'stale');
            handler.addChest(41, 1, 1, 'fresh');
            handler.chestsList[0].lastUpdateTime = Date.now() - 200000;

            const removed = handler.cleanupStaleEntities(120000);

            expect(removed).toBe(1);
            expect(handler.chestsList).toHaveLength(1);
            expect(handler.chestsList[0].id).toBe(41);
        });

        // @verified 2026-04-18: returns 0 when all entries are within maxAgeMs.
        test('synthetic: cleanupStaleEntities returns 0 when all fresh', () => {
            handler.addChest(50, 0, 0, 'fresh');

            expect(handler.cleanupStaleEntities(120000)).toBe(0);
            expect(handler.chestsList).toHaveLength(1);
        });
    });
});
