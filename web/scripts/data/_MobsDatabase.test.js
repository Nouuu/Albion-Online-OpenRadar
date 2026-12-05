import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {describe, test, expect} from 'vitest';
import {loadRealMobsDatabase} from '../__fixtures__/realDatabases.js';

// upstream: the committed mob catalog of game 1.32.050.348616.

const rows = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'ao-bin-dumps', 'mobs.min.json'), 'utf8'));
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
