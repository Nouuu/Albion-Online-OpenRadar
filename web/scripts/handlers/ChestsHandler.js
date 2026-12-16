import {CATEGORIES} from "../constants/LoggerConstants.js";

// Normalized chest rarity range: 0 = Common, 1 = Uncommon, 2 = Rare,
// 3 = Epic, 4 = Legendary. Raw Parameters[5] is not consistent across chest
// types: Mists treasure carries 4, while Faction Warfare carries 8.
// See backlog item #29 ("Chest rarity on the radar").

function normalizeRarity(rawRarity) {
    if (rawRarity === undefined || rawRarity === null) return null;
    const rarity = Number(rawRarity);
    if (!Number.isFinite(rarity)) return null;

    // Already in the 0-4 normalized range.
    if (rarity >= 0 && rarity <= 4) return rarity;

    // Out-of-range raw values clamp to Legendary (4).
    // Faction Warfare sends raw 8, Mists treasure sends raw 4 (already in range).
    return 4;
}

class Chest {
    constructor(id, posX, posY, name, rarity = null) {
        this.id = id;
        this.posX = posX;
        this.posY = posY;
        this.chestName = name;
        this.rarity = rarity;
        this.hX = 0;
        this.hY = 0;
        this.lastUpdateTime = Date.now();
    }

    touch() {
        this.lastUpdateTime = Date.now();
    }
}

export class ChestsHandler {
    constructor() {
        this.chestsList = [];
    }

    addChest(id, posX, posY, name, rarity = null) {
        const existing = this.chestsList.find(chest => chest.id === id);
        if (existing) {
            existing.touch();
            return;
        }
        const h = new Chest(id, posX, posY, name, rarity);
        this.chestsList.push(h);
    }

    removeChest(id) {
        this.chestsList = this.chestsList.filter(chest => chest.id !== id);
    }

    Clear() {
        this.chestsList = [];
    }

    cleanupStaleEntities(maxAgeMs = 120000) {
        const now = Date.now();
        const before = this.chestsList.length;
        this.chestsList = this.chestsList.filter(chest =>
            (now - chest.lastUpdateTime) < maxAgeMs
        );
        const removed = before - this.chestsList.length;
        if (removed > 0) {
            window.logger?.debug(CATEGORIES.DUNGEONS, 'chest_cleanup', {removed, maxAgeMs});
        }
        return removed;
    }

    addChestEvent(Parameters)
    {
        // Ultra-detailed debug: Log ALL parameters to identify patterns
        const allParams = {};
        for (let key in Parameters) {
            if (Parameters.hasOwnProperty(key)) {
                allParams[`param[${key}]`] = Parameters[key];
            }
        }
        window.logger?.debug(CATEGORIES.DUNGEONS, 'new_chest_all_params', {
            chestId: Parameters[0],
            position: Parameters[7],
            allParameters: allParams,
            parameterCount: Object.keys(Parameters).length
        });

        const chestId = Parameters[0];
        const chestsPosition = Parameters[1];
        let chestName = Parameters[3];
        const rawRarity = Parameters[5] ?? null;

        if (typeof chestName === 'string' && chestName.toLowerCase().includes("mist")) {
            chestName = Parameters[4];
        }

        const rarity = normalizeRarity(rawRarity);
        this.addChest(chestId, chestsPosition[0], chestsPosition[1], chestName, rarity);
    }
}
