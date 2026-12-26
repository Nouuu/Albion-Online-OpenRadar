# Logging and pcap recording

How OpenRadar routes its log output and records raw network traffic.

*Last verified against code: 2026-12-27.*

## Output channels

Logs are split by source and severity into four directories under `logs/`.

| Source | Level | `sessions/` | `debug/` | `errors/` | Conditions |
|---|---|---|---|---|---|
| Backend Go | DEBUG | yes | no | no | gated by `serverLogsEnabled` |
| Backend Go | ERROR | yes if gate on | no | yes (always) | `errors/` is always-on |
| Frontend (WebSocket) | DEBUG/INFO/WARN | no | yes | no | gated by frontend `settingLogToServer` |
| Frontend (WebSocket) | ERROR/CRITICAL | no | yes | yes | same gate; errors copied to `errors/` |

The backend writes few entries: one DEBUG `Event_<code>` per game event, with its code and its number of parameters, and an ERROR when a page fails to render. An ERROR lands in two files at once when the session gate is on: `sessions/` for chronological context, `errors/` for the list of what went wrong. The duplicate is intentional. `errors/` for backend stays always-on so an error leaves a trace even when file logging is otherwise off.

The messages of the terminal dashboard (`logger.PrintInfo`, `PrintWarn` and so on: servers, interfaces, parsing errors) are shown there only. They go to no file.

The frontend never writes to `sessions/`, the backend never writes to `debug/`.

## File naming

| Directory | File | Rotation |
|---|---|---|
| `sessions/` | `session_<YYYY-MM-DDTHH-MM-SS>.jsonl` | one per backend start, created with its first entry |
| `debug/` | `front_<YYYY-MM-DDTHH-MM-SS>.jsonl` | one per backend start (timestamp pairs with the session), created with its first entry |
| `errors/` | `errors_<YYYY-MM-DD>.log` | daily |
| `captures/` | `capture_<YYYY-MM-DDTHH-MM-SS>_<sanitized-iface>.pcap` | one per recording start, one per active capturer |

## Configuration

`logs/` and `network.json` both sit in the working directory of the radar. `network.json` is the source of truth. Two boolean toggles live under the `logging` key:

```json
{
  "captureInterfaces": [...],
  "logging": {
    "serverLogsEnabled": false,
    "pcapRecording": false
  }
}
```

A `network.json` without the `logging` key keeps working: defaults are `false` for both fields.

## Boot flow

1. `cmd/radar/main.go` calls `capture.ReadConfig(appDir)`, then `bootInterfaces` picks the persisted interfaces, an auto-selected default, or leaves the manager waiting for the settings page.
2. `Config.Logging.ServerLogsEnabled` is passed through `newApp` to `logger.New("./logs", enabled)`. The constructor takes the boolean so the first events are routed correctly without waiting for the frontend to push a value.
3. `Config.Logging.PcapRecording` is read after `Manager.Reconfigure` returns. If true, `Manager.StartRecording("./logs/captures")` runs before the servers and the dashboard start.
4. If pcap recording start fails at boot, `main.go` logs a `[PKT]` warning, leaves the runtime in non-recording state, and writes `pcapRecording: false` back to `network.json` so the UI reflects reality.

## HTTP API

Two endpoints, both at `/api/settings/logging`:

- `GET` returns `{"serverLogsEnabled": bool, "pcapRecording": bool}`, read live from the logger and the recorder, not from `network.json`.
- `POST` accepts a partial body; missing fields keep their value. Successful POST writes `network.json` atomically via `capture.MutateConfig`, applies the runtime change (logger `SetEnabled` or recorder `StartRecording`/`StopRecording`), and responds with the new full state.

`POST /api/settings/logging` is host-only: a wrapper accepts loopback callers and a remote whose IP equals the connection's local IP, ignores forwarding headers, and otherwise answers 403 "Only the PC running the radar can change this." The cross-origin check on `/api/` also refuses a POST sent by a page of another site. `GET` stays open to every device on the LAN.

`MutateConfig` reads, mutates, and writes under a single critical section, so a logging toggle never wipes `captureInterfaces` and a network reconfigure never wipes `logging`. A lock shared with the interfaces handler also keeps the two from applying at the same time.

