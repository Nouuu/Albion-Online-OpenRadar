// pcap-derived: wisp cage spawns dispatched through handler.newCageEvent

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRecordingContext} from '../__fixtures__/recordingContext.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getFloat: vi.fn(() => 1),
        getNumber: vi.fn(() => 500),
    },
}));
vi.mock('../utils/ImageCache.js', () => ({
    default: {
        GetPreloadedImage: vi.fn(src => ({src})),
        preloadImageAndAddToList: vi.fn(),
    },
}));

const {WispCageHandler} = await import('../handlers/WispCageHandler.js');
const {WispCageDrawing} = await import('./WispCageDrawing.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

function drawnSrcs(ctx) {
    return ctx.calls.filter(c => c[0] === 'drawImage').map(c => c[1].src);
}

describe('WispCageDrawing', () => {
    let handler;
    let drawing;
    let ctx;

    beforeEach(async () => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(false);
        settingsSync.getFloat.mockReturnValue(1);
        settingsSync.getNumber.mockReturnValue(500);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};

        handler = new WispCageHandler();
        drawing = new WispCageDrawing();
        installRecordingContext();
        ctx = document.createElement('canvas').getContext('2d');

        const fx = await loadFixture('wispcage', 'spawn');
        for (const msg of fx.messages) {
            handler.newCageEvent(normalizeParams(msg.parameters));
        }
    });

    test('pcap-derived: settingMistsWispCages=false still adds the closed cage 1270, the open cages 1360 and 1298 are skipped', () => {
        expect(handler.cages.map(c => c.id)).toEqual([1270]);
    });

    test('synthetic: cageOpenedEvent removes cage 1270 while the filter is off', () => {
        handler.cageOpenedEvent({0: 1270});

        expect(handler.cages).toHaveLength(0);
    });

    test('pcap-derived: filter off draws nothing, filter on draws exactly the closed cage 1270', () => {
        drawing.draw(ctx, handler.cages);
        expect(drawnSrcs(ctx)).toHaveLength(0);

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, handler.cages);

        expect(drawnSrcs(ctx)).toHaveLength(1);
    });

    test.each([
        ['spawn', '/images/Resources/cage_mor.webp'],
        ['undead', '/images/Resources/cage_und.webp'],
        ['heretics', '/images/Resources/cage_her.webp'],
    ])('@verified 2026-12-26: pcap-derived: the closed cage of %s draws %s', async (scenario, src) => {
        settingsSync.getBool.mockReturnValue(true);
        handler.Clear();
        const fx = await loadFixture('wispcage', scenario);
        for (const msg of fx.messages) handler.newCageEvent(normalizeParams(msg.parameters));

        drawing.draw(ctx, handler.cages);

        expect(drawnSrcs(ctx)).toEqual([src]);
    });

    test.each([undefined, 'SHARED_FILL_CAGE_WISP_KEEPER_A', 'CAGE'])('@verified 2026-12-26: synthetic: a cage named %s draws the plain cage', name => {
        settingsSync.getBool.mockReturnValue(true);
        handler.Clear();
        handler.newCageEvent({0: 1, 2: [0, 0], 4: name, 5: 1});

        drawing.draw(ctx, handler.cages);

        expect(drawnSrcs(ctx)).toEqual(['/images/Resources/cage.webp']);
    });
});
