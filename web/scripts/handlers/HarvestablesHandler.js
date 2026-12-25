import {CATEGORIES} from "../constants/LoggerConstants.js";

const HarvestableType =
{
    Fiber: 'Fiber',
    Hide: 'Hide',
    Log: 'Log',
    Ore: 'Ore',
    Rock: 'Rock'
};

class Harvestable
{
    constructor(id, position, tier, posX, posY, rareState, chargeLevel, stringType = null, mobileTypeId = null)
    {
        this.id = id;
        this.position = position;
        this.tier = tier;
        this.posX = posX;
        this.posY = posY;
        this.hX = 0;
        this.hY = 0;

        this.rareState = rareState;
        this.chargeLevel = chargeLevel;
        this.stringType = stringType;
        this.mobileTypeId = mobileTypeId;

        window.logger?.info(CATEGORIES.HARVESTABLES, 'HarvestableCreated', {
            id, position, stringType, tier, rareState, chargeLevel, mobileTypeId,
            note: 'New Harvestable object created'
        });
    }

    get count() {
        return window.harvestablesDatabase?.countAt(this.position, this.tier, this.chargeLevel) ?? 0;
    }

    get richDeposit() {
        return !!window.harvestablesDatabase?.entryAt(this.position)?.name.endsWith('_TREASURE');
    }
}

