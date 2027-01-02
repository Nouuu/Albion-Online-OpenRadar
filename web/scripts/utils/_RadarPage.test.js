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
import {ALERTS, alertsOf, turnAlertsOn} from '../__fixtures__/alerts.js';
import {mountPage} from '../__fixtures__/pageMarkup.js';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {loadRealGround, loadRealMobsDatabase, loadRealTreasuresDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {spreadFrom} from '../__fixtures__/spreadFrom.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {EventCodes} from './EventCodes.js';
import {OperationCodes} from './OperationCodes.js';
import {installRecordingContext} from '../__fixtures__/recordingContext.js';
import {syncClock, ticksToMs} from '../handlers/TreasuresHandler.js';
import imageCache from './ImageCache.js';

vi.mock('../core/PageController.js', () => ({registerPage: vi.fn()}));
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
const KEYS = ['settingRadarSize', 'settingRadarHudStats', 'settingPlayersDetect', 'settingRouteDestination'];

let page = null;
let observers = [];
let workers = [];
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

class FakeWorker {
    constructor(path, options) {
        Object.assign(this, {path, options, postMessage: vi.fn(), terminate: vi.fn()});
        workers.push(this);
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
    window.onGlobalsReady = callback => callback();
    registerBoundPage('radar', {init: initRadarPage, destroy: destroyRadarPage});
    page = registerPage.mock.calls.find(([name]) => name === 'radar')[1];
});

beforeEach(() => {
    localStorage.clear();
    KEYS.forEach(key => settingsSync.remove(key));
    observers = [];
    workers = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('Worker', FakeWorker);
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
    syncClock((Date.now() - ticksToMs(0)) * 1e4);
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

describe('arrow of the player', () => {
    test('pcap-derived: it turns on the frames of the radar, and is there on the second one 50 ms apart', async () => {
        const contexts = installRecordingContext();
        const picture = vi.spyOn(imageCache, 'GetPreloadedImage').mockReturnValue({width: 128, height: 128});
        const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
        const [before, after] = (await loadFixture('router', 'turn-on-the-spot')).messages;
        await page.init();
        send('response', {253: 0});
        send('request', before.parameters);
        window.radarRenderer.update();
        const {calls} = window.radarRenderer.contexts.ourPlayerCanvas;
        calls.length = 0;

        send('request', after.parameters);
        for (const time of [1050, 1100, 1150, 1200, 1250]) {
            now.mockReturnValue(time);
            window.radarRenderer.update();
        }

        const headings = calls.filter(([name]) => name === 'rotate').map(([, angle]) => Math.round(angle * 180 / Math.PI - 45));
        expect(headings).toEqual([119, 156]);
        now.mockRestore();
        picture.mockRestore();
        contexts.mockRestore();
    });
});

describe('Route', () => {
    test('pcap-derived: with a destination kept from before, the sign of the next exit joins the far treasures', async () => {
        const contexts = installRecordingContext();
        const {messages} = await loadFixture('router', 'thetford-to-falsestep-marsh');
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        settingsSync.set('settingRouteDestination', '0220');
        await page.init();

        send('response', {253: 0});
        for (const {kind, parameters} of messages.slice(0, 6)) send(kind, parameters);
        await frame();

        expect(drawnTreasures()[1]).toContainEqual(expect.objectContaining({sign: 'exit_sw', posX: -150.5, posY: -380.5}));
        expect(root.querySelector('[data-route-name]').textContent).toBe('Route to Falsestep Marsh (T5)');
        contexts.mockRestore();
    });
});

describe('trace behind the player', () => {
    afterEach(() => settingsSync.remove('settingRadarMapBackground'));

    test.each([
        ['on', true],
        ['off', false],
    ])('pcap-derived: with no destination and the map background %s the page draws it, and empties it on the way out of the zone', async (_, isShown) => {
        settingsSync.setBool('settingRadarMapBackground', isShown);
        const contexts = installRecordingContext();
        const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
        const messages = (await loadFixture('router', 'dungeon-and-back')).messages.slice(2);
        await page.init();
        const {calls} = window.radarRenderer.contexts.drawCanvas;
        const dotsAfter = ({kind, parameters}) => {
            send(kind, parameters);
            for (let time = 0; time < 40; time++) {
                now.mockReturnValue(performance.now() + 50);
                window.radarRenderer.update();
            }
            calls.length = 0;
            window.radarRenderer.render();
            return calls.filter(([name, , , radius]) => name === 'arc' && radius === 1.8).length;
        };

        send('response', {253: 0});
        expect(messages.slice(0, 4).map(dotsAfter)).toEqual([0, 0, 2, 0]);

        now.mockRestore();
        contexts.mockRestore();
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
    // pcap-derived: dungeons/spawn.json message[0] (dungeon), message[2] (Knightfall portal),
    // chests/spawn.json message[0] via addChestEvent (fixture 252=391, current NewLootChest=392, code drift),
    // wispcage/spawn.json message[0].
    test('@verified 2026-09-24: clearHandlers after router/change-cluster.json empties dungeon, chest, cage and Knightfall lists', async () => {
        await page.init();

        const dungeonFix = await loadFixture('dungeons', 'spawn');
        window.handlers.dungeons.dungeonEvent(normalizeParams(dungeonFix.messages[0].parameters));
        window.handlers.dungeons.dungeonEvent(normalizeParams(dungeonFix.messages[2].parameters));

        const chestFix = await loadFixture('chests', 'spawn');
        window.handlers.chests.addChestEvent(normalizeParams(chestFix.messages[0].parameters));

        const cageFix = await loadFixture('wispcage', 'spawn');
        window.handlers.wispCage.newCageEvent(normalizeParams(cageFix.messages[0].parameters));

        expect(window.handlers.dungeons.dungeonList).toHaveLength(2);
        expect(window.handlers.chests.chestsList).toHaveLength(1);
        expect(window.handlers.wispCage.cages).toHaveLength(1);

        const clusterFix = await loadFixture('router', 'change-cluster');
        const p = normalizeParams(clusterFix.messages[1].parameters);
        EventRouter.onResponse(p, clearHandlers);

        expect(window.handlers.dungeons.dungeonList).toHaveLength(0);
        expect(window.handlers.chests.chestsList).toHaveLength(0);
        expect(window.handlers.wispCage.cages).toHaveLength(0);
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

describe('zone remembered by the program', () => {
    const messagesOf = async (folder, scenario) => (await loadFixture(folder, scenario)).messages
        .map(({kind, parameters}) => ({code: kind, dictionary: {parameters}}));
    const joinZone = zone => ({code: 'response', dictionary: {parameters: {253: OperationCodes.Join, 8: zone, 9: [0, 0]}}});
    const mapOf = zone => ({code: 'request', dictionary: {parameters: {0: zone, 253: OperationCodes.GetClusterMapInfo}}});
    const receiveTrail = trail => receiver()(JSON.stringify({type: 'zoneTrail', messages: trail}));
    let contexts;

    beforeEach(() => {
        sessionStorage.clear();
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        zonesDatabase.clearAllMistOverrides();
        zonesDatabase.instances.clear();
        contexts = installRecordingContext();
    });

    afterEach(() => {
        contexts.mockRestore();
        ALERTS.forEach(key => settingsSync.remove(key));
        sessionStorage.clear();
        zonesDatabase.clearAllMistOverrides();
        zonesDatabase.instances.clear();
    });

    function zoneBoxLines() {
        const {calls} = window.radarRenderer.contexts.uiCanvas;
        calls.length = 0;
        window.radarRenderer.renderUI();
        return calls.filter(([name, , x]) => name === 'fillText' && x === 18).map(([, text]) => text);
    }

    const zoneBox = () => zoneBoxLines()[0];
    const ZONE_UNKNOWN = ['Zone unknown ❔', 'Open this zone\'s map in game', 'Alerts only for hostile players'];
    const pvpTypeUnknownIn = place => [place, 'PvP type unknown', 'Alerts only for hostile players'];

    async function reloadPage() {
        await page.destroy();
        zonesDatabase.clearAllMistOverrides();
        await page.init();
    }

    async function arrive(messages) {
        for (const {code, dictionary} of messages) {
            send(code, dictionary.parameters);
            await frame();
        }
    }

    async function brecilienChoice(scenario) {
        const [choice] = await messagesOf('mists', scenario);
        choice.dictionary.parameters[253] = OperationCodes.MistsUseStaticEntrance;
        return choice;
    }

    async function seeWholeMist() {
        vi.useFakeTimers({toFake: ['Date'], now: new Date('2026-12-26T21:30:00Z')});
        vi.stubGlobal('mobsDatabase', loadRealMobsDatabase());
        const journey = (await messagesOf('router', 'zone-trail')).slice(0, 3);
        const tier7Mob = (await messagesOf('mists', 'faction-mobs'))[3];
        const mist = journey[1].dictionary.parameters['8'];
        await page.init();
        await arrive([...journey, tier7Mob, ...await messagesOf('mists', 'camp')]);
        const camps = zonesDatabase.getMapCamps(mist);
        expect(camps).toHaveLength(1);
        return {journey, mist, camps};
    }

    const alerts = () => alertsOf(window.radarRenderer);

    const journeys = [
        ['a zone of the world', 'zone-trail', 1, '2026-12-26T21:30:00Z', 'Bonepool Marsh (T6) 🔶'],
        ['a Mist entered from a yellow zone', 'zone-trail', 3, '2026-12-26T21:30:00Z', 'Mist of Bonepool Marsh 🔶 ⏳ 5:50'],
        ['a second Mist reached from the first', 'zone-trail', 5, '2026-12-26T21:30:00Z', 'Mist of Bonepool Marsh 🔶 ⏳ 7:17'],
        ['a Mist entered from a red zone', 'zone-trail-red', 3, '2026-12-25T22:00:00Z', 'Mist of Bowscale Fell 💀 ⏳ 2:16'],
        ['a Mist entered from a black zone', 'zone-trail-black', 3, '2026-12-25T21:40:00Z', 'Mist of Greenshore Peninsula 💀 ⏳ 5:39'],
        ['a Knightfall Abbey', 'zone-trail-abbey', 5, '2026-12-25T22:40:00Z', 'Knightfall Abbey (Mist of Farshore Cape) 💀 ⏳ 10:08'],
        ['the Mist after the abbey', 'zone-trail-abbey', 7, '2026-12-25T22:40:00Z', 'Mist of Farshore Cape 💀 ⏳ 5:26'],
        ['a zone whose map was opened', 'map-request-yellow', 1, '2026-12-28T19:10:00Z', 'Wispwhisper Marsh (T6) 🔶'],
        ['a Mist entered from a zone whose map was opened', 'map-request-yellow', 3, '2026-12-28T19:10:00Z', 'Mist of Wispwhisper Marsh 🔶 ⏳ 12:46'],
    ];

    test.each(journeys)('pcap-derived: %s shows the same on a page that saw it live and on a page opened after', async (_, scenario, count, now, shown) => {
        vi.useFakeTimers({toFake: ['Date'], now: new Date(now)});
        const trail = (await messagesOf('router', scenario)).slice(0, count);
        await page.init();
        await arrive(trail);
        expect(zoneBox()).toBe(shown);
        await page.destroy();
        sessionStorage.clear();
        zonesDatabase.clearAllMistOverrides();

        await page.init();
        receiveTrail(trail);
        await frame();

        expect(zoneBox()).toBe(shown);
    });

    test('pcap-derived spawns, synthetic Join: a page that lost its connection keeps its players, mobs and resources', async () => {
        const [mob, node, player] = await Promise.all([['mobs', 'living-tier'], ['harvestables', 'single-spawn'], ['players', 'spawn']]
            .map(async ([folder, scenario]) => (await loadFixture(folder, scenario)).messages[0].parameters));
        const arrival = joinZone('0212');
        arrival.dictionary.parameters[9] = node['8'];
        await page.init();
        send(arrival.code, arrival.dictionary.parameters);
        for (const spawn of [mob, node, player]) send('event', spawn);
        await frame();

        receiveTrail([arrival]);
        await frame();

        const {mobs, harvestables, players} = window.handlers;
        expect([mobs.mobsList, harvestables.harvestableList, players.playersList].map(list => list.map(({id}) => id)))
            .toEqual([[mob['0']], [node['0']], [player['0']]]);
    });

    test('pcap-derived, synthetic order: a page that comes back to the same Mist keeps its plan, camps, tier and closing time', async () => {
        const {journey, mist, camps} = await seeWholeMist();

        await reloadPage();
        receiveTrail(journey);
        await frame();

        expect(zonesDatabase.getMapImageName(mist)).toBe('MISTS-013');
        expect(zonesDatabase.getMapCamps(mist)).toEqual(camps);
        expect(zoneBox()).toBe('Mist of Bonepool Marsh (T7) 🔶 ⏳ 5:50');
    });

    test('pcap-derived, synthetic zone before: a page that comes back to another zone moves to it, and its lists are emptied', async () => {
        vi.useFakeTimers({toFake: ['Date'], now: new Date('2026-12-26T21:30:00Z')});
        const player = (await loadFixture('players', 'spawn')).messages[0].parameters;
        const trail = await messagesOf('router', 'zone-trail');
        await page.init();
        send('response', joinZone('2353').dictionary.parameters);
        send('event', player);
        await frame();
        expect(window.handlers.players.playersList).toHaveLength(1);

        receiveTrail(trail);
        await frame();

        expect(window.handlers.players.playersList).toEqual([]);
        expect(zoneBox()).toBe('Mist of Bonepool Marsh 🔶 ⏳ 7:17');
        expect(Object.keys(sessionStorage).sort()).toEqual(['lastMapDisplayed']);
    });

    describe.each([
        ['solo non-lethal', 'brec-op473-solo-nonlethal', 'Mist of Brecilien 🔶'],
        ['solo lethal', 'brec-op473-solo-lethal', 'Mist of Brecilien 💀'],
        ['duo lethal', 'brec-op473-duo-lethal', 'Mist of Brecilien 💀'],
    ])('the %s Mist entrance of Brecilien', (_, scenario, shown) => {
        let choice;

        beforeEach(async () => {
            choice = await brecilienChoice(scenario);
            await page.init();
        });

        test('pcap-derived choice with the operation number of today, synthetic zones: a page opened in the Mist', async () => {
            receiveTrail([joinZone('5001'), choice, joinZone('@MISTS@chosen')]);
            await frame();

            expect(zoneBox()).toBe(shown);
        });

        test('pcap-derived choice with the operation number of today, synthetic zones: a page reloaded between the choice and the Mist', async () => {
            send('response', joinZone('5001').dictionary.parameters);
            send('request', choice.dictionary.parameters);
            await page.destroy();

            await page.init();
            receiveTrail([joinZone('5001'), choice]);
            send('response', joinZone('@MISTS@chosen').dictionary.parameters);
            await frame();

            expect(zoneBox()).toBe(shown);
        });

        test('pcap-derived choice with the operation number of today, synthetic zones: a program started in Brecilien', async () => {
            send('response', joinZone('5001').dictionary.parameters);
            await page.destroy();

            await page.init();
            receiveTrail([choice]);
            send('response', joinZone('@MISTS@chosen').dictionary.parameters);
            await frame();

            expect(zoneBox()).toBe(shown.replace(' of Brecilien', ''));
        });

        test('pcap-derived choice with the operation number of today and map request, synthetic Joins: a page kept open while the program was started again in Brecilien', async () => {
            const [, mapOfBrecilien] = await messagesOf('mists', 'map-request');
            send('response', joinZone('5001').dictionary.parameters);

            receiveTrail([choice, mapOfBrecilien]);
            send('response', joinZone('@MISTS@chosen').dictionary.parameters);
            await frame();
            expect(zoneBox()).toBe(shown.replace(' of Brecilien', ''));

            send('event', {252: EventCodes.MistsPlayerJoinedInfo, 2: '5001', 4: '5001'});
            await frame();
            expect(zoneBox()).toBe(shown);
        });

        test('pcap-derived choice with the operation number of today, synthetic zones: its PvP type holds without the zone before, through the next places and a reload', async () => {
            receiveTrail([]);
            send('request', choice.dictionary.parameters);
            const mark = shown.replace('Mist of Brecilien ', '');
            const seen = [];
            for (const zone of ['@MISTS@chosen', '@MISTSDUNGEON@next', '@MISTS@after', '@RANDOMDUNGEON@inside']) {
                send('response', joinZone(zone).dictionary.parameters);
                await frame();
                seen.push(zoneBox());
            }
            expect(seen).toEqual(['Mist', 'Knightfall Abbey', 'Mist', 'Dungeon'].map(name => `${name} ${mark}`));

            await reloadPage();
            expect(zoneBox()).toBe(`Dungeon ${mark}`);
        });
    });

    test('pcap-derived choice with the operation number of today and player, synthetic Joins: after 31 minutes in a lethal Mist, the abbey is still black and a passive player raises the alerts', async () => {
        const choice = await brecilienChoice('brec-op473-solo-lethal');
        vi.useFakeTimers({toFake: ['Date'], now: new Date('2027-01-02T12:00:00Z')});
        await page.init();
        turnAlertsOn();
        await arrive([joinZone('5001'), choice, joinZone('@MISTS@chosen')]);

        vi.setSystemTime(new Date('2027-01-02T12:31:00Z'));
        await arrive([joinZone('@MISTSDUNGEON@next'), ...await messagesOf('players', 'spawn')]);

        expect(zoneBoxLines()).toEqual(['Knightfall Abbey (Mist of Brecilien) 💀']);
        expect(alerts()).toEqual({flash: true, border: true, sound: true});
    });

    test.each([
        ['on an island', 3],
        ['during the loading screen of an island', 2],
    ])('pcap-derived zone, synthetic Joins: a page opened %s shows its name', async (_, count) => {
        const [announcement] = await messagesOf('router', 'enter-island');
        const island = joinZone(announcement.dictionary.parameters['0']);
        await page.init();

        receiveTrail([joinZone('0000'), announcement, island].slice(0, count));
        send('response', island.dictionary.parameters);
        await frame();

        expect(zoneBox()).toBe(`${zonesDatabase.zones['ISLAND-PLAYER-SWAMP-0001f'].name} (T1) 🛡️`);
    });

    test('pcap-derived island, synthetic map request: an island whose entry was not seen is called Island', async () => {
        const [announcement] = await messagesOf('router', 'enter-island');
        await page.init();

        await arrive([mapOf(announcement.dictionary.parameters['0'])]);

        expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Island ❔'));
    });

    test('synthetic Joins, pcap-derived order: a page opened in a random dungeon shows the zone it was entered from', async () => {
        await page.init();

        receiveTrail([joinZone('1355'), joinZone('@RANDOMDUNGEON@75f0cd5b-7953-47bf-b92d-d6780a345c3b')]);
        await frame();

        expect(zoneBox()).toBe('Dungeon of Greenshore Bay 💀');
    });

    test('pcap-derived player, synthetic Join: a page whose program was started again forgets its zone and empties its lists', async () => {
        const player = (await loadFixture('players', 'spawn')).messages[0].parameters;
        await page.init();
        send('response', joinZone('0220').dictionary.parameters);
        send('event', player);
        await frame();

        receiveTrail([]);

        expect(zoneBox()).toBe('Zone unknown ❔');
        expect(window.handlers.players.playersList).toEqual([]);
        await page.destroy();
        await page.init();
        expect(zoneBox()).toBe('Zone unknown ❔');
    });

    describe('a program started again while the page stays open in a Mist', () => {
        let mist;
        let camps;

        beforeEach(async () => {
            ({mist, camps} = await seeWholeMist());

            receiveTrail([]);
            await frame();
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);
        });

        test.each([
            ['', async () => {}],
            [' after a reload of the page', reloadPage],
        ])('pcap-derived, synthetic order and map request: the map of the same Mist gives back all the page knew%s', async (_, meanwhile) => {
            await meanwhile();
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

            await arrive([mapOf(mist)]);

            expect(zoneBoxLines()).toEqual(['Mist of Bonepool Marsh (T7) 🔶 ⏳ 5:50']);
            expect(zonesDatabase.getMapImageName(mist)).toBe('MISTS-013');
            expect(zonesDatabase.getMapCamps(mist)).toEqual(camps);
        });

        test('pcap-derived, synthetic order and map requests: back in a Mist left for another one, the page knows it again and a reload keeps it', async () => {
            const nextMist = (await messagesOf('router', 'zone-trail')).slice(3, 5);
            await arrive([mapOf(mist), ...nextMist]);
            receiveTrail([]);

            await arrive([mapOf(mist)]);
            expect(zoneBoxLines()).toEqual(['Mist of Bonepool Marsh (T7) 🔶 ⏳ 5:50']);

            await reloadPage();
            expect(zoneBoxLines()).toEqual(['Mist of Bonepool Marsh (T7) 🔶 ⏳ 5:50']);
        });

        test.each([
            ['a Knightfall Abbey', ['0212', '@MISTS@before', '@MISTSDUNGEON@seen'], 'Knightfall Abbey (Mist of Bonepool Marsh) 🔶'],
            ['a random dungeon', ['1355', '@RANDOMDUNGEON@seen'], 'Dungeon of Greenshore Bay 💀'],
        ])('synthetic Joins and map request: the map of %s gives back its name and its PvP type', async (_, places, shown) => {
            await arrive(places.map(joinZone));
            receiveTrail([]);
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

            await arrive([mapOf(places.at(-1))]);

            expect(zoneBoxLines()).toEqual([shown]);
        });

        test('pcap-derived, synthetic order and map request: the map of another Mist gets nothing from the one before', async () => {
            await arrive([mapOf('@MISTS@other')]);

            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));
            expect(zonesDatabase.getMapImageName('@MISTS@other')).toBeNull();
        });
    });

    test.each([
        ['a Mist', ['0000'], '@MISTS@seen', 'Mist ❔'],
        ['a random dungeon', ['0000'], '@RANDOMDUNGEON@seen', 'Dungeon ❔'],
        ['a Knightfall Abbey', ['0220', '@MISTS@before'], '@MISTSDUNGEON@seen', 'Knightfall Abbey ❔'],
    ])('synthetic Joins: %s is the first place of a program started again, and the page does not name it after its old zone', async (_, before, seen, shown) => {
        await page.init();
        for (const zone of before) send('response', joinZone(zone).dictionary.parameters);

        receiveTrail([joinZone(seen)]);

        expect(zoneBox()).toBe(shown);
    });

    test('pcap-derived player: a page in an Unknown zone that lost its connection keeps its lists', async () => {
        const player = (await loadFixture('players', 'spawn')).messages[0].parameters;
        await page.init();
        send('event', player);
        await frame();

        receiveTrail([]);

        expect(window.handlers.players.playersList).toHaveLength(1);
    });

    describe('while the PvP type is unknown', () => {
        const places = [
            ['an Unknown zone', async () => []],
            ['a Mist entered from a place the radar did not see', async () => (await messagesOf('mists', 'unseen-origin')).slice(0, 1)],
            ['a Mist reached from that one', async () => (await messagesOf('mists', 'unseen-origin')).filter(({code}) => code === 'response')],
            ['a Knightfall Abbey', async () => (await messagesOf('router', 'zone-trail-abbey')).slice(3, 4)],
            ['a random dungeon (synthetic Join)', async () => [joinZone('@RANDOMDUNGEON@75f0cd5b-7953-47bf-b92d-d6780a345c3b')]],
            ['a zone that is not in the zone data (synthetic Join)', async () => [joinZone('9999')]],
        ];

        beforeEach(async () => {
            delete window.currentMapId;
            await page.init();
            turnAlertsOn();
        });

        test.each(places)('pcap-derived: in %s only a Hostile player raises the alerts, and each is listed by its flag', async (_, messages) => {
            const [[passive], [faction], [hostile]] = await Promise.all(['spawn', 'faction-spawn', 'hostile-spawn'].map(scenario => messagesOf('players', scenario)));
            await arrive(await messages());

            await arrive([passive, faction]);
            expect(alerts()).toEqual({flash: false, border: false, sound: false});

            await arrive([hostile]);
            expect(alerts()).toEqual({flash: true, border: true, sound: true});

            PlayerListRenderer.update(window.handlers.players);
            await frame();
            const listed = id => [...document.querySelectorAll(`#${id} [data-player-id]`)].map(card => Number(card.dataset.playerId));
            expect([listed('hostileList'), listed('factionList'), listed('passiveList')])
                .toEqual([hostile, faction, passive].map(({dictionary}) => [dictionary.parameters['0']]));
        });
    });

    describe('a Mist whose origin the radar did not see', () => {
        const leadingTo = ({code, dictionary}, zone) => ({code, dictionary: {parameters: {...dictionary.parameters, 4: zone}}});

        beforeEach(async () => {
            vi.useFakeTimers({toFake: ['Date'], now: new Date('2027-01-02')});
            await page.init();
            receiveTrail([]);
        });

        test.each([
            ['yellow', 'mists', 'unseen-origin', 0, 'Mist of Falsestep Marsh 🔶'],
            ['red', 'router', 'zone-trail-red', 1, 'Mist of Bowscale Fell 💀'],
            ['black', 'router', 'zone-trail-black', 1, 'Mist of Greenshore Peninsula 💀'],
            ['black, for a Knightfall Abbey', 'router', 'zone-trail-abbey', 3, 'Knightfall Abbey (Mist of Farshore Cape) 💀'],
        ])('pcap-derived: takes the PvP type of the world zone the game names beside it, %s', async (_, folder, scenario, first, shown) => {
            const [entry, joined] = (await messagesOf(folder, scenario)).slice(first);

            await arrive([entry]);
            expect(zoneBoxLines()).toContain('PvP type unknown');

            await arrive([joined]);
            expect(zoneBoxLines()).toEqual([shown]);
        });

        test('pcap-derived, synthetic zone beside it: stays unknown when the game names Brecilien, where the player chooses', async () => {
            const [entry, joined] = await messagesOf('mists', 'unseen-origin');

            await arrive([entry, leadingTo(joined, '5001')]);

            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist of Brecilien ❔'));
        });

        test('pcap-derived, synthetic order: after the map of another zone, it is never said safe and a Hostile player raises the alerts', async () => {
            const [, mapOfLymhurst] = await messagesOf('router', 'map-request-after-world-map');
            const [, entry, joined] = await messagesOf('router', 'zone-trail-black');
            const [[passive], [hostile]] = await Promise.all(['spawn', 'hostile-spawn'].map(scenario => messagesOf('players', scenario)));
            turnAlertsOn();
            await arrive([mapOfLymhurst]);
            expect(zoneBoxLines()).toEqual(['Lymhurst (T1) 🛡️']);

            await arrive([entry]);
            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));
            await arrive([passive]);
            expect(alerts()).toEqual({flash: false, border: false, sound: false});

            await arrive([joined]);
            expect(zoneBoxLines()).toEqual(['Mist of Greenshore Peninsula 💀']);
            expect(alerts()).toEqual({flash: false, border: true, sound: false});

            await arrive([hostile]);
            expect(alerts()).toEqual({flash: true, border: true, sound: true});
        });

        test('pcap-derived, synthetic order: a Hostile player who comes before the game names the zone raises the alerts', async () => {
            const [, mapOfLymhurst] = await messagesOf('router', 'map-request-after-world-map');
            const [, entry] = await messagesOf('router', 'zone-trail-black');
            turnAlertsOn();

            await arrive([mapOfLymhurst, entry, ...await messagesOf('players', 'hostile-spawn')]);

            expect(alerts()).toEqual({flash: true, border: true, sound: true});
        });

        test.each([
            ['reloaded', reloadPage],
            ['that lost its connection', async () => {}],
        ])('pcap-derived, synthetic order: a page %s in the zone the map gave is not surer of it', async (_, interrupt) => {
            const [, mapOfLymhurst] = await messagesOf('router', 'map-request-after-world-map');
            const [, entry, joined] = await messagesOf('router', 'zone-trail-black');
            await arrive([mapOfLymhurst]);
            await interrupt();
            receiveTrail([mapOfLymhurst]);

            await arrive([entry]);
            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));

            await arrive([joined]);
            expect(zoneBoxLines()).toEqual(['Mist of Greenshore Peninsula 💀']);
        });

        test('pcap-derived, synthetic order: the origin seen by the radar is not changed by the zone the game names', async () => {
            const [world, entry] = await messagesOf('router', 'zone-trail');
            const [, , joined] = await messagesOf('router', 'zone-trail-black');

            await arrive([world, entry, joined]);

            expect(zoneBoxLines()).toEqual(['Mist of Bonepool Marsh 🔶']);
        });

        test('pcap-derived: the Mist reached from it keeps its origin, after a reload too', async () => {
            const [entry, joined, , nextEntry] = await messagesOf('mists', 'unseen-origin');
            await arrive([entry, joined, nextEntry]);
            expect(zoneBoxLines()).toEqual(['Mist of Falsestep Marsh 🔶']);

            await reloadPage();
            expect(zoneBoxLines()).toEqual(['Mist of Falsestep Marsh 🔶']);
        });

        test('pcap-derived map request, synthetic Join: a random dungeon still takes the PvP type of the zone its map gave', async () => {
            const [, mapOfZone] = await messagesOf('router', 'map-request-black');
            await arrive([mapOfZone, joinZone('@RANDOMDUNGEON@inside')]);

            expect(zoneBoxLines()).toEqual(['Dungeon of Widemoor Woods 💀']);
        });
    });

    describe('a clue to the PvP type of a Mist', () => {
        const clues = {};

        beforeEach(async () => {
            vi.useFakeTimers({toFake: ['Date'], now: new Date('2027-01-02')});
            vi.stubGlobal('mobsDatabase', loadRealMobsDatabase());
            const [yellow, soloBlack, duoBlack, tiers] = await Promise.all(['clue-yellow', 'clue-solo-black', 'clue-duo-black', 'faction-mobs'].map(scenario => messagesOf('mists', scenario)));
            Object.assign(clues, {
                mapOfMist: yellow[2],
                yellowWisp: yellow[4], blackWisp: soloBlack[3], duoBlackWisp: duoBlack[1],
                tier5Mob: yellow[3], tier6Mob: tiers[1], tier7Mob: tiers[3], tier8Mob: soloBlack[1],
                nextMist: yellow[5], nextMistJoined: yellow[6],
            });
            await page.init();
            receiveTrail([]);
        });

        const meet = (...names) => arrive(names.map(name => clues[name]));

        test.each([
            ['a yellow wisp', 'yellowWisp', 'Mist 🔶'],
            ['a solo black wisp', 'blackWisp', 'Mist 💀'],
            ['a duo black wisp', 'duoBlackWisp', 'Mist 💀'],
            ['a faction mob of tier 5', 'tier5Mob', 'Mist (T5) 🔶'],
            ['a faction mob of tier 8', 'tier8Mob', 'Mist (T8) 💀'],
        ])('pcap-derived, synthetic order: %s tells it', async (_, clue, shown) => {
            await meet('mapOfMist');
            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));

            await meet(clue);

            expect(zoneBoxLines()).toEqual([shown]);
        });

        test.each([
            [6, 'tier6Mob', 'Mist (T6) ❔'],
            [7, 'tier7Mob', 'Mist (T7) ❔'],
        ])('pcap-derived, synthetic order: a faction mob of tier %i tells nothing', async (_, mob, shown) => {
            await meet('mapOfMist', mob);

            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn(shown));
        });

        test.each([
            ['a yellow wisp, before a black one and a mob of tier 8', ['yellowWisp', 'blackWisp', 'tier8Mob'], 'Mist (T8) 🔶'],
            ['a mob of tier 8, before a yellow wisp and a mob of tier 5', ['tier8Mob', 'yellowWisp', 'tier5Mob'], 'Mist (T8) 💀'],
        ])('pcap-derived, synthetic order: the first clue wins, %s', async (_, seen, shown) => {
            await meet('mapOfMist', ...seen);

            expect(zoneBoxLines()).toEqual([shown]);
        });

        test('pcap-derived, synthetic order: a wisp in a zone of the world names the Mist it leads to, so it tells nothing of the zone nor of the Mist entered next', async () => {
            const [mapOfZone] = await messagesOf('router', 'map-request-red');
            await arrive([mapOfZone]);

            await meet('yellowWisp');
            expect(zoneBoxLines()).toEqual(['Stumprot Swamp (T6) ⚔️']);

            await meet('nextMist');
            expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));
        });

        test.each([
            ['black', 'zone-trail-black', 'yellowWisp', 'Mist of Greenshore Peninsula 💀'],
            ['yellow', 'zone-trail', 'blackWisp', 'Mist of Bonepool Marsh 🔶'],
        ])('pcap-derived, synthetic order: a Mist entered from a %s zone keeps the PvP type of its origin', async (_, scenario, clue, shown) => {
            const [world, entry] = await messagesOf('router', scenario);
            await arrive([world, entry]);

            await meet(clue);

            expect(zoneBoxLines()).toEqual([shown]);
        });

        test.each([
            ['non-lethal', 'a black wisp', 'brec-op473-solo-nonlethal', 'blackWisp', 'Mist 🔶'],
            ['lethal', 'a yellow wisp', 'brec-op473-solo-lethal', 'yellowWisp', 'Mist 💀'],
        ])('pcap-derived choice with the operation number of today, synthetic order: the %s choice made in Brecilien wins over %s', async (_, __, scenario, clue, shown) => {
            await arrive([await brecilienChoice(scenario)]);

            await meet('nextMist', clue);

            expect(zoneBoxLines()).toEqual([shown]);
        });

        test('pcap-derived: the next Mist keeps it, before and after the game names the origin', async () => {
            await meet('mapOfMist', 'yellowWisp', 'nextMist');
            expect(zoneBoxLines()).toEqual(['Mist 🔶']);

            await meet('nextMistJoined');
            expect(zoneBoxLines()).toEqual(['Mist of Yew Wood 🔶']);
        });

        test('pcap-derived clue, synthetic Joins: the abbey and the way back keep it, through a reload of the page', async () => {
            await meet('mapOfMist', 'blackWisp');
            await arrive([joinZone('@MISTSDUNGEON@abbey')]);
            expect(zoneBoxLines()).toEqual(['Knightfall Abbey 💀']);

            await reloadPage();
            expect(zoneBoxLines()).toEqual(['Knightfall Abbey 💀']);

            await arrive([joinZone('@MISTS@back')]);
            expect(zoneBoxLines()).toEqual(['Mist 💀']);
        });

        test('pcap-derived: a page reloaded in the Mist keeps it', async () => {
            await meet('mapOfMist', 'tier5Mob');

            await reloadPage();
            receiveTrail([clues.mapOfMist]);

            expect(zoneBoxLines()).toEqual(['Mist (T5) 🔶']);
        });

        test('pcap-derived, synthetic order: it turns black, and the passive player already there counts for the border, without a late sound or flash', async () => {
            turnAlertsOn();
            await meet('mapOfMist');
            await arrive(await messagesOf('players', 'spawn'));
            expect(alerts()).toEqual({flash: false, border: false, sound: false});

            await meet('blackWisp');

            expect(alerts()).toEqual({flash: false, border: true, sound: false});
        });

        describe('on a page that comes back after the player moved on', () => {
            const [firstMist, abbey, nextMist] = ['@MISTS@first', '@MISTSDUNGEON@abbey', '@MISTS@next'].map(joinZone);
            const namedBrecilien = {code: 'event', dictionary: {parameters: {252: EventCodes.MistsPlayerJoinedInfo, 2: '5001', 4: '5001'}}};

            test('pcap-derived map request and clue, synthetic Join: a Mist known from its map, then the abbey entered while the settings were open', async () => {
                await meet('mapOfMist', 'blackWisp');

                await reloadPage();
                receiveTrail([clues.mapOfMist, abbey, namedBrecilien]);

                expect(zoneBoxLines()).toEqual(['Knightfall Abbey (Mist of Brecilien) 💀']);
            });

            test('pcap-derived clue, synthetic Joins: a Mist entered from Brecilien, then two places entered while the settings were open', async () => {
                await arrive([joinZone('5001'), firstMist]);
                await meet('blackWisp');

                await reloadPage();
                receiveTrail([joinZone('5001'), firstMist, namedBrecilien, abbey, namedBrecilien, nextMist, namedBrecilien]);

                expect(zoneBoxLines()).toEqual(['Mist of Brecilien 💀']);
            });

            test('pcap-derived clue and player, synthetic Joins: a page left open empties its lists, as if it had seen the change', async () => {
                await meet('mapOfMist', 'blackWisp');
                await arrive(await messagesOf('players', 'spawn'));

                receiveTrail([clues.mapOfMist, abbey]);

                expect(zoneBoxLines()).toEqual(['Knightfall Abbey 💀']);
                expect(window.handlers.players.playersList).toEqual([]);
            });

            test('pcap-derived clue and player, synthetic Joins: a page already in the Mist the player came back to keeps its lists', async () => {
                const [player] = await messagesOf('players', 'spawn');
                await arrive([joinZone('5001'), firstMist, clues.tier8Mob, player]);

                receiveTrail([joinZone('5001'), firstMist, abbey, firstMist]);

                expect(zoneBoxLines()).toEqual(['Mist of Brecilien (T8) 💀']);
                expect(window.handlers.players.playersList).toHaveLength(1);
            });
        });

        describe('in a Mist entered from Brecilien whose choice was not seen', () => {
            beforeEach(() => arrive([joinZone('5001'), joinZone('@MISTS@first')]));

            test('pcap-derived players, synthetic Joins: it is never said safe, and only a Hostile player raises the alerts', async () => {
                const [[passive], [hostile]] = await Promise.all(['spawn', 'hostile-spawn'].map(scenario => messagesOf('players', scenario)));
                turnAlertsOn();
                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist of Brecilien ❔'));

                await arrive([passive]);
                expect(alerts()).toEqual({flash: false, border: false, sound: false});

                await arrive([hostile]);
                expect(alerts()).toEqual({flash: true, border: true, sound: true});
            });

            test('pcap-derived clue, synthetic Joins: the first clue tells it and the name stays, in the next Mist and after a reload', async () => {
                await meet('blackWisp');
                expect(zoneBoxLines()).toEqual(['Mist of Brecilien 💀']);

                await arrive([joinZone('@MISTS@second')]);
                expect(zoneBoxLines()).toEqual(['Mist of Brecilien 💀']);

                await reloadPage();
                expect(zoneBoxLines()).toEqual(['Mist of Brecilien 💀']);
            });

            test('pcap-derived zone named by the game, synthetic Joins: a yellow zone named after the entry tells it', async () => {
                const [, joined] = await messagesOf('mists', 'unseen-origin');

                await arrive([joined]);

                expect(zoneBoxLines()).toEqual(['Mist of Falsestep Marsh 🔶']);
            });

            test.each([
                ['a random dungeon', '@RANDOMDUNGEON@inside', 'Dungeon of Brecilien ❔'],
                ['a Knightfall Abbey', '@MISTSDUNGEON@inside', 'Knightfall Abbey (Mist of Brecilien) ❔'],
            ])('synthetic Joins: it stays unknown in %s opened there, after a reload, and back in a Mist', async (_, zone, shown) => {
                await arrive([joinZone(zone)]);
                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn(shown));

                await reloadPage();
                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn(shown));

                await arrive([joinZone('@MISTS@back')]);
                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist of Brecilien ❔'));
            });
        });

        describe('seen before the map was opened', () => {
            test.each([
                ['yellow', 'clue-yellow', 'Mist (T5) 🔶', 'MISTS-011'],
                ['black', 'clue-solo-black', 'Mist (T8) 💀', 'MISTS-010'],
            ])('pcap-derived: in a %s Mist it counts as soon as the map names the Mist, with the tier and the plan, and a reload keeps them', async (_, scenario, shown, plan) => {
                const [landmark, mob, map] = await messagesOf('mists', scenario);
                await arrive([landmark, mob]);
                expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

                await arrive([map]);
                expect(zoneBoxLines()).toEqual([shown]);
                expect(zonesDatabase.getMapImageName(map.dictionary.parameters['0'])).toBe(plan);

                await reloadPage();
                expect(zoneBoxLines()).toEqual([shown]);
                expect(zonesDatabase.getMapImageName(map.dictionary.parameters['0'])).toBe(plan);
            });

            test('pcap-derived, synthetic order: the tier, the plan and the camps are those of a Mist whose map was opened first', async () => {
                const mist = clues.mapOfMist.dictionary.parameters['0'];

                await arrive([...await messagesOf('mists', 'camp'), clues.mapOfMist]);

                expect(zoneBoxLines()).toEqual(['Mist (T5) 🔶']);
                expect(zonesDatabase.getMapImageName(mist)).toBe('MISTS-013');
                expect(zonesDatabase.getMapCamps(mist)).toEqual([{imageName: 'MISTS-M-PVE-UND-CAMP-03-16', x: -5, y: -15, side: 160, turns: 0}]);
            });

            test('pcap-derived, synthetic order: the first clue wins there too', async () => {
                await meet('blackWisp', 'yellowWisp', 'mapOfMist', 'yellowWisp');

                expect(zoneBoxLines()).toEqual(['Mist 💀']);
            });

            test('pcap-derived, synthetic order: it is forgotten when the player enters a Mist, on the same connection too', async () => {
                await meet('tier8Mob', 'blackWisp', 'nextMist');

                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));
            });

            test('pcap-derived, synthetic order: it is forgotten when the map names a zone of the world', async () => {
                const [mapOfZone] = await messagesOf('router', 'map-request-red');

                await meet('tier8Mob', 'yellowWisp');
                await arrive([mapOfZone]);
                expect(zoneBoxLines()).toEqual(['Stumprot Swamp (T6) ⚔️']);

                await meet('nextMist');
                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));
            });

            test('pcap-derived, synthetic order: a page that lost its connection cannot tell that the player stayed, and waits for the wisp to spawn again', async () => {
                await meet('yellowWisp');
                receiveTrail([]);
                await meet('mapOfMist');
                expect(zoneBoxLines()).toEqual(pvpTypeUnknownIn('Mist ❔'));

                await meet('yellowWisp');

                expect(zoneBoxLines()).toEqual(['Mist 🔶']);
            });

            test('pcap-derived, synthetic order: the map names a black Mist, and the passive player already there counts for the border, without a late sound or flash', async () => {
                turnAlertsOn();
                await arrive(await messagesOf('players', 'spawn'));
                await meet('blackWisp');
                expect(alerts()).toEqual({flash: false, border: false, sound: false});

                await meet('mapOfMist');

                expect(alerts()).toEqual({flash: false, border: true, sound: false});
            });
        });
    });

    describe('the map opened in an Unknown zone', () => {
        test.each([
            ['a red zone', 'router', 'map-request-red', ['Stumprot Swamp (T6) ⚔️']],
            ['a Mist', 'mists', 'map-request', pvpTypeUnknownIn('Mist ❔')],
        ])('pcap-derived: gives the zone in %s, and the radar no longer asks for it', async (_, folder, scenario, shown) => {
            await page.init();
            receiveTrail([]);
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

            await arrive((await messagesOf(folder, scenario)).slice(0, 1));

            expect(zoneBoxLines()).toEqual(shown);
        });

        test('pcap-derived: once the zone is known, the map of another zone changes nothing', async () => {
            await page.init();
            receiveTrail([]);

            await arrive(await messagesOf('mists', 'map-request'));

            expect(zoneBoxLines()[0]).toBe('Mist ❔');
        });

        test('pcap-derived: a map opened from the world map gives nothing, the next one counts once the world map is closed', async () => {
            const [opened, otherZone, closed, ownZone] = await messagesOf('router', 'map-request-after-world-map');
            await page.init();
            receiveTrail([]);

            await arrive([opened, otherZone]);
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

            await arrive([closed]);
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

            await arrive([ownZone]);
            expect(zoneBoxLines()).toEqual(['Thetford (T1) 🛡️']);
        });

        test('pcap-derived: a radar started with the world map already open takes the zone picked there, and is right again at the next zone change', async () => {
            const [, otherZone, closed, zoneChange, join] = await messagesOf('router', 'map-request-world-map-open');
            await page.init();
            receiveTrail([]);

            await arrive([otherZone, closed]);
            expect(zoneBoxLines()).toEqual(['Aspenwood (T5) 🔶']);

            await arrive([zoneChange]);
            expect(zoneBoxLines()).toEqual(['Lymhurst (T1) 🛡️']);

            await arrive([join]);
            expect(zoneBoxLines()).toEqual(['Lymhurst (T1) 🛡️']);
        });

        test('pcap-derived, synthetic position: the players, mobs, resources and chests already on the radar stay', async () => {
            const [[mob], [node], [player], camp] = await Promise.all([['mobs', 'living-tier'], ['harvestables', 'single-spawn'], ['players', 'spawn'], ['mists', 'camp']]
                .map(([folder, scenario]) => messagesOf(folder, scenario)));
            const chest = camp.at(-1);
            await page.init();
            receiveTrail([]);
            send('request', {253: OperationCodes.Move, 1: node.dictionary.parameters['8']});
            await arrive([mob, node, player, chest]);

            await arrive(await messagesOf('router', 'map-request-red'));

            const {mobs, harvestables, players, chests} = window.handlers;
            expect([mobs.mobsList, harvestables.harvestableList, players.playersList, chests.chestsList].map(list => list.map(({id}) => id)))
                .toEqual([mob, node, player, chest].map(({dictionary}) => [dictionary.parameters['0']]));
        });

        test('pcap-derived: in a black zone the passive player already there counts for the border, without a late sound or flash', async () => {
            const [player, request] = await messagesOf('router', 'map-request-black');
            await page.init();
            turnAlertsOn();
            receiveTrail([]);

            await arrive([player]);
            expect(alerts()).toEqual({flash: false, border: false, sound: false});

            await arrive([request]);
            expect(zoneBox()).toBe('Widemoor Woods (T6) 💀');
            expect(alerts()).toEqual({flash: false, border: true, sound: false});
        });

        const playersListed = () => window.handlers.players.playersList.map(({id}) => id);

        test('pcap-derived, synthetic order: a page that lost its connection keeps its zone and its lists', async () => {
            const [player] = await messagesOf('router', 'map-request-black');
            const [, anotherMap] = await messagesOf('mists', 'map-request');
            const trail = [...await messagesOf('router', 'map-request-after-world-map'), anotherMap];
            await page.init();
            receiveTrail([]);
            await arrive([player, ...trail]);

            receiveTrail(trail);
            await frame();

            expect(zoneBoxLines()).toEqual(['Thetford (T1) 🛡️']);
            expect(playersListed()).toEqual([player.dictionary.parameters['0']]);
        });

        test('pcap-derived, synthetic Join: a page that kept another zone moves to the one the map gave, and its lists are emptied', async () => {
            const [player] = await messagesOf('router', 'map-request-black');
            await page.init();
            send('response', joinZone('0000').dictionary.parameters);
            await arrive([player]);

            receiveTrail(await messagesOf('router', 'map-request-red'));

            expect(zoneBoxLines()).toEqual(['Stumprot Swamp (T6) ⚔️']);
            expect(playersListed()).toEqual([]);
        });

        test('pcap-derived: a page opened while the world map is open waits for it to close, like the page that saw it open', async () => {
            const [opened, otherZone, closed, ownZone] = await messagesOf('router', 'map-request-after-world-map');
            await page.init();
            receiveTrail([opened]);

            await arrive([otherZone]);
            expect(zoneBoxLines()).toEqual(ZONE_UNKNOWN);

            await arrive([closed, ownZone]);
            expect(zoneBoxLines()).toEqual(['Thetford (T1) 🛡️']);
        });

        test('pcap-derived: a page left open with the world map open takes the same map as a page opened after the program was started again', async () => {
            const [opened, otherZone] = await messagesOf('router', 'map-request-after-world-map');
            await page.init();
            receiveTrail([]);
            await arrive([opened]);

            receiveTrail([]);
            await arrive([otherZone]);

            expect(zoneBoxLines()).toEqual(['Lymhurst (T1) 🛡️']);
        });
    });
});

