# OpenRadar Development Guide

Technical reference for contributors working on OpenRadar's Go backend and JavaScript frontend.

*Last verified against code: 2026-12-27.*

## Architecture overview

OpenRadar is a single-binary Go application that:

- Captures Albion Online network packets (UDP 5056) via `gopacket` and libpcap, on one or more interfaces simultaneously.
- Parses Photon Protocol18 packets into events, requests, and responses.
- Sends parsed data to the browser via a WebSocket on `/ws`.
- Serves the pages (Go templates and HTMX) and their files from embedded assets (`//go:embed`).
- Plays the threat alert sound on the machine it runs on.
- Shows its state in a terminal dashboard.

### Project structure

```
OpenRadar/
├── cmd/radar/                # Entry point, App struct, TUI dashboard wiring
├── internal/
│   ├── audio/                # Alert sound playback
│   ├── capture/              # Multi-interface manager + libpcap workers
│   ├── photon/               # Protocol18 deserializer, event codes, fixtures
│   ├── photonscan/           # Shared decode walk used by the pcap tools
│   ├── server/               # HTTP routes, WebSocket handler, network, logging and alert APIs
│   ├── templates/            # Go templates + HTMX pages (embedded)
│   ├── ui/                   # Bubble Tea TUI dashboard
│   └── logger/               # JSONL structured logging
├── web/                      # Frontend (embedded at build)
│   ├── scripts/              # JavaScript modules (core, handlers, drawings, data, constants, utils)
│   ├── styles/               # Tailwind + DaisyUI sources, fonts
│   ├── images/               # Zone maps, item and spell icons, radar pictures
│   ├── sounds/               # Alert audio
│   └── ao-bin-dumps/         # Game data, minified
├── tools/                    # Go tools (pcap, code generation) + TS asset scripts
├── embed_prod.go             # //go:embed directives (production)
├── embed_dev.go              # empty stand-in, build tag `dev`
└── Makefile
```

## Getting started

### Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Go | 1.27+ | go.mod pins `go 1.27`, toolchain `go1.27.5` |
| Npcap | 1.87+ | Windows packet capture. A Windows build needs no C compiler |
| libpcap | latest | Linux: `apt install gcc libpcap-dev` |
| Node.js | 26+ | CSS build, asset tools, ESLint and Vitest |
| Docker | latest | building the binary of the other OS |
| GNU Make, Bash | any | Git Bash on Windows |

On Linux the alert sound goes through PulseAudio or PipeWire, and falls back to ALSA (`libasound.so.2`). Both are looked
up at run time, so the build needs no audio headers. With neither, the radar runs without sound.

### Quick setup

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar

make install-tools   # air, golangci-lint
npm ci               # frontend tools
make dev             # CSS, vendors, then hot-reload via air
```

Open `http://localhost:5001` in a browser. Launch Albion. Events should start flowing.

`air` rebuilds the binary when a Go file changes. Templates, scripts and styles are read from disk, so reloading the page
is enough. Run `make css-watch` next to it when you add Tailwind classes.

`make install-tools` only prints how to get git-cliff, which `make release` and `make release-dry-run` need.

### LAN access

The radar is reachable from any device on the same LAN. The header of the terminal dashboard shows both URLs, and its log lists one line per LAN address:

```
[HTTP] Server: http://localhost:5001
[HTTP] Server: http://192.168.1.42:5001  (LAN)
[WS] WebSocket: ws://localhost:5001/ws
[WS] WebSocket: ws://192.168.1.42:5001/ws  (LAN)
```

The frontend builds the WebSocket URL from `window.location`, so a phone or second laptop loading `http://<server-ip>:5001` gets a working radar without configuration. Network interfaces, backend logs and pcap recording can only be changed from the PC running the radar. Another device can open Settings, but those controls are disabled, and the server answers 403 to a request that tries anyway.

The sounds, for a threat and for a bite, play on the machine running the radar, never on the machine showing the page. `POST /api/alert/play` hands a file name and a volume to the Go process, which owns the audio device. A LAN visitor sees the preview button work and hears nothing locally. This is deliberate: a browser tab that is not in front cannot be relied on to make a sound, and the player watching the game is on the capture host.

