# Multi-interface capture

How OpenRadar selects, opens, and switches network interfaces for packet capture.

*Last verified against code: 2026-12-27.*

## Why multi-interface

Albion traffic can change route while the game runs. Toggling ExitLag, switching between WiFi and Ethernet, starting a VPN, or simply unplugging the cable all redirect UDP 5056 to a different host interface. Capturing on a single handle keyed by IP loses the stream every time. The radar holds a manager that can listen on several handles at once, each with its own goroutine, and add or remove handles at runtime.

## Storage

`network.json` is the source of truth. It sits in `appDir`, the working directory of the radar: the folder it is started from.

```json
{
  "captureInterfaces": [
    {"name": "\\Device\\NPF_{ABC}", "description": "Wi-Fi"},
    {"name": "\\Device\\NPF_{DEF}", "description": "Realtek PCIe GbE Family Controller"}
  ],
  "logging": {...}
}
```

An interface is identified by its `name`, not by its IP. The `description` is there for whoever reads the file. A legacy `ip.txt` is converted at boot: the IP is resolved to a `{name, description}` via `pcap.FindAllDevs()`, written to `network.json`, then `ip.txt` is deleted. It is deleted without a conversion when `network.json` already has interfaces, or when no interface holds that IP, which logs a warning.

## Manager

`internal/capture/manager.go` owns the active capturer set.

- `NewManager(parentCtx)` creates the manager with no active capturers.
- `OnPacket(handler)` registers the single shared callback. It must be set before the first `Reconfigure`. Each capturer calls it from its own goroutine, so `handlePacket` in `main.go` takes a lock around the parser. The parser does not look at sequence numbers: a packet seen on two interfaces is decoded and sent to the pages twice. Only a repeated fragment of a message still being put back together is dropped.
- `Reconfigure(target []NetworkInterface)` diffs against the current set:
  - For names in target but not active: open a new `pcap.Handle`, install BPF, start a goroutine.
  - For names active but not in target: cancel the goroutine, close the handle.
  - For names in both: leave untouched.

  Additions happen before removals so the radar never has zero capturers during a swap. An interface that fails to open does not stop the others: the error names the ones that failed.
- `StartRecording(dir)`, `StopRecording()`, `IsRecording()` propagate to every active capturer and remember the recording-enabled flag so future capturers added by `Reconfigure` start recording too.
- `State()` returns a snapshot for the HTTP API: a status (`running` or `awaiting_interfaces`), the active interfaces with their category and start time, and the last error of each interface that failed, by name.
- `BytesReceived()` adds up the payload bytes of the active capturers, for the terminal dashboard.
- `Close(ctx)` cancels every goroutine, waits for them until `ctx` ends, then closes the handles. After that, `Reconfigure` returns `ErrClosed`.

## Open and close ordering

- **Open**: enumerate available interfaces, load config, resolve persisted names against the available set, open handles for the resolved subset, install BPF, only then start the read goroutine.
- **Close**: cancel the context first, drain the wait group, only then close the handles.
- **Reconfigure**: take the lock once, compute the diff, perform additions before removals. A removed capturer is cancelled and closed at once. gopacket's `Close` waits for the read in progress.

## Categorization

`internal/capture/categorize.go` tags every interface with one of six categories:

| Category | Match (case-insensitive on `name + " " + description`) |
|---|---|
| `virtual` | virtualbox, vmware, hyper-v, virtual switch, vethernet, teredo, loopback pseudo, software loopback, wi-fi direct, mobile hotspot, `docker<n>`, `br-`, `virbr<n>`, `vmnet<n>`, `veth`, `lo` |
| `exitlag` | exitlag, exit lag |
| `vpn` | vpn, wireguard, wintun, tap-windows, openvpn, `tun<n>`, `tap<n>`, `wg<n>`, `ppp<n>` |
| `wifi` | wi-fi, wifi, wireless, 802.11, `wlan<n>`, `wlp<n>` |
| `ethernet` | ethernet, gigabit, family controller, `eth<n>`, `enp<n>`, `eno<n>`, `ens<n>` |
| `other` | fallback |

`<n>` is a digit. The names between backticks are the ones of Linux. They match at the start of a word only, and `lo` as a whole word. Order matters and first match wins:

- `virtual` first so "Microsoft Wi-Fi Direct Virtual Adapter" does not tag as wifi.
- `exitlag` before `vpn` so the user sees a distinct badge for ExitLag.
- `vpn` before `wifi`/`ethernet` so a VPN over WiFi does not tag as the underlying transport.

macOS names its network cards `en<n>` and gives them no description. Such a card is `wifi` when libpcap flags it wireless, `ethernet` otherwise. The table above does not apply to it. The LAN addresses are read without that flag, so there it ranks as `ethernet`.

