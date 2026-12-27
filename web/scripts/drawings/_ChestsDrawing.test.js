// synthetic: chest entities constructed to cover each rarity gate in ChestsDrawing.
// pcap-derived: chest spawns from captures, run through the real handler

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getFloat: vi.fn(() => null),
    },
}));

const {ChestsDrawing} = await import('./ChestsDrawing.js');
const {ChestsHandler} = await import('../handlers/ChestsHandler.js');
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

    const TOGGLES = {0: 'settingChestsGreen', 1: 'settingChestsBlue', 2: 'settingChestsPurple', 3: 'settingChestsPurple', 4: 'settingChestsYellow'};
    const ICONS = {0: 'green', 1: 'blue', 2: 'rare', 3: 'rare', 4: 'legendary'};

    for (const rarity of [0, 1, 2, 3, 4]) {
        test(`@verified 2026-12-04: rarity ${rarity} draws ${ICONS[rarity]} when ${TOGGLES[rarity]} is on`, () => {
            settingsSync.getBool.mockImplementation(key => key === TOGGLES[rarity]);

            drawing.invalidate(ctx, [{hX: 10, hY: 20, chestName: 'ANY_NAME', rarity, secondState: 4}]);

            expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, ICONS[rarity], 'Resources', 26);
        });

        test(`@verified 2026-12-04: rarity ${rarity} draws nothing when ${TOGGLES[rarity]} is off`, () => {
            settingsSync.getBool.mockImplementation(key => key !== TOGGLES[rarity]);

            drawing.invalidate(ctx, [{hX: 10, hY: 20, chestName: 'ANY_NAME', rarity, secondState: 4}]);

            expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
        });
    }

    for (const toggle of new Set(Object.values(TOGGLES))) {
        test(`@verified 2026-12-04: hidden rarity draws the unknown icon when only ${toggle} is on`, () => {
            settingsSync.getBool.mockImplementation(key => key === toggle);

            drawing.invalidate(ctx, [{hX: 1, hY: 2, chestName: 'MISTS_GREEN_01', rarity: -1, secondState: 4}]);

            expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 1, 2, 'unknown', 'Resources', 26);
        });
    }

    test('@verified 2026-12-04: hidden rarity draws nothing when all chest toggles are off', () => {
        settingsSync.getBool.mockImplementation(() => false);

        drawing.invalidate(ctx, [{hX: 1, hY: 2, chestName: 'X', rarity: -1, secondState: 4}]);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    test('@verified 2026-12-26: an out-of-range rarity clamps to legendary', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsYellow');

        drawing.invalidate(ctx, [{hX: 1, hY: 2, chestName: 'X', rarity: 7, secondState: 4}]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 1, 2, 'legendary', 'Resources', 26);
    });

    test('@verified 2026-12-04: an emptied chest (second state 8) draws nothing', () => {
        settingsSync.getBool.mockImplementation(() => true);

        drawing.invalidate(ctx, [{hX: 1, hY: 2, chestName: 'X', rarity: 1, secondState: 8}]);

        expect(drawing.DrawCustomImage).not.toHaveBeenCalled();
    });

    // @verified 2026-12-16: chest with stored rarity 0 (Common) renders green asset via settingChestsGreen.
    test('rarity 0 renders green asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsGreen');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 0};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'green', 'Resources', 26);
    });

    // @verified 2026-12-16: chest with stored rarity 1 (Uncommon) renders blue asset via settingChestsBlue.
    test('rarity 1 renders blue asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsBlue');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 1};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'blue', 'Resources', 26);
    });

    // @verified 2026-12-16: chest with stored rarity 2 (Rare) renders rare asset via settingChestsPurple.
    test('rarity 2 renders rare asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsPurple');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 2};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'rare', 'Resources', 26);
    });

    // @verified 2026-12-16: chest with stored rarity 3 (Epic) renders rare asset via settingChestsPurple.
    test('rarity 3 renders rare asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsPurple');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 3};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'rare', 'Resources', 26);
    });

    // @verified 2026-12-16: chest with stored rarity 4 (Legendary) renders legendary asset via settingChestsYellow.
    test('rarity 4 renders legendary asset', () => {
        settingsSync.getBool.mockImplementation(key => key === 'settingChestsYellow');
        const chest = {hX: 10, hY: 20, chestName: 'KEEPER_DYNAMIC_CAMP_PERSONAL_SMALL_LC', rarity: 4};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 10, 20, 'legendary', 'Resources', 26);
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

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 5, 5, 'green', 'Resources', 26);
    });

    // @verified 2026-12-16: stored rarity takes precedence over a mismatching chest name.
    test('stored rarity takes precedence over chest name', () => {
        settingsSync.getBool.mockImplementation(() => true);
        const chest = {hX: 1, hY: 2, chestName: 'SWAMP_RED_LOOTCHEST_GREEN_01', rarity: 4};

        drawing.invalidate(ctx, [chest]);

        expect(drawing.DrawCustomImage).toHaveBeenCalledWith(ctx, 1, 2, 'legendary', 'Resources', 26);
        expect(drawing.DrawCustomImage).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-04-23: interpolate delegates to interpolateEntity per chest.
    test('interpolate delegates to interpolateEntity per chest', () => {
        const chests = [{id: 1}, {id: 2}];

        drawing.interpolate(chests, 0, 0, 0.5);

        expect(drawing.interpolateEntity).toHaveBeenCalledTimes(2);
    });

    async function drawFixture(scenario) {
        settingsSync.getBool.mockImplementation(() => true);
        const handler = new ChestsHandler();
        const fx = await loadFixture('chests', scenario);
        for (const msg of fx.messages) {
            const p = normalizeParams(msg.parameters);
            if (p[252] === 393) handler.updateChestEvent(p);
            else handler.addChestEvent(p);
        }
        drawing.invalidate(ctx, handler.chestsList);
        return drawing.DrawCustomImage.mock.calls.map(c => c[3]);
    }

    test('@verified 2026-12-04: states fixture draws four unknown chests and one blue, and skips the emptied chest', async () => {
        const icons = await drawFixture('states');

        expect(icons.filter(i => i === 'unknown')).toHaveLength(4);
        expect(icons.filter(i => i === 'blue')).toHaveLength(1);
        expect(icons).toHaveLength(5);
    });

    test('@verified 2026-12-04: locked fixture draws four unknown chests and no green, Mists name included', async () => {
        const icons = await drawFixture('locked');

        expect(icons).toEqual(['unknown', 'unknown', 'unknown', 'unknown']);
    });

    test('@verified 2026-12-25: update fixture: the emptied rare chest leaves the radar, the unlocked one takes the colour of its rarity', async () => {
        expect(await drawFixture('update')).toEqual(['green']);
    });
});
