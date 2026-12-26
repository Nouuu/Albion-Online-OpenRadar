import {CAGE_PICTURES, CHEST_PICTURES, COUNT_COLOR, DISTANCE_COLORS, ENEMY_LOOKS, ENTRANCES, MIST_BOSSES, RARE_FISH_COLOR, RESOURCE_COLORS} from '../constants/RadarPictures.js';
import {imageName} from './ResourcesHelper.js';
import {FAMILIES} from './SettingsRegistry.js';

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
    ...Object.fromEntries(Object.entries(CHEST_PICTURES).map(([image, setting]) => [setting, pictures(image)])),
    settingChestsHiddenTreasures: pictures('ROAMINGCHESTFOREST1', 'ROAMINGCHESTHIGHLAND1', 'ROAMINGCHESTSTEPPE1', 'ROAMINGCHESTSWAMP1',
        'ROAMINGCHESTMOUNTAIN1', 'HERETICCHEST1', 'KEEPERCHEST1', 'MORGANACHEST1', 'UNDEADCHEST1', 'UNDEADURN1', 'EVENTEASTERCHEST2',
        'EVENTHALLOWEENCHEST1', 'EVENTWINTERCHEST1'),
    settingChestsDragons: pictures('dragon_portal_small', 'dragon_portal_medium', 'dragon_portal_big', 'DRAGONFIRE1'),
    settingChestsCrates: pictures('smuggler_crates'),
    settingChestsPowerCores: pictures('power_core_0', 'power_core_1', 'power_core_2', 'power_core_3', 'power_core_wisp'),
    unknownChest: pictures('unknown'),
    ...entranceLegends(),
    settingMistsWispCages: pictures(...Object.values(CAGE_PICTURES)),
    settingMistsKnightfallAbbey: pictures('mists_abbey'),
    settingResourcesFishing: pictures('fish'),
    settingResourcesFishingSingle: pictures('fish_6', 'fish_sea_6'),
    settingResourcesFishingShoal: pictures('fish_6', 'fish_sea_6').map(mark => ({...mark, sample: 'shoal', copies: 2})),
    settingResourcesFishingChest: pictures('fish_chest'),
    settingResourcesFishingShark: pictures('fish_shark'),
    settingResourcesFishingRareChance: [{color: COUNT_COLOR, ink: RARE_FISH_COLOR, text: 'T5 5%'}],
    ...Object.fromEntries(FAMILIES.flatMap(family => [[`rich${family}`, [{image: `${imageName(family)}_6_1`, sample: 'halo'}]],
        [`area${family}`, pictures(`area_${imageName(family)}`)]])),
    settingRadarResourceCount: [{color: COUNT_COLOR, text: '5'}],
    settingRadarResourceDistance: [{color: DISTANCE_COLORS[0][1], text: '8m'}],
    settingRadarResourceTierBadges: [{color: RESOURCE_COLORS.Ore, text: 'T6'}],
    settingEnemiesShowHealthBars: [{sample: 'health'}],
    settingResourcesShowHealthBars: [{sample: 'health'}],
    settingPlayersShowHealthBars: [{sample: 'card-health'}],
};

export function legendHtml(marks) {
    return marks.map(({image, color, ink, sample, copies = 1, text}) => {
        const picture = image ? `<img src="/images/Resources/${image}.webp" alt="">` : '';
        if (sample) return `<i class="sample-${sample}">${picture.repeat(copies)}</i>`;
        return picture || `<i class="${text ? 'setting-badge' : 'setting-dot'}" style="background: ${color}${ink ? `; color: ${ink}` : ''}">${text ?? ''}</i>`;
    }).join('');
}
