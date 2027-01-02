# Player detection and display

How OpenRadar tracks and shows other players within the limits the Albion protocol allows.

*Last verified against code: 2027-01-01.*

## Overview

Players are detected from `Event 29 NewCharacter`. The handler reads the nickname (`Parameters[1]`), guild (`[8]`),
health (`[22]`) and its maximum (`[23]`), equipment ids (`[40]`), spell ids (`[43]`), alliance (`[51]`) and faction flag
(`[53]`).

Live positions are XOR-encrypted on the wire, so `PlayersDrawing.invalidate` is a deliberate no-op and no
player is ever drawn on the radar canvas. Players surface in the players list instead, through
`PlayerListRenderer.js`. See [PLAYER_POSITIONS_MITM.md](./PLAYER_POSITIONS_MITM.md) for why.

## Detection

| Source | Code | Outcome |
|---|---|---|
| `NewCharacter` | 29 | spawn, nickname, guild, alliance, equipment ids, spell ids, faction flag, current HP at `Parameters[22]` and max HP at `Parameters[23]` |
| `Leave` | 1 | despawn |
| `HealthUpdate` | 6 | current HP at `Parameters[3]`, left out at 0 |
| `HealthUpdates` | 7 | several hits in one message, current HP is the last entry of `Parameters[3]` |
| `CharacterEquipmentChanged` | 90 | equipment ids at `Parameters[2]`, spells are not read |
| `RegenerationHealthChanged` | 91 | current and max HP at `Parameters[2]` (left out at 0) and `Parameters[3]` |
| `RegenerationHealthEnergyComboChanged` | 95 | same keys as 91, seen on mobs only |
| `RegenerationPlayerComboChanged` | 96 | same keys as 91 |
| `Mounted` | 210 | mounted while `Parameters[2]`, the item id of the mount, is there. It is absent when the player gets off |
| `ChangeFlaggingFinished` | 364 | faction change, id at `Parameters[0]`, new faction at `Parameters[1]` |

`Move` (3) is routed but not used for players: it updates mobs and Mists wisps. Player coordinates in the `Move` blob are
encrypted anyway, so the radar has nothing to read from it.

A `NewCharacter` for a player already listed brings the card up to date, health included. It does not say whether the player
is mounted: for a player who appears on a mount, the game sends `Mounted` beside it.

A player leaves the list on `Leave`, on a zone change, when the program was started again, or after 30 minutes without any
event (`ENTITY_MAX_AGE` in `Utils.js`).

## Display

The faction flag drives both the list badge and the threat decision.

| `faction` | List badge | Meaning |
|---|---|---|
| 0 | `Passive`, success colour | not flagged for PvP |
| 1-6 | faction city name, info colour | faction warfare flagged, the value is the city |
| 255 | `Hostile`, error colour | hostile |

In a black zone every player is listed as `Hostile`, whatever the flag, and only `settingPlayersHostile` filters the list.
Everywhere else the flag decides, also where the PvP type is unknown.

Colours are DaisyUI semantic tokens, not fixed hex values, so they follow the active theme.

Toggles on the players settings page: `settingPlayersDetect` master switch, plus `settingPlayersPassive`,
`settingPlayersFaction` and `settingPlayersHostile` per flag. `settingPlayersShowEquipment`, `settingPlayersShowSpells`,
`settingPlayersShowGuild`, `settingPlayersShowTotalIp`, `settingPlayersShowMounted` and `settingPlayersShowHealthBars`
control what each card carries. The health bar is there from the spawn, and a player at 0 has none.
`settingDebugPlayersIds`, on the Settings page, adds the entity id.

`settingPlayersMaxDisplayed` (1 to 100, 50 by default) caps the list. `getPlayersByType` fills it with hostile players
first, then faction players, then passive ones, so a full list never hides a hostile player behind a passive one.

`PlayersHandler` tracks players up to a fixed cap of 100 regardless of `settingPlayersDetect`: turning detection off
stops the list, the counts, and every alert, but the handler keeps building state underneath so nothing needs to
re-sync when detection comes back on. A player who arrives past the cap is not tracked and raises no alert.

## Alerts

`PlayersHandler.triggerThreatAlert` runs on two paths: every `NewCharacter`, and a change of flag (364) that makes a known
player a new threat. Both go through the same gate, `isAlertThreat`: `settingPlayersDetect` is on, the player is tracked, is
not ignored, and is a threat for the PvP type of the place.

**Ignore gate.** `isIgnored` reads the `settingIgnoreList` setting the ignore list page writes and matches on
nickname, guild or alliance, trimmed and case insensitive. Blank entries never match, so a stray empty line cannot
mute every threat. Ignored players still render in the list. Only the alert, and the border pulse, are suppressed:
`getThreatPlayers` excludes ignored players, so ignored players also do not pulse the border.

**Zone gate.** `isPlayerThreat(faction, pvpType)`:

| `pvpType` | Threat |
|---|---|
| `safe` | never |
| `unknown` | only `faction === 255` |
| `yellow`, `red` | `faction === 255`, and the players of an Enemy faction |
| `black` | every player |

**Enemy factions.** Six filters, `settingAlertFactionMartlock` to `settingAlertFactionCaerleon`, on by default and saved by
each browser like every setting. A player flagged for a ticked city is a threat in yellow and red zones. `FACTIONS` in
`RadarPictures.js` ties each flag to its city, its crest and its setting. The badge of the card does not change.

