// synthetic: registry shape checked against the settings table.
import {describe, test, expect} from 'vitest';
import {SETTINGS, registryEntry, registryDefault, MIGRATION_ROWS} from './SettingsRegistry.js';
import {ALERT_SOUNDS, DEFAULT_SOUND} from './AlertSoundCatalog.js';

const KEY_PATTERN = /^setting(Radar|Players|Alert|Ignore|Enemies|Resources|Chests|Mists|Dungeons|Log|Debug|Ui)[A-Z][A-Za-z0-9]*$/;

const TABLE = [
    ['settingRadarZoom', 'settingRadarZoom', 'keep'],
    ['settingCanvasSize', 'settingRadarSize', 'rename'],
    [null, 'settingRadarFitToScreen', 'new'],
    ['settingIconSize', 'settingRadarIconSize', 'rename'],
    ['settingShowMap', 'settingRadarMapBackground', 'fix'],
    [null, 'settingRadarHudZoneInfo', 'new'],
    [null, 'settingRadarHudStats', 'new'],
    [null, 'settingRadarPlayersBeside', 'new'],
    [null, 'settingRadarKeepAwake', 'new'],
    ['settingResourceCount', 'settingRadarResourceCount', 'rename'],
    ['settingResourceDistance', 'settingRadarResourceDistance', 'rename'],
    ['settingResourceColorBadges', 'settingRadarResourceTierBadges', 'rename'],
    ['settingResourceClusters', null, 'remove'],
    ['settingRadarResourceClusters', null, 'remove'],
    ['settingClusterRadius', null, 'remove'],
    ['settingRadarClusterRadius', null, 'remove'],
    ['settingClusterMinSize', null, 'remove'],
    ['settingRadarClusterMinSize', null, 'remove'],
    ['settingShowPlayers', 'settingPlayersDetect', 'product'],
    ['settingItems', 'settingPlayersShowEquipment', 'product'],
    ['settingShowSpells', 'settingPlayersShowSpells', 'rename'],
    [null, 'settingPlayersShowGuild', 'new'],
    [null, 'settingPlayersShowTotalIp', 'new'],
    [null, 'settingPlayersShowMounted', 'new'],
    ['settingShowPlayerHealthBar', 'settingPlayersShowHealthBars', 'product'],
    ['settingPassivePlayers', 'settingPlayersPassive', 'fix'],
    ['settingFactionPlayers', 'settingPlayersFaction', 'fix'],
    ['settingDangerousPlayers', 'settingPlayersHostile', 'fix'],
    ['settingMaxPlayersDisplay', 'settingPlayersMaxDisplayed', 'rename'],
    ['settingFlash', 'settingAlertFlash', 'rename'],
    ['settingFlashDangerousPlayer', 'settingAlertBorder', 'rename'],
    ['settingSound', 'settingAlertSound', 'rename'],
    ['settingSoundFile', 'settingAlertSoundFile', 'rename'],
    ['settingSoundVolume', 'settingAlertSoundVolume', 'rename'],
    ['settingSoundCooldown', 'settingAlertSoundCooldown', 'rename'],
    [null, 'settingDebugPlayersIds', 'new'],
    ['ignoreList', 'settingIgnoreList', 'rename'],
    ['settingAllEnemies', null, 'remove'],
    ['settingNormalEnemy', 'settingEnemiesNormal', 'rename'],
    ['settingEnchantedEnemy', 'settingEnemiesChampion', 'product'],
    ['settingMiniBossEnemy', 'settingEnemiesMiniBoss', 'product'],
    ['settingBossEnemy', 'settingEnemiesBoss', 'product'],
    ['settingShowMinimumHealthEnemies', 'settingEnemiesMinHealthFilter', 'rename'],
    ['settingTextMinimumHealthEnemies', 'settingEnemiesMinHealth', 'rename'],
    ['settingBossFairyDragon', 'settingEnemiesMistsFairyDragon', 'product'],
    ['settingBossVeilWeaver', 'settingEnemiesMistsVeilWeaver', 'product'],
    ['settingBossGriffin', 'settingEnemiesMistsGriffin', 'product'],
    ['settingEnemiesMistsCrystalSpider', 'settingEnemiesWorldBossCrystal', 'rename'],
    [null, 'settingEnemiesWorldBossKeeper', 'new'],
    [null, 'settingEnemiesWorldBossMorgana', 'new'],
    [null, 'settingEnemiesWorldBossUndead', 'new'],
    ['settingAvaloneDrones', 'settingEnemiesAvalonianDrones', 'rename'],
    ['settingShowEventEnemies', null, 'remove'],
    ['settingEnemiesEvent', null, 'remove'],
    ['settingEnemiesHealthBar', 'settingEnemiesShowHealthBars', 'rename'],
    ['settingShowUnmanagedEnemies', 'settingDebugEnemiesUnidentified', 'rename'],
    ['settingEnemiesID', 'settingDebugEnemiesTypeId', 'rename'],
    ['settingEnemiesTier', 'settingDebugEnemiesTier', 'rename'],
    ['settingEnemiesName', 'settingDebugEnemiesName', 'rename'],
    ['settingEnemiesCategoryBadge', 'settingDebugEnemiesCategoryBadge', 'rename'],
    ['settingStaticFiberEnchants', 'settingResourcesStaticFiber', 'product'],
    ['settingLivingFiberEnchants', 'settingResourcesLivingFiber', 'product'],
    ['settingStaticHideEnchants', 'settingResourcesStaticHide', 'product'],
    ['settingLivingHideEnchants', 'settingResourcesLivingHide', 'product'],
    ['settingStaticWoodEnchants', 'settingResourcesStaticWood', 'product'],
    ['settingLivingWoodEnchants', 'settingResourcesLivingWood', 'product'],
    ['settingStaticOreEnchants', 'settingResourcesStaticOre', 'product'],
    ['settingLivingOreEnchants', 'settingResourcesLivingOre', 'product'],
    ['settingStaticRockEnchants', 'settingResourcesStaticRock', 'product'],
    ['settingLivingRockEnchants', 'settingResourcesLivingRock', 'product'],
    ['settingFishing', 'settingResourcesFishing', 'product'],
    [null, 'settingResourcesFishingSingle', 'new'],
    [null, 'settingResourcesFishingShoal', 'new'],
    [null, 'settingResourcesFishingChest', 'new'],
    [null, 'settingResourcesFishingShark', 'new'],
    [null, 'settingResourcesFishingRareChance', 'new'],
    ['settingLivingResourcesHealthBar', 'settingResourcesShowHealthBars', 'rename'],
    ['settingLivingResourcesID', 'settingDebugResourcesTypeId', 'rename'],
    ['livingResourcesID', null, 'remove'],
    ['settingLivingResourcesName', 'settingDebugResourcesDbName', 'rename'],
    ['settingChestGreen', 'settingChestsGreen', 'product'],
    ['settingChestBlue', 'settingChestsBlue', 'product'],
    ['settingChestPurple', 'settingChestsPurple', 'product'],
    ['settingChestYellow', 'settingChestsYellow', 'product'],
    ['settingMistSolo', 'settingMistsSolo', 'product'],
    ['settingMistDuo', 'settingMistsDuo', 'product'],
    ['settingMistE0', 'settingMistsEnchant0', 'product'],
    ['settingMistE1', 'settingMistsEnchant1', 'product'],
    ['settingMistE2', 'settingMistsEnchant2', 'product'],
    ['settingMistE3', 'settingMistsEnchant3', 'product'],
    ['settingMistE4', 'settingMistsEnchant4', 'product'],
    ['settingCage', 'settingMistsWispCages', 'product'],
    ['settingWispSpawn', 'settingMistsWisps', 'product'],
    ['settingShowKnightfallAbbey', 'settingMistsKnightfallAbbey', 'fix'],
    ['settingWispSpawnDebugID', 'settingDebugMistsWispIds', 'rename'],
    ['settingDungeonSolo', 'settingDungeonsSolo', 'product'],
    ['settingDungeonDuo', 'settingDungeonsGroup', 'product'],
    ['settingDungeonE0', 'settingDungeonsEnchant0', 'product'],
    ['settingDungeonE1', 'settingDungeonsEnchant1', 'product'],
    ['settingDungeonE2', 'settingDungeonsEnchant2', 'product'],
    ['settingDungeonE3', 'settingDungeonsEnchant3', 'product'],
    ['settingDungeonE4', 'settingDungeonsEnchant4', 'product'],
    ['settingDungeonCorrupted', 'settingDungeonsCorrupted', 'product'],
    ['settingDungeonHellgate', 'settingDungeonsHellgate', 'product'],
    [null, 'settingDungeonsLairSolo', 'new'],
    [null, 'settingDungeonsLairGroup', 'new'],
    [null, 'settingChestsHiddenTreasures', 'new'],
    [null, 'settingChestsDragons', 'new'],
    [null, 'settingChestsCrates', 'new'],
    [null, 'settingChestsPowerCores', 'new'],
    ['logLevel', 'settingLogLevel', 'rename'],
    ['categorySystem', 'settingLogCategorySystem', 'rename'],
    ['categoryNetwork', 'settingLogCategoryNetwork', 'rename'],
    ['categoryMap', 'settingLogCategoryMap', 'rename'],
    ['categoryPlayers', 'settingLogCategoryPlayers', 'rename'],
    ['categoryMobs', 'settingLogCategoryMobs', 'rename'],
    ['categoryHarvestables', 'settingLogCategoryResources', 'rename'],
    ['categoryDungeons', 'settingLogCategoryDungeons', 'rename'],
    ['categoryFishing', 'settingLogCategoryFishing', 'rename'],
    ['categoryRendering', null, 'remove'],
    ['settingLogToConsole', 'settingLogToConsole', 'keep'],
    ['settingLogToServer', 'settingLogToServer', 'keep'],
    ['settingServerLogsEnabled', null, 'backend'],
    ['settingPcapRecording', null, 'backend'],
    ['settingWsCoalescing', 'settingDebugWsCoalescing', 'rename'],
    ['settingWsThrottling', null, 'remove'],
    [null, 'settingUiRadarSettingsOpen', 'new'],
    [null, 'settingUiPlayersDisplayOpen', 'new'],
    [null, 'settingUiPlayersAlertsOpen', 'new'],
    [null, 'settingUiPlayersTypesOpen', 'new'],
    [null, 'settingUiPlayersLimitsOpen', 'new'],
    [null, 'settingUiChestsRaritiesOpen', 'new'],
    [null, 'settingUiChestsTreasuresOpen', 'new'],
    [null, 'settingUiChestsMistsOpen', 'new'],
    [null, 'settingUiChestsDungeonsOpen', 'new'],
    [null, 'settingUiIgnoreListAddNameOpen', 'new'],
    [null, 'settingUiIgnoreListIgnoredNamesOpen', 'new'],
    ['collapse-classic', 'settingUiEnemiesClassicOpen', 'rename'],
    ['collapse-mists', 'settingUiEnemiesMistsOpen', 'rename'],
    [null, 'settingUiEnemiesWorldBossesOpen', 'new'],
    ['collapse-other', 'settingUiEnemiesOtherOpen', 'rename'],
    [null, 'settingUiEnemiesDisplayOpen', 'new'],
    ['collapse-debug', null, 'remove'],
    ['collapse-fiber', 'settingUiResourcesFiberOpen', 'rename'],
    ['collapse-hide', 'settingUiResourcesHideOpen', 'rename'],
    ['collapse-wood', 'settingUiResourcesWoodOpen', 'rename'],
    ['collapse-ore', 'settingUiResourcesOreOpen', 'rename'],
    ['collapse-rock', 'settingUiResourcesRockOpen', 'rename'],
    [null, 'settingUiResourcesOtherOpen', 'new'],
    [null, 'settingUiResourcesDisplayOpen', 'new'],
    ['collapse-settings-logging', 'settingUiSettingsLoggingOpen', 'rename'],
    ['collapse-settings-debug', 'settingUiSettingsDebugOpen', 'rename'],
    ['collapse-settings-network', 'settingUiSettingsNetworkOpen', 'rename'],
    [null, 'settingUiSettingsDangerZoneOpen', 'new'],
    ['sidebarCollapsed', 'settingUiSidebarCollapsed', 'rename'],
];

