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


<p align="center">
  <img src="docs/images/demo.webp" alt="OpenRadar in a black zone: resources, bosses, a dragon portal with its countdown, and an alert when two players show up" width="900">
</p>

---

Tired of farming blind in the Black Zone? OpenRadar shows the resources, mobs and players around you, in your browser.

It reads the network traffic between your PC and Albion's servers, decodes the Photon protocol, and draws what it finds.
No client modification, no memory injection, no proxy. Passive listening only.

New here? The [user guide](docs/USER_GUIDE.md) goes through every page and explains what each picture on the radar means.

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
    <td align="center"><strong>Mists</strong><br>wisps, cages, closing countdown</td>
  </tr>
  <tr>
    <td><img src="docs/images/entrances.png" alt="Dungeon and boss lair entrances"></td>
    <td><img src="docs/images/fishing.png" alt="Fishing spots on a river"></td>
    <td><img src="docs/images/portal.png" alt="Open Mists entrance with its countdown"></td>
  </tr>
  <tr>
    <td align="center"><strong>Dungeons and boss lairs</strong><br>by type and enchantment</td>
    <td align="center"><strong>Fishing</strong><br>kind of spot, catches left, rare fish odds</td>
    <td align="center"><strong>Mists entrances</strong><br>solo or duo, time before they close</td>
  </tr>
</table>

![The player list beside the radar](docs/images/radar_2.png)

<p align="center"><sub>Real game sessions replayed in the radar, with invented player names.</sub></p>

---

## Quick Start

### Windows