`RankCandidates` sorts a list by category priority `ethernet > wifi > exitlag > vpn > virtual > other`. The settings page lists the interfaces in this order. The LAN addresses follow it too, so a host with several adapters announces a real LAN URL before the ones of its virtual adapters.

## Default selection at boot

The boot path auto-selects when it has nothing to open: no `network.json`, no interface saved in it, or none of the saved ones present. It takes every interface that satisfies all three conditions:

- `pcap.FindAllDevs()` returns it with an IPv4 address. The first one counts.
- Category in `{ethernet, wifi, exitlag}`.
- That IPv4 is in RFC1918 (`10/8`, `172.16/12`, `192.168/16`).

The selection replaces the one in `network.json` and the radar logs `Auto-selected <n> interface(s). Change in /settings if needed.` If zero candidates match, the manager enters the `awaiting_interfaces` state and waits for the user to pick from the settings page. The HTTP server keeps running in either case.

`-ip X.X.X.X` replaces the saved selection for this run only: `network.json` is not written. When no interface holds that address, the radar logs a warning and auto-selects, still without writing.

## HTTP API

| Method | Path | Purpose | Restriction |
|---|---|---|---|
| GET | `/api/network/interfaces` | list available interfaces with `{name, description, address, category, isPersisted, isAvailable}` | none |
| GET | `/api/network/state` | `{captureInterfaces: [...], isCapturing: bool, lanAddresses: [...], lastErrors: {name: error}, status: "running"}` | none |
| POST | `/api/network/interfaces` | body `{names: ["..."]}`, runs `Manager.Reconfigure`, then saves the ones that opened | **host-only** |
| POST | `/api/network/refresh` | re-enumerate `pcap.FindAllDevs()`, return new list | **host-only** |

The list holds the interfaces present at boot or at the last refresh, so `isAvailable` is always true and a saved interface that is gone is not in it. A POST with a name out of that list answers 400 and changes nothing. When some interfaces fail to open, the others are kept and saved, and the answer is 500 with the errors.

Both POST routes go through the same `hostOnly` wrapper as the logging settings API: it accepts loopback callers and a remote whose IP equals the connection's local IP, so a phone on the LAN cannot accidentally retarget the host's capture. A rejected call gets 403 "Only the PC running the radar can change this." `X-Forwarded-For` and other forwarding headers are ignored on purpose since OpenRadar does not run behind a proxy. The cross-origin check on `/api/` also refuses a POST sent by a page of another site, even from the host.

`lanAddresses` returns the RFC1918 IPv4 addresses of every interface of the host that is up, loopback left out, whatever its category and whether the radar captures on it or not.

## Failure modes

| Scenario | Behavior |
|---|---|
| `pcap.FindAllDevs()` fails, for example without Npcap | the radar prints `Failed to enumerate interfaces` and exits. |
| Persisted name missing from `pcap.FindAllDevs()` | skipped without a log. If all are skipped, the boot path auto-selects and saves the new selection. |
| `pcap.OpenLive` error on a name | kept in `lastErrors`, others continue. At boot the radar logs `Some interfaces failed to open`, from the settings page the POST answers 500. |
| Read error mid-session (cable unplugged, interface down) | not reported. gopacket retries the read every 5 ms, and the interface stays in the active list. Untick it, apply, tick it and apply again to open a new handle, or restart the radar. |
| No handle open | state is `awaiting_interfaces`. The settings page shows "Capture not running", the terminal dashboard shows `Capture: (awaiting)`. |
| `Reconfigure([])` | every handle is stopped, state goes to `awaiting_interfaces`. The empty selection is saved, so the next start auto-selects. |

The settings page reads `/api/network/interfaces` and `/api/network/state` again every 5 seconds.

## ExitLag NDIS LWF

What the radar sees depends on the redirection method of ExitLag, in its Settings > Advanced options > Redirection method. With WFP, the default, Npcap does not see the game traffic. The user has to pick NDIS (legacy), and the settings page of the radar says so.

With NDIS (legacy), ExitLag works as a NDIS Lightweight Filter rather than a virtual adapter. Three cases are addressed by multi-interface capture:

- **Below NPF in the stack**: pcap sees the original game-server-bound traffic on the host's physical interface. Covered.
- **Above NPF**: pcap sees the rewritten traffic, BPF on UDP 5056 still matches. Covered.
- **Re-route between physical interfaces**: ExitLag moves traffic from WiFi to Ethernet or back. Multi-interface listens to both. Covered.

Reading the traffic with the WFP method would require capture at the WFP layer, which is out of scope for the project.
