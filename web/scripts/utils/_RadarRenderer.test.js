// synthetic + pcap-derived: the first describe stubs entity shapes to reach the living/static filter gate; the second
// replays real NewMob payloads through MobsHandler so the living path is proven on decoded state, not on a hand-built mob.

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';

const {registryDefault} = await vi.hoisted(() => import('./SettingsRegistry.js'));

vi.mock('./SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        getJSON: vi.fn(() => null),
        getNumber: vi.fn(key => registryDefault(key)),
    },
}));
vi.mock('./CanvasManager.js', () => ({
    CanvasManager: class { initialize() { return {contexts: {}}; } destroy() {} },
}));
vi.mock('../data/ZonesDatabase.js', () => ({default: {zones: {}}, ZonesDatabase: class {}}));

const {RadarRenderer} = await import('./RadarRenderer.js');
const {EnemyType} = await import('../handlers/MobsHandler.js');
const {HarvestablesHandler} = await import('../handlers/HarvestablesHandler.js');
const {DrawingUtils} = await import('./DrawingUtils.js');
const settingsSync = (await import('./SettingsSync.js')).default;

function makeRenderer({harvestableList = [], mobsList = []} = {}) {
    return new RadarRenderer({
        handlers: {
            harvestablesHandler: {harvestableList},
            mobsHandler: {mobsList},
        },
        drawings: {},
        drawingUtils: {detectClusters: vi.fn(() => [])},
    });
}

function allTrue() {
    return {e0: Array(8).fill(true), e1: Array(8).fill(true), e2: Array(8).fill(true), e3: Array(8).fill(true), e4: Array(8).fill(true)};
}

function allFalse() {
    return {e0: Array(8).fill(false), e1: Array(8).fill(false), e2: Array(8).fill(false), e3: Array(8).fill(false), e4: Array(8).fill(false)};
}