describe('SettingsRegistry', () => {
    test('every key matches the domain pattern and is unique', () => {
        for (const entry of SETTINGS) expect(entry.key).toMatch(KEY_PATTERN);
        const keys = SETTINGS.map(e => e.key);
        expect(new Set(keys).size).toBe(keys.length);
    });

    test('the schema marker is not a registry entry', () => {
        expect(registryEntry('settingSchemaVersion')).toBeUndefined();
        expect(SETTINGS.some(e => e.key === 'settingSchemaVersion')).toBe(false);
    });

    test('@verified 2026-12-26: MIGRATION_ROWS maps the 155 rows of the registry table with their class', () => {
        expect(MIGRATION_ROWS).toEqual(TABLE.map(([legacyKey, key, migration]) => ({legacyKey, key, migration})));
    });

    test('removed rows have no registry entry', () => {
        for (const key of ['settingAllEnemies', 'livingResourcesID', 'categoryRendering', 'settingWsThrottling', 'collapse-debug',
            'settingRadarResourceClusters', 'settingRadarClusterRadius', 'settingRadarClusterMinSize', 'settingEnemiesEvent']) {
            expect(registryEntry(key), key).toBeUndefined();
        }
    });

    test('registryEntry exposes the legacy name', () => {
        expect(registryEntry('settingPlayersHostile').legacyKey).toBe('settingDangerousPlayers');
        expect(registryEntry('settingUnknownKey')).toBeUndefined();
    });

    test('registryDefault throws on an unknown key', () => {
        expect(() => registryDefault('settingUnknownKey')).toThrow();
    });

    test('defaults follow the registry table', () => {
        const expected = {
            settingRadarZoom: 1, settingRadarSize: 500, settingRadarFitToScreen: false, settingRadarIconSize: 1,
            settingRadarMapBackground: true, settingRadarHudZoneInfo: true,
            settingRadarHudStats: true, settingRadarPlayersBeside: false, settingRadarKeepAwake: true, settingRadarResourceCount: false, settingRadarResourceDistance: false,
            settingRadarResourceTierBadges: false,
            settingPlayersDetect: true, settingPlayersShowEquipment: true, settingPlayersShowSpells: false,
            settingPlayersShowGuild: true, settingPlayersShowTotalIp: true, settingPlayersShowMounted: true,
            settingPlayersShowHealthBars: true, settingPlayersPassive: true, settingPlayersFaction: true,
            settingPlayersHostile: true, settingPlayersMaxDisplayed: 50,
            settingAlertFlash: false, settingAlertBorder: false, settingAlertSound: false,
            settingAlertSoundFile: 'player.wav', settingAlertSoundVolume: 1, settingAlertSoundCooldown: 500,
            settingDebugPlayersIds: false,
            settingIgnoreList: [],
            settingEnemiesNormal: false, settingEnemiesChampion: true, settingEnemiesMiniBoss: true,
            settingEnemiesBoss: true, settingEnemiesMinHealthFilter: false, settingEnemiesMinHealth: 2100,
            settingEnemiesMistsFairyDragon: true, settingEnemiesMistsVeilWeaver: true, settingEnemiesMistsGriffin: true,
            settingEnemiesWorldBossCrystal: true, settingEnemiesWorldBossKeeper: true, settingEnemiesWorldBossMorgana: true,
            settingEnemiesWorldBossUndead: true,
            settingEnemiesAvalonianDrones: false, settingEnemiesShowHealthBars: false,
            settingDebugEnemiesUnidentified: false, settingDebugEnemiesTypeId: false, settingDebugEnemiesTier: false,
            settingDebugEnemiesName: false, settingDebugEnemiesCategoryBadge: false,
            settingResourcesFishing: true, settingResourcesShowHealthBars: false,
            settingResourcesFishingSingle: true, settingResourcesFishingShoal: true, settingResourcesFishingChest: true,
            settingResourcesFishingShark: true, settingResourcesFishingRareChance: true,
            settingDebugResourcesTypeId: false, settingDebugResourcesDbName: false,
            settingChestsGreen: true, settingChestsBlue: true, settingChestsPurple: true, settingChestsYellow: true,
            settingMistsSolo: true, settingMistsDuo: true, settingMistsEnchant0: true, settingMistsEnchant1: true,
            settingMistsEnchant2: true, settingMistsEnchant3: true, settingMistsEnchant4: true,
            settingMistsWispCages: true, settingMistsWisps: true, settingMistsKnightfallAbbey: true,
            settingDebugMistsWispIds: false,
            settingDungeonsSolo: true, settingDungeonsGroup: true, settingDungeonsEnchant0: true,
            settingDungeonsEnchant1: true, settingDungeonsEnchant2: true, settingDungeonsEnchant3: true,
            settingDungeonsEnchant4: true, settingDungeonsCorrupted: true, settingDungeonsHellgate: true,
            settingDungeonsLairSolo: true, settingDungeonsLairGroup: true,
            settingChestsHiddenTreasures: true,
            settingChestsDragons: true,
            settingChestsCrates: true,
            settingChestsPowerCores: true,
            settingLogLevel: 'WARN', settingLogCategorySystem: false, settingLogCategoryNetwork: false,
            settingLogCategoryMap: false, settingLogCategoryPlayers: false, settingLogCategoryMobs: false,
            settingLogCategoryResources: false, settingLogCategoryDungeons: false, settingLogCategoryFishing: false,
            settingLogToConsole: false, settingLogToServer: false, settingDebugWsCoalescing: true,
            settingUiRadarSettingsOpen: false,
            settingUiPlayersDisplayOpen: true, settingUiPlayersAlertsOpen: true,
            settingUiPlayersTypesOpen: true, settingUiPlayersLimitsOpen: true,
            settingUiChestsRaritiesOpen: true, settingUiChestsTreasuresOpen: true, settingUiChestsMistsOpen: true, settingUiChestsDungeonsOpen: true,
            settingUiIgnoreListAddNameOpen: true, settingUiIgnoreListIgnoredNamesOpen: true,
            settingUiEnemiesClassicOpen: true, settingUiEnemiesMistsOpen: true, settingUiEnemiesWorldBossesOpen: true,
            settingUiEnemiesOtherOpen: false, settingUiEnemiesDisplayOpen: true,
            settingUiResourcesFiberOpen: true, settingUiResourcesHideOpen: false,
            settingUiResourcesWoodOpen: false, settingUiResourcesOreOpen: false, settingUiResourcesRockOpen: false,
            settingUiResourcesOtherOpen: true, settingUiResourcesDisplayOpen: true,
            settingUiSettingsLoggingOpen: false, settingUiSettingsDebugOpen: false,
            settingUiSettingsNetworkOpen: false, settingUiSettingsDangerZoneOpen: true, settingUiSidebarCollapsed: false,
        };
        for (const [key, value] of Object.entries(expected)) {
            expect(registryDefault(key), key).toEqual(value);
        }
    });

    test('every resource matrix defaults to T4 to T8 on for enchant 0 to 4', () => {
        const row = [false, false, false, true, true, true, true, true];
        const matrices = SETTINGS.filter(e => e.key.startsWith('settingResourcesStatic') || e.key.startsWith('settingResourcesLiving'));
        expect(matrices).toHaveLength(10);
        for (const entry of matrices) {
            expect(entry.type).toBe('json');
            expect(entry.shape).toBe('matrix');
            expect(entry.default).toEqual({e0: row, e1: row, e2: row, e3: row, e4: row});
        }
        expect(registryEntry('settingIgnoreList').shape).toBe('stringList');
    });

    test('numeric entries carry the registry bounds', () => {
        const bounds = {
            settingRadarZoom: [0.1, 3, 0.1],
            settingRadarSize: [300, 1200, 50],
            settingRadarIconSize: [0.5, 2, 0.1],
            settingEnemiesMinHealth: [100, 1000000, 100],
            settingPlayersMaxDisplayed: [1, 100, 1],
            settingAlertSoundVolume: [0, 1, 0.05],
            settingAlertSoundCooldown: [0, 3000, 100],
        };
        const numeric = SETTINGS.filter(e => e.type === 'int' || e.type === 'float').map(e => e.key);
        expect(numeric.sort()).toEqual(Object.keys(bounds).sort());
        for (const [key, [min, max, step]] of Object.entries(bounds)) {
            const entry = registryEntry(key);
            expect({min: entry.min, max: entry.max, step: entry.step}, key).toEqual({min, max, step});
            expect(entry.default).toBeGreaterThanOrEqual(min);
            expect(entry.default).toBeLessThanOrEqual(max);
        }
    });

    test('readout units live on the registry row', () => {
        const units = {
            settingRadarZoom: '%',
            settingRadarSize: ' px',
            settingRadarIconSize: '%',
            settingAlertSoundVolume: '%',
            settingAlertSoundCooldown: ' ms',
        };
        for (const [key, unit] of Object.entries(units)) {
            expect(registryEntry(key).unit, key).toBe(unit);
        }
        expect(registryEntry('settingPlayersMaxDisplayed').unit).toBeUndefined();
    });

    test('enum entries list their allowed values and hold their default', () => {
        expect(registryEntry('settingLogLevel').values).toEqual(['OFF', 'ERROR', 'WARN', 'INFO', 'DEBUG']);
        for (const entry of SETTINGS.filter(e => e.type === 'enum')) {
            expect(entry.values, entry.key).toContain(entry.default);
        }
    });

    test('enum values are strings, so reads compare the stored text as is', () => {
        for (const entry of SETTINGS.filter(e => e.type === 'enum')) {
            expect(entry.values.every(v => typeof v === 'string'), entry.key).toBe(true);
        }
    });

    test('the alert sound entry takes its default and values from the catalog', () => {
        const entry = registryEntry('settingAlertSoundFile');
        expect(entry.default).toBe(DEFAULT_SOUND);
        expect(entry.values).toEqual(ALERT_SOUNDS.map(s => s.file));
        expect(entry.options).toEqual(ALERT_SOUNDS);
    });

    test('registry is deep frozen, matrix rows included', () => {
        expect(Object.isFrozen(SETTINGS)).toBe(true);
        expect(Object.isFrozen(registryEntry('settingResourcesStaticFiber'))).toBe(true);
        const matrix = registryDefault('settingResourcesStaticFiber');
        expect(Object.isFrozen(matrix)).toBe(true);
        expect(Object.isFrozen(matrix.e0)).toBe(true);
        expect(Object.isFrozen(MIGRATION_ROWS[0])).toBe(true);
    });
});

