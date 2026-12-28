import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
import {loadCast, playUntil, receive, routeFishingMessages} from '../__fixtures__/fishingCast.js';
import {defaultZonesDatabase as zonesDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {getBool: vi.fn(), get: vi.fn(), getFloat: vi.fn(), getNumber: vi.fn()},
}));

const {FishingDrawing} = await import('./FishingDrawing.js');
const {FishingHandler, FLOAT_STATES} = await import('../handlers/FishingHandler.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

const {WAITING, BITING, HOOKED, CAUGHT, ESCAPED} = FLOAT_STATES;
const RARE = '#D8A0FF';
const WHITE = '#ffffff';
const T5_SWAMP = '0220';
const T8_SWAMP = '0353';
const T5_FISH = [
    'fish_3', 'fish_4', 'fish_5',
    'fish_rare_swamp_3', 'fish_rare_forest_3', 'fish_rare_steppe_3', 'fish_rare_swamp_5', 'fish_rare_forest_5', 'fish_rare_steppe_5',
];
const MIST = '@MISTS@1';

describe('own cast on the radar', () => {
    let handler;
    let settings;
    let texts;
    let pictures;
    let frames;
    let fonts;
    let ctx;

    beforeEach(() => {
        vi.useFakeTimers({now: 10000});
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        window.currentMapId = T5_SWAMP;
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        settings = {
            settingResourcesFishingOdds: true, settingResourcesFishingBiteWaves: true, settingResourcesFishingBiteSound: false,
            settingRadarZoom: 1, settingRadarIconSize: 1, settingRadarSize: 500,
        };
        for (const read of ['getBool', 'getFloat', 'getNumber']) settingsSync[read].mockImplementation(key => settings[key]);
        handler = new FishingHandler();
        routeFishingMessages(handler);
    });

    afterEach(() => {
        zonesDatabase.clearAllMistOverrides();
        window.currentMapId = undefined;
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    const castUntil = async (scenario, state) => playUntil(handler, await loadCast(scenario), state);

    async function hook(scenario) {
        const messages = await loadCast(scenario);
        messages.slice(0, messages.findIndex(({parameters}) => parameters[252] === 361) + 1).forEach(receive);
    }

    function show(size = 500) {
        const drawing = new FishingDrawing();
        [texts, pictures, frames, fonts] = [[], [], [], []];
        settings.settingRadarSize = size;
        ctx = createRecordingContext({width: size, height: size});
        ctx.fillText = text => {
            texts.push([text, ctx.fillStyle]);
            fonts.push(Number(ctx.font.match(/([\d.]+)px/)[1]));
        };
        ctx.strokeRect = (...box) => frames.push([ctx.strokeStyle, ...box]);
        vi.spyOn(drawing, 'DrawCustomImage').mockImplementation((_, x, y, name, folder, base) =>
            pictures.push({name, folder, x, y, size: drawing.getScaledSize(base)}));
        drawing.drawOwnCast(ctx, handler.ownFloat);
    }

    const names = () => pictures.map(({name}) => name);
    const drawn = name => ctx.calls.filter(([call]) => call === name);

    test('@verified 2026-12-27: pcap-derived: while the float waits, the band gives the time, the pool and what can bite', async () => {
        await castUntil('win-t5-rare', WAITING);
        vi.advanceTimersByTime(3200);

        show();

        expect(texts).toEqual([
            ['WAITING 3.2 s', '#cbd5e1'], ['Shoal', '#94a3b8'],
            ['27%', WHITE], ['27%', WHITE], ['27%', WHITE],
            ['7.5%', RARE], ['5%', RARE], ['2.5%', RARE], ['2.5%', RARE], ['1.7%', RARE], ['0.8%', RARE],
        ]);
        expect(names()).toEqual(T5_FISH);
        expect(drawn('stroke')).toEqual([]);
    });

    test('@verified 2026-12-27: pcap-derived: at the bite, the band counts the 3 seconds down and water rises', async () => {
        await castUntil('win-t5-rare', BITING);
        vi.advanceTimersByTime(1200);

        show();

        expect(texts.slice(0, 2)).toEqual([['BITE!', '#22d3ee'], ['1.8 s', '#22d3ee']]);
        expect(names()).toEqual(T5_FISH);
        const [, x, y, width, height] = drawn('fillRect').at(-1);
        expect([x, y, width, height]).toEqual([10, 366, expect.closeTo(480 * 0.6), 3]);
        expect(drawn('stroke')).toHaveLength(3);
        expect(ctx.calls.findIndex(([call]) => call === 'fillRect')).toBeGreaterThan(ctx.calls.findLastIndex(([call]) => call === 'stroke'));
    });

    test('@verified 2026-12-27: pcap-derived: the countdown stops at zero until the server answers', async () => {
        await castUntil('win-t5-rare', BITING);
        vi.advanceTimersByTime(3050);

        show();

        expect(texts[1][0]).toBe('0.0 s');
        expect(drawn('fillRect').at(-1)[3]).toBe(0);
    });

    test('@verified 2026-12-27: pcap-derived: a common fish on the hook', async () => {
        await hook('win-t3');

        show();

        expect(texts).toEqual([['COMMON', '#cbd5e1'], ['Shoal', '#94a3b8'], ['50%', WHITE], ['50%', WHITE]]);
        expect(names()).toEqual(['fish_3', 'fish_4']);
    });

    test('@verified 2026-12-27: pcap-derived: a rare fish on the hook is framed in the color of the rares', async () => {
        await hook('win-t5-rare');

        show();

        expect(texts).toEqual([['RARE', RARE], ['Shoal', '#94a3b8'], ['50%', RARE], ['33%', RARE], ['17%', RARE]]);
        expect(names()).toEqual(['fish_rare_swamp_5', 'fish_rare_forest_5', 'fish_rare_steppe_5']);
        expect(frames).toEqual([[RARE, 10, 402, 480, 88]]);
    });

    test('@verified 2026-12-27: pcap-derived: a rare of the Mists is the Avalonian one', async () => {
        window.currentMapId = MIST;
        zonesDatabase.setMistTier(MIST, 5);
        await hook('win-t5-rare');

        show();

        expect(texts.slice(2)).toEqual([['100%', RARE]]);
        expect(names()).toEqual(['fish_rare_avalon_5']);
    });

    test('@verified 2026-12-27: pcap-derived: a fishing chest gives no fish, so the band is one line', async () => {
        await castUntil('win-chest', WAITING);
        show();
        expect(texts.map(([text]) => text)).toEqual(['WAITING 0.0 s', 'Chest']);
        expect(frames).toEqual([['#cbd5e1', 10, 462, 480, 28]]);

        await hook('win-chest');
        show();
        expect(texts.map(([text]) => text)).toEqual(['CHEST', 'Chest']);
        expect(pictures).toEqual([]);
    });

    test('@verified 2026-12-27: pcap-derived: a float outside every pool is in open water', async () => {
        await castUntil('cancelled', WAITING);

        show();

        expect(texts[1][0]).toBe('Open water');
        expect(names()).toEqual(T5_FISH);
    });

    test('@verified 2026-12-27: pcap-derived: in a Mist of unknown tier the band shows no fish', async () => {
        window.currentMapId = MIST;
        await castUntil('win-t5-rare', WAITING);

        show();

        expect(texts.map(([text]) => text)).toEqual(['WAITING 0.0 s', 'Shoal']);
    });

    test.each([
        ['win-t5-rare', 'RARE', RARE],
        ['win-t3', 'COMMON', '#cbd5e1'],
    ])('@verified 2026-12-27: pcap-derived: in a Mist of unknown tier, the hook still tells a rare from a common fish (%s: %s)', async (scenario, title, color) => {
        window.currentMapId = MIST;
        await hook(scenario);

        show();

        expect(texts).toEqual([[title, color], ['Shoal', '#94a3b8']]);
    });

    test('@verified 2026-12-27: pcap-derived: the fish is hooked, its family not received yet', async () => {
        await castUntil('win-t5-rare', HOOKED);

        show();

        expect(texts[0][0]).toBe('HOOKED');
        expect(names()).toEqual(T5_FISH);
    });

    test.each([
        ['OceanSwarm', 'Shoal', ['fish_sea_3', 'fish_sea_4', 'fish_sea_5', 'fish_rare_sea_3', 'fish_rare_sea_5']],
        ['OceanShark', 'Shark', []],
        ['Fish', 'Single fish', T5_FISH],
    ])('synthetic: the band on a %s', (type, pool, fish) => {
        handler.newFishEvent({0: 1, 1: [0, 0], 2: 1, 3: 0, 4: `FishingNode${type}`});
        handler.castLine({1: [0, 0]});
        handler.updateFloat({0: 2, 1: [0, 0], 4: WAITING});

        show();

        expect(texts[1][0]).toBe(pool);
        expect(names()).toEqual(fish);
    });

    test('synthetic: values never seen are neither common nor rare', () => {
        window.currentMapId = '0338';
        handler.castLine({1: [0, 0]});
        handler.updateFloat({0: 2, 1: [0, 0], 4: HOOKED});
        handler.hookFish({3: 9, 5: 9});

        show();

        expect(texts[0][0]).toBe('HOOKED');
        expect(texts.slice(2).map(([text]) => text)).toEqual(['95%', '2.7%', '1.8%', '0.9%']);
    });

    test.each([['win-t5', CAUGHT], ['lost', ESCAPED]])('@verified 2026-12-27: pcap-derived: the band goes away when the fight ends (%s)', async (scenario, state) => {
        await castUntil(scenario, state);

        show();

        expect([texts, pictures, frames, ctx.calls]).toEqual([[], [], [], []]);
    });

    test.each([
        ['settingResourcesFishingOdds', 0, 3],
        ['settingResourcesFishingBiteWaves', 11, 0],
    ])('@verified 2026-12-27: pcap-derived: %s off leaves the other one', async (off, textCount, waveCount) => {
        settings[off] = false;
        await castUntil('win-t5-rare', BITING);

        show();

        expect([texts.length, drawn('stroke').length]).toEqual([textCount, waveCount]);
    });

    test.each([300, 500, 1000, 1200])('@verified 2026-12-27: pcap-derived: at %i px the band and the waves keep their share of the radar', async size => {
        await castUntil('win-t5-rare', BITING);

        show(size);

        expect(drawn('scale')).toEqual([['scale', size / 500, size / 500], ['scale', size / 500, size / 500]]);
        expect(frames.map(([, ...box]) => box)).toEqual([[10, 342, 480, 148]]);
        expect(pictures.map(picture => picture.size)).toEqual(Array(9).fill(expect.closeTo(40)));
    });

    test.each([[300, 9], [1000, 24]])('@verified 2026-12-27: pcap-derived: at %i px the smallest text is %i px high', async (size, height) => {
        await castUntil('win-t5-rare', WAITING);

        show(size);

        expect(Math.min(...fonts) * size / 500).toBeCloseTo(height);
    });

    test.each([[0.3, 0.5], [2, 2]])('@verified 2026-12-27: pcap-derived: zoom %s and icon size %s do not change the band', async (zoom, iconSize) => {
        Object.assign(settings, {settingRadarZoom: zoom, settingRadarIconSize: iconSize});
        await castUntil('win-t5-rare', WAITING);

        show();

        expect(pictures.map(({size}) => size)).toEqual(Array(9).fill(expect.closeTo(40)));
        expect(pictures.map(({x}) => x)).toEqual([174, 250, 326, 60, 136, 212, 288, 364, 440]);
        expect(pictures.map(({y}) => y)).toEqual([...Array(3).fill(390), ...Array(6).fill(450)]);
    });

    test('@verified 2026-12-27: pcap-derived: the nine rares of a T8 zone fit in the band without touching', async () => {
        window.currentMapId = T8_SWAMP;
        await castUntil('win-t5-rare', WAITING);

        show();

        const rares = pictures.filter(({name}) => name.includes('rare'));
        const gaps = rares.slice(1).map(({x}, index) => x - rares[index].x);
        expect(rares).toHaveLength(9);
        expect(Math.min(...gaps)).toBeGreaterThan(40);
        expect(rares[0].x - 20).toBeGreaterThan(10);
        expect(rares.at(-1).x + 20).toBeLessThan(490);
    });

    test('synthetic: a zone without rares keeps one row', () => {
        window.currentMapId = '0004';
        handler.castLine({1: [0, 0]});
        handler.updateFloat({0: 2, 1: [0, 0], 4: WAITING});

        show();

        expect(names()).toEqual(['fish_1', 'fish_2']);
        expect(frames.map(([, ...box]) => box)).toEqual([[10, 402, 480, 88]]);
    });

    test.each([[false, true], [true, false]])('@verified 2026-12-27: pcap-derived: with reduced motion %s, the water moves: %s', async (reduced, moves) => {
        vi.spyOn(window, 'matchMedia').mockImplementation(query => ({matches: reduced && query === '(prefers-reduced-motion: reduce)'}));
        await castUntil('win-t5-rare', BITING);
        show();
        const before = drawn('lineTo');
        vi.advanceTimersByTime(500);

        show();

        expect(before).toHaveLength(6 * 359);
        expect(JSON.stringify(drawn('lineTo')) !== JSON.stringify(before)).toBe(moves);
    });

    test('@verified 2026-12-27: pcap-derived: the water stays along the edge, all the way round', async () => {
        await castUntil('win-t5-rare', BITING);

        show();

        const depths = [...drawn('moveTo'), ...drawn('lineTo')].map(([, x, y]) => Math.min(x, y, 500 - x, 500 - y));
        expect(Math.min(...depths)).toBeGreaterThan(0);
        expect(Math.max(...depths)).toBeLessThan(40);
        const sides = [([, x]) => x < 40, ([, x]) => x > 460, ([, , y]) => y < 40, ([, , y]) => y > 460];
        expect(sides.every(side => drawn('lineTo').filter(side).length > 6 * 60)).toBe(true);
    });
});
