import {CATEGORIES} from '../constants/LoggerConstants.js';

const YEAR_ONE_MS = -62135596800000;
export const ticksToMs = ticks => ticks / 1e4 + YEAR_ONE_MS;

// The PC clock can be several seconds off the server clock.
let clockGap = 0;
export const syncClock = ticks => { clockGap = ticksToMs(ticks) - Date.now(); };
export const serverNow = () => Date.now() + clockGap;

const GUID_BYTES = [3, 2, 1, 0, '-', 5, 4, '-', 7, 6, '-', 8, 9, '-', 10, 11, 12, 13, 14, 15];

function releasedImage(kind, rarity) {
    if (kind === 1 || kind === 2) return `power_core_${rarity}`;
    return kind === 4 || kind === 5 ? 'power_core_wisp' : null;
}

export class TreasuresHandler {
    constructor() {
        this.treasureList = [];
    }

    updateList(Parameters) {
        // Event 284: [1] guids of 16 bytes, [2] type, [3] enchantment, [4] object id, [5] x and y, [6] start and [7] unlock time in ticks of 100 ns.
        const [guids, types, enchants, ids, positions, starts, unlocks] = [1, 2, 3, 4, 5, 6, 7].map(i => Parameters[i]?.["data"] ?? Parameters[i] ?? []);

        this.treasureList = ids.flatMap((id, i) => {
            const treasure = window.treasuresDatabase?.at(types[i]);
            if (treasure === undefined) window.logger?.warn(CATEGORIES.MAP, 'unknown_treasure_type', {type: types[i]});
            const [posX, posY] = [positions[i * 2], positions[i * 2 + 1]];
            if (!treasure || posY === undefined) return [];
            const opensAt = treasure.u ? ticksToMs(unlocks[i]) : ticksToMs(starts[i]) + treasure.l * 1000;
            const guid = GUID_BYTES.map(k => k === '-' ? k : guids[i * 16 + k]?.toString(16).padStart(2, '0')).join('');
            return [{
                ...treasure, id, posX, posY, hX: 0, hY: 0, enchant: enchants[i],
                guid, chest: this.treasureList.find(known => known.guid === guid)?.chest,
                opensAt, closesAt: opensAt + treasure.s * 1000,
            }];
        }).concat(this.treasureList.filter(({released}) => released));
    }

    updateReleased(Parameters) {
        // Event 486: an object on the ground. [0] id, [1] x and y, [3] kind (1 and 2 power core, 4 and 5 Mists wisp, the rest crates, banners, souls), [4] rarity, [9] picked up.
        const id = Parameters[0];
        this.removeReleased(id);
        const i = releasedImage(Parameters[3], Parameters[4] ?? 0);
        if (Parameters[9] || !i) return;
        const [posX, posY] = Parameters[1];
        this.treasureList.push({i, id, posX, posY, hX: 0, hY: 0, released: true});
    }

    removeReleased(id) {
        this.treasureList = this.treasureList.filter(treasure => !(treasure.released && treasure.id === id));
    }

    Clear() {
        this.treasureList = [];
    }
}
