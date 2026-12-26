## 🎂 One year of OpenRadar

The first release went out on December 1, 2025. Fifteen releases, 180 stars and close to 9,000 downloads later, this is the one I was working towards: the radar is stable, and it shows almost everything it can show.

It was not a quiet year. Four game updates broke the radar, and each time some of you had already opened an issue. Much of what is new below started as one of your messages.

So this is the last release of the year, and a big one. Thank you for this first year, and see you in the next 💜

![The radar in a black zone, with an alert when two players show up](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/demo.webp)

Closes #29, #100, #125, #166, #170, #212, #217, #237.

---

## 👀 Before and after

The same second of the same game session, in 2.3.0 and in 2.4.0.

![Before and after: sharp map, boss portraits, fish by kind, dragon portal with its countdown](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_radar.png)

![Before and after on a Road of Avalon](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_road.png)

![Before and after: the Resources page](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_resources.png)

---

## ⚠️ Before you upgrade

- **The download is bigger**: 232 MB on Windows instead of 63 MB, because of the new maps.
- **A bigger radar shows the same ground, only larger.** It used to show more ground. Lower the Zoom to see as far as before, and raise Icon size if you liked bigger pictures.
- **Your choices carry over.** Dungeons and Mists now have their own page, split from Chests.
- **Crystal Spider, Cobra and Beetle share one box**, which follows your old Crystal Spider choice. If you do not see them, tick Enemies > Named bosses > Crystal creatures.
- **Gone**: resource clusters, and the Event enemies filter, which matched no mob.

---

## 🎯 What's new

### 🗺️ Sharp maps

Up to 3000 px, instead of 500 to 800. Every Road of Avalon now has its map, and so do Hellgates, Corrupted Lairs, Smuggler's Dens, expeditions, arenas, hideouts and islands. Only the Mists and random dungeons have none, their layout changes each time.

Everything also sits on its exact spot. Things used to be drawn 11 % too far from you, and the distance rings were off.

### 💰 The treasures of the zone

<img src="https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/treasures.png" alt="Dragon portal, smuggler crates and a chest on the edge of the radar" width="480">

Dragon portals, smuggler crates, rich deposits, chests, power cores and turbulent Mists show on the edge of the radar as soon as the zone announces them, with an arrow, the distance and the time left before they open (#212). Hidden Treasures and other chests you break open show with their portrait, no longer as enemies. Rich deposits glow.

### ⏳ Countdowns for the Mists

<img src="https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/mists.png" alt="Inside a Mist, with its closing countdown" width="480">

The time left before the Mist you are in closes, and before a Mists or Knightfall Abbey entrance closes (#170). They follow the clock of the game server, not the one of your PC. The radar also stops jumping back to the previous Mist when you chain them.

### 🐲 Bosses, lairs and chests

<img src="https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/bosses.png" alt="Two crystal bosses on the radar" width="480">

- **World bosses** show with their portrait, one box per family: crystal creatures, Keeper, Morgana, Undead.
- **Boss lairs** no longer look like ordinary dungeons (#125).
- **Chests** show their real rarity, a "?" until the game reveals it, and leave the radar once emptied (#29).

### 🎣 Fishing

<img src="https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/fishing.png" alt="Fishing spots by kind, with the rare fish odds" width="480">

Single fish, shoals, chests and sharks each have their picture and their box. The violet label gives the best rare fish of the zone and its odds, and Resource count adds the catches left (#217).

### 🎨 Every page rebuilt

Each filter shows the picture the radar draws. Resources go by family, and one click now takes a whole enchantment or the whole grid, not only a tier. Same look on every page, from a phone to a wide screen.

### 🌿 More of what is around you, for longer

- **Resources** take their family and their count from the game data, so rich nodes are no longer the wrong resource or missing (#100, #237).
- **Nothing gets lost when you enter a zone.** About one zone entry in seventeen used to drop players or mobs that were already there.
- **Resources, mobs and players that stay in place** no longer vanish after 5 minutes.
- **Mobs show their real health** as soon as they appear, with Health bars on.
- **Spell icons** on player cards are the right ones (#166), and 139 missing ones were added. Turn on Spells on the Players page.
- **A full player list keeps hostile players first.**

### 🛡️ Steadier

- No more crash with two network interfaces, or when quitting and restarting.
- A frozen page or a sleeping phone no longer blocks the others.
- **Players now set off alerts in random dungeons.** The radar used to take every dungeon as safe, even in a black zone.
- Alerts keep coming while the tab is hidden, and the sound still plays after a restart with `r`.
- Other websites open on your PC can no longer read the radar or change its capture settings.

📖 New to the radar, or lost in the new pages? There is now a [user guide](https://github.com/Nouuu/Albion-Online-OpenRadar/blob/2.4.0/docs/USER_GUIDE.md).

<details>
<summary>🔧 Everything else</summary>

**On the radar**

- The fixed resource areas of a zone show on its edge, like the treasures.
- What a power core or turbulent Mists release stays on the radar until a player picks it up.
- Each type of wisp cage, each Mists entrance, champions, mini-bosses, bosses and Avalonian drones have their own picture.
- Pictures, names and bars share one scale: they follow the radar size, the zoom and the icon size together. There is a new ring at 5 m.
- The zone box shows the name and the PvP type of an island.
- Enchanted deposits still locked follow the static resource filters.

**In the pages**

- Texts and info bubbles are reworded, plainer and without repeats.
- The PiP button follows its window, and a change made in one tab shows in the others.
- A lost connection waits longer between two tries, up to 30 seconds.
- Game data that failed to load is asked again on the next visit.
- An idle radar page uses about half the CPU: two animations that never stopped are gone.

**In the terminal window**

- Logs keep coming while the search box is open.
- A busy port 5001 is reported instead of announcing an address that does not answer.
- The dashboard moved to Bubble Tea v2, and its footer is no longer cut in a small window.

**For developers**

- Leaner front end and back end, checked by replaying real captures before and after: same messages, and the same drawing apart from the fixes above.
- Go 1.27.5, golangci-lint 2.16, Vitest 5, and updated packages.
- `anonymize-pcap` masks names again: its event codes dated from before the October patch.
- Items, spells and mobs refreshed for game 1.32.050.
- 2,087 front-end tests, up from 1,492 at 2.3.0.
- The documentation was checked line by line against the code.

</details>

---

## 🙏 Thanks

@marlito22 made the maps of 200 Roads of Avalon show up (PR #233).

For the ideas, the reports and the screenshots behind this release: @Atour99999, @Drdr02, @forestez, @bigegg16, @zenonover, @oscarxdev, @DimaSergeew, @tc155426, @esconchetumare and @srn3dcom.

And everyone who opened an issue, answered someone else's question or left a star this year.

---

### Verification

```bash
sha256sum -c checksums-sha256.txt
```

### Requirements

**Windows:** Windows 10/11 (64-bit), [Npcap 1.87+](https://npcap.com/) - **Linux:** glibc 2.34+, libpcap (`apt install libpcap0.8`), plus `libasound2` without PulseAudio or PipeWire

---

**Full Changelog**: https://github.com/Nouuu/Albion-Online-OpenRadar/compare/2.3.0...2.4.0
