# OpenRadar Roadmap

**Last release**: 2.3.0
**Last update**: 2026-12-25

## Detection systems status

| System | Status | Notes |
|---|---|---|
| Resources | working | family from the node's `harvestables.xml` position, count from the game data yields, T1-T8 with enchants, render-time filter gate. A node stays until the game removes it (#100) |
| Mobs | working | typeIds re-anchored after the 2026-06-29 patch. Named non-portal mobs route to the hostile list since #160. Mists bosses (#127) and world bosses drawn with their portrait, one filter per world boss family |
| Players | working | faction, guild, alliance, equipment and item power. Ignore list gates the alerts since #161. Positions are never drawn, see permanent limitations |
| Zones | working | PvP type drives the alert gate. Roads of Avalon and the Mists forced to black |
| Mists | working | Solo and Duo portals with rarity and closing countdown, feu follets, wisp cages, Knightfall Abbey, closing countdown of the current Mist (#170) |
| Dungeons | working | per-type filters (Solo, Group, Corrupted, Hellgate, solo and group boss lairs since #125), per-enchant E0-E4 on Solo and Group. Avalonian families and per-difficulty filters still missing |
| Chests | working | coloured by rarity (#29), "?" icon while the rarity is not revealed, then its colour; an emptied chest leaves the radar |
| Treasures | working | Hidden Treasures and other breakable chests drawn with their portrait, not as enemies (#212). Rich deposits carry a halo and follow the resource checkboxes. The zone list (event 284) points to far treasures from the edge of the radar, with a countdown for what is not open yet. What a power core or turbulent Mists release (event 486) shows until it is picked up. The fixed resource areas of the zone show too |
| Fishing | working | spots told apart by kind (#217) with the catches left. Tile and rare fish odds follow the zone tier, not shown in the Mists, whose tier the radar does not know. No capture holds a shark yet |

## Backlog

### Detection

- [ ] **Dungeons database** (`DungeonsDatabase.js`) for Avalonian families and per-difficulty filters.
- [ ] **Event 38 is not routed**. `NewSimpleHarvestableObject` (one node, short form) never showed up in captures so
      far. Route it once a capture holds one.
- [ ] **HarvestFinished `[8]` is not read**. Event 61 carries the node's charge level after a harvest. The radar waits
      for event 46, which always followed with the same value in captures.
- [ ] **End-of-fishing state** and fishing zones on the radar. `fishingEnd` reads `FishingFinished` `[0]` as a spot id. No
      capture holds that event, and `[0]` of the start and cancel events is the player.
- [ ] **Mists event routing**. Codes 520 `NewMistsImmediateReturnExit`, 522 `NewMistsStaticEntrance`,
      525 `NewMistsWispSpawn` and 531 `MistsEntranceDataChanged` reach the frontend and no handler consumes them. They
      carry the Mists cluster id.

### Maps

- [ ] **Background fill behind the map draws nothing**. `DrawImageMap` in `MapsDrawing.js` reads `ctx.width`, which a 2D
  context does not have, so the area outside the map stays transparent.
- [ ] **Knightfall Abbey entered before the radar started answers safe**. Its PvP type comes from the zone the Mists were
  entered from, which the radar has not seen, so no hostile player raises an alert there.

### Platforms

- [ ] **macOS** (#151) and **Android** (#126). Both are open questions, not commitments. libpcap availability and
      permission models differ enough that neither is a port of the Windows path.

### Testing and stability

- [ ] **End-to-end suite**. Boot the binary, drive a browser, assert the WebSocket connects and an injected entity
      renders. Documented for a long time, never written. The SPA lifecycle regressions it would catch are currently
      covered only by unit tests and a manual pass.
- [ ] Memory profile over very long sessions.
- [ ] **Mocked zone answers in `_PlayersHandler.test.js`**. Sixteen older tests fake `zonesDatabase.getPvpType` as red,
      four as black, and the top-level `beforeEach` defaults it to safe, instead of reading the real zones database
      through `loadRealZonesDatabase`.
- [ ] Black Zone portal transitions sometimes drop the cluster id.
- [ ] **Resource matrix cell names repeat**. "T4 E1" appears on every resource grid with nothing naming the grid. A
      `role="group"` labelled by the grid heading would tell them apart.
- [ ] **HUD test mock fallbacks**. `mockSettings` in `_RadarRendererHud.test.js` falls back to literal values (`false`,
      `500`, `1`) for unset keys instead of `registryDefault(key)`.
- [ ] **Harvestable test titles cite issue numbers**. `_HarvestablesHandler.test.js` names #30 and #32 in comments and
      one title. Reword when these tests next change.
- [ ] **`photon-dump` registers id 0 for a primary without the correlation key**. `extract.go` stores
      `intFromParam(params[CorrelateBy])` even when the key is missing, so a follow-up whose key is 0 is kept. Guard the
      primary side and test it.
- [ ] **Anonymizer misses two identity fields**. `tools/anonymize-pcap/` leaves the name-like string at event 30 `[6]`
      and the per-player entries of event 210 `[4]`. It also picks fields by fixed codes and indexes, which a patch can
      shift. Check every new fixture with `tools/photon-strings/`. Byte arrays pass through untouched too: NewCharacter
      `[7]` and `[9]` (16 bytes) and `[16]`, `[17]` (8 bytes) keep their values in `players/spawn.json`.

## Open observations

Findings from PR cycles that need pcap-backed investigation before anyone can fix them.

- **Chest spawn without a rarity** (#29). `NewLootChest` carries the rarity at `Parameters[21]`, -1 until the unlock. The
  radar reads a missing `[21]` as not revealed. Needs a capture holding a chest without it.
- **Daily resource hotspots** (#212). The game marks them on its map once the player is near. Event 604 names the place
  (`[0]`, a slot of the zone file) and its state (`[1]`), not the resource, so a hotspot and a mob camp look the same.
- **A listed mob can move** (#212). `MinimapPositionMarkers` (447) sends new positions for the id of a listed mob: 68 of
  them for one power crystal, up to 44 units from its first spot. The radar keeps the first one until the mob is near.
- **How long a released power core or wisp stays on the ground**. Event 486 carries the time it appeared in `[11]`, not
  the time it goes, so it has no countdown. Needs a capture that stays next to one nobody picks up.
- **A released power core or wisp is lost when the radar page is reloaded or reopened**. Event 486 comes once, and the server
  keeps only the zone list (284) for a page that connects.
- **Fire Dragon countdown**. No capture lists one, so its marker shows no time.
- **Enchant of a listed treasure animal** (#212). The radar reads `[3]` of event 284 as the enchant of deposits and of
  animals. Captures prove it for deposits only: the one listed animal, `[3]` = 1, was never seen up close. Needs a
  capture of a treasure animal listed, then met.
- **Feu follet rarity slot**. Every fixture sample is Common (`Parameters[33]=0`). Live play shows an Uncommon portal
  labelled as such in game, so the rarity is carried somewhere. Needs a multi-rarity capture.
- **Smuggler cages on the wisp cage layer**. `NewCagedObject` also announces `SHARED_CAGED_SMUGGLER` (seen with
  `Parameters[5]=0`), and `WispCageHandler` adds every cage it receives, so a smuggler cage draws as a wisp cage.
- **Mists cluster rarity**. Zone-level rarity lives in the `ChangeCluster` operation response `Parameters[3]` byte
  array, last byte. Plumbing it needs a Mists capture with the opcode 41 response and a cluster-rarity store.
- **Alert gate on unknown zones** (#65, closed but the behaviour stands). `zonesDatabase.getPvpType` falls back to
  `safe` for a zone it does not know, and `isPlayerThreat` returns false for `safe`, so a hostile in an unmapped zone
  fires nothing. Asserted as current behaviour in `_PlayersHandler.test.js`.
- **Opcode semantics drift**. Four call sites in `EventRouter.js` treat an upstream opcode differently from its
  upstream name: event 590 logged as `key_sync`, request 21 kept as a pre-Protocol18 Move fallback, response 35 handled
  as a map change with debounce, response 137 a probably-dead character-stats branch. Each needs a capture to settle.
- **`Parameters[103]` hashtable parse** (#57, closed). `map.isBZ` now derives from `zonesDatabase`, which is the right
  long-term path. The raw hashtable at `Parameters[103]` is still not parsed, in case something later needs the value.
- **`getAverageItemPower` slot filter**. It keeps `index <= 4 || index === 8`. Slot 8 is the potion slot, verified
  against 10390 equipment arrays. Potions carry no item power so the average is unaffected, but the renderer draws a
  potion icon in the equipment strip because of it.

## Tech debt

- **`NewHTTPServer` parameter list**. Ten parameters. Move to `NewHTTPServer(cfg HTTPServerConfig)` before the next
  piece of wiring lands.
- **Aggregate `pcap.Stats` across handles**. The per-30s kernel-drop log line went away when the multi-interface
  manager replaced the single capturer. Restoring it needs `Manager.Stats() map[string]*pcap.Stats`. Marked in
  `cmd/radar/main.go` as `TODO(#91)`. Useful for diagnosing capture loss in the field.
- **TUI banner for the awaiting state**. When every interface fails to open at boot, a warn log is the only signal.
  The settings page shows the state, the terminal dashboard does not.
- **`alreadyIgnoredPlayers`**. Dead field on `PlayersHandler`, nothing populates it. The ignore gate reads the setting
  the page actually writes (#161). Remove the field.
- **Players page init is inline**. `players.gohtml` passes an inline `init` to `registerBoundPage` that fills the alert
  sound field and binds its preview button. Page logic should live in a module, like `initSettingsPage`.
- **Two owners for page arrival init**. `registerBoundPage` calls `reinitCurrentPage()` while `PageController` also
  inits on `DOMContentLoaded` and `htmx:afterSettle`. Every page now goes through `registerBoundPage`, which aborts the
  previous activation before it binds again, so listeners no longer double: the players preview button fires once per
  click after three SPA round trips. The init callback can still run twice on a full load, which only matters for init
  code with effects outside the abort signal. Radar `initRadar` is guarded by `isInitialized`. The reported "first click
  on the radar settings collapse does not stick" did not reproduce: it came from writing `localStorage` directly past
  the `settingsSync` cache, or from clicking during the HTMX swap before the binder ran. Fix is still one owner for
  the arrival init.
- **`/api/settings/server-logs`**. Replaced by `/api/settings/logging` in 2.2. The old path returns 404 with no
  compatibility shim. Noted in case an old bug report mentions it.
- **An event that makes a handler throw is replayed on every frame**. `WebSocketEventQueue.flush()` empties the queue only
  after its loop, so a throw leaves every event of the frame in place and the next flush delivers them again. Read in the
  code, no such event seen in the captures.
- **Dead PiP resize listener**. `PictureInPictureManager.js` listens for `canvasSizeChanged` on `document`, while
  `RadarSettingsPanel.js` dispatches it on `window`. Harmless because `compositeFrame` resyncs the size every frame.
  Delete the listener.
- **`NetworkSettingsHandler.load()` has no try/catch**. Its two fetches are not guarded, so an unreachable backend
  throws an unhandled `TypeError` on every 5 s poll tick. `apply()` and `refresh()` already wrap their fetch in
  try/catch, `load()` does not.
- **`initRadar` concurrent re-entry**. `isInitialized` (`Utils.js`) is set true only after the `DatabaseLoader.load()`
  await resolves. Two overlapping calls to `initRadar` both pass the guard and run the setup twice, leaking the first
  call's intervals.
- **`Utils.js` binds a `#button` click handler that nothing renders**. No template defines an element with that id, so
  the listener is dead code.
- **Player card health label and colour go stale**. When the card key is unchanged, `updateSectionPlayers` only
  resizes the health bar, so the `%` text and the bar colour keep their first-render values.
- **`PlayersHandler.enforceMaxSize` has no caller**. The list is already capped at spawn time in
  `handleNewPlayerEvent`; the method is exercised only by its own test. Same for `MobsHandler.enforceMaxSize`.
- **Stale comments in `HarvestablesHandler.js`**. Several still talk about size changes and about event 38 on the event
  39 path, where the log is also named `Event38_BatchSpawn`. The `HarvestablesDatabase.js` header still says it
  validates resource types.
- **`HarvestablesHandler` keeps `mobsHandler` and `stats`**. Nothing reads either. Remove both.
- **Resource debug tooltips describe the old model**. ID says "internal type ID" and DB name "mapped from the
  wire type ID". They draw the node's position and its `harvestables.xml` entry name. Needs the settings change loop.
- **Function above CRAP 10**. `cleanupStaleEntities` (34) in `Utils.js`.
- **Radar canvases ignore `devicePixelRatio`**. `RadarSettingsPanel.js` sets each canvas backing store to its CSS size,
  so the radar is blurry on HiDPI screens and under Windows display scaling.
- **`MapsDrawing` background fill reads `ctx.width`**. A 2D context has no `width`, so the dark fill behind the map
  image never paints. It should read `ctx.canvas.width`.
- **`lucide.createIcons({nodes})` re-renders every icon**. The vendored lucide takes `root`, not `nodes`, so the
  `htmx:afterSwap` hook in `base.gohtml` and `Toast.js` fall back to `document` and rescan the whole page.
- **Header PiP icon is a detached node**. `header.gohtml` keeps a reference to `<i id="pipIcon">`, which lucide
  replaces with an `<svg>` on first render. `updatePipButton` then sets `data-lucide` on the detached element, so the
  icon never switches.
- **Unidentified mobs never reach their colour branch**. A mob with no database entry keeps `EnemyType.Enemy`, so
  `getEnemyColor` paints it green like a Normal enemy. The royal blue "unknown" default is never used for them.
- **Knightfall handler test covers a path the router never takes**. `_DungeonsHandler.test.js` feeds the abbey
  entrance (`MISTS_DUNGEON_SOLO_YELLOW` at `Parameters[16]`) to `dungeonEvent`, while `EventRouter` sends every
  `MISTS_DUNGEON` tag to `mistsDungeonHandler.addPortal`.
- **A missing saved adapter is not listed**. `GET /api/network/interfaces` builds its rows from the interfaces present
  now, so an adapter saved in `network.json` that is gone disappears instead of showing as unavailable.
- **Crystal creatures come back on after a direct upgrade from 2.2.4-beta1 or older**. The registry only knows the 2.3.0
  name of the old Crystal Spider choice, not `settingBossCrystalSpider`. Make that name the legacy name of
  `settingEnemiesWorldBossCrystal`, kind `product`, and keep one extra rename row for the 2.3.0 name.
- **The page title in the phone header does not follow the menu**. `header.gohtml` sits outside the swapped content, so
  it keeps the title of the first page loaded until a reload.
- **Template helpers nobody calls**. `FuncMap`, five partial structs, `WithData`, `RenderString`, `HasTemplate` and
  `ListTemplates` in `internal/templates/` have no caller outside their own tests.
- **Small duplicates in the frontend**. `setFloat` and `setNumber` have the same body in `SettingsSync.js`.
  `DrawingUtils.js` draws the same rounded rectangle by hand twice, `ctx.roundRect` does it. `MobsDrawing.js` reads
  `settingDebugEnemiesTypeId` again in three branches that already hold it.
- **`components.css` is one rule**. Only `.scrollbar-thin` is still used. Move it to `app.css`, drop the file and its
  request.
- **Two pictures are never drawn**. `AVALONMINIONCHEST.webp` and `EVENTEASTERCHEST1.webp` in `web/images/Resources/`.

## Permanent limitations

- **Player live positions**. Encrypted by XOR with a KeySync `XorCode` that is itself wrapped in Photon AES. Out of
  scope without a MITM proxy. See [PLAYER_POSITIONS_MITM.md](../technical/PLAYER_POSITIONS_MITM.md).
- **Event 46 timing**. `HarvestableChangeState` can skip sizes or arrive late depending on server batching. The radar
  shows what the wire delivers. See [HARVEST_EVENTS.md](../technical/HARVEST_EVENTS.md).
- **No map in the Mists and in random dungeons**. Their layout changes with each instance. Turn the map background off
  in the radar settings panel.