## In-process pcap recording

`Capturer.StartRecording(dir)`, `StopRecording()`, `IsRecording()` are exposed on each capturer. `Manager.StartRecording`/`StopRecording`/`IsRecording` propagate to all active capturers and remember the recording-enabled flag so future capturers added by `Reconfigure` start recording too.

`Manager.StartRecording` is all or nothing: calling it while already recording is a no-op, and if one capturer fails to start, the Manager stops recording on every capturer and resets its state. The settings handler then writes `pcapRecording: false`, so the next start does not try to record again; if that write fails, its error is appended to the 500 body. The interfaces handler writes the same `false` after a `Reconfigure` that leaves the Manager not recording.

Each active capturer writes its own pcap file. Filename uses the capturer's interface name sanitized through a `[^A-Za-z0-9_-]` to `_` regex. Its time is to the second, so a start-stop-start cycle on the same interface produces two distinct files, unless both starts fall in the same second.

`processPacket` writes to the recorder under a mutex when `recordWriter != nil`. The file holds what the capture filter lets through: UDP with source or destination port 5056. Packets are written with their original capture metadata (timestamp from the gopacket frame, full snaplen, link type from the live handle) so the output is replayable through `pcap.OpenOffline`.

`Capturer.Close` cancels the read loop, stops the recording, then closes the libpcap handle.

## Frontend behavior

On settings page load, `BackendLoggingToggles` (`web/scripts/utils/BackendLoggingToggles.js`) fetches `/api/settings/logging` and sets the two switches from the backend response. A `change` event on either switch calls `POST /api/settings/logging` with the partial body. When the POST fails, a message shows the reason and the switches go back to what the backend reports. The frontend never writes the persisted state directly; the backend is the source of truth. On a device that is not the host, both switches render disabled with "Only the PC running the radar can change this." When the backend does not answer, they are disabled with "Cannot reach the radar PC".

The Settings page carries the logging-related controls in two places:

- Settings > Logs: `settingLogLevel`, the four destinations (`settingLogToConsole`, `settingLogToServer`,
  `settingDebugBackendLogs` and `settingDebugPcapRecording`, the last two host-only) and the eight areas.
- Settings > Debug: `settingDebugWsCoalescing`, and the Export debug data button. It downloads a JSON file with the
  settings (the ignore list left out), the state of the two backend toggles and the browser details.

What each key does:

- `settingLogToConsole`: print frontend logs in the browser DevTools console.
- `settingLogToServer`: send frontend logs to `logs/debug/`.
- `settingDebugBackendLogs`: save backend Go logs to `logs/sessions/` (errors always go to `logs/errors/` regardless).
- `settingDebugPcapRecording`: record raw network capture to `logs/captures/`.

The note under the destinations reads: "Logs go to `logs/sessions/`, `logs/debug/` and `logs/errors/`. Backend errors are always saved in `logs/errors/`, browser errors only while Save browser logs is on."

## Frontend log API

The frontend log call site:

```javascript
window.logger?.debug(CATEGORIES.PLAYERS, 'EquipmentUpdated', { playerId, nickname, slotCount });
```

`Logger.shouldLog(level, category)` in `web/scripts/logger.js` is the single filtering point. `settingLogLevel` sets the minimum level; below it, everything is dropped except CRITICAL, and at level OFF CRITICAL is dropped too. DEBUG and INFO also need their category enabled through `settingLogCategory<Area>`, read from `settingsSync` on every call, so a change applies at once. A passing entry is printed to the console when `settingLogToConsole` is on, and queued for `logs/debug/` when `settingLogToServer` is on. The queue flushes over the logger's own WebSocket connection, open only while `settingLogToServer` is on, every 5 seconds or at 200 buffered entries, whichever comes first. While that connection is down, entries are not kept.

The backend buffers both streams too, and writes them every 2 seconds, or at once when 500 browser entries wait. Lines for `errors/` are written right away.

## Operational notes

- pcap files at 24 bytes are not corrupt: that is the pcap-global header alone, written when recording starts but no Albion UDP 5056 packet was observed during the recording window.
- A recording carries the names of the players around you. Run it through `tools/anonymize-pcap` before you share it.
