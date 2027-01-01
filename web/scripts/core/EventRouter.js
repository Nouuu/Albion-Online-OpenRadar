// EventRouter.js - WebSocket event routing to handlers
// Extracted from Utils.js during Phase 1B refactor

import {EventCodes} from '../utils/EventCodes.js';
import {OperationCodes} from '../utils/OperationCodes.js';
import {CATEGORIES} from '../constants/LoggerConstants.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {syncClock, ticksToMs} from '../handlers/TreasuresHandler.js';

function syncMapIsBZ() {
    if (!map) return;
    map.isBZ = zonesDatabase.isBlackZone(map.id);
}

const MIST_CHOICE_TTL_MS = 30000;
let pendingMistChoice = null;
let isWorldMapOpen = false;
let isZoneFromMap = false;
let seenInUnknownZone = [];

const PVP_TYPE_BY_WISP_COLOR = {YELLOW: 'yellow', BLACK: 'black'};
const PVP_TYPE_BY_MIST_TIER = {5: 'yellow', 8: 'black'};

// Sanctuary chain tracking
const MIST_CHAIN_TTL_MS = 30 * 60 * 1000;
let lastActiveMistOverride = null;

function isSanctuaryId(mapId) {
    return typeof mapId === 'string' && mapId.startsWith('@MISTSDUNGEON@');
}

function isPlainMistId(mapId) {
    return typeof mapId === 'string' && mapId.startsWith('@MISTS@');
}

function isRandomDungeonId(mapId) {
    return typeof mapId === 'string' && mapId.startsWith('@RANDOMDUNGEON@');
}

// Local player position (relative coords)
let lpX = 0.0;
let lpY = 0.0;

// Expose globally for debug access
window.lpX = lpX;
window.lpY = lpY;

// Dependency references (set via init)
let handlers = null;
let map = null;
let radarRenderer = null;

// Helper: Update local player position (DRY pattern)
function updateLocalPlayerPosition(x, y) {
    lpX = x;
    lpY = y;
    window.lpX = lpX;
    window.lpY = lpY;
    handlers?.playersHandler?.updateLocalPlayerPosition(lpX, lpY);
    radarRenderer?.setLocalPlayerPosition?.(lpX, lpY);
}

function persistMapToSession() {
    try {
        sessionStorage.setItem('lastMapDisplayed', JSON.stringify({
            mapId: map.id,
            hX: map.hX,
            hY: map.hY,
            isBZ: map.isBZ,
            mistClosesAt: map.mistClosesAt,
            instanceZone: zonesDatabase.instances.get(map.id),
            mist: zonesDatabase.mists.get(map.id),
            timestamp: Date.now()
        }));
    } catch (e) {
        window.logger?.warn(CATEGORIES.MAP, 'SessionStorageFailed', {error: e?.message});
    }
}

function persistMistOverride(mistMapId, originZoneId, pvpType) {
    try {
        sessionStorage.setItem('activeMistOverride', JSON.stringify({
            mistMapId,
            originZoneId,
            pvpType,
            timestamp: Date.now()
        }));
    } catch (e) {
        window.logger?.warn(CATEGORIES.MAP, 'MistOverridePersistFailed', {error: e?.message});
    }
}

function clearMistOverridePersistence() {
    try {
        sessionStorage.removeItem('activeMistOverride');
    } catch (e) {
        window.logger?.warn(CATEGORIES.MAP, 'MistOverrideClearFailed', {error: e?.message});
    }
}

function consumePendingMistChoice() {
    if (!pendingMistChoice) return null;
    const age = Date.now() - pendingMistChoice.ts;
    const choice = age <= MIST_CHOICE_TTL_MS ? pendingMistChoice : null;
    pendingMistChoice = null;
    return choice;
}

function setZone(zoneId) {
    seenInUnknownZone = [];
    map.id = zoneId;
    window.currentMapId = zoneId;
    syncMapIsBZ();
    radarRenderer?.setMap?.(map);
    persistMapToSession();
}

