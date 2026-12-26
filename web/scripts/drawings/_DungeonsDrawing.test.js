// pcap-derived fixture: web/scripts/__fixtures__/ws/dungeons/spawn.json, dispatched through EventRouter.onEvent
// synthetic: message 1 (T7_KEEPER) with Parameters[3] and Parameters[9] swapped, for the type/enchant matrix

import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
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

const {DungeonsHandler} = await import('../handlers/DungeonsHandler.js');
const {MistsDungeonHandler} = await import('../handlers/MistsDungeonHandler.js');
const {MobsHandler} = await import('../handlers/MobsHandler.js');
const {DungeonsDrawing} = await import('./DungeonsDrawing.js');
const {MistsDungeonDrawing} = await import('./MistsDungeonDrawing.js');
const {MistsWispDrawing} = await import('./MistsWispDrawing.js');
const EventRouter = await import('../core/EventRouter.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;

function drawnSrcs(ctx) {
    return ctx.calls.filter(c => c[0] === 'drawImage').map(c => c[1].src);
}

function newCtx() {
    installRecordingContext();
    return document.createElement('canvas').getContext('2d');
}

describe('DungeonsDrawing', () => {
    let dungeonsHandler;
    let mistsDungeonHandler;
    let drawing;
    let ctx;

    beforeEach(async () => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        settingsSync.getFloat.mockReturnValue(1);
        settingsSync.getNumber.mockReturnValue(500);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};

        dungeonsHandler = new DungeonsHandler();
        mistsDungeonHandler = {addPortal: vi.fn()};
        drawing = new DungeonsDrawing();
        ctx = newCtx();

        EventRouter.reset();
        EventRouter.init({
            handlers: {
                playersHandler: {}, mobsHandler: {}, harvestablesHandler: {}, chestsHandler: {},
                dungeonsHandler, fishingHandler: {}, wispCageHandler: {}, mistsDungeonHandler,
            },
            map: {id: -1, hX: 0, hY: 0, isBZ: false},
            radarRenderer: null,
        });

        const fx = await loadFixture('dungeons', 'spawn');
        for (const msg of fx.messages) {
            EventRouter.onEvent({...normalizeParams(msg.parameters), 252: 324}); // fixture shape is pre-patch, code was 325
        }
    });

    test('pcap-derived: T7_KEEPER and MISTS_DUO_BLACK land in dungeonsHandler, Knightfall routes to mistsDungeonHandler instead', () => {
        expect(dungeonsHandler.dungeonList.map(d => d.id).sort((a, b) => a - b)).toEqual([5418, 41517]);
        expect(mistsDungeonHandler.addPortal).toHaveBeenCalledWith(2579, 205, 225, 'MISTS_DUNGEON_SOLO_YELLOW', expect.closeTo(Date.parse('2026-09-03T19:36:08.790Z'), 0));
    });

    test('pcap-derived: settingDungeonsGroup=false drops the T7_KEEPER image, MISTS_DUO_BLACK still drawn', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingDungeonsGroup');

        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(false);
        expect(drawnSrcs(ctx).some(s => s.includes('mistportal_duo_2.webp'))).toBe(true);
    });

    test('pcap-derived: settingDungeonsGroup back to true draws T7_KEEPER again with no new event', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingDungeonsGroup');
        drawing.draw(ctx, dungeonsHandler.dungeonList);
        ctx.calls.length = 0;

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(true);
    });

    test('pcap-derived: settingMistsDuo=false drops the MISTS_DUO_BLACK image, T7_KEEPER still drawn', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingMistsDuo');

        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('mistportal_duo_2.webp'))).toBe(false);
        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(true);
    });

    test('pcap-derived: settingMistsDuo back to true draws MISTS_DUO_BLACK again with no new event', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingMistsDuo');
        drawing.draw(ctx, dungeonsHandler.dungeonList);
        ctx.calls.length = 0;

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('mistportal_duo_2.webp'))).toBe(true);
    });

    test('pcap-derived: settingMistsEnchant2=false drops the MISTS_DUO_BLACK image', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingMistsEnchant2');

        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('mistportal_duo_2.webp'))).toBe(false);
    });

    test('pcap-derived: settingMistsEnchant2 back to true draws MISTS_DUO_BLACK again with no new event', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingMistsEnchant2');
        drawing.draw(ctx, dungeonsHandler.dungeonList);
        ctx.calls.length = 0;

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('mistportal_duo_2.webp'))).toBe(true);
    });

    test('@verified 2026-10-08: pcap-derived: settingDungeonsEnchant1=false drops the 5418 T7_KEEPER image, back to true draws it again with no new event', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingDungeonsEnchant1');
        drawing.draw(ctx, dungeonsHandler.dungeonList);
        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(false);
        expect(drawnSrcs(ctx).some(s => s.includes('mistportal_duo_2.webp'))).toBe(true);
        ctx.calls.length = 0;

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(true);
    });
});

