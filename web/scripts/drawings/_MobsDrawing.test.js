// pcap-derived: full-flow NewMobEvent -> drawing.invalidate using mobs/living-tier.json (2026-07-05 Mists capture).
// synthetic: constructed entities or name-derived wire ids for variants not observed in the post-patch corpus.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow, newMobParams, readJSON} from '../__fixtures__/realDatabases.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getJSON: vi.fn(() => null),
        getNumber: vi.fn(key => registryDefault(key)),
        getFloat: vi.fn(() => null),
    },
}));

const {MobsDrawing} = await import('./MobsDrawing.js');
const {MobsHandler} = await import('../handlers/MobsHandler.js');
const {EnemyType} = await import('../constants/RadarPictures.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

describe('MobsDrawing living resource filter at render', () => {
    let drawing;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        drawing = new MobsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.interpolateEntity = vi.fn();
        drawing.drawTextItems = vi.fn();
        drawing.drawFilledCircle = vi.fn();
        drawing.drawDistanceIndicator = vi.fn();
        drawing.drawHealthBar = vi.fn();
        drawing.getEnemyColor = vi.fn(() => '#ffffff');
        drawing.getEnemyTypeName = vi.fn(() => 'unknown');
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {font: '', measureText: vi.fn(() => ({width: 12}))};
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges');
    });

    function livingMob({id = 1, tier = 4, enchant = 0, name = 'Fiber'} = {}) {
        return {
            id, typeId: 529, hX: 10, hY: 20, tier,
            enchantmentLevel: enchant, name,
            type: name === 'Hide' ? EnemyType.LivingSkinnable : EnemyType.LivingHarvestable,
            getCurrentHP: () => 100, maxHealth: 100,
        };
    }

    // @verified 2026-04-24: living mob with enchant=0 is skipped when settings e0 for family is off.
    test('living Fiber e0 is skipped when settingResourcesLivingFiber.e0 is off', () => {
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingFiber'
                ? {e0: Array(8).fill(false), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)}
                : null
        );
        drawing.invalidate(ctx, [livingMob({tier: 4, enchant: 0})]);
        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-04-24: living mob with enchant=2 is rendered when settings e2 for family+tier is on.
    test('living Fiber e2 is rendered when settingResourcesLivingFiber.e2[tier-1] is on', () => {
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingFiber'
                ? {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: [false, false, false, true, false, false, false, false], e3: Array(8).fill(false), e4: Array(8).fill(false)}
                : null
        );
        drawing.invalidate(ctx, [livingMob({tier: 4, enchant: 2})]);
        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'fiber_4_2', 'Resources', 26);
    });

    // @verified 2026-04-24: living Hide resolves via settingResourcesLivingHide correctly.
    test('living Hide e3 is rendered when settingResourcesLivingHide.e3[tier-1] is on', () => {
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingHide'
                ? {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: Array(8).fill(false), e3: [false, false, false, false, true, false, false, false], e4: Array(8).fill(false)}
                : null
        );
        drawing.invalidate(ctx, [livingMob({tier: 5, enchant: 3, name: 'Hide'})]);
        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'hide_5_3', 'Resources', 26);
    });

    // @verified 2026-04-24: tier-specific off still blocks even if enchant setting is on for other tiers.
    test('living Fiber e2 T4 is skipped when settings e2 T4 is off (T5 on)', () => {
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingFiber'
                ? {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: [false, false, false, false, true, false, false, false], e3: Array(8).fill(false), e4: Array(8).fill(false)}
                : null
        );
        drawing.invalidate(ctx, [livingMob({tier: 4, enchant: 2})]);
        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-04-24: hostile enemy (non-living) is not subject to living filter; circle rendering path.
    test('hostile enemy (non-living) is not subject to living filter', () => {
        settingsSync.getJSON.mockReturnValue(null);
        settingsSync.getBool.mockImplementation(key => key !== 'settingEnemiesMinHealthFilter');
        const hostile = {
            id: 2, typeId: 2067, hX: 10, hY: 20, tier: 5, enchantmentLevel: 0,
            name: 'T5_MOB_ROAMING_KEEPER_CAMP_UNPROVEN_MALE', identified: true,
            type: EnemyType.Enemy,
            getCurrentHP: () => 100, maxHealth: 100,
        };
        drawing.invalidate(ctx, [hostile]);
        expect(drawing.drawFilledCircle).toHaveBeenCalled();
    });

    // @verified 2026-05-01: settingRadarResourceTierBadges=true on a living harvestable draws a badge with isLiving=true.
    test('living Fiber e2 with settingRadarResourceTierBadges=true draws a Fiber badge with gold border', () => {
        drawing.drawResourceBadge = vi.fn();
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingFiber'
                ? {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: [false, false, false, true, false, false, false, false], e3: Array(8).fill(false), e4: Array(8).fill(false)}
                : null
        );
        settingsSync.getBool.mockImplementation(key => key === 'settingRadarResourceTierBadges');
        drawing.invalidate(ctx, [livingMob({tier: 4, enchant: 2})]);
        expect(drawing.drawResourceBadge).toHaveBeenCalledWith(ctx, 10, 20, 26, 'Fiber', 4, 2, true);
        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-05-01: living Skinnable Hide with badges on routes to Hide category badge.
    test('living Hide e3 LivingSkinnable with settingRadarResourceTierBadges=true draws a Hide badge', () => {
        drawing.drawResourceBadge = vi.fn();
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingHide'
                ? {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: Array(8).fill(false), e3: [false, false, false, false, true, false, false, false], e4: Array(8).fill(false)}
                : null
        );
        settingsSync.getBool.mockImplementation(key => key === 'settingRadarResourceTierBadges');
        drawing.invalidate(ctx, [livingMob({tier: 5, enchant: 3, name: 'Hide'})]);
        expect(drawing.drawResourceBadge).toHaveBeenCalledWith(ctx, 10, 20, 26, 'Hide', 5, 3, true);
    });

    // @verified 2026-05-01: badge mode falls back to DrawCustomImage when getResourceCategory returns null on a living mob.
    // Stub category resolution to null even though the living filter passes, to exercise the safety branch.
    test('living mob badge mode falls back to DrawCustomImage when getResourceCategory returns null', () => {
        drawing.drawResourceBadge = vi.fn();
        drawing.getResourceCategory = vi.fn(() => null);
        settingsSync.getJSON.mockImplementation(key =>
            key === 'settingResourcesLivingFiber' ? {e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)} : null
        );
        settingsSync.getBool.mockImplementation(key => key === 'settingRadarResourceTierBadges');
        drawing.invalidate(ctx, [livingMob({tier: 4, enchant: 0})]);
        expect(drawing.drawResourceBadge).not.toHaveBeenCalled();
        expect(drawing.DrawCustomImage).toHaveBeenCalled();
    });

    // @verified 2026-05-01: hostile NPC is unaffected by settingRadarResourceTierBadges (badges apply to living harvestables only).
    test('hostile NPC stays as colored circle even when settingRadarResourceTierBadges=true', () => {
        drawing.drawResourceBadge = vi.fn();
        settingsSync.getJSON.mockReturnValue(null);
        settingsSync.getBool.mockImplementation(key => key === 'settingRadarResourceTierBadges' || key === 'settingEnemiesNormal' || key === 'settingEnemiesShowHealthBars');
        const hostile = {
            id: 2, typeId: 2067, hX: 10, hY: 20, tier: 5, enchantmentLevel: 0,
            name: 'T5_MOB_ROAMING_KEEPER_CAMP_UNPROVEN_MALE', identified: true,
            type: EnemyType.Enemy,
            getCurrentHP: () => 100, maxHealth: 100,
        };
        drawing.invalidate(ctx, [hostile]);
        expect(drawing.drawResourceBadge).not.toHaveBeenCalled();
        expect(drawing.drawFilledCircle).toHaveBeenCalled();
    });
});

