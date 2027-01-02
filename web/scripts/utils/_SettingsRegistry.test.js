// synthetic: registry shape checked against the settings table.
import {describe, test, expect} from 'vitest';
import {SETTINGS, registryEntry, registryDefault, MIGRATION_ROWS} from './SettingsRegistry.js';
import {ALERT_SOUNDS, DEFAULT_SOUND} from './AlertSoundCatalog.js';

const KEY_PATTERN = /^setting(Radar|Players|Alert|Ignore|Enemies|Resources|Chests|Mists|Dungeons|Log|Debug|Ui)[A-Z][A-Za-z0-9]*$/;

const TABLE = [
    ['settingRadarZoom', 'settingRadarZoom', 'keep'],
    ['settingCanvasSize', 'settingRadarSize', 'rename'],
    ['settingIconSize', 'settingRadarIconSize', 'rename'],
    ['settingShowMap', 'settingRadarMapBackground', 'fix'],
    ['settingResourceCount', 'settingRadarResourceCount', 'rename'],
    ['settingResourceDistance', 'settingRadarResourceDistance', 'rename'],
    ['settingResourceColorBadges', 'settingRadarResourceTierBadges', 'rename'],
    ['settingShowPlayers', 'settingPlayersDetect', 'product'],
    ['settingItems', 'settingPlayersShowEquipment', 'product'],
    ['settingShowSpells', 'settingPlayersShowSpells', 'rename'],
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
    ['ignoreList', 'settingIgnoreList', 'rename'],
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
    ['settingAvaloneDrones', 'settingEnemiesAvalonianDrones', 'rename'],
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
    ['settingLivingResourcesHealthBar', 'settingResourcesShowHealthBars', 'rename'],
    ['settingLivingResourcesID', 'settingDebugResourcesTypeId', 'rename'],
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
    ['logLevel', 'settingLogLevel', 'rename'],
    ['categorySystem', 'settingLogCategorySystem', 'rename'],
    ['categoryNetwork', 'settingLogCategoryNetwork', 'rename'],
    ['categoryMap', 'settingLogCategoryMap', 'rename'],
    ['categoryPlayers', 'settingLogCategoryPlayers', 'rename'],
    ['categoryMobs', 'settingLogCategoryMobs', 'rename'],
    ['categoryHarvestables', 'settingLogCategoryResources', 'rename'],
    ['categoryDungeons', 'settingLogCategoryDungeons', 'rename'],
    ['categoryFishing', 'settingLogCategoryFishing', 'rename'],
    ['settingLogToConsole', 'settingLogToConsole', 'keep'],
    ['settingLogToServer', 'settingLogToServer', 'keep'],
    ['settingServerLogsEnabled', null, 'backend'],
    ['settingPcapRecording', null, 'backend'],
    ['settingWsCoalescing', 'settingDebugWsCoalescing', 'rename'],
    ['collapse-classic', 'settingUiEnemiesClassicOpen', 'rename'],
    ['collapse-settings-logging', 'settingUiSettingsLoggingOpen', 'rename'],
    ['collapse-settings-debug', 'settingUiSettingsDebugOpen', 'rename'],
    ['collapse-settings-network', 'settingUiSettingsNetworkOpen', 'rename'],
    ['sidebarCollapsed', 'settingUiSidebarCollapsed', 'rename'],
    ['settingResourceClusters', null, 'remove'],
    ['settingRadarResourceClusters', null, 'remove'],
    ['settingClusterRadius', null, 'remove'],
    ['settingRadarClusterRadius', null, 'remove'],
    ['settingClusterMinSize', null, 'remove'],
    ['settingRadarClusterMinSize', null, 'remove'],
    ['settingAllEnemies', null, 'remove'],
    ['settingShowEventEnemies', null, 'remove'],
    ['settingEnemiesEvent', null, 'remove'],
    ['livingResourcesID', null, 'remove'],
    ['categoryRendering', null, 'remove'],
    ['settingWsThrottling', null, 'remove'],
    ['settingUiPlayersLimitsOpen', null, 'remove'],
    ['settingUiIgnoreListAddNameOpen', null, 'remove'],
    ['settingUiIgnoreListIgnoredNamesOpen', null, 'remove'],
    ['collapse-mists', null, 'remove'],
    ['settingUiEnemiesMistsOpen', null, 'remove'],
    ['collapse-other', null, 'remove'],
    ['settingUiEnemiesOtherOpen', null, 'remove'],
    ['collapse-debug', null, 'remove'],
    ['settingUiResourcesDisplayOpen', null, 'remove'],
    ['settingResourcesFishingRareChance', null, 'remove'],
    ['settingFishing', null, 'remove'],
    ['settingResourcesFishing', null, 'remove'],
    ['collapse-fiber', null, 'remove'],
    ['settingUiResourcesFiberOpen', null, 'remove'],
    ['collapse-hide', null, 'remove'],
    ['settingUiResourcesHideOpen', null, 'remove'],
    ['collapse-wood', null, 'remove'],
    ['settingUiResourcesWoodOpen', null, 'remove'],
    ['collapse-ore', null, 'remove'],
    ['settingUiResourcesOreOpen', null, 'remove'],
    ['collapse-rock', null, 'remove'],
    ['settingUiResourcesRockOpen', null, 'remove'],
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

    test('@verified 2026-12-26: MIGRATION_ROWS maps every former name to its setting, then lists the removed ones', () => {
        expect(MIGRATION_ROWS.filter(row => row.legacyKey)).toEqual(TABLE.map(([legacyKey, key, migration]) => ({legacyKey, key, migration})));
    });

    test('removed rows have no registry entry', () => {
        expect(MIGRATION_ROWS.filter(row => row.migration === 'remove' && registryEntry(row.legacyKey))).toEqual([]);
    });

    test('@verified 2026-12-26: a registry entry says nothing of its former name, which only the migration needs', () => {
        expect(Object.keys(registryEntry('settingPlayersHostile'))).toEqual(['key', 'type', 'default', 'label', 'tooltip', 'scope', 'filter']);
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
            settingAlertFactionMartlock: true, settingAlertFactionLymhurst: true, settingAlertFactionBridgewatch: true,
            settingAlertFactionFortSterling: true, settingAlertFactionThetford: true, settingAlertFactionCaerleon: true,
            settingAlertFactionSoundFile: 'player.wav', settingAlertFactionSoundVolume: 1,
            settingResourcesFishingBiteSound: false, settingResourcesFishingBiteSoundFile: 'pop.wav', settingResourcesFishingBiteSoundVolume: 1,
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
            settingResourcesShowHealthBars: false,
            settingResourcesFishingSingle: true, settingResourcesFishingShoal: true, settingResourcesFishingChest: true,
            settingResourcesFishingShark: true, settingResourcesFishingOdds: true, settingResourcesFishingBiteWaves: true,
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
            settingUiPlayersTypesOpen: true,
            settingUiChestsRaritiesOpen: true, settingUiChestsTreasuresOpen: true, settingUiChestsMistsOpen: true, settingUiChestsDungeonsOpen: true,
            settingUiEnemiesClassicOpen: true, settingUiEnemiesWorldBossesOpen: true,
            settingUiEnemiesDisplayOpen: true,
            settingUiResourcesTab: 'Fiber', settingUiResourcesOtherOpen: true,
            settingUiResourcesPoolsOpen: true, settingUiResourcesMinigameOpen: true,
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
            settingResourcesFishingBiteSoundVolume: [0, 1, 0.05],
            settingAlertSoundCooldown: [0, 3000, 100],
            settingAlertFactionSoundVolume: [0, 1, 0.05],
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
            settingAlertFactionSoundVolume: '%',
            settingResourcesFishingBiteSoundVolume: '%',
            settingAlertSoundCooldown: ' ms',
        };
        for (const [key, unit] of Object.entries(units)) {
            expect(registryEntry(key).unit, key).toBe(unit);
        }
        expect(registryEntry('settingPlayersMaxDisplayed').unit).toBeUndefined();
    });

    test('enum entries list their allowed values and hold their default', () => {
        for (const entry of SETTINGS.filter(e => e.type === 'enum')) {
            expect(entry.values, entry.key).toContain(entry.default);
        }
    });

    test('@verified 2026-12-26: the log level says what each level keeps', () => {
        expect(registryEntry('settingLogLevel').options).toEqual([['OFF', 'OFF - No logs'], ['ERROR', 'ERROR - Errors only'],
            ['WARN', 'WARN - Warnings & Errors'], ['INFO', 'INFO - Info, Warnings & Errors'], ['DEBUG', 'DEBUG - Everything']]);
    });

    test('enum values are strings, so reads compare the stored text as is', () => {
        for (const entry of SETTINGS.filter(e => e.type === 'enum')) {
            expect(entry.values.every(v => typeof v === 'string'), entry.key).toBe(true);
        }
    });

    test.each([['settingAlertSoundFile', DEFAULT_SOUND], ['settingResourcesFishingBiteSoundFile', 'pop.wav']])('%s takes its values from the catalog, %s by default', (key, sound) => {
        const entry = registryEntry(key);
        expect(entry.default).toBe(sound);
        expect(entry.values).toEqual(ALERT_SOUNDS.map(s => s.file));
        expect(entry.options).toEqual(ALERT_SOUNDS.map(({file, label}) => [file, label]));
    });

    test('the faction sound entry takes its default and values from the catalog', () => {
        const entry = registryEntry('settingAlertFactionSoundFile');
        expect(entry.default).toBe(DEFAULT_SOUND);
        expect(entry.values).toEqual(ALERT_SOUNDS.map(s => s.file));
        expect(entry.options).toEqual(ALERT_SOUNDS.map(({file, label}) => [file, label]));
    });

    test('per-faction alarm keys follow the faction city ids', () => {
        const expected = [
            ['Martlock', 'settingAlertFactionMartlock'],
            ['Lymhurst', 'settingAlertFactionLymhurst'],
            ['Bridgewatch', 'settingAlertFactionBridgewatch'],
            ['Fort Sterling', 'settingAlertFactionFortSterling'],
            ['Thetford', 'settingAlertFactionThetford'],
            ['Caerleon', 'settingAlertFactionCaerleon'],
        ];
        for (const [, key] of expected) {
            expect(registryEntry(key)?.type).toBe('bool');
            expect(registryEntry(key)?.default).toBe(true);
        }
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
            ...['Martlock', 'Lymhurst', 'Bridgewatch', 'FortSterling', 'Thetford', 'Caerleon'].map(city => `settingAlertFaction${city}`),
            ...['Normal', 'Champion', 'MiniBoss', 'Boss', 'AvalonianDrones', 'MistsFairyDragon', 'MistsVeilWeaver', 'MistsGriffin',
                'WorldBossCrystal', 'WorldBossKeeper', 'WorldBossMorgana', 'WorldBossUndead'].map(name => `settingEnemies${name}`),
            ...['Green', 'Blue', 'Purple', 'Yellow', 'HiddenTreasures', 'Dragons', 'Crates', 'PowerCores'].map(name => `settingChests${name}`),
            ...['Solo', 'Group', 'Corrupted', 'Hellgate', 'LairSolo', 'LairGroup', ...levels.map(e => `Enchant${e}`)].map(name => `settingDungeons${name}`),
            ...['Solo', 'Duo', 'Wisps', 'WispCages', 'KnightfallAbbey', ...levels.map(e => `Enchant${e}`)].map(name => `settingMists${name}`),
            ...['Single', 'Shoal', 'Chest', 'Shark'].map(name => `settingResourcesFishing${name}`),
            ...['System', 'Network', 'Map', 'Players', 'Mobs', 'Resources', 'Dungeons', 'Fishing'].map(name => `settingLogCategory${name}`),
        ];
        expect(SETTINGS.filter(entry => entry.filter).map(entry => entry.key).sort()).toEqual(expected.sort());
        expect(expected).toHaveLength(62);
    });
});
