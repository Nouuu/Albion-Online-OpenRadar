import {CATEGORIES} from '../constants/LoggerConstants.js';

const YEAR_ONE_MS = -62135596800000;

export class TreasuresHandler {
    constructor() {
        this.treasureList = [];
    }

    updateList(Parameters) {
        // Event 284: [2] type, [3] enchantment, [4] object id, [5] x and y, [6] start time in ticks of 100 ns.
        const [types, enchants, ids, positions, starts] = [2, 3, 4, 5, 6].map(i => Parameters[i]?.["data"] ?? Parameters[i] ?? []);

        this.treasureList = ids.flatMap((id, i) => {
            const treasure = window.treasuresDatabase?.at(types[i]);
            if (treasure === undefined) window.logger?.warn(CATEGORIES.MAP, 'unknown_treasure_type', {type: types[i]});
            const [posX, posY] = [positions[i * 2], positions[i * 2 + 1]];
            if (!treasure || posX === undefined || posY === undefined) return [];
            return [{
                ...treasure, id, posX, posY, hX: 0, hY: 0, enchant: enchants[i],
                closesAt: treasure.s && starts[i] / 1e4 + YEAR_ONE_MS + treasure.s * 1000,
            }];
        });
    }

    Clear() {
        this.treasureList = [];
    }
}
