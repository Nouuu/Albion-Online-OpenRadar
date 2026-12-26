import {RESOURCE_CELLS, lineState} from './ResourcesHelper.js';

const LIVING_SETTINGS_KEY_BY_NAME = {
    Fiber: 'settingResourcesLivingFiber',
    Hide: 'settingResourcesLivingHide',
    Log: 'settingResourcesLivingWood',
    Ore: 'settingResourcesLivingOre',
    Rock: 'settingResourcesLivingRock',
};

const STATIC_SETTINGS_KEY_BY_NAME = {
    Fiber: 'settingResourcesStaticFiber',
    Hide: 'settingResourcesStaticHide',
    Log: 'settingResourcesStaticWood',
    Ore: 'settingResourcesStaticOre',
    Rock: 'settingResourcesStaticRock',
};

export function isLivingNode(mobileTypeId) {
    return typeof mobileTypeId === 'number' && mobileTypeId !== -1 && mobileTypeId !== 65535
        && !window.mobsDatabase?.getMobInfo(mobileTypeId)?.isLockedDeposit;
}

function resolveSettingsCell(entity, getSetting, keyMap) {
    if (!entity) return false;
    const tier = entity.tier ?? 0;
    if (tier < 1 || tier > 8) return false;
    const enchant = entity.enchantmentLevel ?? 0;
    if (enchant < 0 || enchant > 4) return false;
    const key = keyMap[entity.name];
    if (!key) return false;
    const settings = getSetting(key);
    return settings?.[`e${enchant}`]?.[tier - 1] === true;
}

export function shouldRenderLivingResource(entity, getSetting) {
    return resolveSettingsCell(entity, getSetting, LIVING_SETTINGS_KEY_BY_NAME);
}

export function shouldRenderStaticResource(entity, getSetting) {
    return resolveSettingsCell(entity, getSetting, STATIC_SETTINGS_KEY_BY_NAME);
}

export function isStaticResourceTicked(name, getSetting) {
    const key = STATIC_SETTINGS_KEY_BY_NAME[name];
    return lineState(getSetting(key) ?? {}, RESOURCE_CELLS[key]) !== 'none';
}

export function shouldRenderResource(entity, isLiving, getSetting) {
    return (isLiving ? shouldRenderLivingResource : shouldRenderStaticResource)(entity, getSetting);
}