describe('SettingsRegistry filters', () => {
    test('@verified 2026-12-26: a filter picks what the radar, the player list or the log shows', () => {
        const levels = [0, 1, 2, 3, 4];
        const expected = [
            ...['Hostile', 'Faction', 'Passive'].map(name => `settingPlayers${name}`),
            ...['Normal', 'Champion', 'MiniBoss', 'Boss', 'AvalonianDrones', 'MistsFairyDragon', 'MistsVeilWeaver', 'MistsGriffin',
                'WorldBossCrystal', 'WorldBossKeeper', 'WorldBossMorgana', 'WorldBossUndead'].map(name => `settingEnemies${name}`),
            ...['Green', 'Blue', 'Purple', 'Yellow', 'HiddenTreasures', 'Dragons', 'Crates', 'PowerCores'].map(name => `settingChests${name}`),
            ...['Solo', 'Group', 'Corrupted', 'Hellgate', 'LairSolo', 'LairGroup', ...levels.map(e => `Enchant${e}`)].map(name => `settingDungeons${name}`),
            ...['Solo', 'Duo', 'Wisps', 'WispCages', 'KnightfallAbbey', ...levels.map(e => `Enchant${e}`)].map(name => `settingMists${name}`),
            ...['System', 'Network', 'Map', 'Players', 'Mobs', 'Resources', 'Dungeons', 'Fishing'].map(name => `settingLogCategory${name}`),
        ];
        expect(SETTINGS.filter(entry => entry.filter).map(entry => entry.key).sort()).toEqual(expected.sort());
        expect(expected).toHaveLength(52);
    });
});