describe('MobsDrawing DEAD critter routing (user live-test 2026-04-24: dead critters stay Living)', () => {
    let drawing;
    let ctx;
    let mobsHandler;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        drawing = new MobsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.interpolateEntity = vi.fn();
        drawing.drawTextItems = vi.fn();
        drawing.drawFilledCircle = vi.fn();
        drawing.drawDistanceIndicator = vi.fn();
        drawing.drawHealthBar = vi.fn();
        drawing.getEnemyColor = vi.fn(() => '#ffffff');
        drawing.getEnemyTypeName = vi.fn(() => 'unknown');
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {font: '', measureText: vi.fn(() => ({width: 12}))};
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges');
        mobsHandler = new MobsHandler();
    });

    function livingOn(family) {
        return {[`settingResourcesLiving${family}`]: {e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)}};
    }

    function livingOff(family) {
        return {[`settingResourcesLiving${family}`]: {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: Array(8).fill(false), e3: Array(8).fill(false), e4: Array(8).fill(false)}};
    }

    function staticOn(family) {
        return {[`settingResourcesStatic${family}`]: {e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)}};
    }

    function staticOff(family) {
        return {[`settingResourcesStatic${family}`]: {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: Array(8).fill(false), e3: Array(8).fill(false), e4: Array(8).fill(false)}};
    }

    function mockSettings(...maps) {
        const merged = Object.assign({}, ...maps);
        settingsSync.getJSON.mockImplementation(key => merged[key] ?? null);
    }

    // @verified 2026-09-03: pcap-derived, 2026-09-03 Mists capture, wire 416. Full-flow MobsHandler -> drawing:
    // the fairy dragon draws its Resources icon when settingEnemiesMistsFairyDragon is on, and nothing when it is off.
    test('full-flow: fairy dragon draws FAIRYDRAGON from Resources when settingEnemiesMistsFairyDragon is on', async () => {
        const fx = await loadFixture('mobs', 'mist-boss-spawn');
        const p = normalizeParams(fx.messages.find(m => m.parameters['1'] === 416).parameters);
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges');

        mobsHandler.NewMobEvent(p);
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, expect.any(Number), expect.any(Number), 'FAIRYDRAGON', 'Resources', expect.any(Number));
    });

    // @verified 2026-12-25: every boss icon the drawing asks for exists on disk at the path
    // DrawCustomImage composes, so the embedded server can serve it.
    test.each([
        'T6_MOB_MISTS_FAIRYDRAGON',
        'T7_MOB_MISTS_GRIFFIN',
        'T5_MOB_MISTS_SPIDER',
        'T6_MOB_ARCANE_CRYSTALSPIDER_BOSS',
    ])('full-flow: %s asks for an icon that exists under web/images', (uniqueName) => {
        const typeId = window.mobsDatabase.getTypeIdByName(uniqueName);
        expect(typeId).not.toBeNull();
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges');

        mobsHandler.NewMobEvent(normalizeParams({'0': 95000 + typeId, '1': typeId, '2': 255, '7': [0, 0], '13': 3000, '34': 0}));
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(1);
        const [, , , imageName, folder] = drawing.DrawCustomImage.mock.calls[0];
        const file = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'images', folder, `${imageName}.webp`);
        expect(existsSync(file), file).toBe(true);
    });

    test('full-flow: fairy dragon is skipped when settingEnemiesMistsFairyDragon is off', async () => {
        const fx = await loadFixture('mobs', 'mist-boss-spawn');
        const p = normalizeParams(fx.messages.find(m => m.parameters['1'] === 416).parameters);
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges' && key !== 'settingEnemiesMistsFairyDragon');

        mobsHandler.NewMobEvent(p);
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
        expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
    });

    test.each([
        ['Hide', 'hide', 10],
        ['Wood', 'log', 4],
        ['Rock', 'rock', 8],
        ['Ore', 'ore', 4],
        ['Fiber', 'fiber', 4],
    ])('@verified 2026-12-26: pcap-derived: Living %s alone draws the %s pictures of the capture, %i of them', async (family, picture, count) => {
        mockSettings(livingOn(family));
        const fx = await loadFixture('mobs', 'living-tier');
        for (const m of fx.messages) mobsHandler.NewMobEvent(normalizeParams(m.parameters));

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        const names = drawing.DrawCustomImage.mock.calls.map(call => call[3]);
        expect(names).toHaveLength(count);
        expect(names.every(name => name.startsWith(`${picture}_`))).toBe(true);
    });

    test('@verified 2026-12-25: pcap-derived: living resources never show the enemy Tier, Name or Category Badge overlays', async () => {
        mockSettings(...['Fiber', 'Hide', 'Wood', 'Ore', 'Rock'].map(livingOn));
        settingsSync.getBool.mockImplementation(key => ['settingDebugEnemiesTier', 'settingDebugEnemiesName', 'settingDebugEnemiesCategoryBadge'].includes(key));
        const fx = await loadFixture('mobs', 'living-tier');
        for (const m of fx.messages) mobsHandler.NewMobEvent(normalizeParams(m.parameters));

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalled();
        expect(drawing.drawTextItems).not.toHaveBeenCalled();
    });

    // @verified 2026-11-01: name-derived T6_MOB_ROAMING_AVALON_TREASURE_MINION_RARE (no drone in the post-patch
    // corpus), max HP 1113 as in mobs.min.json. Full-flow MobsHandler -> drawing: the Avalonian Drones toggle gates
    // a treasure drone, not Normal, and the min HP filter (on, 2100 by default) does not hide it.
    test('full-flow: treasure drone draws when settingEnemiesAvalonianDrones is on and Normal is off', () => {
        const typeId = window.mobsDatabase.getTypeIdByName('T6_MOB_ROAMING_AVALON_TREASURE_MINION_RARE');
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges' && key !== 'settingEnemiesNormal');

        mobsHandler.NewMobEvent(normalizeParams({'0': 97000, '1': typeId, '2': 255, '7': [0, 0], '13': 1113, '34': 0}));
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(1);
    });

    test('full-flow: treasure drone is skipped when settingEnemiesAvalonianDrones is off and Normal is on', () => {
        const typeId = window.mobsDatabase.getTypeIdByName('T6_MOB_ROAMING_AVALON_TREASURE_MINION_RARE');
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges' && key !== 'settingEnemiesAvalonianDrones');

        mobsHandler.NewMobEvent(normalizeParams({'0': 97001, '1': typeId, '2': 255, '7': [0, 0], '13': 1113, '34': 0}));
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-07-05: name-derived T6_MOB_CRITTER_FIBER_SWAMP_DEAD (no DEAD carcass observed
    // in the post-patch corpus). Full-flow MobsHandler -> drawing: Living Fiber T6 renders when
    // Living setting is on and Static setting is off. Pins the user live-test scenario end-to-end.
    test('full-flow: DEAD Fiber T6 carcass renders via Living filter', () => {
        const typeId = window.mobsDatabase.getTypeIdByName('T6_MOB_CRITTER_FIBER_SWAMP_DEAD');
        expect(typeId).not.toBeNull();
        const p = normalizeParams({'0': 9601, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});

        mockSettings(livingOn('Fiber'), staticOff('Fiber'));
        mobsHandler.NewMobEvent(p);
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, expect.any(Number), expect.any(Number), 'fiber_6_0', 'Resources', 26);
    });

    // @verified 2026-07-05: Static filter has no effect on DEAD carcasses; turning Living off hides them.
    test('full-flow: DEAD Fiber T6 carcass is skipped when Living off even if Static on', () => {
        const typeId = window.mobsDatabase.getTypeIdByName('T6_MOB_CRITTER_FIBER_SWAMP_DEAD');
        const p = normalizeParams({'0': 9602, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});

        mockSettings(livingOff('Fiber'), staticOn('Fiber'));
        mobsHandler.NewMobEvent(p);
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-07-05: second DEAD variant T5_MOB_CRITTER_FIBER_SWAMP_DEAD routes the same way.
    test('full-flow: DEAD Fiber T5 carcass renders via Living T5 filter', () => {
        const typeId = window.mobsDatabase.getTypeIdByName('T5_MOB_CRITTER_FIBER_SWAMP_DEAD');
        expect(typeId).not.toBeNull();
        const p = normalizeParams({'0': 9603, '1': typeId, '2': 255, '7': [0, 0], '13': 1000, '33': 0});

        mockSettings(livingOn('Fiber'), staticOff('Fiber'));
        mobsHandler.NewMobEvent(p);
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, expect.any(Number), expect.any(Number), 'fiber_5_0', 'Resources', 26);
    });

    // @verified 2026-04-24: synthetic, carcass with post-spawn enchant is gated by the matching cell.
    // No DEAD carcass with enchant!=0 was observed in the capture; this pins the cell resolution for the
    // real runtime case where event 123 is followed by an enchant update.
    test('synthetic: DEAD Fiber T7 e2 renders via settingResourcesLivingFiber.e2[6]=true', () => {
        const settings = {
            settingResourcesLivingFiber: {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: [false, false, false, false, false, false, true, false], e3: Array(8).fill(false), e4: Array(8).fill(false)},
        };
        settingsSync.getJSON.mockImplementation(key => settings[key] ?? null);
        const dead = {
            id: 7, typeId: 535, hX: 10, hY: 20, tier: 7,
            enchantmentLevel: 2, name: 'Fiber',
            type: EnemyType.LivingHarvestable,
            getCurrentHP: () => 100, maxHealth: 100,
        };
        drawing.invalidate(ctx, [dead]);
        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'fiber_7_2', 'Resources', 26);
    });
});

