import {CATEGORIES} from "../constants/LoggerConstants.js";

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
        // NewLootChest [5] state, [23] second state, [21] rarity (-1 until unlock), [20] guid: chests/states.json
        const rarity = Parameters[21] ?? -1;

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
        chest.rarity = Parameters[13] ?? 0;
        chest.touch();
    }
}
