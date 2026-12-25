import {describe, test, expect} from 'vitest';
import {loadRealMobsDatabase, readJSON} from '../__fixtures__/realDatabases.js';

// upstream: the committed mob catalog of game 1.32.050.348616.

const rows = readJSON('mobs.min.json');
const info = name => {
    const db = loadRealMobsDatabase();
    return db.getMobInfo(db.getTypeIdByName(name));
};

describe('MobsDatabase world bosses', () => {
    test('@verified 2026-12-05: the Arcane Crystal Cobra veteran boss is a crystalspider world boss with its avatar', () => {
        const mob = info('T8_MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS');
        expect(mob.worldBossFamily).toBe('crystalspider');
        expect(mob.avatar).toBe('ARCANECRYSTALCOBRABOSS1');
    });

    test('@verified 2026-12-05: the Keeper Earthmother elite boss is a keeper world boss', () => {
        expect(info('T8_MOB_KEEPER_EARTHMOTHER_ELITE_BOSS').worldBossFamily).toBe('keeper');
    });

    test('@verified 2026-12-05: a Mists griffin is not a world boss', () => {
        expect(info('T8_MOB_MISTS_GRIFFIN').worldBossFamily).toBeNull();
    });

    test('@verified 2026-12-05: the table holds 5479 rows, 54 of them world bosses split 26 keeper, 18 crystalspider, 6 undead, 4 morgana', () => {
        const count = family => rows.filter(r => r.wb === family).length;
        expect(rows).toHaveLength(5479);
        expect(rows.filter(r => r.wb)).toHaveLength(54);
        expect([count('keeper'), count('crystalspider'), count('undead'), count('morgana')]).toEqual([26, 18, 6, 4]);
    });
});

describe('MobsDatabase rich deposits', () => {
    const all = () => [...loadRealMobsDatabase().mobsById.values()];

    test('@verified 2026-12-25: 85 mobs hold a rich deposit, 67 of them the locked .4 ones', () => {
        const mobs = all();
        expect(mobs.filter(m => m.isRichDeposit)).toHaveLength(85);
        expect(mobs.filter(m => m.isLockedDeposit)).toHaveLength(67);
        expect(mobs.filter(m => m.isLockedDeposit && !m.isRichDeposit)).toEqual([]);
    });

    test('@verified 2026-12-25: the treasure rhino is rich and alive, a common rhino is neither', () => {
        expect(info('T7_MOB_TREASURE_RHINO')).toMatchObject({isRichDeposit: true, isLockedDeposit: false});
        expect(info('T7_MOB_HIDE_STEPPE_RHINO')).toMatchObject({isRichDeposit: false, isLockedDeposit: false});
    });
});