function overrideMist(mistMapId, originZoneId, forcedPvpType) {
    if (!zonesDatabase.setMistOverride(mistMapId, originZoneId, forcedPvpType)) return;
    const {pvpType} = zonesDatabase.getZone(mistMapId);
    lastActiveMistOverride = {mistMapId, originZoneId, pvpType, ts: Date.now()};
    persistMistOverride(mistMapId, originZoneId, pvpType);
}

function learnMistOrigin(zoneId) {
    const {originZoneId, pvpType} = zonesDatabase.getZone(map.id) ?? {};
    if (originZoneId) return;
    const isSafe = zonesDatabase.isSafeZone(zoneId);
    if (isSafe && !pvpType) return;
    overrideMist(map.id, zoneId, isSafe ? pvpType : undefined);
    syncMapIsBZ();
}

function learnMistPvpType(pvpType) {
    if (zonesDatabase.getPvpType(map.id) !== 'unknown') return;
    overrideMist(map.id, undefined, pvpType);
    syncMapIsBZ();
}

function applyMapChange(newMapId, logEvent, extraLogFields = {}) {
    const previousMapId = map.id;
    const wasZoneFromMap = isZoneFromMap;
    isZoneFromMap = false;
    map.mistClosesAt = null;

    // A random dungeon takes the PvP type of the place it was entered from, like a Mist
    if (isPlainMistId(newMapId) || isRandomDungeonId(newMapId)) {
        const choice = isPlainMistId(newMapId) ? consumePendingMistChoice() : null;
        let forcedPvpType = choice ? (choice.lethal ? 'black' : 'yellow') : undefined;
        let originId;

        if (isSanctuaryId(previousMapId)) {
            if (lastActiveMistOverride
                && (Date.now() - lastActiveMistOverride.ts) <= MIST_CHAIN_TTL_MS) {
                originId = lastActiveMistOverride.originZoneId;
                if (!forcedPvpType) {
                    forcedPvpType = lastActiveMistOverride.pvpType;
                }
            }
        } else if (isPlainMistId(previousMapId) || isRandomDungeonId(previousMapId)) {
            const prevOverride = zonesDatabase.getZone(previousMapId);
            if (prevOverride) {
                originId = prevOverride.originZoneId;
                if (!forcedPvpType) {
                    forcedPvpType = prevOverride.pvpType;
                }
            }
        } else if (!wasZoneFromMap || isRandomDungeonId(newMapId)) {
            originId = previousMapId;
        }

        overrideMist(newMapId, originId, forcedPvpType);
    } else if (isSanctuaryId(newMapId)) {
        if (lastActiveMistOverride
            && (Date.now() - lastActiveMistOverride.ts) <= MIST_CHAIN_TTL_MS) {
            zonesDatabase.setMistOverride(newMapId, lastActiveMistOverride.originZoneId, lastActiveMistOverride.pvpType);
            persistMistOverride(newMapId, lastActiveMistOverride.originZoneId, lastActiveMistOverride.pvpType);
        }
    } else {
        zonesDatabase.clearAllMistOverrides();
        clearMistOverridePersistence();
        pendingMistChoice = null;
        lastActiveMistOverride = null;
    }

    setZone(newMapId);
    window.logger?.info(CATEGORIES.MAP, logEvent, {
        previousMapId,
        newMapId,
        ...extraLogFields
    });
}

function isWorldMapOpenAfter({253: operation, 0: shownZones}, wasOpen) {
    if (operation !== OperationCodes.SubscribeToCluster) return wasOpen;
    return shownZones.length > 0;
}

function namesOwnZone({253: operation}, isOpen) {
    return operation === OperationCodes.GetClusterMapInfo && !isOpen;
}

function findOwnZone(trail) {
    let isOpen = false;
    for (const {params} of trail) {
        if (namesOwnZone(params, isOpen)) return params[0];
        isOpen = isWorldMapOpenAfter(params, isOpen);
    }
}