// pcap-derived fixtures: dungeons/spawn.json (Knightfall entrance 2579) and mists/portal-wisp-spawn.json (wisps 2505 and
// 5306), dispatched through EventRouter.onEvent into a real MistsDungeonHandler and MobsHandler
describe('Mists drawings fed by EventRouter', () => {
    let dungeonsHandler;
    let mistsDungeonHandler;
    let mobsHandler;
    let ctx;

    beforeEach(async () => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        settingsSync.getFloat.mockReturnValue(1);
        settingsSync.getNumber.mockReturnValue(500);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};

        dungeonsHandler = new DungeonsHandler();
        mistsDungeonHandler = new MistsDungeonHandler();
        mobsHandler = new MobsHandler();
        ctx = newCtx();

        EventRouter.reset();
        EventRouter.init({
            handlers: {
                playersHandler: {updateLocalPlayerPosition: vi.fn()}, mobsHandler, harvestablesHandler: {}, chestsHandler: {},
                dungeonsHandler, fishingHandler: {}, wispCageHandler: {}, mistsDungeonHandler,
            },
            map: {id: -1, hX: 0, hY: 0, isBZ: false},
            radarRenderer: null,
        });

        const dungeons = await loadFixture('dungeons', 'spawn');
        for (const msg of dungeons.messages) {
            EventRouter.onEvent({...normalizeParams(msg.parameters), 252: 324}); // fixture shape is pre-patch, code was 325
        }
        const portals = await loadFixture('mists', 'portal-wisp-spawn');
        for (const msg of portals.messages) {
            EventRouter.onEvent(normalizeParams(msg.parameters));
        }
    });

    afterEach(() => vi.useRealTimers());

    const times = (drawing, list) => {
        ctx.calls.length = 0;
        drawing.draw(ctx, list);
        return ctx.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
    };

    test('pcap-derived: a Mists portal and the Abbey show the time left before they close, a dungeon without a closing time shows none', () => {
        expect(dungeonsHandler.dungeonList).toHaveLength(2);
        vi.useFakeTimers({now: Date.parse('2026-09-03T19:30:46Z')});
        expect(times(new DungeonsDrawing(), dungeonsHandler.dungeonList)).toEqual(['0:32']);
        expect(times(new MistsDungeonDrawing(), mistsDungeonHandler.portalList)).toEqual(['5:23']);
        vi.setSystemTime(Date.parse('2026-09-03T19:31:18Z'));
        expect(times(new DungeonsDrawing(), dungeonsHandler.dungeonList)).toEqual([]);
        expect(drawnSrcs(ctx)).toHaveLength(2);
    });

    test('synthetic: the time left follows the server clock of the Move requests, not a PC clock 12 seconds ahead', () => {
        vi.useFakeTimers({now: Date.parse('2026-09-03T19:30:58Z')});
        const move = time => EventRouter.onRequest({253: 22, 0: (Date.parse(time) + 62135596800000) * 1e4, 1: [0, 0]});
        move('2026-09-03T19:30:46Z');
        expect(times(new DungeonsDrawing(), dungeonsHandler.dungeonList)).toEqual(['0:32']);
        move('2026-09-03T19:30:58Z');
        expect(times(new DungeonsDrawing(), dungeonsHandler.dungeonList)).toEqual(['0:20']);
    });

    test('@verified 2026-10-08: pcap-derived: settingMistsKnightfallAbbey=false hides the 2579 Knightfall portal, back to true draws it with no new event', () => {
        const drawing = new MistsDungeonDrawing();
        expect(mistsDungeonHandler.portalList.map(p => p.id)).toEqual([2579]);

        settingsSync.getBool.mockImplementation(key => key !== 'settingMistsKnightfallAbbey');
        drawing.draw(ctx, mistsDungeonHandler.portalList);
        expect(drawnSrcs(ctx)).toEqual([]);

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, mistsDungeonHandler.portalList);

        expect(drawnSrcs(ctx)).toEqual(['/images/Resources/mists_abbey.webp']);
    });

    test('@verified 2026-10-08: pcap-derived: settingMistsWisps=false hides the 2505 and 5306 wisps, back to true draws both with no new event', () => {
        const drawing = new MistsWispDrawing();
        expect(mobsHandler.mistList.map(m => m.id)).toEqual([2505, 5306]);

        settingsSync.getBool.mockImplementation(key => key !== 'settingMistsWisps');
        drawing.invalidate(ctx, mobsHandler.mistList);
        expect(drawnSrcs(ctx)).toEqual([]);

        settingsSync.getBool.mockReturnValue(true);
        drawing.invalidate(ctx, mobsHandler.mistList);

        expect(drawnSrcs(ctx)).toEqual(['/images/Resources/mist_0.webp', '/images/Resources/mist_2.webp']);
    });
});