export class HarvestablesHandler
{
    constructor(mobsHandler = null)
    {
        this.harvestableList = [];
        this.mobsHandler = mobsHandler;

        // 📊 Statistics tracking
        this.stats = {
            totalDetected: 0,
            totalHarvested: 0,
            byType: {
                Fiber: { detected: 0, harvested: 0 },
                Hide: { detected: 0, harvested: 0 },
                Log: { detected: 0, harvested: 0 },
                Ore: { detected: 0, harvested: 0 },
                Rock: { detected: 0, harvested: 0 }
            },
            byTier: {},
            byEnchantment: {
                detected: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 },
                harvested: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 }
            },
            sessionStart: new Date()
        };

        // Initialize tier stats
        for (let i = 1; i <= 8; i++) {
            this.stats.byTier[i] = { detected: 0, harvested: 0 };
        }
    }

    upsertHarvestable(id, position, tier, posX, posY, rareState, chargeLevel, mobileTypeId = null)
    {
        const harvestable = this.harvestableList.find((item) => item.id === id);

        if (!harvestable)
        {
            const stringType = this.GetStringType(position);
            this.harvestableList.push(new Harvestable(id, position, tier, posX, posY, rareState, chargeLevel, stringType, mobileTypeId));
            return;
        }

        harvestable.rareState = rareState;
        harvestable.chargeLevel = chargeLevel;
        this.logUpdated(harvestable);
    }

    logUpdated(harvestable)
    {
        window.logger?.debug(CATEGORIES.HARVESTABLES, 'HarvestableUpdated', {
            id: harvestable.id,
            chargeLevel: harvestable.chargeLevel,
            rareState: harvestable.rareState
        });
    }

    harvestFinished(Parameters)
    {
        // Event 61 is just a notification - Event 46 handles size changes
        const id = Parameters[3];
        window.logger?.debug(CATEGORIES.HARVESTABLES, 'Event61_HarvestFinished', {id});
    }

    HarvestUpdateEvent(Parameters) // Event 46 - HarvestableChangeState
    {
        // event 46 keys: [0] id, [1] charge level, [2] rare state; fixture harvestables/state-update, game 1.32.040.346594
        const id = Parameters[0];
        const newChargeLevel = Parameters[1] ?? 0;
        const rareState = Parameters[2];

        var harvestable = this.harvestableList.find((item) => item.id === id);
        if (!harvestable) {
            return;
        }

        // Event 46 is the source of truth - accept ALL size changes
        if (newChargeLevel !== harvestable.chargeLevel) {
            harvestable.chargeLevel = newChargeLevel;
        }

        // Update enchantment if provided and different (filter applied at render, not here)
        if (rareState !== undefined && rareState !== harvestable.rareState) {
            harvestable.rareState = rareState;
        }

        this.logUpdated(harvestable);
    }

    // Normally work with everything
    // Good
    newHarvestableObject(id, Parameters) // Update (Event 40 - Individual spawn)
    {
        // event 40 keys: [5] position, [6] mobile type id, [7] tier, [8] location, [10] charge level, [11] rare state; fixture harvestables/single-spawn, game 1.32.040.346594
        const position = Parameters[5];
        const mobileTypeId = Parameters[6];  // Mobile TypeID (421, 422, 527, etc.)
        const tier = Parameters[7];
        const location = Parameters[8];

        let rareState = Parameters[11] === undefined ? 0 : Parameters[11];
        let chargeLevel = Parameters[10] === undefined ? 0 : Parameters[10];

        this.upsertHarvestable(id, position, tier, location[0], location[1], rareState, chargeLevel, mobileTypeId);
    }

    readBatchArrays(Parameters)
    {
        // event 39 keys: [0] ids, [1] positions, [2] tiers, [3] coordinates, [4] charge levels; fixture harvestables/batch-spawn, game 1.32.040.346594
        const present = [0, 1, 2, 3, 4].map((i) => !!Parameters[i]);
        if (!present.every(Boolean)) {
            window.logger?.warn(CATEGORIES.HARVESTABLES, 'Event38_MissingParams',
                Object.fromEntries(present.map((has, i) => [`has${i}`, has])));
            return null;
        }

        const [a0, a1, a2, a4] = [0, 1, 2, 4].map((i) => Parameters[i]["data"] ?? Parameters[i]);
        const a3 = Parameters[3];
        if (!Array.isArray(a0) || a0.length === 0) return null;

        const isArray = [a1, a2, a4].map(Array.isArray);
        if (!isArray.every(Boolean)) {
            window.logger?.warn(CATEGORIES.HARVESTABLES, 'Event38_InvalidArrays', {
                a1IsArray: isArray[0],
                a2IsArray: isArray[1],
                a4IsArray: isArray[2]
            });
            return null;
        }

        return {a0, a1, a2, a3, a4};
    }

    // Normally work with everything
    // Good
    newSimpleHarvestableObject(Parameters) // New (Event 38 - Batch spawn)
    {
        const arrays = this.readBatchArrays(Parameters);
        if (!arrays) return;
        const {a0, a1, a2, a3, a4} = arrays;

        window.logger?.info(CATEGORIES.HARVESTABLES, 'Event38_BatchSpawn', {
            count: a0.length,
            note: 'Resources created with enchant=0 (temporary), Event 46 will update enchantments'
        });

        for (let i = 0; i < a0.length; i++) {
            const id = a0[i];
            const position = a1[i];
            const tier = a2[i];
            const posX = a3[i * 2];
            const posY = a3[i * 2 + 1];
            const chargeLevel = a4[i];

            // 🔍 Event 38 does NOT send enchantment
            // Resources created with enchant=0, Event 46 (HarvestUpdateEvent) will update it
            const rareState = 0;

            this.upsertHarvestable(id, position, tier, posX, posY, rareState, chargeLevel);
        }
    }

    removeNotInRange(lpX, lpY)
    {
        const before = this.harvestableList.length;

        this.harvestableList = this.harvestableList.filter(
            (x) => this.calculateDistance(lpX, lpY, x.posX, x.posY) <= 80
        );

        this.harvestableList = this.harvestableList.filter(item => item.chargeLevel !== undefined);

        const count = before - this.harvestableList.length;
        if (count > 0) {
            window.logger?.debug(CATEGORIES.HARVESTABLES, 'HarvestablesOutOfRange', {count});
        }
    }

    calculateDistance(lpX, lpY, posX, posY)
    {
        const deltaX = lpX - posX;
        const deltaY = lpY - posY;

        return Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    }

    removeHarvestable(id, reason)
    {
        const before = this.harvestableList.length;
        this.harvestableList = this.harvestableList.filter((x) => x.id !== id);
        if (this.harvestableList.length < before) {
            window.logger?.debug(CATEGORIES.HARVESTABLES, 'HarvestableRemoved', {id, reason});
        }
    }

    getHarvestableList() {
        return [...this.harvestableList];
    }

    GetStringType(position)
    {
        if (!window.harvestablesDatabase?.isLoaded) {
            window.logger?.warn(CATEGORIES.HARVESTABLES, 'DatabaseNotLoaded', {
                position,
                note: 'HarvestablesDatabase not loaded - cannot determine resource type'
            });
            return '';
        }

        const resourceType = window.harvestablesDatabase.getResource(position);
        if (!resourceType) {
            window.logger?.warn(CATEGORIES.HARVESTABLES, 'unknown_type_number', {
                position,
                note: 'Position not found in HarvestablesDatabase'
            });
            return '';
        }

        // Convert database format (WOOD, ROCK, etc.) to HarvestableType
        const typeMap = {
            'WOOD': HarvestableType.Log,
            'ROCK': HarvestableType.Rock,
            'FIBER': HarvestableType.Fiber,
            'HIDE': HarvestableType.Hide,
            'ORE': HarvestableType.Ore
        };

        const mappedType = typeMap[resourceType];
        if (!mappedType) {
            // Unknown resource type from database
            window.logger?.warn(CATEGORIES.HARVESTABLES, 'UnknownResourceType', {
                position,
                resourceType,
                note: 'Database returned unknown resource type'
            });
            return '';
        }

        return mappedType;
    }

    Clear()
    {
        this.harvestableList = [];
    }

    /**
     * Get current list size for monitoring
     * @returns {number}
     */
    getSize() {
        return this.harvestableList.length;
    }
}