import zonesDatabase from './ZonesDatabase.js';

const LIST_TIER_BY_ZONE_KIND = {CTY: 4, ISL: 2, HDO: 2};

const RARE_SHARES = {
    3: [[3, 20]],
    4: [[3, 20]],
    5: [[3, 15], [5, 5]],
    6: [[3, 15], [5, 5]],
    7: [[3, 13.85], [5, 4.62], [7, 1.54]],
    8: [[3, 23.08], [5, 7.69], [7, 2.56]],
};

const RARES_BY_BIOME = {
    SW: {swamp: 1 / 2, forest: 1 / 3, steppe: 1 / 6},
    FR: {forest: 1 / 2, steppe: 1 / 3, highlands: 1 / 6},
    ST: {steppe: 1 / 2, swamp: 1 / 3, mountain: 1 / 6},
    HL: {highlands: 1 / 2, mountain: 1 / 3, forest: 1 / 6},
    MN: {mountain: 1 / 2, highlands: 1 / 3, swamp: 1 / 6},
    MI: {avalon: 1},
    RO: {avalon: 1},
};

const SEA_RARES = {sea: 1};

const FISH_FAMILIES = [
    {rare: false, tiers: [1, 2], pullSpeed: 1, releaseSpeed: 3.5},
    {rare: false, tiers: [3, 4], pullSpeed: 2, releaseSpeed: 4},
    {rare: false, tiers: [5, 6], pullSpeed: 1.2, releaseSpeed: 30},
    {rare: true, tiers: [3], pullSpeed: 1.5, releaseSpeed: 3},
    {rare: true, tiers: [5], pullSpeed: 1.1, releaseSpeed: 35},
];

const totalChance = fish => fish.reduce((total, {chance}) => total + chance, 0);

const familyOf = ({rare, tier}) => FISH_FAMILIES.find(family => family.rare === rare && family.tiers.includes(tier));

const rareFish = (kinds, tier, share) => Object.entries(kinds).map(([kind, part]) =>
    ({tier, rare: true, picture: `fish_rare_${kind}_${tier}`, chance: share * part}));

const commonFish = (name, tier, chance) => ({tier, rare: false, picture: `${name}_${tier}`, chance});

function fishingGround(mapId) {
    const zoneTier = zonesDatabase.getZoneTier(mapId);
    if (String(mapId).startsWith('@MISTS@')) return {biome: 'MI', tier: zoneTier};
    const [, kind, biome] = zonesDatabase.getZoneFile(mapId)?.split('_') ?? [];
    return {kind, biome, tier: LIST_TIER_BY_ZONE_KIND[kind] ?? zoneTier};
}

export function zoneFish(mapId, atSea) {
    const {kind, biome, tier} = fishingGround(mapId);
    if (kind === 'DNG') return [];

    const rareKinds = atSea ? SEA_RARES : RARES_BY_BIOME[biome];
    const rares = (RARE_SHARES[tier] ?? []).flatMap(([rareTier, share]) => rareFish(rareKinds, rareTier, share));

    const commonName = atSea ? 'fish_sea' : 'fish';
    const commonTiers = [tier - 2, tier - 1, tier].filter(commonTier => commonTier > 0);
    const commonChance = (100 - totalChance(rares)) / commonTiers.length;
    const commons = commonTiers.map(commonTier => commonFish(commonName, commonTier, commonChance));

    return [...commons, ...rares];
}

export function waitingFish(fish) {
    const shown = [];
    for (const one of fish) {
        const sameTier = shown.find(({rare, tier}) => rare === one.rare && tier === one.tier);
        if (sameTier) sameTier.chance += one.chance;
        else shown.push({...one});
    }
    return shown;
}

export function familyOnHook({pullSpeed, releaseSpeed} = {}) {
    return FISH_FAMILIES.find(family => family.pullSpeed === pullSpeed && family.releaseSpeed === releaseSpeed);
}

export function fishOnHook(fish, hookValues) {
    const hookedFamily = familyOnHook(hookValues);
    const possible = fish.filter(one => familyOf(one) === hookedFamily);
    const chanceLeft = totalChance(possible);
    return possible.map(one => ({...one, chance: 100 * one.chance / chanceLeft}));
}

export function possibleFish(mapId, {pool, atSea, hookValues}) {
    if (pool?.kind === 'Chest' || pool?.kind === 'Shark') return [];
    const fish = zoneFish(mapId, atSea);
    return hookValues ? fishOnHook(fish, hookValues) : waitingFish(fish);
}