describe('boss lair drawing fed by EventRouter', () => {
    let dungeonsHandler;
    let drawing;
    let ctx;

    beforeEach(async () => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        settingsSync.getFloat.mockReturnValue(1);
        settingsSync.getNumber.mockReturnValue(500);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};

        dungeonsHandler = new DungeonsHandler();
        drawing = new DungeonsDrawing();
        ctx = newCtx();

        EventRouter.reset();
        EventRouter.init({
            handlers: {
                playersHandler: {}, mobsHandler: {}, harvestablesHandler: {}, chestsHandler: {},
                dungeonsHandler, fishingHandler: {}, wispCageHandler: {}, mistsDungeonHandler: {addPortal: vi.fn()},
            },
            map: {id: -1, hX: 0, hY: 0, isBZ: false},
            radarRenderer: null,
        });

        const lair = await loadFixture('dungeons', 'lair');
        for (const msg of lair.messages) {
            EventRouter.onEvent(normalizeParams(msg.parameters));
        }
        const spawn = await loadFixture('dungeons', 'spawn');
        const keeper = spawn.messages.find(m => m.parameters['3'] === 'T7_KEEPER');
        EventRouter.onEvent({...normalizeParams(keeper.parameters), 252: 324});
        EventRouter.onEvent({...normalizeParams(lair.messages[0].parameters), 0: 900001, 3: 'T6_MORGANA_BOSSROOM_VETERAN'});
    });

    test('@verified 2026-12-05: pcap-derived: the solo lair reaches the router, the list and the canvas as lair_solo', () => {
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_solo.webp'))).toBe(true);
        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(true);
    });

    test('@verified 2026-12-05: pcap-derived and synthetic: settingDungeonsLairSolo=false drops the solo lair only, back to true draws it with no new event', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingDungeonsLairSolo');
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_solo.webp'))).toBe(false);
        expect(drawnSrcs(ctx).some(s => s.includes('lair_group.webp'))).toBe(true);
        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(true);
        ctx.calls.length = 0;

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_solo.webp'))).toBe(true);
    });

    test('@verified 2026-12-05: pcap-derived and synthetic: all five dungeon enchant settings off still draw the solo lair', () => {
        settingsSync.getBool.mockImplementation(key => !key.startsWith('settingDungeonsEnchant'));
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_solo.webp'))).toBe(true);
        expect(drawnSrcs(ctx).some(s => s.includes('lair_group.webp'))).toBe(true);
        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(false);
    });

    test('@verified 2026-12-05: synthetic: settingDungeonsLairGroup=false drops the group lair only, back to true draws it with no new event', () => {
        settingsSync.getBool.mockImplementation(key => key !== 'settingDungeonsLairGroup');
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_group.webp'))).toBe(false);
        expect(drawnSrcs(ctx).some(s => s.includes('lair_solo.webp'))).toBe(true);
        ctx.calls.length = 0;

        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_group.webp'))).toBe(true);
    });

    test('@verified 2026-12-05: pcap-derived and synthetic: both lair settings off hide every lair and leave regular dungeons drawn', async () => {
        const lair = await loadFixture('dungeons', 'lair');
        EventRouter.onEvent({...normalizeParams(lair.messages[0].parameters), 0: 900002, 3: 'T5_PORTAL_SOLO', 9: 0});
        settingsSync.getBool.mockImplementation(key => key !== 'settingDungeonsLairSolo' && key !== 'settingDungeonsLairGroup');
        drawing.draw(ctx, dungeonsHandler.dungeonList);

        expect(drawnSrcs(ctx).some(s => s.includes('lair_'))).toBe(false);
        expect(drawnSrcs(ctx).some(s => s.includes('dungeon_0'))).toBe(true);
        expect(drawnSrcs(ctx).some(s => s.includes('group_1.webp'))).toBe(true);
    });
});