describe('MobsDrawing minimum HP filter for hostile mobs (settingEnemiesMinHealthFilter + settingEnemiesMinHealth)', () => {
    let drawing;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        drawing = new MobsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.interpolateEntity = vi.fn();
        drawing.drawTextItems = vi.fn();
        drawing.drawFilledCircle = vi.fn();
        drawing.drawDistanceIndicator = vi.fn();
        drawing.drawHealthBar = vi.fn();
        drawing.getEnemyColor = vi.fn(() => '#ffffff');
        drawing.getEnemyTypeName = vi.fn(() => 'unknown');
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {font: '', measureText: vi.fn(() => ({width: 12}))};
    });

    function hostile({id = 1, maxHealth = 500, type = EnemyType.Enemy} = {}) {
        return {id, typeId: 9000, hX: 10, hY: 20, tier: 4, enchantmentLevel: 0, name: 'Hostile', identified: true, type, getCurrentHP: () => maxHealth, maxHealth};
    }

    // @verified 2026-04-24: when the filter is off, hostile mob below any value renders normally.
    test('filter off: hostile with maxHealth=100 still renders', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingEnemiesMinHealthFilter');
        settingsSync.getNumber.mockReturnValue(2100);

        drawing.invalidate(ctx, [hostile({maxHealth: 100})]);

        expect(drawing.drawFilledCircle).toHaveBeenCalled();
    });

    // @verified 2026-04-24: filter on, maxHealth below threshold skips the mob (no circle drawn).
    test('filter on: hostile with maxHealth=1000 below threshold=2100 is skipped', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesMinHealthFilter' || key === 'settingEnemiesShowHealthBars');
        settingsSync.getNumber.mockImplementation(key => key === 'settingEnemiesMinHealth' ? 2100 : registryDefault(key));

        drawing.invalidate(ctx, [hostile({maxHealth: 1000})]);

        expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
    });

    // @verified 2026-04-24: filter on, maxHealth above threshold renders normally.
    test('filter on: hostile with maxHealth=3000 above threshold=2100 renders', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesMinHealthFilter' || key === 'settingEnemiesShowHealthBars' || key === 'settingEnemiesNormal');
        settingsSync.getNumber.mockImplementation(key => key === 'settingEnemiesMinHealth' ? 2100 : registryDefault(key));

        drawing.invalidate(ctx, [hostile({maxHealth: 3000})]);

        expect(drawing.drawFilledCircle).toHaveBeenCalled();
    });

    // @verified 2026-04-24: filter on, boss (high tier hostile) with high HP still renders.
    test('filter on: boss with maxHealth=50000 above threshold=2100 renders', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesMinHealthFilter' || key === 'settingEnemiesShowHealthBars' || key === 'settingEnemiesBoss');
        settingsSync.getNumber.mockImplementation(key => key === 'settingEnemiesMinHealth' ? 2100 : registryDefault(key));

        drawing.invalidate(ctx, [hostile({maxHealth: 50000, type: EnemyType.Boss})]);

        expect(drawing.DrawCustomImage).toHaveBeenCalled();
    });

    // @verified 2026-04-24: filter applies only to hostile types; living resource is unaffected.
    test('filter on: living resource is not gated by min HP filter', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesMinHealthFilter' || key === 'settingEnemiesShowHealthBars');
        settingsSync.getJSON.mockImplementation(key => key === 'settingResourcesLivingFiber' ? {e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)} : null);
        settingsSync.getNumber.mockImplementation(key => key === 'settingEnemiesMinHealth' ? 2100 : registryDefault(key));

        const living = {id: 20, typeId: 529, hX: 10, hY: 20, tier: 4, enchantmentLevel: 0, name: 'Fiber', type: EnemyType.LivingHarvestable, getCurrentHP: () => 100, maxHealth: 100};
        drawing.invalidate(ctx, [living]);

        expect(drawing.DrawCustomImage).toHaveBeenCalled();
    });
});