describe('RadarRenderer._collectClusterCandidates', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        delete window.EnemyType;
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
    });

    // @verified 2026-04-24: pure-static harvestable with Static settings off is dropped from cluster input so
    // cluster rings stop surrounding entities the drawings already skip (Important #1 in PR #82 review).
    test('pure static harvestable with Static off is excluded from cluster candidates', () => {
        settingsSync.getJSON.mockImplementation(key => key === 'settingResourcesStaticFiber' ? allFalse() : null);
        const renderer = makeRenderer({
            harvestableList: [{id: 1, stringType: 'Fiber', tier: 4, rareState: 0, mobileTypeId: -1, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(0);
    });

    // @verified 2026-04-24: pure-static harvestable with Static on is kept.
    test('pure static harvestable with Static on is kept in cluster candidates', () => {
        settingsSync.getJSON.mockImplementation(key => key === 'settingResourcesStaticFiber' ? allTrue() : null);
        const renderer = makeRenderer({
            harvestableList: [{id: 1, stringType: 'Fiber', tier: 4, rareState: 0, mobileTypeId: -1, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(1);
    });

    // @verified 2026-04-24: living harvestable (mobileTypeId=real typeId) consults Living key, not Static.
    test('living harvestable with Living on but Static off is kept', () => {
        settingsSync.getJSON.mockImplementation(key => {
            if (key === 'settingResourcesLivingFiber') return allTrue();
            if (key === 'settingResourcesStaticFiber') return allFalse();
            return null;
        });
        const renderer = makeRenderer({
            harvestableList: [{id: 2, stringType: 'Fiber', tier: 4, rareState: 0, mobileTypeId: 529, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(1);
    });

    // @verified 2026-08-02: living mob with Living on reaches the cluster input, so cluster rings surround
    // living resources the same way they surround static ones.
    test('living mob with Living on is kept in cluster candidates', () => {
        settingsSync.getJSON.mockImplementation(key => {
            if (key === 'settingResourcesLivingFiber') return allTrue();
            if (key === 'settingResourcesStaticFiber') return allFalse();
            return null;
        });
        const renderer = makeRenderer({
            mobsList: [{id: 11, name: 'Fiber', tier: 4, enchantmentLevel: 0, type: EnemyType.LivingHarvestable, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(1);
    });

    // @verified 2026-08-02: skinnable living mob (Hide) with Living on reaches the cluster input.
    test('living skinnable mob with Living on is kept in cluster candidates', () => {
        settingsSync.getJSON.mockImplementation(key => key === 'settingResourcesLivingHide' ? allTrue() : null);
        const renderer = makeRenderer({
            mobsList: [{id: 12, name: 'Hide', tier: 6, enchantmentLevel: 2, type: EnemyType.LivingSkinnable, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(1);
    });

    // @verified 2026-04-24: living mob with Living off is excluded even if Static is on, matching MobsDrawing.
    test('living mob with Living off is excluded from cluster candidates', () => {
        settingsSync.getJSON.mockImplementation(key => {
            if (key === 'settingResourcesLivingFiber') return allFalse();
            if (key === 'settingResourcesStaticFiber') return allTrue();
            return null;
        });
        const renderer = makeRenderer({
            mobsList: [{id: 10, name: 'Fiber', tier: 4, enchantmentLevel: 0, type: EnemyType.LivingHarvestable, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(0);
    });

    // @verified 2026-04-24: hostile (non-living) mob is never considered a cluster candidate regardless of settings.
    test('hostile mob is excluded from cluster candidates', () => {
        settingsSync.getJSON.mockReturnValue(allTrue());
        const renderer = makeRenderer({
            mobsList: [{id: 20, name: 'T5_MOB_KEEPER', tier: 5, enchantmentLevel: 0, type: EnemyType.Enemy, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(0);
    });

    // @verified 2026-04-24: batch-spawn sentinel mobileTypeId=null routes as pure-static.
    test('batch-spawn harvestable (mobileTypeId=null) is gated by Static setting', () => {
        settingsSync.getJSON.mockImplementation(key => key === 'settingResourcesStaticFiber' ? allTrue() : null);
        const renderer = makeRenderer({
            harvestableList: [{id: 3, stringType: 'Fiber', tier: 4, rareState: 0, mobileTypeId: null, hX: 1, hY: 1}],
        });

        expect(renderer._collectClusterCandidates()).toHaveLength(1);
    });
});

const LIVING_KEYS = [
    'settingResourcesLivingHide',
    'settingResourcesLivingWood',
    'settingResourcesLivingRock',
    'settingResourcesLivingOre',
    'settingResourcesLivingFiber',
];

describe('RadarRenderer._collectClusterCandidates on decoded MobsHandler state', () => {
    let mobsList;

    beforeEach(async () => {
        vi.clearAllMocks();
        delete window.EnemyType;
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();

        const {MobsHandler} = await import('../handlers/MobsHandler.js');
        const handler = new MobsHandler();
        const fixture = await loadFixture('mobs', 'living-tier');
        for (const message of fixture.messages) {
            handler.NewMobEvent(normalizeParams(message.parameters));
        }

        mobsList = handler.mobsList;
    });

    // @verified 2026-08-02: the 19 living resources decoded from the capture (Hide, Log, Rock, Ore, Fiber, T1-T5)
    // all reach the cluster input when every Living setting is on. The synthetic cases above passed while this path
    // returned nothing, because the filter read a global the tests set themselves and production never did.
    test('every living resource from a real capture reaches the cluster input', () => {
        settingsSync.getJSON.mockImplementation(key => LIVING_KEYS.includes(key) ? allTrue() : null);
        const renderer = makeRenderer({mobsList});

        const living = mobsList.filter(
            m => m.type === EnemyType.LivingHarvestable || m.type === EnemyType.LivingSkinnable
        );

        expect(living).toHaveLength(30);
        expect(renderer._collectClusterCandidates()).toHaveLength(30);
    });

    // @verified 2026-09-03: per-family gating holds on decoded state. The 2026-09-03 capture carries 10 Hide,
    // 4 Log, 8 Rock, 4 Ore, 4 Fiber, so enabling one family admits exactly that family.
    test.each([
        ['settingResourcesLivingHide', 'Hide', 10],
        ['settingResourcesLivingWood', 'Log', 4],
        ['settingResourcesLivingRock', 'Rock', 8],
        ['settingResourcesLivingOre', 'Ore', 4],
        ['settingResourcesLivingFiber', 'Fiber', 4],
    ])('%s alone admits only the %s living resources (%i)', (settingKey, family, expected) => {
        settingsSync.getJSON.mockImplementation(key => key === settingKey ? allTrue() : null);
        const renderer = makeRenderer({mobsList});

        const candidates = renderer._collectClusterCandidates();

        expect(candidates).toHaveLength(expected);
        expect(candidates.every(c => c.name === family)).toBe(true);
    });

    // @verified 2026-08-02: the same decoded state yields no candidate when every Living setting is off.
    test('living resources from a real capture are dropped when Living is off', () => {
        settingsSync.getJSON.mockImplementation(key => LIVING_KEYS.includes(key) ? allFalse() : null);
        const renderer = makeRenderer({mobsList});

        expect(renderer._collectClusterCandidates()).toHaveLength(0);
    });
});

describe('RadarRenderer cluster errors', () => {
    function clusterRenderer(drawingUtils) {
        const renderer = new RadarRenderer({handlers: {}, drawings: {}, drawingUtils});
        renderer.contexts = {drawCanvas: {}};
        renderer.canvasManager = {clearDynamicLayers: vi.fn()};
        renderer.renderUI = vi.fn();
        return renderer;
    }

    beforeEach(() => {
        vi.clearAllMocks();
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        settingsSync.getBool.mockImplementation(() => true);
    });

    test('a failed cluster pass logs under HARVESTABLES', () => {
        clusterRenderer({detectClusters: vi.fn(() => { throw new Error('boom'); })}).render();
        expect(window.logger.error).toHaveBeenCalledWith('HARVESTABLES', 'cluster_compute_failed', expect.any(Error));
    });

    test('a failed cluster info box logs under HARVESTABLES', () => {
        clusterRenderer({
            detectClusters: vi.fn(() => [{count: 2}]),
            drawClusterRingsFromCluster: vi.fn(),
            drawClusterInfoBox: vi.fn(() => { throw new Error('boom'); }),
        }).render();
        expect(window.logger.error).toHaveBeenCalledWith('HARVESTABLES', 'cluster_draw_failed', expect.any(Error));
    });
});

describe('RadarRenderer frame scheduling', () => {
    test('renders immediately when the local player moves while hidden in PiP', () => {
        const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
        const previousPipManager = window.pipManager;
        Object.defineProperty(document, 'hidden', {configurable: true, value: true});

        try {
            const renderer = makeRenderer();
            renderer.isRunning = true;
            renderer.update = vi.fn();
            renderer.render = vi.fn();
            window.pipManager = {isActive: true, onRadarRendered: vi.fn()};

            renderer.setLocalPlayerPosition(12, 34);

            expect(renderer.update).toHaveBeenCalledOnce();
            expect(renderer.render).toHaveBeenCalledOnce();
            expect(window.pipManager.onRadarRendered).toHaveBeenCalledOnce();
        } finally {
            if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor);
            else delete document.hidden;
            if (previousPipManager === undefined) delete window.pipManager;
            else window.pipManager = previousPipManager;
        }
    });

    test('renders on a timer while hidden and resumes animation frames when visible', () => {
        const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
        const previousPipManager = window.pipManager;
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 7));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        Object.defineProperty(document, 'hidden', {configurable: true, value: true});

        try {
            const renderer = makeRenderer();
            renderer.update = vi.fn();
            renderer.render = vi.fn();
            window.pipManager = {onRadarRendered: vi.fn()};

            renderer.start();
            expect(requestAnimationFrame).not.toHaveBeenCalled();

            vi.advanceTimersByTime(250);

            expect(renderer.update).toHaveBeenCalledOnce();
            expect(renderer.render).toHaveBeenCalledOnce();
            expect(window.pipManager.onRadarRendered).toHaveBeenCalledOnce();

            Object.defineProperty(document, 'hidden', {configurable: true, value: false});
            document.dispatchEvent(new Event('visibilitychange'));

            expect(requestAnimationFrame).toHaveBeenCalledOnce();
            expect(renderer.backgroundTimerId).toBeNull();
            renderer.stop();
        } finally {
            vi.useRealTimers();
            vi.unstubAllGlobals();
            if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor);
            else delete document.hidden;
            if (previousPipManager === undefined) delete window.pipManager;
            else window.pipManager = previousPipManager;
        }
    });
});

describe('cluster stacks total from the game data yields', () => {
    test('@verified 2026-11-15: synthetic: two real static spawns set to T1 WOOD nodes at charge level 2 through the real handler draw a stacks total of 4', async () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        settingsSync.getJSON.mockImplementation(key => key === 'settingResourcesStaticWood' ? allTrue() : null);
        const fx = await loadFixture('harvestables', 'single-spawn');
        const base = normalizeParams(fx.messages.find(m => m.parameters['6'] === -1).parameters);
        const handler = new HarvestablesHandler(null);
        for (const id of [9001, 9002]) handler.newHarvestableObject(id, {...base, 0: id, 5: 0, 7: 1, 10: 2, 11: 0});
        for (const h of handler.getHarvestableList()) { h.hX = 10; h.hY = 10; }

        const drawingUtils = new DrawingUtils();
        drawingUtils.transformPoint = (x, y) => ({x, y});
        drawingUtils.getZoomLevel = () => 1;
        drawingUtils.getCanvasScale = () => 1;
        const renderer = new RadarRenderer({
            handlers: {harvestablesHandler: handler, mobsHandler: {mobsList: []}},
            drawings: {},
            drawingUtils,
        });
        const clusters = drawingUtils.detectClusters(renderer._collectClusterCandidates(), 30, 2);
        const ctx = createRecordingContext({});
        drawingUtils.drawClusterInfoBox(ctx, clusters[0]);

        expect(clusters).toHaveLength(1);
        expect(ctx.calls.filter(c => c[0] === 'fillText').map(c => c[1].split(' ')[0])).toContain('4');
    });
});
