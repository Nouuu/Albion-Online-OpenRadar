import {describe, test, expect, beforeAll, beforeEach, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import * as EventRouter from './EventRouter.js';
import {EventCodes} from '../utils/EventCodes.js';
import {OperationCodes} from '../utils/OperationCodes.js';
import {loadCast} from '../__fixtures__/fishingCast.js';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {HarvestablesHandler} from '../handlers/HarvestablesHandler.js';
import {MobsHandler} from '../handlers/MobsHandler.js';
import {PlayersHandler} from '../handlers/PlayersHandler.js';

const here = dirname(fileURLToPath(import.meta.url));
const zonesJsonPath = join(here, '..', '..', 'ao-bin-dumps', 'zones.json');

beforeAll(() => {
    zonesDatabase.zones = JSON.parse(readFileSync(zonesJsonPath, 'utf8'));
});

describe('EventRouter', () => {
    let handlers;
    let map;
    let radarRenderer;
    let clearHandlers;

    beforeEach(() => {
        EventRouter.reset();

        window.logger = {
            debug: vi.fn(),
            info: vi.fn(),
            warn: vi.fn(),
            error: vi.fn()
        };

        handlers = {
            playersHandler: {
                updateLocalPlayerPosition: vi.fn(),
                removePlayer: vi.fn(),
                handleNewPlayerEvent: vi.fn(),
                handleMountedPlayerEvent: vi.fn(),
                UpdatePlayerHealth: vi.fn(),
                UpdatePlayerLooseHealth: vi.fn(),
                updatePlayerHealthBulk: vi.fn(),
                updateItems: vi.fn(),
                updatePlayerFaction: vi.fn()
            },
            mobsHandler: {
                updateMistPosition: vi.fn(),
                updateMobPosition: vi.fn(),
                removeMist: vi.fn(),
                removeMob: vi.fn(),
                updateEnchantEvent: vi.fn(),
                NewMobEvent: vi.fn(),
                updateMobHealth: vi.fn(),
                updateMobHealthRegen: vi.fn(),
                updateMobHealthBulk: vi.fn()
            },
            harvestablesHandler: {
                newSimpleHarvestableObject: vi.fn(),
                newHarvestableObject: vi.fn(),
                removeHarvestable: vi.fn(),
                HarvestUpdateEvent: vi.fn(),
                harvestFinished: vi.fn()
            },
            chestsHandler: {removeChest: vi.fn(), addChestEvent: vi.fn(), updateChestEvent: vi.fn()},
            dungeonsHandler: {removeDungeon: vi.fn(), dungeonEvent: vi.fn()},
            fishingHandler: {removeFish: vi.fn(), newFishEvent: vi.fn(), fishingEnd: vi.fn(), castLine: vi.fn(), updateFloat: vi.fn(), hookFish: vi.fn()},
            wispCageHandler: {removeCage: vi.fn(), newCageEvent: vi.fn(), cageOpenedEvent: vi.fn()},
            treasuresHandler: {updateList: vi.fn(), updateReleased: vi.fn(), removeReleased: vi.fn()}
        };

        map = {id: -1, hX: 0, hY: 0, isBZ: false};
        radarRenderer = {
            setLocalPlayerPosition: vi.fn(),
            setMap: vi.fn()
        };
        clearHandlers = vi.fn();

        EventRouter.init({handlers, map, radarRenderer});
    });

    // Helper: collect all vi.fn() calls across every handler method
    function allHandlerCalls() {
        const calls = [];
        for (const h of Object.values(handlers)) {
            for (const fn of Object.values(h)) {
                if (fn.mock) calls.push(...fn.mock.calls);
            }
        }
        return calls;
    }

    const MIST = '@MISTS@x';
    const join = id => EventRouter.onResponse({253: OperationCodes.Join, 8: id, 9: [0, 0]}, clearHandlers);
    const mistEvents = async scenario => (await loadFixture('mists', scenario)).messages.map(m => normalizeParams(m.parameters));

    // -------------------------------------------------------------------------
    // onRequest opMove
    // -------------------------------------------------------------------------
    describe('onRequest opMove', () => {
        // @verified 2026-04-18: opcode 22 is the current Move request in Protocol18
        test('opcode 22 with float array updates local player position', () => {
            EventRouter.onRequest({253: 22, 1: [10.5, 20.5]});

            expect(handlers.playersHandler.updateLocalPlayerPosition).toHaveBeenCalledWith(10.5, 20.5);
            expect(radarRenderer.setLocalPlayerPosition).toHaveBeenCalledWith(10.5, 20.5);
            expect(EventRouter.getLocalPlayerPosition()).toEqual({x: 10.5, y: 20.5});
        });

        // synthetic: no capture holds one. 21 is GetShopTilesForCategory.
        test('@verified 2026-12-26: browsing a shop does not move the player', () => {
            EventRouter.onRequest({253: 21, 0: 1, 1: [1.5, 2.5]});

            expect(handlers.playersHandler.updateLocalPlayerPosition).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: opcode 22 with pcap-derived float array from move-request fixture
        test('opcode 22 with pcap-derived position array', async () => {
            // pcap-derived: router/move-request.json
            const fix = await loadFixture('router', 'move-request');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onRequest(p);

            expect(handlers.playersHandler.updateLocalPlayerPosition).toHaveBeenCalledWith(
                p[1][0], p[1][1]
            );
        });

        // @verified 2026-04-18: second move-request entry from same pcap sequence
        test('opcode 22 with second pcap-derived position array', async () => {
            // pcap-derived: router/move-request.json
            const fix = await loadFixture('router', 'move-request');
            const msg = fix.messages[1];
            const p = normalizeParams(msg.parameters);

            EventRouter.onRequest(p);

            expect(handlers.playersHandler.updateLocalPlayerPosition).toHaveBeenCalledWith(
                p[1][0], p[1][1]
            );
        });

        // @verified 2026-04-18: unrelated opcodes must not update position
        test('unrelated opcode is ignored', () => {
            EventRouter.onRequest({253: 999, 1: [1, 2]});

            expect(handlers.playersHandler.updateLocalPlayerPosition).not.toHaveBeenCalled();
            expect(radarRenderer.setLocalPlayerPosition).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: legacy Buffer payload from older client builds
        test('legacy Buffer payload is decoded via DataView', () => {
            const buffer = {
                type: 'Buffer',
                data: [0x00, 0x00, 0xc8, 0x41, 0x00, 0x00, 0x48, 0x42]
            };

            EventRouter.onRequest({253: 22, 1: buffer});

            expect(handlers.playersHandler.updateLocalPlayerPosition).toHaveBeenCalledWith(25.0, 50.0);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent MistsPlayerJoinedInfo (event 521)
    // -------------------------------------------------------------------------
    describe('onEvent MistsPlayerJoinedInfo', () => {
        // @verified 2026-04-23: pcap-derived. Event 519 with Parameters[2]="@MISTS@<guid>" and
        // Parameters[3]=true sets map.id to the Mists instance identifier and notifies the renderer.
        // capture_78.pcap message[1], @MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434.
        test('MIST-7: pcap-derived Mists entry sets map.id from Parameters[2]', async () => {
            const fix = await loadFixture('mists', 'player-joined-info');
            const entry = fix.messages.find(m => m.parameters['3'] === true);
            const p = normalizeParams(entry.parameters);
            p[252] = 521; // MistsPlayerJoinedInfo after the 2026-10-12 patch (SAT+AFM+ADC); fixture shape is pre-patch, code was 519

            EventRouter.onEvent(p);

            expect(map.id).toBe('@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434');
            expect(radarRenderer.setMap).toHaveBeenCalledWith(map);
        });

        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture. Parameters[2]="0314" with no Parameters[3]
        // flag is session info, not a Mists entry, so map.id must not change.
        test('MIST-7: event 521 without Parameters[3] flag does not update map.id', async () => {
            map.id = '0212';
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 521).parameters);

            EventRouter.onEvent(p);

            expect(map.id).toBe('0212');
            expect(radarRenderer.setMap).not.toHaveBeenCalled();
        });

        // @verified 2026-04-23: idempotent. Re-firing event 521 for the same Mists instance does not
        // re-trigger setMap.
        test('MIST-7: re-firing event 521 for same instance does not re-notify renderer', () => {
            map.id = '@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434';
            EventRouter.onEvent({
                0: 1,
                252: 521,
                2: '@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434',
                3: true,
                4: '0212'
            });

            expect(radarRenderer.setMap).not.toHaveBeenCalled();
        });
    });

    describe('Mist closing time', () => {
        const CLOSES_AT = 1792847100968;
        const saved = () => JSON.parse(sessionStorage.getItem('lastMapDisplayed'));

        async function joinMist() {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@x', 9: [0, 0]}, clearHandlers);
            EventRouter.onEvent(normalizeParams(fix.messages.find(m => m.parameters['252'] === 521).parameters));
        }

        beforeEach(() => sessionStorage.clear());

        // pcap-derived
        test('event 521 keeps the closing time on the map and in the session', async () => {
            await joinMist();

            expect(map.mistClosesAt).toBeCloseTo(CLOSES_AT, 0);
            expect(saved().mistClosesAt).toBeCloseTo(CLOSES_AT, 0);
        });

        // pcap-derived
        test('the closing time survives the map switch done by event 521 itself', async () => {
            map.id = '0212';
            const fix = await loadFixture('mists', 'player-joined-info');
            const p = normalizeParams(fix.messages[1].parameters);
            p[252] = EventCodes.MistsPlayerJoinedInfo;

            EventRouter.onEvent(p);

            expect(map.id).toBe('@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434');
            expect(map.mistClosesAt).toBeCloseTo(1776977367941, -1);
        });

        // synthetic
        test('a map change drops the closing time', async () => {
            await joinMist();

            EventRouter.onResponse({253: OperationCodes.ChangeCluster, 0: '0317'}, clearHandlers);

            expect(map.mistClosesAt).toBeNull();
            expect(saved().mistClosesAt).toBeNull();
        });

        // pcap-derived
        test('the closing time comes back when the radar page is opened again', async () => {
            await joinMist();
            EventRouter.reset();
            const reopened = {id: -1, hX: 0, hY: 0, isBZ: false};
            EventRouter.init({handlers, map: reopened, radarRenderer});

            EventRouter.restoreMapFromSession();

            expect(reopened.id).toBe('@MISTS@x');
            expect(reopened.mistClosesAt).toBeCloseTo(CLOSES_AT, 0);
        });
    });

    describe('Tier of a Mist', () => {
        beforeEach(() => {
            sessionStorage.clear();
            zonesDatabase.clearAllMistOverrides();
            installRealDatabasesOnWindow();
            join('0220');
        });

        // pcap-derived
        test.each([[0, 5], [1, 6], [2, 6], [3, 7], [4, 8], [5, 0]])('@verified 2026-12-27: mob %i of the fixture gives tier %i', async (index, tier) => {
            join(MIST);

            EventRouter.onEvent((await mistEvents('faction-mobs'))[index]);

            expect(zonesDatabase.getZoneTier(MIST)).toBe(tier);
            expect(zonesDatabase.getZone(MIST).name).toBe('Mist of Falsestep Marsh');
        });

        test('@verified 2026-12-27: synthetic: the tier is known with an unknown origin', async () => {
            map.id = -1;
            join(MIST);

            EventRouter.onEvent((await mistEvents('faction-mobs'))[3]);

            expect(zonesDatabase.getZoneTier(MIST)).toBe(7);
        });

        test('@verified 2026-12-27: synthetic: the same mob outside a Mist leaves the tier of the zone alone', async () => {
            join('5100');

            EventRouter.onEvent((await mistEvents('faction-mobs'))[4]);

            expect(zonesDatabase.getZoneTier('5100')).toBe(6);
        });

        test('@verified 2026-12-27: synthetic: a reload of the page keeps the tier', async () => {
            join(MIST);
            EventRouter.onEvent((await mistEvents('faction-mobs'))[3]);
            zonesDatabase.clearAllMistOverrides();
            expect(zonesDatabase.getZoneTier(MIST)).toBe(0);

            EventRouter.restoreMapFromSession();

            expect(zonesDatabase.getZoneTier(MIST)).toBe(7);
        });
    });

    describe('Map of a Mist', () => {
        beforeEach(() => {
            sessionStorage.clear();
            zonesDatabase.clearAllMistOverrides();
            join('0220');
            join(MIST);
        });

        // pcap-derived
        test.each([[0, 'MISTS-007', 0], [1, 'MISTS-006', 1], [2, 'MISTS-001', 2], [3, 'MISTS-015', 3]])(
            '@verified 2026-12-27: landmark %i of the fixture gives %s, %i quarter turns', async (index, plan, turns) => {
                expect(zonesDatabase.getMapImageName(MIST)).toBeNull();

                EventRouter.onEvent((await mistEvents('landmarks'))[index]);

                expect(zonesDatabase.getMapImageName(MIST)).toBe(plan);
                expect(zonesDatabase.getMapTurns(MIST)).toBe(turns);
                expect(zonesDatabase.getZone(MIST)).toMatchObject({name: 'Mist of Falsestep Marsh', pvpType: 'yellow'});
            });

        // pcap-derived
        test('@verified 2026-12-27: no map while two plans fit', async () => {
            const [first, second, third] = (await mistEvents('landmarks')).slice(4);

            EventRouter.onEvent(first);
            EventRouter.onEvent(second);
            expect(zonesDatabase.getMapImageName(MIST)).toBeNull();
            EventRouter.onEvent(third);

            expect(zonesDatabase.getMapImageName(MIST)).toBe('MISTS-008');
        });

        test('@verified 2026-12-27: synthetic: a reload of the page keeps what the landmarks received so far tell', () => {
            const landmark = position => EventRouter.onEvent({0: 1, 1: position, 252: EventCodes.NewMistsWispSpawn});
            const reload = () => {
                zonesDatabase.clearAllMistOverrides();
                expect(zonesDatabase.getMapImageName(MIST)).toBeNull();
                EventRouter.restoreMapFromSession();
            };
            landmark([99.5, 297.5]);
            reload();
            landmark([110.5, 232.5]);
            reload();

            expect(zonesDatabase.getMapImageName(MIST)).toBe('MISTS-001');
        });

        test('@verified 2026-12-27: synthetic: a border exit of a resource Mist fits no plan', () => {
            EventRouter.onEvent({0: 1, 1: [-7.5, 62.5], 252: EventCodes.NewMistsBorderExit});

            expect(zonesDatabase.getMapImageName(MIST)).toBeNull();
        });

        // pcap-derived
        const CAMP = [{imageName: 'MISTS-M-PVE-UND-CAMP-03-16', x: -5, y: -15, side: 160, turns: 0}];

        test.each(['NewSimpleHarvestableObjectList', 'NewMob', 'NewLootChest'])('@verified 2026-12-27: %s gives the map of the camp, received after the wisp or before', async event => {
            const [wisp, ...objects] = await mistEvents('camp');
            const object = objects.find(({252: code}) => code === EventCodes[event]);

            for (const messages of [[wisp, object], [object, wisp]]) {
                zonesDatabase.clearAllMistOverrides();
                messages.forEach(EventRouter.onEvent);

                expect(zonesDatabase.getMapImageName(MIST)).toBe('MISTS-013');
                expect(zonesDatabase.getMapCamps(MIST)).toEqual(CAMP);
            }
        });

        test('@verified 2026-12-27: a reload of the page keeps the camps', async () => {
            (await mistEvents('camp')).forEach(EventRouter.onEvent);
            zonesDatabase.clearAllMistOverrides();
            expect(zonesDatabase.getMapCamps(MIST)).toEqual([]);

            EventRouter.restoreMapFromSession();

            expect(zonesDatabase.getMapCamps(MIST)).toEqual(CAMP);
        });

        test('@verified 2026-12-27: synthetic: what is received outside a Mist changes no map and is not kept', async () => {
            join('5100');

            (await mistEvents('camp')).forEach(EventRouter.onEvent);

            expect(zonesDatabase.getMapImageName('5100')).toBe('5100');
            expect(zonesDatabase.getMapTurns('5100')).toBe(0);
            expect(zonesDatabase.mists.size).toBe(0);
        });
    });

    // -------------------------------------------------------------------------
    // Mist override lifecycle (#90)
    // -------------------------------------------------------------------------
    describe('Mist override lifecycle (#90)', () => {
        beforeEach(() => {
            sessionStorage.clear();
            zonesDatabase.clearAllMistOverrides();
        });

        // @verified 2026-04-29: source: session log 2026-04-26T14-33-25.jsonl event 521
        // @MISTS@9f9a62f3-... fired while map.id was already a BZ. Override origin is taken
        // from the previous map id, not Parameters[4] (which carries the joining player's origin).
        test('MIST-90: event 521 entry from BZ registers black-zone override and persists sessionStorage', () => {
            map.id = '3316';

            EventRouter.onEvent({
                0: 1,
                252: 521,
                2: '@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5',
                3: true,
                4: '3316'
            });

            expect(zonesDatabase.getPvpType('@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5')).toBe('black');
            const persisted = JSON.parse(sessionStorage.getItem('activeMistOverride'));
            expect(persisted).toMatchObject({
                mistMapId: '@MISTS@9f9a62f3-c9a8-418c-9ad0-440580332ab5',
                originZoneId: '3316'
            });
            expect(typeof persisted.timestamp).toBe('number');
        });

        // @verified 2026-04-29: pcap-derived. Source: fixture mists/player-joined-info.json
        // message[1] @MISTS@a40183ea-... fired from a yellow Royal cluster (Bonepool Marsh "0212").
        test('MIST-90: yellow Royal Mist entry inherits yellow pvpType', async () => {
            map.id = '0212';
            const fix = await loadFixture('mists', 'player-joined-info');
            const entry = fix.messages.find(m => m.parameters['3'] === true);
            const p = normalizeParams(entry.parameters);
            p[252] = 521; // MistsPlayerJoinedInfo after the 2026-10-12 patch (SAT+AFM+ADC); fixture shape is pre-patch, code was 519

            EventRouter.onEvent(p);

            expect(zonesDatabase.getPvpType('@MISTS@a40183ea-3d07-4d85-b7a2-4db690f4e434')).toBe('yellow');
        });

        // @verified 2026-04-29: synthetic. Mirrors the first message of the pcap fixture
        // (Parameters[2]==Parameters[4], no [3] flag, presence info, not a Mist entry).
        test('MIST-90: event 521 without Parameters[3] flag does not register override', () => {
            EventRouter.onEvent({
                0: 1,
                252: 521,
                2: '3316',
                4: '3316'
            });

            expect(zonesDatabase.getZone('@MISTS@x')).toBeNull();
            expect(sessionStorage.getItem('activeMistOverride')).toBeNull();
        });

        // @verified 2026-04-29: synthetic. Origin id absent from zones.json. Protects against
        // upstream zone additions not yet mirrored locally.
        test('MIST-90: unknown previous map does not persist sessionStorage', () => {
            map.id = '99999_unknown_zone';
            EventRouter.onEvent({
                0: 1,
                252: 521,
                2: '@MISTS@deadbeef',
                3: true,
                4: '99999_unknown_zone'
            });

            expect(zonesDatabase.getZone('@MISTS@deadbeef')).toBeNull();
            expect(sessionStorage.getItem('activeMistOverride')).toBeNull();
            expect(map.id).toBe('@MISTS@deadbeef');
        });

        // @verified 2026-04-29: synthetic. ChangeClusterResponse with a non-Mist destination is
        // the standard Mist exit path observed in pcap captures.
        test('MIST-90: ChangeClusterResponse to non-Mist clears overrides and sessionStorage', () => {
            map.id = '3316';
            EventRouter.onEvent({
                0: 1,
                252: 521,
                2: '@MISTS@x',
                3: true,
                4: '3316'
            });
            expect(zonesDatabase.getPvpType('@MISTS@x')).toBe('black');
            expect(sessionStorage.getItem('activeMistOverride')).not.toBeNull();

            EventRouter.onResponse({253: OperationCodes.ChangeCluster, 0: '0317'}, clearHandlers);

            expect(zonesDatabase.getZone('@MISTS@x')).toBeNull();
            expect(sessionStorage.getItem('activeMistOverride')).toBeNull();
            expect(map.id).toBe('0317');
        });

        // pcap-derived
        test('event 521 received in a Mist keeps the map on that Mist', async () => {
            map.id = '@MISTS@86c283f6-6d08-4000-a9e1-4a132df75fcd';
            const fix = await loadFixture('mists', 'player-joined-info');
            const p = normalizeParams(fix.messages[1].parameters);
            p[252] = EventCodes.MistsPlayerJoinedInfo;

            EventRouter.onEvent(p);

            expect(map.id).toBe('@MISTS@86c283f6-6d08-4000-a9e1-4a132df75fcd');
            expect(radarRenderer.setMap).not.toHaveBeenCalled();
        });

        // synthetic
        test('event 521 received in a Mists dungeon keeps the map on that dungeon', () => {
            map.id = '@MISTSDUNGEON@here';

            EventRouter.onEvent({0: 1, 252: EventCodes.MistsPlayerJoinedInfo, 2: '@MISTS@back', 3: true, 4: '3316'});

            expect(map.id).toBe('@MISTSDUNGEON@here');
            expect(radarRenderer.setMap).not.toHaveBeenCalled();
        });

        // @verified 2026-04-29: synthetic. Mirrors the F5 sequence (sessionStorage seeded by a
        // prior session, reload triggers restoreMistOverrideFromSession before init).
        test('MIST-90: restoreMistOverrideFromSession reapplies persisted override on F5', () => {
            sessionStorage.setItem('activeMistOverride', JSON.stringify({
                mistMapId: '@MISTS@x',
                originZoneId: '3316',
                timestamp: Date.now()
            }));

            EventRouter.restoreMistOverrideFromSession();

            expect(zonesDatabase.getPvpType('@MISTS@x')).toBe('black');
        });

        // @verified 2026-04-29: synthetic. Cold start (no prior session).
        test('MIST-90: restoreMistOverrideFromSession with empty sessionStorage is a no-op', () => {
            EventRouter.restoreMistOverrideFromSession();

            expect(zonesDatabase.overrides.size).toBe(0);
        });

        // @verified 2026-04-29: synthetic. Defensive against sessionStorage tampering or partial writes.
        test('MIST-90: corrupted sessionStorage payload does not throw', () => {
            sessionStorage.setItem('activeMistOverride', '{not-json');

            expect(() => EventRouter.restoreMistOverrideFromSession()).not.toThrow();
            expect(zonesDatabase.overrides.size).toBe(0);
        });

        // @verified 2026-04-29: source: session log 2026-04-29T19-23-39.jsonl, sequence
        // 17:25:32 op 2 Join Parameters[8]="0344" then 17:26:11 op 2 Join
        // Parameters[8]="@MISTS@b0676408-..." (no event 521 with Parameters[3]=true fired).
        test('MIST-90: op 2 Join entry into Mist from BZ origin registers black-zone override', () => {
            EventRouter.onResponse({253: OperationCodes.Join, 8: '0344', 9: [0, 0]}, clearHandlers);
            expect(map.id).toBe('0344');

            EventRouter.onResponse({
                253: OperationCodes.Join,
                8: '@MISTS@b0676408-0f0f-4b0a-8207-3ebd0ad2664f',
                9: [0, 0]
            }, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@b0676408-0f0f-4b0a-8207-3ebd0ad2664f')).toBe('black');
            expect(map.isBZ).toBe(true);
            const persisted = JSON.parse(sessionStorage.getItem('activeMistOverride'));
            expect(persisted).toMatchObject({
                mistMapId: '@MISTS@b0676408-0f0f-4b0a-8207-3ebd0ad2664f',
                originZoneId: '0344'
            });
        });

        // @verified 2026-04-29: synthetic. Mist-to-Mist transition via op 2 Join keeps the
        // original BZ origin (looked up from the previous override's originZoneId).
        test('MIST-90: Mist-to-Mist via op 2 Join inherits origin from previous Mist override', () => {
            EventRouter.onResponse({253: OperationCodes.Join, 8: '0344', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({
                253: OperationCodes.Join,
                8: '@MISTS@first',
                9: [0, 0]
            }, clearHandlers);
            EventRouter.onResponse({
                253: OperationCodes.Join,
                8: '@MISTS@second',
                9: [0, 0]
            }, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@second')).toBe('black');
            const persisted = JSON.parse(sessionStorage.getItem('activeMistOverride'));
            expect(persisted.originZoneId).toBe('0344');
        });

        // @verified 2026-04-29: synthetic. Cold start (map.id === -1, no prior real zone)
        // means no override can be inferred. Override stays unset until next ChangeCluster.
        test('MIST-90: op 2 Join into Mist with no known previous map does not register override', () => {
            EventRouter.onResponse({
                253: OperationCodes.Join,
                8: '@MISTS@x',
                9: [0, 0]
            }, clearHandlers);

            expect(zonesDatabase.getZone('@MISTS@x')).toBeNull();
            expect(sessionStorage.getItem('activeMistOverride')).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // onResponse JoinMap (opcode 2)
    // -------------------------------------------------------------------------
    describe('onResponse JoinMap', () => {
        // @verified 2026-04-18: float array position path updates renderer and clears handlers
        test('opcode 2 with float array updates local player position and clears handlers', () => {
            EventRouter.onResponse({253: 2, 9: [100.5, 200.5], 103: 0}, clearHandlers);

            expect(handlers.playersHandler.updateLocalPlayerPosition).toHaveBeenCalledWith(100.5, 200.5);
            expect(clearHandlers).toHaveBeenCalledTimes(1);
        });

        // @verified 2026-04-18: params[8] non-empty string sets map.id and notifies renderer
        test('opcode 2 extracts map id from params[8] and notifies renderer', () => {
            EventRouter.onResponse({253: 2, 8: '0203', 9: [0, 0]}, clearHandlers);

            expect(map.id).toBe('0203');
            expect(radarRenderer.setMap).toHaveBeenCalledWith(map);
        });

        // @verified 2026-04-18: missing params[8] leaves map.id unchanged
        test('opcode 2 leaves map id untouched when params[8] missing', () => {
            map.id = '0100';
            EventRouter.onResponse({253: 2, 9: [0, 0]}, clearHandlers);

            expect(map.id).toBe('0100');
        });

        // @verified 2026-04-18: pcap-derived JoinFinished sets map.id from params[8]
        test('opcode 2 pcap-derived fixture sets map.id from params[8]', async () => {
            // pcap-derived: router/join-finished.json message[0], params[8]="0201"
            const fix = await loadFixture('router', 'join-finished');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onResponse(p, clearHandlers);

            expect(map.id).toBe('0201');
            expect(clearHandlers).toHaveBeenCalledTimes(1);
        });

        // @verified 2026-04-25: closes ROUTER-1 / #57. JoinMap derives map.isBZ from zonesDatabase.
        // pcap-derived: router/join-finished-bz.json from capture-57 (Thetford Portal -> Widemoor Delta).
        test('opcode 2 leaves map.isBZ false for safe params[8]', async () => {
            const fix = await loadFixture('router', 'join-finished-bz');
            const p = normalizeParams(fix.messages[0].parameters);

            EventRouter.onResponse(p, clearHandlers);

            expect(map.id).toBe('0301');
            expect(map.isBZ).toBe(false);
        });

        test('opcode 2 sets map.isBZ true for black-zone params[8]', async () => {
            const fix = await loadFixture('router', 'join-finished-bz');
            const p = normalizeParams(fix.messages[1].parameters);

            EventRouter.onResponse(p, clearHandlers);

            expect(map.id).toBe('0317');
            expect(map.isBZ).toBe(true);
        });

        test('opcode 2 unknown map id leaves map.isBZ false', () => {
            EventRouter.onResponse({253: 2, 8: 'UNKNOWN_ZONE', 9: [0, 0]}, clearHandlers);

            expect(map.id).toBe('UNKNOWN_ZONE');
            expect(map.isBZ).toBe(false);
        });

        // @verified 2026-04-18: second pcap JoinFinished message updates position from array
        test('opcode 2 second pcap message: position array updates local player position', async () => {
            // pcap-derived: router/join-finished.json message[1], params[9]=[-10.09..., 28.14...]
            const fix = await loadFixture('router', 'join-finished');
            const msg = fix.messages[1];
            const p = normalizeParams(msg.parameters);

            EventRouter.onResponse(p, clearHandlers);

            expect(handlers.playersHandler.updateLocalPlayerPosition).toHaveBeenCalledWith(
                p[9][0], p[9][1]
            );
        });
    });

    // -------------------------------------------------------------------------
    // onResponse ChangeCluster (opcode 41)
    // -------------------------------------------------------------------------
    describe('onResponse ChangeCluster', () => {
        // @verified 2026-04-18: new non-empty map id triggers update and clear
        test('opcode 41 updates map id from params[0] and notifies renderer', () => {
            map.id = '0201';
            EventRouter.onResponse({253: 41, 0: '0203'}, clearHandlers);

            expect(map.id).toBe('0203');
            expect(radarRenderer.setMap).toHaveBeenCalledWith(map);
            expect(clearHandlers).toHaveBeenCalledTimes(1);
        });

        // @verified 2026-04-18: same map id is a no-op
        test('opcode 41 ignored when map id unchanged', () => {
            map.id = '0203';
            EventRouter.onResponse({253: 41, 0: '0203'}, clearHandlers);

            expect(radarRenderer.setMap).not.toHaveBeenCalled();
            expect(clearHandlers).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: null params[0] is not a valid zone string
        test('opcode 41 ignored when params[0] not a valid zone string', () => {
            map.id = '0201';
            EventRouter.onResponse({253: 41, 0: null}, clearHandlers);

            expect(map.id).toBe('0201');
            expect(clearHandlers).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: pcap-derived change-cluster message[1] sets new map id
        test('opcode 41 pcap-derived: transitions from initial state to new map id', async () => {
            // pcap-derived: router/change-cluster.json message[1], params[0]="0006"
            const fix = await loadFixture('router', 'change-cluster');
            const msg = fix.messages[1];
            const p = normalizeParams(msg.parameters);
            map.id = 'previous-map';

            EventRouter.onResponse(p, clearHandlers);

            expect(map.id).toBe('0006');
            expect(clearHandlers).toHaveBeenCalledTimes(1);
        });

        // @verified 2026-04-18: pcap-derived third cluster change message sets map "0007"
        test('opcode 41 pcap-derived: transitions to third cluster', async () => {
            // pcap-derived: router/change-cluster.json message[2], params[0]="0007"
            const fix = await loadFixture('router', 'change-cluster');
            const msg = fix.messages[2];
            const p = normalizeParams(msg.parameters);
            map.id = '0006';

            EventRouter.onResponse(p, clearHandlers);

            expect(map.id).toBe('0007');
            expect(clearHandlers).toHaveBeenCalledTimes(1);
        });

        // @verified 2026-04-25: ChangeCluster derives map.isBZ from new zone id (#57).
        // pcap-derived: router/change-cluster-bz.json from capture-57.
        test('opcode 41 sets map.isBZ true when entering black zone', async () => {
            const fix = await loadFixture('router', 'change-cluster-bz');
            const p = normalizeParams(fix.messages[0].parameters);
            map.id = 'previous-map';

            EventRouter.onResponse(p, clearHandlers);

            expect(map.id).toBe('0317');
            expect(map.isBZ).toBe(true);
        });

        test('opcode 41 clears map.isBZ when leaving black zone for safe city', async () => {
            const fix = await loadFixture('router', 'change-cluster-bz');
            const pBz = normalizeParams(fix.messages[0].parameters);
            const pSafe = normalizeParams(fix.messages[2].parameters);

            EventRouter.onResponse(pBz, clearHandlers);
            expect(map.isBZ).toBe(true);

            EventRouter.onResponse(pSafe, clearHandlers);
            expect(map.id).toBe('0000');
            expect(map.isBZ).toBe(false);
        });
    });

    // pcap-derived
    describe('entering an instanced zone', () => {
        const islandName = () => zonesDatabase.zones['ISLAND-PLAYER-SWAMP-0001f'].name;

        beforeEach(() => zonesDatabase.instances.clear());

        async function enterIsland() {
            const fix = await loadFixture('router', 'enter-island');
            const p = normalizeParams(fix.messages[0].parameters);
            EventRouter.onResponse(p, clearHandlers);
            return p[0];
        }

        test('the zone named beside the instance id gives its name and map image', async () => {
            const id = await enterIsland();

            expect(map.id).toBe(id);
            expect(zonesDatabase.getZoneName(map.id)).toBe(islandName());
            expect(zonesDatabase.getMapImageName(map.id)).toBe('ISLAND-PLAYER-SWAMP-0001f');
        });

        test('the Join that follows with the instance id alone keeps it', async () => {
            const id = await enterIsland();
            EventRouter.onResponse({253: OperationCodes.Join, 8: id, 9: [150, 60]}, clearHandlers);

            expect(zonesDatabase.getZoneName(map.id)).toBe(islandName());
        });

        test.each([
            ['named on entering', false],
            ['named again while inside, on a radar started there', true],
        ])('a page reload inside the instance keeps its zone, %s', async (_label, joinedFirst) => {
            if (joinedFirst) {
                const {parameters} = (await loadFixture('router', 'enter-island')).messages[0];
                EventRouter.onResponse({253: OperationCodes.Join, 8: parameters[0], 9: [150, 60]}, clearHandlers);
            }
            const id = await enterIsland();
            zonesDatabase.instances.clear();
            map.id = -1;

            EventRouter.restoreMapFromSession();

            expect(map.id).toBe(id);
            expect(zonesDatabase.getZoneName(map.id)).toBe(islandName());
        });
    });

    // -------------------------------------------------------------------------
    // onResponse legacy map change (opcode 35)
    // -------------------------------------------------------------------------
    test('pcap-derived: a router set back to its start forgets that the world map was open', async () => {
        const [opened, mapRequest] = (await loadFixture('router', 'map-request-after-world-map')).messages.map(m => normalizeParams(m.parameters));
        EventRouter.onRequest(opened);
        EventRouter.reset();
        EventRouter.init({handlers, map, radarRenderer});

        EventRouter.onRequest(mapRequest);

        expect(map.id).toBe('1000');
    });

    test('pcap-derived: a router set back to its start forgets what it saw in the Unknown zone', async () => {
        const [, , mapRequest, , wisp] = await mistEvents('clue-yellow');
        EventRouter.onEvent(wisp);
        EventRouter.reset();
        EventRouter.init({handlers, map, radarRenderer});

        EventRouter.onRequest(mapRequest);

        expect(zonesDatabase.getPvpType(mapRequest[0])).toBe('unknown');
    });

    describe('onResponse for an operation that is not a zone change', () => {
        // synthetic: no capture holds one. 35 is InventoryStack.
        test.each([[{253: 35}], [{253: 35, 0: '0317'}]])('@verified 2026-12-26: stacking items leaves the zone alone: %o', params => {
            map.id = '0208';
            window.currentMapId = '0208';
            EventRouter.onResponse(params, clearHandlers);

            expect(map.id).toBe('0208');
            expect(window.currentMapId).toBe('0208');
            expect(radarRenderer.setMap).not.toHaveBeenCalled();
        });

        // @characterization 2026-04-18: unknown opcode produces no side effect
        test('unknown opcode 999 is a no-op', () => {
            EventRouter.onResponse({253: 999, 0: 'anything'}, clearHandlers);

            expect(clearHandlers).not.toHaveBeenCalled();
            expect(radarRenderer.setMap).not.toHaveBeenCalled();
        });
    });

    // -------------------------------------------------------------------------
    // onEvent Move (3)
    // -------------------------------------------------------------------------
    describe('onEvent Move', () => {
        // @verified 2026-04-18: Move dispatches to both mob position updaters
        test('Move event dispatches to mobsHandler with positions', () => {
            EventRouter.onEvent({0: 12345, 4: 100, 5: 200, 252: 3});

            expect(handlers.mobsHandler.updateMobPosition).toHaveBeenCalledWith(12345, 100, 200);
            expect(handlers.mobsHandler.updateMistPosition).toHaveBeenCalledWith(12345, 100, 200);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent Leave (1)
    // -------------------------------------------------------------------------
    describe('onEvent Leave', () => {
        // @verified 2026-04-23: Leave fans out remove calls to all seven handlers
        test('Leave event removes entity from all handlers', () => {
            EventRouter.onEvent({0: 42, 252: EventCodes.Leave});

            expect(handlers.playersHandler.removePlayer).toHaveBeenCalledWith(42);
            expect(handlers.mobsHandler.removeMist).toHaveBeenCalledWith(42);
            expect(handlers.mobsHandler.removeMob).toHaveBeenCalledWith(42);
            expect(handlers.dungeonsHandler.removeDungeon).toHaveBeenCalledWith(42);
            expect(handlers.chestsHandler.removeChest).toHaveBeenCalledWith(42);
            expect(handlers.fishingHandler.removeFish).toHaveBeenCalledWith(42);
            expect(handlers.wispCageHandler.removeCage).toHaveBeenCalledWith(42);
            expect(handlers.treasuresHandler.removeReleased).toHaveBeenCalledWith(42);
            expect(handlers.harvestablesHandler.removeHarvestable).toHaveBeenCalledWith(42, 'leave');
        });

        // @verified 2026-11-15: pcap-derived, a Leave for the id of a harvestable left by a mob removes it and keeps the others
        test('Leave event removes a harvestable left by a mob and keeps the others listed', async () => {
            installRealDatabasesOnWindow();
            const mobsHandler = new MobsHandler();
            const harvestablesHandler = new HarvestablesHandler(mobsHandler);
            EventRouter.reset();
            EventRouter.init({handlers: {...handlers, mobsHandler, harvestablesHandler}, map, radarRenderer});
            const fix = await loadFixture('harvestables', 'mob-leave');
            const ids = () => harvestablesHandler.getHarvestableList().map(h => h.id);
            const remaining = new Set();

            for (const m of fix.messages) {
                const p = normalizeParams(m.parameters);
                EventRouter.onEvent(p);
                if (p[252] === EventCodes.NewHarvestableObject) remaining.add(p[0]);
                if (p[252] === EventCodes.Leave) {
                    remaining.delete(p[0]);
                    expect(ids()).not.toContain(p[0]);
                }
                expect(ids().sort()).toEqual([...remaining].sort());
            }
            expect(remaining.size).toBe(0);
        });

        // @verified 2026-05-22: pcap-confirmed (capture 13-36-55) the abbey portal id receives a
        // Leave event on despawn.
        test('Leave event removes the abbey portal from dungeonsHandler', () => {
            EventRouter.onEvent({0: 2547, 252: EventCodes.Leave});

            expect(handlers.dungeonsHandler.removeDungeon).toHaveBeenCalledWith(2547);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewCharacter (29)
    // -------------------------------------------------------------------------
    describe('onEvent NewCharacter', () => {
        // @verified 2026-04-18: pcap-derived spawn routes to handleNewPlayerEvent with id + full params
        test('NewCharacter pcap-derived: dispatches handleNewPlayerEvent', async () => {
            // pcap-derived: players/spawn.json message[0], 2026-09-03 capture
            const fix = await loadFixture('players', 'spawn');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.handleNewPlayerEvent).toHaveBeenCalledWith(p[0], p);
        });

        // @verified 2026-04-18: second spawn variant (different player id)
        test('NewCharacter pcap-derived: second player variant dispatches correctly', async () => {
            // pcap-derived: players/spawn.json message[1], 2026-09-03 capture
            const fix = await loadFixture('players', 'spawn');
            const msg = fix.messages[1];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.handleNewPlayerEvent).toHaveBeenCalledWith(p[0], p);
        });

        // @verified 2026-04-18: third player variant with guild tag
        test('NewCharacter pcap-derived: high-gear player with guild dispatches correctly', async () => {
            // pcap-derived: players/spawn.json message[7], 2026-09-03 capture, guild tag in params[51]
            const fix = await loadFixture('players', 'spawn');
            const msg = fix.messages[7];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.handleNewPlayerEvent).toHaveBeenCalledWith(p[0], p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent CharacterEquipmentChanged (90)
    // -------------------------------------------------------------------------
    describe('onEvent CharacterEquipmentChanged', () => {
        // @verified 2026-07-24: pcap-derived equipment change dispatches updateItems
        test('CharacterEquipmentChanged pcap-derived: dispatches updateItems with id and params', async () => {
            // pcap-derived: players/equipment.json message[0], 2026-09-03 capture
            const fix = await loadFixture('players', 'equipment');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.updateItems).toHaveBeenCalledWith(p[0], p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent ChangeFlaggingFinished (364)
    // -------------------------------------------------------------------------
    describe('onEvent ChangeFlaggingFinished', () => {
        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture, real P[252]=364.
        test('onEvent routes ChangeFlaggingFinished (P[252]=364) to playersHandler.updatePlayerFaction', async () => {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 364).parameters);

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.updatePlayerFaction).toHaveBeenCalledWith(p[0], p[1]);
        });

        // @verified 2026-10-24: second pcap variant, dispatch verified after the 2026-10-12 EventCodes refresh.
        test('onEvent routes ChangeFlaggingFinished second variant (P[252]=364) to updatePlayerFaction', async () => {
            // pcap-derived shape: players/faction-change.json message[1]. Code resynced to 364 after the 2026-10-12 patch (SAT+AFM+ADC), pending live-capture re-verification.
            const fix = await loadFixture('players', 'faction-change');
            const p = normalizeParams(fix.messages[1].parameters);
            p[252] = 364;

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.updatePlayerFaction).toHaveBeenCalledWith(p[0], p[1]);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent Mounted (210)
    // -------------------------------------------------------------------------
    describe('onEvent Mounted', () => {
        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture, real P[252]=210.
        test('onEvent routes Mounted (P[252]=210) to playersHandler.handleMountedPlayerEvent', async () => {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 210).parameters);

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.handleMountedPlayerEvent).toHaveBeenCalledWith(p[0], p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewSimpleHarvestableObjectList (39)
    // -------------------------------------------------------------------------
    describe('onEvent NewSimpleHarvestableObjectList', () => {
        // @verified 2026-04-18: harvestables batch-spawn dispatches newSimpleHarvestableObject(params)
        test('NewSimpleHarvestableObjectList pcap-derived: dispatches newSimpleHarvestableObject', async () => {
            // pcap-derived: harvestables/batch-spawn.json message[0]
            const fix = await loadFixture('harvestables', 'batch-spawn');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.harvestablesHandler.newSimpleHarvestableObject).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewHarvestableObject (40)
    // -------------------------------------------------------------------------
    describe('onEvent NewHarvestableObject', () => {
        // @verified 2026-04-18: single harvestable spawn dispatches newHarvestableObject(id, params)
        test('NewHarvestableObject pcap-derived: dispatches newHarvestableObject with id', async () => {
            // pcap-derived: harvestables/single-spawn.json message[0], 2026-09-03 capture
            const fix = await loadFixture('harvestables', 'single-spawn');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.harvestablesHandler.newHarvestableObject).toHaveBeenCalledWith(p[0], p);
        });

        // @verified 2026-09-03: a later message in the same fixture dispatches the same way
        test('NewHarvestableObject pcap-derived: third fixture message dispatches correctly', async () => {
            // pcap-derived: harvestables/single-spawn.json message[2], 2026-09-03 capture
            const fix = await loadFixture('harvestables', 'single-spawn');
            const msg = fix.messages[2];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.harvestablesHandler.newHarvestableObject).toHaveBeenCalledWith(p[0], p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent HarvestableChangeState (46)
    // -------------------------------------------------------------------------
    describe('onEvent HarvestableChangeState', () => {
        // @verified 2026-04-18: state update dispatches HarvestUpdateEvent(params)
        test('HarvestableChangeState pcap-derived: dispatches HarvestUpdateEvent', async () => {
            // pcap-derived: harvestables/state-update.json message[0], params[0]=3315
            const fix = await loadFixture('harvestables', 'state-update');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.harvestablesHandler.HarvestUpdateEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent HarvestFinished (61)
    // -------------------------------------------------------------------------
    describe('onEvent HarvestFinished', () => {
        // @verified 2026-04-18: harvest finished dispatches harvestFinished(params)
        test('HarvestFinished pcap-derived: dispatches harvestFinished', async () => {
            // pcap-derived: harvestables/finished.json message[0], params[252]=61
            const fix = await loadFixture('harvestables', 'finished');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.harvestablesHandler.harvestFinished).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent MobChangeState (47)
    // -------------------------------------------------------------------------
    describe('onEvent MobChangeState', () => {
        // @verified 2026-04-18: mob state change dispatches updateEnchantEvent(params)
        test('MobChangeState pcap-derived: dispatches updateEnchantEvent', async () => {
            // pcap-derived: mobs/change-state.json message[0], params[0]=4598, params[252]=47
            const fix = await loadFixture('mobs', 'change-state');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.mobsHandler.updateEnchantEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewMob (123)
    // -------------------------------------------------------------------------
    describe('onEvent NewMob', () => {
        // @verified 2026-04-18: pcap-derived mob spawn dispatches NewMobEvent(params)
        test('NewMob pcap-derived: dispatches NewMobEvent', async () => {
            // pcap-derived: mobs/spawn.json message[0], params[0]=5672, params[252]=123
            const fix = await loadFixture('mobs', 'spawn');
            const msg = fix.messages[0];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.mobsHandler.NewMobEvent).toHaveBeenCalledWith(p);
        });

        // @verified 2026-04-18: second mob variant (heavier mob with HP)
        test('NewMob pcap-derived: named mob variant dispatches correctly', async () => {
            // pcap-derived: mobs/spawn.json message[1], params[0]=4786, params[1]=2082
            const fix = await loadFixture('mobs', 'spawn');
            const msg = fix.messages[1];
            const p = normalizeParams(msg.parameters);

            EventRouter.onEvent(p);

            expect(handlers.mobsHandler.NewMobEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent RegenerationHealthChanged (91)
    // -------------------------------------------------------------------------
    describe('onEvent RegenerationHealthChanged', () => {
        test.each(['RegenerationHealthChanged', 'RegenerationHealthEnergyComboChanged', 'RegenerationPlayerComboChanged'])('@verified 2026-12-26: %s goes to the health of players and mobs', name => {
            const p = {0: 1001, 252: EventCodes[name]};
            EventRouter.onEvent(p);

            expect(handlers.playersHandler.UpdatePlayerHealth).toHaveBeenCalledWith(p);
            expect(handlers.mobsHandler.updateMobHealthRegen).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent HealthUpdate (6)
    // -------------------------------------------------------------------------
    describe('onEvent HealthUpdate', () => {
        // @verified 2026-04-18: health update dispatches to both players and mobs handlers
        test('HealthUpdate: dispatches UpdatePlayerLooseHealth and updateMobHealth', () => {
            // synthetic: no specific health-update fixture in corpus
            const p = {0: 1001, 252: EventCodes.HealthUpdate};

            EventRouter.onEvent(p);

            expect(handlers.playersHandler.UpdatePlayerLooseHealth).toHaveBeenCalledWith(p);
            expect(handlers.mobsHandler.updateMobHealth).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent HealthUpdates (7)
    // -------------------------------------------------------------------------
    describe('onEvent HealthUpdates', () => {
        test('synthetic: HealthUpdates dispatches updateMobHealthBulk', () => {
            const p = {0: 1001, 252: EventCodes.HealthUpdates};

            EventRouter.onEvent(p);

            expect(handlers.mobsHandler.updateMobHealthBulk).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewRandomDungeonExit (324)
    // -------------------------------------------------------------------------
    describe('onEvent NewRandomDungeonExit', () => {
        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture, real P[252]=324.
        test('onEvent routes NewRandomDungeonExit (P[252]=324) to dungeonsHandler.dungeonEvent', async () => {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 324).parameters);

            EventRouter.onEvent(p);

            expect(handlers.dungeonsHandler.dungeonEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewLootChest (392)
    // -------------------------------------------------------------------------
    describe('onEvent NewLootChest', () => {
        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture, real P[252]=392.
        test('onEvent routes NewLootChest (P[252]=392) to chestsHandler.addChestEvent', async () => {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 392).parameters);

            EventRouter.onEvent(p);

            expect(handlers.chestsHandler.addChestEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewFishingZoneObject (360)
    // -------------------------------------------------------------------------
    describe('onEvent NewFishingZoneObject', () => {
        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture, real P[252]=360.
        test('onEvent routes NewFishingZoneObject (P[252]=360) to fishingHandler.newFishEvent', async () => {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 360).parameters);

            EventRouter.onEvent(p);

            expect(handlers.fishingHandler.newFishEvent).toHaveBeenCalledWith(p);
        });

        // @verified 2026-10-24: FishingNodeFish variant, dispatch verified after the 2026-10-12 EventCodes refresh.
        test('onEvent routes NewFishingZoneObject FishingNodeFish variant (P[252]=360) to newFishEvent', async () => {
            // pcap-derived shape: fishing/spawn.json message[2]. Code resynced to 360 after the 2026-10-12 patch (SAT+AFM+ADC), pending live-capture re-verification.
            const fix = await loadFixture('fishing', 'spawn');
            const p = normalizeParams(fix.messages[2].parameters);
            p[252] = 360;

            EventRouter.onEvent(p);

            expect(handlers.fishingHandler.newFishEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent FishingFinished (357)
    // -------------------------------------------------------------------------
    describe('onEvent FishingFinished', () => {
        // @verified 2026-10-24: dispatch verified after the 2026-10-12 EventCodes refresh against three upstream enums.
        test('onEvent routes FishingFinished (P[252]=357) to fishingHandler.fishingEnd', () => {
            // synthetic: no fishingEnd fixture in corpus
            const p = {0: 999, 252: 357};

            EventRouter.onEvent(p);

            expect(handlers.fishingHandler.fishingEnd).toHaveBeenCalledWith(p);
        });
    });

    describe('own fishing cast', () => {
        const castMessage = async code => (await loadCast('win-t5')).map(({parameters}) => parameters)
            .find(parameters => [parameters[252], parameters[253]].includes(code));

        test('@verified 2026-12-27: pcap-derived: request 318 throws the line', async () => {
            const cast = await castMessage(318);

            EventRouter.onRequest(cast);

            expect(handlers.fishingHandler.castLine).toHaveBeenCalledWith(cast);
        });

        test('@verified 2026-12-27: pcap-derived: event 359 updates the float', async () => {
            const landing = await castMessage(359);

            EventRouter.onEvent(landing);

            expect(handlers.fishingHandler.updateFloat).toHaveBeenCalledWith(landing);
        });

        test('@verified 2026-12-27: pcap-derived: event 361 hooks the fish', async () => {
            const miniGame = await castMessage(361);

            EventRouter.onEvent(miniGame);

            expect(handlers.fishingHandler.hookFish).toHaveBeenCalledWith(miniGame);
        });
    });

    describe('onEvent UpdateLootChest', () => {
        test('@verified 2026-12-25: pcap-derived: a chest update goes to chestsHandler.updateChestEvent', async () => {
            const p = (await loadFixture('chests', 'update')).messages.map(m => normalizeParams(m.parameters)).find(m => m[252] === 393);

            EventRouter.onEvent(p);

            expect(handlers.chestsHandler.updateChestEvent).toHaveBeenCalledWith(p);
        });
    });

    describe('onEvent LocalTreasuresUpdate', () => {
        test('@verified 2026-12-25: pcap-derived: the treasure list of the zone goes to treasuresHandler.updateList', async () => {
            const p = normalizeParams((await loadFixture('treasures', 'zone-list')).messages[0].parameters);
            expect(p[252]).toBe(284);

            EventRouter.onEvent(p);

            expect(handlers.treasuresHandler.updateList).toHaveBeenCalledWith(p);
        });

        test('pcap-derived: an object released on the ground goes to treasuresHandler.updateReleased', async () => {
            const p = normalizeParams((await loadFixture('treasures', 'released-object')).messages[0].parameters);
            EventRouter.onEvent(p);
            expect(handlers.treasuresHandler.updateReleased).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // onEvent NewCagedObject (532) + CagedObjectStateUpdated (533)
    // -------------------------------------------------------------------------
    describe('onEvent WispCage', () => {
        // @verified 2026-10-24: pcap-derived from the 2026-10-24 capture, real P[252]=532.
        test('onEvent routes NewCagedObject (P[252]=532) to wispCageHandler.newCageEvent', async () => {
            const fix = await loadFixture('router', 'patch-2026-10-12');
            const p = normalizeParams(fix.messages.find(m => m.parameters['252'] === 532).parameters);

            EventRouter.onEvent(p);

            expect(handlers.wispCageHandler.newCageEvent).toHaveBeenCalledWith(p);
        });

        // @verified 2026-10-24: dispatch verified after the 2026-10-12 EventCodes refresh against three upstream enums. Capture-70 has no CagedObjectStateUpdated events so this stays synthetic.
        test('onEvent routes CagedObjectStateUpdated (P[252]=533) to wispCageHandler.cageOpenedEvent', () => {
            // synthetic: no wispcage-opened fixture in corpus
            const p = {0: 777, 252: 533};

            EventRouter.onEvent(p);

            expect(handlers.wispCageHandler.cageOpenedEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // No-op event codes (no handler method should be called)
    // -------------------------------------------------------------------------
    describe('onEvent no-op codes', () => {
        const noop_cases = [
            ['HarvestStart', EventCodes.HarvestStart],
            ['HarvestCancel', EventCodes.HarvestCancel],
            ['InventoryPutItem', EventCodes.InventoryPutItem],
            ['InventoryDeleteItem', EventCodes.InventoryDeleteItem],
            ['InventoryState', EventCodes.InventoryState],
            ['NewSimpleItem', EventCodes.NewSimpleItem],
            ['NewEquipmentItem', EventCodes.NewEquipmentItem],
            ['NewJournalItem', EventCodes.NewJournalItem],
            ['UpdateFame', EventCodes.UpdateFame],
            ['UpdateMoney', EventCodes.UpdateMoney],
        ];

        // @verified 2026-04-18: all these codes are explicit no-ops in the switch table
        test.each(noop_cases)('%s (%i) does not invoke any handler method', (name, code) => {
            // synthetic: minimal params to exercise the switch case
            EventRouter.onEvent({0: 1, 252: code});

            expect(allHandlerCalls()).toHaveLength(0);
        });

        // @verified 2026-08-31: the debug log resolves the event name from the generated table.
        test('event name in the debug log is resolved from the generated table', () => {
            EventRouter.onEvent({0: 1, 252: EventCodes.Leave});

            expect(window.logger.debug).toHaveBeenCalledWith(
                expect.anything(),
                `Event_${EventCodes.Leave}_ID_1`,
                expect.objectContaining({eventName: 'Leave'})
            );
        });

        // @verified 2026-08-31: a code absent from the generated table falls back to Unknown_<code>.
        test('event name falls back to Unknown for a code absent from the table', () => {
            EventRouter.onEvent({0: 1, 252: 9999});

            expect(window.logger.debug).toHaveBeenCalledWith(
                expect.anything(),
                'Event_9999_ID_1',
                expect.objectContaining({eventName: 'Unknown_9999'})
            );
        });

        // @verified 2026-04-18: completely unknown code produces no side effect and no throw
        test('unknown event code 9999 does not invoke any handler method and does not throw', () => {
            // synthetic
            expect(() => {
                EventRouter.onEvent({0: 1, 252: 9999});
            }).not.toThrow();

            expect(allHandlerCalls()).toHaveLength(0);
        });
    });

    // -------------------------------------------------------------------------
    // restoreMapFromSession (#57)
    // -------------------------------------------------------------------------
    describe('restoreMapFromSession', () => {
        // @verified 2026-04-25: derives isBZ from saved mapId, ignores stale persisted value (#57)
        test('overrides stale persisted isBZ with zonesDatabase lookup on restore', () => {
            sessionStorage.setItem('lastMapDisplayed', JSON.stringify({
                mapId: '0317',
                hX: 100,
                hY: 200,
                isBZ: false,
                timestamp: Date.now()
            }));

            EventRouter.restoreMapFromSession();

            expect(map.id).toBe('0317');
            expect(map.isBZ).toBe(true);

            sessionStorage.clear();
        });

        test('restores safe zone with isBZ false', () => {
            sessionStorage.setItem('lastMapDisplayed', JSON.stringify({
                mapId: '0000',
                hX: 0,
                hY: 0,
                isBZ: true,
                timestamp: Date.now()
            }));

            EventRouter.restoreMapFromSession();

            expect(map.id).toBe('0000');
            expect(map.isBZ).toBe(false);

            sessionStorage.clear();
        });
    });

    // -------------------------------------------------------------------------
    // MIST-117 op 477 discriminant onRequest
    // -------------------------------------------------------------------------
    describe('MIST-117 op 477 discriminant onRequest', () => {
        // @verified 2026-05-12: capture 21-44-17 Mist#0 (Brecilien solo non-lethal).
        // op 477 without param[2] caches a non-lethal pending choice.
        test('onRequest op 477 without param[2] caches lethal=false', () => {
            EventRouter.onRequest({1: 8, 253: 477});

            expect(EventRouter._debugGetPendingMistChoice()).toMatchObject({lethal: false});
        });

        // @verified 2026-05-12: capture 21-44-17 Mist#1 (solo lethal, param[2]=2).
        test('onRequest op 477 with param[2]=2 caches lethal=true (solo lethal)', () => {
            EventRouter.onRequest({1: 8, 2: 2, 253: 477});

            expect(EventRouter._debugGetPendingMistChoice()).toMatchObject({lethal: true});
        });

        // @verified 2026-05-12: capture 23-28-09 Mist#0 (duo lethal, param[2]=4).
        test('onRequest op 477 with param[2]=4 caches lethal=true (duo lethal)', () => {
            EventRouter.onRequest({1: 8, 2: 4, 253: 477});

            expect(EventRouter._debugGetPendingMistChoice()).toMatchObject({lethal: true});
        });

        // @verified 2026-05-12: synthetic guard. op 477 with param[1] != 8 ignored (not a Brecilien NPC interaction).
        test('onRequest op 477 with param[1] != 8 ignored', () => {
            EventRouter.onRequest({0: 999, 1: 99, 253: 477});

            expect(EventRouter._debugGetPendingMistChoice()).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // MIST-117 applyMapChange consumption
    // -------------------------------------------------------------------------
    describe('MIST-117 applyMapChange consumption', () => {
        // @verified 2026-05-12: full pipeline op 477 lethal then Mist Join.
        test('applyMapChange consumes pendingMistChoice and forces black on lethal', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@deadbeef-1', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@deadbeef-1')).toBe('black');
        });

        // @verified 2026-05-12: op 477 non-lethal then Mist Join, forced yellow despite safe origin.
        test('applyMapChange consumes pendingMistChoice and forces yellow when non-lethal', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@deadbeef-2', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@deadbeef-2')).toBe('yellow');
        });

        // @verified 2026-05-12: synthetic. Choice older than 30s is ignored, fallback inheritance applies.
        test('applyMapChange ignores expired pendingMistChoice (>30s)', () => {
            map.id = '5001';
            vi.useFakeTimers();
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            vi.advanceTimersByTime(31000);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@deadbeef-3', 9: [0, 0]}, clearHandlers);
            vi.useRealTimers();

            expect(zonesDatabase.getPvpType('@MISTS@deadbeef-3')).toBe('unknown');
        });

        // @verified 2026-05-12: synthetic. Pending choice cleared after successful consumption.
        test('applyMapChange clears pendingMistChoice after consumption', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@deadbeef-4', 9: [0, 0]}, clearHandlers);

            expect(EventRouter._debugGetPendingMistChoice()).toBeNull();
        });
    });

    // -------------------------------------------------------------------------
    // MIST-119 sanctuary chain
    // -------------------------------------------------------------------------
    describe('MIST-119 sanctuary chain', () => {
        // @verified 2026-05-14: capture 19-38-46 sequence 0220 -> @MISTS@8dfbe1cb -> @MISTSDUNGEON@c21e6e24 -> @MISTS@254f55bc.
        test('Mist -> Knightfall Abbey -> Mist preserves yellow pvpType', () => {
            map.id = '0220';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@8dfbe1cb', 9: [0, 0]}, clearHandlers);
            expect(zonesDatabase.getPvpType('@MISTS@8dfbe1cb')).toBe('yellow');

            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTSDUNGEON@c21e6e24', 9: [0, 0]}, clearHandlers);

            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@254f55bc', 9: [0, 0]}, clearHandlers);
            expect(zonesDatabase.getPvpType('@MISTS@254f55bc')).toBe('yellow');
        });

        // @verified 2026-05-14: same capture; abbey banner must reflect parent Mist class (issue #119 audio bug).
        test('Knightfall Abbey entry registers an override that mirrors the parent Mist pvpType', () => {
            map.id = '0220';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@8dfbe1cb', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTSDUNGEON@c21e6e24', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTSDUNGEON@c21e6e24')).toBe('yellow');
        });

        // @verified 2026-05-14: synthetic. Black BZ -> Mist -> abbey -> Mist preserves black across the chain.
        test('BZ Mist -> Abbey -> BZ Mist preserves black pvpType', () => {
            map.id = '0316';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@bz-1', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTSDUNGEON@deadbeef', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@bz-2', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTSDUNGEON@deadbeef')).toBe('black');
            expect(zonesDatabase.getPvpType('@MISTS@bz-2')).toBe('black');
        });

        // @verified 2026-05-14: synthetic. Chain TTL boundary.
        test('Override chain expires after 30 minutes', () => {
            zonesDatabase.clearAllMistOverrides();

            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-05-14T12:00:00Z'));

            map.id = '0220';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@yellow-1', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTSDUNGEON@long-stay', 9: [0, 0]}, clearHandlers);

            vi.advanceTimersByTime(30 * 60 * 1000 + 1000);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@post-expiry', 9: [0, 0]}, clearHandlers);

            vi.useRealTimers();
            sessionStorage.clear();

            expect(zonesDatabase.getPvpType('@MISTS@post-expiry')).toBe('unknown');
        });

        // @verified 2026-05-14: synthetic. Transit through a real zone clears the chain.
        test('Mist -> real zone -> Mist clears the chain (no false propagation)', () => {
            map.id = '0316';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@chain-bz', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '0220', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@new-yellow', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@new-yellow')).toBe('yellow');
            expect(EventRouter._debugGetLastActiveMistOverride()?.pvpType).toBe('yellow');
        });

        // @verified 2026-05-14: synthetic. Resetting the router clears the chain.
        test('reset() clears lastActiveMistOverride', () => {
            map.id = '0316';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@chain-bz', 9: [0, 0]}, clearHandlers);

            EventRouter.reset();

            expect(EventRouter._debugGetLastActiveMistOverride()).toBeNull();
        });
    });

    describe('NewRandomDungeonExit routing', () => {
        // pcap-derived dungeons/spawn fixture, whose code was 325 before the patch
        test.each([
            ['the abbey entrance', '6', 'SHARED_MIST_DUNGEON_ENTRANCE_SMALL'],
            ['a random dungeon', '4', 'RD_DUNGEON_BLACK_3'],
            ['the portal a wisp opens', '6', 'SHARED_MIST_WISP_PORTAL_MOB'],
        ])('@verified 2026-12-26: %s goes to dungeonsHandler', async (_, key, template) => {
            const fix = await loadFixture('dungeons', 'spawn');
            const p = normalizeParams(fix.messages.find(m => m.parameters[key] === template).parameters);
            p[252] = EventCodes.NewRandomDungeonExit;

            EventRouter.onEvent(p);

            expect(handlers.dungeonsHandler.dungeonEvent).toHaveBeenCalledWith(p);
        });
    });

    // -------------------------------------------------------------------------
    // MIST-117/119 pvpType persistence across SPA navigation
    // -------------------------------------------------------------------------
    describe('MIST-117/119 pvpType persistence', () => {
        beforeEach(() => {
            sessionStorage.clear();
        });

        // @verified 2026-05-16: bug report. User entered a Brec lethal Mist (black banner),
        // switched tab, came back. Without pvpType in the persisted payload, restore inherits
        // from origin 5001 = safe = green banner.
        test('Brec lethal Mist override persists pvpType, not just originZoneId', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-letal', 9: [0, 0]}, clearHandlers);

            const persisted = JSON.parse(sessionStorage.getItem('activeMistOverride'));
            expect(persisted.pvpType).toBe('black');
        });

        // @verified 2026-05-16: companion to the above. restoreMistOverrideFromSession must
        // forward pvpType to setMistOverride so Brec lethal stays black after SPA navigation.
        test('restoreMistOverrideFromSession applies persisted pvpType (Brec lethal stays black)', () => {
            sessionStorage.setItem('activeMistOverride', JSON.stringify({
                mistMapId: '@MISTS@brec-letal',
                originZoneId: '5001',
                pvpType: 'black',
                timestamp: Date.now()
            }));

            EventRouter.restoreMistOverrideFromSession();

            expect(zonesDatabase.getPvpType('@MISTS@brec-letal')).toBe('black');
        });

        // @verified 2026-05-16: companion. Brec non-lethal stays yellow on restore.
        test('restoreMistOverrideFromSession applies persisted yellow pvpType (Brec non-lethal)', () => {
            sessionStorage.setItem('activeMistOverride', JSON.stringify({
                mistMapId: '@MISTS@brec-yellow',
                originZoneId: '5001',
                pvpType: 'yellow',
                timestamp: Date.now()
            }));

            EventRouter.restoreMistOverrideFromSession();

            expect(zonesDatabase.getPvpType('@MISTS@brec-yellow')).toBe('yellow');
        });

        // @verified 2026-05-16: backward compat. Legacy payloads without pvpType still
        // restore via origin inheritance (the prior MIST-90 behavior). BZ origin -> black.
        test('restoreMistOverrideFromSession without persisted pvpType falls back to origin inheritance', () => {
            sessionStorage.setItem('activeMistOverride', JSON.stringify({
                mistMapId: '@MISTS@bz-legacy',
                originZoneId: '3316',
                timestamp: Date.now()
            }));

            EventRouter.restoreMistOverrideFromSession();

            expect(zonesDatabase.getPvpType('@MISTS@bz-legacy')).toBe('black');
        });

        // @verified 2026-05-16: sanctuary persistence. When the user switches tab while inside
        // an abbey, the abbey override must survive so the in-abbey banner stays correct.
        test('Knightfall Abbey entry persists the abbey override with parent pvpType', () => {
            map.id = '0220';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@parent', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTSDUNGEON@abbey-1', 9: [0, 0]}, clearHandlers);

            const persisted = JSON.parse(sessionStorage.getItem('activeMistOverride'));
            expect(persisted.mistMapId).toBe('@MISTSDUNGEON@abbey-1');
            expect(persisted.pvpType).toBe('yellow');
        });

        // @verified 2026-05-16: chain restoration. After restore from a Mist override,
        // lastActiveMistOverride must be populated so chain logic works for subsequent
        // abbey transitions.
        test('restoreMistOverrideFromSession also rebuilds lastActiveMistOverride for chain', () => {
            sessionStorage.setItem('activeMistOverride', JSON.stringify({
                mistMapId: '@MISTS@chain-bz',
                originZoneId: '3316',
                pvpType: 'black',
                timestamp: Date.now()
            }));

            EventRouter.restoreMistOverrideFromSession();
            const restored = EventRouter._debugGetLastActiveMistOverride();

            expect(restored).toMatchObject({
                mistMapId: '@MISTS@chain-bz',
                originZoneId: '3316',
                pvpType: 'black'
            });
        });
    });

    // -------------------------------------------------------------------------
    // Random dungeons
    // -------------------------------------------------------------------------
    // pcap-derived sequence (2026-12-05): Join 1355, Join @RANDOMDUNGEON@75f0cd5b, ChangeCluster 1355, Join 1355.
    // In the captures, the PvP type of a dungeon entrance is always the one of the zone it stands in.
    describe('Random dungeons', () => {
        const DUNGEON = '@RANDOMDUNGEON@75f0cd5b-7953-47bf-b92d-d6780a345c3b';

        beforeEach(() => {
            sessionStorage.clear();
            zonesDatabase.clearAllMistOverrides();
        });

        test('@verified 2026-12-27: a dungeon takes the name and the PvP type of the zone the player came from', () => {
            join('1355');
            join(DUNGEON);

            expect(zonesDatabase.getZone(DUNGEON)).toMatchObject({name: 'Dungeon of Greenshore Bay', pvpType: 'black', tier: 0});
            expect(map.isBZ).toBe(true);
        });

        // A Mist entered from a red zone is black, a dungeon stays red.
        test.each([['3208', 'red'], ['0220', 'yellow'], ['0206', 'safe']])(
            '@verified 2026-12-27: a dungeon entered from zone %s is %s', (zone, pvpType) => {
                join(zone);
                join(DUNGEON);

                expect(zonesDatabase.getPvpType(DUNGEON)).toBe(pvpType);
            });

        test('@verified 2026-12-27: a player who shows up in a black zone dungeon is a threat', async () => {
            handlers.playersHandler = new PlayersHandler();
            const {messages} = await loadFixture('players', 'spawn');
            const spawn = messages.find(m => m.kind === 'event' && m.parameters['252'] === EventCodes.NewCharacter);
            join('1355');
            join(DUNGEON);

            EventRouter.onEvent(normalizeParams(spawn.parameters));

            expect(handlers.playersHandler.getThreatPlayers()).toHaveLength(1);
        });

        test('@verified 2026-12-27: a Mist keeps its type through a dungeon and back', () => {
            join('5001');
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            join('@MISTS@lethal');
            join(DUNGEON);
            expect(zonesDatabase.getPvpType(DUNGEON)).toBe('black');

            join('@MISTS@lethal');

            expect(zonesDatabase.getZone('@MISTS@lethal')).toMatchObject({name: 'Mist of Brecilien', pvpType: 'black'});
        });

        test('@verified 2026-12-27: a second dungeon keeps the type of the first', () => {
            join('1355');
            join(DUNGEON);
            join('@RANDOMDUNGEON@next-floor');

            expect(zonesDatabase.getZone('@RANDOMDUNGEON@next-floor')).toMatchObject({name: 'Dungeon of Greenshore Bay', pvpType: 'black'});
        });

        test('@verified 2026-12-27: a page reloaded inside a dungeon keeps its type', () => {
            join('3208');
            join(DUNGEON);
            zonesDatabase.clearAllMistOverrides();

            EventRouter.restoreMistOverrideFromSession();

            expect(zonesDatabase.getZone(DUNGEON)).toMatchObject({name: 'Dungeon of Bowscale Fell', pvpType: 'red'});
        });

        test('@verified 2026-12-27: going back to the zone forgets the dungeon', () => {
            join('1355');
            join(DUNGEON);
            EventRouter.onResponse({253: OperationCodes.ChangeCluster, 0: '1355'}, clearHandlers);

            expect(zonesDatabase.overrides.size).toBe(0);
            expect(sessionStorage.getItem('activeMistOverride')).toBeNull();
        });

        test('synthetic: a radar started inside a dungeon does not know its PvP type', () => {
            join(DUNGEON);

            expect(zonesDatabase.getPvpType(DUNGEON)).toBe('unknown');
            expect(map.isBZ).toBe(false);
        });
    });

    // -------------------------------------------------------------------------
    // MIST-119 Mist-to-Mist chain (border exit between two Mists)
    // -------------------------------------------------------------------------
    describe('MIST-119 Mist-to-Mist chain', () => {
        // @verified 2026-05-16: bug report. Brec lethal -> Mist A (black) -> Mist B via border
        // exit (no op 477). B currently inherits from origin 5001 = safe = green. Should stay black.
        test('Brec lethal Mist -> Mist via border exit preserves black pvpType', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-A', 9: [0, 0]}, clearHandlers);
            expect(zonesDatabase.getPvpType('@MISTS@brec-A')).toBe('black');

            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-B', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@brec-B')).toBe('black');
        });

        // @verified 2026-05-16: same logic, 3 hops. Brec lethal -> A -> B -> C all black.
        test('Brec lethal chain across 3 Mists preserves black throughout', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-A', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-B', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-C', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@brec-C')).toBe('black');
        });

        // @verified 2026-05-16: Brec non-lethal yellow inherits across hops.
        test('Brec non-lethal Mist -> Mist preserves yellow pvpType', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-yA', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-yB', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@brec-yB')).toBe('yellow');
        });

        // @verified 2026-05-16: regression. Royal yellow -> Mist A -> Mist B both yellow (already
        // worked via origin inheritance, regression guard for the new chain logic).
        test('Royal yellow Mist -> Mist preserves yellow', () => {
            map.id = '0220';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@royal-A', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@royal-B', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@royal-B')).toBe('yellow');
        });

        // @verified 2026-05-16: regression. BZ -> Mist A -> Mist B both black (already worked).
        test('BZ Mist -> Mist preserves black', () => {
            map.id = '0316';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@bz-A', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@bz-B', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@bz-B')).toBe('black');
        });

        // @verified 2026-05-22: capture 14-07-27 sequence 2204 (Deadvein Gully, red) -> Mist.
        // Red zones are lethal full-loot; the Mist must be classified black so any player triggers
        // the threat gate (isPlayerThreat black -> true), not just faction 255.
        test('red zone -> Mist classifies as black (lethal), not red', () => {
            map.id = '2204';
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@from-red', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@from-red')).toBe('black');
        });

        // @verified 2026-05-16: regression. Brec lethal Mist -> back to Brec -> re-talk NPC ->
        // new Mist with own choice. Transit through real zone clears chain, new op 477 sets fresh
        // forcedPvpType. Ensures the new chain logic does not leak state across real-zone transits.
        test('Brec lethal -> Mist -> Brec -> new lethal Mist starts a fresh black override', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@first', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '5001', 9: [0, 0]}, clearHandlers);
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@second', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTS@second')).toBe('black');
        });

        // @verified 2026-05-16: defensive. Confirms the Mist-to-Mist elif does NOT capture
        // @MISTSDUNGEON@ prefixes. Brec lethal -> Mist -> abbey -> Mist must keep black via
        // the SANCTUARY branch (chain through lastActiveMistOverride), not via the plain-Mist
        // elif (which would inherit from a wrong source if it fired here).
        test('@MISTSDUNGEON@ previousMapId routes through sanctuary branch, not plain-Mist branch', () => {
            map.id = '5001';
            EventRouter.onRequest({0: 1, 1: 8, 2: 2, 253: 477});
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-pre-abbey', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTSDUNGEON@inner', 9: [0, 0]}, clearHandlers);
            EventRouter.onResponse({253: OperationCodes.Join, 8: '@MISTS@brec-post-abbey', 9: [0, 0]}, clearHandlers);

            expect(zonesDatabase.getPvpType('@MISTSDUNGEON@inner')).toBe('black');
            expect(zonesDatabase.getPvpType('@MISTS@brec-post-abbey')).toBe('black');
            expect(EventRouter._debugGetLastActiveMistOverride()?.mistMapId).toBe('@MISTS@brec-post-abbey');
        });
    });
});
