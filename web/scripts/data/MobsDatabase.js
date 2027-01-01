import {RADAR_FAMILIES} from './HarvestablesDatabase.js';

export class MobsDatabase {
    // Anchor: wire 116 (server-named MISTS_SOLO_YELLOW, 2026-07-05 capture) -> idx 100 = MOB_UNIQUE_MISTS_PORTAL_WISP.
    // Re-verify with tools/offset-validate after each DB refresh.
    static OFFSET = 16;

    constructor() {
        this.mobsById = new Map();
        this.mobsByName = new Map();
    }

    async load(jsonPath) {
        const response = await fetch(jsonPath, {cache: 'no-cache'});
        if (!response.ok) throw new Error(`Failed to fetch mobs: ${response.status}`);
        const mobs = await response.json();
        if (!Array.isArray(mobs)) throw new Error('Invalid mobs.min.json structure: expected array');
        this._parseMobs(mobs);
    }

    /**
     * Parse mobs array from JSON
     * @private
     * @param {Array} mobs - Array of mob objects from mobs.min.json
     */
    _parseMobs(mobs) {
        // Server TypeID = index + OFFSET
        mobs.forEach((mob, index) => {
            const typeId = index + MobsDatabase.OFFSET;
            const uniqueName = mob.u || '';
            const tier = mob.t || 0;
            const category = mob.c || '';

            // HIDE_CRITTER_ROADS and FIBER_GUARDIAN are resources, coins are not
            const resourceType = RADAR_FAMILIES[mob.l?.split('_')[0]] ?? null;

            this.mobsById.set(typeId, {
                type: resourceType,
                tier: mob.lt || tier,
                combatTier: tier,
                uniqueName,
                category,
                worldBossFamily: mob.wb || null,
                mistTier: /_MOB_(ROAMING|CAMP)_MISTS_/.test(uniqueName) ? tier : null,
                avatar: mob.avatar || null,
                aggro: mob.aggro ?? 0,
                isHarvestable: !!resourceType,
                isRichDeposit: !!mob.l?.endsWith('_TREASURE'),
                isLockedDeposit: uniqueName.endsWith('_LEVEL4_LOCKED')
            });

            this.mobsByName.set(uniqueName, typeId);
        });
    }

    /**
     * Get mob info by typeId
     * @param {number} typeId - The mob type ID
     * @returns {Object|null} Mob info or null if not found
     */
    getMobInfo(typeId) {
        return this.mobsById.get(typeId) || null;
    }

    /**
     * Get typeId by unique name
     * @param {string} uniqueName - The mob unique name
     * @returns {number|null} TypeId or null if not found
     */
    getTypeIdByName(uniqueName) {
        return this.mobsByName.get(uniqueName) ?? null;
    }
}

