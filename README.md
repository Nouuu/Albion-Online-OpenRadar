<h1 align="center">
  <img src="web/images/icon.png" width="32" height="32" alt="icon">
  OpenRadar
</h1>

<p align="center">
  <strong>Real-time radar for Albion Online</strong><br>
  <sub>Passive network capture • Zero injection • Open source</sub>
</p>

<p align="center">
  <a href="https://github.com/Nouuu/Albion-Online-OpenRadar/releases">
    <img src="https://img.shields.io/github/v/release/Nouuu/Albion-Online-OpenRadar?style=flat-square&label=Download&color=7c3aed" alt="Download">
  </a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20Linux-blue?style=flat-square" alt="Platform">
  <img src="https://img.shields.io/badge/Go-1.27+-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go">
  <a href="https://github.com/Nouuu/Albion-Online-OpenRadar/stargazers">
    <img src="https://img.shields.io/github/stars/Nouuu/Albion-Online-OpenRadar?style=flat-square&color=yellow" alt="Stars">
  </a>
</p>


https://github.com/user-attachments/assets/33fe1ac7-11f2-4c3c-a91c-0ab42ebdda7d

---

Tired of farming blind in the Black Zone? OpenRadar shows the resources, mobs and players around you, in your browser.

It reads the network traffic between your PC and Albion's servers, decodes the Photon protocol, and draws what it finds.
No client modification, no memory injection, no proxy. Passive listening only.

---

## Quick Start

### Windows

