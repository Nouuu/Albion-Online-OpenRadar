import {CATEGORIES} from "../constants/LoggerConstants.js";

// Normalized chest rarity range: 0 = Common, 1 = Uncommon, 2 = Rare,
// 3 = Epic, 4 = Legendary. Raw values are not consistent across chest
// types: Mists treasure carries 4, while Faction Warfare carries 8.
// Negative values mean "not yet unlocked" (e.g. -1) and are preserved.
// See backlog item #29 ("Chest rarity on the radar").

function normalizeRarity(rawRarity) {
    if (rawRarity === undefined || rawRarity === null) return null;
    const rarity = Number(rawRarity);
    if (!Number.isFinite(rarity)) return null;

    // Already in the 0-4 normalized range.
    if (rarity >= 0 && rarity <= 4) return rarity;

    // Negative values (e.g. -1 = not yet unlocked) are meaningful.
    if (rarity < 0) return rarity;

    // Out-of-range raw values clamp to Legendary (4).
    // Faction Warfare sends raw 8; Mists treasure sends raw 4 (already in range).
    return 4;
}

class Chest {
    constructor(id, posX, posY, name, rarity = null) {
        this.id = id;
        this.posX = posX;
        this.posY = posY;
        this.chestName = name;
        this.rarity = rarity;
        this.state = null;
        this.secondState = null;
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
        window.logger?.debug(CATEGORIES.DUNGEONS, 'new_chest_all_params', {allParameters: Parameters});

        const chestId = Parameters[0];
        const chestsPosition = Parameters[1];
        let chestName = Parameters[3];
// NewLootChest [5] state, [23] second state, [21] rarity (-1 until unlock), [20] guid: chests/states.json
        // Legacy events without [21] but with [5] are treated as unknown (-1);
        // an event with neither leaves the rarity null.
        const rawRarity = Parameters[21] !== undefined
            ? Parameters[21]
            : Parameters[5] !== undefined ? -1 : null;
        const rarity = normalizeRarity(rawRarity);

        if (typeof chestName === 'string' && chestName.toLowerCase().includes("mist")) {
            chestName = Parameters[4];
        }
        this.addChest(chestId, chestsPosition[0], chestsPosition[1], chestName, rarity);
        const chest = this.chestsList.find(c => c.id === chestId);
        chest.rarity = rarity;
        chest.state = Parameters[5] ?? null;
        chest.secondState = Parameters[23] ?? null;
        chest.guid = Parameters[20];
    }

    updateChestEvent(Parameters) {
        const chest = this.chestsList.find(c => c.id === Parameters[0]);
        if (!chest) return;
        // UpdateLootChest [1] state, [16] second state, [13] rarity (left out when 0): chests/update.json
        chest.state = Parameters[1];
        chest.secondState = Parameters[16];
        chest.rarity = normalizeRarity(Parameters[13] ?? 0);
        chest.touch();
    }
}
