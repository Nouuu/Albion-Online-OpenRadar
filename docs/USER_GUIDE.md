# OpenRadar user guide

What each page does, and how to read the radar. To install it, see the [main README](../README.md#quick-start).

The pictures come from real game sessions replayed in the radar, with invented player names.

**On this page**: [First start](#first-start) · [Reading the radar](#reading-the-radar) · [Radar settings](#radar-settings) · [Players](#players) · [Resources](#resources) · [Enemies](#enemies) · [Chests](#chests) · [Dungeons & Mists](#dungeons--mists) · [Ignore list](#ignore-list) · [Settings](#settings) · [Phone and second PC](#phone-and-second-pc) · [Picture-in-Picture](#picture-in-picture)

---

## First start

1. Start OpenRadar. A terminal window opens: leave it running, it is the radar.
2. Open one of the addresses at the top of that window in a browser.
3. Launch Albion, or change zone if you are already in game. The radar learns where you are when you enter a zone.

<img src="images/OpenRadar.gif" alt="Terminal dashboard: logs, stats and configuration" width="700">

The lights at the top right say what is running: HTTP and WS for the web server, CAP for the capture. Press `2` for statistics, `3` for the list of shortcuts, `r` to restart, `q` to quit.

Every page saves your choices at once, in the browser you use. Network interfaces and backend logs are kept on the radar PC instead.

---

## Reading the radar

![Radar page with the player list beside the radar](images/radar_1.png)

You are the blue dot in the center. The rings mark 5, 10 and 20 meters. The box at the top left gives the zone, its tier and its PvP type, the one at the top right counts what is shown.

| On the radar | Meaning |
|---|---|
| Resource picture | a node or a living resource, with its tier and enchantment. The number is what is left to gather, with **Resource count** on |
| Golden halo | a rich deposit |
| Green dot | a normal mob, off by default |
| Yellow, orange, red marker | champion, mini-boss, boss |
| Round portrait | a named boss, an Avalonian drone, or a chest you break open |
| Chest with a color | a loot chest and its rarity: green, blue, purple, yellow. A "?" means the game has not revealed it yet |
| Fish picture | a fishing spot, two fish for a shoal. The violet label is the best rare fish of the zone and its odds |
| Cave, gate, red star or portal picture | a dungeon, a boss lair, a Hellgate or a Mists entrance |
| Glowing wisp | catch it and it opens an entrance to the Mists |
| Picture on the edge with an arrow | something the zone announces, too far to be on the radar, with its distance |
| Orange time | time left before it opens |
| Green time | time left before it closes |

<table>
  <tr>
    <td width="50%"><img src="images/treasures.png" alt="Treasures of the zone on the edge of the radar"></td>
    <td width="50%"><img src="images/mists.png" alt="Inside a Mist"></td>
  </tr>
  <tr>
    <td><strong>Treasures of the zone.</strong> At the lower left, a dragon portal 233 m away opens in 28 minutes, next to smuggler crates. At the lower right, a chest opens in under two minutes.</td>
    <td><strong>Inside a Mist.</strong> The zone box counts down to its closing. A wisp cage, fishing spots, and what a turbulent Mists release left on the ground.</td>
  </tr>
  <tr>
    <td><img src="images/deposits.png" alt="Rich deposits and a loot chest"></td>
    <td><img src="images/portal.png" alt="Open Mists entrance with its countdown"></td>
  </tr>
  <tr>
    <td><strong>Rich deposits and a loot chest.</strong> The chest is blue and opens in 23 minutes. The arrows point to two deposits, one of them locked for another hour.</td>
    <td><strong>An open Mists entrance.</strong> Duo, enchantment 2, and 24 seconds left to get in.</td>
  </tr>
</table>

Other players are never drawn on the map: the game encrypts where they are. They are in the player list.

---

## Radar settings

![Radar settings panel](images/radar_3.png)

The panel sits under the radar.

| Setting | Use |
|---|---|
| **Zoom** | lower shows more ground, higher shows less but bigger |
| **Icon size** | size of the pictures, with their names, counters and bars |
| **Max size** | width of the radar, up to 1200 px. A bigger radar shows the same ground, larger |
| **Fit to screen** | makes the radar as large as the window allows |
| **Players beside radar** | puts the player list to the right when the window is wide enough |
| **Map background, Zone info box, Stats box** | show or hide each of them |
| **Resource count, Resource distance** | numbers on each node |
| **Tier color badges** | colored squares with the tier instead of pictures |
| **Keep screen awake** | on touch screens, stops the screen from sleeping while the radar is open |

---

## Players

![Player list with a hostile and a faction player](images/radar_2.png)

The list on the Radar page shows who is around: flag, guild, alliance, average item power and gear, plus spells if you turn them on. The health bar only shows once the game has sent the health of the player, which is rare. In a black zone, everyone is hostile.

![Players page](images/players.png)

The Players page sets who is listed, what a card shows, and the alerts. **The three alerts are off until you turn them on.**

| Alert | Effect |
|---|---|
| **Screen flash** | one red flash when a threat shows up |
| **Red border on threat** | the border of the radar pulses for as long as the threat is in range |
| **Sound alert** | plays on the PC that runs the radar. Eight sounds, with volume and cooldown |

A threat is a hostile player in a yellow or red zone, and anyone in a black zone. Safe zones never alert. See [Threat alerts](../README.md#threat-alerts) for the Mists and the Roads of Avalon.

---

## Resources

![Resources page](images/resources.png)

One tab per family. Each tab counts how many of its pictures are on. Click a picture to show or hide that tier and enchantment. The boxes on top take a whole tier, the ones on the left a whole enchantment, and the one next to the title the whole grid.

- **Static** is what does not move, **Living** is what you kill, then gather.
- T4 to T8 are on by default.
- Fishing has one box per kind of spot, and one for the odds of the rare fish.

---

## Enemies

![Enemies page](images/enemies.png)

Mobs by rank, then the named bosses by family. Normal mobs are off by default, so turn them on to see every camp. **Hide mobs below** leaves out the mobs under a number of health points. Named bosses always stay.

---

## Chests

![Chests page](images/chests.png)

- **Loot chests by rarity**: one box per color.
- **Hidden treasures**: chests you break open.
- **Dragons, Smuggler crates, Power cores**: what the zone announces. While they are far, they sit on the edge of the radar with an arrow.

---

## Dungeons & Mists

![Dungeons and Mists page](images/dungeons.png)

- Dungeon entrances by type, and by enchantment for solo and group ones. Boss lairs have their own boxes.
- Wisps, wisp cages, the Knightfall Abbey, and the Mists entrances by group size and enchantment.

---

## Ignore list

![Ignore list page](images/ignorelist.png)

Add a player, a guild or an alliance. These names never set off an alert. They still show in the player list.

---

## Settings

![Settings page](images/settings.png)

**Network** is the one to check when nothing shows up: at least one interface must be ticked and applied, and the page must say "Capturing on". Tick the VPN one if the game goes through a VPN. The addresses for a phone are at the bottom.

**Logs** and **Debug** help when you report a bug. **Reset all settings** puts everything back to its default, except your ignore list, the network interfaces, the backend logs and the recording.

---

## Phone and second PC

![The radar on a phone, upright and turned](images/phone.png)

Open the `(LAN)` address on any device of the same network. With **Players beside radar** on, turn the phone on its side: on most phones the player list sits next to the radar.

The sound alert plays on the PC that runs the radar. Interfaces, backend logs and traffic recording can only be changed from that PC.

---

## Picture-in-Picture

![The radar in a small window above the game](images/pip.jpg)

**PiP mode**, at the top right of the Radar page, puts the radar in a small window that stays above the others. Use it with the game in windowed or borderless mode. The red border and the screen flash show in it too.

The button only shows in browsers that support it, such as Chrome, Edge or Brave.

---

Something does not show up? See [Common Questions](../README.md#common-questions).