describe('MobsDrawing hostile/drone/events filter at render (moved from spawn)', () => {
    let drawing;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        settingsSync.getNumber.mockImplementation(key => registryDefault(key));
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        drawing = new MobsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.interpolateEntity = vi.fn();
        drawing.drawTextItems = vi.fn();
        drawing.drawFilledCircle = vi.fn();
        drawing.drawDistanceIndicator = vi.fn();
        drawing.drawHealthBar = vi.fn();
        drawing.getEnemyColor = vi.fn(() => '#ffffff');
        drawing.getEnemyTypeName = vi.fn(() => 'unknown');
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {font: '', measureText: vi.fn(() => ({width: 12}))};
    });

    function hostile({id = 1, type = EnemyType.Enemy, identified = true, maxHealth = 500} = {}) {
        return {id, typeId: 9000, hX: 10, hY: 20, tier: 4, enchantmentLevel: 0, name: identified ? 'Known' : null, identified, type, getCurrentHP: () => maxHealth, maxHealth};
    }

    // @verified 2026-04-24: identified Enemy is skipped at render when settingEnemiesNormal is off.
    test('identified Enemy with settingEnemiesNormal=false is not drawn', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingEnemiesNormal');
        drawing.invalidate(ctx, [hostile({type: EnemyType.Enemy})]);
        expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
    });

    test.each([
        ['Enemy', 'settingEnemiesNormal'], ['EnchantedEnemy', 'settingEnemiesChampion'], ['MiniBoss', 'settingEnemiesMiniBoss'],
        ['Boss', 'settingEnemiesBoss'], ['Drone', 'settingEnemiesAvalonianDrones'],
    ])('@verified 2026-12-26: synthetic: %s is drawn while %s is on, and only that setting hides it', (type, own) => {
        const drawn = off => {
            drawing.DrawCustomImage.mockClear();
            drawing.drawFilledCircle.mockClear();
            settingsSync.getBool.mockImplementation(key => key !== off && key !== 'settingEnemiesMinHealthFilter');
            drawing.invalidate(ctx, [hostile({type: EnemyType[type]})]);
            return drawing.DrawCustomImage.mock.calls.length + drawing.drawFilledCircle.mock.calls.length;
        };
        expect([drawn('no setting'), drawn(own)]).toEqual([1, 0]);
    });

    // @verified 2026-04-24: identified EnchantedEnemy is drawn when settingEnemiesChampion is on.
    test('identified EnchantedEnemy with settingEnemiesChampion=true is drawn', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingEnemiesMinHealthFilter');
        drawing.invalidate(ctx, [hostile({type: EnemyType.EnchantedEnemy})]);
        expect(drawing.DrawCustomImage).toHaveBeenCalled();
    });

    // @verified 2026-04-24: unidentified mob uses settingDebugEnemiesUnidentified gate.
    test('unidentified mob with settingDebugEnemiesUnidentified=false is not drawn', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingDebugEnemiesUnidentified');
        drawing.invalidate(ctx, [hostile({identified: false})]);
        expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
    });

    // @verified 2026-04-24: lastVisibleCount reflects only mobs that passed the render gates.
    test('lastVisibleCount counts only rendered mobs after filters', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesNormal');
        const kept = hostile({id: 1, type: EnemyType.Enemy});
        const dropped = hostile({id: 2, type: EnemyType.Boss});
        drawing.invalidate(ctx, [kept, dropped]);
        expect(drawing.lastVisibleCount).toBe(1);
    });

    // @verified 2026-04-24: lastVisibleCount resets at the start of every invalidate.
    test('lastVisibleCount resets on each invalidate call', () => {
        settingsSync.getBool.mockImplementation(() => false);
        drawing.invalidate(ctx, [hostile({id: 1})]);
        expect(drawing.lastVisibleCount).toBe(0);

        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesNormal' || key === 'settingEnemiesShowHealthBars');
        drawing.invalidate(ctx, [hostile({id: 2})]);
        expect(drawing.lastVisibleCount).toBe(1);
    });

    test('@verified 2026-12-25: hostile NPC marker radius is getScaledSize(5)', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingEnemiesNormal' || key === 'settingEnemiesShowHealthBars');
        drawing.invalidate(ctx, [hostile({id: 1, type: EnemyType.Enemy})]);
        expect(drawing.drawFilledCircle).toHaveBeenCalledWith(ctx, 10, 20, 5, expect.any(String));
        expect(drawing.getScaledSize).toHaveBeenCalledWith(5);
    });

    // @verified 2026-09-24: a MistBoss-typed mob missing its mistBoss data must not read an undefined setting key.
    test('MistBoss without mistBoss data does not read an undefined setting key', () => {
        const error = vi.fn();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error};
        settingsSync.getBool.mockImplementation(key => {
            if (key === undefined) error('SettingsSyncUnknownKey', {key});
            return true;
        });
        const brokenMistBoss = hostile({id: 30, type: EnemyType.MistBoss});
        drawing.invalidate(ctx, [brokenMistBoss]);
        expect(error).not.toHaveBeenCalled();
    });
});

