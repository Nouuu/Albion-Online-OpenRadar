// synthetic: unit tests on DrawingUtils helpers (size scaling, image rendering, badge primitives).

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {registryDefault} from './SettingsRegistry.js';

vi.mock('./SettingsSync.js', () => ({
    default: {
        getFloat: vi.fn(() => null),
        getNumber: vi.fn(() => 500),
        getBool: vi.fn(() => false),
        getJSON: vi.fn(() => null),
    },
}));

vi.mock('./ImageCache.js', () => ({
    default: {
        GetPreloadedImage: vi.fn(),
        preloadImageAndAddToList: vi.fn(() => Promise.resolve()),
    },
}));

const {DrawingUtils} = await import('./DrawingUtils.js');
const {SettingsSync: RealSettingsSync} = await vi.importActual('./SettingsSync.js');
const settingsSync = (await import('./SettingsSync.js')).default;
const imageCache = (await import('./ImageCache.js')).default;

describe('DrawingUtils marker scaling helpers', () => {
    let utils;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        utils = new DrawingUtils();
        utils.getZoomLevel = vi.fn(() => 1.0);
        utils.getCanvasScale = vi.fn(() => 1.0);
    });

    function readThroughRealSync(stored) {
        localStorage.clear();
        if (stored !== undefined) localStorage.setItem('settingRadarIconSize', stored);
        const real = new RealSettingsSync();
        settingsSync.getFloat.mockImplementation(key => real.getFloat(key));
        return real;
    }

    // @verified 2026-09-24: an unset settingRadarIconSize reads the registry default 1.
    test('getIconSizeMultiplier returns the registry default when settingRadarIconSize is unset', () => {
        const real = readThroughRealSync();
        expect(utils.getIconSizeMultiplier()).toBe(1);
        real.destroy();
    });

    // @verified 2026-05-01: returns the configured value when settingRadarIconSize is set.
    test('getIconSizeMultiplier returns configured value', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 1.5 : null);
        expect(utils.getIconSizeMultiplier()).toBe(1.5);
    });

    // @verified 2026-09-24: a stored 0 clamps to the registry minimum 0.5, a non-numeric value reads the default 1.
    test('getIconSizeMultiplier reads 0 as the registry minimum and junk as the default', () => {
        const zero = readThroughRealSync('0');
        expect(utils.getIconSizeMultiplier()).toBe(0.5);
        zero.destroy();
        const junk = readThroughRealSync('abc');
        expect(utils.getIconSizeMultiplier()).toBe(1);
        junk.destroy();
    });

    // @verified 2026-05-01: getMarkerSize composes getScaledSize with the icon multiplier.
    test('getMarkerSize equals base * iconSize * zoom * canvasScale', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 2.0 : null);
        utils.getZoomLevel = vi.fn(() => 1.5);
        utils.getCanvasScale = vi.fn(() => 0.8);
        expect(utils.getMarkerSize(40)).toBeCloseTo(40 * 2.0 * 1.5 * 0.8);
    });

    // @verified 2026-05-01: with default multiplier and unit zoom/scale, getMarkerSize returns base.
    test('getMarkerSize returns base when all factors are 1', () => {
        settingsSync.getFloat.mockReturnValue(registryDefault('settingRadarIconSize'));
        expect(utils.getMarkerSize(40)).toBe(40);
        expect(utils.getMarkerSize(7)).toBe(7);
    });

    test('@verified 2026-12-25: getScaledSize follows the icon size too, so labels grow with their icon', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 2.0 : null);
        utils.getZoomLevel = vi.fn(() => 1.5);
        utils.getCanvasScale = vi.fn(() => 0.8);
        expect(utils.getScaledSize(40)).toBeCloseTo(40 * 2 * 1.5 * 0.8);
    });
});