function learnZone(zoneId) {
    const seen = seenInUnknownZone;
    isZoneFromMap = true;
    setZone(zoneId);
    window.logger?.info(CATEGORIES.MAP, 'ZoneLearnedFromItsMap', {zoneId});
    if (!isPlainMistId(zoneId)) return;
    seen.forEach(readMist);
    persistMapToSession();
}

function readMistTier(mistTier) {
    if (!mistTier || zonesDatabase.mists.get(map.id)?.tier) return;
    zonesDatabase.setMistTier(map.id, mistTier);
}

function readMistPvpType(wispName, mistTier) {
    const wispColor = wispName?.split('_').at(-1);
    const pvpType = PVP_TYPE_BY_WISP_COLOR[wispColor] ?? PVP_TYPE_BY_MIST_TIER[mistTier];
    if (pvpType) learnMistPvpType(pvpType);
}

function readMistObjects(coordinates) {
    const positions = [];
    for (let i = 0; i < coordinates.length; i += 2) positions.push([coordinates[i], coordinates[i + 1]]);
    zonesDatabase.addMistObjects(map.id, positions);
}

function readMist({mobTypeId, wispName, landmark, objects}) {
    const mistTier = window.mobsDatabase?.getMobInfo(mobTypeId)?.mistTier;
    readMistTier(mistTier);
    readMistPvpType(wispName, mistTier);
    if (Array.isArray(landmark)) zonesDatabase.addMistLandmark(map.id, landmark);
    if (Array.isArray(objects)) readMistObjects(objects);
}

function readSurroundings(seen) {
    if (map.id === -1) seenInUnknownZone.push(seen);
    if (!isPlainMistId(map.id)) return;
    readMist(seen);
    persistMapToSession();
}

function decodeJoinPosition(p9) {
    if (p9 && p9.type === 'Buffer') {
        const dataView = new DataView(new Uint8Array(p9.data).buffer);
        updateLocalPlayerPosition(dataView.getFloat32(0, true), dataView.getFloat32(4, true));
        window.logger?.info(CATEGORIES.PLAYERS, 'OnResponse_JoinMap_BufferDecoded', {lpX, lpY});
        return;
    }
    if (Array.isArray(p9)) {
        updateLocalPlayerPosition(p9[0], p9[1]);
        window.logger?.info(CATEGORIES.PLAYERS, 'OnResponse_JoinMap_Array', {lpX, lpY});
        return;
    }
    window.logger?.error(CATEGORIES.PLAYERS, 'OnResponse_JoinMap_UnknownFormat', {
        param9: p9,
        param9Type: typeof p9
    });
}

function handleChangeClusterResponse(Parameters, clearHandlersCallback) {
    const newMapId = Parameters[0];
    // 1 = zone an instance is made from, absent for a plain zone; seen on the wire entering a player island.
    if (Parameters[1]) {
        zonesDatabase.setInstanceZone(newMapId, Parameters[1]);
        if (newMapId === map.id) persistMapToSession();
    }
    if (typeof newMapId !== 'string' || newMapId.length === 0 || newMapId === map.id) {
        return;
    }
    applyMapChange(newMapId, 'ChangeClusterResponse');
    clearHandlersCallback();
}

function handleJoinResponse(Parameters, clearHandlersCallback) {
    decodeJoinPosition(Parameters[9]);
    if (typeof Parameters[8] === 'string' && Parameters[8].length > 0) {
        applyMapChange(Parameters[8], 'MapChangedFromJoinMap');
    }
    clearHandlersCallback();
}

const EVENT_NAMES_BY_CODE = new Map(Object.entries(EventCodes).map(([name, code]) => [code, name]));

// Helper function to get event name (for debugging)
function getEventName(eventCode) {
    return EVENT_NAMES_BY_CODE.get(eventCode) ?? `Unknown_${eventCode}`;
}

export function init(deps) {
    handlers = deps.handlers;
    map = deps.map;
    radarRenderer = deps.radarRenderer;
}

export function setRadarRenderer(renderer) {
    radarRenderer = renderer;
}

export function getLocalPlayerPosition() {
    return {x: lpX, y: lpY};
}

