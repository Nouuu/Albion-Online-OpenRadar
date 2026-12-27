import { CATEGORIES } from "../constants/LoggerConstants.js";

// Every Knightfall Abbey instance has the layout of this zone.
const ABBEY_ZONE_ID = "DNG-MISTS-UND-WIP-01-01";

// From the plan of a Mist to the world: n quarter turns. 4 - n goes back.
function quarterTurn([x, y], n) {
  for (; n > 0; n--) [x, y] = [-y, x];
  return [x, y];
}

// Of the candidates sorted by hits, the first one unless the second has as many.
function leader([first, second] = []) {
  return first && first.hits > (second?.hits ?? 0) ? first : null;
}

export class ZonesDatabase {
  constructor() {
    this.zones = {};
    this.overrides = new Map();
    this.instances = new Map();
    this.mists = new Map(); // Mist id to {tier, plans, camps, waiting}
    this.unresolved = new Set();
  }

  async load(jsonPath) {
    const response = await fetch(jsonPath, {cache: 'no-cache'});
    if (!response.ok) throw new Error(`Failed to fetch zones.json: ${response.status}`);
    this.zones = await response.json();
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
    const isDungeon = String(mistMapId).startsWith("@RANDOMDUNGEON@");
    // Red zones are lethal full-loot; Mists entered from them are lethal black, not red.
    const inheritedPvpType = origin.pvpType === "red" && !isDungeon ? "black" : origin.pvpType;
    this.overrides.set(String(mistMapId), {
      name: isAbbey ? `Knightfall Abbey (Mist of ${origin.name})` : `${isDungeon ? "Dungeon" : "Mist"} of ${origin.name}`,
      type: "MISTS",
      pvpType: forcedPvpType || inheritedPvpType,
      tier: 0,
      originZoneId: String(originZoneId),
    });
    return true;
  }

  // The server never gives the tier of a Mist in clear: it is read from its mobs.
  setMistTier(mistMapId, tier) {
    this._updateMist(mistMapId, {tier});
  }

  // A Mist is one of the plans of zones.json, turned by quarters. Its wisps and border exits stand at fixed
  // points of the plan that holds the most of them: most, not all, because a camp can bring wisps of its own.
  addMistLandmark(mistMapId, position) {
    const plans = this._countHit(this.mists.get(String(mistMapId))?.plans ?? [], zone => zone.slots, position);
    this._updateMist(mistMapId, {plans});
    this.addMistObjects(mistMapId, []);
  }

  // What fills the slots of a plan changes with each Mist: what stands there names it, once the plan is known.
  addMistObjects(mistMapId, positions) {
    const {camps = {}, waiting = []} = this.mists.get(String(mistMapId)) ?? {};
    const plan = this._mistPlan(mistMapId);
    if (!plan) {
      this._updateMist(mistMapId, {waiting: [...waiting, ...positions]});
      return;
    }
    for (const position of [...waiting, ...positions]) {
      const [x, y] = quarterTurn(position, 4 - plan.turns);
      this.zones[plan.zoneId].slots.forEach(([slotX, slotY, , half], index) => {
        if (Math.abs(x - slotX) >= half || Math.abs(y - slotY) >= half) return;
        const slot = `${plan.zoneId}/${plan.turns}/${index}`;
        const fits = zone => zone.landmarks && zone.bounds.max[0] === half;
        camps[slot] = this._countHit(camps[slot] ?? [], fits, [x - slotX, y - slotY]);
      });
    }
    this._updateMist(mistMapId, {camps, waiting: []});
  }

  // One more hit for each zone and quarter turn that has a landmark at the position, most hits first.
  _countHit(candidates, isCandidate, position) {
    for (const zoneId of Object.keys(this.zones).filter(id => isCandidate(this.zones[id]))) {
      for (let turns = 0; turns < 4; turns++) {
        const [x, y] = quarterTurn(position, 4 - turns);
        if (!this.zones[zoneId].landmarks.some(point => Math.abs(point[0] - x) < 0.1 && Math.abs(point[1] - y) < 0.1)) continue;
        const known = candidates.find(candidate => candidate.zoneId === zoneId && candidate.turns === turns);
        if (known) known.hits++;
        else candidates.push({zoneId, turns, hits: 1});
      }
    }
    return candidates.sort((a, b) => b.hits - a.hits);
  }

  _mistPlan(mistMapId) {
    const plan = leader(this.mists.get(String(mistMapId))?.plans);
    return this.zones[plan?.zoneId] ? plan : null;
  }

  _updateMist(mistMapId, known) {
    const id = String(mistMapId);
    this.mists.set(id, {...this.mists.get(id), ...known});
  }

  clearMistOverride(mapId) {
    this.overrides.delete(String(mapId));
  }

  clearAllMistOverrides() {
    this.overrides.clear();
    this.mists.clear();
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

  isSafeZone(zoneId) {
    return this.getPvpType(zoneId) === "safe";
  }

  getZoneName(zoneId) {
    return this.getZone(zoneId)?.name || zoneId;
  }

  getZoneTier(zoneId) {
    return this.mists.get(String(zoneId))?.tier ?? (this.getZone(zoneId)?.tier || 0);
  }

  getZoneFile(zoneId) {
    return this.getZone(zoneId)?.file || null;
  }

  // Images are saved under the file prefix (TNL-001 for road TNL-201). Null when no image is shipped:
  // a Mist whose plan is not known yet, random dungeons, an instance whose zone the server did not name.
  getMapImageName(zoneId) {
    return this.getZoneFile(this._mapPlan(zoneId).zoneId)?.split("_")[0] ?? null;
  }

  getMapAssetExtent(zoneId) {
    const b = this._validBounds(zoneId);
    if (!b) return 825;
    return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
  }

  getMapAssetCenter(zoneId) {
    const b = this._validBounds(zoneId);
    if (!b) return {x: 0, y: 0};
    const [x, y] = quarterTurn([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2], this.getMapTurns(zoneId));
    return {x, y};
  }

  // Quarter turns between the image and the world: only a Mist turns its plan.
  getMapTurns(zoneId) {
    return this._mapPlan(zoneId).turns;
  }

  // The known camps of a Mist, to draw on its map: x and y from the middle of the image of the plan.
  getMapCamps(zoneId) {
    const plan = this._mistPlan(zoneId);
    if (!plan) return [];
    const {camps} = this.mists.get(String(zoneId));
    const {slots, bounds: {min, max}} = this.zones[plan.zoneId];
    return slots.flatMap(([x, y, height, half], index) => {
      const camp = leader(camps?.[`${plan.zoneId}/${plan.turns}/${index}`]);
      if (!camp) return [];
      return {imageName: `${camp.zoneId}-${height}`, x: x - (min[0] + max[0]) / 2, y: y - (min[1] + max[1]) / 2, side: 2 * half, turns: camp.turns};
    });
  }

  // An Abbey or a Mist takes its PvP type from the place it was entered from, its map from its own zone.
  _mapPlan(zoneId) {
    if (String(zoneId).startsWith("@MISTSDUNGEON@")) return {zoneId: ABBEY_ZONE_ID, turns: 0};
    return this._mistPlan(zoneId) ?? {zoneId, turns: 0};
  }

  _validBounds(zoneId) {
    const b = this.getZone(this._mapPlan(zoneId).zoneId)?.bounds;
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