describe('synthetic dungeon type variants at draw time (message 1 with Parameters[3] and [9] swapped)', () => {
    let baseParams;
    let handler;
    let drawing;
    let ctx;

    beforeEach(async () => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        settingsSync.getFloat.mockReturnValue(1);
        settingsSync.getNumber.mockReturnValue(500);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};

        const fx = await loadFixture('dungeons', 'spawn');
        baseParams = normalizeParams(fx.messages[0].parameters);
        handler = new DungeonsHandler();
        drawing = new DungeonsDrawing();
        ctx = newCtx();
    });

    // @verified 2026-10-10: each gate key of a dungeon type hides its marker alone, and the marker returns when it is back on.
    test.each([
        ['Dungeons Solo', 'T5_PORTAL_ROYAL_SOLO', 1, ['settingDungeonsSolo', 'settingDungeonsEnchant1'], 'dungeon_1'],
        ['Dungeons Corrupted', 'CORRUPTED_SOLO_NONLETHAL', 0, ['settingDungeonsCorrupted'], 'corrupt'],
        ['Dungeons Hellgate', 'HELLGATE_2V2_NON_LETHAL', 0, ['settingDungeonsHellgate'], 'hellgate'],
        ['Dungeons Group enchant 0', 'T5_MORGANA', 0, ['settingDungeonsGroup', 'settingDungeonsEnchant0'], 'group_0'],
        ['Dungeons Group enchant 3', 'T5_MORGANA', 3, ['settingDungeonsGroup', 'settingDungeonsEnchant3'], 'group_3'],
        ['Dungeons Group enchant 4', 'T5_MORGANA', 4, ['settingDungeonsGroup', 'settingDungeonsEnchant4'], 'group_4'],
        ['Mists Solo', 'MISTS_SOLO_YELLOW', 0, ['settingMistsSolo', 'settingMistsEnchant0'], 'mistportal_solo_0'],
    ].flatMap(([label, name, enchant, gateKeys, drawName]) => gateKeys.map(gateKey => [label, gateKey, name, enchant, drawName])))(
        'synthetic: %s keeps the entry and %s alone off hides it at draw time', (label, gateKey, name, enchant, drawName) => {
        handler.dungeonEvent({...baseParams, 3: name, 9: enchant});
        expect(handler.dungeonList).toHaveLength(1);

        settingsSync.getBool.mockImplementation(key => key !== gateKey);
        drawing.draw(ctx, handler.dungeonList);
        expect(drawnSrcs(ctx).some(s => s.includes(`${drawName}.webp`))).toBe(false);

        ctx.calls.length = 0;
        settingsSync.getBool.mockReturnValue(true);
        drawing.draw(ctx, handler.dungeonList);
        expect(drawnSrcs(ctx).some(s => s.includes(`${drawName}.webp`))).toBe(true);
    });
});