## Build system

### Makefile targets

Common targets:

| Target | Purpose |
|---|---|
| `make dev` | CSS and vendors, then hot-reload via air |
| `make run` | CSS and vendors, then run from disk without hot-reload |
| `make css-watch` | rebuild the CSS when a template or a script changes |
| `make test` | Go tests + Vitest |
| `make lint` | golangci-lint v2 + ESLint |
| `make lint-fix` | lint and auto-fix |
| `make assets` | install deps, build CSS, copy vendors, replace the game data JSON files with their `.gz` |
| `make restore-assets` | undo that last step: `web/ao-bin-dumps/` from git, `*.gz` removed |
| `make update-ao-data` | refresh game data from upstream, then the ground of the zones |
| `make update-ground` | make the ground of the zones again, where it changed |
| `make refresh-assets` | refresh ao-data, icons, spells |
| `make gen-codes` | regenerate Go event/op code mirrors from current JS |
| `make refresh-codes` | overwrite both JS enums from a community enum, then regenerate the Go mirrors. Read [Event and operation codes](#event-and-operation-codes) first |
| `make build-linux` | Linux binary, native on Linux, Docker elsewhere |
| `make build-windows` | Windows `.exe`, native on Windows, Docker elsewhere |
| `make all-in-one` | full release artifacts (both binaries, READMEs, checksums), then `restore-assets` |
| `make release-dry-run` | full build plus generated `RELEASE.md` for review |
| `make release` | full build, then tag, push the tag and create a draft GitHub release (requires `TAG=x.y.z`) |
| `make clean` | remove `dist/`, `tmp/` and the `.gz` files |

Run `make assets` for a release build only. The Go server reads the `.gz` files, the tests read the JSON files it deletes.

A pushed version tag also starts `.github/workflows/release.yml`. It lints, tests, builds both binaries, adds the icon and
version details to the Windows one, and creates a draft release.

### Asset embedding

`embed_prod.go` (package `assets`) wires the frontend into the Go binary:

```go
//go:embed all:web/images web/scripts all:web/ao-bin-dumps all:web/sounds all:web/styles all:internal/templates
var Files embed.FS
```

`cmd/radar/main.go` hands the server either `assets.Files` or, with `-dev`, the same tree on disk. `embed_dev.go`
carries the `dev` build tag and leaves `Files` empty, for faster builds. The missing `all:` on `web/scripts` is
load-bearing: Go embed's default rule drops `_`-prefixed paths, which is why every test file is named
`_<name>.test.js`. A CI guard in `.github/workflows/ci.yml` rejects unprefixed `*.test.js`, and `embed_prod_test.go`
walks the embed FS to confirm nothing leaked.

`web/styles/tailwind.css` is generated, not committed. `make assets`, `make dev` and `make run` build it.

### Linux capability

Packet capture without root needs one capability, `cap_net_raw`:

```bash
sudo setcap cap_net_raw=eip dist/OpenRadar-linux-amd64
```

A new build or a copy of the file loses it.

## Backend internals

### Entry point (`cmd/radar/main.go`)

`App` centralizes the runtime: logger, HTTP server, WebSocket handler, capture manager, Photon parser, TUI dashboard. The
working directory holds `network.json` and `logs/`. Boot flow:

1. Parse CLI flags (`-dev`, `-ip`, `-version`).
2. `capture.EnumerateInterfaces()` lists the interfaces. The radar exits when it fails, which is what happens on Windows without Npcap.
3. `capture.MigrateIPTxt` converts a legacy `ip.txt`, then `capture.ReadConfig(appDir)` loads `network.json`.
4. `bootInterfaces` picks the interfaces: the one of `-ip` or the saved ones, and the defaults when none of them is there.
5. `newApp` builds the logger with `cfg.Logging.ServerLogsEnabled`, so the first events are routed without waiting for the frontend. It also builds the WebSocket handler, the HTTP server and the parser.
6. `manager.Reconfigure(target)` opens the interfaces. One that fails is a warning, the others go on.
7. If `cfg.Logging.PcapRecording`, `manager.StartRecording("./logs/captures")`.
8. The HTTP server starts in the background and the dashboard takes the terminal. When the dashboard cannot run, the radar goes on until Ctrl+C.
9. `q` or Ctrl+C in the dashboard stops the radar, `r` stops it and boots again. `shutdown` closes the capture, the logger, then the server, within 10 seconds.

### Multi-interface capture (`internal/capture/`)

The manager owns an active capturer set keyed by interface name. `Reconfigure` adds and removes capturers in a single critical section, additions before removals so the radar never loses every handle during a swap. See `docs/technical/CAPTURE_INTERFACES.md` for the architecture, categorization rules, and ExitLag NDIS LWF behavior.

### Photon parser (`internal/photon/`)

| File | Purpose |
|---|---|
| `packet.go` | entry point (`ReceivePacket`): Photon header, commands, reassembly of fragmented messages |
| `received_commands.go` | the last 4096 numbered messages: the game sends one again until it is acknowledged, the radar reads it once |
| `deserializer.go` | Protocol18 values, events, requests and responses |
| `events.go` | post-processing: Albion code in `[252]` or `[253]`, positions of `Move` |
| `readers.go` | readers for the number, string and compressed formats |
| `types.go`, `typecodes.go` | message structs with their JSON tags, Protocol18 type codes |
| `eventcodes/` | Go mirror of `web/scripts/utils/EventCodes.js` (generated) |
| `operationcodes/` | Go mirror of `web/scripts/utils/OperationCodes.js` (generated) |

#### Event and operation codes

`web/scripts/utils/EventCodes.js` and `OperationCodes.js` are the source of truth, the Go packages are generated from them.
A game update can insert or remove a code, and every code after it moves. When some features stop working after an update
while others look fine, look here first.

1. Correct both JS files against the current game version.
2. Compare them line by line with both community enums, fetched from their repositories: `EventCodes.cs` and `OperationCodes.cs` of [StatisticsAnalysis](https://github.com/Triky313/AlbionOnline-StatisticsAnalysis) (`src/StatisticsAnalysisTool/Network/`) and of [AFMDataClientCore](https://github.com/JPCodeCraft/AFMDataClientCore) (`src/AFMDataClient.Core/Protocol/AlbionDataAvalonia.Shared/`). The enums are positional, so checking a few names proves nothing. They can lag behind the game: a difference is a question, not an answer.
3. `make gen-codes` rebuilds both Go packages.
4. `make test` catches dispatch regressions.
5. Cut the fixtures again from a capture made after the update. Fixtures from before it carry the old codes, and tests that pass on them say nothing about the live game.

`make refresh-codes` takes a shortcut: it downloads the StatisticsAnalysis enums, overwrites both JS files with them, then
runs `gen-codes`. Corrections made by hand are lost, and if that enum is behind the game, the radar is too. Read the whole
`git diff` before you keep the result.

### HTTP server (`internal/server/http.go`)

Single server on port 5001 handling both HTTP and WebSocket:

| Route | Purpose |
|---|---|
| `/`, `/home`, `/players`, `/resources`, `/enemies`, `/chests`, `/dungeons`, `/ignorelist`, `/settings` | SPA pages (Go templates). `/home` is the radar |
| `/ws` | WebSocket upgrade, for pages of the radar only |
| `/images/` | static assets |
| `/scripts/`, `/styles/`, `/ao-bin-dumps/` | static assets with gzip variants |
| `GET /api/network/interfaces`, `GET /api/network/state` | available interfaces, current capture |
| `POST /api/network/interfaces`, `POST /api/network/refresh` | choose the interfaces, list them again. Host only |
| `GET /api/settings/logging` | backend logs and pcap recording state |
| `POST /api/settings/logging` | change them. Host only |
| `POST /api/alert/play` | play a sound, body `{"file": "pop.wav", "volume": 0.5}` |

Host only means the PC running the radar: the `hostOnly` wrapper lets through a loopback caller, and a caller whose address
is the one it connected to. Anyone else gets 403.

Every `/api/` route also goes through `http.NewCrossOriginProtection`, which refuses a write sent by a page of another
site. The WebSocket upgrade refuses another origin too.

`/images/Items/` and `/images/Spells/` fall back to `_default.webp` on a miss, so an unknown item id renders a
placeholder instead of a broken image.

Production mode embeds assets. `-dev` mode reads them from the working directory and parses the templates again on every
page, so it only runs from a checkout of the repo.

### Caching contract

`embed.FS` reports a zero modtime, so there is no `Last-Modified` to revalidate against. With a cache duration, a browser
would keep the data of the previous release at the same URL after an upgrade. So everything is revalidated:

| Response | Headers |
|---|---|
| static assets | `Cache-Control: no-cache` plus a build-scoped `ETag` (`version-buildTime`, distinct `-gz` variant), 304 when it matches |
| HTML pages | `Cache-Control: no-cache`, `Vary: Hx-Request` |
| `/api/**` | `Cache-Control: no-store` |

There is no ETag in `-dev` mode, nor when the build carries no version, which is the case for a bare `go build`. Use
`make build-windows` or `make build-linux` (they pass `-ldflags -X main.Version=...`) when testing anything cache-related.

### WebSocket (`internal/server/websocket.go`)

Messages go out in batches, at most one every 16 ms:

```json
{"type": "batch", "messages": [{"code": "event", "dictionary": {"code": 1, "parameters": {"0": 12345, "252": 29}}}]}
```

The outer `code` is the kind of message: `event`, `request` or `response`. The Albion code is in the parameters, `252` for an event and `253` for the other two. Pages only send their logs back, up to 1 MB a message.

The handler refuses a page past 100, and drops one that holds up a send for more than a second. Sending takes the read lock, removing the failed pages takes the write lock. On shutdown it sends what is waiting, then a close message.

The game sends the zone treasure list (event 284) on zone entry and on change only. The handler keeps the last one and sends it to each page that connects later.

Before that list, a page that connects gets one message of type `zoneTrail`, with the same `messages` as a batch: what led to the current zone, oldest first (`zone_trail.go`). It starts again at each ChangeCluster (41) or Join (2) response that names a zone of the world, so a Mist keeps the zone it was entered from. The page plays them in this order. When they hold the zone it shows, it plays only what came after the last time the player entered it, and keeps what it has learned there. An empty list says that the program has not seen any zone yet: the page forgets the one it had.

Until the first ChangeCluster or Join response, a Mist included, the trail holds every map request (197) and every list of the world map (141). The page finds in them the first map opened with the world map closed: it is the zone of the player. The program does not choose, so a page that connects later takes the same one as a page that saw them live.

## Frontend internals

### SPA navigation

HTMX swaps page partials without full reloads. Pages call `registerBoundPage(name, {init, destroy})` from `SettingControls.js`, which starts the page through `PageController` and binds its `data-setting` controls. `registerBoundPage` hands `init` an AbortController `signal`. Page modules attach their listeners with `{signal}`, and leaving the page aborts it, which removes them all. The back and forward buttons of the browser reload the page.

### WebSocket client

`web/scripts/core/WebSocketManager.js` opens the connection, and tries again after 1 to 30 seconds when it is lost. `buildWsUrl` in `web/scripts/utils/wsUrl.js` builds the URL from `window.location`:

```js
export function buildWsUrl(loc = window.location) {
    const scheme = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${scheme}//${loc.host}/ws`;
}
```

This is what makes LAN access work without configuration. `WebSocketEventQueue.js` parses, coalesces hot events (Move 3, HealthUpdate 6, RegenerationHealth 91), and flushes on requestAnimationFrame. A hidden tab gets no animation frame, so there it flushes at once: alerts still come. Coalescing is the `settingDebugWsCoalescing` setting.

The game opens a new server connection for each zone and sends the first spawns just before the Join response, which clears every list. From the opening (operation 0 response) to the Join response, the queue holds events, for 5 seconds at most.

`EventRouter.js` dispatches each event on `Parameters[252]` to the matching handler. Operations dispatch on `Parameters[253]`.

### Handlers and drawings

Every handler stores entities in an Array accessed via `.find()`, never a Map, and has a `Clear()` that empties it: `clearHandlers` in `Utils.js` calls it on every handler on a zone change and when the radar page closes.

Players, mobs, wisps, chests, dungeons, fishing spots and wisp cages hold `lastUpdateTime`, renewed by `touch()` on every update. Their handlers have a `cleanupStaleEntities(maxAgeMs)`. `Utils.js` calls it every minute and drops what got no update for 30 minutes. Harvestables and treasures have neither: a harvestable leaves when the game removes it, when the player is too far, or on a zone change, and treasures follow the list the game sends.

Handler skeleton:

```js
class XHandler {
    constructor() { this.entityList = []; }
    addEntity(id, ...) {
        const existing = this.entityList.find(e => e.id === id);
        if (existing) return existing.touch();
        this.entityList.push(new Entity(id, ...));
    }
    Clear() { this.entityList = []; }
    cleanupStaleEntities(maxAgeMs = 120000) {
        const now = Date.now();
        this.entityList = this.entityList.filter(e => (now - e.lastUpdateTime) < maxAgeMs);
    }
}
```

Handlers have no `destroy()`. Listeners and repeating timers belong to the page, which releases them through its `signal` or its own `destroy`.

Drawing skeleton: extends `DrawingUtils`. `interpolate(entities, lpX, lpY, t)` is inherited and calls `interpolateEntity` per entry. The paint method is `invalidate(ctx, entities)` in the chests, harvestables, wisps, mobs and players drawings, `draw(ctx, entities)` in the others. `RadarRenderer.js` calls each by its own name. The paint method reads settings via `settingsSync.getBool(...)` and draws via inherited `DrawCustomImage`, `drawFilledCircle`, `transformPoint`. Every size goes through `getScaledSize`, so pictures and text follow the zoom, the radar size and the icon size. The trace behind the player is the exception: its dots follow the radar size only.

Page registration: in the page gohtml `<script>`, dynamic-import `registerBoundPage` from `SettingControls.js` and call `registerBoundPage('<name>', {init, destroy})`. The script runs on a full load and after every swap, and that call is the only thing that starts a page. `PageController` ends the page before the next swap. The page script may add classes and styles to any element: `base.gohtml` tells htmx not to put back the ones of the template.

Adding a setting:

1. Add its row to `ROWS` and its name and tooltip to `TEXTS` in `web/scripts/utils/SettingsRegistry.js`. Type `'filter'` when it picks what the radar, the player list or the log shows, or what raises an alert (a checkbox, written by the All and Clear buttons), `'bool'` for any other choice (a switch).
2. Write `<div data-row="<key>"></div>` in the page template, in a group of its kind: a group holds filters only or switches only. `SettingRows.js` builds the control, the name and the info icon, `SettingControls.js` binds them.
3. If the radar draws something for it, add its picture or color to `LEGENDS` in `SettingLegends.js`. A test asks for one on every filter, the log areas aside. Pictures shared with the drawings live in `web/scripts/constants/RadarPictures.js`.
4. Read it in the handler or the drawing with `settingsSync`. A test refuses a setting that no code reads.
5. Add the row to the outline of its page in `PAGES` of `_SettingPages.test.js`, and a filter to the list of `_SettingsRegistry.test.js`.

Adding a page:

1. Add its entry to `DefaultNavItems` in `internal/templates/data.go`. The menu, the title and the route come from it.
2. Write `internal/templates/pages/<name>.gohtml` and add its line in `layouts/content.gohtml`. A page with its own `init` also gets a `scripts/<name>` template and a line in the second list of that file. Without one, the last branch registers the page.
3. Describe its sections, groups and rows in `PAGES` of `web/scripts/utils/_SettingPages.test.js`. The test fails until you do.

Look of the pages, the same everywhere:

| Part | Use |
|---|---|
| Page | `setting-page`, a `page-head` with the title and one line under it, then sections |
| Section | `<section data-section="<open key>" data-icon="<icon>">`. It folds and remembers it. Group titles are `h3` |
| Group of settings | `setting-grid` (3 columns), `setting-grid-short` (4), `setting-grid-tight` (5), `setting-grid-long` (2, long rows). Add `setting-gallery` when a row has many pictures. `setting-list` for a setting on its own |
| Resource pictures, tabs, All and Clear, info icon, picture alone | `data-matrix`, `data-tabs` with `data-panel`, `data-presets`, `data-info`, `data-legend` |
| Note, highlighted message, tag | `setting-note`, `setting-callout`, `setting-tag` |
| Buttons, fields, lists | `btn btn-sm text-note`, `input input-sm`, `select select-sm`. One `btn-primary` per page at most |
| Spacing, text | `s3` `s5` `s8` `s13` `s21` `s34` `s55`, `text-note` `text-body` `text-section` `text-page` |

Tests refuse a spacing or a text size off this scale, a group outside the grids, a button or a field of another size, a class name assembled from pieces. A page works from 320 px wide, with rows at least 44 px high.

Imports:

| What | Pattern |
|---|---|
| Singleton (`settingsSync`, `imageCache`) | `import settingsSync from './utils/SettingsSync.js'` (default) |
| Class (`DrawingUtils`) | `import {DrawingUtils} from './utils/DrawingUtils.js'` (named) |
| Log areas (`CATEGORIES`) | `import {CATEGORIES} from './constants/LoggerConstants.js'` (named) |
| Logger | global `window.logger?.debug(CATEGORIES.X, 'event', {data})` |
| Database | global `window.itemsDatabase`, `window.mobsDatabase`, `window.harvestablesDatabase`, `window.spellsDatabase`, `window.treasuresDatabase`. `ZonesDatabase.js` exports its instance: `import zonesDatabase from './data/ZonesDatabase.js'` |

Files by feature:

| Feature | Handler | Drawing |
|---|---|---|
| Players | `PlayersHandler.js` | `PlayersDrawing.js`, which draws nothing: the game encrypts their positions. `PlayerListRenderer.js` fills the list |
| Mobs / living | `MobsHandler.js` | `MobsDrawing.js` |
| Static resources | `HarvestablesHandler.js` | `HarvestablesDrawing.js` |
| Chests | `ChestsHandler.js` | `ChestsDrawing.js` |
| Dungeons | `DungeonsHandler.js` | `DungeonsDrawing.js` |
| Fishing | `FishingHandler.js`, which also follows the own cast | `FishingDrawing.js`, with the odds of `data/FishOdds.js` |
| Wisp cages | `WispCageHandler.js` | `WispCageDrawing.js` |
| Mists wisps (feu follets) | `MobsHandler.mistList` (shared) | `MistsWispDrawing.js` |
| Knightfall Abbey | `DungeonsHandler.js` | `DungeonsDrawing.js` |
| Treasures of the zone, resource areas | `TreasuresHandler.js`, areas from `zones.json` | `TreasuresDrawing.js` |
| Route to a destination | `RouteHandler.js`, with `ZoneRoute.js`, `GroundRoute.js` and `StillLine.js` of `data/`. See [ROUTE.md](../technical/ROUTE.md) | `RouteDrawing.js`, and `TreasuresDrawing.js` for the sign of the next exit |
| Trace behind the player | `TraceHandler.js` | `TraceDrawing.js` |
| Map background | (no handler) | `MapsDrawing.js` |
| Network settings | `NetworkSettingsHandler.js` | (no drawing) |

Canvas layers (`CanvasManager.js`): `mapCanvas` (background), `drawCanvas` (entities), `ourPlayerCanvas` (arrow of the player, drawn again only when it turns or when the radar changes size), `uiCanvas` (zone, stats, threat border). Layer order is bottom to top.

### Settings persistence

Each browser keeps its own settings in `localStorage`. Code reads and writes them through `settingsSync` only: it takes the default and the bounds from `SettingsRegistry.js`, and tells the other tabs of the same browser about a change. `SettingsMigration.js` renames the keys left by older versions.

The backend holds the network and logging settings, in `network.json`:

- `GET /api/network/interfaces` lists the capture interfaces on the settings page, `GET /api/network/state` says which ones are ticked.
- `GET /api/settings/logging` sets the backend logs and pcap recording switches.
- `POST /api/network/interfaces` and `POST /api/settings/logging` write `network.json` atomically via `capture.MutateConfig` and apply the runtime change.

## Testing

### Go tests

```bash
go test ./...
go test -race ./...
```

Real Photon payloads live in `internal/photon/testdata/` as small `.pcap` fragments. Tests read them via `gopacket` at test time and assert on decoded events.

Capture procedure for new fixtures:

1. `tcpdump -i <iface> -w capture.pcap 'udp port 5056'` during a live session.
2. Anonymize via `tools/anonymize-pcap`. It rewrites MAC, IP and timestamps. It also decodes the capture, collects the values of the parameters known to carry a nickname, a guild name, an alliance tag, typed text, an account identifier or a machine model, and masks each of them with `X` wherever it appears, so other players are covered too, not only you. Add `--scrub-string` for anything the field table does not cover, or `--no-scrub` to keep the payloads as they are. Flags come before the two paths. The run prints a replacement count per value, and a zero means the value was never found.
3. Audit the result with `tools/photon-strings`, which lists every string the capture carries grouped by message kind, Albion code and parameter index. A name still readable there means the field table needs a new entry.
4. Extract per-scenario fragments via `tools/photon-dump` (outputs both pcap fragments and WS-level JSON fixtures matching EventRouter dispatch format). The scenarios are listed in its `scenarios.go`:

   ```bash
   go run ./tools/photon-dump -in capture.anon.pcap -out-go internal/photon/testdata -out-js web/scripts/__fixtures__/ws
   ```

5. Commit the small anonymized fragment.

### Frontend tests

Vitest 5.x with happy-dom 21.x (NOT jsdom). Tests are co-located next to source as `_<name>.test.js`. The underscore prefix is mandatory: `embed_prod.go` uses `//go:embed web/scripts` (without `all:`) so Go embed's default rule excludes `_*.test.js` from the production binary. The TypeScript tools have theirs in `tools/_<name>.test.ts`, run by the same command.

```bash
npm test
npm run test:watch
npm run test:coverage
```

Fixtures: `web/scripts/__fixtures__/ws/<handler>/<scenario>.json`, derived from real Photon captures via `tools/photon-dump`. Synthetic fixtures are allowed for scenarios not observable in the corpus (stale cleanup with `Date.now()` offset, settings injection).

Real game data must back every test that touches the database layer. Load it via `web/scripts/__fixtures__/realDatabases.js` (`installRealDatabasesOnWindow()`). Mocked database answers hide the class of bugs where the mock lies in sync with a wrong assertion.

### End-to-end

None yet. An end-to-end suite that boots the binary and drives the browser is on the roadmap, not in the repo. Until it
lands, SPA lifecycle regressions are caught by the handler and renderer unit tests plus a manual pass.

## Common tasks

### Add a new event handler

1. Check the event code in `web/scripts/utils/EventCodes.js`. If it is missing or wrong, follow [Event and operation codes](#event-and-operation-codes).
2. Write the failing test using a pcap-derived fixture under `web/scripts/__fixtures__/ws/<handler>/`.
3. Implement the handler in `web/scripts/handlers/<X>Handler.js` following the skeleton above.
4. Add a case in `web/scripts/core/EventRouter.js` `onEvent`.
5. Implement the drawing in `web/scripts/drawings/<X>Drawing.js`.
6. In `initRadar` of `Utils.js`, create the handler and the drawing, and add them to `namedHandlers` and to the drawings given to `RadarRenderer`.
7. Add the drawing to `update` and `render` of `RadarRenderer.js`. The order in `render` is the order of the layers, first at the bottom.

### Update game data

```bash
make update-ao-data       # JSON dumps from upstream, then the ground of the zones
make update-ground        # the ground of the zones alone
make download-icons       # item icons
make download-spells      # spell icons
make refresh-assets       # all of the above
```

The zone maps in `web/images/Maps/` are committed files, no command refreshes them. One WebP per zone file, named after
its prefix (`TNL-001.webp`), square, north down, covering the `bounds` of the zone in `zones.json`.

The ground of the zones in `web/ao-bin-dumps/ground/`, which the Route reads, is committed already compressed. A release
does not make it again: after a game update, run `make update-ao-data`, run the tests and commit, then release. See
[ROUTE.md](../technical/ROUTE.md#refresh-the-data).

No target refreshes the fish odds (`RARE_SHARES` and `RARES_BY_BIOME` in `web/scripts/data/FishOdds.js`). After a game
update, compare them with the `T<n>_FISHING_ZONE_*_BASE_*_LOOT` lists of `loot.xml` in ao-bin-dumps: common fish share what
the rares leave, over the tier of the zone and the two below. Cities, islands and the inside of a hideout have lists of
their own (`FISHING_ZONE_*CITY_LOOT`, `_ISLAND_LOOT`, `_HIDEOUT_LOOT`), equal to tier 4 for a city and tier 2 for the others.

### Add a new HTTP API

Write it in its own `internal/server/<feature>_api.go`, with a `Register` method:

```go
func (a *MyAPI) Register(mux *http.ServeMux) {
    mux.HandleFunc("GET /api/my-endpoint", a.handleGet)
    mux.HandleFunc("POST /api/my-endpoint", hostOnly(a.handlePost))
}
```

Then create it in `NewHTTPServer` and register it on `apiMux` in `setupRoutes`, both in `http.go`. Routes on `apiMux` get
the `no-store` header and the cross-origin check. Wrap in `hostOnly` anything that changes the PC running the radar.

## Troubleshooting

### "Failed to enumerate interfaces" (Windows)

The radar exits with this when it cannot load Npcap. Install it from https://npcap.com.

### "libpcap.so.0.8: cannot open shared object file" (Linux)

Install the libpcap package. If your distribution names the library `libpcap.so.1`, link it under the name the binary
asks for, as shown in the [README](../../README.md#linux).

### "You don't have permission to perform this capture on that device" (Linux)

The radar starts, but the settings page says "Capture not running".

```bash
sudo setcap cap_net_raw=eip dist/OpenRadar-linux-amd64
```

Or run with `sudo` (not recommended).

### Hot-reload not working

```bash
go install github.com/air-verse/air@latest
```

`make install-tools` covers air and golangci-lint.

### Live test shows no change after editing JS

Go embed serves the JS that was present at the last `go build`. Either run with `make dev` or `make run` (both read from disk) or rebuild the binary.

### Phone on LAN cannot reach the radar

- Check that the firewall of the host allows inbound TCP 5001.
- Check the `(LAN)` URL in the header of the terminal dashboard. It is the first one only: the log and Settings > Network list them all. If there is none, no adapter that is up has a private IPv4 address (`10/8`, `172.16/12`, `192.168/16`).
- WebSocket URL is built from `window.location`, so a misrouted DNS or proxy can produce the symptom.

## Performance notes

Three mechanisms keep a long session from degrading:

- `ImageCache` evicts least-recently-used entries per cache once `MAX_RESOURCES` or `MAX_MAPS` is passed.
- `WebSocketEventQueue` coalesces the hot events (Move 3, HealthUpdate 6, RegenerationHealth 91) and flushes on
  `requestAnimationFrame`, so a burst cannot outrun the render loop.
- Leaving a page aborts its `signal`, which removes its listeners, and runs its `destroy`. The one of the radar page stops
  the game loop and the timers, closes the WebSocket and drops the handlers.

The game loop draws at 30 frames per second at most.

Binary size, measured on 2026-12-27 with `-ldflags "-s -w"`: 232 MB, of which about 190 MB are the zone maps.
