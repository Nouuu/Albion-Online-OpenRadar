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
  <img src="https://img.shields.io/badge/Windows%20%7C%20Linux%20%7C%20macOS-blue?style=flat-square" alt="Platform">
  <img src="https://img.shields.io/badge/Go-1.27+-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go">
  <a href="https://github.com/Nouuu/Albion-Online-OpenRadar/stargazers">
    <img src="https://img.shields.io/github/stars/Nouuu/Albion-Online-OpenRadar?style=flat-square&color=yellow" alt="Stars">
  </a>
</p>

<p align="center">
  <img src="docs/images/demo.webp" alt="OpenRadar in a black zone: resources, bosses, a dragon portal with its countdown, and an alert when two players show up" width="900">
</p>

---

Tired of farming blind in the Black Zone? OpenRadar shows the resources, mobs and players around you, in your browser.

It reads the network traffic between your PC and Albion's servers, decodes the Photon protocol, and draws what it finds.
No client modification, no memory injection, no proxy. Passive listening only.

New here? The [user guide](docs/USER_GUIDE.md) explains every page, and what each picture on the radar means.

---

## What You See

<table>
  <tr>
    <td width="33%"><img src="docs/images/bosses.png" alt="Radar with two crystal bosses"></td>
    <td width="33%"><img src="docs/images/treasures.png" alt="Treasures of the zone on the edge of the radar"></td>
    <td width="33%"><img src="docs/images/mists.png" alt="Inside a Mist"></td>
  </tr>
  <tr>
    <td align="center"><strong>Resources, mobs and bosses</strong><br>on the map of the zone</td>
    <td align="center"><strong>Treasures of the zone</strong><br>distance, direction, time left</td>
    <td align="center"><strong>Mists</strong><br>map, tier, wisps, cages, closing countdown</td>
  </tr>
  <tr>
    <td><img src="docs/images/entrances.png" alt="Dungeon and boss lair entrances"></td>
    <td><img src="docs/images/fishing.png" alt="Fishing spots on a river"></td>
    <td><img src="docs/images/portal.png" alt="Open Mists entrance with its countdown"></td>
  </tr>
  <tr>
    <td align="center"><strong>Dungeons and boss lairs</strong><br>by type and enchantment</td>
    <td align="center"><strong>Fishing</strong><br>kind of spot, catches left</td>
    <td align="center"><strong>Mists entrances</strong><br>solo or duo, time before they close</td>
  </tr>
</table>

![The player list beside the radar](docs/images/radar_2.png)

<p align="center"><sub>Real game sessions replayed in the radar, with invented player names.</sub></p>

**1,212 zone maps made for OpenRadar**, most of them 3000 px wide. As far as I know, you will not find them this sharp anywhere else.

![Five zone maps: forest, Road of Avalon, steppe, swamp and mountain](docs/images/maps.webp)

---

## Quick Start

### Windows

