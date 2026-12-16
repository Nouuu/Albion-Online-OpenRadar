// synthetic: chest entities constructed to cover each rarity gate in ChestsDrawing.

import {describe, test, expect, beforeEach, vi} from 'vitest';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getFloat: vi.fn(() => null),
    },
}));

const {ChestsDrawing} = await import('./ChestsDrawing.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

describe('ChestsDrawing', () => {
    let drawing;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        drawing = new ChestsDrawing();
        drawing.DrawCustomImage = vi.fn();
        drawing.transformPoint = vi.fn((x, y) => ({x, y}));
        drawing.interpolateEntity = vi.fn();
        ctx = {};
    });

    // @verified 2026-04-23: setting key is settingChestsGreen.
    test('settingChestsGreen=true with standard chestName renders green asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsGreen');
        const chest = {hX: 10, hY: 20, chestName: 'TREASURE_STANDARD_01'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'green', 'Resources', 35);
    });

    // @verified 2026-04-23: setting key is settingChestsBlue.
    test('settingChestsBlue=true with uncommon chestName renders blue asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsBlue');
        const chest = {hX: 10, hY: 20, chestName: 'TREASURE_UNCOMMON_02'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'blue', 'Resources', 35);
    });

    // @verified 2026-04-23: setting key is settingChestsPurple.
    test('settingChestsPurple=true with rare chestName renders rare asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsPurple');
        const chest = {hX: 10, hY: 20, chestName: 'TREASURE_RARE_03'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'rare', 'Resources', 35);
    });

    // @verified 2026-04-23: setting key is settingChestsYellow.
    test('settingChestsYellow=true with legendary chestName renders legendary asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsYellow');
        const chest = {hX: 10, hY: 20, chestName: 'TREASURE_LEGENDARY_04'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'legendary', 'Resources', 35);
    });

    // @verified 2026-04-23: color-named suffix (green/blue/rare/legendary keywords) also triggers the corresponding branch.
    test('chestName with color keyword triggers matching rarity branch', () => {
        settingsSync.getBool.mockImplementation(() => true);
        const chest = {hX: 5, hY: 5, chestName: 'SWAMP_RED_LOOTCHEST_GREEN_01'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 5, 5, 'green', 'Resources', 35);
    });

    // @verified 2026-04-23: all settings off skip every chest entirely.
    test('all settings off skips every chest', () => {
        settingsSync.getBool.mockImplementation(() => false);
        const chest = {hX: 10, hY: 20, chestName: 'TREASURE_STANDARD_01'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-12-16: chest with stored rarity 0 (Common) renders green asset via settingChestsGreen.
    test('rarity 0 renders green asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsGreen');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 0};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'green', 'Resources', 35);
    });

    // @verified 2026-12-16: chest with stored rarity 1 (Uncommon) renders blue asset via settingChestsBlue.
    test('rarity 1 renders blue asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsBlue');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 1};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'blue', 'Resources', 35);
    });

    // @verified 2026-12-16: chest with stored rarity 2 (Rare) renders rare asset via settingChestsPurple.
    test('rarity 2 renders rare asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsPurple');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 2};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'rare', 'Resources', 35);
    });

    // @verified 2026-12-16: chest with stored rarity 3 (Epic) renders rare asset via settingChestsPurple.
    test('rarity 3 renders rare asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsPurple');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 3};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'rare', 'Resources', 35);
    });

    // @verified 2026-12-16: chest with stored rarity 4 (Legendary) renders legendary asset via settingChestsYellow.
    test('rarity 4 renders legendary asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsYellow');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 4};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'legendary', 'Resources', 35);
    });

    // @verified 2026-12-16: rarity gate off skips the chest even when rarity is stored.
    test('stored rarity with its setting off skips the chest', () => {
        settingsSync.getBool.mockImplementation(() => false);
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 2};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-12-16: chest without rarity falls back to name-based detection.
    test('no rarity falls back to chest name detection', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsGreen');
        const chest = {hX: 5, hY: 5, chestName: 'SWAMP_RED_LOOTCHEST_GREEN_01'};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 5, 5, 'green', 'Resources', 35);
    });

    // @verified 2026-12-16: stored rarity takes precedence over a mismatching chest name.
    test('stored rarity takes precedence over chest name', () => {
        settingsSync.getBool.mockImplementation(() => true);
        const chest = {hX: 1, hY: 2, chestName: 'SWAMP_RED_LOOTCHEST_GREEN_01', rarity: 4};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 1, 2, 'legendary', 'Resources', 35);
        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-04-23: interpolate delegates to interpolateEntity per chest.
    test('interpolate delegates to interpolateEntity per chest', () => {
        const chests = [{id: 1}, {id: 2}];

        drawing.interpolate(chests, 0, 0, 0.5);

        expect(drawing.interpolateEntity).toHaveBeenCalledTimes(2);
    });
});