`zonesDatabase.getPvpType` gives the type: the `pvpType` of the zone in `zones.json`, with two exceptions. Every
`TUNNEL_*` zone (Roads of Avalon) is `black`. A Mist, a Knightfall Abbey or a random dungeon takes its type from the way it
was entered, and a Mist also from what stands in it: see [MISTS_DETECTION.md](./MISTS_DETECTION.md#pvp-type-of-a-mist).

The type is `unknown` in an unknown zone, in a zone that is not in `zones.json`, and in a Mist, a Knightfall Abbey or a random
dungeon when nothing has told it yet. `RadarRenderer.renderZoneInfo` then writes `Alerts only for hostile players` in the zone box,
also when `settingRadarHudZoneInfo` is off.

On a zone change, `WebSocketEventQueue` holds the first spawns until the Join response (5 seconds at most), so they are
judged with the type of the new zone.

`getThreatPlayers` stays independent of the Passive, Faction and Hostile display filters: a player can be filtered
out of the list and still trigger the flash, sound and border.

When both gates pass, the alert flashes the screen (`settingAlertFlash`) and plays a sound (`settingAlertSound`). The
red border (`settingAlertBorder`) pulses for as long as `getThreatPlayers` returns someone.

The sound plays on the PC that runs the radar, through `POST /api/alert/play`. `settingAlertSoundFile`,
`settingAlertSoundVolume` and `settingAlertSoundCooldown` (500 ms by default) set it. The first failure shows a warning
toast, the next ones only go to the log. A hidden tab handles events as they arrive, without waiting for an animation
frame, so the sound is not delayed.

**What alerts again.** For a player already in range, the flash and the sound come back when:

- `NewCharacter` comes again and the player is still a threat.
- The player turns hostile, anywhere but in a safe zone. It counts even if the player was a threat before.
- The player joins an Enemy faction in a yellow or red zone, and was not a threat just before.

Nothing else brings them back. When the zone or its PvP type becomes known, when a city is ticked or when detection is turned
on, the players already there count for the border only.

## Unknown zone

The radar does not know its zone when it was started in the middle of one: `map.id` is -1. The first map the player opens in
the game then names it, through the `GetClusterMapInfo` request (197). A map opened while the world map is open does not
count, because it can be the one of any zone: `SubscribeToCluster` (141) lists zone names while the world map is open, and
none when it closes.

`EventRouter.learnZone` sets the zone and keeps every list. From then on, map requests change nothing until the program is
started again. If that first map was the one of another zone, for example because the world map was already open when the
radar started, the radar is right again at the next zone change.

The program sends what led to the zone to each page that connects: see
[DEV_GUIDE.md](../dev/DEV_GUIDE.md#websocket-internalserverwebsocketgo).

### Faction alarms

`FACTIONS` in `RadarPictures.js` maps each faction id (1–6) to its setting, `settingAlertFactionMartlock` to
`settingAlertFactionCaerleon` (all on by default). `isPlayerThreat` requires the player's own faction toggle before an
alert fires for them; hostile (255) and passive (0) players are unaffected by the toggles.

When the threat is faction-flagged, `playThreatSound(faction)` plays `settingAlertFactionSoundFile` (enum from the
`ALERT_SOUNDS` catalog, default `player.wav`) at `settingAlertFactionSoundVolume` (float, min 0 max 1 step 0.05, unit
`%`) instead of the main alert sound settings. Hostile players keep `settingAlertSoundFile` / `settingAlertSoundVolume`.

The sound picker lives on the Players settings page under **Faction alarms**, with its preview button wired through
`data-preview-sound="faction"`.

## Player record shape

```javascript
{
  id: 12345,
  nickname: 'PlayerName',
  guildName: 'GuildName',
  allianceName: 'Alliance', // null without one
  faction: 0,             // 0 passive, 1-6 faction city, 255 hostile
  posX: 0,                // always 0, positions are encrypted
  posY: 0,
  hX: 0,                  // interpolation target, unused while drawing is disabled
  hY: 0,
  currentHealth: 850,     // from the spawn, then events 6, 7, 91 and 96
  initialHealth: 1000,    // maximum, from the spawn, then events 91 and 96
  equipments: [],         // item ids, resolved through itemsDatabase, null when the spawn carries none
  spells: [],             // spell ids, resolved through spellsDatabase, null when the spawn carries none
  mounted: false,         // until event 210 carries a mount
  detectedAt: <ms>,
  lastUpdateTime: <ms>    // required for cleanup
}
```

`Player.getAverageItemPower` averages the item power of the slots it keeps (`index <= 4 || index === 8`), without the
items that have none. The card shows the icons of the same slots.

## Files

| File | Purpose |
|---|---|
| `web/scripts/handlers/PlayersHandler.js` | detection, ignore list, alert gate, state |
| `web/scripts/core/PlayerListRenderer.js` | player cards, badges, gear and spell icons |
| `web/scripts/core/EventRouter.js` | zone of the player, flag, health and mount events |
| `web/scripts/data/ZonesDatabase.js` | PvP type of the zone |
| `web/scripts/constants/RadarPictures.js` | `FACTIONS`: flag, city, crest and setting of each faction |
| `web/scripts/drawings/PlayersDrawing.js` | interpolation only, `invalidate` is a no-op |
| `web/scripts/utils/RadarRenderer.js` | threat border, flash on the canvas, zone box and its warning |
| `web/scripts/utils/AlertSound.js` | asks the Go process to play the threat sound, and the sound of a fishing bite (plays locally in the Android WebView, where the Go player is a stub) |
| `internal/server/alert_api.go` | `POST /api/alert/play` |
| `internal/audio/player.go` | native playback, one sound at a time |
| `internal/templates/pages/players.gohtml` | settings UI |
| `internal/templates/pages/ignorelist.gohtml` | ignore list management |
| `internal/photon/events.go` | leaves out the `Move` positions that decode to no number, as those of players do |
