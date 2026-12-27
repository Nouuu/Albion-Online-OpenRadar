# Harvest events

How OpenRadar tracks resource nodes: the events it reads, how it resolves the family and the count, and when a node leaves the radar.

*Last verified against code: 2026-12-27.*

## Event handling

| Event | Code | Purpose |
|---|---|---|
| `Leave` | 1 | Entity removal. `Parameters[0]` is the id. Every handler, harvestables included, drops that id. |
| `NewSimpleHarvestableObjectList` | 39 | Batch spawn of static nodes. |
| `NewHarvestableObject` | 40 | Single spawn. |
| `HarvestableChangeState` | 46 | Charge level and rare state update. |
| `HarvestStart` | 59 | Ignored. The router has an empty case. |
| `HarvestCancel` | 60 | Ignored. Same case. |
| `HarvestFinished` | 61 | End-of-harvest notification. Logged only. |

None of these are in the `WebSocketEventQueue` coalescing set, which holds only Move 3, HealthUpdate 6 and
RegenerationHealthChanged 91. Adding a harvest event to that set would drop intermediate charge levels.

### Wire keys

Event 40, one node:

| Key | Meaning |
|---|---|
| `[0]` | Node id |
| `[5]` | Position of the entry in the harvestables data file (see Family) |
| `[6]` | Mob key. `-1` or `65535` for a static node, a mob type id for a node left by a mob |
| `[7]` | Tier |
| `[8]` | Location, `[x, y]` |
| `[10]` | Charge level. A missing key reads 0 |
| `[11]` | Rare state (enchant). A missing key reads 0 |

Event 39, many nodes. Each key is an array, entry `i` of every array describes the same node:

| Key | Meaning |
|---|---|
| `[0]` | Ids |
| `[1]` | Positions in the data file |
| `[2]` | Tiers |
| `[3]` | Locations, flat `x, y` pairs (node `i` reads `[2i]` and `[2i+1]`) |
| `[4]` | Charge levels |

Event 39 carries no rare state and no mob key: the rare state is 0 and the node is static. The handler ignores the whole event when a key is missing, when `[0]` is empty, or when `[0]`, `[1]`, `[2]` or `[4]` is not an array.

Event 46: `[0]` id, `[1]` charge level (a missing `[1]` reads 0), `[2]` rare state. An id the handler does not know is ignored.

Event 61: logged only. The router passes the parameters to `harvestFinished`, which reads no node state.

## Create and update

Events 39 and 40 both call `upsertHarvestable`. An unknown id creates the node. A known id takes the new charge level and rare state. Position, tier, location, family and mob key stay as first read.

Event 46 sets the charge level and, when the event carries one, the rare state. It does not create a node.

Both decrement (harvest) and increment (regeneration) pass through the same path. Event 46 sometimes skips values (3 then 1, with no 2) or decrements by more than one. The last value received wins.

## Family

`Parameters[5]` is the 0-based index of an entry in the game's harvestables data file. `web/ao-bin-dumps/harvestables.min.json` is an array in that file order. Each entry:

| Field | Meaning |
|---|---|
| `n` | Entry name, for example `WOOD` or `WOOD_DYNAMIC` |
| `r` | Resource family (`WOOD`, `ROCK`, `FIBER`, `HIDE`, `ORE`) or `null` |
| `t` | Per tier (`"1"` to `"8"`): `y`, the yield at each charge level |

The family of a node is the `r` of its entry. This holds for static nodes and for nodes left by a mob alike. There are no position ranges. `HarvestablesDatabase.getResource(position)` returns the family, `entryAt(position)` returns `{name, resource, tiers}`, and both return `null` for a position past the end of the array.

`HarvestablesHandler.GetStringType` maps the family to the radar type: `WOOD` to `Log`, `ROCK` to `Rock`, `FIBER` to `Fiber`, `HIDE` to `Hide`, `ORE` to `Ore`. An unknown position or a `null` family gives an empty type, and the node is not drawn.

## Count badge

`HarvestablesDatabase.countAt(position, tier, chargeLevel)` returns the sum, over charge levels 1 up to the current level, of each level's yield truncated to an integer. It returns 0 for charge level 0, for a charge level past the length of the tier's yield table, and for an unknown entry or tier.

The count badge (`settingRadarResourceCount`) reads `Harvestable.count`, which calls `countAt`. A living mob has no `count`.

## Lifecycle

- Depletion. A charge level of 0 (event 46 with `[1]` equal to 0, or with `[1]` missing) keeps the node in the list. The drawing skips every node with a charge level of 0 or less, so it is hidden. Regeneration shows it again.
- Leave. Event 1 removes the node by id.
- Range filter. `removeNotInRange` runs every frame and drops nodes more than 80 game units from the local player. The game sends them again when the player comes back, and event 39 or 40 recreates them.
- Zone change. A Join response clears the list, and so does a ChangeCluster response that names a new zone.
- There is no time expiry.

## Living vs static resources

The mob key (`Parameters[6]` of event 40) splits the two origins. `isLivingNode(mobileTypeId)` in `web/scripts/utils/LivingResourceFilter.js` is true for a number that is neither `-1` nor `65535`, locked .4 deposits excepted.

