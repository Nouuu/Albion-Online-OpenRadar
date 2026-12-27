## 🎄 One year of OpenRadar

The first version of OpenRadar went out on December 1, 2025. Fifteen releases, 180 stars and close to 9,000 downloads later, here is a bit of a Christmas present: the radar is finally stable, and it shows almost everything it can show.

I started this project for myself. I like this game, and I wanted to play it in peace, without getting frustrated every now and then. Putting some time into it and turning it into a proper tool was fun.

It has been an emotional year on my side, with a few rough patches that are behind me now, and a lot of soul-searching.

And then there was you. Yes, that meant a lot of bug reports, and some of them landed on days when I was not in the mood. But mostly it meant encouragement and thank-yous, and that touched me. It kept me going, and it made me want every release to be clean and finished, never rushed. Much of what is new below started as one of your messages.

Thank you for this first year. Merry Christmas a little late, happy New Year a little early, and see you in 2027 💜

![The radar in a black zone, with an alert when two players show up](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/demo.webp)

Closes #29, #100, #125, #166, #170, #212, #217, #237.

---

## 👀 Before and after

The same moment of the same game session, 2.3.0 on the left, 2.4.0 on the right. Click a picture to see it full size.

<table>
<tr>
<td width="50%" valign="top">

[![The radar in a black zone, before and after](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_radar.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_radar.png)

**In a black zone.** Two crystal bosses were plain orange dots.

</td>
<td width="50%" valign="top">

[![A Road of Avalon, before and after](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_road.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_road.png)

**On a Road of Avalon.** Rich deposits and resource areas show on the edge.

</td>
</tr>
<tr>
<td width="50%" valign="top">

[![A river, before and after](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_river.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_river.png)

**Along a river.** Each fishing spot shows its tier, what is left, and the odds of a rare fish.

</td>
<td width="50%" valign="top">

[![Inside a Mist, before and after](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_mists.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_mists.png)

**In a Mist.** You see the time left, and a chest to go to.

</td>
</tr>
</table>

The settings pages changed just as much:

![The Resources and Chests pages, before and after](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_pages.webp)

---

## ⚠️ Before you upgrade

- **The download is bigger**, 230 MB instead of 63 MB. That is the new maps.
- **A bigger radar no longer shows more ground**, it shows the same ground larger. If you want to see as far as before, zoom out. If you liked bigger pictures, raise Icon size.
- **Your settings carry over.** Dungeons and Mists moved from the Chests page to their own page.
- **One checkbox now covers the Crystal Spider, Cobra and Beetle.** It keeps your old Crystal Spider choice. If you do not see them, tick Enemies > Named bosses > Crystal creatures.
- **Resource clusters are gone**, and so is the Event enemies filter, which never matched any mob.

---

## 🎯 What's new

### 🗺️ Maps you will not find anywhere else

![Five zone maps: forest, Road of Avalon, steppe, swamp and mountain](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/maps.webp)

I am quite proud of this one. Until now, the radar used the maps shared on community sites. They were 500 to 800 px wide, blurry as soon as you got close, and many zones had none.

OpenRadar now has its own: 1,197 maps, most of them 3000 px wide. As far as I know, nobody else has them in this quality. Here is the same ground up close, in the old maps and in the new ones:

![Close-ups of four zones, old maps on the left, new maps on the right](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/before_after_maps.webp)

Every Road of Avalon is there, and so are Hellgates, Corrupted Lairs, Smuggler's Dens, expeditions, arenas, hideouts and islands. Only the Mists and random dungeons go without, because their layout changes every time.

Things are also in the right place on them. The radar used to draw them 11% too far from you, and the distance rings were off.

<table>
<tr>
<td width="50%" valign="top">

### 💰 Treasures of the zone

[![Dragon portal, smuggler crates and a chest on the edge of the radar](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/treasures.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/treasures.png)

When the zone announces something, the radar points to it from its edge: dragon portals, smuggler crates, rich deposits, chests, power cores, turbulent Mists. You get the direction, the distance and the time left before it opens (#212).

Hidden Treasures and the other chests you break open have their own portrait now. They used to show up as enemies.

</td>
<td width="50%" valign="top">

### ⏳ Countdowns for the Mists

[![An open Mists entrance with 24 seconds left](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/portal.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/portal.png)

You can see how long you have left in a Mist, and how long an entrance to the Mists or to the Knightfall Abbey stays open (#170). The countdowns follow the clock of the game server, so they are right even if your PC clock is not.

The radar also stops jumping back to the previous Mist when you go from one to the next.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🐲 Bosses, lairs and chests

[![Two crystal bosses on the radar](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/bosses.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/bosses.png)

World bosses have their own portrait, and one checkbox per family: crystal creatures, Keeper, Morgana, Undead. Boss lairs no longer look like ordinary dungeons (#125).

Chests show their real rarity, with a "?" until the game reveals it. They leave the radar once they are empty (#29).

</td>
<td width="50%" valign="top">

### 🎣 Fishing

[![Fishing spots by kind, with the rare fish odds](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/fishing.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/fishing.png)

Single fish, shoals, chests and sharks each have their own picture and checkbox. The violet label is the best rare fish of the zone, with the odds of catching it.

Turn on Resource count to see how many catches are left (#217).

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🚨 Alerts in random dungeons

[![Red border and two hostile players in the list](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/alert.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/alert.png)

**You now get alerts in random dungeons.** The radar used to treat every dungeon as safe, even in a black zone.

Alerts also keep coming when the tab is hidden, and the sound still works after a restart with `r`.

</td>
<td width="50%" valign="top">

### 🎨 Every page rebuilt

[![The Dungeons and Mists page](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/dungeons.png)](https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/2.4.0/docs/images/dungeons.png)

Each filter shows the picture you will see on the radar. Resources are sorted by family, and one click takes a whole tier, a whole enchantment or the whole grid. It all works on a phone too.

New here, or lost in the new pages? There is a [user guide](https://github.com/Nouuu/Albion-Online-OpenRadar/blob/2.4.0/docs/USER_GUIDE.md) now.

</td>
</tr>
</table>

### 🌿 Fewer things go missing

- Rich nodes used to show as the wrong resource, or not at all. They are right now, and so is the count on every node (#100, #237).
- When you entered a zone, the radar could lose the players and mobs already around you, about once every seventeen zones. It no longer does.
- Resources, mobs and players that stay in place no longer vanish after 5 minutes.
- Mobs show their real health as soon as they appear. Turn on Health bars to see it.
- Player spells have the right icons, and 139 missing ones are in (#166). Turn on Spells on the Players page to see them.
- When the player list is full, hostile players stay on it first.

### 🛡️ More stable

- The radar no longer crashes with two network interfaces, or when you quit or restart it.
- A frozen page or a sleeping phone no longer blocks the other ones.
- Other websites open on your PC can no longer read the radar or change its capture settings.

<details>
<summary>🔧 Everything else</summary>

**On the radar**

- The resource areas of a zone show on the edge of the radar, like the treasures.
- What a power core or turbulent Mists release stays on the radar until a player picks it up.
- Wisp cages, Mists entrances, champions, mini-bosses, bosses and Avalonian drones have new pictures.
- Pictures, names and bars all follow the radar size, the zoom and the icon size. There is a new ring at 5 m.
- The zone box shows the name and the PvP type of an island.

**In the pages**

- The texts and info bubbles are reworded, in plainer English.
- A change made in one tab shows in the others.
- When the connection drops, the radar waits longer between two tries, up to 30 seconds.
- Game data that failed to load is asked again on your next visit.
- An idle radar page uses about half the CPU it used to.

**In the terminal window**

- Logs keep coming while you search.
- If port 5001 is taken, the radar says so.
- The bottom of the window is no longer cut when it is small.

**For developers**

- The front end and the back end lost a lot of code. Real captures were replayed before and after to check that nothing else changed.
- Go 1.27.5, golangci-lint 2.16, Vitest 5, Bubble Tea v2 and other package updates.
- `anonymize-pcap` masks player names again. It had missed the event codes of the October patch.
- Items, spells and mobs are up to date with game 1.32.050.
- 2,087 front-end tests, up from 1,492 in 2.3.0.

</details>

---

## 🙏 Thanks

To @marlito22, who got the maps of 200 Roads of Avalon to show up (PR #233).

To @Atour99999, @Drdr02, @forestez, @bigegg16, @zenonover, @oscarxdev, @DimaSergeew, @tc155426, @esconchetumare and @srn3dcom, for the ideas, reports and screenshots behind this release.

And to everyone who opened an issue, helped someone else or left a star this year.

---

### Verification

```bash
sha256sum -c checksums-sha256.txt
```

### Requirements

**Windows:** Windows 10/11 (64-bit), [Npcap 1.87+](https://npcap.com/) - **Linux:** glibc 2.34+, libpcap (`apt install libpcap0.8`), plus `libasound2` without PulseAudio or PipeWire

---

**Full Changelog**: https://github.com/Nouuu/Albion-Online-OpenRadar/compare/2.3.0...2.4.0
