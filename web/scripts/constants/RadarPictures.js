// What the radar draws for each setting. Read by the handlers, the drawings and the legends of the settings pages.

export const EnemyType =
    {
        LivingHarvestable: 0,
        LivingSkinnable: 1,
        Enemy: 2,
        EnchantedEnemy: 4,
        MiniBoss: 5,
        Boss: 6,
        Drone: 7,
        MistBoss: 8,
        WorldBoss: 10,
        Treasure: 11,
    };

export const ENEMY_LOOKS = {
    [EnemyType.Enemy]: {setting: "settingEnemiesNormal", color: "#00FF00"},
    [EnemyType.EnchantedEnemy]: {setting: "settingEnemiesChampion", image: "rank_champion"},
    [EnemyType.MiniBoss]: {setting: "settingEnemiesMiniBoss", image: "rank_miniboss"},
    [EnemyType.Boss]: {setting: "settingEnemiesBoss", image: "rank_boss"},
    [EnemyType.Drone]: {setting: "settingEnemiesAvalonianDrones", image: "AVALONMINION6"},
};

export const MIST_BOSSES = [
    {match: '_MOB_MISTS_FAIRYDRAGON', icon: 'FAIRYDRAGON', setting: 'settingEnemiesMistsFairyDragon'},
    {match: '_MOB_MISTS_GRIFFIN', icon: 'GRIFFIN', setting: 'settingEnemiesMistsGriffin'},
    {match: '_MOB_MISTS_SPIDER', icon: 'VEILWEAVER', setting: 'settingEnemiesMistsVeilWeaver'},
];

export const CHEST_PICTURES = {
    green: "settingChestsGreen", blue: "settingChestsBlue", rare: "settingChestsPurple", legendary: "settingChestsYellow",
};

export const CAGE_PICTURES = {MOR: "cage_mor", UNDEAD: "cage_und", HERETICS: "cage_her"};

export const FACTIONS = [
    {id: 1, city: 'Martlock', crest: 'MARTLOCK', setting: 'settingAlertFactionMartlock'},
    {id: 2, city: 'Lymhurst', crest: 'LYMHURST', setting: 'settingAlertFactionLymhurst'},
    {id: 3, city: 'Bridgewatch', crest: 'BRIDGEWATCH', setting: 'settingAlertFactionBridgewatch'},
    {id: 4, city: 'Fort Sterling', crest: 'FORTSTERLING', setting: 'settingAlertFactionFortSterling'},
    {id: 5, city: 'Thetford', crest: 'THETFORD', setting: 'settingAlertFactionThetford'},
    {id: 6, city: 'Caerleon', crest: 'CAERLEON', setting: 'settingAlertFactionCaerleon'},
];

export const factionOf = flag => FACTIONS.find(({id}) => id === flag);

export const ENTRANCES = {
    solo: {setting: "settingDungeonsSolo", enchants: "settingDungeonsEnchant", picture: "dungeon_"},
    group: {setting: "settingDungeonsGroup", enchants: "settingDungeonsEnchant", picture: "group_"},
    corrupted: {setting: "settingDungeonsCorrupted", picture: "corrupt"},
    hellgate: {setting: "settingDungeonsHellgate", picture: "hellgate"},
    lairSolo: {setting: "settingDungeonsLairSolo", picture: "lair_solo"},
    lairGroup: {setting: "settingDungeonsLairGroup", picture: "lair_group"},
    abbey: {setting: "settingMistsKnightfallAbbey", picture: "mists_abbey"},
    mistsSolo: {setting: "settingMistsSolo", enchants: "settingMistsEnchant", picture: "mistportal_solo_"},
    mistsDuo: {setting: "settingMistsDuo", enchants: "settingMistsEnchant", picture: "mistportal_duo_"},
};

export const RESOURCE_COLORS = {Fiber: '#4CAF50', Hide: '#A1887F', Wood: '#8D6E63', Ore: '#42A5F5', Rock: '#9C27B0'};

export const COUNT_COLOR = "rgba(0,0,0,0.85)";

export const RARE_FISH_COLOR = "#D8A0FF";

export const REALMGATE_PICTURES = {
    '0360-HALL-01': 'realmgate_hall_thetford', '0301': 'realmgate_town_thetford',
    '1013-HALL-01': 'realmgate_hall_lymhurst', '1301': 'realmgate_town_lymhurst',
    '2010-HALL-01': 'realmgate_hall_bridgewatch', '2301': 'realmgate_town_bridgewatch',
    '3014-HALL-01': 'realmgate_hall_martlock', '3301': 'realmgate_town_martlock',
    '4007-HALL-01': 'realmgate_hall_fort_sterling', '4301': 'realmgate_town_fort_sterling',
};

export const EXIT_PICTURES = {ne: 'exit_ne', nw: 'exit_nw', se: 'exit_se', sw: 'exit_sw'};

export const SAFE_PORTAL_PICTURE = 'safe_portal';

export const JOURNEY_PICTURE = 'travel_planner';

export const PLAYER_ARROW = '/images/Resources/player_arrow.webp';

export const ROUTE_LINE = {color: '#4FB4FF', edgeColor: 'rgba(0,0,0,0.7)', width: 4.5, widthWithEdge: 7.5, attackedColor: '#FF3B30', attackedDashes: [7, 4]};

export const TRACE = {
    edgeColor: 'rgba(0,0,0,0.55)', radius: 1.8, radiusWithEdge: 2.6, space: 16,
    shown: 0.95, shownAtTheEnd: 0.7, darkColor: [48, 52, 62], darkenedAtTheEnd: 0.55,
};

export const TRACE_COLORS = {Pale: [232, 236, 242], Pink: [255, 91, 224], Violet: [166, 107, 255], Turquoise: [31, 224, 200]};

export const PVP_COLORS = {safe: '#3b9dff', yellow: '#ffd21f', red: '#ff3b30', black: '#05070d'};

// Meters under which each color applies
export const DISTANCE_COLORS = [[30, "rgba(0,200,0,0.85)"], [60, "rgba(255,200,0,0.85)"], [Infinity, "rgba(255,100,0,0.85)"]];
