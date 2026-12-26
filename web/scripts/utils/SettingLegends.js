import {CHEST_PICTURES} from '../drawings/ChestsDrawing.js';
import {ENEMY_LOOKS} from '../drawings/MobsDrawing.js';
import {CAGE_PICTURES} from '../drawings/WispCageDrawing.js';
import {ENTRANCES} from '../handlers/DungeonsHandler.js';
import {MIST_BOSSES} from '../handlers/MobsHandler.js';

const ENCHANTS = [0, 1, 2, 3, 4];
const pictures = (...names) => names.map(image => ({image}));

function entranceLegends() {
    const legends = {
        settingMistsWisps: pictures('mist_0'),
        settingMistsSolo: pictures('mist_0'),
        settingMistsDuo: pictures('mist_0'),
        ...Object.fromEntries(ENCHANTS.map(enchant => [`settingMistsEnchant${enchant}`, pictures(`mist_${enchant}`)])),
    };
    const add = (key, image) => (legends[key] ??= []).push({image});
    for (const {setting, enchants, picture} of Object.values(ENTRANCES)) {
        add(setting, enchants ? `${picture}0` : picture);
        if (enchants) ENCHANTS.forEach(enchant => add(enchants + enchant, picture + enchant));
    }
    return legends;
}

export const LEGENDS = {
    settingPlayersHostile: [{color: 'var(--color-error)'}],
    settingPlayersFaction: [{color: 'var(--color-info)'}],
    settingPlayersPassive: [{color: 'var(--color-success)'}],
    ...Object.fromEntries(Object.values(ENEMY_LOOKS).map(({setting, ...look}) => [setting, [look]])),
    ...Object.fromEntries(MIST_BOSSES.map(({setting, icon}) => [setting, pictures(icon)])),
    settingEnemiesWorldBossCrystal: pictures('ARCANECRYSTALSPIDERBOSS1', 'ARCANECRYSTALCOBRABOSS1', 'ARCANECRYSTALBEETLEBOSS1'),
    settingEnemiesWorldBossKeeper: pictures('KEEPEREARTHMOTHER1', 'KEEPERDRUIDBOSSSEER1', 'KEEPERDRUIDBOSS1', 'KEEPERBERSERKBOSS2', 'KEEPERAXETHROWERBOSS2'),
    settingEnemiesWorldBossMorgana: pictures('MORGANADEMONHALF1', 'MORGANACHAMPION1'),
    settingEnemiesWorldBossUndead: pictures('UNDEADBOSSGENERAL1', 'UNDEADHARVESTER1'),
    ...Object.fromEntries(Object.entries(CHEST_PICTURES).filter(([, setting]) => setting).map(([image, setting]) => [setting, pictures(image)])),
    settingChestsHiddenTreasures: pictures('ROAMINGCHESTFOREST1', 'ROAMINGCHESTHIGHLAND1', 'ROAMINGCHESTSTEPPE1', 'ROAMINGCHESTSWAMP1',
        'ROAMINGCHESTMOUNTAIN1', 'HERETICCHEST1', 'KEEPERCHEST1', 'MORGANACHEST1', 'UNDEADCHEST1', 'UNDEADURN1', 'EVENTEASTERCHEST2',
        'EVENTHALLOWEENCHEST1', 'EVENTWINTERCHEST1'),
    settingChestsDragons: pictures('dragon_portal_small', 'dragon_portal_medium', 'dragon_portal_big', 'DRAGONFIRE1'),
    settingChestsCrates: pictures('smuggler_crates'),
    settingChestsPowerCores: pictures('power_core_0', 'power_core_1', 'power_core_2', 'power_core_3', 'power_core_wisp'),
    ...entranceLegends(),
    settingMistsWispCages: pictures(...Object.values(CAGE_PICTURES)),
    settingMistsKnightfallAbbey: pictures('mists_abbey'),
    settingResourcesFishing: pictures('fish'),
    settingResourcesFishingSingle: pictures('fish_6', 'fish_sea_6'),
    settingResourcesFishingShoal: pictures('fish_6', 'fish_sea_6'),
    settingResourcesFishingChest: pictures('green', 'fish'),
    settingResourcesFishingShark: pictures('fish_shark'),
    settingEnemiesShowHealthBars: [{sample: 'health'}],
};

export function legendHtml(marks) {
    const parts = marks.map(({image, color, sample}) => {
        if (image) return `<img src="/images/Resources/${image}.webp" alt="">`;
        return color ? `<i class="setting-dot" style="background: ${color}"></i>` : `<i class="sample-${sample}"></i>`;
    });
    return `<span class="setting-legend" data-legend aria-hidden="true">${parts.join('')}</span>`;
}
