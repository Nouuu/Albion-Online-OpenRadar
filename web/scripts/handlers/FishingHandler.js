import {CATEGORIES} from "../constants/LoggerConstants.js";
import settingsSync from "../utils/SettingsSync.js";
import threatSound, {biteSound} from "../utils/AlertSound.js";

export const FLOAT_STATES = {WAITING: 1, BITING: 2, HOOKED: 3, CAUGHT: 4, ESCAPED: 5};

const POOL_RADIUS = {single: 2, shoal: 4, seaShoal: 5};

const THREAT_SOUND_MS = 1000;

class Fish
{
    constructor(id, posX, posY, type, sizeSpawned = 0)
    {
        this.id = id;
        this.posX = posX;
        this.posY = posY;
        this.kind = type.match(/Swarm|Chest|Shark/)?.[0] ?? 'Fish';
        this.ocean = type.includes('Ocean');
        this.sizeSpawned = sizeSpawned;
        this.hX = 0;
        this.hY = 0;
        this.lastUpdateTime = Date.now();
    }

    get radius()
    {
        if (this.kind !== 'Swarm') return POOL_RADIUS.single;
        return this.ocean ? POOL_RADIUS.seaShoal : POOL_RADIUS.shoal;
    }

    touch() {
        this.lastUpdateTime = Date.now();
    }
}

export class FishingHandler
{
    constructor()
    {
        this.Clear();
    }

    castLine({1: point})
    {
        this.castPoint = point;
    }

    updateFloat({0: id, 1: [x, y], 4: state})
    {
        const [castX, castY] = this.castPoint ?? [];
        if (x !== castX || y !== castY) return;

        this.ownFloat ??= this.landFloat(id, x, y);
        this.ownFloat.state = state;
        this.ownFloat.stateSince = Date.now();
        if (state === FLOAT_STATES.BITING) this.soundBite();
    }

    soundBite()
    {
        if (!settingsSync.getBool('settingResourcesFishingBiteSound')) return;
        if (Date.now() - threatSound.playedAt < THREAT_SOUND_MS) return;
        biteSound.play();
    }

    landFloat(id, x, y)
    {
        const pool = this.poolAt(x, y);
        const atSea = pool?.ocean ?? this.fishes.some(({ocean}) => ocean);
        return {id, pool, atSea};
    }

    hookFish({3: pullSpeed, 5: releaseSpeed})
    {
        if (!this.ownFloat) return;
        this.ownFloat.hookValues = [pullSpeed, releaseSpeed];
    }

    poolAt(x, y)
    {
        return this.fishes.find(({posX, posY, radius}) => Math.hypot(posX - x, posY - y) <= radius);
    }

    newFishEvent(Parameters)
    {
        const id = Parameters[0];
        const type = Parameters[4];
        const coor = Parameters[1];
        const sizeSpawned = Parameters[2];
        const sizeLeftToSpawn = Parameters[3];

        if (!type) return;
        if (!coor) return;

        const posX = coor[0];
        const posY = coor[1];

        window.logger?.debug(CATEGORIES.FISHING, 'fish_spawn', {
            id, type, posX, posY, sizeSpawned, sizeLeftToSpawn,
            total: sizeSpawned + sizeLeftToSpawn
        });

        this.upsertFish(
            id,
            posX,
            posY,
            type,
            sizeSpawned,
        )
    }

    upsertFish(id, posX, posY, type, sizeSpawned)
    {
        const existing = this.fishes.find(f => f.id === id);
        if (existing) {
            existing.posX = posX;
            existing.posY = posY;
            existing.sizeSpawned = sizeSpawned;
            existing.touch();
            return;
        }

        const fish = new Fish(id, posX, posY, type, sizeSpawned);
        this.fishes.push(fish);
    }

    fishingEnd(Parameters)
    {
        window.logger?.debug(CATEGORIES.FISHING, 'fishing_end', {
            parameters: Parameters
        });

        const id = Parameters[0];

        if (!this.fishes.some(fish => fish.id === id))
            return;

        this.removeFish(id);
    }

    removeFish(id)
    {
        this.fishes = this.fishes.filter(fish => fish.id !== id);
        if (id === this.ownFloat?.id) this.ownFloat = null;
    }

    Clear()
    {
        this.fishes = [];
        this.castPoint = null;
        this.ownFloat = null;
    }

    cleanupStaleEntities(maxAgeMs = 120000) {
        const now = Date.now();
        const before = this.fishes.length;
        this.fishes = this.fishes.filter(fish =>
            (now - fish.lastUpdateTime) < maxAgeMs
        );
        const removed = before - this.fishes.length;
        if (removed > 0) {
            window.logger?.debug(CATEGORIES.FISHING, 'fish_cleanup', {removed, maxAgeMs});
        }
        return removed;
    }
}