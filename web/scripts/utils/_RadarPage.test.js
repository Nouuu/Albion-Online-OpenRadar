// synthetic: the radar template mounted with DatabaseLoader and WebSocketManager mocked, a fake ResizeObserver
// and a stubbed Fullscreen API; cross-tab writes go through a second SettingsSync instance.
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest';
import settingsSync, {SettingsSync} from './SettingsSync.js';
import {cleanupStaleEntities, clearHandlers, destroyRadarPage, initRadarPage} from './Utils.js';
import {registerBoundPage} from './SettingControls.js';
import {registerPage} from '../core/PageController.js';
import * as DatabaseLoader from '../core/DatabaseLoader.js';
import * as EventRouter from '../core/EventRouter.js';
import * as PlayerListRenderer from '../core/PlayerListRenderer.js';
import * as WebSocketManager from '../core/WebSocketManager.js';
import {initRadarSettingsPanel} from './RadarSettingsPanel.js';
import {TreasuresDrawing} from '../drawings/TreasuresDrawing.js';
import {mountPage} from '../__fixtures__/pageMarkup.js';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {loadRealTreasuresDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {installRecordingContext} from '../__fixtures__/recordingContext.js';

vi.mock('../core/PageController.js', () => ({registerPage: vi.fn(), reinitCurrentPage: vi.fn()}));
vi.mock('../core/DatabaseLoader.js', () => ({load: vi.fn()}));
vi.mock('../core/WebSocketManager.js', () => ({
    connect: vi.fn(), disconnect: vi.fn(), setMessageCallback: vi.fn(),
}));
vi.mock('../core/PlayerListRenderer.js', async importOriginal => {
    const actual = await importOriginal();
    return {...actual, update: vi.fn(actual.update)};
});
vi.mock('./RadarSettingsPanel.js', async importOriginal => {
    const actual = await importOriginal();
    return {...actual, initRadarSettingsPanel: vi.fn(actual.initRadarSettingsPanel)};
});

const RADAR_PATH = join(dirname(fileURLToPath(import.meta.url)), '../../../internal/templates/pages/radar.gohtml');
const KEYS = ['settingRadarSize', 'settingRadarHudStats', 'settingPlayersDetect'];

let page = null;
let observers = [];
let root = null;
let remote = null;

class FakeResizeObserver {
    constructor(callback) {
        this.callback = callback;
        this.observe = vi.fn();
        this.disconnect = vi.fn();
        observers.push(this);
    }
}

function stub(target, prop, value) {
    Object.defineProperty(target, prop, {value, configurable: true});
}

function listenerCount() {
    return [...settingsSync.listeners.values()].reduce((sum, list) => sum + list.length, 0);
}

function snapshot() {
    const container = root.querySelector('#canvasContainer');
    return {
        container: container.style.cssText,
        canvases: [...container.querySelectorAll('canvas')].map(canvas => [canvas.width, canvas.height]),
        list: root.querySelector('#playersListContainer').style.display,
        stats: root.querySelector('#playerStats').className,
    };
}

function playersHidden() {
    return [
        root.querySelector('#playersListContainer').style.display === 'none',
        root.querySelector('#playerStats').classList.contains('!hidden'),
    ];
}

beforeAll(() => {
    window.onGlobalsReady = () => {};
    registerBoundPage('radar', {init: initRadarPage, destroy: destroyRadarPage});
    page = registerPage.mock.calls.find(([name]) => name === 'radar')[1];
});

beforeEach(() => {
    localStorage.clear();
    KEYS.forEach(key => settingsSync.remove(key));
    observers = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    stub(document, 'fullscreenElement', null);
    stub(document, 'exitFullscreen', vi.fn(() => Promise.resolve()));
    DatabaseLoader.load.mockReset();
    DatabaseLoader.load.mockResolvedValue(undefined);
    PlayerListRenderer.update.mockClear();
    root = mountPage('radar');
    Object.defineProperty(root.querySelector('#radarLayout'), 'clientWidth', {value: 1000, configurable: true});
    Object.defineProperty(root, 'clientHeight', {value: 1000, configurable: true});
});

afterEach(async () => {
    await page.destroy();
    remote?.destroy();
    remote = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    KEYS.forEach(key => settingsSync.remove(key));
    document.body.innerHTML = '';
});

describe('radar page entry', () => {
    test('@verified 2026-09-24: the panel applies size when DatabaseLoader.load rejects', async () => {
        DatabaseLoader.load.mockRejectedValue(new Error('offline'));
        settingsSync.setNumber('settingRadarSize', 400);

        await expect(page.init()).rejects.toThrow('offline');

        const container = root.querySelector('#canvasContainer');
        expect(container.style.width).toBe('400px');
        expect(observers).toHaveLength(1);
    });

    test('@verified 2026-10-10: the panel collapse opens after a failed load', async () => {
        DatabaseLoader.load.mockRejectedValue(new Error('offline'));
        await expect(page.init()).rejects.toThrow('offline');
        const collapse = root.querySelector('[data-setting="settingUiRadarSettingsOpen"]');
        expect(collapse.checked).toBe(false);

        settingsSync.setBool('settingUiRadarSettingsOpen', true);

        expect(collapse.checked).toBe(true);
        settingsSync.remove('settingUiRadarSettingsOpen');
    });

    test('@verified 2026-10-10: a throwing panel init is logged, then the wake lock, the detection listener and initRadar still run in that order', async () => {
        const error = vi.fn();
        vi.stubGlobal('logger', {error, warn: vi.fn(), info: vi.fn(), debug: vi.fn()});
        const request = vi.fn(async () => ({release: vi.fn(async () => {})}));
        stub(navigator, 'wakeLock', {request});
        stub(window, 'isSecureContext', true);
        initRadarSettingsPanel.mockImplementationOnce(() => { throw new Error('panel'); });
        const on = vi.spyOn(settingsSync, 'on');

        await page.init();
        stub(navigator, 'wakeLock', undefined);
        stub(window, 'isSecureContext', false);

        expect(error).toHaveBeenCalledWith(expect.anything(), 'RadarSettingsPanelInitFailed', {error: 'panel'});
        const listener = on.mock.calls.findIndex(([key]) => key === 'settingPlayersDetect');
        expect(listener).toBeGreaterThanOrEqual(0);
        const order = [error, request, DatabaseLoader.load].map(fn => fn.mock.invocationCallOrder[0]);
        order.splice(2, 0, on.mock.invocationCallOrder[listener]);
        expect(order.every(Number.isFinite)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        on.mockRestore();
    });

    test('@verified 2026-09-24: leaving after a failed load releases the panel and page listeners', async () => {
        DatabaseLoader.load.mockRejectedValue(new Error('offline'));
        const before = listenerCount();
        await expect(page.init()).rejects.toThrow('offline');

        await page.destroy();

        expect(listenerCount()).toBe(before);
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    });

    test('@verified 2026-09-24: init twice then destroy leaves nothing alive', async () => {
        const before = listenerCount();
        await page.init();
        const afterFirst = listenerCount();
        await page.init();

        expect(observers).toHaveLength(1);
        expect(listenerCount()).toBe(afterFirst);

        await page.destroy();
        const state = snapshot();

        document.body.dispatchEvent(new CustomEvent('htmx:afterSettle', {detail: {target: root}}));
        observers[0].callback([]);
        settingsSync.setBool('settingRadarHudStats', false);
        settingsSync.setBool('settingPlayersDetect', false);

        expect(snapshot()).toEqual(state);
        expect(listenerCount()).toBe(before);
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    });

    test('@verified 2026-09-24: destroy exits fullscreen when it is active', async () => {
        await page.init();
        stub(document, 'fullscreenElement', document.documentElement);

        await page.destroy();

        expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
    });

    test('@verified 2026-09-26: destroy releases the panel, exits fullscreen, releases the wake lock, then tears the radar down', async () => {
        const sentinel = {release: vi.fn(async () => {})};
        stub(navigator, 'wakeLock', {request: vi.fn(async () => sentinel)});
        stub(window, 'isSecureContext', true);
        await page.init();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen');
        stub(document, 'fullscreenElement', document.documentElement);
        WebSocketManager.disconnect.mockClear();

        await page.destroy();
        stub(navigator, 'wakeLock', undefined);
        stub(window, 'isSecureContext', false);

        const order = [observers[0].disconnect, document.exitFullscreen, sentinel.release, WebSocketManager.disconnect]
            .map(fn => fn.mock.invocationCallOrder[0]);
        expect(order.every(Number.isFinite)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    test('@verified 2026-09-24: a throwing fullscreen exit still tears the radar down', async () => {
        await page.init();
        stub(document, 'fullscreenElement', document.documentElement);
        stub(document, 'exitFullscreen', vi.fn(() => { throw new Error('denied'); }));
        WebSocketManager.disconnect.mockClear();

        await expect(page.destroy()).rejects.toThrow('denied');

        expect(WebSocketManager.disconnect).toHaveBeenCalledTimes(1);
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
        stub(document, 'fullscreenElement', null);
    });

    test('@verified 2026-09-24: a throwing panel destroy still exits fullscreen and tears the radar down', async () => {
        await page.init();
        stub(document, 'fullscreenElement', document.documentElement);
        observers[0].disconnect.mockImplementationOnce(() => { throw new Error('observer'); });
        WebSocketManager.disconnect.mockClear();

        await expect(page.destroy()).rejects.toThrow('observer');

        expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
        expect(WebSocketManager.disconnect).toHaveBeenCalledTimes(1);
    });

    test('@verified 2026-09-24: destroy leaves fullscreen alone when it is not active', async () => {
        await page.init();

        await page.destroy();

        expect(document.exitFullscreen).not.toHaveBeenCalled();
    });
});

describe('leaving the radar page while its data loads', () => {
    let loaded;

    beforeEach(() => {
        WebSocketManager.connect.mockClear();
        DatabaseLoader.load.mockImplementation(() => new Promise(resolve => { loaded = resolve; }));
    });

    test('@verified 2026-12-26: nothing starts behind the next page', async () => {
        const starting = page.init();
        await page.destroy();
        loaded();
        await starting;
        expect(WebSocketManager.connect).not.toHaveBeenCalled();
        expect(window.radarRenderer).toBeFalsy();
    });

    test('@verified 2026-12-26: the radar starts once when the player comes back', async () => {
        const contexts = installRecordingContext();
        const first = page.init();
        await page.destroy();
        const firstLoaded = loaded;
        const second = page.init();
        firstLoaded();
        loaded();
        await Promise.all([first, second]);
        expect(WebSocketManager.connect).toHaveBeenCalledTimes(1);
        expect(window.radarRenderer).toBeTruthy();
        contexts.mockRestore();
    });
});

describe('player detection listener', () => {
    test('@verified 2026-09-24: init hides the players list and stats when detection is off', async () => {
        settingsSync.setBool('settingPlayersDetect', false);

        await page.init();

        expect(playersHidden()).toEqual([true, true]);
    });

    test('@verified 2026-09-24: a change from another tab hides then shows the players and refreshes the list', async () => {
        await page.init();
        expect(playersHidden()).toEqual([false, false]);
        remote = new SettingsSync();

        remote.setBool('settingPlayersDetect', false);
        await vi.waitFor(() => expect(playersHidden()).toEqual([true, true]));
        expect(PlayerListRenderer.update).not.toHaveBeenCalled();

        remote.setBool('settingPlayersDetect', true);
        await vi.waitFor(() => expect(playersHidden()).toEqual([false, false]));
        expect(PlayerListRenderer.update).toHaveBeenCalledTimes(1);
        expect(PlayerListRenderer.update).toHaveBeenCalledWith(window.playersHandler);
    });

    // @verified 2026-10-10: pcap-derived. players/spawn.json (8 passive players) seen while detection is off
    // list at once through the real listener and the real renderer, with no tick.
    test('turning detection on through settingsSync lists the 8 spawns of players/spawn.json with no tick', async () => {
        window.settingsSync = settingsSync;
        settingsSync.setBool('settingPlayersDetect', false);
        await page.init();
        const fx = await loadFixture('players', 'spawn');
        for (const msg of fx.messages) {
            const p = normalizeParams(msg.parameters);
            window.handlers.players.handleNewPlayerEvent(p[0], p);
        }
        const cards = () => root.querySelectorAll('#playersList [data-player-id]').length;
        expect(cards()).toBe(0);

        settingsSync.setBool('settingPlayersDetect', true);
        await new Promise(resolve => requestAnimationFrame(resolve));

        expect(PlayerListRenderer.update).toHaveBeenCalledTimes(1);
        expect(cards()).toBe(8);
        delete window.settingsSync;
    });

    test('@verified 2026-09-24: the listener is null safe when the players markup is gone', async () => {
        const error = vi.fn();
        vi.stubGlobal('logger', {error, warn: vi.fn(), info: vi.fn(), debug: vi.fn()});
        await page.init();
        root.querySelector('#playersListContainer').remove();
        root.querySelector('#playerStats').remove();

        settingsSync.setBool('settingPlayersDetect', false);

        expect(error).not.toHaveBeenCalled();
    });
});

describe('player list tick', () => {
    test('@verified 2026-09-24: the tick refreshes the list on every interval, even when nothing changed', async () => {
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval']});
        await page.init();

        await vi.advanceTimersByTimeAsync(1500);
        await vi.advanceTimersByTimeAsync(1500);

        expect(PlayerListRenderer.update).toHaveBeenCalledTimes(2);
    });
});

describe('radar.gohtml registration', () => {
    test('@verified 2026-09-24: the page registers initRadarPage and destroyRadarPage through registerBoundPage', () => {
        const template = readFileSync(RADAR_PATH, 'utf8');

        expect(template).toContain("registerBoundPage('radar', {init: initRadarPage, destroy: destroyRadarPage})");
        expect(template).not.toContain('settingsSync.on(');
    });
});

const receiver = () => WebSocketManager.setMessageCallback.mock.calls.at(-1)[0];
const send = (code, parameters) => receiver()(JSON.stringify({type: 'batch', messages: [{code, dictionary: {parameters}}]}));
const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

function drawnTreasures() {
    const draw = vi.spyOn(TreasuresDrawing.prototype, 'draw');
    window.radarRenderer.update();
    window.radarRenderer.render();
    const call = draw.mock.calls.at(-1);
    draw.mockRestore();
    return call;
}

describe('zone entry', () => {
    // pcap-derived: the spawns and the Join response; synthetic: the frame that falls between them and the shared position.
    test('@verified 2026-12-25: the mob, node and player sent just before the Join response are on the radar once the zone is joined', async () => {
        const [mob, node, player, join] = await Promise.all([
            ['mobs', 'living-tier'], ['harvestables', 'single-spawn'], ['players', 'spawn'], ['router', 'join-finished'],
        ].map(async ([folder, scenario]) => (await loadFixture(folder, scenario)).messages[0].parameters));
        await page.init();

        send('response', {253: 0});
        send('event', mob);
        send('event', node);
        send('event', player);
        await frame();
        send('response', {...join, 9: node['8']});
        await frame();

        expect(window.currentMapId).toBe(join['8']);
        expect(window.handlers.mobs.mobsList.map(m => m.id)).toEqual([mob['0']]);
        expect(window.handlers.harvestables.getHarvestableList().map(h => h.id)).toEqual([node['0']]);
        expect(window.handlers.players.playersList.map(p => p.id)).toEqual([player['0']]);
    });
});

describe('zone treasure list', () => {
    // pcap-derived, synthetic order of arrival and position
    test('@verified 2026-12-25: a list the server replays to a new page shows, a list after Join shows, the next Join empties it', async () => {
        const [first, second] = (await loadFixture('treasures', 'zone-list')).messages.map(m => m.parameters);
        const join = (await loadFixture('router', 'join-finished')).messages[0].parameters;
        const [mob, node, chest] = await Promise.all([['mobs', 'power-core'], ['harvestables', 'treasure'], ['chests', 'spawn']]
            .map(async ([folder, scenario]) => normalizeParams((await loadFixture(folder, scenario)).messages[0].parameters)));
        window.treasuresDatabase = loadRealTreasuresDatabase();
        const contexts = installRecordingContext();
        await page.init();
        const ids = () => window.handlers.treasures.treasureList.map(t => t.id);

        send('event', first);
        await frame();
        expect(ids()).toEqual([5568, 41892]);

        send('response', {253: 0});
        send('response', {...join, 9: node[8]});
        expect(ids()).toEqual([]);
        send('event', second);
        await frame();
        expect(ids()).toEqual([5168, 27163, 28520]);

        window.handlers.mobs.NewMobEvent(mob);
        window.handlers.harvestables.newHarvestableObject(node[0], node);
        window.handlers.chests.addChestEvent(chest);

        const [ctx, drawn, near] = drawnTreasures();
        expect(ctx.canvas.id).toBe('drawCanvas');
        expect(drawn.map(t => t.id)).toEqual([5168, 27163, 28520]);
        expect(drawn.every(t => t.hX !== 0 || t.hY !== 0)).toBe(true);
        expect(Object.entries(near).map(([kind, list]) => [kind, list.map(({id}) => id)]))
            .toEqual([['harvestables', [node[0]]], ['mobs', [mob[0]]], ['chests', [chest[0]]]]);
        contexts.mockRestore();
    });
});

describe('resource areas of a zone', () => {
    // pcap-derived Join response, synthetic zone and position
    test('@verified 2026-12-25: they show from the entry of the zone, and go with it', async () => {
        const join = (await loadFixture('router', 'join-finished')).messages[0].parameters;
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        const contexts = installRecordingContext();
        await page.init();
        const enter = async zone => {
            send('response', {...join, 8: zone, 9: [180, -190]});
            await frame();
            return drawnTreasures()[1].map(({area, posX, posY, hX, hY}) => [area, posX, posY, hX !== 0 || hY !== 0]);
        };

        expect(await enter('0208')).toEqual([['Fiber', 192, -202, true]]);
        expect(await enter('3305')).toEqual([]);
        contexts.mockRestore();
    });

    test('@verified 2026-12-25: they show on a page opened inside the zone', async () => {
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        sessionStorage.setItem('lastMapDisplayed', JSON.stringify({mapId: '0208', timestamp: Date.now()}));
        const contexts = installRecordingContext();
        await page.init();
        expect(window.radarRenderer.resourceAreas.map(({area}) => area)).toEqual(['Fiber']);
        contexts.mockRestore();
    });
});

describe('static entity cleanup', () => {
    // pcap-derived: dungeons/spawn.json message[0] (dungeon), message[2] (Knightfall portal via mistsDungeon.addPortal),
    // chests/spawn.json message[0] via addChestEvent (fixture 252=391, current NewLootChest=392, code drift),
    // wispcage/spawn.json message[0].
    test('@verified 2026-09-24: clearHandlers after router/change-cluster.json empties dungeon, chest, cage and Knightfall lists', async () => {
        await page.init();

        const dungeonFix = await loadFixture('dungeons', 'spawn');
        window.handlers.dungeons.dungeonEvent(normalizeParams(dungeonFix.messages[0].parameters));
        const portal = normalizeParams(dungeonFix.messages[2].parameters);
        window.handlers.mistsDungeon.addPortal(portal[0], portal[1][0], portal[1][1], portal[16]);

        const chestFix = await loadFixture('chests', 'spawn');
        window.handlers.chests.addChestEvent(normalizeParams(chestFix.messages[0].parameters));

        const cageFix = await loadFixture('wispcage', 'spawn');
        window.handlers.wispCage.newCageEvent(normalizeParams(cageFix.messages[0].parameters));

        expect(window.handlers.dungeons.dungeonList).toHaveLength(1);
        expect(window.handlers.mistsDungeon.portalList).toHaveLength(1);
        expect(window.handlers.chests.chestsList).toHaveLength(1);
        expect(window.handlers.wispCage.cages).toHaveLength(1);

        const clusterFix = await loadFixture('router', 'change-cluster');
        const p = normalizeParams(clusterFix.messages[1].parameters);
        EventRouter.onResponse(p, clearHandlers);

        expect(window.handlers.dungeons.dungeonList).toHaveLength(0);
        expect(window.handlers.mistsDungeon.portalList).toHaveLength(0);
        expect(window.handlers.chests.chestsList).toHaveLength(0);
        expect(window.handlers.wispCage.cages).toHaveLength(0);
    });

    // synthetic: idle age crossing the 30 minute static-entity threshold, no fixture carries elapsed time.
    test('@verified 2026-09-24: a Knightfall portal idle 10 minutes stays, idle 31 minutes is removed by cleanupStaleEntities', async () => {
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval', 'Date']});
        await page.init();

        window.handlers.mistsDungeon.addPortal(2579, 205, 225, 'MISTS_DUNGEON_SOLO_YELLOW');

        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(window.handlers.mistsDungeon.portalList).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(21 * 60 * 1000);
        expect(window.handlers.mistsDungeon.portalList).toHaveLength(0);
    });

    // pcap-derived: dungeons/spawn.json, chests/spawn.json (via addChestEvent) and wispcage/spawn.json message[0];
    // synthetic: the idle age, no fixture carries elapsed time.
    test.each([
        ['a dungeon entrance', 'dungeons', (h, p) => h.dungeons.dungeonEvent(p), h => h.dungeons.dungeonList],
        ['a chest', 'chests', (h, p) => h.chests.addChestEvent(p), h => h.chests.chestsList],
        ['a wisp cage', 'wispcage', (h, p) => h.wispCage.newCageEvent(p), h => h.wispCage.cages],
    ])('@verified 2026-10-08: %s idle 10 minutes stays, idle 31 minutes is removed by cleanupStaleEntities', async (_, folder, add, list) => {
        const fixture = await loadFixture(folder, 'spawn');
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval', 'Date']});
        await page.init();

        add(window.handlers, normalizeParams(fixture.messages[0].parameters));

        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(list(window.handlers)).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(21 * 60 * 1000);
        expect(list(window.handlers)).toHaveLength(0);
    });

    // pcap-derived: fishing/spawn.json FishingNodeFish message; synthetic: the idle age, no fixture carries elapsed time.
    test('@verified 2026-11-01: a fishing zone idle 10 minutes stays, idle 31 minutes is removed by cleanupStaleEntities', async () => {
        const fixture = await loadFixture('fishing', 'spawn');
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval', 'Date']});
        await page.init();

        window.handlers.fishing.newFishEvent(normalizeParams(fixture.messages.find(m => m.parameters['4'] === 'FishingNodeFish').parameters));

        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(window.handlers.fishing.fishes).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(21 * 60 * 1000);
        expect(window.handlers.fishing.fishes).toHaveLength(0);
    });

    test.each([
        ['a world boss', 'mobs', 'world-boss', h => h.mobs.mobsList],
        ['a Mists portal', 'mobs', 'spawn', h => h.mobs.mistList],
        ['a player', 'players', 'spawn', h => h.players.playersList],
    ])('@verified 2026-12-25: pcap-derived spawn, synthetic idle age: %s that stays put 10 minutes stays, 31 minutes is removed', async (_, folder, scenario, list) => {
        const fixture = await loadFixture(folder, scenario);
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval', 'Date']});
        await page.init();

        EventRouter.onEvent(normalizeParams(fixture.messages[0].parameters));
        expect(list(window.handlers)).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(list(window.handlers)).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(21 * 60 * 1000);
        expect(list(window.handlers)).toHaveLength(0);
    });

    test('@verified 2026-11-15: pcap-derived: a static node idle 6 minutes stays after cleanupStaleEntities', async () => {
        const fixture = await loadFixture('harvestables', 'single-spawn');
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval', 'Date']});
        await page.init();

        const params = normalizeParams(fixture.messages[0].parameters);
        window.handlers.harvestables.newHarvestableObject(params[0], params);

        await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
        cleanupStaleEntities();

        expect(window.handlers.harvestables.getHarvestableList()).toHaveLength(1);
    });
});