1. Install [Npcap](https://npcap.com/#download).
2. Download `OpenRadar-windows-amd64.exe` from
   [Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases/latest).
3. Run it. The startup banner prints a localhost URL and, when available, a `http://<your-lan-ip>:5001 (LAN)` one.
4. Open **http://localhost:5001**, or the LAN URL from a phone on the same network.
5. Launch Albion.

Building from source: see [docs/WINDOWS.md](docs/WINDOWS.md) (required materials + steps).

Interfaces are auto-selected. Change them from **Settings -> Network** in the browser.

### Android APK (single file)

One installable APK runs the whole radar on the phone itself: the Go server
(bound here with GoMobile) plus a local Android VPN (`VpnService`) that
captures the game's UDP 5056 traffic — no PC, no PCAPdroid needed. See
[docs/ANDROID_SINGLE_APK.md](docs/ANDROID_SINGLE_APK.md) for the required
materials and build steps (`make build-apk`, needs Android SDK + NDK + gomobile).

### Android Mode Client

Android traffic can be sent to OpenRadar over the local network using [PCAPdroid](https://github.com/emanuele-f/PCAPdroid):

See the step-by-step [Android setup tutorial](docs/ANDROID_RELAY.md).

1. Connect the phone and PC to the same Wi-Fi network, then start OpenRadar on the PC.
2. In PCAPdroid, choose **TCP Exporter (pcap-over-ip)** as the dump mode.
3. Set the destination to the PC's LAN IP and TCP port `5057`, then start capture before launching Albion.
4. Open the OpenRadar dashboard at `http://localhost:5001` on the PC, or its LAN URL on another device.

OpenRadar reads only Albion UDP traffic on port `5056` from the PCAPdroid stream. The receiver listens on all PC network interfaces by default; restrict TCP port `5057` to your trusted LAN in the host firewall. Use `-mobile-pcap ""` to disable it, or `-mobile-pcap ":<port>"` to choose another listening port. This feed does not decrypt encrypted game traffic and detection remains subject to OpenRadar's protocol limitations.

### Linux

Building from source: see [docs/LINUX.md](docs/LINUX.md) (required materials + steps).

```bash
# 1. libpcap and ALSA (PulseAudio or PipeWire is used first when present)
sudo apt install libpcap0.8 libasound2   # Debian, Ubuntu
sudo pacman -S libpcap alsa-lib          # Arch

# 2. Download
mkdir ~/albion-radar && cd ~/albion-radar
curl -L -o OpenRadar-linux-amd64 \
  https://github.com/Nouuu/Albion-Online-OpenRadar/releases/latest/download/OpenRadar-linux-amd64
chmod +x OpenRadar-linux-amd64

# 3. Capture without root
sudo setcap cap_net_raw=eip ./OpenRadar-linux-amd64

# 4. Run
./OpenRadar-linux-amd64
```

<details>
<summary><code>libpcap.so.0.8: cannot open shared object file</code></summary>

Your distribution ships a different soname. Link it:

```bash
sudo ln -s /usr/lib/libpcap.so.1 /usr/lib/libpcap.so.0.8
# or, if that file does not exist
sudo ln -s /usr/lib/libpcap.so /usr/lib/libpcap.so.0.8
```

</details>

### CLI options

```bash
OpenRadar -version       # print version and exit
OpenRadar -ip X.X.X.X    # one-shot interface override by IP (does not write network.json)
OpenRadar -dev           # development mode (read assets from disk)
```

Interface selection persists in `network.json` next to the binary. Edit it from **Settings -> Network**, or by hand for
headless setups.

### Using ExitLag?

ExitLag's default redirection method (WFP) intercepts Albion's traffic above the NDIS layer, so Npcap sees nothing.
Wireshark sees nothing either. In ExitLag, open **Settings -> Advanced options -> Redirection method** and pick
**NDIS (legacy)**.

![ExitLag settings screenshot](docs/images/exitlag.png)

---

## Common Questions

### Other players do not appear on the radar

Expected, and the question asked most often. Albion encrypts live player positions, so no passive tool can place them
on the map. The radar still detects them: the **Detected Players** list on the Radar page shows who is around, their
guild, alliance, gear and item power. Threat alerts run off that detection. Details in
[PLAYER_POSITIONS_MITM.md](docs/technical/PLAYER_POSITIONS_MITM.md).

### Nothing is detected at all

Work down this list:

1. Npcap (Windows) or libpcap (Linux) installed, radar restarted afterwards.
2. **Settings -> Network**: at least one interface ticked and applied, and the "Capturing on" banner shown.
3. ExitLag, a VPN or a proxy in the way. See the section above.
4. On Linux, `setcap` applied, or running as root.

### It worked yesterday and now it detects nothing

Albion patches shift the wire protocol. When that happens every build stops decoding until the parser catches up. Check
[Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases) for a newer version before opening an issue, and
hard-refresh the page (Ctrl+F5) after upgrading.

### Can two PCs share one radar?

Yes. Run the binary on the PC that plays Albion, then open the `(LAN)` URL from the startup banner on the other device. The threat alert sound comes out of the PC running the radar, not the device showing the page.
Network interfaces, backend logs and pcap recording can only be changed from the PC running the radar. Another device can open Settings, but those controls are disabled.

### Is there a macOS build?

No official build. One user tried to set it up on macOS and the capture saw no traffic. See
[#151](https://github.com/Nouuu/Albion-Online-OpenRadar/issues/151).

### Is there a Discord?

No. Use [Issues](https://github.com/Nouuu/Albion-Online-OpenRadar/issues) or
[Discussions](https://github.com/Nouuu/Albion-Online-OpenRadar/discussions).

### Is it safe?

The radar only reads network traffic. It never modifies the game client, never injects into its memory, and never
touches the connection. That said, it is still a third-party tool for an online game, and whether you use one is your
call and your risk.

---

## What It Detects

| What          | Coverage                                                                                       |
|---------------|------------------------------------------------------------------------------------------------|
| **Resources** | Wood, Rock, Fiber, Hide, Ore. T1-T8, enchanted `.1 .2 .3 .4`, static and living                |
| **Mobs**      | 5,479 catalogued, 9 danger classes colour-coded from green (normal) to red (boss)              |
| **Players**   | Faction flag, guild, alliance, equipment, item power, zone-aware threat alerts                  |
| **Zones**     | 1,423 zones. Safe / Yellow / Red / Black drives the alert gate                                  |
| **Mists**     | Solo and Duo portals with rarity, feu follets (wisp signs), wisp cages, Knightfall Abbey        |
| **Dungeons**  | Solo, Group, Corrupted, Hellgate, with per-enchant filters E0-E4                                |
| **Fishing**   | Spawns detected and drawn                                                                       |
| **Chests**    | Drawn on the radar, color-coded from the chest name. A chest whose name matches no known rarity is not drawn |

### Threat alerts

The alert gate depends on where you are:

| Zone type      | Alerts on                                     |
|----------------|-----------------------------------------------|
| Safe           | nothing                                       |
| Yellow, Red    | hostile-flagged players only (faction warfare flags do not alert) |
| Black          | every player                                  |

Roads of Avalon always count as Black. A Mist counts as Black when you entered it through a lethal entrance or from a
red zone, Yellow otherwise, which is what the game does. An alert flashes the screen and plays a sound, each with its
own toggle on the Players page. While a threat is around, the radar border pulses red. Players on your ignore list
never flash, sound or pulse the border. Alerts need player detection on.

Players appear in the players list with their gear and item power. They are **not** drawn on the radar itself: Albion
encrypts live positions, see [Known limitations](#known-limitations).

---

## Radar Controls

| Control                    | Range                                           |
|----------------------------|-------------------------------------------------|
| Zoom                       | 10% to 300%                                     |
| Max size                   | 300px to 1200px                                 |
| Fit to screen              | toggle, fills the window up to 1200px           |
| Icon size                  | 50% to 200%                                     |
| Map background             | toggle, zone map under the radar                |
| Zone info box              | toggle, zone name, tier and PvP marker          |
| Stats box                  | toggle, resource, mob and player counts         |
| Players beside radar       | toggle, player list right of the radar if room  |
| Keep screen awake          | toggle on touch screens, keeps the screen on    |
| Resource count             | toggle, estimated quantity per node             |
| Resource distance          | toggle, distance in meters per node             |
| Resource tier color badges | toggle, colored squares with tier and enchant   |
| Resource clusters          | toggle, rings around groups of nearby nodes     |
| Cluster radius (m)         | 10 m to 100 m                                   |
| Min nodes per cluster      | 2 to 10                                         |
| Fullscreen                 | header button                                   |
| PiP                        | Picture-in-Picture floating window              |

**Picture-in-Picture**: playing fullscreen? Pop the radar into a floating always-on-top window. One click, native
browser PiP. Alerts mirror onto it.

**Self-contained**: fonts, icons and game data are bundled in the binary. Once Albion connects, the radar needs no
internet.

---

## Screenshots

<table>
  <tr>
    <td><img src="docs/images/radar_1.png" alt="Radar" width="400"></td>
    <td><img src="docs/images/radar_2.png" alt="Radar with entities" width="400"></td>
  </tr>
  <tr>
    <td align="center"><em>Main radar view</em></td>
    <td align="center"><em>Detecting resources and mobs</em></td>
  </tr>
  <tr>
    <td><img src="docs/images/radar_3.png" alt="Radar settings panel" width="400"></td>
    <td><img src="docs/images/pip.jpg" alt="Picture-in-Picture" width="400"></td>
  </tr>
  <tr>
    <td align="center"><em>Radar settings panel</em></td>
    <td align="center"><em>PiP floating window</em></td>
  </tr>
  <tr>
    <td><img src="docs/images/settings.png" alt="Logging and debug settings" width="400"></td>
    <td><img src="docs/images/resources.png" alt="Resources" width="400"></td>
  </tr>
  <tr>
    <td align="center"><em>Logging and debug settings</em></td>
    <td align="center"><em>Resource filtering</em></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/images/OpenRadar.gif" alt="TUI Dashboard" width="500"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><em>Terminal dashboard (TUI)</em></td>
  </tr>
</table>

---

## Releases

| Version                                            | Headline                                                             |
|----------------------------------------------------|----------------------------------------------------------------------|
| [v2.3.0](docs/releases/RELEASE_2.3.0.md)           | Dragonfire and 12 October fixes, backend alert sound, new settings   |
| [v2.2.3](docs/releases/RELEASE_2.2.3.md)           | Fresh game data on upgrade, equipment ids, alert gate                |
| [v2.2.2](docs/releases/RELEASE_2.2.2.md)           | 2026-06-29 patch resync: event codes and mob table                   |
| [v2.2.1](docs/releases/RELEASE_2.2.1.md)           | Mists threat detection, Knightfall Abbey, sub-zone maps              |
| [v2.2.0](docs/releases/RELEASE_2.2.0.md)           | Protocol18 stabilization, multi-interface capture, LAN access        |
| [v2.1.0](docs/releases/RELEASE_2.1.0.md)           | Memory and performance, Picture-in-Picture                           |
| [v2.0.0](docs/releases/RELEASE_2.0.0.md)           | Go backend, UI overhaul                                              |

Albion patches shift the wire protocol regularly. When detection breaks after a game update, that is usually why, and
the fix ships as a patch release.

---

## Known Limitations

- **Player positions**: Albion encrypts movement data. Players are detected and listed, but their live positions cannot
  be placed on the radar without a Photon MITM proxy, which is out of scope. See
  [PLAYER_POSITIONS_MITM.md](docs/technical/PLAYER_POSITIONS_MITM.md).
- **Some map backgrounds**: half of the Roads of Avalon maps, and the Hellgates, Corrupted Lairs and Smuggler's Dens, have no background tile. Turn off Map background in the radar settings panel on the Radar page.
- **Event 46 timing**: `HarvestableChangeState` can skip sizes or arrive late depending on server batching. The radar
  shows what the wire delivers. States the server skipped are unrecoverable.

Open bugs and feature requests live in [Issues](https://github.com/Nouuu/Albion-Online-OpenRadar/issues), the roadmap in
[TODO.md](docs/project/TODO.md).

---

## For Developers

### Required materials (build)

| Tool | Version | Purpose |
|------|---------|---------|
| Go | 1.27+ | Backend toolchain (`go.mod`). |
| Node.js | 26+ | Web assets (`npm ci`, Tailwind CSS, vendored JS/fonts; run automatically by the Makefile/Docker builds). |
| GNU Make + bash | current | Build entry point. On Windows use Git Bash. |
| Git | current | To clone the repository. |
| Docker | latest | Cross-build the other desktop OS (and reproducible Linux/Windows builds). |
| libpcap dev + ALSA dev headers | distro latest | **Linux native build only:** `libpcap-dev`, `libasound2-dev` (Debian/Ubuntu). The Docker build installs them. |
| mingw-w64 GCC + Npcap SDK 1.16 | current / 1.16 | **Windows native build only.** The Docker build (`Dockerfile.windows`) installs/downloads both. Runtime also needs [Npcap](https://npcap.com/) 1.87+ on the gaming PC. |
| JDK | 17 or 21 | **Android APK only.** Gradle wrapper 8.9 / Android Gradle Plugin 8.7.3 (no JDK 25+). |
| Android SDK | platform `android-35`, build-tools `35.0.0`, platform-tools | **Android APK only**, via `sdkmanager`. |
| Android NDK | 26.3.11579264 | **Android APK only:** gomobile links the Go `.so`; ndk-build compiles the zdtun tunnel. |
| gomobile + gobind | latest | **Android APK only:** `make install-mobile-tools` (once). |

Internet access is needed on the first build for Go modules, npm packages,
Docker images and Android/Gradle dependencies. Toolchains may be kept anywhere
on `PATH` — for example extracted or symlinked under `~/tools/` (`go/`,
`jdk17/`, `gradle/`, `node/`, `android-sdk/`) and exported as
`ANDROID_HOME`/`JAVA_HOME`/`PATH` (see
[docs/ANDROID_SINGLE_APK.md](docs/ANDROID_SINGLE_APK.md)).

### Build steps

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar

make run              # run
make dev              # hot-reload (needs: make install-tools)
make test             # Go tests + Vitest

make build-linux      # -> dist/OpenRadar-linux-amd64   (native on Linux, Docker elsewhere)
make build-windows    # -> dist/OpenRadar-windows-amd64.exe (Docker on Linux/macOS)
make build-apk        # -> dist/OpenRadar-android-<version>.apk (needs the Android rows above; RELEASE=1 for release)
make all-in-one       # both desktop binaries + platform READMEs + checksums-sha256.txt

# Optional: control the Android PCAP-over-TCP receiver (port 5057) at build time
# RELAY=on  (default)  - enable receiver, listens on :5057
# RELAY=off            - disable receiver (can still enable at runtime with -mobile-pcap :5057)
make build-linux RELAY=off
make build-windows RELAY=on
make build-apk RELAY=on
make all-in-one RELAY=off

cd dist && sha256sum OpenRadar-linux-amd64 OpenRadar-windows-amd64.exe OpenRadar-android-*.apk
```

Per-platform required-materials tables, exact steps and troubleshooting:
[docs/WINDOWS.md](docs/WINDOWS.md) ·
[docs/LINUX.md](docs/LINUX.md) ·
[docs/ANDROID_SINGLE_APK.md](docs/ANDROID_SINGLE_APK.md) ·
[docs/ANDROID_RELAY.md](docs/ANDROID_RELAY.md) (PC + PCAPdroid mode).

```
├── cmd/radar/        # entry point, flags, app wiring
├── internal/
│   ├── audio/        # alert sound playback
│   ├── capture/      # multi-interface manager + libpcap workers
│   ├── photon/       # Protocol18 parser, event/op codes, pcap fixtures
│   ├── photonscan/   # shared decode walk used by the pcap tools
│   ├── server/       # HTTP routes, WebSocket, network, settings and alert APIs
│   ├── templates/    # Go templates + HTMX pages
│   ├── ui/           # Bubble Tea TUI dashboard
│   └── logger/       # JSONL structured logging
├── web/              # frontend, embedded in the binary
│   ├── scripts/      # JS modules (core, handlers, drawings, utils)
│   ├── styles/       # Tailwind + DaisyUI, fonts
│   ├── images/       # maps, item and spell icons
│   ├── sounds/       # alert audio
│   └── ao-bin-dumps/ # game data, minified JSON
├── tools/            # Go tools (anonymize-pcap, photon-dump, photon-strings,
│                     # gen-eventcodes, offset-validate) + TS asset scripts
│                     # and the map download Chrome extension
└── docs/             # documentation
```

Full setup, build system and test strategy: [DEV_GUIDE.md](docs/dev/DEV_GUIDE.md).

---

## Documentation

| Guide                                                | Description                                     |
|------------------------------------------------------|-------------------------------------------------|
| [docs/](docs/)                                       | documentation index                             |
| [WINDOWS.md](docs/WINDOWS.md)                        | Windows: runtime + build requirements and steps |
| [LINUX.md](docs/LINUX.md)                            | Linux: runtime + build requirements and steps   |
| [ANDROID_SINGLE_APK.md](docs/ANDROID_SINGLE_APK.md)  | single-APK Android build (GoMobile + local VPN) |
| [ANDROID_RELAY.md](docs/ANDROID_RELAY.md)            | Android (PCAPdroid) to PC capture mode          |
| [DEV_GUIDE.md](docs/dev/DEV_GUIDE.md)                | development setup, build system, testing        |
| [docs/technical/](docs/technical/)                   | subsystem deep-dives                            |
| [TODO.md](docs/project/TODO.md)                      | roadmap and open observations                   |

---

## Contributing

Found a bug? [Open an issue](https://github.com/Nouuu/Albion-Online-OpenRadar/issues). A network capture helps but is
not required: a clear description of where you were and what you expected is already enough to aim the search.

---

## Credits

Built by [@Nouuu](https://github.com/Nouuu)

Based on [ZQRadar](https://github.com/Zeldruck/Albion-Online-ZQRadar) by [@Zeldruck](https://github.com/Zeldruck)

## Star History

<a href="https://www.star-history.com/?repos=Nouuu%2FAlbion-Online-OpenRadar&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=Nouuu/Albion-Online-OpenRadar&type=date&theme=dark&legend=top-left&sealed_token=-zvDWixqs2Y0r6AOQJOgDNlG_rBSGs6zqrR73XaDp2RDVLfWoszgZRlN9HAsYIpvUrKAUQroGJQn3W19DGkymdop7jRTWjcz4mBq_Rq_48xe_dCRpUpjISHC6pAKuEMY8eBwqraA0-IXuWp82Pq5vz6QVSk-R3CBEdLSgBLADpdcspkMHzsaz4K9yGq5" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=Nouuu/Albion-Online-OpenRadar&type=date&legend=top-left&sealed_token=-zvDWixqs2Y0r6AOQJOgDNlG_rBSGs6zqrR73XaDp2RDVLfWoszgZRlN9HAsYIpvUrKAUQroGJQn3W19DGkymdop7jRTWjcz4mBq_Rq_48xe_dCRpUpjISHC6pAKuEMY8eBwqraA0-IXuWp82Pq5vz6QVSk-R3CBEdLSgBLADpdcspkMHzsaz4K9yGq5" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=Nouuu/Albion-Online-OpenRadar&type=date&legend=top-left&sealed_token=-zvDWixqs2Y0r6AOQJOgDNlG_rBSGs6zqrR73XaDp2RDVLfWoszgZRlN9HAsYIpvUrKAUQroGJQn3W19DGkymdop7jRTWjcz4mBq_Rq_48xe_dCRpUpjISHC6pAKuEMY8eBwqraA0-IXuWp82Pq5vz6QVSk-R3CBEdLSgBLADpdcspkMHzsaz4K9yGq5" />
 </picture>
</a>

---

<p align="center">
  <sub>⚠️ For educational purposes. Use at your own risk.</sub>
</p>