export function _debugGetPendingMistChoice() {
    return pendingMistChoice;
}

export function restoreMistOverrideFromSession() {
    try {
        const saved = sessionStorage.getItem('activeMistOverride');
        if (!saved) return;
        const data = JSON.parse(saved);
        if (data && typeof data.mistMapId === 'string') {
            overrideMist(data.mistMapId, data.originZoneId, data.pvpType);
            window.logger?.info(CATEGORIES.MAP, 'MistOverrideRestored', {
                mistMapId: data.mistMapId,
                originZoneId: data.originZoneId,
                pvpType: data.pvpType,
                age: Date.now() - (data.timestamp || 0)
            });
        }
    } catch (e) {
        window.logger?.warn(CATEGORIES.MAP, 'MistOverrideRestoreFailed', {error: e?.message});
    }
}

export function restoreMapFromSession() {
    if (!map) return;

    try {
        const savedMap = sessionStorage.getItem('lastMapDisplayed');
        window.logger?.debug(CATEGORIES.MAP, 'SessionRestoreAttempt', {
            hasData: !!savedMap
        });

        if (savedMap) {
            const data = JSON.parse(savedMap);

            if (data.mapId !== undefined && data.mapId !== null && data.mapId !== -1) {
                map.id = data.mapId;
                map.hX = data.hX || 0;
                map.hY = data.hY || 0;
                map.mistClosesAt = data.mistClosesAt;
                if (data.instanceZone) zonesDatabase.setInstanceZone(map.id, data.instanceZone);
                if (data.mist) zonesDatabase.mists.set(map.id, data.mist);
                syncMapIsBZ();
                window.currentMapId = map.id;

                window.logger?.info(CATEGORIES.MAP, 'MapRestoredFromSession', {
                    mapId: map.id,
                    age: Date.now() - (data.timestamp || 0)
                });
            }
        }
    } catch (e) {
        window.logger?.warn(CATEGORIES.MAP, 'SessionRestoreFailed', {error: e?.message});
    }
}