describe('line of the Route', () => {
    test('pcap-derived: entering Dusklight Fen asks for its ground beside the display, leaving the page stops the calculation under way', async () => {
        const contexts = installRecordingContext();
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        const {messages} = await loadFixture('router', 'thetford-to-falsestep-marsh');
        const [, join] = messages.filter(({parameters}) => parameters['253'] === OperationCodes.Join);
        await page.init();
        expect(workers).toEqual([]);
        settingsSync.set('settingRouteDestination', '0220');

        send('response', {253: 0});
        send('response', join.parameters);
        await frame();
        window.radarRenderer.update();

        expect(workers.map(({path, options}) => [path, options])).toEqual([['/scripts/data/GroundRouteWorker.js', {type: 'module'}]]);
        expect(workers[0].postMessage.mock.calls.map(([request]) => request)).toEqual([
            {name: '0206', bounds: {min: [-415, -415], max: [415, 415]}, exit: {x: -150.5, y: -380.5}, attackers: [], campEntered: null},
        ]);
        expect(workers[0].terminate).not.toHaveBeenCalled();

        await page.destroy();

        expect(workers[0].terminate).toHaveBeenCalledTimes(1);
        contexts.mockRestore();
    });

    test('pcap-derived: two enemies come in sight at the door of Sleetwater Basin, the page asks for a way around them within 1.5 s', async () => {
        vi.useFakeTimers({toFake: ['setInterval', 'clearInterval']});
        vi.stubGlobal('mobsDatabase', loadRealMobsDatabase());
        const contexts = installRecordingContext();
        zonesDatabase.zones = loadRealZonesDatabase().zones;
        const [join, ...others] = (await loadFixture('router', 'enemies-at-the-door-of-sleetwater-basin')).messages;
        await page.init();
        settingsSync.set('settingRouteDestination', '0203');
        send('response', join.parameters);
        window.radarRenderer.update();
        const {calls} = workers[0].postMessage.mock;
        const [[{exit}, [answer]]] = calls;
        answer.postMessage({spread: spreadFrom(loadRealGround('0201'), exit, []), ms: 24});
        await vi.waitFor(() => expect(window.handlers.route.isGroundKnown).toBe(true));
        for (const {kind, parameters} of others.filter(({kind}) => kind === 'event').slice(0, 6)) send(kind, parameters);
        await frame();
        expect(calls).toHaveLength(1);

        vi.advanceTimersByTime(1500);

        expect(calls.slice(1).map(([{attackers}]) => attackers.map(({aggro}) => aggro))).toEqual([[5, 5]]);
        contexts.mockRestore();
    });
});
