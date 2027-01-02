# OpenRadar Roadmap

**Last release**: 2.4.0
**Last update**: 2027-01-02

## Detection systems status

| System | Status | Notes |
|---|---|---|
| Resources | working | family from the node's `harvestables.xml` position, count from the game data yields, T1-T8 with enchants. The filters apply when drawing. A node stays until the game removes it (#100) |
| Mobs | working | real health from the first sight. Mists bosses (#127) and world bosses drawn with their portrait, one filter per world boss family |
| Players | partial | faction, guild, alliance, equipment, spells, item power and health. Alerts on hostile players, and on the enemy factions ticked (#188, #270). The ignore list gates them (#161). Positions are never drawn, see permanent limitations |
| Zones | working | name, tier, map and PvP type, which drives the alerts. A page that opens or comes back shows the current zone. A radar started in the middle of a zone says so, and learns it from the map opened in the game. Roads of Avalon count as black. A random dungeon takes the type of the zone it was entered from |
| Mists | working | Solo and Duo portals with rarity and closing countdown, feu follets, wisp cages, Knightfall Abbey, map, tier and closing countdown of the current Mist (#170). Its PvP type is the one of the zone it was entered from, black when that zone is red. When the radar did not see that zone, the game names it at the entry, or a wisp or a mob tells the type |
| Dungeons | working | one filter per type (Solo, Group, Corrupted, Hellgate, solo and group boss lairs since #125), E0-E4 on Solo and Group |
| Chests | working | coloured by rarity (#29), "?" icon while the rarity is not revealed. An emptied chest leaves the radar |
| Treasures | working | Hidden Treasures and other breakable chests drawn with their portrait (#212). Rich deposits carry a halo and follow the resource checkboxes. The zone list (event 284) points to far treasures from the edge of the radar, with a countdown for what is not open yet. What a power core or turbulent Mists release (event 486) shows until it is picked up. The fixed resource areas of the zone show too |
| Fishing | working | spots told apart by kind (#217) with the catches left. The fish tile follows the zone tier, in the Mists too. During the own cast: odds of each fish, alert at the bite, family of the fish on the hook. Odds of tiers 7 and 8, the sea, the cities, the Roads and the biomes other than the swamp are not checked against catches |

## Backlog

### Players and alerts

- [ ] **Alerts while another page than the radar is open**. The player opens the settings or the ignore list, and nothing warns
      them until they come back. About 5 percent of the messages would be enough, the work is in the start and the stop of
      the page.
- [ ] **Leave out your own group, guild and alliance** (#234). The ignore list stops the alert for a name typed by hand,
      and the player still shows in the list. A lead for the group: the events `PartyJoined` (230), `PartyPlayerJoined` (232)
      and `PartyPlayerLeft` (234). No capture holds a group: record one first.

### Detection

- [ ] **Guards of a city draw as ordinary enemies**. The 153 guard types show as mobs, mini-bosses or bosses and count in
      the mobs of the stats box. `NewMob` `[2]` tells them apart: 255 on hostile mobs, the number of their city on guards.
      `MobsHandler` keeps it, and only the Route reads it.
- [ ] **A released power core or wisp is lost when the radar page is reloaded or reopened**. Event 486 comes once, and
      the server keeps only the way to the zone and its treasure list (284) for a page that connects.
- [ ] **A listed mob that moves keeps its first marker** (#212). `MinimapPositionMarkers` (447) sends its new positions:
      68 of them for one power crystal, up to 44 units from its first spot. No handler reads them, so the marker is right
      again only once the mob is near.
- [ ] **Smuggler cages draw as wisp cages**. `NewCagedObject` also announces `SHARED_CAGED_SMUGGLER`, seen with
      `Parameters[5]=0` and outside the Mists. `WispCageHandler` adds every cage that is not open.
- [ ] **Avalonian dungeons have no category**. The radar draws them as solo or group dungeons. There is no filter by
      dungeon family or difficulty either.
- [ ] **Tier of the road behind an Avalon portal** (#207). The zone box gives the tier of a road only once inside.

### Route

- [ ] **A point as destination**: a chest, a dungeon, a click on the map. Today the Route ends at the door of the zone.
- [ ] **Several stops** on the way.
- [ ] **A map of the world** with the Route on it.
- [ ] **The Roads of Avalon** as a way. Their links open and close with time, so the Route pauses there and never goes through.
- [ ] **Share or keep a Route**.
- [ ] **Single trees on the line**. In most zones the ground misses the trees of one or two meters that stand alone and the
      tower of a faction outpost, 0.1 to 0.7 percent of the free ground. The line can go through one. The game data say what
      each object blocks: the ground of Inis Mon, Eye of the Forest and Eldersleep already comes from there.
- [ ] **A kept destination that leaves the game data can stop the radar**. With S.A.F.E. portals on and a Portal Town on the
      way, `costsToReach` in `ZoneRoute.js` reads a zone that is gone, on every frame. Look at it at the next data refresh.

### Radar and pages

- [ ] **The radar is blurry on HiDPI screens** and under Windows display scaling. `RadarSettingsPanel.js` sets each canvas
      to its CSS size and ignores `devicePixelRatio`.
- [ ] **A picture that fails to load once stays a blue dot**, and a zone map stays missing. `ImageCache` keeps the failure
      until the page is reloaded, even after a short network cut. It should try again after a few seconds.
- [ ] **Unidentified mobs look like Normal enemies**. A mob with no database entry keeps `EnemyType.Enemy`, so it gets the
      same green dot. The royal blue meant for unknown mobs is never used.
- [ ] **The settings page does not say when the radar is gone**. `NetworkSettingsHandler.load()` does not catch a failed
      fetch, so the page keeps the last capture state and throws on every 5 s poll.
- [ ] **Resource cell names repeat for screen readers**. "T4 E1" appears in the static and the living grid of a family,
      and nothing names the grid. A `role="group"` labelled by the grid heading would tell them apart.
- [ ] **The dark fill behind the map never paints**. `DrawImageMap` in `MapsDrawing.js` reads `ctx.width`, which a 2D
      context does not have, so the area outside the map stays transparent. It should read `ctx.canvas.width`.
- [ ] **Two colors for the same PvP type on the radar page**. A safe zone is green in the zone box (`PVP_MARKS` in
      `RadarRenderer.js`) and blue in the Route section under it (`PVP_COLORS` in `RadarPictures.js`). Red differs too.
- [ ] **The notice for missing game data has no style**. `DatabaseLoader.js` adds it with classes no stylesheet defines, on
      top of the toast that says the same.

### Capture and server

- [ ] **A network card that disappears still shows as active**. The capture loop retries a failed read for ever, so the
      settings page and the console count the card as running while nothing comes in. When the card comes back, the radar
      does not reopen it. Restarting the radar does.
- [ ] **A saved network card that is gone is not listed**. `GET /api/network/interfaces` builds its rows from the cards
      present now, so a card saved in `network.json` vanishes from the page instead of showing as unavailable.

### Platforms

- [ ] **macOS** (#182). No official build. One user runs the radar there by typing the build commands by hand, another saw
      no traffic (#151). An open question, not a commitment.

### Testing

- [ ] **End-to-end suite**. Start the binary, drive a browser, check that the WebSocket connects and that an injected
      entity shows. Page navigation is covered only by unit tests and a manual pass today.
- [ ] **Anonymizer leaves some identity data**. `tools/anonymize-pcap/` does not touch the per-player entries of
      `AccessStatus` `[4]`, nor byte arrays: NewCharacter `[7]`, `[9]`, `[52]` (16 bytes) and `[16]`, `[17]` (8 bytes) keep
      their values in three player fixtures: `spawn.json`, `faction-spawn.json` and `naked-spawn.json`. A few long names cut
      between two packets stay readable, and the fixture test refuses them. Field indexes are fixed numbers a patch can
      shift: check every new fixture with `tools/photon-strings/`.
- [ ] **Tests that make up what they could read**. Older tests of `_PlayersHandler.test.js` fake the PvP type of a zone
      instead of reading the real zones database. `mockSettings` in `_RadarRendererHud.test.js` falls back to `false`, `500`
      and `1` instead of the registry defaults.
- [ ] **A picture test can run out of time**. On a busy machine, the dungeon and Mists entrance case of
      `_RadarScale.test.js` goes past 5 seconds, 2 runs out of 12.
- [ ] **`photon-dump` registers id 0 for a primary without the correlation key**. `extract.go` stores
      `photonscan.Int(params[s.CorrelateBy])` even when the key is missing. Guard the primary side and test it.
- [ ] Memory use over very long sessions was never measured.

## Open observations

Not seen yet, or not settled. Each one needs a capture or a look in game before anyone can fix or confirm it.

- **The opening of turbulent Mists, and what they release**. The countdown and the wisp left on the ground come from
  captures. Nobody has watched the radar through an opening yet.
- **Griffin and Veil Weaver**. No capture holds either. The Fairy Dragon of the Mists is confirmed by one (2026-09-03), and
  the other two come from the same list of names.
- **A group boss lair**. Solo lairs were seen in game. The group one is tested with a made-up message only.
- **A shark**. Its tile is tested with a made-up message only.
- **Fire Dragon countdown**. No capture lists one, so its marker shows no time.
- **How long a released power core or wisp stays on the ground**. Event 486 carries the time it appeared in `[11]`, not
  the time it goes, so it has no countdown. Needs a capture that stays next to one nobody picks up.
- **An unlocked standard chest** (#29). `NewLootChest` carries the rarity at `[21]`, -1 until the unlock, and the radar
  reads a missing `[21]` as not revealed. `UpdateLootChest` leaves its rarity out when it is 0. If `NewLootChest` does the
  same, a standard chest already unlocked shows "?" instead of green. Every chest in the captures carries `[21]`, none
  with 0.
- **Shortcuts of the Route**. Captures hold the Realmgate, the free journey and the S.A.F.E. portal of Thetford only, and three paid
  journeys. The others come from the game data.
- **The camp in the middle of Eye of the Forest and Eldersleep**. The ground of both zones was never checked in game. In Inis
  Mon, which has the same layout, six rides were, but none took the north gate or the four bridges of the camp.
- **A way that must go through an enemy**. The red part of the line was checked with a made-up enemy: no capture holds one that
  blocks the only way.
- **Daily resource hotspots** (#212). The game marks them on its map once the player is near. Event 604 names the place
  (`[0]`, a slot of the zone file) and its state (`[1]`), not the resource, so a hotspot and a mob camp look the same.
- **Enchant of a listed treasure animal** (#212). The radar reads `[3]` of event 284 as the enchant of deposits and of
  animals. Captures prove it for deposits. One animal listed with 0 was met with no enchant, none listed above 0 was met.
- **Rarity of a feu follet**. The radar shows `NewMob` `[34]` as E0 to E4. One portal with the value 2 was noted as Uncommon
  in game. Needs captures that pair a value with the rarity the game shows.
- **Mists events nobody reads**. 520 `NewMistsImmediateReturnExit`, 522 `NewMistsStaticEntrance` and 531
  `MistsEntranceDataChanged` reach the page. What they could add to the radar is not known. In captures, 531 `[2]`
  repeats the closing time the portal already had.
- **PvP type of a Knightfall Abbey or a random dungeon the radar was started in**. It stays unknown until the player leaves,
  unless the page saw the entry. The captures hold one abbey and two random dungeons, and nothing in them tells it.
- **Resource Mists**. The game data holds eight smaller plans for them (`MISTS_100` to `MISTS_203`). No capture holds
  such a Mist, so they are not in `zones.json` and these Mists show no map.
- **Event 38**. `NewSimpleHarvestableObject`, one node in a short form, never showed up in captures. The radar does not route
  it.
- **Hits merged per frame**. "Merge updates per frame" puts the last event 6 of a frame in the place of the first one. An event
  7 or 91 between the two would then win with an older health. In captures, two events 6 of one entity share a frame once in
  2062, with no other health event between them.

## Tech debt

- **A radar started with the world map open can take the wrong zone**. It cannot know that the world map is already open, so it
  takes the map picked there for the one of the player. It is right again at the next zone change, but a random dungeon entered
  from there keeps the PvP type of the wrong zone.
- **A radar started just as the player enters a Mist can take the Mist before**. Event 521 then comes without its Join, and the
  radar reads the way back in `[2]` as the current place. It lasts until the next zone change. The time between the two
  messages is 0.8 second in all over 34 Mists.
- **What tells the PvP type of a Mist stays in the page that saw it**. When the radar was started inside the Mist, a page
  opened later on another device says that the type is unknown until it meets a wisp or a mob of its own.
- **A mounted player can show up without the badge**. The message on the mount sometimes comes just before the one on the player,
  4 times in 8178 in captures. The radar does not know the player yet and drops it, so the card says nothing until the next
  mount.
- **A bite sound can cut a threat sound across two pages**. The one second of silence after a threat is kept by each page, so a
  phone page with the bite sound on does not know of a threat sound asked by the page of the PC.
- **Open water beside the sea**. With no spot in range, the fishing band gives the freshwater fish. Of the 68 world zones with
  sea, 38 have fresh water too, and nothing in the messages tells which water the float is in.
- **Kernel packet drops are not reported**. The log line went away when several cards could be captured at once. Restoring
  it needs `pcap.Stats` added up across `Manager`, marked `TODO(#91)` in `cmd/radar/main.go`. It would help to tell why a
  capture misses traffic.
- **Every page change redraws every icon**. The `htmx:afterSwap` hook in `base.gohtml` and `Toast.js` pass `nodes` to
  `lucide.createIcons`, which takes `root`, so it scans the whole page.
- **`fishingEnd` never removes a spot**. It reads `FishingFinished` `[0]` as a spot id. No capture holds that event, and
  `[0]` of the start and cancel events is the player. Empty spots already leave the radar through event 360.
- **Stale names in the harvestables code**. `HarvestablesHandler.js` talks about event 38 on the event 39 path, down to the
  log names (`Event38_BatchSpawn`). `_HarvestablesHandler.test.js` cites issue numbers instead of saying what it checks.
- **The potion slot counts as combat gear**. `getAverageItemPower` and the player card both keep slot 8. A potion has no item
  power, so the average is right, but the card shows a potion among the equipment.
- **`components.css` is two rules**, `.scrollbar-thin` and the space icons keep before Lucide draws them. Move both to
  `app.css`, drop the file and its request.
- **Two pictures are never drawn**. `AVALONMINIONCHEST.webp` and `EVENTEASTERCHEST1.webp` in `web/images/Resources/`.

## Permanent limitations

- **Player live positions**. Encrypted by XOR with a KeySync `XorCode` that is itself wrapped in Photon AES. Out of
  scope without a MITM proxy. See [PLAYER_POSITIONS_MITM.md](../technical/PLAYER_POSITIONS_MITM.md).
- **No map in random dungeons**. Their layout changes with each instance. An island entered before the radar started has
  no map either. Turn the map background off in the radar settings panel.
- **Far camps on the map of a Mist**. Each plan has five places that the game fills with a camp, a pond or a special exit,
  differently in each Mist. The server never says in clear with what: the radar finds out from what stands there, within
  about 50 units, and draws plain woods until then.
- **Event 46 timing**. `HarvestableChangeState` can skip sizes or arrive late depending on server batching. The radar
  shows what the wire delivers. See [HARVEST_EVENTS.md](../technical/HARVEST_EVENTS.md).