export function onEvent(Parameters) {
    const id = parseInt(Parameters[0]);
    const eventCode = Parameters[252];

    window.logger?.debug(CATEGORIES.NETWORK, `Event_${eventCode}_ID_${id}`, {
        id,
        eventCode,
        eventName: getEventName(eventCode),
        parameters: Parameters
    });

    const {
        playersHandler, mobsHandler, harvestablesHandler, chestsHandler,
        dungeonsHandler, fishingHandler, wispCageHandler
    } = handlers;

    switch (eventCode) {
        case EventCodes.Leave:
            playersHandler.removePlayer(id);
            mobsHandler.removeMist(id);
            mobsHandler.removeMob(id);
            dungeonsHandler.removeDungeon(id);
            chestsHandler.removeChest(id);
            fishingHandler.removeFish(id);
            wispCageHandler.removeCage(id);
            handlers.treasuresHandler?.removeReleased(id);
            harvestablesHandler.removeHarvestable(id, 'leave');
            break;

        case EventCodes.Move:
            const posX = Parameters[4];
            const posY = Parameters[5];
            mobsHandler.updateMistPosition(id, posX, posY);
            mobsHandler.updateMobPosition(id, posX, posY);
            break;

        case EventCodes.NewCharacter:
            playersHandler.handleNewPlayerEvent(id, Parameters);
            break;

        case EventCodes.NewSimpleHarvestableObjectList: {
            const {3: nodePositions} = Parameters;
            harvestablesHandler.newSimpleHarvestableObject(Parameters);
            readSurroundings({objects: nodePositions});
            break;
        }

        case EventCodes.NewHarvestableObject:
            harvestablesHandler.newHarvestableObject(id, Parameters);
            break;

        case EventCodes.HarvestableChangeState:
            harvestablesHandler.HarvestUpdateEvent(Parameters);
            break;

        case EventCodes.HarvestStart:
        case EventCodes.HarvestCancel:
            // Handled by HarvestablesHandler via database validation
            break;

        case EventCodes.HarvestFinished:
            harvestablesHandler.harvestFinished(Parameters);
            break;

        case EventCodes.InventoryPutItem:
        case EventCodes.InventoryDeleteItem:
        case EventCodes.InventoryState:
        case EventCodes.NewSimpleItem:
        case EventCodes.NewEquipmentItem:
        case EventCodes.NewJournalItem:
        case EventCodes.UpdateFame:
        case EventCodes.UpdateMoney:
            // Inventory/economy events - not currently used
            break;

        case EventCodes.MobChangeState:
            mobsHandler.updateEnchantEvent(Parameters);
            break;

        // The two combo events carry the health in the same keys, energy and mount after it: fixtures players/health and mobs/health-reset
        case EventCodes.RegenerationHealthChanged:
        case EventCodes.RegenerationHealthEnergyComboChanged:
        case EventCodes.RegenerationPlayerComboChanged:
            playersHandler.UpdatePlayerHealth(Parameters);
            mobsHandler.updateMobHealthRegen(Parameters);
            break;

        case EventCodes.HealthUpdate:
            playersHandler.UpdatePlayerLooseHealth(Parameters);
            mobsHandler.updateMobHealth(Parameters);
            break;

        case EventCodes.HealthUpdates:
            playersHandler.updatePlayerHealthBulk(Parameters);
            mobsHandler.updateMobHealthBulk(Parameters);
            break;

        case EventCodes.CharacterEquipmentChanged:
            playersHandler.updateItems(id, Parameters);
            break;

        case EventCodes.NewMob: {
            const {1: mobTypeId, 7: position, 33: wispName} = Parameters;
            mobsHandler.NewMobEvent(Parameters);
            readSurroundings({mobTypeId, objects: position, wispName});
            break;
        }

        case EventCodes.NewMistsWispSpawn:
        case EventCodes.NewMistsBorderExit: {
            const {1: landmark} = Parameters;
            readSurroundings({landmark});
            break;
        }

        case EventCodes.Mounted:
            playersHandler.handleMountedPlayerEvent(id, Parameters);
            break;

        case EventCodes.NewRandomDungeonExit:
            dungeonsHandler.dungeonEvent(Parameters);
            break;

        case EventCodes.NewLootChest: {
            const {1: position} = Parameters;
            chestsHandler.addChestEvent(Parameters);
            readSurroundings({objects: position});
            break;
        }

        case EventCodes.UpdateLootChest:
            chestsHandler.updateChestEvent(Parameters);
            break;

        case EventCodes.LocalTreasuresUpdate:
            handlers.treasuresHandler?.updateList(Parameters);
            break;

        case EventCodes.NewPowerCrystalObject:
            handlers.treasuresHandler?.updateReleased(Parameters);
            break;

        case EventCodes.NewCagedObject:
            wispCageHandler.newCageEvent(Parameters);
            break;

        case EventCodes.CagedObjectStateUpdated:
            wispCageHandler.cageOpenedEvent(Parameters);
            break;

        case EventCodes.NewFishingZoneObject:
            fishingHandler.newFishEvent(Parameters);
            break;

        case EventCodes.FishingFinished:
            fishingHandler.fishingEnd(Parameters);
            break;

        case EventCodes.NewFloatObject:
            fishingHandler.updateFloat(Parameters);
            break;

        case EventCodes.FishingMiniGame:
            fishingHandler.hookFish(Parameters);
            break;

        case EventCodes.ChangeFlaggingFinished:
            playersHandler.updatePlayerFaction(Parameters[0], Parameters[1]);
            break;

        case EventCodes.MistsPlayerJoinedInfo: {
            const {2: newMapId, 4: worldZoneId} = Parameters;
            // Event 521 [2]: where the immediate return exit leads, never the current instance.
            const inMists = isPlainMistId(map.id) || isSanctuaryId(map.id);
            if (Parameters[3] === true && typeof newMapId === 'string' && newMapId.length > 0 && !inMists) {
                applyMapChange(newMapId, 'MistsPlayerJoinedInfo', {originCluster: worldZoneId});
            }
            if (inMists) learnMistOrigin(worldZoneId);
            // Event 521 [5]: closing time of the Mist, ticks of 100 ns.
            map.mistClosesAt = ticksToMs(Parameters[5]);
            persistMapToSession();
            break;
        }

    }
}