describe('SettingsRegistry control location', () => {
    test('every entry has a page', () => {
        expect(SETTINGS.filter(entry => !entry.page).map(entry => entry.key)).toEqual([]);
    });

    test.each([
        ['settingRadarZoom', 'Radar', 'Radar settings > View'],
        ['settingRadarHudStats', 'Radar', 'Radar settings > Display'],
        ['settingRadarPlayersBeside', 'Radar', 'Radar settings > Display'],
        ['settingRadarKeepAwake', 'Radar', 'Radar settings > Display'],
        ['settingUiRadarSettingsOpen', 'Radar', 'Radar settings'],
        ['settingPlayersDetect', 'Players', 'Display'],
        ['settingPlayersShowGuild', 'Players', 'Display'],
        ['settingPlayersShowTotalIp', 'Players', 'Display'],
        ['settingPlayersShowMounted', 'Players', 'Display'],
        ['settingUiPlayersDisplayOpen', 'Players', 'Display'],
        ['settingAlertSoundFile', 'Players', 'Alerts'],
        ['settingUiPlayersAlertsOpen', 'Players', 'Alerts'],
        ['settingUiPlayersTypesOpen', 'Players', 'Player types'],
        ['settingUiPlayersLimitsOpen', 'Players', 'Limits'],
        ['settingIgnoreList', 'Ignore List', ''],
        ['settingUiIgnoreListAddNameOpen', 'Ignore List', 'Add name'],
        ['settingUiIgnoreListIgnoredNamesOpen', 'Ignore List', 'Ignored names'],
        ['settingEnemiesMistsGriffin', 'Enemies', 'Mists bosses'],
        ['settingEnemiesWorldBossCrystal', 'Enemies', 'World bosses'],
        ['settingEnemiesWorldBossUndead', 'Enemies', 'World bosses'],
        ['settingUiEnemiesWorldBossesOpen', 'Enemies', 'World bosses'],
        ['settingEnemiesAvalonianDrones', 'Enemies', 'Other'],
        ['settingUiEnemiesClassicOpen', 'Enemies', 'Classic'],
        ['settingUiEnemiesDisplayOpen', 'Enemies', 'Display'],
        ['settingResourcesLivingRock', 'Resources', 'Rock > Living'],
        ['settingResourcesFishing', 'Resources', 'Other'],
        ['settingResourcesFishingShoal', 'Resources', 'Other'],
        ['settingResourcesFishingRareChance', 'Resources', 'Other'],
        ['settingUiResourcesOtherOpen', 'Resources', 'Other'],
        ['settingUiResourcesDisplayOpen', 'Resources', 'Display'],
        ['settingMistsWisps', 'Chests', 'Mists'],
        ['settingUiChestsRaritiesOpen', 'Chests', 'Chests'],
        ['settingChestsHiddenTreasures', 'Chests', 'Treasures'],
        ['settingChestsDragons', 'Chests', 'Treasures'],
        ['settingChestsCrates', 'Chests', 'Treasures'],
        ['settingChestsPowerCores', 'Chests', 'Treasures'],
        ['settingUiChestsTreasuresOpen', 'Chests', 'Treasures'],
        ['settingUiChestsMistsOpen', 'Chests', 'Mists'],
        ['settingDungeonsHellgate', 'Chests', 'Dungeons'],
        ['settingDungeonsLairSolo', 'Chests', 'Dungeons'],
        ['settingDungeonsLairGroup', 'Chests', 'Dungeons'],
        ['settingUiChestsDungeonsOpen', 'Chests', 'Dungeons'],
        ['settingDebugEnemiesTier', 'Settings', 'Debug > Enemies'],
        ['settingDebugPlayersIds', 'Settings', 'Debug > Players'],
        ['settingDebugPcapRecording', 'Settings', 'Debug > Network traffic'],
        ['settingLogLevel', 'Settings', 'Logging'],
        ['settingUiSettingsNetworkOpen', 'Settings', 'Network'],
        ['settingUiSettingsDangerZoneOpen', 'Settings', 'Danger Zone'],
        ['settingUiSidebarCollapsed', 'Layout', 'Sidebar'],
    ])('%s is on page %s, section %s', (key, page, section) => {
        expect(registryEntry(key)).toMatchObject({page, section});
    });

    test('@verified 2026-12-26: enemy filter keys are the 12 bools of Enemies Classic, Mists bosses, World bosses and Other', () => {
        const keys = SETTINGS
            .filter(entry => entry.page === 'Enemies' && ['Classic', 'Mists bosses', 'World bosses', 'Other'].includes(entry.section))
            .filter(entry => entry.type === 'bool' && entry.scope === 'setting' && entry.key !== 'settingEnemiesMinHealthFilter')
            .map(entry => entry.key)
            .sort();

        expect(keys).toEqual([
            'settingEnemiesAvalonianDrones',
            'settingEnemiesBoss',
            'settingEnemiesChampion',
            'settingEnemiesMiniBoss',
            'settingEnemiesMistsFairyDragon',
            'settingEnemiesMistsGriffin',
            'settingEnemiesMistsVeilWeaver',
            'settingEnemiesNormal',
            'settingEnemiesWorldBossCrystal',
            'settingEnemiesWorldBossKeeper',
            'settingEnemiesWorldBossMorgana',
            'settingEnemiesWorldBossUndead',
        ]);
    });
});
