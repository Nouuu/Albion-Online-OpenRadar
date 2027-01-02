# Route

How OpenRadar leads the player to a zone: the zones to cross, the line on the ground, the enemies it goes around, and the trace behind the player.

*Last verified against code: 2027-01-02.*

## Overview

The player picks a destination, a whole zone. From then on:

1. `zonesToCross` chooses the zones, from the place where the player stands.
2. The way to the exit of the current zone is worked out on its ground, in a Web Worker.
3. `RouteHandler.refresh` runs on each frame and brings the line up to date. `RouteDrawing` draws it, above the map and the trace, under everything else.
4. On a zone change, all of it starts again from the new zone. The Route ends when the player enters the destination.

The radar already received every message that the Route needs. It now reads three more keys of two of them, see [Messages read](#messages-read).

One game unit is one meter: on foot, captures show the player moving 5.50 units per second, and the base speed of the game is 5.5 meters per second.

## Where the data come from

| Data | File | Content |
|---|---|---|
| Ways out of a zone | `links` in `web/ao-bin-dumps/zones.json` | `[kind, zone, x, y, arrivalX, arrivalY]` |
| S.A.F.E. portal of a Portal Town | `safePortal` in `zones.json` | `at`, its place, and `arrivals`, the 43 zones it can lead to |
| Radius under which a mob attacks | `aggro` in `web/ao-bin-dumps/mobs.min.json` | meters, on the 4,807 mobs out of 5,479 that attack |
| Ground of a zone | `web/ao-bin-dumps/ground/<name>.bin.gz` | one byte per square meter |

**Ground.** 456 files, 17 KB each on average, for 399 open world zones and the 77 underground passages. The name is the one of the zone map (`getMapImageName`), so the copies of a passage share one file. The page asks for `<name>.bin`, and the server sends the `.gz` beside it.

| Value | Cell |
|---|---|
| 0 | blocked: wall, water, cliff, tree |
| 1 | free, bridges and fords included |
| 2 | free, in a place that the game can fill in several ways |
| 3 | free, where the mobs of a camp that never moves attack |

With the `bounds` of the zone, the cell of a position is `floor(y - min[1]) * (max[0] - min[0]) + floor(x - min[0])`.

`tools/update-ground.ts` makes these files from the layout of each zone in ao-bin-dumps:

- A cell is blocked when an object blocks it: cliffs, banks of the rivers, walls, trees of one meter, towers of the faction outposts. A place that the game fills in several ways has the objects of its usual layout.
- The walls of a faction fortress stand as they do at its first tier.
- A gate is free, because it can open.
- A cell without a floor is blocked.
- The free cells are the ones that can be reached from the starting points that ao-bin-dumps gives for the map of the zone. A passage needs two cells side by side. A narrower one is free but leads nowhere: two cliffs that do not quite touch leave such holes. All the free cells of a file are joined.

The camps of value 3 are the fixed spawn points whose mob attacks: 152 camps in 137 zones. Each one covers the widest attack radius of its mobs, plus 3 m. Small camps and roaming groups are not marked, because their places are empty more than half the time.

## Zones to cross

`zonesToCross(zones, from, to, avoided, kinds)` in `ZoneRoute.js` compares whole ways, in this order:

1. The fewest avoided zones. The start and the destination do not count.
2. The shortest distance, in straight lines from one way out to the next.
3. The fewest zones.

Avoid never means refuse: on foot, Caerleon is three red zones away from any royal city. A way never goes through the same zone twice, nor through a dungeon.

The zones are chosen again when the zone, the destination or a switch changes, never while the player walks.

### Kinds of ways out

The Route always takes the exits. It takes the other kinds only when their switch is on.

| Kind | From and to | Switch | Shown under the step |
|---|---|---|---|
| `exit` | a zone and its neighbor | none | nothing |
| `portal` | the Realmgate of a Conquerors' Hall and the Portal Town of the same city | City portals | City portal to Thetford Portal |
| `journey` | the Travel Planner of a royal city and of its Portal Town, free | City portals | Travel Planner to Thetford Portal |
| `paidJourney` | any two of the five royal cities and Brecilien | Fast travel | Travel Planner to Lymhurst, with the badge "Paid" |
| `emptyBagJourney` | Caerleon and any of the other six | Fast travel | Travel Planner to Caerleon, empty bag, with the badge "Paid" |
| `safe` | a Portal Town and a random zone of the Outlands | S.A.F.E. portals | S.A.F.E. portal, with the badge "Paid" |

The game data list only some of the paid journeys: each royal city offers its two neighbors, Brecilien and Caerleon. Captures show journeys bought directly from Lymhurst to Thetford and back, so `tools/update-ao-data.ts` joins each of the seven cities to the six others.

In the choice of the zones, each portal and each journey counts as 150 m more, so that the Route does not cross a loading screen to save a few steps. The distance in the panel leaves these meters out: a journey is 0 m.

### S.A.F.E. portals

Each of the five Portal Towns has one, with 43 possible arrivals, all in black zones of the Outlands.

The portal counts as one more way out of the town. Its cost is the distance to the portal, the 150 m of every shortcut, and the average cost from its 43 arrivals. The Route takes it when the whole way is better like that, by the same rule as above, so it may lead to the Portal Town of another city.

- The game data do not say where in a zone the player lands. An arrival counts from the middle of its zone.
- The zone of an arrival counts as a zone to cross, unless it is the destination, where nothing is left to walk.
- An arrival without a way makes the average infinite, and the portal is not taken. In the real zones, it is all 43 of them or none.

What follows the portal is not known. The list ends with "Arrival at random", the panel tells the meters to the portal, and the badges "Red zones" and "Black zones" have no number. Once the player has landed, the Route starts again from the real zone. The personal portal that leads back for 90 minutes is left out.

### No way

When nothing leads to the destination, `RouteHandler.switchesToTurnOn` holds the switch that opens a way, City portals or Fast travel, or both when neither is enough alone. It is empty when nothing opens one, which only happens in the four tutorial zones. A S.A.F.E. portal opens no way that the two others do not, so it is never named.

## The way on the ground

`GroundRouteWorker.js` loads the ground of the zone and calls `GroundRoute.js`. The Worker starts at the first question and stops when the radar page is left.

Each cell has a cost:

| Cell | Cost |
|---|---|
| open ground | 1 |
| beside a wall, then one further | 4, then 2 |
| in a place that the game can fill in several ways | twice as much |
| less than 3 m outside the attack radius of an enemy | 15 times as much |
| inside the radius, or inside a marked camp | 200 times as much |

`spreadOverZone` starts from the exit and gives every cell the next one towards it, in 16 directions. `lineFrom` then follows these cells from any position, makes straight pieces of them and rounds the bends. A player on a blocked cell starts from the nearest free one. An exit can stand a few meters outside of the free ground: the way then ends at the free cell nearest to it.

The line does not prefer the roads of the map: it cuts when that is shorter.

The answer comes back with its time, written in the log as `RouteGroundMeasured`.

## Enemies

`MobsHandler.attackers()` gives the mobs in range that are hostile to everyone (255 at `Parameters[2]` of `NewMob`) and have an `aggro` radius. Wolves and bears count. Peaceful animals, wisps and the guards of a city do not. The filters of the Enemies page change nothing.

`RouteHandler.watchAttackers` looks at them every 1.5 seconds:

- **Out of sight.** An enemy is remembered as long as the player stays in the zone. It is forgotten when its place is less than 40 m away and it is not there any more, dead or gone. Without this, the line would leave a camp, lose sight of it and come back into it.
- **Small steps.** An enemy keeps its place until it has moved by more than 3 m.
- **Already on the player.** An enemy is ignored from the moment the player is inside its radius until they are 3 m outside of it. The line must not turn back for it.

When the list has changed, `spreadAround` works out again only the cells whose way passes by an enemy.

A marked camp follows the same rule. From outside, the line always goes around it. Once the player stands on its marked ground, that camp stops counting, and the line goes straight on to the exit. It counts again once the player is 25 m away from its last marked cell. Another camp of the zone still counts.

The marked ground of one camp is in many pieces, cut by its walls, so the pieces less than 25 m apart are one camp (`leaveOutCamp`, by squares of 25 m: two pieces up to 70 m apart may be joined too). The camps of a same zone are more than 80 m apart. `RouteHandler.watchCamp` looks at it on each frame, and the whole zone is worked out again only on the way in and on the way out.

As long as another way exists, the line takes it, however long. When there is none, it goes through, and the part inside the radius is a red dashed line.

## The line on the radar

The way lies still on the ground. `StillLine` keeps it, and one curve joins it from the arrow, 2 seconds of riding ahead (12 to 25 m). A new way comes only:

- when the player is more than 10 m away from it,
- when a wall stands on the curve, unless the player stands on a blocked cell: the ground is wrong there,
- when another way passes less ground near enemies, by more than 1 m,
- when another way is more than 12 m shorter.

The last two are looked at once per second. The new way fades in over 300 ms while the old one goes out.

Colors and widths are in `ROUTE_LINE` of `RadarPictures.js`. They follow the zoom, the size of the radar and the size of the icons.

**Sign of the next way out.** `TreasuresDrawing` draws it with the far treasures. The picture is `exit_ne`, `exit_nw`, `exit_se` or `exit_sw` by the side of the zone, `realmgate_*`, `travel_planner` or `safe_portal`. With a line, it shows at its end once it is in view. Without a line, it also sits on the edge of the radar, with an arrow and the distance.

**Zones without a line.** A zone without a ground file shows the sign only: the cities, the towns, their markets, banks and halls, the dens, and the four tutorial zones (Forgotten Woods, Mountain Fort, The Cove, The Lighthouse).

## The panel

`RoutePanel.js` fills the Route section of the Radar page. It proposes the cities, the towns and the open world zones that have a way out: 419 destinations. The four tutorial zones are left out, no exit joins them to the rest of the world.

The head holds the destination, its figures and the badges, and stays when the section is folded. The figures are brought up to date every 1.5 seconds:

- **Zones left**, destination included.
- **Distance.** The length of the line in the current zone, then the straight lines of the zones ahead times 1.1. Without a line, the current zone is a straight line too. With a paid journey on the way, the panel says that the distance is on foot.
- **Time**, the distance divided by the speed of the last `Move` request. Nothing is shown while that speed is absent or 0.
- **Badges.** "Paid", and the number of red and black zones ahead, destination included. They speak of the way, not of the switches.

| `RouteHandler.state` | When | What the head says |
|---|---|---|
| `waiting` | the position is not known yet: page just opened, zone loading | Waiting for your next step |
| `underWay` | a way is known | the figures |
| `paused` | the zone has no known way out | Paused in the Mists, in a dungeon, on the Roads of Avalon or here, goes on when you leave. In an Unknown zone: Paused in an unknown zone, open its map in game |
| `noWay` | nothing leads there | No way there, with the switch to turn on |

While a zone loads, its name is the new one and the position still the old one. `map.loading` is true from the `ChangeCluster` response to the `Join` one, and the Route waits. A page opened in the middle of a zone only knows the door the player came in by, so it waits for the next step too. So does a page left open while the program started again: the player may have changed zone meanwhile.

## Settings

Each browser keeps its own, like every setting.

| Setting | Default | On |
|---|---|---|
| `settingRouteDestination` | empty | id of the destination zone, emptied on arrival and by Stop |
| `settingRouteAvoidEnemies` | on | the line goes around the marked camps and the enemies in range |
| `settingRouteAvoidRed`, `settingRouteAvoidBlack` | on | as few of these zones as possible |
| `settingRouteCityPortals` | on | the kinds `portal` and `journey` |
| `settingRouteFastTravel` | off | the kinds `paidJourney` and `emptyBagJourney` |
| `settingRouteSafePortals` | off | the kind `safe` |
| `settingUiRouteOpen` | on | the section is open |

## Trace behind the player

The dots behind the player do not depend on the Route. They show in every zone, an Unknown zone included.

`TraceHandler` keeps a place about every meter, with the meters ridden so far, for 300 seconds. `TraceDrawing` puts a dot each time these meters pass a multiple of the space between two dots, so no dot moves while the player rides.

- A dot has one size and one space on the screen, at every zoom and icon size: closer, the trace shows more detail. Both follow the size of the radar, like the arrow of the player.
- An old dot is darker and paler than a recent one.
- A zone change empties the trace. It starts again once the map stands under the player.
- A jump of more than 20 m between two frames leaves no dot on the way.

`settingRadarTrace` (on) shows it, `settingRadarTraceSeconds` (30, from 10 to 300) and `settingRadarTraceColor` (Pale, Pink, Violet, Turquoise) apply at once, to the dots already there too.

## Messages read

| Kind | Code | Name | Keys |
|---|---:|---|---|
| response | 2 | `Join` | `[8]` zone, `[9]` position |
| response | 41 | `ChangeCluster` | `[0]` zone |
| request | 22 | `Move` | `[1]` position, `[2]` heading, for the arrow of the player, `[4]` speed in meters per second |
| event | 123 | `NewMob` | `[1]` type, `[2]` side, `[7]` position |
| event | 3 | `Move` | position of a mob |
| event | 1 | `Leave` | a mob that dies or goes out of range |

`Move` `[2]` and `[4]` and `NewMob` `[2]` are the keys that the Route and the arrow added. Layouts: [PROTOCOL18_PARAM_LAYOUTS.md](./PROTOCOL18_PARAM_LAYOUTS.md).

## Refresh the data

`make update-ao-data` writes the ways out, the S.A.F.E. portals and the attack radius, with the rest of `zones.json` and `mobs.min.json`.

Then it makes the ground files again. `make update-ground` does this part alone. It downloads about 1,100 files, 115 MB, in two to three minutes, and writes only the files whose cells changed. It ends with the list of the zones that are new, changed, gone or failed. A zone that fails keeps its file, and the command ends with an error: run it again.

The files are committed, already compressed: they weigh 8 MB instead of 288 MB. The release puts them in the binary as they are and never makes them again, so a release holds the ground that was tested.

`_GroundData.test.js` fails when an open world zone or a passage has no file, when a zone has changed size, when an exit is too far from free ground, or when the zones with a marked camp are not the ones expected.

## Measured

On captures and on replayed captures, in December 2026 and January 2027.

| What | Result | On |
|---|---|---|
| Real positions of the player on free ground | 99.92 %, 113 of the 121 others in places that the game fills in several ways | 146,594 positions in 49 zones |
| Real positions of the player in Inis Mon on free ground | 5,067 of 5,067 | six rides |
| Real zone changes that follow a known way out | 135, left 7.5 m from the exit (median) | 149 zone changes |
| Way on the ground between two exits, against the straight line | 1.05 times as long (median), 1.14 for the 95th percentile | 3,550 ways in 418 zones |
| Ways between two exits that touch a blocked cell | 0 | the same 3,550 ways |
| Lines with a red part | 6, over 2 m, each time with the player at the edge of an attack radius | 1,060 lines from real positions, with the enemies seen there |
| Time of the ground when a zone is entered | 170 and 189 ms | a real ride through three zones, replayed on the page |
| Meters ridden inside a camp with the line pointing back | 53 of 5,247, and 2,452 when the camp still counts | 40 simulated rides, straight through real camps |
| Time of the ground when the enemies change | 27 and 36 ms (median by zone), 47 ms at most | the same ride |
| Drawing the line from a position | 0.3 ms per frame | the radar page |
| Choice of the zones | 2.4 ms (median), 9.2 ms from a Portal Town with S.A.F.E. portals on | random ways |
| Frames per second with and without the line | 30.0 both, 29.7 and 29.8 with the processor slowed four times | test browser, graphics card off |

None of the times was measured with the game running on the same PC.

## Known limits

- **Shortcuts seen in captures.** The Realmgate, the free journey and the S.A.F.E. portal of Thetford, both ways, and three paid journeys: Lymhurst to Thetford, Thetford to Lymhurst, Brecilien to Lymhurst. The others come from the game data.
- **Attack radius.** It comes from the game data and was never measured in game. Nine of the 152 marked camps were visited in captures, with enemies there every time.
- **Brecilien.** No exit leads to Brecilien or to the four zones around it. Without Fast travel, there is no way there nor back.
- **Places that the game fills in several ways.** They hold most of the positions found off the free ground. The line crosses one only when the way around is clearly longer.
- **Gates.** The ground does not know whether the gate of a castle or of a faction fortress is open. Of the 3,550 ways between two exits, ten go through one, in five zones. No capture goes through one.
- **Walls of the territories.** The walls that a guild builds around its territory are not in the ground.
- **Inis Mon, Eye of the Forest and Eldersleep.** Nobody went through the north gate of the camp in their middle, nor over its four bridges, in a capture. No capture holds Eye of the Forest or Eldersleep.
- **An enemy killed from far away.** Over 40 m, it is remembered until its place is in sight.
- **An enemy radius crossed in less than 1.5 seconds** can be missed: the line may then still go around that enemy.
- **Players are never avoided.** Their positions are encrypted, see [PLAYER_POSITIONS_MITM.md](./PLAYER_POSITIONS_MITM.md).
- **No price.** It depends on the bag, and the radar does not know it.
- **Pause in a corrupted dungeon or a Hellgate.** The pause works, but the panel may say "Paused here" instead of naming a dungeon. No capture holds either.
- **A radar tab kept hidden** does not see the arrival if the player leaves the destination again before the tab is shown.

## Files

| File | Purpose |
|---|---|
| `web/scripts/data/ZoneRoute.js` | zones to cross, distance left, destinations by name |
| `web/scripts/data/GroundRoute.js` | costs of the ground, way to an exit, line from a position |
| `web/scripts/data/GroundRouteWorker.js` | loads the ground and works outside of the display |
| `web/scripts/data/StillLine.js` | the way that lies on the ground, and when it changes |
| `web/scripts/handlers/RouteHandler.js` | destination, steps, state, enemies to go around |
| `web/scripts/handlers/MobsHandler.js` | `attackers()` |
| `web/scripts/drawings/RouteDrawing.js` | the line |
| `web/scripts/drawings/TreasuresDrawing.js` | the sign of the next way out |
| `web/scripts/utils/RoutePanel.js` | the panel |
| `web/scripts/handlers/TraceHandler.js`, `web/scripts/drawings/TraceDrawing.js` | the trace |
| `web/scripts/core/EventRouter.js` | zone, position, speed, `map.loading` |
| `web/scripts/constants/RadarPictures.js` | `ROUTE_LINE`, `TRACE`, `PVP_COLORS`, the pictures of the ways out and of the arrow |
| `internal/templates/pages/radar.gohtml` | the Route section of the Radar page |
| `tools/update-ao-data.ts` | ways out, S.A.F.E. portals, attack radius |
| `tools/update-ground.ts` | ground of the zones |
