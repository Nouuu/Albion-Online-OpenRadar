import {CATEGORIES} from "../constants/LoggerConstants.js";
import {ticksToMs} from "./TreasuresHandler.js";

export const ENTRANCES = {
    solo: {setting: "settingDungeonsSolo", enchants: "settingDungeonsEnchant", picture: "dungeon_"},
    group: {setting: "settingDungeonsGroup", enchants: "settingDungeonsEnchant", picture: "group_"},
    corrupted: {setting: "settingDungeonsCorrupted", picture: "corrupt"},
    hellgate: {setting: "settingDungeonsHellgate", picture: "hellgate"},
    lairSolo: {setting: "settingDungeonsLairSolo", picture: "lair_solo"},
    lairGroup: {setting: "settingDungeonsLairGroup", picture: "lair_group"},
    mistsSolo: {setting: "settingMistsSolo", enchants: "settingMistsEnchant", picture: "mistportal_solo_"},
    mistsDuo: {setting: "settingMistsDuo", enchants: "settingMistsEnchant", picture: "mistportal_duo_"},
};

class Dungeon
{
    constructor(id, posX, posY, name, {setting, enchants, picture}, enchant, closesAt)
    {
        this.id = id;
        this.posX = posX;
        this.posY = posY;
        this.name = name;

        this.closesAt = closesAt;
        this.settingKeys = enchants ? [setting, enchants + enchant] : [setting];
        this.drawName = enchants ? picture + enchant : picture;

        this.hY = 0;
        this.hX = 0;
        this.lastUpdateTime = Date.now();
    }

    touch() {
        this.lastUpdateTime = Date.now();
    }
}

export class DungeonsHandler
{
    constructor()
    {
        // Import constants once in constructor
        this.dungeonList = [];
    }

    dungeonEvent(parameters)
    {
        // Ultra-detailed debug: Log ALL parameters to identify patterns
        const allParams = {};
        for (let key in parameters) {
            if (parameters.hasOwnProperty(key)) {
                allParams[`param[${key}]`] = parameters[key];
            }
        }

        window.logger?.debug(CATEGORIES.DUNGEONS, 'new_dungeon_all_params', {
            dungeonId: parameters[0],
            position: parameters[7],
            allParameters: allParams,
            parameterCount: Object.keys(parameters).length
        });

        const id = parameters[0];
        const position = parameters[1];
        // Knightfall moved the Mist portal name from [3] to [15]; Dragonfire shifted it to [16].
        const name = parameters[3] || parameters[16] || '';
        // Parameters[9] is the enchant (0-4) since Dragonfire; Parameters[7] is a type/variant id.
        const enchant = parameters[9] ?? 0;

        // Parameters[19] is the closing time of a Mists portal, in ticks of 100 ns.
        this.addDungeon(id, position[0], position[1], name, enchant, ticksToMs(parameters[19]));
    }

    addDungeon(id, posX, posY, name, enchant, closesAt) {
        const existing = this.dungeonList.find(item => item.id === id);
        if (existing) {
            existing.touch();
            return;
        }

        const upperCaseName = name.toUpperCase();
        const lowerCaseName = name.toLowerCase();
        let entrance;

        // MISTS portals route through the Mists settings, not Dungeon settings.
        if (upperCaseName.startsWith("MISTS_"))
        {
            entrance = upperCaseName.includes("_SOLO_") ? ENTRANCES.mistsSolo : ENTRANCES.mistsDuo;
        }
        else if (upperCaseName.includes("_BOSSROOM_"))
        {
            entrance = upperCaseName.includes("SOLO") ? ENTRANCES.lairSolo : ENTRANCES.lairGroup;
        }
        // Corrupted dungeons have "solo" in their names
        // So check before solo to avoid problems
        // "CORRUPTED_SOLO"
        else if (lowerCaseName.includes("corrupted")) entrance = ENTRANCES.corrupted;
        else if (lowerCaseName.includes("solo")) entrance = ENTRANCES.solo;
        // "HELLGATE_2V2_NON_LETHAL"
        else if (lowerCaseName.includes("hellgate")) entrance = ENTRANCES.hellgate;
        else entrance = ENTRANCES.group;

        const d = new Dungeon(id, posX, posY, name, entrance, enchant, closesAt);
        this.dungeonList.push(d);
    }

    removeDungeon(id)
    {
        this.dungeonList = this.dungeonList.filter((dungeon) => dungeon.id !== id);
    }

    Clear() {
        this.dungeonList = [];
    }

    cleanupStaleEntities(maxAgeMs = 120000) {
        const now = Date.now();
        const before = this.dungeonList.length;
        this.dungeonList = this.dungeonList.filter(dungeon =>
            (now - dungeon.lastUpdateTime) < maxAgeMs
        );
        const removed = before - this.dungeonList.length;
        if (removed > 0) {
            window.logger?.debug(CATEGORIES.DUNGEONS, 'dungeon_cleanup', {removed, maxAgeMs});
        }
        return removed;
    }
}