1. Install [Npcap](https://npcap.com/#download).
2. Download `OpenRadar-windows-amd64.exe` from
   [Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases/latest).
3. Run it. The terminal window shows a localhost URL and, when available, a `http://<your-lan-ip>:5001 (LAN)` one.
4. Open **http://localhost:5001**, or the LAN URL from a phone on the same network.
5. Launch Albion. Already in game? Open the map of your zone there, so that the radar knows where you are.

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
sudo apt install libpcap0.8 libasound2   # Debian, Ubuntu (libasound2t64 on Ubuntu 24.04+)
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

### macOS

Building from source: see [docs/DARWIN.md](docs/DARWIN.md) (required materials + steps).

```bash
# 1. libpcap via Homebrew
brew install libpcap

# 2. Build (macOS host required — Apple EULA blocks cross-building macOS)
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar
make build-darwin

# 3. Run (packet capture needs root on macOS)
sudo ./dist/OpenRadar-darwin-amd64   # Intel Mac
# or
sudo ./dist/OpenRadar-darwin-arm64  # Apple Silicon
```

### iPhone / iPad

OpenRadar runs natively on iOS via a local VPN that captures game traffic on the device itself — no PC needed. See
[docs/IOS.md](docs/IOS.md) for the build guide (macOS host + Xcode + Apple Developer account required) and usage notes.

Alternatively, an iPhone or iPad can connect to a Mac/PC already running OpenRadar over the local network — see the
[Android relay setup](docs/ANDROID_RELAY.md) (the same PCAP-over-TCP feed works from any device on the LAN).

### CLI options

```bash
OpenRadar -version       # print version and exit
OpenRadar -ip X.X.X.X    # one-shot interface override by IP (does not write network.json)
OpenRadar -dev           # development mode (read assets from disk)
```

The radar remembers your interfaces in `network.json`, in the folder you start it from. Change them in **Settings -> Network**, or by
hand if the PC has no screen.

### Using ExitLag?

ExitLag's default redirection method (WFP) intercepts Albion's traffic above the NDIS layer, so Npcap sees nothing.
Wireshark sees nothing either. In ExitLag, open **Settings -> Advanced options -> Redirection method** and pick
**NDIS (legacy)**.

![ExitLag settings screenshot](docs/images/exitlag.png)

---

## Common Questions

### Other players do not appear on the radar

This is normal, and the question I get most often. Albion encrypts live player positions, so no passive tool can place
them on the map. The radar still knows who is around: the **Detected players** list on the Radar page gives their guild,
alliance, gear and item power, and the alerts work from it. The details are in
[PLAYER_POSITIONS_MITM.md](docs/technical/PLAYER_POSITIONS_MITM.md).

### The radar shows no map, or the wrong one

Open the map of your zone in the game. The radar learns where you are when you enter a zone, so it is lost when you start it in the middle of one. The map gives it the name, the tier and the PvP type of the zone, and the alerts follow.

![The same spot before and after the map of the zone was opened in the game](docs/images/zone_unknown.webp)

If it shows the map of another zone, press `r` in the terminal window to restart it first. The [user guide](docs/USER_GUIDE.md#zone-unknown-or-wrong-map) has the details, and what to do inside a Mist.

### Nothing is detected at all

Check these in order:

1. Npcap (Windows) or libpcap (Linux) is installed, and you restarted the radar afterwards.
2. In **Settings -> Network**, at least one interface is ticked and applied, and the page says "Capturing on".
3. No ExitLag, VPN or proxy is in the way. See [Using ExitLag?](#using-exitlag) above. For a VPN, tick its interface too.
4. On Linux, you ran `setcap`, or you run the radar as root.

### It worked yesterday and now it detects nothing

An Albion update probably changed the way the game talks to its servers. Every version of the radar then stops working
until I adapt it. Check
[Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases) for a newer version before opening an issue, and
hard-refresh the page (Ctrl+F5) after upgrading.

### Can two PCs share one radar?

Yes, and a phone works too. Run the radar on the PC that plays Albion, then open the `(LAN)` URL of its terminal window on the other device. The alert sound plays on the PC running the radar, not on the device showing the page.

Network interfaces, backend logs and pcap recording can only be changed from the PC running the radar. Another device can open Settings, but those controls are disabled.

### Is there a macOS build?

Yes. See [docs/DARWIN.md](docs/DARWIN.md) for build and usage instructions (macOS host required, Homebrew libpcap, run with `sudo` for packet capture).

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
| **Mobs**      | 5,479 catalogued, colour-coded from green (normal) to red (boss). Mists bosses and world bosses (crystal creatures, Keeper, Morgana, Undead) show their portrait |
| **Players**   | Faction flag, guild, alliance, equipment, item power, health. Threat alerts that follow the zone and the enemy factions you pick |
| **Zones**     | 1,423 zones. Safe, Yellow, Red or Black decides which players raise an alert                    |
| **Mists**     | Wisps, wisp cages, Solo and Duo entrances by rarity, Knightfall Abbey. Map, camps and tier of the current Mist. Time left before an entrance or the current Mist closes |
| **Dungeons**  | Solo and Group, one filter per enchantment. Corrupted, Hellgate, solo and group boss lairs |
| **Fishing**   | Single fish, shoals, chests and sharks, one checkbox each. Catches left. While you fish: what can bite with its odds, an alert at the bite, then what is on the hook |
| **Chests**    | Colour-coded by rarity. A chest whose rarity is not revealed yet shows a "?" icon, an empty chest is not drawn |
| **Treasures** | Hidden Treasures, rich deposits, and everything the zone announces: chests, smuggler crates, dragon portals, Fire Dragon, power cores, turbulent Mists. Far ones sit on the edge of the radar with an arrow, a distance and the time left before they open |

### Threat alerts

Who raises an alert depends on where you are:

| Zone type      | Alerts on                                     |
|----------------|-----------------------------------------------|
| Safe           | nothing                                       |
| Yellow, Red    | hostile-flagged players, and the enemy factions you tick on the Players page |
| Black          | every player                                  |
| Unknown        | hostile-flagged players only                  |

Faction-flagged players (factions 1–6) raise their own alert outside black zones when
**Settings -> Players -> "Faction alarms"** has their toggle on. Each faction gets its own
toggle, plus a shared faction alert sound picker and volume slider — matches `faction-alert.png`.

Three places follow their own rule:

- **Roads of Avalon** always count as Black.
- **A random dungeon** takes the type of the zone you entered it from.
- **A Mist** does too, except that it counts as Black from a red zone. From Brecilien, the mode you pick decides.

The type is unknown when you start the radar in the middle of a zone. Open the map of that zone in the game to tell it where you are:
see [Zone unknown or wrong map](docs/USER_GUIDE.md#zone-unknown-or-wrong-map) in the user guide.

An alert flashes the screen and plays a sound, each with its
own toggle on the Players page. While a threat is around, the radar border pulses red. Players on your ignore list
never flash, sound or pulse the border. Alerts need player detection on.

**Flash, sound and border are off by default.** Turn them on before you go to a black zone.

![Red border and hostile players in a black zone](docs/images/alert.png)

---

## Radar Controls

| Control                    | Range                                           |
|----------------------------|-------------------------------------------------|
| Zoom                       | 10% to 300%                                     |
| Max size                   | 300px to 1200px, same ground shown larger       |
| Fit to screen              | toggle, fills the window up to 1200px           |
| Icon size                  | 50% to 200%                                     |
| Map background             | toggle, zone map under the radar                |
| Zone info box              | toggle, zone name, tier and PvP marker. Off, it still warns when the zone or its PvP type is unknown |
| Stats box                  | toggle, resource, mob and player counts         |
| Players beside radar       | toggle, player list right of the radar if room  |
| Keep screen awake          | toggle on touch screens, keeps the screen on    |
| Resource count             | toggle, what is left on each node               |
| Resource distance          | toggle, distance in meters per node             |
| Tier color badges          | toggle, colored squares with tier and enchant   |
| Fullscreen                 | header button                                   |
| PiP                        | Picture-in-Picture floating window              |

**Picture-in-Picture**: playing in windowed or borderless mode? Pop the radar into a floating always-on-top window. It takes one
click, and the red border and the flash show there too.

<table>
  <tr>
    <td width="50%"><img src="docs/images/pip.jpg" alt="The radar in a small window above the game"></td>
    <td width="50%"><img src="docs/images/phone.png" alt="The radar on a phone, upright and turned"></td>
  </tr>
  <tr>
    <td align="center"><em>Picture-in-Picture, above the game</em></td>
    <td align="center"><em>On a phone of the same network</em></td>
  </tr>
</table>

**No internet needed**: fonts, maps, icons and game data are all in the file you download.

---

## More Screens

<table>
  <tr>
    <td width="50%"><a href="docs/USER_GUIDE.md#resources"><img src="docs/images/resources.png" alt="Resources page"></a></td>
    <td width="50%"><a href="docs/USER_GUIDE.md#dungeons--mists"><img src="docs/images/dungeons.png" alt="Dungeons and Mists page"></a></td>
  </tr>
  <tr>
    <td align="center"><em>Resources: one tab per family, one picture per tier and enchantment</em></td>
    <td align="center"><em>Every filter shows what the radar draws</em></td>
  </tr>
  <tr>
    <td><a href="docs/USER_GUIDE.md#chests"><img src="docs/images/chests.png" alt="Chests page"></a></td>
    <td><img src="docs/images/OpenRadar.gif" alt="Terminal dashboard"></td>
  </tr>
  <tr>
    <td align="center"><em>Chests by rarity, and the treasures of the zone</em></td>
    <td align="center"><em>Terminal dashboard</em></td>
  </tr>
</table>

The other pages are in the [user guide](docs/USER_GUIDE.md).

---

## Releases

| Version                                            | Headline                                                             |
|----------------------------------------------------|----------------------------------------------------------------------|
| [v2.4.1](docs/releases/RELEASE_2.4.1.md)           | Android per-ABI split APKs (~227 MB each), EventRouter sync          |
| [v2.4.0](docs/releases/RELEASE_2.4.0.md)           | One year: sharp maps, treasures of the zone, countdowns, new pages   |
| [v2.3.0](docs/releases/RELEASE_2.3.0.md)           | Dragonfire and 12 October fixes, backend alert sound, new settings   |
| [v2.2.3](docs/releases/RELEASE_2.2.3.md)           | Fresh game data on upgrade, equipment ids, alert gate                |
| [v2.2.2](docs/releases/RELEASE_2.2.2.md)           | 2026-06-29 patch resync: event codes and mob table                   |
| [v2.2.1](docs/releases/RELEASE_2.2.1.md)           | Mists threat detection, Knightfall Abbey, sub-zone maps              |
| [v2.2.0](docs/releases/RELEASE_2.2.0.md)           | Protocol18 stabilization, multi-interface capture, LAN access        |
| [v2.1.0](docs/releases/RELEASE_2.1.0.md)           | Memory and performance, Picture-in-Picture                           |
| [v2.0.0](docs/releases/RELEASE_2.0.0.md)           | Go backend, UI overhaul                                              |

When detection breaks after a game update, the fix comes as a new release.

---

## Known Limitations

- **Player positions**: Albion encrypts them. The radar lists players but cannot put them on the map without a proxy between
  the game and its servers, and I will not go there. See
  [PLAYER_POSITIONS_MITM.md](docs/technical/PLAYER_POSITIONS_MITM.md).
- **Fewer alerts if you start the radar inside a Mist, a Knightfall Abbey or a random dungeon**: it does not know which zone you came from, so only hostile players raise an alert. In a Mist, the first wisp tells the PvP type, or the first Heretic, Morgana or Undead mob of tier 5 or 8. In the other two, it stays unknown until you leave.
- **The camps of a Mist show up as you come close**: each Mist draws its own camps, ponds and special exits, and the radar only knows the ones around you. Until then it shows plain woods there.
- **No map background in random dungeons**: their layout changes every time. An island has none either if you were already on it when you started the radar. Turn off Map background in the radar settings panel on the Radar page.
- **Resource counts can lag**: the server sometimes skips or delays the update after a harvest, and the radar only shows
  what it receives.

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
| libpcap (Homebrew) | latest | **macOS native build only:** `brew install libpcap`. macOS host required (Apple EULA blocks cross-building macOS). |
| Xcode | 15+ | **iOS app only:** macOS host, iOS SDK, NetworkExtension entitlement, physical iOS device (iOS 15+). |
| Apple Developer account | paid | **iOS app only:** needed for the `com.apple.developer.networking.networkextension` entitlement and device provisioning. |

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
make build-apk        # -> dist/OpenRadar-android-<version>-<abi>.apk (one per ABI; RELEASE=1 for release)
make build-darwin     # -> dist/OpenRadar-darwin-amd64 + dist/OpenRadar-darwin-arm64 (macOS host only)
make mobile-ios-framework  # -> ios/Frameworks/mobilecore.framework (macOS host only)
make all-in-one       # both desktop binaries + platform READMEs + checksums-sha256.txt

# Optional: control the Android PCAP-over-TCP receiver (port 5057) at build time
# RELAY=on  (default)  - enable receiver, listens on :5057
# RELAY=off            - disable receiver (can still enable at runtime with -mobile-pcap :5057)
make build-linux RELAY=off
make build-windows RELAY=on
make build-apk RELAY=on
make all-in-one RELAY=off

cd dist && sha256sum OpenRadar-linux-amd64 OpenRadar-windows-amd64.exe OpenRadar-android-*.apk OpenRadar-darwin-amd64 OpenRadar-darwin-arm64
```

Per-platform required-materials tables, exact steps and troubleshooting:
[docs/WINDOWS.md](docs/WINDOWS.md) ·
[docs/LINUX.md](docs/LINUX.md) ·
[docs/DARWIN.md](docs/DARWIN.md) (macOS) ·
[docs/ANDROID_SINGLE_APK.md](docs/ANDROID_SINGLE_APK.md) ·
[docs/IOS.md](docs/IOS.md) (iPhone/iPad) ·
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
| [USER_GUIDE.md](docs/USER_GUIDE.md)                  | every page, and how to read the radar           |
| [WINDOWS.md](docs/WINDOWS.md)                        | Windows: runtime + build requirements and steps |
| [LINUX.md](docs/LINUX.md)                            | Linux: runtime + build requirements and steps   |
| [ANDROID_SINGLE_APK.md](docs/ANDROID_SINGLE_APK.md)  | single-APK Android build (GoMobile + local VPN) |
| [ANDROID_RELAY.md](docs/ANDROID_RELAY.md)            | Android (PCAPdroid) to PC capture mode          |
| [DEV_GUIDE.md](docs/dev/DEV_GUIDE.md)                | development setup, build system, testing        |
| [docs/technical/](docs/technical/)                   | subsystem deep-dives                            |
| [TODO.md](docs/project/TODO.md)                      | roadmap and open observations                   |

---

## Contributing

Found a bug? [Open an issue](https://github.com/Nouuu/Albion-Online-OpenRadar/issues). Tell me where you were and
what you expected to see, that is usually enough to start looking. A network capture helps, but you do not need one.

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