1. Install [Npcap](https://npcap.com/#download).
2. Download `OpenRadar-windows-amd64.exe` from
   [Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases/latest).
3. Run it. The terminal window shows a localhost URL and, when available, a `http://<your-lan-ip>:5001 (LAN)` one.
4. Open **http://localhost:5001**, or the LAN URL from a phone on the same network.
5. Launch Albion.

Interfaces are auto-selected. Change them from **Settings -> Network** in the browser.

### Linux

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

### CLI options

```bash
OpenRadar -version       # print version and exit
OpenRadar -ip X.X.X.X    # one-shot interface override by IP (does not write network.json)
OpenRadar -dev           # development mode (read assets from disk)
```

Interface selection persists in `network.json`, in the folder the radar is started from. Edit it from **Settings -> Network**, or by hand for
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

Yes. Run the binary on the PC that plays Albion, then open the `(LAN)` URL of its terminal window on the other device. The threat alert sound comes out of the PC running the radar, not the device showing the page.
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
| **Mobs**      | 5,479 catalogued, colour-coded from green (normal) to red (boss). Mists bosses and world bosses (crystal creatures, Keeper, Morgana, Undead) show their portrait |
| **Players**   | Faction flag, guild, alliance, equipment, item power, zone-aware threat alerts                  |
| **Zones**     | 1,423 zones. Safe / Yellow / Red / Black drives the alert gate                                  |
| **Mists**     | Solo and Duo portals with rarity and closing countdown, feu follets (wisp signs), wisp cages, Knightfall Abbey, closing countdown of the current Mist |
| **Dungeons**  | Solo and Group with per-enchant filters E0-E4, Corrupted, Hellgate, solo and group boss lairs   |
| **Fishing**   | Single fish, shoals, chests and sharks, one checkbox each. Fish tile of the zone tier, catches left, best rare fish and its odds. An empty spot is not drawn |
| **Chests**    | Colour-coded by rarity. A chest whose rarity is not revealed yet shows a "?" icon, an empty chest is not drawn |
| **Treasures** | Hidden Treasures and other breakable chests with their portrait, rich resource deposits with a golden halo. Treasures the zone announces (deposits, chests, smuggler crates, dragon portals, Fire Dragon, power cores, turbulent Mists) show on the edge of the radar with an arrow, a distance and the time left before they open. What a power core or turbulent Mists release stays on the radar until a player picks it up. Resource areas of the zone show the same way |

### Threat alerts

The alert gate depends on where you are:

| Zone type      | Alerts on                                     |
|----------------|-----------------------------------------------|
| Safe           | nothing                                       |
| Yellow, Red    | hostile-flagged players only (faction warfare flags do not alert) |
| Black          | every player                                  |

Roads of Avalon always count as Black. A Mist takes the type of the zone you entered it from, and counts as Black from a
red zone or when you picked the lethal mode. A random dungeon takes the type of the zone you entered it from. An alert flashes the screen and plays a sound, each with its
own toggle on the Players page. While a threat is around, the radar border pulses red. Players on your ignore list
never flash, sound or pulse the border. Alerts need player detection on. The three of them are off until you turn them on.

Players appear in the players list with their gear and item power. They are **not** drawn on the radar itself: Albion
encrypts live positions, see [Known limitations](#known-limitations).

---

## Radar Controls

| Control                    | Range                                           |
|----------------------------|-------------------------------------------------|
| Zoom                       | 10% to 300%                                     |
| Max size                   | 300px to 1200px, same ground shown larger       |
| Fit to screen              | toggle, fills the window up to 1200px           |
| Icon size                  | 50% to 200%                                     |
| Map background             | toggle, zone map under the radar                |
| Zone info box              | toggle, zone name, tier and PvP marker          |
| Stats box                  | toggle, resource, mob and player counts         |
| Players beside radar       | toggle, player list right of the radar if room  |
| Keep screen awake          | toggle on touch screens, keeps the screen on    |
| Resource count             | toggle, estimated quantity per node             |
| Resource distance          | toggle, distance in meters per node             |
| Tier color badges          | toggle, colored squares with tier and enchant   |
| Fullscreen                 | header button                                   |
| PiP                        | Picture-in-Picture floating window              |

**Picture-in-Picture**: playing in windowed or borderless mode? Pop the radar into a floating always-on-top window. One click, native
browser PiP. Alerts mirror onto it.

![The radar in a small window above the game](docs/images/pip.jpg)

**Self-contained**: fonts, icons and game data are bundled in the binary. Once Albion connects, the radar needs no
internet.

---

## Every Page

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
    <td><img src="docs/images/phone.png" alt="The radar on a phone"></td>
    <td><img src="docs/images/OpenRadar.gif" alt="Terminal dashboard"></td>
  </tr>
  <tr>
    <td align="center"><em>On a phone of the same network</em></td>
    <td align="center"><em>Terminal dashboard</em></td>
  </tr>
</table>

The other pages are in the [user guide](docs/USER_GUIDE.md).

---

## Releases

| Version                                            | Headline                                                             |
|----------------------------------------------------|----------------------------------------------------------------------|
| [v2.4.0](docs/releases/RELEASE_2.4.0.md)           | One year: sharp maps, treasures of the zone, countdowns, new pages   |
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
- **No alert when the radar starts inside a random dungeon or a Mist**: it does not know which zone you came from. Alerts work from the next zone on.
- **No map background in the Mists and in random dungeons**: their layout changes with each instance. An island entered before the radar started has none either. Turn off Map background in the radar settings panel on the Radar page.
- **Event 46 timing**: `HarvestableChangeState` can skip sizes or arrive late depending on server batching. The radar
  shows what the wire delivers. States the server skipped are unrecoverable.

Open bugs and feature requests live in [Issues](https://github.com/Nouuu/Albion-Online-OpenRadar/issues), the roadmap in
[TODO.md](docs/project/TODO.md).

---

## For Developers

| Tool    | Version | Purpose                |
|---------|---------|------------------------|
| Go      | 1.27+   | backend                |
| Npcap   | 1.87+   | Windows packet capture |
| libpcap | latest  | Linux packet capture   |
| ALSA    | latest  | Linux alert sound, PulseAudio preferred when running |
| Node.js | 26+     | asset and data tooling |
| Docker  | latest  | build for the other OS |

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar

make run              # run
make dev              # hot-reload (needs: make install-tools)
make test             # Go tests + Vitest
make build-windows    # Windows binary
make build-linux      # Linux binary (Docker unless on Linux)
make all-in-one       # both binaries + READMEs + checksums
```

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
└── docs/             # documentation
```

Full setup, build system and test strategy: [DEV_GUIDE.md](docs/dev/DEV_GUIDE.md).

---

## Documentation

| Guide                                                | Description                                     |
|------------------------------------------------------|-------------------------------------------------|
| [docs/](docs/)                                       | documentation index                             |
| [USER_GUIDE.md](docs/USER_GUIDE.md)                  | every page, and how to read the radar           |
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