describe('MediumEnemy removal', () => {
    test('EnemyType has no MediumEnemy, and its old value gets no color and no name', () => {
        expect(EnemyType.MediumEnemy).toBeUndefined();
        expect(new MobsDrawing().getEnemyColor(3)).toBe('#4169E1');
        expect(new MobsHandler().getEnemyTypeName(3)).toBe('Unknown(3)');
    });
});

describe('MobsDrawing enemy ranks', () => {
    let drawing;
    let ctx;
    let mobsHandler;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        settingsSync.getNumber.mockImplementation(key => registryDefault(key));
        settingsSync.getBool.mockImplementation(key => !['settingRadarResourceTierBadges', 'settingEnemiesMinHealthFilter'].includes(key));
        drawing = new MobsDrawing();
        for (const method of ['DrawCustomImage', 'drawFilledCircle', 'drawTextItems', 'drawHealthBar']) drawing[method] = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {font: '', measureText: vi.fn(() => ({width: 12}))};
        mobsHandler = new MobsHandler();
    });

    const pictures = () => drawing.DrawCustomImage.mock.calls.map(([, , , name, folder, size]) => [name, folder, size]);
    const dots = () => drawing.drawFilledCircle.mock.calls.map(call => call[4]);

    test('@verified 2026-12-26: pcap-derived: a champion draws its rank marker and no dot, a normal mob its green dot', async () => {
        const fx = await loadFixture('mobs', 'spawn');
        const spawn = typeId => mobsHandler.NewMobEvent(normalizeParams(fx.messages.find(m => m.parameters['1'] === typeId).parameters));

        spawn(1931);
        drawing.invalidate(ctx, mobsHandler.getMobList());
        expect(pictures()).toEqual([['rank_champion', 'Resources', 22]]);
        expect(dots()).toEqual([]);

        drawing.DrawCustomImage.mockClear();
        mobsHandler.Clear();
        spawn(1911);
        drawing.invalidate(ctx, mobsHandler.getMobList());
        expect(pictures()).toEqual([]);
        expect(dots()).toEqual(['#00FF00']);
    });

    test.each([
        ['T5_MOB_RD_STATUE_SECOND_PLACE', 'rank_miniboss'],
        ['T5_MOB_TR_KEEPER_WITCH_BOSS', 'rank_boss'],
    ])('@verified 2026-12-26: synthetic: %s draws %s', (uniqueName, picture) => {
        mobsHandler.NewMobEvent(newMobParams(uniqueName));

        drawing.invalidate(ctx, mobsHandler.getMobList());

        expect(pictures()).toEqual([[picture, 'Resources', 22]]);
        expect(dots()).toEqual([]);
    });

    test('@verified 2026-12-26: synthetic: every Avalonian drone of the mob data draws its portrait', () => {
        const drones = readJSON('mobs.min.json').filter(mob => mob.c === 'treasuredrones');
        expect(drones.length).toBeGreaterThan(0);
        drones.forEach((drone, i) => mobsHandler.NewMobEvent(newMobParams(drone.u, i + 1)));

        drawing.invalidate(ctx, mobsHandler.getMobList());

        expect(pictures()).toEqual(drones.map(drone => [drone.avatar, 'Resources', 22]));
        expect(dots()).toEqual([]);
    });

    test('@verified 2026-12-26: synthetic: a mob missing from the mob data draws a green dot', () => {
        mobsHandler.NewMobEvent({...newMobParams('T5_MOB_TR_KEEPER_WITCH_BOSS'), 1: 99999});

        drawing.invalidate(ctx, mobsHandler.getMobList());

        expect(mobsHandler.getMobList()[0].identified).toBe(false);
        expect(pictures()).toEqual([]);
        expect(dots()).toEqual(['#00FF00']);
    });
});