describe('DrawingUtils.DrawCustomImage uses marker scaling', () => {
    let utils;
    let ctx;
    let preloadedImage;

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        utils = new DrawingUtils();
        utils.getZoomLevel = vi.fn(() => 1.0);
        utils.getCanvasScale = vi.fn(() => 1.0);
        utils.drawFilledCircle = vi.fn();
        ctx = {drawImage: vi.fn()};
        preloadedImage = {width: 1, height: 1};
    });

    // @verified 2026-05-01: with a preloaded image, ctx.drawImage uses getMarkerSize-derived size.
    test('drawImage size equals getMarkerSize(size) when iconSize=1.0', () => {
        settingsSync.getFloat.mockReturnValue(registryDefault('settingRadarIconSize'));
        imageCache.GetPreloadedImage.mockReturnValue(preloadedImage);
        utils.DrawCustomImage(ctx, 100, 100, 'fiber_5_2', 'Resources', 40);
        expect(ctx.drawImage).toHaveBeenCalledWith(preloadedImage, 100 - 20, 100 - 20, 40, 40);
    });

    // @verified 2026-05-01: iconSize=2.0 doubles the rendered image size, not the overlay size.
    test('drawImage size scales with iconSize multiplier', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 2.0 : null);
        imageCache.GetPreloadedImage.mockReturnValue(preloadedImage);
        utils.DrawCustomImage(ctx, 100, 100, 'fiber_5_2', 'Resources', 40);
        expect(ctx.drawImage).toHaveBeenCalledWith(preloadedImage, 100 - 40, 100 - 40, 80, 80);
    });

    test('@verified 2026-12-25: an image that is not square keeps its proportions', () => {
        settingsSync.getFloat.mockReturnValue(1);
        const wide = {width: 100, height: 50};
        imageCache.GetPreloadedImage.mockReturnValue(wide);
        utils.DrawCustomImage(ctx, 100, 100, 'fish', 'Resources', 40);
        expect(ctx.drawImage).toHaveBeenCalledWith(wide, 80, 90, 40, 20);
    });

    // @verified 2026-05-01: when the image is missing (null), the loading-fallback circle uses getMarkerSize too.
    test('loading-fallback circle uses getMarkerSize(10) and the royal blue color', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 1.5 : null);
        imageCache.GetPreloadedImage.mockReturnValue(null);
        utils.DrawCustomImage(ctx, 100, 100, 'fiber_5_2', 'Resources', 40);
        expect(utils.drawFilledCircle).toHaveBeenCalledWith(ctx, 100, 100, 15, '#4169E1');
        expect(ctx.drawImage).not.toHaveBeenCalled();
    });

    // @verified 2026-05-01: undefined imageName is a no-op (existing contract).
    test('DrawCustomImage is a no-op when imageName is undefined', () => {
        utils.DrawCustomImage(ctx, 100, 100, undefined, 'Resources', 40);
        expect(ctx.drawImage).not.toHaveBeenCalled();
        expect(utils.drawFilledCircle).not.toHaveBeenCalled();
    });
});

describe('DrawingUtils.getResourceCategory', () => {
    let utils;

    beforeEach(() => {
        utils = new DrawingUtils();
    });

    // @verified 2026-05-01: substring matching covers all 5 resource families.
    test.each([
        ['Fiber', 'Fiber'],
        ['fiber_5_2', 'Fiber'],
        ['Hide', 'Hide'],
        ['hide_4_0', 'Hide'],
        ['Wood', 'Wood'],
        ['Log', 'Wood'],
        ['Logs', 'Wood'],
        ['log_6_3', 'Wood'],
        ['Ore', 'Ore'],
        ['ore_7_2', 'Ore'],
        ['Rock', 'Rock'],
        ['rock_3_1', 'Rock'],
    ])('getResourceCategory(%j) returns %j', (input, expected) => {
        expect(utils.getResourceCategory(input)).toBe(expected);
    });

    // @verified 2026-05-01: unknown names return null so call sites can fall back.
    test('returns null for unknown names', () => {
        expect(utils.getResourceCategory('mystery')).toBeNull();
        expect(utils.getResourceCategory('')).toBeNull();
        expect(utils.getResourceCategory(null)).toBeNull();
        expect(utils.getResourceCategory(undefined)).toBeNull();
        expect(utils.getResourceCategory(42)).toBeNull();
    });
});

describe('DrawingUtils.getResourceCategoryColor', () => {
    let utils;

    beforeEach(() => {
        utils = new DrawingUtils();
    });

    // @verified 2026-05-01: color mapping per spec (Fiber green, Hide tan, Wood brown, Ore blue, Rock purple).
    test.each([
        ['Fiber', '#4CAF50'],
        ['Hide', '#A1887F'],
        ['Wood', '#8D6E63'],
        ['Ore', '#42A5F5'],
        ['Rock', '#9C27B0'],
    ])('getResourceCategoryColor(%j) returns %j', (category, expected) => {
        expect(utils.getResourceCategoryColor(category)).toBe(expected);
    });

    // @verified 2026-05-01: unknown category returns null so call sites can fall back to default color.
    test('returns null for unknown category', () => {
        expect(utils.getResourceCategoryColor('Mystery')).toBeNull();
        expect(utils.getResourceCategoryColor(null)).toBeNull();
    });
});

describe('DrawingUtils icon-anchored overlays shift with iconSize', () => {
    let utils;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        utils = new DrawingUtils();
        utils.getZoomLevel = vi.fn(() => 1.0);
        utils.getCanvasScale = vi.fn(() => 1.0);
        ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            beginPath: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            quadraticCurveTo: vi.fn(),
            closePath: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(),
            fillRect: vi.fn(),
            strokeRect: vi.fn(),
            fillText: vi.fn(),
            createLinearGradient: vi.fn(() => ({addColorStop: vi.fn()})),
            measureText: vi.fn(() => ({width: 12})),
            font: '',
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 0,
            shadowColor: '',
            shadowBlur: 0,
            textAlign: '',
            textBaseline: '',
        };
    });

    // @verified 2026-05-01: healthbar y-anchor scales with iconSize so it does not overlap the larger icon.
    test('drawHealthBar barY shifts with iconSize multiplier', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 2.0 : null);
        utils.drawHealthBar(ctx, 100, 100, 50, 100, 60, 10);

        // First fillRect call is the bar background at y + getMarkerSize(16) = 100 + 32 = 132
        expect(ctx.fillRect).toHaveBeenCalled();
        const firstCall = ctx.fillRect.mock.calls[0];
        expect(firstCall[1]).toBe(132);
    });

    // @verified 2026-05-01: count badge anchor offsets scale with iconSize so it sits next to the larger icon.
    test('drawResourceCountBadge offsets scale with iconSize multiplier', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 2.0 : null);
        utils.drawResourceCountBadge(ctx, 100, 100, 5, 'bottom-right');

        // The rounded-rect path starts at moveTo(rectX + radius, rectY) where rectX = x + offset8 = 100 + 16 = 116
        expect(ctx.moveTo).toHaveBeenCalled();
        const firstMove = ctx.moveTo.mock.calls[0];
        // rectX = 116 (was 108 with getScaledSize), so first moveTo x is 116 + radius
        expect(firstMove[0]).toBeGreaterThan(115);
    });
});

