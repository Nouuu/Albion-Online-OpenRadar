# Protocol18 Observed Codes

Event and operation codes seen in live captures, with their count. A count means the code was seen, not that the radar uses it.

*Last verified against code: 2026-12-27.*

**Provenance.** 14 captures recorded on 2026-11-01, 2026-11-15, 2026-12-04, 2026-12-05, 2026-12-25 and 2026-12-26, all after the 2026-10-12 game patch. They hold 263040 packets, 352931 events, 55519 operation requests and 1334 operation responses. The counts are summed over the captures. The game data in the repository was refreshed for game 1.32.040.346594 on 2026-11-15 and for 1.32.050.348616 on 2026-12-04, so the captures span at least these two versions.

**Columns.** The names come from `web/scripts/utils/EventCodes.js` and `web/scripts/utils/OperationCodes.js`. The Router column shows what `web/scripts/core/EventRouter.js` does with the code:

- `yes`: it reads the message.
- `ignored`: it has a case for the code, and the case does nothing.
- blank: it has no case for the code.

The router reads two codes that never appear in these captures: event 357 (`FishingFinished`) and request 477 (`MistsUseStaticEntrance`).

For the keys each event carries, see [PROTOCOL18_PARAM_LAYOUTS.md](./PROTOCOL18_PARAM_LAYOUTS.md).

## Event codes

