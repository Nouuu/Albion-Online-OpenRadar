# Player detection and display

How OpenRadar tracks and shows other players within the limits the Albion protocol allows.

*Last verified against code: 2026-12-27.*

## Overview

Players are detected from `Event 29 NewCharacter`. The handler reads the nickname (`Parameters[1]`), guild (`[8]`),
equipment ids (`[40]`), spell ids (`[43]`), alliance (`[51]`) and faction flag (`[53]`). It reads no health field at spawn.

Live positions do not. They are XOR-encrypted on the wire, so `PlayersDrawing.invalidate` is a deliberate no-op and no
player is ever drawn on the radar canvas. Players surface in the players list instead, through
`PlayerListRenderer.js`. See [PLAYER_POSITIONS_MITM.md](./PLAYER_POSITIONS_MITM.md) for why.

## Detection

| Source | Code | Outcome |
|---|---|---|
| `NewCharacter` | 29 | spawn, nickname, guild, alliance, equipment ids, spell ids, faction flag, no health read |
| `Leave` | 1 | despawn |
| `HealthUpdate` | 6 | current HP at `Parameters[3]` |
| `CharacterEquipmentChanged` | 90 | equipment ids at `Parameters[2]`, spells are not read |
| `RegenerationHealthChanged` | 91 | current and max HP at `Parameters[2]` (left out at 0) and `Parameters[3]` |
| `RegenerationHealthEnergyComboChanged` | 95 | same keys as 91, seen on mobs only |
| `RegenerationPlayerComboChanged` | 96 | same keys as 91 |
| `Mounted` | 210 | mounted flag |
| `ChangeFlaggingFinished` | 364 | faction change, id at `Parameters[0]`, new faction at `Parameters[1]` |

`Move` (3) and `HealthUpdates` (7) are routed but not used for players: `Move` updates mobs and Mists wisps,
`HealthUpdates` updates mobs. Player coordinates in the `Move` blob are encrypted anyway, so the radar has nothing to
read from it.

A player leaves the list on `Leave`, on a zone change, or after 30 minutes without any event (`ENTITY_MAX_AGE` in
`Utils.js`).

## Display

The faction flag drives both the list badge and the threat decision.

| `faction` | List badge | Meaning |
|---|---|---|
| 0 | `Passive`, success colour | not flagged for PvP |
| 1-6 | faction city name, info colour | faction warfare flagged, the value is the city |
| 255 | `Hostile`, error colour | hostile |

In a black zone every player is listed as `Hostile`, whatever the flag, and only `settingPlayersHostile` filters the list.

Colours are DaisyUI semantic tokens, not fixed hex values, so they follow the active theme.

Toggles on the players settings page: `settingPlayersDetect` master switch, plus `settingPlayersPassive`,
`settingPlayersFaction` and `settingPlayersHostile` per flag. `settingPlayersShowEquipment`, `settingPlayersShowSpells`,
`settingPlayersShowGuild`, `settingPlayersShowTotalIp`, `settingPlayersShowMounted` and `settingPlayersShowHealthBars`
control what each card carries. The health bar appears once an event has carried the health and its maximum (91 or 96).
`settingDebugPlayersIds`, on the Settings page, adds the entity id.

`settingPlayersMaxDisplayed` (1 to 100, 50 by default) caps the list. `getPlayersByType` fills it with hostile players
first, then faction players, then passive ones, so a full list never hides a hostile player behind a passive one.

`PlayersHandler` tracks players up to a fixed cap of 100 regardless of `settingPlayersDetect`: turning detection off
stops the list, the counts, and every alert, but the handler keeps building state underneath so nothing needs to
re-sync when detection comes back on. A player who arrives past the cap is not tracked and raises no alert.

## Alerts

`PlayersHandler.triggerHostileAlert` runs on two paths: every `NewCharacter`, and a faction change that turns a known
player hostile. Both paths go through the same gate (`isAlertThreat`), which also requires a known map id and
`settingPlayersDetect` to be on; turning detection on does not retroactively alert on players already tracked.

**Ignore gate.** `isIgnored` reads the `settingIgnoreList` setting the ignore list page writes and matches on
nickname, guild or alliance, trimmed and case insensitive. Blank entries never match, so a stray empty line cannot
mute every threat. Ignored players still render in the list. Only the alert, and the border pulse, are suppressed:
`getThreatPlayers` excludes ignored players, so ignored players also do not pulse the border.

**Zone gate.** `isPlayerThreat(faction, pvpType)`:

| `pvpType` | Threat |
|---|---|
| `safe` | never |
| `yellow`, `red` | hostile (255) and faction-flagged (1-6) players; faction-flagged players only alert when their own faction alarm toggle is on |
| `black` | every player |

`zonesDatabase.getPvpType` gives the type: the `pvpType` of the zone in `zones.json`, with two exceptions. Every
`TUNNEL_*` zone (Roads of Avalon) is `black`. A Mist or a Knightfall Abbey takes its type from how it was entered, see
[MISTS_DETECTION.md](./MISTS_DETECTION.md#pvp-type-of-a-mist).

An unknown zone resolves to `safe`, so a hostile in an unmapped zone fires nothing. That behaviour is asserted as-is in
`_PlayersHandler.test.js` and tracked in [TODO.md](../project/TODO.md).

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

### Faction alarms

Faction-flagged players (`faction` 1–6) raise alerts in yellow/red zones when their own toggle is on. `FACTION_ALARM_KEYS`
maps faction id to `settingAlertFactionMartlock`, `settingAlertFactionLymhurst`, `settingAlertFactionBridgewatch`,
`settingAlertFactionFortSterling`, `settingAlertFactionThetford`, `settingAlertFactionCaerleon` (all default `true`).
`isAlertThreat` requires the player's own faction alarm before an alert fires for it; hostile (255) and passive (0)
players are unaffected by the toggles.

When the threat is faction-flagged, `playThreatSound(faction)` plays `settingAlertFactionSoundFile` (enum from the
`ALERT_SOUNDS` catalog, default `player.wav`) at `settingAlertFactionSoundVolume` (float, min 0 max 1 step 0.05, unit
`%`) instead of the main alert sound settings. Hostile players keep `settingAlertSoundFile` / `settingAlertSoundVolume`.

The settings live on the Players settings page under **Faction alarms**, matching `faction-alert.png`: one toggle per
faction city plus the faction sound picker row with its preview button (`#previewFactionSound`).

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
  currentHealth: 850,     // 0 until the first health event
  initialHealth: 1000,    // maximum, 0 until event 91 or 96
  equipments: [],         // item ids, resolved through itemsDatabase, null when the spawn carries none
  spells: [],             // spell ids, resolved through spellsDatabase, null when the spawn carries none
  mounted: false,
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
| `web/scripts/data/ZonesDatabase.js` | PvP type of the zone |
| `web/scripts/drawings/PlayersDrawing.js` | interpolation only, `invalidate` is a no-op |
| `web/scripts/utils/RadarRenderer.js` | threat border, flash on the canvas |
| `web/scripts/utils/AlertSound.js` | asks the Go process to play the threat sound (plays locally in the Android WebView, where the Go player is a stub) |
| `internal/server/alert_api.go` | `POST /api/alert/play` |
| `internal/audio/player.go` | native playback, one sound at a time |
| `internal/templates/pages/players.gohtml` | settings UI |
| `internal/templates/pages/ignorelist.gohtml` | ignore list management |
| `internal/photon/events.go` | leaves out the `Move` positions that decode to no number, as those of players do |
