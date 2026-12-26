import {CATEGORIES} from '../constants/LoggerConstants.js';

const YEAR_ONE_MS = -62135596800000;
export const ticksToMs = ticks => ticks / 1e4 + YEAR_ONE_MS;
const GUID_BYTES = [3, 2, 1, 0, '-', 5, 4, '-', 7, 6, '-', 8, 9, '-', 10, 11, 12, 13, 14, 15];

export class TreasuresHandler {
    constructor() {
        this.treasureList = [];
    }

    updateList(Parameters) {
        // Event 284: [1] guids of 16 bytes, [2] type, [3] enchantment, [4] object id, [5] x and y, [6] start time in ticks of 100 ns.
        const [guids, types, enchants, ids, positions, starts] = [1, 2, 3, 4, 5, 6].map(i => Parameters[i]?.["data"] ?? Parameters[i] ?? []);

        this.treasureList = ids.flatMap((id, i) => {
            const treasure = window.treasuresDatabase?.at(types[i]);
            if (treasure === undefined) window.logger?.warn(CATEGORIES.MAP, 'unknown_treasure_type', {type: types[i]});
            const [posX, posY] = [positions[i * 2], positions[i * 2 + 1]];
            if (!treasure || posY === undefined) return [];
            const opensAt = ticksToMs(starts[i]) + treasure.l * 1000;
            const guid = GUID_BYTES.map(k => k === '-' ? k : guids[i * 16 + k]?.toString(16).padStart(2, '0')).join('');
            return [{
                ...treasure, id, posX, posY, hX: 0, hY: 0, enchant: enchants[i],
                guid, chest: this.treasureList.find(known => known.guid === guid)?.chest,
                opensAt, closesAt: opensAt + treasure.s * 1000,
            }];
        });
    }

    Clear() {
        this.treasureList = [];
    }
}