| Code | Name | Count | Router |
|---:|---|---:|---|
| 1 | `Leave` | 31346 | yes |
| 2 | `JoinFinished` | 93 |  |
| 3 | `Move` | 263445 | yes |
| 6 | `HealthUpdate` | 937 | yes |
| 7 | `HealthUpdates` | 149 | yes |
| 8 | `EnergyUpdate` | 886 |  |
| 9 | `DamageShieldUpdate` | 28 |  |
| 11 | `ActiveSpellEffectsUpdate` | 9955 |  |
| 13 | `Attack` | 485 |  |
| 14 | `CastStart` | 706 |  |
| 16 | `CastCancel` | 18 |  |
| 17 | `CastTimeUpdate` | 50 |  |
| 18 | `CastFinished` | 803 |  |
| 19 | `CastSpell` | 3768 |  |
| 20 | `CastSpells` | 29 |  |
| 21 | `CastHit` | 1710 |  |
| 22 | `CastHits` | 286 |  |
| 24 | `ChannelingEnded` | 292 |  |
| 26 | `InventoryPutItem` | 63 | ignored |
| 27 | `InventoryDeleteItem` | 20 | ignored |
| 28 | `InventoryState` | 17 | ignored |
| 29 | `NewCharacter` | 1985 | yes |
| 30 | `NewEquipmentItem` | 1440 | ignored |
| 32 | `NewSimpleItem` | 1039 | ignored |
| 33 | `NewFurnitureItem` | 2 |  |
| 35 | `NewJournalItem` | 2 | ignored |
| 39 | `NewSimpleHarvestableObjectList` | 5122 | yes |
| 40 | `NewHarvestableObject` | 913 | yes |
| 44 | `NewSilverObject` | 27 |  |
| 45 | `NewBuilding` | 652 |  |
| 46 | `HarvestableChangeState` | 316 | yes |
| 47 | `MobChangeState` | 171 | yes |
| 49 | `CraftBuildingInfo` | 1 |  |
| 50 | `RepairBuildingInfo` | 2 |  |
| 51 | `MeldBuildingInfo` | 2 |  |
| 59 | `HarvestStart` | 142 | ignored |
| 60 | `HarvestCancel` | 2 | ignored |
| 61 | `HarvestFinished` | 122 | yes |
| 62 | `TakeSilver` | 35 |  |
| 64 | `ActionOnBuildingStart` | 77 |  |
| 66 | `ActionOnBuildingFinished` | 74 |  |
| 71 | `CraftItemFinished` | 16 |  |
| 74 | `ChatSay` | 9 |  |
| 77 | `PlayEmote` | 5 |  |
| 81 | `UpdateMoney` | 25 | ignored |
| 82 | `UpdateFame` | 108 | ignored |
| 83 | `UpdateLearningPoints` | 20 |  |
| 85 | `UpdateCurrency` | 75 |  |
| 87 | `UpdateStanding` | 3 |  |
| 88 | `Respawn` | 8 |  |
| 90 | `CharacterEquipmentChanged` | 876 | yes |
| 91 | `RegenerationHealthChanged` | 343 | yes |
| 92 | `RegenerationEnergyChanged` | 111 |  |
| 93 | `RegenerationMountHealthChanged` | 63 |  |
| 94 | `RegenerationCraftingChanged` | 2 |  |
| 95 | `RegenerationHealthEnergyComboChanged` | 680 | yes |
| 96 | `RegenerationPlayerComboChanged` | 504 | yes |
| 97 | `DurabilityChanged` | 34 |  |
| 98 | `NewLoot` | 65 |  |
| 99 | `AttachItemContainer` | 13 |  |
| 100 | `DetachItemContainer` | 13 |  |
| 103 | `GuildUpdate` | 20 |  |
| 104 | `GuildPlayerUpdated` | 101 |  |
| 109 | `NewMonolithObject` | 30 |  |
| 112 | `NewCastleObject` | 13 |  |
| 113 | `NewSpellEffectArea` | 355 |  |
| 115 | `NewChainSpell` | 11 |  |
| 116 | `UpdateChainSpell` | 1 |  |
| 123 | `NewMob` | 9145 | yes |
| 139 | `ClusterInfoUpdate` | 19 |  |
| 140 | `ForcedMovement` | 96 |  |
| 141 | `ForcedMovementCancel` | 1 |  |
| 142 | `CharacterStats` | 1 |  |
| 143 | `CharacterStatsKillHistory` | 1 |  |
| 144 | `CharacterStatsDeathHistory` | 1 |  |
| 145 | `CharacterStatsKnockDownHistory` | 1 |  |
| 146 | `CharacterStatsKnockedDownHistory` | 1 |  |
| 149 | `ItemKillHistoryDetails` | 1 |  |
| 150 | `FullAchievementInfo` | 93 |  |
| 151 | `FinishedAchievement` | 2 |  |
| 152 | `AchievementProgressInfo` | 292 |  |
| 153 | `FullAchievementProgressInfo` | 93 |  |
| 154 | `FullTrackedAchievementInfo` | 1 |  |
| 155 | `FullAutoLearnAchievementInfo` | 94 |  |
| 159 | `TimeSync` | 1035 |  |
| 161 | `ChangeMountSkin` | 1 |  |
| 162 | `GameEvent` | 15 |  |
| 164 | `Died` | 6 |  |
| 165 | `KnockedDown` | 8 |  |
| 166 | `Unconcious` | 1 |  |
| 182 | `MarketPlaceNotification` | 1 |  |
| 184 | `NewDuellingPost` | 14 |  |
| 185 | `DuelStarted` | 35 |  |
| 186 | `DuelEnded` | 14 |  |
| 189 | `DuelLeftArea` | 6 |  |
| 190 | `DuelReEnteredArea` | 4 |  |
| 191 | `NewRealEstate` | 23 |  |
| 200 | `FarmableObjectInfo` | 30 |  |
| 201 | `NewUnreadMails` | 186 |  |
| 202 | `MailOperationPossible` | 12 |  |
| 203 | `GuildLogoObjectUpdate` | 26 |  |
| 209 | `AccessStatus` | 545 |  |
| 210 | `Mounted` | 1951 | yes |
| 211 | `MountStart` | 230 |  |
| 212 | `MountCancel` | 9 |  |
| 213 | `NewTravelpoint` | 9 |  |
| 214 | `NewIslandAccessPoint` | 3 |  |
| 215 | `NewExit` | 112 |  |
| 217 | `UpdateChatSettings` | 93 |  |
| 220 | `LootEquipmentChanged` | 15 |  |
| 222 | `UpdateUnlockedAvatars` | 93 |  |
| 223 | `UpdateUnlockedAvatarRings` | 93 |  |
| 249 | `SpellCooldownUpdate` | 132 |  |
| 255 | `ExitEnterFinished` | 2 |  |
| 256 | `NewQuestGiverObject` | 1 |  |
| 257 | `FullQuestInfo` | 93 |  |
| 259 | `QuestGiverInfoForPlayer` | 8 |  |
| 266 | `RewardGranted` | 27 |  |
| 268 | `EnteringArenaStart` | 5 |  |
| 269 | `EnteringArenaCancel` | 3 |  |
| 270 | `EnteringArenaLockStart` | 12 |  |
| 271 | `EnteringArenaLockCancel` | 6 |  |
| 276 | `PlayerCounts` | 801 |  |
| 277 | `InCombatStateUpdate` | 368 |  |
| 278 | `OtherGrabbedLoot` | 41 |  |
| 284 | `LocalTreasuresUpdate` | 115 | yes |
| 285 | `LootChestSpawnpointsUpdate` | 1 |  |
| 294 | `FriendRequestInfos` | 24 |  |
| 295 | `FriendInfos` | 12 |  |
| 304 | `ReputationUpdate` | 7 |  |
| 308 | `UnrestrictedPvpZoneUpdate` | 20 |  |
| 310 | `ReputationImplicationUpdate` | 4 |  |
| 311 | `NewMountObject` | 355 |  |
| 312 | `MountHealthUpdate` | 208 |  |
| 313 | `MountCooldownUpdate` | 95 |  |
| 314 | `NewExpeditionAgent` | 6 |  |
| 322 | `NewPortalEntrance` | 1 |  |
| 323 | `NewPortalExit` | 3 |  |
| 324 | `NewRandomDungeonExit` | 311 | yes |
| 326 | `PlayerMovementRateUpdate` | 93 |  |
| 328 | `MinimapZergs` | 8 |  |
| 330 | `PaymentTransactions` | 20 |  |
| 349 | `GuildFullAccessTagsUpdated` | 12 |  |
| 351 | `GvgSeasonUpdate` | 12 |  |
| 354 | `FishingStart` | 533 |  |
| 358 | `FishingCancel` | 12 |  |
| 359 | `NewFloatObject` | 133 |  |
| 360 | `NewFishingZoneObject` | 1015 | yes |
| 361 | `FishingMiniGame` | 20 |  |
| 362 | `SteamAchievementCompleted` | 3 |  |
| 364 | `ChangeFlaggingFinished` | 6 | yes |
| 365 | `NewOutpostObject` | 49 |  |
| 366 | `OutpostUpdate` | 68 |  |
| 367 | `OutpostClaimed` | 1 |  |
| 368 | `OverChargeEnd` | 4 |  |
| 369 | `OverChargeStatus` | 93 |  |
| 376 | `PersonalSeasonPointsGained` | 104 |  |
| 383 | `NewLocationMarker` | 91 |  |
| 386 | `NewInformationProvider` | 4 |  |
| 387 | `NewDynamicGuildLogo` | 21 |  |
| 388 | `NewDecoration` | 4 |  |
| 392 | `NewLootChest` | 39 | yes |
| 393 | `UpdateLootChest` | 3 | yes |
| 396 | `NewShrine` | 26 |  |
| 403 | `MutePlayerUpdate` | 12 |  |
| 413 | `BankVaultInfo` | 3 |  |
| 414 | `RecoveryVaultPlayerInfo` | 3 |  |
| 416 | `UpdateWardrobe` | 3 |  |
| 419 | `NewHideoutObject` | 72 |  |
| 440 | `OpenWorldAttackConquerStatus` | 2 |  |
| 441 | `OpenWorldAttackStart` | 2 |  |
| 443 | `NewRandomResourceBlocker` | 12 |  |
| 444 | `NewHomeObject` | 7 |  |
| 447 | `MinimapPositionMarkers` | 439 |  |
| 457 | `ReplaceSpellSlotWithMultiSpell` | 77 |  |
| 462 | `ExitUsed` | 2 |  |
| 465 | `EstimatedMarketValueUpdate` | 2 |  |
| 468 | `FactionWarfareClusterState` | 18 |  |
| 474 | `BatchUseItemStart` | 26 |  |
| 475 | `BatchUseItemEnd` | 25 |  |
| 476 | `RedZonePlayerNotification` | 1 |  |
| 481 | `UpdateFactionBalanceFactors` | 12 |  |
| 486 | `NewPowerCrystalObject` | 19 | yes |
| 487 | `MinimapCrystalPositionMarker` | 340 |  |
| 489 | `PickupPowerCrystalStart` | 1 |  |
| 491 | `PickupPowerCrystalFinished` | 1 |  |
| 494 | `DoSimpleActionFinished` | 4 |  |
| 496 | `MightAndFavorReceivedEvent` | 75 |  |
| 499 | `StaticDungeonEntrancesDungeonEventStatusUpdates` | 37 |  |
| 503 | `FeatureSwitchInfo` | 93 |  |
| 518 | `FestivitiesUpdate` | 12 |  |
| 519 | `NewBannerObject` | 21 |  |
| 520 | `NewMistsImmediateReturnExit` | 20 |  |
| 521 | `MistsPlayerJoinedInfo` | 20 | yes |
| 523 | `NewMistsOpenWorldExit` | 4 |  |
| 524 | `NewTunnelExitTemp` | 4 |  |
| 525 | `NewMistsWispSpawn` | 409 |  |
| 526 | `MistsWispSpawnStateChange` | 1 |  |
| 527 | `NewMistsCityEntrance` | 1 |  |
| 531 | `MistsEntranceDataChanged` | 20 |  |
| 532 | `NewCagedObject` | 127 | yes |
| 533 | `CagedObjectStateUpdated` | 3 | yes |
| 537 | `NewMistsBorderExit` | 8 |  |
| 538 | `NewMistsDungeonExit` | 1 |  |
| 539 | `LocalQuestInfos` | 7 |  |
| 540 | `LocalQuestStarted` | 20 |  |
| 541 | `LocalQuestActive` | 6 |  |
| 542 | `LocalQuestInactive` | 30 |  |
| 543 | `LocalQuestProgressUpdate` | 9 |  |
| 544 | `NewUnrestrictedPvpZone` | 38 |  |
| 545 | `TemporaryFlaggingStatusUpdate` | 1 |  |
| 547 | `Transformation` | 1 |  |
| 548 | `TransformationEnd` | 1 |  |
| 550 | `RevealHiddenTimeStamps` | 12 |  |
| 558 | `NewHuntTrack` | 135 |  |
| 585 | `MonolithProtectedBuildingsDamageReductionUpdate` | 30 |  |
| 587 | `NewFortificationBuilding` | 126 |  |
| 588 | `NewCastleGateBuilding` | 24 |  |
| 600 | `JournalAchievementProgressUpdate` | 96 |  |
| 601 | `JournalClaimableRewardUpdate` | 5 |  |
| 603 | `LocalQuestAreaGone` | 1 |  |
| 604 | `DynamicTemplate` | 59 |  |
| 607 | `NewOutlandsTeleportationReturnPortal` | 1 |  |
| 614 | `NewSmugglerCrateDeliveryStation` | 11 |  |
| 621 | `NewKillTrophyFurnitureBuilding` | 1 |  |
| 641 | `FullJournalQuestInfo` | 93 |  |
| 649 | `PlayerJoinMapMarkerTimerStates` | 5 |  |
| 650 | `NewMapMarkerTimer` | 1 |  |
| 652 | `NewFactionFortressObject` | 3 |  |
| 662 | `NewFactionWarfarePortal` | 4 |  |
| 670 | `LeaveProtectionStateUpdate` | 104 |  |
| 694 | `NewDragonAreaEntrance` | 5 |  |

