# Mists Detection

How OpenRadar detects wisps (feu follets), Mists entrances, wisp cages and Mists bosses, and how it knows the map, the tier, the PvP type and the closing time of a Mist.

*Last verified against code: 2027-01-01.*

## Detection surface

Event codes come from `web/scripts/utils/EventCodes.js`.

| Facet | Source event | Handler path | Drawing |
|---|---|---|---|
| Wisp (feu follet), before an entrance opens | `NewMob` (123) with a `MISTS_*` tag at `Parameters[33]` | `MobsHandler.NewMobEvent` -> `AddMist` -> `mistList` | `MistsWispDrawing.invalidate` |
| Mists entrance (portal) | `NewRandomDungeonExit` (324) with a `MISTS_*` name | `DungeonsHandler.dungeonEvent` -> `addDungeon` -> `dungeonList` | `DungeonsDrawing.draw` |
| Knightfall Abbey entrance | `NewRandomDungeonExit` (324) with a `MISTS_DUNGEON*` name | same | same |
| Wisp cage | `NewCagedObject` (532) | `WispCageHandler.newCageEvent` -> `cages` | `WispCageDrawing.draw` |
| Fairy Dragon, Griffin, Veil Weaver | `NewMob` (123), found by mob type id | `MobsHandler.AddEnemy` -> `findMistBoss` -> `mobsList` | `MobsDrawing.invalidate` |

Every one of them leaves on `Leave` (1), on a zone change, or after 30 minutes without an event. An open cage also leaves, see below.

The wisp route is gated on the `MISTS_` prefix of `[33]`. A `NewMob` without it goes to `AddEnemy` and gets its class from the mob table. `[31]` also carries `MISTS_` names, for Mists creatures: it is never read as a wisp. The tag is the discriminant rather than the type id, because each size and rarity of wisp has its own type id and a game update can shift them.

## Names and rarity

Wisps and entrances are named `MISTS_<TYPE>_<COLOR>`:

- `<TYPE>` is `SOLO` or `DUO`.
- `<COLOR>` is the PvP type of the Mist it leads to, `YELLOW` or `BLACK` in captures. **It is not the rarity.**

The rarity is a number from 0 to 4, shown as E0 to E4 in the settings: `Parameters[34]` of `NewMob`, `Parameters[9]` of `NewRandomDungeonExit`. A missing key reads 0. The type id of a wisp gives its name: each value seen in captures always came with the same rarity in the mob table.

| Value | Mob table name after `MOB_UNIQUE_MISTS_PORTAL_WISP` | Type ids seen, solo and duo |
|---|---|---|
| 0 | none | 120, 125 |
| 1 | `_STANDARD` | 121, 126 |
| 2 | `_UNCOMMON` | 127 |
| 3 | `_RARE` | 123 |
| 4 | `_LEGENDARY` | not seen yet |

## Wisps

`MistsWispDrawing.invalidate` gates each entry of `mistList` through:

1. `settingMistsWisps`, the master toggle (early return when off).
2. `settingMistsEnchant<0-4>`, from `mist.enchant`.
3. `settingMistsSolo` or `settingMistsDuo`.

The image is `mist_<enchant>.webp`. `settingDebugMistsWispIds` writes the entity id under it.

## Entrances

`dungeonEvent` takes the name from `Parameters[3]`, or from `Parameters[16]` when `[3]` is empty. The `ENTRANCES` table in `web/scripts/constants/RadarPictures.js` gives the settings and the picture:

| Name | Settings | Picture |
|---|---|---|
| `MISTS_DUNGEON*` | `settingMistsKnightfallAbbey` | `mists_abbey` |
| `MISTS_*` with `_SOLO_` | `settingMistsSolo` and `settingMistsEnchant<0-4>` | `mistportal_solo_<enchant>` |
| any other `MISTS_*` | `settingMistsDuo` and `settingMistsEnchant<0-4>` | `mistportal_duo_<enchant>` |

`Parameters[19]` is the time the entrance closes, in ticks of 100 ns. `DungeonsDrawing` writes the time left under the picture. Dungeon entrances outside the Mists carry no such key and show no countdown.

## Wisp cages

`WispCageHandler.newCageEvent` reads:

| Parameter | Meaning |
|---|---|
| `Parameters[0]` | entity id |
| `Parameters[2]` | `[x, y]` position |
| `Parameters[4]` | cage name (e.g. `SHARED_FILL_CAGE_WISP_MOR_A`) |
| `Parameters[5]` | cage state: 1 closed, 2 open, 0 seen on smuggler cages |

A cage announced with `Parameters[5]` at 2 is already open and cannot be used: the handler skips it, and removes a known cage announced again as open. `CagedObjectStateUpdated` (533) carries the new state at `Parameters[1]`, 2 in every capture. The handler removes the cage on this event without reading the state.