export function onRequest(Parameters) {
    if (Parameters[253] == OperationCodes.Move) {
        if (Array.isArray(Parameters[1]) && Parameters[1].length === 2) {
            updateLocalPlayerPosition(Parameters[1][0], Parameters[1][1]);
            // Move [0]: server time, ticks of 100 ns.
            if (Parameters[0]) syncClock(Parameters[0]);
            window.logger?.debug(CATEGORIES.PLAYERS, 'LocalPlayerMoved', {lpX, lpY});
        }
        // Legacy Buffer handling
        else if (Parameters[1] && Parameters[1].type === 'Buffer') {
            const uint8Array = new Uint8Array(Parameters[1].data);
            const dataView = new DataView(uint8Array.buffer);
            updateLocalPlayerPosition(dataView.getFloat32(0, true), dataView.getFloat32(4, true));
        } else {
            window.logger?.error(CATEGORIES.PLAYERS, 'OnRequest_Move_UnknownFormat', {
                param1: Parameters[1],
                param1Type: typeof Parameters[1]
            });
        }
    }

    isWorldMapOpen = isWorldMapOpenAfter(Parameters, isWorldMapOpen);
    if (map.id === -1 && namesOwnZone(Parameters, isWorldMapOpen)) learnZone(Parameters[0]);

    if (Parameters[253] === OperationCodes.FishingCast) handlers.fishingHandler.castLine(Parameters);

    if (Parameters[253] == OperationCodes.MistsUseStaticEntrance && Parameters[1] == 8) {
        pendingMistChoice = {
            ts: Date.now(),
            lethal: Parameters[2] !== undefined,
        };
        window.logger?.info(CATEGORIES.MAP, 'MistChoicePending', {
            lethal: pendingMistChoice.lethal,
            mode: Parameters[2] ?? null,
        });
    }
}

export function onResponse(Parameters, clearHandlersCallback) {
    if (Parameters[253] == OperationCodes.ChangeCluster) {
        handleChangeClusterResponse(Parameters, clearHandlersCallback);
        return;
    }
    if (Parameters[253] == OperationCodes.Join) {
        handleJoinResponse(Parameters, clearHandlersCallback);
    }
}

function forgetZone(clearHandlersCallback) {
    if (map.id === -1) return;
    applyMapChange(-1, 'ZoneForgotten');
    clearHandlersCallback();
}

function followZoneTrail(trail, clearHandlersCallback) {
    isWorldMapOpen = false;
    seenInUnknownZone = [];
    const lastJoin = trail.findLastIndex(({params: {253: operation}}) => operation === OperationCodes.Join);
    const trailZone = lastJoin === -1 ? findOwnZone(trail) : trail[lastJoin].params[8];
    const isSameZone = trailZone === map.id;
    isZoneFromMap = isSameZone && lastJoin === -1;
    if (!isSameZone) forgetZone(clearHandlersCallback);
    const missed = isSameZone ? trail.slice(lastJoin + 1) : trail;
    for (const {code, params} of missed) route(code, params, clearHandlersCallback);
}

const ROUTES = {request: onRequest, event: onEvent, response: onResponse, zoneTrail: followZoneTrail};

export function route(messageType, params, clearHandlersCallback) {
    ROUTES[messageType](params, clearHandlersCallback);
}

export function reset() {
    lpX = 0.0;
    lpY = 0.0;
    window.lpX = 0;
    window.lpY = 0;
    pendingMistChoice = null;
    isWorldMapOpen = false;
    isZoneFromMap = false;
    seenInUnknownZone = [];
    lastActiveMistOverride = null;

    // Clear references to prevent memory leaks
    handlers = null;
    map = null;
    radarRenderer = null;
}

export function _debugGetLastActiveMistOverride() {
    return lastActiveMistOverride;
}