describe('DrawingUtils.drawResourceBadge', () => {
    let utils;
    let ctx;

    beforeEach(() => {
        vi.clearAllMocks();
        utils = new DrawingUtils();
        utils.getZoomLevel = vi.fn(() => 1.0);
        utils.getCanvasScale = vi.fn(() => 1.0);
        settingsSync.getFloat.mockReturnValue(registryDefault('settingRadarIconSize'));
        ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            fillRect: vi.fn(),
            strokeRect: vi.fn(),
            fillText: vi.fn(),
            measureText: vi.fn(() => ({width: 12})),
            font: '',
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 0,
            shadowColor: '',
            shadowBlur: 0,
            textAlign: '',
            textBaseline: '',
        };
    });

    // @verified 2026-05-01: standard static badge fills the body and renders T<tier> text only.
    test('static Fiber T6 e0 fills body and draws T6 text only', () => {
        utils.drawResourceBadge(ctx, 100, 100, 40, 'Fiber', 6, 0, false);

        expect(ctx.fillRect).toHaveBeenCalledWith(80, 80, 40, 40);
        expect(ctx.fillText).toHaveBeenCalledTimes(1);
        expect(ctx.fillText.mock.calls[0][0]).toBe('T6');
        expect(ctx.strokeRect).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-05-01: enchanted badge appends a +<enchant> suffix as a second text call.
    test('enchanted Fiber T6 e2 draws both T6 and +2 text', () => {
        utils.drawResourceBadge(ctx, 100, 100, 40, 'Fiber', 6, 2, false);

        expect(ctx.fillText).toHaveBeenCalledTimes(2);
        const texts = ctx.fillText.mock.calls.map(c => c[0]);
        expect(texts).toContain('T6');
        expect(texts).toContain('+2');
    });

    // @verified 2026-05-01: living variants draw an extra gold border on top of the standard one.
    test('living variant adds an extra gold strokeRect on top of the standard border', () => {
        utils.drawResourceBadge(ctx, 100, 100, 40, 'Fiber', 6, 0, true);

        expect(ctx.strokeRect).toHaveBeenCalledTimes(2);
    });

    // @verified 2026-05-01: badge size obeys getMarkerSize so the icon-size slider scales it.
    test('badge size respects getMarkerSize (iconSize multiplier)', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 1.5 : null);
        utils.drawResourceBadge(ctx, 100, 100, 40, 'Fiber', 6, 0, false);

        expect(ctx.fillRect).toHaveBeenCalledWith(70, 70, 60, 60);
    });
});


describe('DrawingUtils.drawHalo', () => {
    test('@verified 2026-12-25: paints one gold disc that fades out past the icon, scaled like the markers', () => {
        settingsSync.getFloat.mockImplementation(key => key === 'settingRadarIconSize' ? 2 : 1);
        const stops = [];
        const calls = [];
        const ctx = {
            createRadialGradient: (...args) => { calls.push(['gradient', ...args]); return {addColorStop: (at, color) => stops.push([at, color])}; },
            beginPath: () => {}, arc: (x, y, r) => calls.push(['arc', x, y, r]), fill: () => calls.push(['fill']),
        };

        new DrawingUtils().drawHalo(ctx, 10, 20, 32);

        expect(calls.map(c => c[0])).toEqual(['gradient', 'arc', 'fill']);
        expect(calls[1]).toEqual(['arc', 10, 20, 48]);
        expect(stops.at(0)[1]).toMatch(/^rgba\(255, 217, 90, /);
        expect(stops.at(-1)).toEqual([1, 'rgba(255, 217, 90, 0)']);
    });
});

describe('DrawingUtils cluster ring errors', () => {
    test('a failed cluster ring draw logs under HARVESTABLES', () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        const utils = new DrawingUtils();
        utils.transformPoint = () => { throw new Error('boom'); };
        utils.drawClusterRingsFromCluster({}, {count: 2, resources: [{hX: 1, hY: 1}, {hX: 2, hY: 2}]});
        expect(window.logger.error).toHaveBeenCalledWith('HARVESTABLES', 'cluster_draw_failed', expect.any(Error));
    });
});