`WispCageDrawing` picks the picture from the word after `CAGE_WISP_` in the name (`CAGE_PICTURES`): `MOR` gives `cage_mor`, `UNDEAD` gives `cage_und`, `HERETICS` gives `cage_her`. Any other name gives `cage`. `settingMistsWispCages` shows or hides them all. Smuggler cages (`SHARED_CAGED_SMUGGLER`) come with the same event and follow the same setting.

## Mists bosses

`findMistBoss` looks for `_MOB_MISTS_FAIRYDRAGON`, `_MOB_MISTS_GRIFFIN` or `_MOB_MISTS_SPIDER` in the mob table name. Each boss has its portrait and its setting: `settingEnemiesMistsFairyDragon`, `settingEnemiesMistsGriffin`, `settingEnemiesMistsVeilWeaver`.

## Current Mist: map id and closing time

The Join response sets the map. In an [unknown zone](./PLAYERS.md#unknown-zone), the map of the Mist opened in the game does. `MistsPlayerJoinedInfo` (521) follows the Join on every Mists instance (Mist or Mists dungeon):

- `Parameters[2]` = the place the immediate return exit leads back to, never the current instance.
- `Parameters[3]` = `true` when that place is a Mists instance (`@MISTS@` or `@MISTSDUNGEON@`), absent for a world zone.
- `Parameters[4]` = the world zone the border exits lead to. It gives the name and the PvP type when the radar lacks them, see [PvP type of a Mist](#pvp-type-of-a-mist).
- `Parameters[5]` = closing time of the current instance, in ticks of 100 ns.

`EventRouter.onEvent` keeps the closing time with the tier and the plan of the Mist (`zonesDatabase.setMistClosingTime`), and in `sessionStorage` so a page reload keeps it. Entering a world zone clears it. `RadarRenderer.renderZoneInfo` writes the time left in the zone box (`settingRadarHudZoneInfo`). The router applies `Parameters[2]` as the map only when `Parameters[3]` is true and the map is not a Mists instance. The event comes once, after the Join: a radar started later in the Mist has no closing time for it.

Countdowns run on the server clock, because the PC clock can be several seconds off. `syncClock` in `TreasuresHandler.js` measures the gap from `Parameters[0]` of each `Move` request of the local player, and `serverNow` applies it. Until the first `Move`, the gap is 0.

## Map of a Mist

The server names neither the plan nor the tier of a Mist in clear: the response to the entry is encrypted.

A Mist is one of the 15 plans of the game data, turned by 0 to 3 quarters. The places where a wisp can appear and the border exits stand at fixed points of each plan, and the server sends the ones around the player: `NewMistsWispSpawn` (525) and `NewMistsBorderExit` (537), position at `Parameters[1]`.

`tools/update-ao-data.ts` writes each plan in `zones.json` as a zone, `MISTS-001` to `MISTS-015`, with its `bounds`, its `landmarks` and its `slots` (see below). Its picture is `web/images/Maps/MISTS-0xx.webp`.

`ZonesDatabase.addMistLandmark` counts, for each of the 60 cases (15 plans, 4 turns), the positions received that are one of its landmarks. The case with the most is the plan: `getMapImageName`, `getMapAssetCenter` and `getMapTurns` answer with it and `MapsDrawing` turns the picture. While two cases are level, the Mist has no map. It does not ask for every position to fit, because one camp has four wisps of its own, on no plan.

## Camps of a Mist

Each plan has five slots, one large (160 units) and four small (80 units). For each one, the game draws one of 51 templates and its quarter turn: camp, resources, pond, exit to a city or to the Roads of Avalon, plain woods.

A template has fixed points too: nodes, mobs and chest. `zones.json` holds them as the `landmarks` of zones named after the template (`MISTS-S-PVE-UND-CAMP-01`). `EventRouter` gives `addMistObjects` the positions of events 39 `[3]`, 123 `[7]` and 392 `[1]`. A position inside a slot counts for every template of its size, in the four turns, and the one with the most is the camp. Positions received before the plan is known wait for it.

`getMapCamps` lists the known camps and `MapsDrawing` draws each one over the plan. The ground changes colour with its height, so a camp has one picture per height, the number that ends its name: `MISTS-S-PVE-UND-CAMP-01-8.webp`.

The server sends what stands within 50 units of the player on each axis. A camp shows up about 30 units before its edge. Until then the picture of the plan shows plain woods.

The idea to know the plan by its wisps and exits comes from [AFMDataClientCore](https://github.com/JPCodeCraft/AFMDataClientCore).

## Tier of a Mist

The creatures of the Mists carry it: a mob whose name holds `_MOB_ROAMING_MISTS_` or `_MOB_CAMP_MISTS_` only lives in the Mists of its own tier. The spawn table of the game data (`randomspawnbehaviors.xml`) says so for the 376 of them. `MobsDatabase` gives them a `mistTier`, and the first one received sets the tier of the Mist (`readMistTier` in `EventRouter.js`).

They come with the zone. Other mobs are ignored: a summoned one can be of the next tier.

The plan, the camps, the tier and the closing time are saved with the id of the Mist, so a page reload keeps them. Entering a world zone forgets them.

Starting the program again does not forget them. The page shows an unknown zone, and keeps what it knew under the id of the Mist. When the map opened in the game names that id, the page has its name, PvP type, tier, plan, camps and closing time back at once. The answer of the server to that map request holds none of them. A Knightfall Abbey and a random dungeon get their name and their PvP type back the same way. A page opened for the first time in the Mist waits for its clues.

## What was seen before the map was opened

While the zone is unknown, `EventRouter` keeps what could tell something about a Mist: the mobs, the wisps, the nodes, the chests and the fixed points of the plans. When the map opened in the game names a Mist, it reads them all as if they came now, so the plan, the camps, the tier and the PvP type show at once. It forgets them when the map names another place, when the player changes zone first, and when the page connects again.

These clues stay in the page. The program remembers the zone, not the mobs: a page opened later on another device waits for its own.

## PvP type of a Mist

An instance id is in no zone table. `EventRouter` stores an override for it with `zonesDatabase.setMistOverride`, which gives the zone name and the PvP type the alerts use. A Mist is yellow, black or unknown, never safe nor red. On entry, the first of these that applies gives the type:

1. **The mode picked in Brecilien.** The `MistsUseStaticEntrance` request (477) carries it at `Parameters[2]`: absent gives `yellow`, present gives `black`. The router reads it only when `Parameters[1]` is 8, the entrance of Brecilien in the captures. It expires after 30 seconds.
2. **The Mist before.** A Mist entered from another Mist, or from a Knightfall Abbey, takes its type.
3. **The world zone it was entered from.** A yellow zone gives `yellow`, a red or black one gives `black`. A safe one gives the name only: the type stays unknown. A zone known only from its map does not count, because that map could be the one of another zone.

What comes next completes it:

4. **The zone named by event 521.** `Parameters[4]` is read when the origin was not seen or when the type is unknown. It follows the rule of point 3, and a safe zone leaves a type already known as it is.
5. **The first clue met in the Mist**, only while the type is unknown. The last word of a wisp tag (`[33]` of `NewMob`) gives it, `YELLOW` or `BLACK`. So does the `mistTier` of a creature: tier 5 gives `yellow`, tier 8 gives `black`, tiers 6 and 7 tell nothing. In captures, the wisps were right in 52 Mists out of 52, the creatures in 37 out of 37. In a world zone, a wisp names the type of the Mist it leads to, so it is not read there.

The type is `unknown` when none of them applies. A radar started inside an abbey or a random dungeon learns it only once the player leaves, unless its page saw the entry and stayed open. The name is `Mist`, `Knightfall Abbey` or `Dungeon` alone when the origin is not known either.

**Knightfall Abbey.** It takes the name and the type of the Mist it was entered from, then those of event 521 as in point 4. No clue is read there.

**Random dungeon** (`@RANDOMDUNGEON@`). It goes through the same code, without the points 1, 4 and 5. It takes the type of the place it was entered from, a red zone stays `red` and a safe one stays `safe`. A zone known only from its map counts here. Back in the Mist, the Mist keeps its type.

The overrides are saved in the page with the rest, so a reload keeps them. When the player has left that place in the meantime, the page plays what came after it, and the next places take its type as if the page had stayed open. The program sends the messages of points 1 to 4 to each page that connects, so a page opened in the Mist finds the same type. Entering a world zone clears the overrides.

## Reference event codes

| Code | Symbol | Status |
|---|---|---|
| 123 | NewMob | Routed. Wisps (tag at `[33]`, rarity at `[34]`) and bosses. Gives the tier and the PvP type of the current Mist. |
| 324 | NewRandomDungeonExit | Routed. Mists and Abbey entrances. |
| 521 | MistsPlayerJoinedInfo | Routed. Sent after each Mists Join; carries the closing time of the instance, and the world zone its exits lead to. |
| 532 | NewCagedObject | Routed. Wisp cages. |
| 533 | CagedObjectStateUpdated | Routed. Cage opened. |
| 520 | NewMistsImmediateReturnExit | Not routed. |
| 522 | NewMistsStaticEntrance | Not routed. |
| 525 | NewMistsWispSpawn | Routed. Gives the plan of the Mist. Does not announce wisps, which come from `NewMob`. In captures: `[0]` id, `[1]` `[x, y]`, `[2]` 90, 180, 270 or absent, no rarity. |
| 531 | MistsEntranceDataChanged | Not routed. `[2]` repeats the closing time of the entrance in every capture. |
| 537 | NewMistsBorderExit | Routed. Gives the plan of the Mist. `[0]` id, `[1]` `[x, y]`. |

## Open observations

- No capture holds a wisp or an entrance with value 4.
- The rarity of the current Mist is not shown. The byte array at `Parameters[3]` of the `ChangeCluster` response (41) may carry it, but no capture at hand holds one.