describe('MobsDrawing debug log category', () => {
    test('a hostile circle logs its draw details under MOBS', () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        settingsSync.getBool.mockImplementation(key => key !== 'settingEnemiesMinHealthFilter');
        const drawing = new MobsDrawing();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.drawFilledCircle = vi.fn();
        drawing.drawTextItems = vi.fn();
        drawing.drawHealthBar = vi.fn();
        const mob = {id: 1, typeId: 5, type: EnemyType.Enemy, identified: true, hX: 0, hY: 0, maxHealth: 100, getCurrentHP: () => 50};
        drawing.invalidate({measureText: () => ({width: 1})}, [mob]);
        expect(window.logger.debug).toHaveBeenCalledWith('MOBS', 'mob_draw_details', expect.objectContaining({id: 1}));
    });
});

describe('MobsDrawing world bosses and treasures', () => {
    let drawing;
    let ctx;
    let mobsHandler;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        drawing = new MobsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.interpolateEntity = vi.fn();
        drawing.drawTextItems = vi.fn();
        drawing.drawFilledCircle = vi.fn();
        drawing.drawHealthBar = vi.fn();
        drawing.getScaledSize = vi.fn(s => s);
        ctx = {font: '', measureText: vi.fn(() => ({width: 12}))};
        settingsSync.getJSON.mockReturnValue(null);
        settingsSync.getNumber.mockImplementation(key => registryDefault(key));
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges');
        mobsHandler = new MobsHandler();
    });

    async function spawnFixtures() {
        for (const name of ['world-boss', 'world-boss-beetle']) {
            const fx = await loadFixture('mobs', name);
            for (const m of fx.messages) mobsHandler.NewMobEvent(normalizeParams(m.parameters));
        }
    }

    function spawnKeeper() {
        const typeId = window.mobsDatabase.getTypeIdByName('T5_MOB_EVENT_KEEPER_EARTHMOTHER_ELITE_BOSS');
        mobsHandler.NewMobEvent(normalizeParams({'0': 98000, '1': typeId, '2': 255, '7': [0, 0], '13': 189156, '34': 0}));
    }

    function drawnIcons() {
        return drawing.DrawCustomImage.mock.calls.map(c => [c[3], c[4]]);
    }

    test('@verified 2026-12-13: pcap-derived: every crystal world boss draws its avatar from Resources', async () => {
        await spawnFixtures();
        const bosses = mobsHandler.getMobList().filter(m => m.type === EnemyType.WorldBoss);
        expect(bosses.length).toBeGreaterThan(0);

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(bosses.length);
        for (const boss of bosses) {
            expect(drawnIcons()).toContainEqual([boss.worldBoss.icon, 'Resources']);
        }
    });

    test('@verified 2026-12-13: pcap-derived: turning the crystal family off hides every crystal creature', async () => {
        await spawnFixtures();
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges' && key !== 'settingEnemiesWorldBossCrystal');

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
        expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
    });

    test('@verified 2026-12-13: synthetic: turning the crystal family off keeps a Keeper world boss drawn', async () => {
        await spawnFixtures();
        spawnKeeper();
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges' && key !== 'settingEnemiesWorldBossCrystal');

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawnIcons()).toEqual([['KEEPEREARTHMOTHER1', 'Resources']]);
    });

    test('@verified 2026-12-13: pcap-derived: world bosses still draw when the Boss toggle is off', async () => {
        await spawnFixtures();
        settingsSync.getBool.mockImplementation(key => key !== 'settingRadarResourceTierBadges' && key !== 'settingEnemiesBoss');

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(mobsHandler.getMobList().length);
    });

    test('@verified 2026-12-13: pcap-derived: world bosses below the minimum HP threshold still draw', async () => {
        await spawnFixtures();
        settingsSync.getNumber.mockImplementation(key => key === 'settingEnemiesMinHealth' ? 1000000 : registryDefault(key));

        drawing.invalidate(ctx, mobsHandler.getMobList(), []);

        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(mobsHandler.getMobList().length);
    });

    function overlayCalls(key, color) {
        settingsSync.getBool.mockImplementation(k => k === key || k.startsWith('settingEnemiesWorldBoss'));
        drawing.invalidate(ctx, mobsHandler.getMobList(), []);
        return drawing.drawTextItems.mock.calls.filter(c => c[5] === color);
    }

    test('@verified 2026-12-13: pcap-derived: the Tier debug overlay is drawn under every world boss that has a tier', async () => {
        await spawnFixtures();
        const tiered = mobsHandler.getMobList().filter(m => m.type === EnemyType.WorldBoss && m.tier > 0);
        expect(tiered.length).toBeGreaterThan(0);

        const calls = overlayCalls('settingDebugEnemiesTier', '#FFD700');

        expect(calls.map(c => c[2])).toEqual(tiered.map(m => `T${m.tier}`));
    });

    test('@verified 2026-12-13: pcap-derived: the Name debug overlay is drawn under every world boss that has a name', async () => {
        await spawnFixtures();
        const named = mobsHandler.getMobList().filter(m => m.type === EnemyType.WorldBoss && m.name);
        expect(named.length).toBeGreaterThan(0);

        const calls = overlayCalls('settingDebugEnemiesName', '#FFFFFF');

        expect(calls).toHaveLength(named.length);
    });

    test('@verified 2026-12-13: pcap-derived: the Category Badge debug overlay is drawn under every world boss that has a category', async () => {
        await spawnFixtures();
        const categorised = mobsHandler.getMobList().filter(m => m.type === EnemyType.WorldBoss && m.category);
        expect(categorised.length).toBeGreaterThan(0);

        const calls = overlayCalls('settingDebugEnemiesCategoryBadge', '#FF69B4');

        expect(calls).toHaveLength(categorised.length);
    });

    describe('treasures', () => {
        let off;
        let on;

        beforeEach(() => {
            off = new Set();
            on = new Set();
            settingsSync.getBool.mockImplementation(key => on.has(key) || (!off.has(key) && registryDefault(key)));
        });

        async function spawnFixture() {
            const fx = await loadFixture('mobs', 'hidden-treasure');
            for (const m of fx.messages) mobsHandler.NewMobEvent(normalizeParams(m.parameters));
        }

        function spawnVeteran() {
            mobsHandler.NewMobEvent(newMobParams('T8_MOB_UNDEAD_CHEST_VETERAN'));
        }

        function draw() {
            drawing.invalidate(ctx, mobsHandler.getMobList());
            return drawing.DrawCustomImage.mock.calls.map(c => c.slice(3));
        }

        test('@verified 2026-12-25: pcap-derived: with default settings every Hidden Treasure draws its portrait at chest size', async () => {
            await spawnFixture();

            expect(draw()).toEqual([
                ['ROAMINGCHESTSWAMP1', 'Resources', 22],
                ['ROAMINGCHESTSWAMP1', 'Resources', 22],
                ['ROAMINGCHESTHIGHLAND1', 'Resources', 22],
                ['ROAMINGCHESTFOREST1', 'Resources', 22],
                ['ROAMINGCHESTSTEPPE1', 'Resources', 22],
            ]);
            expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
        });

        test('@verified 2026-12-25: synthetic veteran chest: Mini-Boss off keeps it, Hidden treasures off hides it with Mini-Boss on', () => {
            spawnVeteran();
            off.add('settingEnemiesMiniBoss');
            expect(draw()).toEqual([['UNDEADCHEST1', 'Resources', 22]]);

            off = new Set(['settingChestsHiddenTreasures']);
            drawing.DrawCustomImage.mockClear();
            expect(draw()).toEqual([]);
            expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
        });

        test('@verified 2026-12-25: pcap-derived: a power core draws its map icon without a health bar, and only Power cores hides it', async () => {
            const fx = await loadFixture('mobs', 'power-core');
            mobsHandler.NewMobEvent(normalizeParams(fx.messages[0].parameters));
            on.add('settingEnemiesShowHealthBars');
            off.add('settingEnemiesNormal').add('settingChestsHiddenTreasures');
            expect(draw()).toEqual([['power_core_0', 'Resources', 22]]);
            expect(drawing.drawHealthBar).not.toHaveBeenCalled();

            off = new Set(['settingChestsPowerCores']);
            on.add('settingEnemiesNormal');
            drawing.DrawCustomImage.mockClear();
            expect(draw()).toEqual([]);
            expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
        });

        test('@verified 2026-12-25: synthetic: the open world Fire Dragon draws its portrait at boss size, and only Dragons hides it', () => {
            mobsHandler.NewMobEvent(newMobParams('T7_MOB_TREASURE_DRAGON_FIRE_ELITE_BOSS'));
            off.add('settingEnemiesMiniBoss');
            expect(draw()).toEqual([['DRAGONFIRE1', 'Resources', 28]]);

            off = new Set(['settingChestsDragons']);
            on.add('settingEnemiesMiniBoss');
            drawing.DrawCustomImage.mockClear();
            expect(draw()).toEqual([]);
            expect(drawing.drawFilledCircle).not.toHaveBeenCalled();
        });

        test('@verified 2026-12-25: pcap-derived: the minimum HP filter and the enemy health bars skip chests', async () => {
            await spawnFixture();
            on.add('settingEnemiesShowHealthBars').add('settingEnemiesMinHealthFilter');

            expect(draw()).toHaveLength(5);
            expect(drawing.drawHealthBar).not.toHaveBeenCalled();
        });
    });
});