| Mob key | Origin | Filter |
|---|---|---|
| none (event 39) | static | Static settings |
| `-1` or `65535` | static | Static settings |
| mob named `*_LEVEL4_LOCKED` | locked .4 deposit | Static settings |
| any other number | left by a mob | Living settings |

`HarvestablesDrawing.invalidate` and `MobsDrawing.invalidate` both filter through `shouldRenderResource(entity, isLiving, getSetting)`, which reads the living settings or the static ones. `resolveSettingsCell` looks up one cell per family, tier 1 to 8 and rare state 0 to 4. `MobsDrawing` applies it to `LivingHarvestable` and `LivingSkinnable` mobs: static settings for a locked .4 deposit, living settings for the others. Filtering happens every frame at the drawing layer, not at spawn.

## Living resources

A living resource (Fiber critter, Hide mob, Wood, Rock or Ore critter) arrives as a mob through NewMob (event 123), not through event 40. Its tier is the `t` of its entry in the mob database, which `MobsHandler.AddEnemy` stores as `mob.tier`. Its enchant is NewMob `[34]`, updated by event 47 (`MobChangeState`). A locked .4 deposit gets 4.

Its health bar (`settingResourcesShowHealthBars`) starts from NewMob `[13]` (health) and `[14]` (maximum). Events 6 and 7 update the health, events 91, 95 and 96 the health and the maximum.

A node left by a mob arrives through event 40 and takes its tier from `Parameters[7]`.

## Rich deposits and the zone list

- Rich deposit. A golden halo marks a node whose entry name ends in `_TREASURE`, and a mob whose loot type in the mob database does.
- Zone list. Event 284 (`LocalTreasuresUpdate`) announces the deposits and animals of the zone before they are in range. `TreasuresDrawing` shows them with the halo, at the edge of the radar when they are far, through the same `shouldRenderResource` filter. A locked .4 deposit also shows a countdown to its unlock time. See [PROTOCOL18_PARAM_LAYOUTS.md](./PROTOCOL18_PARAM_LAYOUTS.md) for the keys.
- Resource areas. The fixed `areas` of the zone in `zones.json` show once one static cell of their family is ticked (`isStaticResourceTicked`).

## Debug overlays

Both are drawn under the node, one setting each. On a living resource they draw the mob type id and the name in the mob database.

- ID (`settingDebugResourcesTypeId`) draws the position, `Parameters[5]`.
- DB name (`settingDebugResourcesDbName`) draws `T<tier>_<entry name>`, with `@<rare state>` added when the rare state is above 0. Example: `T5_WOOD@2`.

## Data refresh

`tools/update-ao-data.ts` builds `harvestables.min.json` with `minifyHarvestables`: one entry per harvestable of the game file, in file order, with `n`, `r` and `t`. Yields come from the per-level charge ranges of each tier.

Before it writes the file, it compares the new array to the previous one with `diffHarvestablePositions` and prints every position whose name changed (moved), every position past the old end (added) and every position past the new end (removed). A refresh needs this full diff, because a family is resolved by position: one insertion in the game file shifts every later entry.

## Event flow

```
Albion server
    | UDP 5056 (Photon)
    v
internal/capture (gopacket, pcap) -> internal/photon (decoding)
    v
internal/server/websocket.go
    | WebSocket batch (16 ms)
    v
WebSocketManager.js -> WebSocketEventQueue.js
    | parseMessage -> EventRouter.onEvent
    v
HarvestablesHandler / MobsHandler
    | event 39/40  -> newSimpleHarvestableObject / newHarvestableObject -> upsertHarvestable
    | event 123    -> AddEnemy (living resources arrive as mobs)
    | event 46     -> HarvestUpdateEvent (charge level, rare state)
    | event 1      -> removeHarvestable
    | event 61     -> harvestFinished (log only)
    v
harvestableList / mobsList state
    v
HarvestablesDrawing.invalidate / MobsDrawing.invalidate
    | per-frame settings gate via LivingResourceFilter
    v
Canvas (drawCanvas layer)
```

## Files

| File | Purpose |
|---|---|
| `web/scripts/handlers/HarvestablesHandler.js` | event 39/40/46/61 handling, `upsertHarvestable`, range filter, state |
| `web/scripts/handlers/MobsHandler.js` | living resource handling via NewMob (event 123) |
| `web/scripts/data/HarvestablesDatabase.js` | `entryAt`, `getResource`, `countAt` over `harvestables.min.json` |
| `web/scripts/drawings/HarvestablesDrawing.js` | node rendering, count badge, debug overlays |
| `web/scripts/drawings/MobsDrawing.js` | living resource and mob rendering |
| `web/scripts/drawings/TreasuresDrawing.js` | deposits of the zone list, resource areas |
| `web/scripts/utils/LivingResourceFilter.js` | `isLivingNode`, per-frame settings gate (static and living) |
| `tools/update-ao-data.ts` | `minifyHarvestables`, `diffHarvestablePositions` |
