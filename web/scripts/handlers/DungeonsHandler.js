import {CATEGORIES} from "../constants/LoggerConstants.js";
import {ticksToMs} from "./TreasuresHandler.js";

const DungeonType =
{
    Solo: 0,
    Group: 1,
    Corrupted: 2,
    Hellgate: 3,
    LairSolo: 4,
    LairGroup: 5
};

export const ENTRANCE_PICTURES = {
    solo: enchant => `dungeon_${enchant}`,
    group: enchant => `group_${enchant}`,
    corrupted: () => "corrupt",
    hellgate: () => "hellgate",
    lairSolo: () => "lair_solo",
    lairGroup: () => "lair_group",
    mistsSolo: enchant => `mistportal_solo_${enchant}`,
    mistsDuo: enchant => `mistportal_duo_${enchant}`,
};

class Dungeon
{
    constructor(id, posX, posY, name, type, enchant, settingKeys, drawName, closesAt)
    {
        this.id = id;
        this.posX = posX;
        this.posY = posY;
        this.name = name;
        this.enchant = enchant;

        this.type = type;
        this.settingKeys = settingKeys;
        this.closesAt = closesAt;

        this.drawName = drawName;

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
        // eslint-disable-next-line no-useless-assignment
        let dungeonType = undefined;
        let settingKeys;
        let picture;

        // MISTS portals route through the Mists settings, not Dungeon settings.
        if (upperCaseName.startsWith("MISTS_"))
        {
            const isSolo = upperCaseName.includes("_SOLO_");

            if (isSolo) {
                dungeonType = DungeonType.Solo;
                settingKeys = ["settingMistsSolo", "settingMistsEnchant" + enchant];
                picture = ENTRANCE_PICTURES.mistsSolo;
            } else {
                dungeonType = DungeonType.Group;
                settingKeys = ["settingMistsDuo", "settingMistsEnchant" + enchant];
                picture = ENTRANCE_PICTURES.mistsDuo;
            }
        }
        else if (upperCaseName.includes("_BOSSROOM_"))
        {
            if (upperCaseName.includes("SOLO")) {
                dungeonType = DungeonType.LairSolo;
                settingKeys = ["settingDungeonsLairSolo"];
                picture = ENTRANCE_PICTURES.lairSolo;
            } else {
                dungeonType = DungeonType.LairGroup;
                settingKeys = ["settingDungeonsLairGroup"];
                picture = ENTRANCE_PICTURES.lairGroup;
            }
        }
        // Corrupted dungeons have "solo" in their names
        // So check before solo to avoid problems
        // "CORRUPTED_SOLO"
        else if (lowerCaseName.includes("corrupted")) // corrupt
        {
            dungeonType = DungeonType.Corrupted;
            settingKeys = ["settingDungeonsCorrupted"];
            picture = ENTRANCE_PICTURES.corrupted;
        }
        else if (lowerCaseName.includes("solo")) // solo
        {
            dungeonType = DungeonType.Solo;
            settingKeys = ["settingDungeonsSolo", "settingDungeonsEnchant" + enchant];
            picture = ENTRANCE_PICTURES.solo;
        }
        // "HELLGATE_2V2_NON_LETHAL"
        else if (lowerCaseName.includes("hellgate")) // hellgate
        {
            dungeonType = DungeonType.Hellgate;
            settingKeys = ["settingDungeonsHellgate"];
            picture = ENTRANCE_PICTURES.hellgate;
        }
        else // group
        {
            dungeonType = DungeonType.Group;
            settingKeys = ["settingDungeonsGroup", "settingDungeonsEnchant" + enchant];
            picture = ENTRANCE_PICTURES.group;
        }

        const d = new Dungeon(id, posX, posY, name, dungeonType, enchant, settingKeys, picture(enchant), closesAt);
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