describe('MobsDrawing locked .4 deposits', () => {
    let drawing;
    let mobsHandler;
    let matrix;
    let bools;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        drawing = new MobsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.drawResourceBadge = vi.fn();
        drawing.drawHalo = vi.fn();
        drawing.drawHealthBar = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.getScaledSize = vi.fn(s => s);
        bools = new Set();
        settingsSync.getBool.mockImplementation(key => bools.has(key));
        settingsSync.getJSON.mockImplementation(key => key === matrix ? {e4: Array(8).fill(true)} : null);
        mobsHandler = new MobsHandler();
    });

    function draw(uniqueName) {
        mobsHandler.NewMobEvent(newMobParams(uniqueName));
        drawing.invalidate({measureText: () => ({width: 1})}, mobsHandler.getMobList());
    }

    test.each([
        ['T8_MOB_UNIQUE_TREASURE_ORE_MOUNTAIN_DEAD_LEVEL4_LOCKED', 'Ore', 'ore_8_4'],
        ['T7_MOB_UNIQUE_TREASURE_HIDE_STEPPE_LEVEL4_LOCKED', 'Hide', 'hide_7_4'],
    ])('@verified 2026-12-25: synthetic: %s draws with the static %s checkboxes only', (uniqueName, family, icon) => {
        matrix = `settingResourcesLiving${family}`;
        draw(uniqueName);
        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();

        matrix = `settingResourcesStatic${family}`;
        draw(uniqueName);
        expect(drawing.DrawCustomImage.mock.calls.map(c => c.slice(3))).toEqual([[icon, 'Resources', 26]]);
    });

    test.each([
        ['T8_MOB_UNIQUE_TREASURE_ORE_MOUNTAIN_DEAD_LEVEL4_LOCKED', 1],
        ['T7_MOB_TREASURE_RHINO', 1],
        ['T7_MOB_HIDE_STEPPE_RHINO', 0],
        ['T8_MOB_UNDEAD_CHEST', 0],
    ])('@verified 2026-12-25: synthetic: %s draws %d halo under its icon', (uniqueName, halos) => {
        settingsSync.getJSON.mockReturnValue({e0: Array(8).fill(true), e4: Array(8).fill(true)});
        bools.add('settingChestsHiddenTreasures');
        draw(uniqueName);

        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(1);
        expect(drawing.drawHalo).toHaveBeenCalledTimes(halos);
        if (halos) expect(drawing.drawHalo.mock.invocationCallOrder[0]).toBeLessThan(drawing.DrawCustomImage.mock.invocationCallOrder[0]);
    });
});
