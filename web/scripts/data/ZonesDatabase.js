import { CATEGORIES } from "../constants/LoggerConstants.js";

// Every Knightfall Abbey instance has the layout of this zone.
const ABBEY_ZONE_ID = "DNG-MISTS-UND-WIP-01-01";

export class ZonesDatabase {
  constructor() {
    this.zones = {};
    this.overrides = new Map();
    this.instances = new Map();
    this.unresolved = new Set();
    this.loaded = false;
    this.stats = {
      totalZones: 0,
      safe: 0,
      yellow: 0,
      red: 0,
      black: 0,
      loadTimeMs: 0,
    };
  }

  async load(jsonPath = "/ao-bin-dumps/zones.json") {
    const startTime = performance.now();

    try {
      window.logger?.info(CATEGORIES.SYSTEM, "ZonesDatabaseLoading", {
        path: jsonPath,
      });

      const response = await fetch(jsonPath, {cache: 'no-cache'});
      if (!response.ok) {
        throw new Error(`Failed to fetch zones.json: ${response.status}`);
      }

      this.zones = await response.json();
      this.loaded = true;

      // Calculate stats
      for (const zone of Object.values(this.zones)) {
        this.stats.totalZones++;
        if (zone.pvpType === "safe") this.stats.safe++;
        else if (zone.pvpType === "yellow") this.stats.yellow++;
        else if (zone.pvpType === "red") this.stats.red++;
        else if (zone.pvpType === "black") this.stats.black++;
      }

      this.stats.loadTimeMs = Math.round(performance.now() - startTime);

      window.logger?.info(CATEGORIES.SYSTEM, "ZonesDatabaseLoaded", {
        totalZones: this.stats.totalZones,
        safe: this.stats.safe,
        yellow: this.stats.yellow,
        red: this.stats.red,
        black: this.stats.black,
        loadTimeMs: this.stats.loadTimeMs,
      });
    } catch (error) {
      window.logger?.error(CATEGORIES.SYSTEM, "ZonesDatabaseLoadError", {
        error: error.message,
        stack: error.stack,
        path: jsonPath,
      });
      throw error;
    }
  }

  getZone(zoneId) {
    if (!zoneId || zoneId === -1) return null;
    const id = String(zoneId);
    if (this.overrides.has(id)) return this.overrides.get(id);
    // Try exact match first (handles TNL-XXX, YOURNAME-HIDEOUT, etc.)
    const staticId = this.instances.get(id) ?? id;
    let raw = this.zones[staticId];
    if (!raw) {
      // Fallback: try base ID for compound numeric IDs like "1234-5"
      const baseId = staticId.split("-")[0];
      raw = this.zones[baseId] || null;
    }
    if (!raw) this._recordUnresolved(id);
    return this._applyAvalonRoadsRule(raw);
  }

  // An unresolved id answers safe, which disables the threat gate, the flash and the sound at
  // once. Recorded once per id because lookups run per detection and per frame.
  _recordUnresolved(id) {
    if (this.unresolved.has(id)) return;
    this.unresolved.add(id);
    window.logger?.warn(CATEGORIES.MAP, "ZoneUnresolved", { mapId: id });
  }

  forgetUnresolved() {
    this.unresolved.clear();
  }

  // Roads of Avalon are full-loot PvP regardless of origin. Every TUNNEL_ family is a Roads map,
  // and zones.json tags several of them safe or red.
  _applyAvalonRoadsRule(zone) {
    if (!zone) return null;
    if (String(zone.type).startsWith("TUNNEL_")) {
      return { ...zone, pvpType: "black" };
    }
    return zone;
  }

  // The id of an instance (@ISLAND@<guid>) is in no database: the server names its zone beside it.
  setInstanceZone(instanceId, zoneId) {
    this.instances.set(String(instanceId), String(zoneId));
  }

  setMistOverride(mistMapId, originZoneId, forcedPvpType) {
    const origin = this.getZone(originZoneId);
    if (!origin) {
      window.logger?.warn(CATEGORIES.MAP, "MistOverrideUnknownOrigin", {
        mistMapId,
        originZoneId,
      });
      return false;
    }
    const isAbbey = String(mistMapId).startsWith("@MISTSDUNGEON@");
    // Red zones are lethal full-loot; Mists entered from them are lethal black, not red.
    const inheritedPvpType = origin.pvpType === "red" ? "black" : origin.pvpType;
    this.overrides.set(String(mistMapId), {
      name: isAbbey ? `Knightfall Abbey (Mist of ${origin.name})` : `Mist of ${origin.name}`,
      type: "MISTS",
      pvpType: forcedPvpType || inheritedPvpType,
      tier: 0,
      file: origin.file,
      bounds: origin.bounds,
      originZoneId: String(originZoneId),
    });
    return true;
  }

  clearMistOverride(mapId) {
    this.overrides.delete(String(mapId));
  }

  clearAllMistOverrides() {
    this.overrides.clear();
  }

  getPvpType(zoneId) {
    return this.getZone(zoneId)?.pvpType || "safe";
  }

  isBlackZone(zoneId) {
    return this.getPvpType(zoneId) === "black";
  }

  isRedZone(zoneId) {
    return this.getPvpType(zoneId) === "red";
  }

  isYellowZone(zoneId) {
    return this.getPvpType(zoneId) === "yellow";
  }

  isSafeZone(zoneId) {
    return this.getPvpType(zoneId) === "safe";
  }

  isDangerousZone(zoneId) {
    const pvp = this.getPvpType(zoneId);
    return pvp === "black" || pvp === "red";
  }

  getZoneName(zoneId) {
    return this.getZone(zoneId)?.name || zoneId;
  }

  getZoneTier(zoneId) {
    return this.getZone(zoneId)?.tier || 0;
  }

  getZoneFile(zoneId) {
    return this.getZone(zoneId)?.file || null;
  }

  getZoneType(zoneId) {
    return this.getZone(zoneId)?.type || "";
  }

  // Images are saved under the file prefix (TNL-001 for road TNL-201). Null when no image is shipped:
  // Mists, random dungeons, an instance whose zone the server did not name.
  getMapImageName(zoneId) {
    const id = String(this._mapZoneId(zoneId));
    if (this.overrides.has(id)) return null;
    return this.getZone(id)?.file.split("_")[0] ?? null;
  }

  getMapAssetExtent(zoneId) {
    const b = this._validBounds(zoneId);
    if (!b) return 825;
    return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
  }

  getMapAssetCenter(zoneId) {
    const b = this._validBounds(zoneId);
    if (!b) return {x: 0, y: 0};
    return {x: (b.min[0] + b.max[0]) / 2, y: (b.min[1] + b.max[1]) / 2};
  }

  // An Abbey takes its PvP type from the Mists it was entered from, its map from its own zone.
  _mapZoneId(zoneId) {
    return String(zoneId).startsWith("@MISTSDUNGEON@") ? ABBEY_ZONE_ID : zoneId;
  }

  _validBounds(zoneId) {
    const b = this.getZone(this._mapZoneId(zoneId))?.bounds;
    if (
      !b ||
      !Array.isArray(b.min) || !Array.isArray(b.max) ||
      b.min.length !== 2 || b.max.length !== 2 ||
      !Number.isFinite(b.min[0]) || !Number.isFinite(b.min[1]) ||
      !Number.isFinite(b.max[0]) || !Number.isFinite(b.max[1])
    ) {
      return null;
    }
    return b;
  }
}

const zonesDatabase = new ZonesDatabase();
export default zonesDatabase;