## Operation requests

| Code | Name | Count | Router |
|---:|---|---:|---|
| 22 | `Move` | 53590 | yes |
| 23 | `AttackStart` | 162 |  |
| 24 | `CastStart` | 127 |  |
| 25 | `CastCancel` | 1 |  |
| 30 | `InventoryMoveItem` | 22 |  |
| 36 | `InventoryReorder` | 9 |  |
| 39 | `InventoryMoveGivenItems` | 3 |  |
| 41 | `ChangeCluster` | 55 |  |
| 44 | `ReportClientError` | 7 |  |
| 45 | `RegisterToObject` | 19 |  |
| 46 | `UnRegisterFromObject` | 15 |  |
| 52 | `HarvestStart` | 92 |  |
| 53 | `HarvestCancel` | 24 |  |
| 54 | `TakeSilver` | 8 |  |
| 55 | `ActionOnBuildingStart` | 1 |  |
| 79 | `AuctionCreateOffer` | 10 |  |
| 81 | `AuctionGetOffers` | 70 |  |
| 82 | `AuctionGetRequests` | 34 |  |
| 83 | `AuctionBuyOffer` | 2 |  |
| 89 | `AuctionGetFinishedAuctions` | 9 |  |
| 90 | `AuctionGetFinishedAuctionsCount` | 9 |  |
| 94 | `AuctionGetMyOpenAuctions` | 2 |  |
| 95 | `AuctionGetItemAverageStats` | 29 |  |
| 96 | `AuctionGetItemAverageValue` | 66 |  |
| 98 | `ContainerOpen` | 7 |  |
| 99 | `ContainerClose` | 6 |  |
| 128 | `LogoutStart` | 3 |  |
| 141 | `SubscribeToCluster` | 3 | yes |
| 144 | `GetCharacterSteamAchievements` | 2 |  |
| 145 | `GetCharacterStats` | 1 |  |
| 197 | `GetClusterMapInfo` | 13 | yes |
| 199 | `Mount` | 174 |  |
| 200 | `MountCancel` | 1 |  |
| 201 | `BuyJourney` | 1 |  |
| 218 | `GetIslandInfos` | 2 |  |
| 237 | `ExitEnterStart` | 2 |  |
| 240 | `GoldMarketGetBuyOffer` | 4 |  |
| 254 | `UseShrine` | 1 |  |
| 270 | `EquipmentItemChangeSpell` | 11 |  |
| 294 | `UsePortalEntrance` | 1 |  |
| 296 | `QueryPortalBinding` | 1 |  |
| 298 | `ChangeUseFlag` | 1 |  |
| 299 | `ClientPerformanceStats` | 77 |  |
| 300 | `ExtendedHardwareStats` | 93 |  |
| 311 | `TrackAchievements` | 1 |  |
| 312 | `SetAchievementsAutoLearn` | 1 |  |
| 315 | `AuctionSellSpecificItemRequest` | 3 |  |
| 316 | `FishingStart` | 34 |  |
| 318 | `FishingCast` | 34 |  |
| 319 | `FishingCatch` | 28 |  |
| 320 | `FishingPull` | 174 |  |
| 321 | `FishingGiveLine` | 154 |  |
| 322 | `FishingFinish` | 20 |  |
| 323 | `FishingCancel` | 32 |  |
| 372 | `GetPersonalSeasonTrackerData` | 93 |  |
| 374 | `UseConsumableFromInventory` | 1 |  |
| 383 | `GetVanityUnlocks` | 6 |  |
| 385 | `GetMountSkins` | 1 |  |
| 386 | `SetMountSkin` | 1 |  |
| 417 | `RequestEstimatedMarketValue` | 2 |  |
| 426 | `LoadoutRead` | 6 |  |
| 427 | `LoadoutReadHeaders` | 20 |  |
| 431 | `LoadoutEquip` | 5 |  |
| 445 | `DoSimpleActionStart` | 5 |  |
| 446 | `DoSimpleActionCancel` | 2 |  |
| 458 | `AuctionGetLoadoutOffers` | 5 |  |
| 465 | `EventBasedPopupAddSeen` | 3 |  |
| 466 | `GetItemKillHistory` | 1 |  |
| 467 | `GetVanityConsumables` | 2 |  |
| 476 | `MistsUseImmediateReturnExit` | 1 |  |
| 492 | `DeathRecap` | 1 |  |
| 493 | `AuctionFetchFinishedAuctions` | 1 |  |
| 514 | `ClaimAlbionJournalReward` | 2 |  |
| 515 | `TrackAlbionJournalAchievements` | 93 |  |
| 523 | `AssetOverviewUnfreezeCache` | 1 |  |
| 524 | `AssetOverviewSearch` | 1 |  |
| 530 | `ArmoryItemUsageStatistics` | 5 |  |
| 554 | `ClientFrametimeSpike` | 10 |  |

