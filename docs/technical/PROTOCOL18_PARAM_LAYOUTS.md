# Protocol18 Event Parameter Layouts

Which keys the radar reads in each event, request and response it routes. Use it when a game patch breaks a detection, or before adding a handler.

*Last verified against code: 2027-01-01.* Key numbers and types were also compared with the captures listed in [PROTOCOL18_OBSERVED_CODES.md](./PROTOCOL18_OBSERVED_CODES.md), recorded after the 2026-10-12 patch. A row says so when its event is not in them.

## Convention

- **Dispatch byte** (`EventData.Code`): the 1-byte selector on the wire. Two values appear: `3` for Move and `1` for every other event.
- **Real code** (`params[252]`, `int16`): the Albion event id. Move carries no `params[252]`, so `PostProcessEvent` fills it with the dispatch byte. `EventRouter.onEvent` switches on `params[252]`, and the backend log in `cmd/radar/main.go` (`onPhotonEvent`) uses it too.
- **Operations**: the wire byte is `1` and the real code is `params[253]`. The one exception is the Photon key exchange, a response with wire byte `0` and no `params[253]`.
- **Missing keys**: some keys are left out when the value is 0, false or empty. The tables say when a handler relies on it.
- **Whole number arrays**: the same key can arrive as bytes, `[]int16`, `[]int32` or `[]int64` from one message to the next. A byte array reaches the browser as `{"type": "Buffer", "data": [...]}`, so handlers read `value["data"] ?? value`.
- **Times**: ticks of 100 ns. `ticksToMs` in `web/scripts/handlers/TreasuresHandler.js` converts them.

In the tables, `[n]` is `params[n]`, "X/Y" is a `[]float32` of length 2, and an id is an `int64`.

## Dispatch byte 3: Move

```
params[  0] int64       entity id
params[  1] ByteArray   18 to 34 bytes, the length follows the flags in the first byte
params[  4] float32     posX, added by PostProcessEvent (offset 9 of params[1], little endian)
params[  5] float32     posY, added by PostProcessEvent (offset 13 of params[1], little endian)
params[252] byte(3)     added by PostProcessEvent
```

- 9 blobs out of 10 are 30 bytes long.
- Mobs: the two floats are plain, whatever the length.
- Players: the same bytes are encrypted and give meaningless numbers. See [PLAYER_POSITIONS_MITM.md](./PLAYER_POSITIONS_MITM.md). The router passes positions to `MobsHandler` only.
- `PostProcessEvent` skips a blob under 17 bytes. It also skips a pair where one float is NaN or infinite, because JSON cannot carry it. `[4]` and `[5]` are then absent (423 of 263445 Move events).

## Dispatch byte 1: routed events

