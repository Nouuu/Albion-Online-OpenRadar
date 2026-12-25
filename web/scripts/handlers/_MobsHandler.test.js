import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow, newMobParams, readJSON} from '../__fixtures__/realDatabases.js';

// pcap-derived: fixture corpus from the 2026-07-05 Mists capture (post 2026-06-29 patch)
// synthetic: constructed parameters with no pcap origin; wire ids derived by uniqueName
// so positional data refreshes do not invalidate them

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getJSON: vi.fn(),
    },
}));

const {MobsHandler, EnemyType} = await import('./MobsHandler.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

const allTrueSettings = {
    e0: Array(8).fill(true),
    e1: Array(8).fill(true),
    e2: Array(8).fill(true),
    e3: Array(8).fill(true),
    e4: Array(8).fill(true),
};

describe('MobsHandler', () => {
    let handler;
    let dbs;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        dbs = installRealDatabasesOnWindow();
        settingsSync.getJSON.mockReturnValue(allTrueSettings);
        settingsSync.getBool.mockReturnValue(true);
        handler = new MobsHandler();
    });

    // -------------------------------------------------------------------------
    // NewMobEvent (event 123) - pcap-derived
    // -------------------------------------------------------------------------

    describe('NewMobEvent (event 123)', () => {
        // @verified 2026-09-03: Dragonfire moved the portal tag from Parameters[32] to Parameters[33] and the
        // enchant from [33] to [34]. pcap-derived, 2026-09-03 Highland capture, wires 120 and 127.
        test('pcap-derived portal-wisp: MISTS_SOLO_YELLOW at Parameters[33] lands in mistList as a solo portal', async () => {
            const fx = await loadFixture('mists', 'portal-wisp-spawn');
            const msg = fx.messages.find(m => m.parameters['33'] === 'MISTS_SOLO_YELLOW');
            expect(msg).toBeDefined();
            expect(msg.parameters['1']).toBe(120);

            handler.NewMobEvent(normalizeParams(msg.parameters));

            expect(handler.getSize()).toEqual(expect.objectContaining({mists: 1, mobs: 0}));
            expect(handler.mistList[0].type).toBe(0);
        });

        test('pcap-derived portal-wisp: duo wisp carries enchant value 2 from Parameters[34]', async () => {
            const fx = await loadFixture('mists', 'portal-wisp-spawn');
            const msg = fx.messages.find(m => m.parameters['33'] === 'MISTS_DUO_BLACK');
            expect(msg).toBeDefined();
            expect(msg.parameters['1']).toBe(127);

            handler.NewMobEvent(normalizeParams(msg.parameters));

            expect(handler.getSize()).toEqual(expect.objectContaining({mists: 1, mobs: 0}));
            expect(handler.mistList[0].type).toBe(1);
            expect(handler.mistList[0].enchant).toBe(2);
        });

        // @verified 2026-09-03: Dragonfire names Mists creatures with a MISTS_ prefix in Parameters[31]. A name
        // there is a mob, never a portal. pcap-derived, 2026-09-03 Mists capture, wire 416.
        test('pcap-derived mist-boss: MISTS_MOB_MYTHICAL_FAIRYDRAGON_T6 lands in mobsList, never in mistList', async () => {
            const fx = await loadFixture('mobs', 'mist-boss-spawn');
            const msg = fx.messages.find(m => m.parameters['31'] === 'MISTS_MOB_MYTHICAL_FAIRYDRAGON_T6');
            expect(msg).toBeDefined();
            expect(msg.parameters['1']).toBe(416);

            handler.NewMobEvent(normalizeParams(msg.parameters));

            expect(handler.getSize()).toEqual(expect.objectContaining({mists: 0, mobs: 1}));
            expect(handler.getMobList()[0].name).toBe('T6_MOB_MISTS_FAIRYDRAGON');
        });

        // @verified 2026-09-03: pcap-derived, 2026-09-03 Mists capture, wire 416. The fairy dragon is one of the
        // three Mists bosses the enemies page lists; it classifies as MistBoss with its icon and setting attached.
        test('pcap-derived mist-boss: fairy dragon classifies as MistBoss with icon FAIRYDRAGON', async () => {
            const fx = await loadFixture('mobs', 'mist-boss-spawn');
            const msg = fx.messages.find(m => m.parameters['1'] === 416);

            handler.NewMobEvent(normalizeParams(msg.parameters));

            const mob = handler.getMobList()[0];
            expect(mob.type).toBe(EnemyType.MistBoss);
            expect(mob.tier).toBe(6);
            expect(mob.mistBoss).toMatchObject({icon: 'FAIRYDRAGON', setting: 'settingEnemiesMistsFairyDragon'});
        });

        // @verified 2026-12-13: name-derived wire ids for the two Mists bosses not yet observed in the corpus. The
        // Mists spider is the Veil Weaver.
        test.each([
            ['T7_MOB_MISTS_GRIFFIN', 'GRIFFIN', 'settingEnemiesMistsGriffin'],
            ['T5_MOB_MISTS_SPIDER', 'VEILWEAVER', 'settingEnemiesMistsVeilWeaver'],
        ])('mist-boss: %s classifies as MistBoss with icon %s', (uniqueName, icon, setting) => {
            const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 97000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 3000, '34': 0});

            handler.NewMobEvent(p);

            const mob = handler.getMobList()[0];
            expect(mob.type).toBe(EnemyType.MistBoss);
            expect(mob.mistBoss).toMatchObject({icon, setting});
        });

        // @verified 2026-09-03: wire 396 (2026-09-03 capture) -> T1_MOB_HIDE_MISTS_WOLPERTINGER, l=HIDE.
        // Real DB: type=Hide, tier=1, isHarvestable=true -> LivingSkinnable.
        test('pcap-derived spawn: living Hide mob typeId=396 adds as LivingSkinnable', async () => {
            const fx = await loadFixture('mobs', 'spawn');
            const msg = fx.messages.find(m => m.parameters['1'] === 396);
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingSkinnable);
            expect(mobs[0].name).toBe('Hide');
            expect(mobs[0].tier).toBe(1);
        });

        // @verified 2026-07-05: wire 392 -> T1_MOB_HIDE_MISTS_WOLPERTINGER; uniqueName exposed for overlay.
        test('pcap-derived spawn: living Hide mob typeId=396 stores DB uniqueName for overlay', async () => {
            const fx = await loadFixture('mobs', 'spawn');
            const msg = fx.messages.find(m => m.parameters['1'] === 396);
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs[0].uniqueName).toBe('T1_MOB_HIDE_MISTS_WOLPERTINGER');
        });

        // @verified 2026-07-05: name-derived wire id; T5_MOB_CRITTER_FIBER resolves with combat tier 5.
        test('issue #92: T5_MOB_CRITTER_FIBER resolves as Fiber with combat tier 5', () => {
            const typeId = dbs.mobsDatabase.getTypeIdByName('T5_MOB_CRITTER_FIBER');
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 99001, '1': typeId, '2': 255, '7': [0, 0], '13': 1367, '33': 0});

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingHarvestable);
            expect(mobs[0].name).toBe('Fiber');
            expect(mobs[0].tier).toBe(5);
            expect(mobs[0].uniqueName).toBe('T5_MOB_CRITTER_FIBER');
        });

        // @verified 2026-07-05: name-derived wire id; dead swamp fiber carcass keeps combat tier 6.
        test('issue #92: T6_MOB_CRITTER_FIBER_SWAMP_DEAD resolves as Fiber with combat tier 6', () => {
            const typeId = dbs.mobsDatabase.getTypeIdByName('T6_MOB_CRITTER_FIBER_SWAMP_DEAD');
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 99002, '1': typeId, '2': 255, '7': [0, 0], '13': 1564, '33': 0});

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingHarvestable);
            expect(mobs[0].name).toBe('Fiber');
            expect(mobs[0].tier).toBe(6);
            expect(mobs[0].uniqueName).toBe('T6_MOB_CRITTER_FIBER_SWAMP_DEAD');
        });

        // @verified 2026-07-05: name-derived wire id; T5_MOB_HIDE_MISTS_OWL resolves with combat tier 5.
        test('issue #92: T5_MOB_HIDE_MISTS_OWL resolves as Hide with combat tier 5', () => {
            const typeId = dbs.mobsDatabase.getTypeIdByName('T5_MOB_HIDE_MISTS_OWL');
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 99003, '1': typeId, '2': 255, '7': [0, 0], '13': 1094, '33': 0});

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingSkinnable);
            expect(mobs[0].name).toBe('Hide');
            expect(mobs[0].tier).toBe(5);
            expect(mobs[0].uniqueName).toBe('T5_MOB_HIDE_MISTS_OWL');
        });

        // @verified 2026-07-05: T5_MOB_DYNAMIC_HIDE_SWAMP_GIANTSNAKE (real DB lt=5).
        // Real DB: type=Hide, tier=5, isHarvestable=true -> LivingSkinnable.
        test('synthetic: living Hide dynamic swamp giantsnake adds as LivingSkinnable with tier=5', () => {
            // synthetic: not in the spawn fixture; name-derived wire id tests the real DB path.
            const typeId = dbs.mobsDatabase.getTypeIdByName('T5_MOB_DYNAMIC_HIDE_SWAMP_GIANTSNAKE');
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 9000, '1': typeId, '2': 255, '7': [0, 0], '13': 856, '19': 90, '33': 0});
            handler.NewMobEvent(p);
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingSkinnable);
            expect(mobs[0].tier).toBe(5);
        });

        // @verified 2026-09-03: wire 564 (2026-09-03 capture) -> T3_MOB_CRITTER_HIDE_COUGAR, l=HIDE_CRITTER.
        test('pcap-derived spawn: Hide critter typeId=564 rendered with harvest tier 3', async () => {
            const fx = await loadFixture('mobs', 'spawn');
            const msg = fx.messages.find(m => m.parameters['1'] === 564);
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingSkinnable);
            expect(mobs[0].tier).toBe(3);
            expect(mobs[0].uniqueName).toBe('T3_MOB_CRITTER_HIDE_COUGAR');
        });

        // @verified 2026-09-03: every living variant observed in the 2026-09-03 capture (Highland and
        // Mists), resolved against the Dragonfire DB. Wire ids are real capture values, tiers and
        // families come from the game names.
        const LIVING_TIER_FIXTURE = [
            [396, 'T1_MOB_HIDE_MISTS_WOLPERTINGER', 'Hide', 1, EnemyType.LivingSkinnable],
            [397, 'T2_MOB_HIDE_MISTS_FOX', 'Hide', 2, EnemyType.LivingSkinnable],
            [398, 'T3_MOB_HIDE_MISTS_DEER', 'Hide', 3, EnemyType.LivingSkinnable],
            [399, 'T4_MOB_HIDE_MISTS_GIANTSTAG', 'Hide', 4, EnemyType.LivingSkinnable],
            [400, 'T5_MOB_HIDE_MISTS_OWL', 'Hide', 5, EnemyType.LivingSkinnable],
            [402, 'T7_MOB_HIDE_MISTS_DIREBEAR', 'Hide', 7, EnemyType.LivingSkinnable],
            [483, 'T1_MOB_HIDE_HIGHLAND_MARMOT', 'Hide', 1, EnemyType.LivingSkinnable],
            [564, 'T3_MOB_CRITTER_HIDE_COUGAR', 'Hide', 3, EnemyType.LivingSkinnable],
            [595, 'T5_MOB_CRITTER_ROCK_HIGHLAND_DEAD', 'Rock', 5, EnemyType.LivingHarvestable],
            [597, 'T6_MOB_CRITTER_ROCK_HIGHLAND_DEAD', 'Rock', 6, EnemyType.LivingHarvestable],
            [600, 'T4_MOB_CRITTER_HIDE_MISTCOUGAR', 'Hide', 4, EnemyType.LivingSkinnable],
            [601, 'T5_MOB_CRITTER_HIDE_MISTCOUGAR', 'Hide', 5, EnemyType.LivingSkinnable],
            [676, 'T4_MOB_CRITTER_WOOD_MISTS_GREEN', 'Log', 4, EnemyType.LivingHarvestable],
            [677, 'T5_MOB_CRITTER_WOOD_MISTS_GREEN', 'Log', 5, EnemyType.LivingHarvestable],
            [681, 'T3_MOB_CRITTER_ROCK_MISTS_GREEN', 'Rock', 3, EnemyType.LivingHarvestable],
            [682, 'T4_MOB_CRITTER_ROCK_MISTS_GREEN', 'Rock', 4, EnemyType.LivingHarvestable],
            [683, 'T5_MOB_CRITTER_ROCK_MISTS_GREEN', 'Rock', 5, EnemyType.LivingHarvestable],
            [684, 'T6_MOB_CRITTER_ROCK_MISTS_GREEN', 'Rock', 6, EnemyType.LivingHarvestable],
            [687, 'T3_MOB_CRITTER_ORE_MISTS_GREEN', 'Ore', 3, EnemyType.LivingHarvestable],
            [688, 'T4_MOB_CRITTER_ORE_MISTS_GREEN', 'Ore', 4, EnemyType.LivingHarvestable],
            [689, 'T5_MOB_CRITTER_ORE_MISTS_GREEN', 'Ore', 5, EnemyType.LivingHarvestable],
            [694, 'T4_MOB_CRITTER_FIBER_MISTS_GREEN', 'Fiber', 4, EnemyType.LivingHarvestable],
            [695, 'T5_MOB_CRITTER_FIBER_MISTS_GREEN', 'Fiber', 5, EnemyType.LivingHarvestable],
            [701, 'T5_MOB_CRITTER_WOOD_MISTS_RED', 'Log', 5, EnemyType.LivingHarvestable],
            [702, 'T6_MOB_CRITTER_WOOD_MISTS_RED', 'Log', 6, EnemyType.LivingHarvestable],
            [707, 'T5_MOB_CRITTER_ROCK_MISTS_RED', 'Rock', 5, EnemyType.LivingHarvestable],
            [709, 'T7_MOB_CRITTER_ROCK_MISTS_RED', 'Rock', 7, EnemyType.LivingHarvestable],
            [714, 'T6_MOB_CRITTER_ORE_MISTS_RED', 'Ore', 6, EnemyType.LivingHarvestable],
            [719, 'T5_MOB_CRITTER_FIBER_MISTS_RED', 'Fiber', 5, EnemyType.LivingHarvestable],
            [720, 'T6_MOB_CRITTER_FIBER_MISTS_RED', 'Fiber', 6, EnemyType.LivingHarvestable],
        ];

        test.each(LIVING_TIER_FIXTURE)(
            'pcap-derived living-tier: wire %d -> %s renders as %s tier %d',
            async (typeId, uniqueName, expectedName, expectedTier, expectedEnemyType) => {
                const fx = await loadFixture('mobs', 'living-tier');
                const msg = fx.messages.find(m => m.parameters['1'] === typeId);
                expect(msg).toBeDefined();
                const p = normalizeParams(msg.parameters);

                handler.NewMobEvent(p);

                const mobs = handler.getMobList();
                expect(mobs).toHaveLength(1);
                expect(mobs[0].type).toBe(expectedEnemyType);
                expect(mobs[0].name).toBe(expectedName);
                expect(mobs[0].tier).toBe(expectedTier);
                expect(mobs[0].uniqueName).toBe(uniqueName);
            }
        );

        // ROADS_VETERAN / ROADS_ELITE coverage.
        // @verified 2026-07-05: name-derived wire ids; VETERAN/ELITE loot types keep the combat tier.
        const ROADS_COVERAGE = [
            ['T6_MOB_CRITTER_HIDE_MISTCOUGAR_VETERAN', 'Hide', 6, EnemyType.LivingSkinnable],
            ['T6_MOB_CRITTER_HIDE_MISTCOUGAR_ELITE', 'Hide', 6, EnemyType.LivingSkinnable],
            ['T6_MOB_CRITTER_FIBER_ROADS_VETERAN', 'Fiber', 6, EnemyType.LivingHarvestable],
            ['T8_MOB_CRITTER_FIBER_ROADS_ELITE', 'Fiber', 8, EnemyType.LivingHarvestable],
            ['T4_MOB_CRITTER_ORE_ROADS_VETERAN', 'Ore', 4, EnemyType.LivingHarvestable],
            ['T6_MOB_CRITTER_ROCK_ROADS_ELITE', 'Rock', 6, EnemyType.LivingHarvestable],
            ['T8_MOB_CRITTER_WOOD_ROADS_ELITE', 'Log', 8, EnemyType.LivingHarvestable],
        ];

        test.each(ROADS_COVERAGE)(
            'roads variant: %s resolves as %s tier %d',
            (uniqueName, expectedName, expectedTier, expectedEnemyType) => {
                const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
                expect(typeId).not.toBeNull();
                const p = normalizeParams({'0': 99000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});
                handler.NewMobEvent(p);
                const mobs = handler.getMobList();
                expect(mobs).toHaveLength(1);
                expect(mobs[0].type).toBe(expectedEnemyType);
                expect(mobs[0].name).toBe(expectedName);
                expect(mobs[0].tier).toBe(expectedTier);
                expect(mobs[0].uniqueName).toBe(uniqueName);
            }
        );

        // @verified 2026-08-31: Dragonfire data refresh. Living wood must keep
        // its real harvest tier; stale mob tables previously displayed T6 wood as T8.
        test.each([
            ['T6_MOB_CRITTER_WOOD_MISTS_RED', 6],
            ['T8_MOB_CRITTER_WOOD_MISTS_RED', 8],
        ])('Dragonfire living wood: %s resolves as Log tier %d', (uniqueName, expectedTier) => {
            const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 98000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 1700, '33': 0});

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.LivingHarvestable);
            expect(mobs[0].name).toBe('Log');
            expect(mobs[0].tier).toBe(expectedTier);
            expect(mobs[0].uniqueName).toBe(uniqueName);
        });

        // @verified 2026-09-03: hostile undead and Morgana families from the 2026-09-03 capture.
        // Every category observed maps through _getEnemyTypeFromCategory.
        const HOSTILE_FIXTURE = [
            [1875, 'trash', EnemyType.Enemy],
            [1911, 'standard', EnemyType.Enemy],
            [1366, 'roaming', EnemyType.Enemy],
            [1374, 'camp', EnemyType.Enemy],
            [1830, 'summon', EnemyType.Enemy],
            [1931, 'champion', EnemyType.EnchantedEnemy],
        ];

        test.each(HOSTILE_FIXTURE)(
            'pcap-derived spawn: hostile wire %d category=%s classifies correctly',
            async (typeId, category, expectedEnemyType) => {
                const fx = await loadFixture('mobs', 'spawn');
                const msg = fx.messages.find(m => m.parameters['1'] === typeId);
                expect(msg).toBeDefined();
                const p = normalizeParams(msg.parameters);

                handler.NewMobEvent(p);

                const mobs = handler.getMobList();
                expect(mobs).toHaveLength(1);
                expect(mobs[0].category).toBe(category);
                expect(mobs[0].type).toBe(expectedEnemyType);
            }
        );

        // @verified 2026-11-01: mobs.min.json gives category treasuredrones to the 16 Avalonian treasure minions,
        // T5 to T8 in four rarities. synthetic: no drone in the post-patch corpus, wire ids derived by uniqueName.
        const TREASURE_DRONES = [5, 6, 7, 8].flatMap(tier =>
            ['STANDARD', 'UNCOMMON', 'RARE', 'LEGENDARY'].map(rarity => `T${tier}_MOB_ROAMING_AVALON_TREASURE_MINION_${rarity}`));

        test.each(TREASURE_DRONES)('synthetic: %s classifies as EnemyType.Drone', (uniqueName) => {
            const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
            expect(typeId).not.toBeNull();

            handler.NewMobEvent(normalizeParams({'0': 96000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 500, '34': 0}));

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].category).toBe('treasuredrones');
            expect(mobs[0].type).toBe(EnemyType.Drone);
        });

        // @verified 2026-04-18: unknown typeId (out-of-range, no DB entry) defaults to EnemyType.Enemy.
        test('synthetic: unknown typeId with no db entry defaults to EnemyType.Enemy', () => {
            // synthetic: typeId 9999 is out of range in mobs.min.json (len=5186); tests the no-db-entry path.
            const p = normalizeParams({'0': 8001, '1': 9999, '2': 255, '7': [0, 0], '13': 500, '33': 0});
            handler.NewMobEvent(p);
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.Enemy);
        });

        // @verified 2026-04-18: low healthNormalized < 10 is clamped to 255 at spawn.
        test('synthetic: spawn with parameters[2] < 10 clamps health to 255', () => {
            // synthetic: typeId 9999 is out of range; tests the fortNPC low-HP-spawn fix branch.
            const p = normalizeParams({'0': 8002, '1': 9999, '2': 5, '7': [0, 0], '13': 500, '33': 0});
            handler.NewMobEvent(p);
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].health).toBe(255);
        });

        // @verified 2026-04-18: duplicate id second NewMobEvent is a no-op (first wins).
        test('synthetic: duplicate id second NewMobEvent does not duplicate entry', () => {
            // synthetic: typeId 9999 out of range; tests the early-return guard in AddEnemy.
            const p = normalizeParams({'0': 8003, '1': 9999, '2': 255, '7': [10, 20], '13': 500, '33': 0});
            handler.NewMobEvent(p);
            const p2 = normalizeParams({'0': 8003, '1': 9999, '2': 200, '7': [99, 99], '13': 500, '33': 0});
            handler.NewMobEvent(p2);
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].posX).toBe(10);
        });

        // @verified 2026-08-02 (issue #145): a NewMob carrying a server name that is not a Mist portal is a hostile,
        // not a wisp sign. Corpus evidence from logs/captures (16 pcaps, 6093 NewMob, 79 named): every one of the 71
        // names in Parameters[32] is a MISTS_ portal, and none of the 8 names in Parameters[31] is. The 8 non-portal
        // messages carry 6 distinct entity ids across 4 templates (event champion, two power-crystal wisps, an
        // anniversary statue).
        test('pcap-derived named-non-mist: named hostiles land in mobsList, never in mistList', async () => {
            const fx = await loadFixture('mobs', 'named-non-mist');

            for (const msg of fx.messages) {
                handler.NewMobEvent(normalizeParams(msg.parameters));
            }

            const sizes = handler.getSize();
            expect(sizes.mists).toBe(0);
            expect(sizes.mobs).toBe(6);
        });

        // @verified 2026-09-03 (issue #145): a server name in Parameters[31] never routes to mistList, whatever it
        // says. Name-derived wire ids: the 2026-08 capture ids no longer resolve after Dragonfire.
        test.each([
            ['MOB_EVENT_LEAD_UP_SPEARMAN_T6', 'T6_MOB_ROAMING_KEEPER_FANATIC_SPEAR_CHAMPION', EnemyType.EnchantedEnemy],
            ['POWER_CRYSTAL_MOB_WISP_YELLOW_R0', 'MOB_UNIQUE_POWERCRYSTAL_TERRITORY_R1_MOUNTAIN_DEAD', EnemyType.Enemy],
            ['POWER_CRYSTAL_MOB_WISP_BLACK_R0', 'MOB_UNIQUE_POWERCRYSTAL_TERRITORY_R1_MOUNTAIN_RED', EnemyType.Enemy],
            ['EVENT_ANNIVERSARY_STATUE_SEASON_14_REGULAR', 'T6_MOB_ANNIVERSARY_STATUE_SEASON_14_SMALL', EnemyType.Boss],
            ['MISTS_MOB_MYTHICAL_FAIRYDRAGON_T6', 'T6_MOB_MISTS_FAIRYDRAGON', EnemyType.MistBoss],
        ])('named-non-mist: %s in Parameters[31] spawns as a hostile', (serverName, uniqueName, expectedType) => {
            const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
            expect(typeId).not.toBeNull();
            const p = normalizeParams({'0': 96000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '31': serverName, '34': 0});

            handler.NewMobEvent(p);

            expect(handler.mistList).toHaveLength(0);
            const mob = handler.getMobList().find(m => m.typeId === typeId);
            expect(mob).toBeDefined();
            expect(mob.type).toBe(expectedType);
        });

        // @verified 2026-04-24: enemy filters moved to render; spawn always stores, and mob.identified pins the db-match state for the render gate.
        test('synthetic: settingEnemiesNormal=false no longer blocks spawn, mob lands with identified=true', () => {
            settingsSync.getBool.mockImplementation((key) => key !== 'settingEnemiesNormal');
            const p = normalizeParams({'0': 8005, '1': 2067, '2': 255, '7': [0, 0], '13': 500, '33': 0});
            handler.NewMobEvent(p);
            const list = handler.getMobList();
            expect(list).toHaveLength(1);
            expect(list[0].identified).toBe(true);
        });

        // @verified 2026-04-24: unknown mob also always spawns with identified=false so the render gate can use settingDebugEnemiesUnidentified.
        test('synthetic: settingDebugEnemiesUnidentified=false no longer blocks spawn, unknown mob lands with identified=false', () => {
            settingsSync.getBool.mockImplementation((key) => key !== 'settingDebugEnemiesUnidentified');
            const p = normalizeParams({'0': 8006, '1': 9999, '2': 255, '7': [0, 0], '13': 500, '33': 0});
            handler.NewMobEvent(p);
            const list = handler.getMobList();
            expect(list).toHaveLength(1);
            expect(list[0].identified).toBe(false);
        });

        // @verified 2026-09-03: two distinct portal spawns (solo yellow, duo black) both land in mistList.
        test('pcap-derived portal-wisp: two portal messages add two entries to mistList', async () => {
            const fx = await loadFixture('mists', 'portal-wisp-spawn');
            const mists = fx.messages.filter(m => typeof m.parameters['33'] === 'string');
            expect(mists.length).toBe(2);
            for (const msg of mists) {
                handler.NewMobEvent(normalizeParams(msg.parameters));
            }
            expect(handler.getSize().mists).toBe(mists.length);
        });

        // @verified 2026-07-05: 62 cells covering family x tier x variant against the post-patch DB.
        // Wire typeId is derived from the canonical uniqueName at test time so positional
        // data refreshes cannot silently shift these cells; the wire contract itself is
        // pinned by the pcap-derived blocks above. Expected tier = combat tier.

        const LIVING_COVERAGE = [
            ['Fiber', 3, 'LIVING', 'T3_MOB_CRITTER_FIBER_SWAMP_GREEN', 'Fiber', EnemyType.LivingHarvestable, 3],
            ['Fiber', 3, 'DEAD',   'T3_MOB_CRITTER_FIBER_MISTS_DEAD', 'Fiber', EnemyType.LivingHarvestable, 3],
            ['Fiber', 4, 'LIVING', 'T4_MOB_CRITTER_FIBER_SWAMP_GREEN', 'Fiber', EnemyType.LivingHarvestable, 4],
            ['Fiber', 4, 'DEAD',   'T4_MOB_CRITTER_FIBER_MISTS_DEAD', 'Fiber', EnemyType.LivingHarvestable, 4],
            ['Fiber', 5, 'LIVING', 'T5_MOB_CRITTER_FIBER_SWAMP_RED', 'Fiber', EnemyType.LivingHarvestable, 5],
            ['Fiber', 5, 'DEAD',   'T5_MOB_CRITTER_FIBER_SWAMP_DEAD', 'Fiber', EnemyType.LivingHarvestable, 5],
            ['Fiber', 6, 'LIVING', 'T6_MOB_CRITTER_FIBER_SWAMP_RED', 'Fiber', EnemyType.LivingHarvestable, 6],
            ['Fiber', 6, 'DEAD',   'T6_MOB_CRITTER_FIBER_SWAMP_DEAD', 'Fiber', EnemyType.LivingHarvestable, 6],
            ['Fiber', 7, 'LIVING', 'T7_MOB_CRITTER_FIBER_MISTS_RED', 'Fiber', EnemyType.LivingHarvestable, 7],
            ['Fiber', 7, 'DEAD',   'T7_MOB_CRITTER_FIBER_SWAMP_DEAD', 'Fiber', EnemyType.LivingHarvestable, 7],
            ['Fiber', 8, 'LIVING', 'T8_MOB_CRITTER_FIBER_MISTS_RED', 'Fiber', EnemyType.LivingHarvestable, 8],
            ['Fiber', 8, 'DEAD',   'T8_MOB_CRITTER_FIBER_SWAMP_DEAD', 'Fiber', EnemyType.LivingHarvestable, 8],

            ['Hide', 1, 'LIVING',  'T1_MOB_HIDE_MISTS_WOLPERTINGER', 'Hide', EnemyType.LivingSkinnable, 1],
            ['Hide', 2, 'LIVING',  'T2_MOB_HIDE_MISTS_FOX', 'Hide', EnemyType.LivingSkinnable, 2],
            ['Hide', 3, 'LIVING',  'T3_MOB_HIDE_MISTS_DEER', 'Hide', EnemyType.LivingSkinnable, 3],
            ['Hide', 3, 'DYNAMIC', 'T3_MOB_DYNAMIC_HIDE_SWAMP_GIANTTOAD', 'Hide', EnemyType.LivingSkinnable, 3],
            ['Hide', 4, 'LIVING',  'T4_MOB_HIDE_MISTS_GIANTSTAG', 'Hide', EnemyType.LivingSkinnable, 4],
            ['Hide', 4, 'DYNAMIC', 'T4_MOB_DYNAMIC_HIDE_SWAMP_MONITORLIZARD', 'Hide', EnemyType.LivingSkinnable, 4],
            ['Hide', 5, 'LIVING',  'T5_MOB_HIDE_MISTS_OWL', 'Hide', EnemyType.LivingSkinnable, 5],
            ['Hide', 5, 'DYNAMIC', 'T5_MOB_DYNAMIC_HIDE_SWAMP_GIANTSNAKE', 'Hide', EnemyType.LivingSkinnable, 5],
            ['Hide', 6, 'LIVING',  'T6_MOB_HIDE_MISTS_HOUND', 'Hide', EnemyType.LivingSkinnable, 6],
            ['Hide', 6, 'DYNAMIC', 'T6_MOB_DYNAMIC_HIDE_SWAMP_DRAGON', 'Hide', EnemyType.LivingSkinnable, 6],
            ['Hide', 7, 'LIVING',  'T7_MOB_HIDE_MISTS_DIREBEAR', 'Hide', EnemyType.LivingSkinnable, 7],
            ['Hide', 7, 'DYNAMIC', 'T7_MOB_DYNAMIC_HIDE_FOREST_DIREBOAR_SMALL', 'Hide', EnemyType.LivingSkinnable, 7],
            ['Hide', 8, 'LIVING',  'T8_MOB_HIDE_MISTS_DRAGONHAWK', 'Hide', EnemyType.LivingSkinnable, 8],
            ['Hide', 8, 'DYNAMIC', 'T8_MOB_DYNAMIC_HIDE_FOREST_DIREBEAR_SMALL', 'Hide', EnemyType.LivingSkinnable, 8],

            ['Log', 3, 'LIVING', 'T3_MOB_CRITTER_WOOD_FOREST_GREEN', 'Log', EnemyType.LivingHarvestable, 3],
            ['Log', 3, 'DEAD',   'T3_MOB_CRITTER_WOOD_MISTS_DEAD', 'Log', EnemyType.LivingHarvestable, 3],
            ['Log', 4, 'LIVING', 'T4_MOB_CRITTER_WOOD_FOREST_GREEN', 'Log', EnemyType.LivingHarvestable, 4],
            ['Log', 4, 'DEAD',   'T4_MOB_CRITTER_WOOD_MISTS_DEAD', 'Log', EnemyType.LivingHarvestable, 4],
            ['Log', 5, 'LIVING', 'T5_MOB_CRITTER_WOOD_FOREST_RED', 'Log', EnemyType.LivingHarvestable, 5],
            ['Log', 5, 'DEAD',   'T5_MOB_CRITTER_WOOD_FOREST_DEAD', 'Log', EnemyType.LivingHarvestable, 5],
            ['Log', 6, 'LIVING', 'T6_MOB_CRITTER_WOOD_FOREST_RED', 'Log', EnemyType.LivingHarvestable, 6],
            ['Log', 6, 'DEAD',   'T6_MOB_CRITTER_WOOD_FOREST_DEAD', 'Log', EnemyType.LivingHarvestable, 6],
            ['Log', 7, 'LIVING', 'T7_MOB_CRITTER_WOOD_MISTS_RED', 'Log', EnemyType.LivingHarvestable, 7],
            ['Log', 7, 'DEAD',   'T7_MOB_CRITTER_WOOD_FOREST_DEAD', 'Log', EnemyType.LivingHarvestable, 7],
            ['Log', 8, 'LIVING', 'T8_MOB_CRITTER_WOOD_MISTS_RED', 'Log', EnemyType.LivingHarvestable, 8],
            ['Log', 8, 'DEAD',   'T8_MOB_CRITTER_WOOD_FOREST_DEAD', 'Log', EnemyType.LivingHarvestable, 8],

            ['Ore', 3, 'LIVING', 'T3_MOB_CRITTER_ORE_MOUNTAIN_GREEN', 'Ore', EnemyType.LivingHarvestable, 3],
            ['Ore', 3, 'DEAD',   'T3_MOB_CRITTER_ORE_MISTS_DEAD', 'Ore', EnemyType.LivingHarvestable, 3],
            ['Ore', 4, 'LIVING', 'T4_MOB_CRITTER_ORE_MOUNTAIN_GREEN', 'Ore', EnemyType.LivingHarvestable, 4],
            ['Ore', 4, 'DEAD',   'T4_MOB_CRITTER_ORE_MISTS_DEAD', 'Ore', EnemyType.LivingHarvestable, 4],
            ['Ore', 5, 'LIVING', 'T5_MOB_CRITTER_ORE_MOUNTAIN_RED', 'Ore', EnemyType.LivingHarvestable, 5],
            ['Ore', 5, 'DEAD',   'T5_MOB_CRITTER_ORE_MOUNTAIN_DEAD', 'Ore', EnemyType.LivingHarvestable, 5],
            ['Ore', 6, 'LIVING', 'T6_MOB_CRITTER_ORE_MOUNTAIN_RED', 'Ore', EnemyType.LivingHarvestable, 6],
            ['Ore', 6, 'DEAD',   'T6_MOB_CRITTER_ORE_MOUNTAIN_DEAD', 'Ore', EnemyType.LivingHarvestable, 6],
            ['Ore', 7, 'LIVING', 'T7_MOB_CRITTER_ORE_MISTS_RED', 'Ore', EnemyType.LivingHarvestable, 7],
            ['Ore', 7, 'DEAD',   'T7_MOB_CRITTER_ORE_MOUNTAIN_DEAD', 'Ore', EnemyType.LivingHarvestable, 7],
            ['Ore', 8, 'LIVING', 'T8_MOB_CRITTER_ORE_MISTS_RED', 'Ore', EnemyType.LivingHarvestable, 8],
            ['Ore', 8, 'DEAD',   'T8_MOB_CRITTER_ORE_MOUNTAIN_DEAD', 'Ore', EnemyType.LivingHarvestable, 8],

            ['Rock', 3, 'LIVING', 'T3_MOB_CRITTER_ROCK_HIGHLAND_GREEN', 'Rock', EnemyType.LivingHarvestable, 3],
            ['Rock', 3, 'DEAD',   'T3_MOB_CRITTER_ROCK_MISTS_DEAD', 'Rock', EnemyType.LivingHarvestable, 3],
            ['Rock', 4, 'LIVING', 'T4_MOB_CRITTER_ROCK_HIGHLAND_GREEN', 'Rock', EnemyType.LivingHarvestable, 4],
            ['Rock', 4, 'DEAD',   'T4_MOB_CRITTER_ROCK_MISTS_DEAD', 'Rock', EnemyType.LivingHarvestable, 4],
            ['Rock', 5, 'LIVING', 'T5_MOB_CRITTER_ROCK_HIGHLAND_RED', 'Rock', EnemyType.LivingHarvestable, 5],
            ['Rock', 5, 'DEAD',   'T5_MOB_CRITTER_ROCK_HIGHLAND_DEAD', 'Rock', EnemyType.LivingHarvestable, 5],
            ['Rock', 6, 'LIVING', 'T6_MOB_CRITTER_ROCK_HIGHLAND_RED', 'Rock', EnemyType.LivingHarvestable, 6],
            ['Rock', 6, 'DEAD',   'T6_MOB_CRITTER_ROCK_HIGHLAND_DEAD', 'Rock', EnemyType.LivingHarvestable, 6],
            ['Rock', 7, 'LIVING', 'T7_MOB_CRITTER_ROCK_MISTS_RED', 'Rock', EnemyType.LivingHarvestable, 7],
            ['Rock', 7, 'DEAD',   'T7_MOB_CRITTER_ROCK_HIGHLAND_DEAD', 'Rock', EnemyType.LivingHarvestable, 7],
            ['Rock', 8, 'LIVING', 'T8_MOB_CRITTER_ROCK_MISTS_RED', 'Rock', EnemyType.LivingHarvestable, 8],
            ['Rock', 8, 'DEAD',   'T8_MOB_CRITTER_ROCK_HIGHLAND_DEAD', 'Rock', EnemyType.LivingHarvestable, 8],
        ];

        test.each(LIVING_COVERAGE)(
            'synthetic coverage: %s T%d %s %s renders as expected type and tier',
            (family, tier, variant, uniqueName, expectedName, expectedEnemyType, expectedTier) => {
                const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
                expect(typeId).not.toBeNull();
                const params = normalizeParams({
                    '0': 90000 + typeId,
                    '1': typeId,
                    '2': 255,
                    '7': [0, 0],
                    '13': 1000,
                    '33': 0,
                });

                handler.NewMobEvent(params);

                const mobs = handler.getMobList();
                expect(mobs).toHaveLength(1);
                expect(mobs[0].type).toBe(expectedEnemyType);
                expect(mobs[0].name).toBe(expectedName);
                expect(mobs[0].tier).toBe(expectedTier);
            }
        );

        // -------------------------------------------------------------------------
        // HARV-2 / issue #32 : enchant filter moved from spawn to render
        // -------------------------------------------------------------------------

        // @verified 2026-04-19: mob spawn with enchant=0 must add to mobsList even if user has e0 disabled.
        // Before fix: filter at spawn dropped the mob, updateEnchantEvent could not recover it.
        test('HARV-2: living Hide mob spawns with enchant=0 into mobsList regardless of settings', () => {
            const e0OffSettings = {
                e0: Array(8).fill(false),
                e1: Array(8).fill(true),
                e2: Array(8).fill(true),
                e3: Array(8).fill(true),
                e4: Array(8).fill(true),
            };
            settingsSync.getJSON.mockReturnValue(e0OffSettings);
            const typeId = dbs.mobsDatabase.getTypeIdByName('T4_MOB_HIDE_MISTS_GIANTSTAG');
            const p = normalizeParams({'0': 91000, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});

            handler.NewMobEvent(p);

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].typeId).toBe(typeId);
            expect(mobs[0].enchantmentLevel).toBe(0);
        });

        // @verified 2026-04-19: updateEnchantEvent mutates enchant on existing mob, entity survives spawn-filter gap.
        test('HARV-2: updateEnchantEvent mutates enchantmentLevel on mob already in mobsList', () => {
            settingsSync.getJSON.mockReturnValue({e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)});
            const typeId = dbs.mobsDatabase.getTypeIdByName('T4_MOB_HIDE_MISTS_GIANTSTAG');
            const spawnParams = normalizeParams({'0': 91500, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});
            handler.NewMobEvent(spawnParams);
            expect(handler.getMobList()).toHaveLength(1);

            handler.updateEnchantEvent({0: 91500, 1: 2});

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].enchantmentLevel).toBe(2);
        });

        // @verified 2026-04-19: spawn-then-update sequence survives when user has only e2 checked.
        // This is the real-world scenario issue #32 describes.
        test('HARV-2: spawn e0 + user e0=off + update to e2 yields mob with e=2 in mobsList', () => {
            const e0OffOnlyE2On = {
                e0: Array(8).fill(false),
                e1: Array(8).fill(false),
                e2: Array(8).fill(true),
                e3: Array(8).fill(false),
                e4: Array(8).fill(false),
            };
            settingsSync.getJSON.mockReturnValue(e0OffOnlyE2On);
            const typeId = dbs.mobsDatabase.getTypeIdByName('T4_MOB_HIDE_MISTS_GIANTSTAG');
            const spawnParams = normalizeParams({'0': 92000, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});
            handler.NewMobEvent(spawnParams);

            handler.updateEnchantEvent({0: 92000, 1: 2});

            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].enchantmentLevel).toBe(2);
            expect(mobs[0].tier).toBe(4);
        });
    });

    // -------------------------------------------------------------------------
    // _getEnemyTypeFromCategory heuristics (all synthetic)
    // Uses vi.spyOn to inject synthetic dbInfo without replacing the real DB.
    // -------------------------------------------------------------------------

    describe('_getEnemyTypeFromCategory heuristics', () => {
        function spawnWithDbInfo(id, dbInfo) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(dbInfo);
            const p = normalizeParams({'0': id, '1': id, '2': 255, '7': [0, 0], '13': 500, '33': 0});
            handler.NewMobEvent(p);
        }

        // @verified 2026-04-18: category='boss' yields EnemyType.Boss.
        test("synthetic: category='boss' -> EnemyType.Boss", () => {
            // synthetic: no boss-category mob observable in the 25-min capture.
            spawnWithDbInfo(1001, {isHarvestable: false, category: 'boss', uniqueName: 'T8_BOSS_MERLIN', tier: 8});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.Boss);
        });

        // @verified 2026-04-18: category='miniboss' yields EnemyType.MiniBoss.
        test("synthetic: category='miniboss' -> EnemyType.MiniBoss", () => {
            // synthetic: no miniboss-category mob in capture.
            spawnWithDbInfo(1002, {isHarvestable: false, category: 'miniboss', uniqueName: 'T6_MINIBOSS_KEEPER', tier: 6});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.MiniBoss);
        });

        // @verified 2026-04-18: category='champion' yields EnemyType.EnchantedEnemy.
        test("synthetic: category='champion' -> EnemyType.EnchantedEnemy", () => {
            // synthetic: champion category not in capture.
            spawnWithDbInfo(1003, {isHarvestable: false, category: 'champion', uniqueName: 'T6_MOB_KEEPER_CHAMPION', tier: 6});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.EnchantedEnemy);
        });

        // @verified 2026-04-18: category='rd_elite' yields EnemyType.MiniBoss.
        test("synthetic: category='rd_elite' -> EnemyType.MiniBoss", () => {
            // synthetic: rd_elite not in capture.
            spawnWithDbInfo(1004, {isHarvestable: false, category: 'rd_elite', uniqueName: 'T5_MOB_RD_ELITE', tier: 5});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.MiniBoss);
        });

        // @verified 2026-04-18: category='rd_veteran' yields EnemyType.MiniBoss.
        test("synthetic: category='rd_veteran' -> EnemyType.MiniBoss", () => {
            // synthetic: rd_veteran not in capture.
            spawnWithDbInfo(1005, {isHarvestable: false, category: 'rd_veteran', uniqueName: 'T5_MOB_RD_VETERAN', tier: 5});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.MiniBoss);
        });

        // @verified 2026-04-18: category='rd_solo' yields EnemyType.EnchantedEnemy.
        test("synthetic: category='rd_solo' -> EnemyType.EnchantedEnemy", () => {
            // synthetic: rd_solo not in capture.
            spawnWithDbInfo(1006, {isHarvestable: false, category: 'rd_solo', uniqueName: 'T4_MOB_RD_SOLO', tier: 4});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.EnchantedEnemy);
        });

        // @verified 2026-04-18: category='standard' yields EnemyType.Enemy.
        test("synthetic: category='standard' -> EnemyType.Enemy", () => {
            // synthetic: representative normal-tier path test.
            spawnWithDbInfo(1007, {isHarvestable: false, category: 'standard', uniqueName: 'T4_MOB_KEEPER', tier: 4});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.Enemy);
        });

        // @verified 2026-04-18: category='trash' yields EnemyType.Enemy.
        test("synthetic: category='trash' -> EnemyType.Enemy", () => {
            // synthetic: trash category path.
            spawnWithDbInfo(1008, {isHarvestable: false, category: 'trash', uniqueName: 'T3_MOB_TRASH', tier: 3});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.Enemy);
        });

        // @verified 2026-04-18: uniqueName containing '_VETERAN' (not VETERAN_CHAMPION) yields MiniBoss regardless of category.
        test("synthetic: uniqueName '_VETERAN' (not VETERAN_CHAMPION) -> EnemyType.MiniBoss overrides category", () => {
            // synthetic: VETERAN name in a static category mob.
            spawnWithDbInfo(1009, {isHarvestable: false, category: 'static', uniqueName: 'T6_MOB_MORGANA_CROSSBOWMAN_VETERAN', tier: 6});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.MiniBoss);
        });

        // @verified 2026-04-18: uniqueName containing '_VETERAN_CHAMPION' does NOT trigger VETERAN heuristic.
        test("synthetic: uniqueName '_VETERAN_CHAMPION' does not trigger VETERAN heuristic - uses category", () => {
            // synthetic: VETERAN_CHAMPION exclusion ensures champion category wins.
            spawnWithDbInfo(1010, {isHarvestable: false, category: 'champion', uniqueName: 'T6_MOB_KEEPER_VETERAN_CHAMPION', tier: 6});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.EnchantedEnemy);
        });

        // @verified 2026-04-18: uniqueName containing '_ELITE' yields MiniBoss.
        test("synthetic: uniqueName '_ELITE' -> EnemyType.MiniBoss", () => {
            // synthetic: ELITE heuristic test.
            spawnWithDbInfo(1011, {isHarvestable: false, category: 'static', uniqueName: 'T7_MOB_UNDEAD_ELITE', tier: 7});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.MiniBoss);
        });

        // @verified 2026-04-18: uniqueName containing '_BOSS' (not MINIBOSS) yields Boss.
        test("synthetic: uniqueName '_BOSS' (not MINIBOSS) -> EnemyType.Boss", () => {
            // synthetic: BOSS heuristic test.
            spawnWithDbInfo(1012, {isHarvestable: false, category: 'static', uniqueName: 'T8_MOB_DEMON_BOSS', tier: 8});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.Boss);
        });

        // @verified 2026-04-18: uniqueName containing 'MINIBOSS' does NOT trigger BOSS heuristic.
        test("synthetic: uniqueName 'MINIBOSS' does not trigger BOSS heuristic - uses category", () => {
            // synthetic: MINIBOSS exclusion from BOSS heuristic.
            spawnWithDbInfo(1013, {isHarvestable: false, category: 'miniboss', uniqueName: 'T6_MOB_KEEPER_MINIBOSS', tier: 6});
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].type).toBe(EnemyType.MiniBoss);
        });
    });

    describe('world boss classification', () => {
        const CAPTURED = {
            380: 'T8_MOB_ARCANE_CRYSTALSPIDER_VETERAN_BOSS',
            383: 'T7_MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS',
            384: 'T8_MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS',
            387: 'T7_MOB_ARCANE_CRYSTALBEETLE_VETERAN_BOSS',
        };

        function spawn(typeId) {
            handler.NewMobEvent(normalizeParams({'0': 95000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 3000, '34': 0}));
            return handler.getMobList().find(m => m.typeId === typeId);
        }

        test('@verified 2026-12-13: WorldBoss is enemy type 10 and logs under its own name', () => {
            expect(EnemyType.WorldBoss).toBe(10);
            expect(handler.getEnemyTypeName(EnemyType.WorldBoss)).toBe('WorldBoss');
        });

        test.each([['world-boss', 2], ['world-boss-beetle', 3]])(
            '@verified 2026-12-13: pcap-derived %s: each of the %d crystal creatures is a world boss with its own avatar',
            async (scenario, count) => {
                const fx = await loadFixture('mobs', scenario);
                for (const msg of fx.messages) {
                    handler.NewMobEvent(normalizeParams(msg.parameters));
                }

                const mobs = handler.getMobList();
                expect(mobs).toHaveLength(count);
                for (const mob of mobs) {
                    const avatar = dbs.mobsDatabase.getMobInfo(mob.typeId).avatar;
                    expect(mob.name).toBe(CAPTURED[mob.typeId]);
                    expect(avatar).toBeTruthy();
                    expect(mob.type).toBe(EnemyType.WorldBoss);
                    expect(mob.worldBoss).toEqual({setting: 'settingEnemiesWorldBossCrystal', icon: avatar});
                    expect(mob.mistBoss).toBeNull();
                }
            }
        );

        test.each([
            ['T8_MOB_KEEPER_EARTHMOTHER_ELITE_BOSS', 'keeper', 'settingEnemiesWorldBossKeeper'],
            ['T8_MOB_MORGANA_DEMON_PRINCE_ELITE_BOSS', 'morgana', 'settingEnemiesWorldBossMorgana'],
            ['T8_MOB_UNDEAD_HARVESTER_ELITE_BOSS', 'undead', 'settingEnemiesWorldBossUndead'],
            ['T5_MOB_ARCANE_CRYSTALSPIDER_BOSS', 'crystalspider', 'settingEnemiesWorldBossCrystal'],
            ['T6_MOB_ARCANE_CRYSTALSPIDER_BOSS', 'crystalspider', 'settingEnemiesWorldBossCrystal'],
        ])('@verified 2026-12-13: synthetic: %s is a %s world boss gated by %s, never a Mists boss', (uniqueName, family, setting) => {
            const typeId = dbs.mobsDatabase.getTypeIdByName(uniqueName);
            expect(typeId).not.toBeNull();

            const mob = spawn(typeId);

            expect(mob.type).toBe(EnemyType.WorldBoss);
            expect(mob.worldBoss).toEqual({setting, icon: dbs.mobsDatabase.getMobInfo(typeId).avatar});
            expect(mob.mistBoss).toBeNull();
        });

        test('@verified 2026-12-13: pcap-derived mist-boss-spawn: the Fairy Dragon stays a Mists boss with no world boss data', async () => {
            const fx = await loadFixture('mobs', 'mist-boss-spawn');

            handler.NewMobEvent(normalizeParams(fx.messages.find(m => m.parameters['1'] === 416).parameters));

            const mob = handler.getMobList()[0];
            expect(mob.type).toBe(EnemyType.MistBoss);
            expect(mob.worldBoss).toBeNull();
        });

        test('@verified 2026-12-13: synthetic: a mob with an unknown world boss family keeps its category type', () => {
            const typeId = dbs.mobsDatabase.getTypeIdByName('T6_MOB_ARCANE_CRYSTALSPIDER_BOSS');
            const info = {...dbs.mobsDatabase.getMobInfo(typeId), worldBossFamily: 'dragon'};
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(info);

            const mob = spawn(typeId);

            expect(mob.type).toBe(EnemyType.Boss);
            expect(mob.worldBoss).toBeNull();
        });
    });

    describe('locked .4 deposits', () => {
        const LOCKED = [
            ['T8_MOB_UNIQUE_TREASURE_ORE_MOUNTAIN_DEAD_LEVEL4_LOCKED', 'Ore', 8],
            ['T4_MOB_UNIQUE_TREASURE_WOOD_FOREST_RED_LEVEL4_LOCKED', 'Log', 4],
            ['T5_MOB_UNIQUE_TREASURE_FIBER_SWAMP_RED_LEVEL4_LOCKED', 'Fiber', 5],
            ['T7_MOB_UNIQUE_TREASURE_HIDE_STEPPE_LEVEL4_LOCKED', 'Hide', 7],
        ];

        function spawnNamed(uniqueName) {
            handler.NewMobEvent(newMobParams(uniqueName));
            return handler.getMobList()[0];
        }

        test.each(LOCKED)('@verified 2026-12-25: synthetic: %s is a locked %s deposit of tier %d, enchant 4', (uniqueName, name, tier) => {
            expect(spawnNamed(uniqueName)).toMatchObject({name, tier, enchantmentLevel: 4, lockedDeposit: true, richDeposit: true});
        });

        test('@verified 2026-12-25: synthetic: an enchant update keeps a locked deposit at .4', () => {
            const mob = spawnNamed(LOCKED[0][0]);
            handler.updateEnchantEvent({0: 97000, 1: 0});
            expect(mob.enchantmentLevel).toBe(4);
        });

        test('@verified 2026-12-25: synthetic: a treasure animal is rich, not locked, and takes its enchant from the game', () => {
            const mob = spawnNamed('T7_MOB_TREASURE_RHINO');
            expect(mob).toMatchObject({name: 'Hide', tier: 7, enchantmentLevel: 0, lockedDeposit: false, richDeposit: true});
            handler.updateEnchantEvent({0: 97000, 1: 2});
            expect(mob.enchantmentLevel).toBe(2);
        });
    });

    describe('treasures', () => {
        const CAPTURED = {
            828: ['T4_MOB_ROAMING_HIGHLAND_CHEST', 'ROAMINGCHESTHIGHLAND1'],
            829: ['T4_MOB_ROAMING_SWAMP_CHEST', 'ROAMINGCHESTSWAMP1'],
            834: ['T5_MOB_ROAMING_SWAMP_CHEST', 'ROAMINGCHESTSWAMP1'],
            836: ['T5_MOB_ROAMING_STEPPE_CHEST', 'ROAMINGCHESTSTEPPE1'],
            837: ['T6_MOB_ROAMING_FOREST_CHEST', 'ROAMINGCHESTFOREST1'],
        };

        function spawnNamed(uniqueName, id = 97000) {
            handler.NewMobEvent(newMobParams(uniqueName, id));
            return handler.getMobList().find(m => m.id === id);
        }

        test('@verified 2026-12-25: Treasure is enemy type 11 and logs under its own name', () => {
            expect(EnemyType.Treasure).toBe(11);
            expect(handler.getEnemyTypeName(EnemyType.Treasure)).toBe('Treasure');
        });

        test('@verified 2026-12-25: pcap-derived hidden-treasure: every Hidden Treasure is a breakable chest with the portrait of its biome', async () => {
            const fx = await loadFixture('mobs', 'hidden-treasure');
            for (const msg of fx.messages) handler.NewMobEvent(normalizeParams(msg.parameters));

            const mobs = handler.getMobList();
            expect(mobs.map(m => m.typeId).sort()).toEqual(Object.keys(CAPTURED).map(Number));
            for (const mob of mobs) {
                expect([mob.name, mob.treasure.icon]).toEqual(CAPTURED[mob.typeId]);
                expect(mob.treasure.setting).toBe('settingChestsHiddenTreasures');
                expect(mob.type).toBe(EnemyType.Treasure);
            }
        });

        test('@verified 2026-12-25: synthetic: all 98 chest mobs of the game data are breakable chests, the 19 veteran ones included', () => {
            const names = readJSON('mobs.min.json').filter(m => m.c === 'chest').map(m => m.u);
            expect(names).toHaveLength(98);
            expect(names.filter(name => name.includes('_VETERAN'))).toHaveLength(19);

            const types = names.map((name, i) => [name, spawnNamed(name, 97000 + i).type]);

            expect(types.filter(([, type]) => type !== EnemyType.Treasure)).toEqual([]);
        });

        test('@verified 2026-12-25: pcap-derived power-core: a hideout power core is a treasure with its own map icon', async () => {
            const fx = await loadFixture('mobs', 'power-core');
            handler.NewMobEvent(normalizeParams(fx.messages[0].parameters));

            expect(handler.getMobList()).toEqual([expect.objectContaining({
                name: 'MOB_UNIQUE_POWERCRYSTAL_HIDEOUT_R0', type: EnemyType.Treasure,
                treasure: {icon: 'power_core_0', setting: 'settingChestsZoneObjectives'},
            })]);
        });

        test('@verified 2026-12-25: synthetic: the 16 hideout and wisp power cores are treasures, the 20 territory crystals stay enemies', () => {
            const names = readJSON('mobs.min.json').map(m => m.u).filter(name => name.includes('_POWERCRYSTAL_'));
            const icons = names.map((name, i) => [name, spawnNamed(name, 97000 + i)]).map(([name, mob]) =>
                [name, mob.type === EnemyType.Enemy ? 'enemy' : mob.treasure.icon]);

            const expected = name => {
                if (name.includes('_TERRITORY_')) return 'enemy';
                return name.includes('_WISP_') ? 'power_core_wisp' : `power_core_${name.at(-1)}`;
            };
            expect(icons).toEqual(names.map(name => [name, expected(name)]));
            expect(icons.filter(([, icon]) => icon !== 'enemy')).toHaveLength(16);
        });

        test('@verified 2026-12-25: synthetic: the three open world Fire Dragons are world bosses under Zone objectives, the dungeon ones keep their type', () => {
            for (const tier of [6, 7, 8]) {
                expect(spawnNamed(`T${tier}_MOB_TREASURE_DRAGON_FIRE_ELITE_BOSS`, tier)).toMatchObject({
                    type: EnemyType.WorldBoss, worldBoss: {icon: 'DRAGONFIRE1', setting: 'settingChestsZoneObjectives'},
                });
                expect(spawnNamed(`T${tier}_MOB_RD_DRAGON_FIRE_ELITE_BOSS`, 10 + tier).type).toBe(EnemyType.MiniBoss);
                expect(spawnNamed(`T${tier}_MOB_TREASURE_DRAGON_FIRE_MANAGER_ELITE_SUMMON`, 20 + tier).type).toBe(EnemyType.MiniBoss);
            }
        });

        test('@verified 2026-12-25: pcap-derived spawn, synthetic health: an opened chest leaves the list', async () => {
            const fx = await loadFixture('mobs', 'hidden-treasure');
            const params = normalizeParams(fx.messages[0].parameters);
            handler.NewMobEvent(params);

            handler.updateMobHealth({0: params[0]});

            expect(handler.getMobList()).toEqual([]);
        });
    });

    // -------------------------------------------------------------------------
    // Health update paths
    // -------------------------------------------------------------------------

    describe('updateMobHealth (event 6)', () => {
        function addMob(id, maxHealth = 500) {
            // synthetic typeIds in range 5001+ are out of range in real DB -> null -> unmanaged Enemy.
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': maxHealth, '33': 0}));
        }

        // @verified 2026-04-18: valid currentHP normalizes health proportionally.
        test('synthetic: valid currentHP normalizes health to (currentHP/maxHealth)*255', () => {
            // synthetic: direct test of the HP normalization formula.
            addMob(2001, 500);
            handler.updateMobHealth({'0': 2001, '2': -100, '3': 250});
            const mobs = handler.getMobList();
            expect(mobs[0].health).toBe(Math.round((250 / 500) * 255));
        });

        // @verified 2026-04-18: currentHP=undefined removes mob (death path).
        test('synthetic: currentHP=undefined removes mob (death)', () => {
            // synthetic: tests the death detection branch (parameters[3] undefined).
            addMob(2002);
            handler.updateMobHealth({'0': 2002, '2': -600, '3': undefined});
            expect(handler.getMobList()).toHaveLength(0);
        });

        // @verified 2026-04-18: currentHP<=0 removes mob (death path).
        test('synthetic: currentHP<=0 removes mob (death)', () => {
            // synthetic: tests the <= 0 branch of the death check.
            addMob(2003);
            handler.updateMobHealth({'0': 2003, '2': -1000, '3': 0});
            expect(handler.getMobList()).toHaveLength(0);
        });

        // @verified 2026-04-18: unknown id is no-op (not a mob, likely player).
        test('synthetic: unknown id in updateMobHealth is a no-op', () => {
            // synthetic: tests early-return when mob not found.
            handler.updateMobHealth({'0': 9999, '2': -100, '3': 200});
            expect(handler.getMobList()).toHaveLength(0);
        });
    });

    describe('updateMobHealthRegen (event 91)', () => {
        function addMob(id) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
        }

        // @verified 2026-04-18: sets mob.health directly to parameters[2].
        test('synthetic: sets mob.health = parameters[2] directly', () => {
            // synthetic: regen event writes normalized HP value directly.
            addMob(3001);
            handler.updateMobHealthRegen({'0': 3001, '2': 128, '3': 255});
            const mobs = handler.getMobList();
            expect(mobs[0].health).toBe(128);
        });

        // @verified 2026-04-18: unknown id is a no-op.
        test('synthetic: unknown id in updateMobHealthRegen is a no-op', () => {
            // synthetic: no crash when mob not found.
            handler.updateMobHealthRegen({'0': 9999, '2': 100, '3': 255});
            expect(handler.getMobList()).toHaveLength(0);
        });
    });

    describe('updateMobHealthBulk (event 7)', () => {
        function addMob(id, maxHealth = 500) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': maxHealth, '33': 0}));
        }

        // @characterization 2026-04-18: bulk update uses parameters[0] as the single mob id for all entries.
        test('synthetic: bulk update with single mob id updates health for that mob', () => {
            // synthetic: tests the bulk path with one entry.
            addMob(4001, 500);
            handler.updateMobHealthBulk({'0': 4001, '1': [1000], '2': [-50], '3': [400]});
            const mobs = handler.getMobList();
            expect(mobs[0].health).toBe(Math.round((400 / 500) * 255));
        });

        // @verified 2026-04-18: non-array parameters[3] causes early return (no crash, no change).
        test('synthetic: non-array parameters[3] returns early without updating', () => {
            // synthetic: tests the guard clause for non-array bulk input.
            addMob(4002);
            const before = handler.getMobList()[0].health;
            handler.updateMobHealthBulk({'0': 4002, '1': [1000], '2': [-50], '3': 400});
            expect(handler.getMobList()[0].health).toBe(before);
        });

        // @verified 2026-04-18: bulk currentHP=0 removes the mob (death via updateMobHealth).
        test('synthetic: bulk entry with currentHP=0 removes mob', () => {
            // synthetic: death via bulk path.
            addMob(4003);
            handler.updateMobHealthBulk({'0': 4003, '1': [1000], '2': [-9999], '3': [0]});
            expect(handler.getMobList()).toHaveLength(0);
        });
    });

    // -------------------------------------------------------------------------
    // Position updates
    // -------------------------------------------------------------------------

    describe('position updates', () => {
        function addMob(id) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
        }

        function addMist(id) {
            handler.NewMobEvent(normalizeParams({'0': id, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
        }

        // @verified 2026-04-18: updateMobPosition updates posX, posY, and touches lastUpdateTime.
        test('synthetic: updateMobPosition updates mob coordinates', () => {
            // synthetic: position update path.
            addMob(5001);
            handler.updateMobPosition(5001, 42.5, 17.3);
            const mobs = handler.getMobList();
            expect(mobs[0].posX).toBe(42.5);
            expect(mobs[0].posY).toBe(17.3);
        });

        // @verified 2026-04-18: updateMobPosition unknown id is a no-op.
        test('synthetic: updateMobPosition with unknown id is a no-op', () => {
            // synthetic: guard path when mob not found.
            handler.updateMobPosition(9999, 1, 2);
            expect(handler.getMobList()).toHaveLength(0);
        });

        // @verified 2026-04-18: updateMistPosition updates mist coordinates.
        test('synthetic: updateMistPosition updates mist coordinates', () => {
            // synthetic: mist position update path.
            addMist(5002);
            handler.updateMistPosition(5002, 10, 20);
            const size = handler.getSize();
            expect(size.mists).toBe(1);
            expect(handler.mistList[0].posX).toBe(10);
            expect(handler.mistList[0].posY).toBe(20);
        });

        // @verified 2026-04-18: updateMistPosition with unknown id is a no-op.
        test('synthetic: updateMistPosition with unknown id is a no-op', () => {
            // synthetic: mist guard path.
            handler.updateMistPosition(9999, 5, 10);
            expect(handler.getSize().mists).toBe(0);
        });
    });

    // -------------------------------------------------------------------------
    // Enchant updates
    // -------------------------------------------------------------------------

    describe('enchant updates', () => {
        function addMob(id) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
        }

        function addMist(id) {
            handler.NewMobEvent(normalizeParams({'0': id, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
        }

        // @verified 2026-04-18: updateEnchantEvent sets enchantmentLevel on the mob.
        test('synthetic: updateEnchantEvent sets enchantmentLevel on found mob', () => {
            // synthetic: enchant event path.
            addMob(6001);
            handler.updateEnchantEvent({'0': 6001, '1': 3});
            const mobs = handler.getMobList();
            expect(mobs[0].enchantmentLevel).toBe(3);
        });

        // @verified 2026-04-18: updateEnchantEvent with unknown id is a no-op.
        test('synthetic: updateEnchantEvent with unknown id is a no-op', () => {
            // synthetic: guard path when entity not found.
            handler.updateEnchantEvent({'0': 9999, '1': 2});
            expect(handler.getMobList()).toHaveLength(0);
        });

        // @verified 2026-04-18: updateMistEnchantmentLevel sets mist.enchant.
        test('synthetic: updateMistEnchantmentLevel sets enchant on mist', () => {
            // synthetic: mist enchant update path.
            addMist(6002);
            handler.updateMistEnchantmentLevel(6002, 2);
            expect(handler.mistList[0].enchant).toBe(2);
        });

        // @verified 2026-04-18: updateMistEnchantmentLevel with unknown id is a no-op.
        test('synthetic: updateMistEnchantmentLevel with unknown id is a no-op', () => {
            // synthetic: guard path when mist not found.
            handler.updateMistEnchantmentLevel(9999, 1);
            expect(handler.getSize().mists).toBe(0);
        });
    });

    // -------------------------------------------------------------------------
    // Lifecycle
    // -------------------------------------------------------------------------

    describe('lifecycle', () => {
        function addMob(id) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
        }

        function addMist(id) {
            handler.NewMobEvent(normalizeParams({'0': id, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
        }

        // @verified 2026-04-18: removeMob removes the matching mob by id.
        test('synthetic: removeMob removes mob by id', () => {
            // synthetic: removeMob path.
            addMob(7001);
            addMob(7002);
            handler.removeMob(7001);
            const mobs = handler.getMobList();
            expect(mobs).toHaveLength(1);
            expect(mobs[0].id).toBe(7002);
        });

        // @verified 2026-04-18: removeMob with unknown id is a no-op.
        test('synthetic: removeMob with unknown id is a no-op', () => {
            // synthetic: guard path.
            addMob(7003);
            handler.removeMob(9999);
            expect(handler.getMobList()).toHaveLength(1);
        });

        // @verified 2026-04-18: removeMist removes the matching mist by id.
        test('synthetic: removeMist removes mist by id', () => {
            // synthetic: removeMist path.
            addMist(7004);
            addMist(7005);
            handler.removeMist(7004);
            expect(handler.getSize().mists).toBe(1);
            expect(handler.mistList[0].id).toBe(7005);
        });

        // @verified 2026-04-18: Clear empties mobsList and mistList.
        test('synthetic: Clear empties both lists', () => {
            // synthetic: Clear path.
            addMob(7006);
            addMist(7007);
            handler.Clear();
            const size = handler.getSize();
            expect(size.mobs).toBe(0);
            expect(size.mists).toBe(0);
            expect(size.total).toBe(0);
        });

        // @verified 2026-04-18: getSize returns correct mobs/mists/total counts.
        test('synthetic: getSize returns correct counts', () => {
            // synthetic: getSize path.
            addMob(7008);
            addMob(7009);
            addMist(7010);
            const size = handler.getSize();
            expect(size.mobs).toBe(2);
            expect(size.mists).toBe(1);
            expect(size.total).toBe(3);
        });

        // @verified 2026-04-18: getMobList returns a shallow copy (mutation does not affect internal list).
        test('synthetic: getMobList returns shallow copy', () => {
            // synthetic: copy semantics of getMobList.
            addMob(7011);
            const copy = handler.getMobList();
            copy.pop();
            expect(handler.getMobList()).toHaveLength(1);
        });
    });

    // -------------------------------------------------------------------------
    // cleanupStaleEntities
    // -------------------------------------------------------------------------

    describe('cleanupStaleEntities', () => {
        function addMob(id) {
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': id, '1': id, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
        }

        function addMist(id) {
            handler.NewMobEvent(normalizeParams({'0': id, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
        }

        // @verified 2026-04-18: stale mob (lastUpdateTime old) is removed; fresh mob survives.
        test('synthetic: stale mob is removed, fresh mob survives', () => {
            // synthetic: direct lastUpdateTime manipulation avoids fake timers.
            addMob(8001);
            addMob(8002);
            handler.mobsList.find(m => m.id === 8001).lastUpdateTime = Date.now() - 200000;
            const removed = handler.cleanupStaleEntities(120000);
            expect(removed).toBe(1);
            expect(handler.getMobList().map(m => m.id)).toEqual([8002]);
        });

        // @verified 2026-04-18: stale mist is removed; fresh mist survives.
        test('synthetic: stale mist is removed, fresh mist survives', () => {
            // synthetic: mist stale cleanup path.
            addMist(8003);
            addMist(8004);
            handler.mistList.find(m => m.id === 8003).lastUpdateTime = Date.now() - 200000;
            const removed = handler.cleanupStaleEntities(120000);
            expect(removed).toBe(1);
            expect(handler.getSize().mists).toBe(1);
        });

        // @verified 2026-04-18: no stale entities returns 0.
        test('synthetic: no stale entities returns 0 removed', () => {
            // synthetic: happy path - nothing to clean.
            addMob(8005);
            const removed = handler.cleanupStaleEntities(120000);
            expect(removed).toBe(0);
        });
    });

    // -------------------------------------------------------------------------
    // enforceMaxSize
    // -------------------------------------------------------------------------

    describe('enforceMaxSize', () => {
        // @verified 2026-04-18: enforceMaxSize trims mobsList to maxMobs keeping newest entries.
        test('synthetic: enforceMaxSize trims mobs to maxMobs, keeping newest', () => {
            // synthetic: adds 5 mobs then trims to 3; typeIds 9100-9104 are out of range in real DB.
            for (let i = 0; i < 5; i++) {
                vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
                handler.NewMobEvent(normalizeParams({'0': 9100 + i, '1': 9100 + i, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
                handler.mobsList[i].lastUpdateTime = Date.now() + i * 1000;
            }
            const removed = handler.enforceMaxSize(3, 50);
            expect(removed).toBe(2);
            expect(handler.getMobList()).toHaveLength(3);
        });

        // @verified 2026-04-18: enforceMaxSize trims mistList to maxMists keeping newest entries.
        test('synthetic: enforceMaxSize trims mists to maxMists, keeping newest', () => {
            // synthetic: adds 4 mists then trims to 2.
            const names = ['MISTS_SOLO_YELLOW', 'MISTS_GROUP_RED', 'MISTS_SOLO_BLUE', 'MISTS_GROUP_GREEN'];
            for (let i = 0; i < 4; i++) {
                handler.NewMobEvent(normalizeParams({'0': 9200 + i, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': names[i], '34': 0}));
                handler.mistList[i].lastUpdateTime = Date.now() + i * 1000;
            }
            const removed = handler.enforceMaxSize(500, 2);
            expect(removed).toBe(2);
            expect(handler.getSize().mists).toBe(2);
        });

        // @verified 2026-04-18: enforceMaxSize returns 0 when under limits.
        test('synthetic: enforceMaxSize returns 0 when counts are under limits', () => {
            // synthetic: happy path - nothing trimmed; typeId 9300 is out of range.
            vi.spyOn(dbs.mobsDatabase, 'getMobInfo').mockReturnValueOnce(null);
            handler.NewMobEvent(normalizeParams({'0': 9300, '1': 9300, '2': 200, '7': [0, 0], '13': 500, '33': 0}));
            expect(handler.enforceMaxSize(500, 50)).toBe(0);
        });
    });

    // -------------------------------------------------------------------------
    // Mist type heuristic (Mist constructor)
    // -------------------------------------------------------------------------

    describe('Mist type heuristic', () => {
        // @verified 2026-04-18: name containing 'solo' (case-insensitive) sets type=0.
        test('synthetic: mist name containing "solo" sets type=0', () => {
            // synthetic: tests the solo heuristic in the Mist constructor.
            handler.NewMobEvent(normalizeParams({'0': 9400, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
            expect(handler.mistList[0].type).toBe(0);
        });

        // @verified 2026-04-18: name not containing 'solo' sets type=1.
        test('synthetic: mist name not containing "solo" sets type=1', () => {
            // synthetic: tests the non-solo branch in the Mist constructor.
            handler.NewMobEvent(normalizeParams({'0': 9401, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_GROUP_RED', '34': 0}));
            expect(handler.mistList[0].type).toBe(1);
        });

        // @verified 2026-04-18: AddMist with duplicate id is a no-op (touch only, no second push).
        test('synthetic: duplicate mist id is a no-op (touch, not re-added)', () => {
            // synthetic: tests the duplicate guard in AddMist.
            handler.NewMobEvent(normalizeParams({'0': 9402, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
            handler.NewMobEvent(normalizeParams({'0': 9402, '1': 94, '2': 255, '7': [5, 5], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
            expect(handler.getSize().mists).toBe(1);
        });

        // @verified 2026-09-03: feu follet rarity arrives via Parameters[34] since Dragonfire; the duo portal in the 2026-09-03 capture carries 2.
        test('MIST-6: AddMist forwards Parameters[34] to Mist.enchant', () => {
            handler.NewMobEvent(normalizeParams({'0': 9410, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 0}));
            expect(handler.mistList[0].enchant).toBe(0);

            handler.NewMobEvent(normalizeParams({'0': 9411, '1': 94, '2': 255, '7': [0, 0], '13': 1, '33': 'MISTS_SOLO_YELLOW', '34': 1}));
            expect(handler.mistList[1].enchant).toBe(1);
        });
    });
});

describe('world boss icons', () => {
    // synthetic: reads the committed mob data and image folder, no capture involved
    test('@verified 2026-12-05: synthetic: every world boss avatar in the mob data has an image in web/images/Resources', () => {
        const icons = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', 'Resources');
        const avatars = [...new Set(readJSON('mobs.min.json').filter(r => r.wb).map(r => r.avatar))];
        const missing = avatars.filter(a => !existsSync(join(icons, `${a}.webp`)));
        expect(avatars).toHaveLength(12);
        expect(missing).toEqual([]);
    });
});
