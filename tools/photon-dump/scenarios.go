package main

import (
	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photon/operationcodes"
)

type MatchCriteria struct {
	Kind  string
	Code  int
	Where map[byte]func(v any) bool
}

type Scenario struct {
	Name        string
	Handler     string
	Match       MatchCriteria
	FollowUps   []MatchCriteria
	CorrelateBy byte
	Limit       int
}

var scenarios = []Scenario{
	{Name: "players/spawn", Handler: "players", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewCharacter}, Limit: 8},
	{Name: "players/equipment", Handler: "players", Match: MatchCriteria{Kind: "event", Code: eventcodes.CharacterEquipmentChanged}, Limit: 5},
	{Name: "players/faction-change", Handler: "players", Match: MatchCriteria{Kind: "event", Code: eventcodes.ChangeFlaggingFinished}, Limit: 3},
	{Name: "players/mounted", Handler: "players", Match: MatchCriteria{Kind: "event", Code: eventcodes.Mounted}, Limit: 3},

	{Name: "harvestables/batch-spawn", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewSimpleHarvestableObjectList}, Limit: 3},
	{Name: "harvestables/single-spawn", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject}, Limit: 25},
	{Name: "harvestables/state-update", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.HarvestableChangeState}, Limit: 10},
	{Name: "harvestables/finished", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.HarvestFinished}, Limit: 5},

	{Name: "harvestables/ore-dynamic-single", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intEq(28)}}},
	{Name: "harvestables/ore-dynamic-batch", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewSimpleHarvestableObjectList, Where: map[byte]func(any) bool{1: arrayContains(28)}}, Limit: 3},
	{Name: "harvestables/mob-critter", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intIn(23, 48), 6: notMinusOne}}, Limit: 7},
	{Name: "harvestables/mob-critter-48", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intEq(48), 6: notMinusOne}}},
	{Name: "harvestables/mob-leave", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{6: notMinusOne}}, FollowUps: []MatchCriteria{{Kind: "event", Code: eventcodes.Leave}}, CorrelateBy: 0, Limit: 5},
	{Name: "harvestables/batch-resend", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewSimpleHarvestableObjectList}, Limit: 23},
	{Name: "harvestables/count-variants", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewSimpleHarvestableObjectList, Where: map[byte]func(any) bool{1: arrayContains(2), 2: arrayContains(1)}}, Limit: 2},
	{Name: "harvestables/positions", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intIn(5, 20, 22)}}, Limit: 13},
	{Name: "harvestables/positions-29", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intEq(29)}}},
	{Name: "harvestables/empty-regrow", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{6: intEq(-1), 10: intEq(0)}}, FollowUps: []MatchCriteria{{Kind: "event", Code: eventcodes.HarvestableChangeState, Where: map[byte]func(any) bool{1: positive}}}, CorrelateBy: 0, Limit: 4},
	{Name: "harvestables/depleted", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{0: intEq(3798)}}, FollowUps: []MatchCriteria{{Kind: "event", Code: eventcodes.HarvestableChangeState, Where: map[byte]func(any) bool{1: intEq(0)}}}, CorrelateBy: 0, Limit: 1},
	{Name: "harvestables/fiber-critter", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intEq(16), 6: notMinusOne, 10: positive}}, Limit: 1},
	{Name: "harvestables/treasure", Handler: "harvestables", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewHarvestableObject, Where: map[byte]func(any) bool{5: intIn(6, 13, 19, 26, 32), 6: intEq(-1)}}, Limit: 3},

	{Name: "mobs/spawn", Handler: "mobs", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewMob}, Limit: 20},
	{Name: "mobs/change-state", Handler: "mobs", Match: MatchCriteria{Kind: "event", Code: eventcodes.MobChangeState}, Limit: 5},
	{Name: "mobs/world-boss", Handler: "mobs", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewMob, Where: map[byte]func(any) bool{1: intIn(380, 383, 384, 387)}}, Limit: 6},
	{Name: "mobs/hidden-treasure", Handler: "mobs", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewMob, Where: map[byte]func(any) bool{1: intIn(828, 829, 834, 836, 837)}}, Limit: 4},
	{Name: "mobs/power-core", Handler: "mobs", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewMob, Where: map[byte]func(any) bool{1: intIn(155)}}, Limit: 1},

	{Name: "chests/spawn", Handler: "chests", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewLootChest}, Limit: 8},
	{Name: "chests/update", Handler: "chests", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewLootChest, Where: map[byte]func(any) bool{0: intIn(2707, 211870)}}, FollowUps: []MatchCriteria{{Kind: "event", Code: eventcodes.UpdateLootChest, Where: map[byte]func(any) bool{1: intIn(6, 8)}}}, CorrelateBy: 0, Limit: 3},
	{Name: "fishing/spawn", Handler: "fishing", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewFishingZoneObject}, Limit: 5},
	{Name: "fishing/finished", Handler: "fishing", Match: MatchCriteria{Kind: "event", Code: eventcodes.FishingFinished}, Limit: 2},
	{Name: "fishing/kinds", Handler: "fishing", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewFishingZoneObject, Where: map[byte]func(any) bool{0: intIn(46, 48, 396, 1323, 1904), 4: strContains("FishingNode")}}, Limit: 6},
	{Name: "fishing/cast", Handler: "fishing", Match: MatchCriteria{Kind: "request", Code: operationcodes.FishingCast}, Limit: 1},
	{Name: "fishing/float", Handler: "fishing", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewFloatObject, Where: map[byte]func(any) bool{0: intEq(212612)}}, FollowUps: []MatchCriteria{{Kind: "event", Code: eventcodes.NewFloatObject}, {Kind: "event", Code: eventcodes.Leave}}, CorrelateBy: 0, Limit: 1},
	{Name: "fishing/mini-game", Handler: "fishing", Match: MatchCriteria{Kind: "event", Code: eventcodes.FishingMiniGame}, Limit: 1},
	{Name: "dungeons/spawn", Handler: "dungeons", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewRandomDungeonExit}, Limit: 10},
	{Name: "dungeons/lair", Handler: "dungeons", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewRandomDungeonExit, Where: map[byte]func(any) bool{3: strContains("_BOSSROOM_")}}, Limit: 4},
	{Name: "wispcage/spawn", Handler: "wispcage", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewCagedObject}, Limit: 3},
	{Name: "wispcage/undead", Handler: "wispcage", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewCagedObject, Where: map[byte]func(any) bool{4: strContains("CAGE_WISP_UNDEAD"), 5: intEq(1)}}, Limit: 1},
	{Name: "wispcage/heretics", Handler: "wispcage", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewCagedObject, Where: map[byte]func(any) bool{4: strContains("CAGE_WISP_HERETICS"), 5: intEq(1)}}, Limit: 1},
	{Name: "wispcage/opened", Handler: "wispcage", Match: MatchCriteria{Kind: "event", Code: eventcodes.CagedObjectStateUpdated}, Limit: 2},

	{Name: "treasures/zone-list", Handler: "treasures", Match: MatchCriteria{Kind: "event", Code: eventcodes.LocalTreasuresUpdate}, Limit: 20},
	{Name: "treasures/listed-chest", Handler: "treasures", Match: MatchCriteria{Kind: "event", Code: eventcodes.LocalTreasuresUpdate, Where: map[byte]func(any) bool{2: arrayContains(111)}}, Limit: 1},
	{Name: "treasures/unlock-times", Handler: "treasures", Match: MatchCriteria{Kind: "event", Code: eventcodes.LocalTreasuresUpdate, Where: map[byte]func(any) bool{2: arrayContains(104)}}, Limit: 1},
	{Name: "treasures/turbulent-mist", Handler: "treasures", Match: MatchCriteria{Kind: "event", Code: eventcodes.LocalTreasuresUpdate, Where: map[byte]func(any) bool{2: arrayContains(270)}}, Limit: 1},
	{Name: "treasures/released-object", Handler: "treasures", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewPowerCrystalObject}, Limit: 2},

	{Name: "router/join-finished", Handler: "router", Match: MatchCriteria{Kind: "response", Code: operationcodes.Join}, Limit: 2},
	{Name: "router/change-cluster", Handler: "router", Match: MatchCriteria{Kind: "response", Code: operationcodes.ChangeCluster}, Limit: 4},
	{Name: "router/enter-island", Handler: "router", Match: MatchCriteria{Kind: "response", Code: operationcodes.ChangeCluster, Where: map[byte]func(any) bool{1: strContains("ISLAND-")}}, Limit: 1},
	{Name: "router/move-request", Handler: "router", Match: MatchCriteria{Kind: "request", Code: operationcodes.Move}, Limit: 5},

	{Name: "mists/player-joined-info", Handler: "mists", Match: MatchCriteria{Kind: "event", Code: eventcodes.MistsPlayerJoinedInfo}, Limit: 5},
	{Name: "mists/wisp-spawn", Handler: "mists", Match: MatchCriteria{Kind: "event", Code: eventcodes.NewMistsWispSpawn}, Limit: 5},
}