| Code | Event | Keys the radar reads |
|---:|---|---|
| 1 | `Leave` | `[0]` id. Every handler drops it |
| 6 | `HealthUpdate` | `[0]` id, `[2]` float32 change (negative for damage), `[3]` float32 health after the change, left out at 0, `[6]` id of the object that caused it (logged only) |
| 7 | `HealthUpdates` | several changes for one object: `[0]` id, then arrays that share one index, `[1]` times, `[2]` changes, `[3]` healths, `[6]` causing ids. The last health is the one that remains |
| 29 | `NewCharacter` | `[0]` id, `[1]` name, `[8]` guild, `[22]` float32 health, `[23]` float32 max health, `[40]` 10 item ids (main hand, off hand, head, armor, shoes, bag, cape, mount, potion, food, 0 for an empty slot), `[43]` 14 spell ids, `[51]` alliance, `[53]` flag (0 passive, 1 to 6 faction, 255 hostile) |
| 39 | `NewSimpleHarvestableObjectList` | arrays that share one index: `[0]` ids, `[1]` positions in the data file, `[2]` tiers, `[3]` `[]float32` flat X/Y pairs, `[4]` charge levels. See [HARVEST_EVENTS.md](./HARVEST_EVENTS.md) |
| 40 | `NewHarvestableObject` | `[0]` id, `[5]` position in the data file, `[6]` mob type id (-1 for a static node), `[7]` tier, `[8]` X/Y, `[10]` charge level, `[11]` enchant |
| 46 | `HarvestableChangeState` | `[0]` id, `[1]` charge level, `[2]` enchant |
| 47 | `MobChangeState` | `[0]` id, `[1]` enchant |
| 61 | `HarvestFinished` | `[3]` node id (logged only) |
| 90 | `CharacterEquipmentChanged` | `[0]` id, `[2]` 10 item ids, same order as `NewCharacter` `[40]` |
| 91 | `RegenerationHealthChanged` | `[0]` id, `[2]` float32 health, left out at 0, `[3]` float32 max health |
| 95 | `RegenerationHealthEnergyComboChanged` | on mobs: same keys as 91, the other keys are not read |
| 96 | `RegenerationPlayerComboChanged` | on players: same keys as 91, the other keys are not read |
| 123 | `NewMob` | `[0]` id, `[1]` type id, `[2]` flag, `[7]` X/Y, `[13]` float32 health, left out at 0, `[14]` float32 max health, `[33]` `MISTS_*` tag on Mists portal wisps only, its last word is the PvP type of the Mist the wisp leads to, and inside a Mist of that one too, `[34]` enchant |
| 210 | `Mounted` | `[0]` id, `[2]` item id of the mount, left out when the player gets off |
| 284 | `LocalTreasuresUpdate` | see [Zone treasure list](#zone-treasure-list-284) |
| 324 | `NewRandomDungeonExit` | `[0]` id, `[1]` X/Y, `[3]` name, `[9]` enchant. On Mists entrances only: `[16]` `MISTS_*` tag, read when `[3]` is empty, and `[19]` closing time |
| 357 | `FishingFinished` | `[0]` spot id. Not in the captures |
| 359 | `NewFloatObject` | a float in the water, sent again at each change: `[0]` id, `[1]` X/Y, `[4]` state |
| 360 | `NewFishingZoneObject` | `[0]` id, `[1]` X/Y, `[2]` fish count the radar draws (it hides the spot at 0), `[3]` the rest of the spot (logged only), `[4]` model name. An empty `[4]` is skipped |
| 361 | `FishingMiniGame` | the fight starts, sent for the local player only: `[3]` and `[5]` float32, which together tell the family of the fish |
| 364 | `ChangeFlaggingFinished` | `[0]` id, `[1]` new flag, same values as `NewCharacter` `[53]` |
| 392 | `NewLootChest` | `[0]` id, `[1]` X/Y, `[3]` name, `[4]` name used instead when `[3]` contains "mist", `[5]` state, `[20]` guid string that links a treasure chest to the zone treasure list, left out on other chests, `[21]` rarity, `[23]` second state |
| 393 | `UpdateLootChest` | `[0]` id, `[1]` state, `[13]` rarity, left out at 0, `[16]` second state |
| 486 | `NewPowerCrystalObject` | an object on the ground: `[0]` id, `[1]` X/Y, `[3]` kind (1 and 2 power core, 4 and 5 Mists wisp, 8 smuggler crate), `[4]` rarity, `[9]` true once picked up. A Leave follows 5 seconds after the pickup |
| 521 | `MistsPlayerJoinedInfo` | `[2]` place the immediate return exit leads to, `[3]` true when that place is a Mists instance, left out otherwise, `[4]` world zone the border exits lead to, read as the origin of a Mist or a Knightfall Abbey when the radar did not see it, or when its PvP type is unknown, `[5]` closing time of the current instance. See [MISTS_DETECTION.md](./MISTS_DETECTION.md) |
| 525 | `NewMistsWispSpawn` | a place where a wisp can appear: `[0]` id, `[1]` X/Y, `[2]` angle, 90, 180, 270 or left out. It gives the plan of the Mist, see [MISTS_DETECTION.md](./MISTS_DETECTION.md) |
| 532 | `NewCagedObject` | `[0]` id, `[2]` X/Y, `[4]` cage name, `[5]` state (0 protected, 1 closed, 2 open) |
| 533 | `CagedObjectStateUpdated` | `[0]` id. The router drops the cage without reading the state in `[1]`, always 2 in the captures |
| 537 | `NewMistsBorderExit` | `[0]` id, `[1]` X/Y. Read like 525 |

The router also has empty cases for 26, 27, 28, 30, 32, 35, 59, 60, 81 and 82 (inventory, items, fame, silver, harvest start and cancel). It reads nothing from them.

### Values

- **Chest state** (`NewLootChest` `[5]` and `[23]`, `UpdateLootChest` `[1]` and `[16]`): 0 to 5 locked, 6 unlocked, 7 open, 8 empty. The radar hides a chest whose second state is 8.
- **Chest rarity** (`NewLootChest` `[21]`, `UpdateLootChest` `[13]`): -1 none yet, 0 standard, 1 uncommon, 2 rare, 3 legendary.
- **Fishing spot** (`NewFishingZoneObject` `[4]`): `FishingNodeFish`, `FishingNodeSwarm`, `FishingNodeOceanSwarm` or `FishingNodeChest` in the captures. `[2]` plus `[3]` is 5 on a swarm and 1 on a lone fish or a chest.
- **Float state** (`NewFloatObject` `[4]`): 1 waits, 2 a fish bites, 3 hooked, 4 caught, 5 escaped. A bite nobody answers goes back to 1 after 3 seconds, and another fish can bite on the same cast. A Leave follows every ending.
- **Fishing spot count** (`NewFishingZoneObject` `[2]`): it goes down at the hook, and back up when the fish is lost or the catch is cancelled.
- **Family of the fish** (`FishingMiniGame` `[3]` and `[5]`), against the fish received in 239 catches, without an exception:

| `[3]` | `[5]` | Fish |
|---:|---:|---|
| 1 | 3.5 | common T1 or T2 |
| 2 | 4 | common T3 or T4 |
| 1.2 | 30 | common T5 or T6 |
| 1.5 | 3 | rare T3 |
| 1.1 | 35 | rare T5 |
| 0.75 | 60 | a fishing chest |

The common and rare fish of T7 and T8, and sharks, are not in the captures.

### Keys that are easy to misread

- `NewMob` `[2]` is a flag with the values of `NewCharacter` `[53]`. It is 255 on 9009 of the 9145 mobs seen. The Route goes around the mobs at 255 only, so not around the guards of a city.
- `NewMob` `[19]` is not a rarity. `MobsHandler` keeps it under that name, and nothing draws it.
- `NewMob` `[31]` is a name on a few creatures, such as `MOB_CRYSTALSPIDER_T8` or `MISTS_BLACK_HIDEMOB_MISTS_T7`. It is never a portal tag, even with a `MISTS_` prefix.
- `Mounted` `[10]` does not tell whether the player is mounted. It is -1 or left out when the player gets on, and a heading or -1 when the player gets off. Only `[2]` tells.
- `NewRandomDungeonExit` `[4]` names a zone template on random dungeons (`RD_YELLOW`, `RD_DUNGEON_BLACK_2`). `[12]` is true on corrupted dungeons only. Neither is read.

Mobs and living resources do not arrive on code 40. They arrive on `NewMob`. See [HARVEST_EVENTS.md](./HARVEST_EVENTS.md).

## Zone treasure list (284)

The server sends the list right after the Join response and again when it changes. Each message replaces the previous one, and an entry that is missing is gone. The arrays share one index.

| Key | Content |
|---|---|
| `[1]` | guids, 16 bytes each, in one byte array |
| `[2]` | type, a row of `web/ao-bin-dumps/treasures.min.json` |
| `[3]` | enchant of deposits and animals |
| `[4]` | object ids |
| `[5]` | `[]float32` flat X/Y pairs |
| `[6]` | start time |
| `[7]` | unlock time, 0 on types that have none |
| `[8]` | group names, not read |

**Finding the object.** The ids are the ones the object carries once near the player (`NewMob`, `NewHarvestableObject`). A chest is the exception: it is found by its guid, `[20]` of `NewLootChest`. The first three groups of the guid are little endian in the list.

**Types.** Rows 0 and 1 are fixed. Then comes every treasure at its first reference in the `GameobjectDistribution` of `treasuredistribution.xml`, then the ones never referenced. The rows move with game updates, so refresh the file with `make update-ao-data`.

**Times.**

- A chest or a crate pile opens at `[6]`.
- A power core, turbulent Mists or a locked .4 deposit (`u` in its row) opens at `[7]`. An animal carries a `[7]` too, which is not an opening.
- A dragon portal opens at `[6]` plus the `l` seconds of its row and closes `s` seconds later. It stays in the list for a few minutes after that (up to 278 seconds in the captures).

## Requests and responses

| Kind | Code | Name | Keys the radar reads |
|---|---:|---|---|
| request | 22 | `Move` | `[0]` server time, `[1]` X/Y of the local player, `[2]` the way it faces in degrees (0 toward growing Y, 90 toward growing X, absent when 0), `[4]` its speed in meters per second |
| request | 141 | `SubscribeToCluster` | `[0]` names of zones: some while the world map is open, none when it closes |
| request | 197 | `GetClusterMapInfo` | `[0]` zone whose map is opened. Read only while the zone is unknown and the world map closed: it is then the zone of the player. The game sends nothing when the same map was opened less than 30 seconds before |
| request | 318 | `FishingCast` | `[1]` X/Y where the line goes. The float of the local player appears at exactly that point (445 floats in the captures), which tells it from the float of another player |
| request | 477 | `MistsUseStaticEntrance` | read only when `[1]` is 8. `[2]` is the chosen mode: present reads as lethal, absent as non-lethal. Not in the captures |
| response | 0 | Photon key exchange | no key. `WebSocketEventQueue` holds the events back until the Join response |
| response | 2 | `Join` | `[8]` map id, `[9]` X/Y of the local player |
| response | 41 | `ChangeCluster` | `[0]` new map id, `[1]` zone an instance is made from, left out for a plain zone |

Entering a player island gives `[0]` as `@ISLAND@<guid>` and `[1]` as a zone such as `ISLAND-PLAYER-SWAMP-0001f`. The Join that follows carries the instance id alone.

`TestLivePcap_RouterContract` in `internal/photon/live_pcap_test.go` pins requests 22, 141, 197 and 318 and responses 2 and 41 on fixtures in `internal/photon/testdata/`: `move_map_change.pcap` (584 packets), `router/enter-island.pcap`, `router/map-request-after-world-map.pcap` and `fishing/cast.pcap`. It also pins the float and the mini-game. When the router reads a new operation, add a row to its `cases` table. Anonymize a new fixture with `tools/anonymize-pcap` before you commit it.

## Messages the parser skips

`handleSendReliable` in `internal/photon/packet.go` reads message types 2 (request), 3 and 7 (response) and 4 (event). It counts type 131 as encrypted. It drops every other type without a trace. The captures hold types 130 and 132, which are 2 and 4 plus 128, as 131 is 3 plus 128.

## Reading an older capture or fixture

Event codes are positions in a list, so a patch that adds or removes an entry moves every later code. Some committed fixtures keep the code of their capture: `web/scripts/__fixtures__/ws/players/mounted.json` holds 211 where the current code is 210. The moves below come from the history of `EventCodes.js` and `OperationCodes.js`, and each start code is the number before that patch.

| Patch | Event codes | Operation codes |
|---|---|---|
| 2026-06-29 | +2 from 248 | no change |
| 2026-08-31 | +1 from 474, +3 from 570, +4 at 685 | +2 from 338, +3 from 344, +4 from 374, +5 from 534 |
| 2026-10-12 | 124 removed, -1 from 125 | no change |

The 2026-08-31 patch also moved keys inside two events:

| Event | Before | After |
|---|---|---|
| `NewMob` | portal tag `[32]`, enchant `[33]` | portal tag `[33]`, enchant `[34]` |
| `NewRandomDungeonExit` | enchant `[8]`, Mists tag `[15]` | enchant `[9]`, Mists tag `[16]` |

## How to check this page again

1. Record a session after the patch (see [LOGGING.md](./LOGGING.md)).
2. Run the census described in [PROTOCOL18_OBSERVED_CODES.md](./PROTOCOL18_OBSERVED_CODES.md) and look for routed codes that vanished.
3. Turn on debug logs with the Network category. `EventRouter` then logs every event with its name and all its parameters.
4. Compare those keys with the tables above and with the handlers in `web/scripts/handlers/`.