## Operation responses

Code 0 is the Photon key exchange, the first response of a new server connection. It carries no Albion code. `web/scripts/utils/WebSocketEventQueue.js` reads it and holds the events back until the Join response.

| Code | Name | Count | Router |
|---:|---|---:|---|
| 0 | (Photon key exchange) | 93 |  |
| 2 | `Join` | 93 | yes |
| 22 | `Move` | 6 |  |
| 23 | `AttackStart` | 1 |  |
| 24 | `CastStart` | 1 |  |
| 41 | `ChangeCluster` | 94 | yes |
| 52 | `HarvestStart` | 92 |  |
| 53 | `HarvestCancel` | 14 |  |
| 79 | `AuctionCreateOffer` | 9 |  |
| 81 | `AuctionGetOffers` | 70 |  |
| 82 | `AuctionGetRequests` | 34 |  |
| 83 | `AuctionBuyOffer` | 2 |  |
| 89 | `AuctionGetFinishedAuctions` | 9 |  |
| 90 | `AuctionGetFinishedAuctionsCount` | 9 |  |
| 94 | `AuctionGetMyOpenAuctions` | 2 |  |
| 95 | `AuctionGetItemAverageStats` | 29 |  |
| 96 | `AuctionGetItemAverageValue` | 66 |  |
| 144 | `GetCharacterSteamAchievements` | 2 |  |
| 145 | `GetCharacterStats` | 1 |  |
| 197 | `GetClusterMapInfo` | 13 |  |
| 201 | `BuyJourney` | 1 |  |
| 218 | `GetIslandInfos` | 2 |  |
| 240 | `GoldMarketGetBuyOffer` | 4 |  |
| 254 | `UseShrine` | 1 |  |
| 294 | `UsePortalEntrance` | 1 |  |
| 296 | `QueryPortalBinding` | 1 |  |
| 315 | `AuctionSellSpecificItemRequest` | 3 |  |
| 316 | `FishingStart` | 34 |  |
| 318 | `FishingCast` | 34 |  |
| 319 | `FishingCatch` | 28 |  |
| 320 | `FishingPull` | 172 |  |
| 321 | `FishingGiveLine` | 153 |  |
| 322 | `FishingFinish` | 20 |  |
| 372 | `GetPersonalSeasonTrackerData` | 182 |  |
| 374 | `UseConsumableFromInventory` | 1 |  |
| 383 | `GetVanityUnlocks` | 6 |  |
| 385 | `GetMountSkins` | 1 |  |
| 386 | `SetMountSkin` | 1 |  |
| 426 | `LoadoutRead` | 6 |  |
| 427 | `LoadoutReadHeaders` | 20 |  |
| 431 | `LoadoutEquip` | 5 |  |
| 458 | `AuctionGetLoadoutOffers` | 5 |  |
| 467 | `GetVanityConsumables` | 2 |  |
| 476 | `MistsUseImmediateReturnExit` | 1 |  |
| 492 | `DeathRecap` | 1 |  |
| 493 | `AuctionFetchFinishedAuctions` | 1 |  |
| 514 | `ClaimAlbionJournalReward` | 2 |  |
| 524 | `AssetOverviewSearch` | 1 |  |
| 530 | `ArmoryItemUsageStatistics` | 5 |  |

## How to refresh

Run the census on each new capture, and write the result outside `docs/`. The output path is overwritten.

```
go run ./tools/photon-dump -in capture.pcap -inventory census.md
```

The tool prints codes and counts only. Sum the counts of the captures, then add the names from the two code files and the Router column from `EventRouter.js`. Use captures recorded after the last game patch that moved the codes.
