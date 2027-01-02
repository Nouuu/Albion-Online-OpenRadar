# OpenRadar user guide

How to read the radar, and what each page is for. If you have not installed it yet, start with the [README](../README.md#quick-start).

The pictures come from real game sessions, replayed with made-up player names.

**On this page**: [First start](#first-start) · [Reading the radar](#reading-the-radar) · [Zone unknown or wrong map](#zone-unknown-or-wrong-map) · [Route](#route) · [Radar settings](#radar-settings) · [Players](#players) · [Resources](#resources) · [Fishing](#fishing) · [Enemies](#enemies) · [Chests](#chests) · [Dungeons & Mists](#dungeons--mists) · [Ignore list](#ignore-list) · [Settings](#settings) · [Phone and second PC](#phone-and-second-pc) · [Picture-in-Picture](#picture-in-picture)

---

## First start

1. Start OpenRadar. A terminal window opens. Keep it open: closing it stops the radar.
2. Open one of the addresses at the top of that window in your browser.
3. Launch Albion. If you are already in game, open the map of your zone there: the radar has missed your arrival, and the map [tells it where you are](#zone-unknown-or-wrong-map).

<img src="images/OpenRadar.gif" alt="Terminal dashboard: logs, stats and configuration" width="700">

The lights at the top right show what is running: HTTP and WS are the web server, CAP is the capture. Press `3` for the list of shortcuts, `r` to restart, `q` to quit.

There is no Save button. Your choices are saved as you make them, in the browser you are using.

---

## Reading the radar

![Radar page with the player list beside the radar](images/radar_1.png)

You are the blue arrow in the center, turned the way you face. It points to the top until you first move. The rings are 15, 30 and 60 meters away. The box at the top left gives the zone, its tier and its PvP type. The one at the top right counts what is on the radar.

**What is around you**

| Picture | Meaning |
|---|---|
| Resource | A node, or a creature you can gather. The frame gives its tier and enchantment |
| Resource with a golden glow | A rich deposit |
| Green dot | A normal mob. Off by default |
| Yellow, orange or red marker | A champion, a mini-boss or a boss |
| Round portrait | A named boss, an Avalonian drone, or a chest you break open |
| Chest in color | A loot chest. Green, blue, purple or yellow for its rarity, a "?" until the game reveals it |
| Fish | A fishing spot. Two fish for a shoal, with how many are left when **Resource count** is on. See [Fishing](#fishing) for what can bite |
| Wisp | Catch it to open an entrance to the Mists |

Dungeons, boss lairs, Hellgates and Mists entrances each have their own picture. You can see them all on the [Dungeons & Mists](#dungeons--mists) page.

**What is farther away**

| Sign | Meaning |
|---|---|
| Picture on the edge, with an arrow | Something the zone announces, or the next exit of your [Route](#route), with its direction and distance |
| Orange time | Time left before it opens |
| Green time | Time left before it closes |

Four examples:

<table>
  <tr>
    <td width="50%"><img src="images/treasures.png" alt="Treasures of the zone on the edge of the radar"></td>
    <td width="50%"><img src="images/mists.png" alt="Inside a Mist"></td>
  </tr>
  <tr>
    <td><strong>Treasures of the zone.</strong> At the lower left, a dragon portal 698 m away opens in 28 minutes, next to smuggler crates. At the lower right, a chest opens in under two minutes.</td>
    <td><strong>Inside a Mist.</strong> The zone box shows its tier and how long it has left. You can see a wisp cage, fishing spots, and what a turbulent Mists release left on the ground.</td>
  </tr>
  <tr>
    <td><img src="images/deposits.png" alt="Rich deposits and a loot chest"></td>
    <td><img src="images/portal.png" alt="Open Mists entrance with its countdown"></td>
  </tr>
  <tr>
    <td><strong>Rich deposits and a loot chest.</strong> The chest is blue and opens in 23 minutes. The arrows point to two deposits, one of them locked for another hour.</td>
    <td><strong>An open Mists entrance.</strong> Duo, enchantment 2, and 23 seconds left to get in.</td>
  </tr>
</table>

You will not see other players on the map, because the game encrypts their position. They are in the player list instead.

### Trace behind you

![The trace of the last 30 seconds, then of the last 5 minutes in pink](images/trace.webp)

Small dots show where you went in the last 30 seconds, with or without a Route. Old dots are darker, so you can tell one passage from another when you go in circles. Zoom in to see the trace in more detail. It starts again in each zone.

In the [Radar settings](#radar-settings), you can turn it off, keep it up to 5 minutes, and pick its color.

---

## Zone unknown or wrong map

**Radar lost? Open the map of your zone in the game.** It is the quickest way to put the radar right, without changing zone.

The radar learns where you are each time you enter a zone. If you start it in the middle of one, it has missed your arrival. The box at the top left says `Zone unknown`, and your resources and mobs have no map under them.

![The same spot before and after the map of the zone was opened in the game](images/zone_unknown.webp)

As soon as you open the map, the radar has:

- the name of the zone, its tier and its PvP type,
- its map, under your resources and mobs,
- the right alerts for that PvP type, see [Alerts](#alerts),
- the fish that can bite there, with their chances.

If nothing changes:

- Close the world map first. The radar ignores a map you open from there, because it can be the map of any zone.
- You probably opened the same map less than 30 seconds ago. Wait 30 seconds, then open it again.

### The radar shows another zone

Once the zone is known, you can look at any other map: the radar stays where you are. So if it shows the wrong zone, opening the map is not enough. This can happen if you started the radar with the world map open, then picked another zone there.

Press `r` in the terminal window to restart the radar, close the world map, then open the map of your zone. Entering another zone puts it right too.

### Started inside a Mist, an abbey or a random dungeon

These places take their PvP type from the zone you came from. If you start the radar inside one of them, it has missed that zone. The map then gives the name only, and the box says `PvP type unknown`.

![A Mist whose PvP type is unknown, then known](images/mist_unknown.webp)

In a Mist, the first wisp tells the type, or the first Heretic, Morgana or Undead mob of tier 5 or 8. In an abbey or a dungeon, it stays unknown until you leave. An island shows as `Island`, without its map.

If you only restarted the radar and its page stayed open, the map is enough. The page gets back what it already knew: the PvP type and, in a Mist, the tier, the map and the time left.

**Be careful while the zone or its PvP type is unknown: only hostile players raise an alert.** In a black Mist, nearly everyone shows as passive, so the radar stays silent for most of the players who can attack you.

---

## Route

Pick a zone or a city, and the radar leads you there: a line to the next exit, and the list of the zones to cross.

![The blue line goes around rocks and enemies, and the Route panel under the radar lists the zones to Thetford](images/route.webp)

1. Under the radar, type a name in **Route**. Cities, towns and open world zones are all there.
2. Click the one you want. The Route starts from where you stand. If the panel says `Waiting for your next step`, move a little.
3. Follow the line. In the next zone the Route goes on by itself, even if you took another exit.

It ends when you enter the zone you picked, or when you click **Stop**. Your destination and your switches stay when you reload the page, and each device has its own.

### On the radar

| Sign | Meaning |
|---|---|
| Blue line | The way to the next exit, around walls, trees, water and cliffs, by the bridges and the fords |
| Red dashes on the line | Enemies will attack you there, and there is no other way |
| Yellow signpost | The next exit |
| Compass | The Travel Planner |
| Portal in the color of a city | The portal between a Conquerors' Hall and its Portal Town |
| Blue portal | The S.A.F.E. portal of a Portal Town |

<table>
<tr>
<td width="45%">

[![The line moves away from two enemies, in a real game](images/route_around.webp)](images/route_around.webp)

</td>
<td valign="top">

The line goes around the enemies that attack on sight, even those you hide on the [Enemies](#enemies) page. Animals that attack count too, such as wolves, bears and cougars. Peaceful ones do not. It knows the biggest camps before you see them, and the other enemies as soon as they come on the radar.

Here, the line has just changed. The old one, red where two enemies attack, fades out while the new one goes around them.

If you ride past an enemy all the same, the line goes straight on from there.

</td>
</tr>
</table>

Cities and towns have no line, nor do the halls, markets and banks inside them. The sign of the next exit then sits on the edge of the radar, with its direction and distance.

### The panel

![A Route with its three badges: paid, one red zone, two black zones](images/route_panel.webp)

The top of the section gives your destination, the zones left, the distance and the time at your current speed. It stays there when you fold the section. The list under it gives each zone with its tier and its PvP type, and the first one is where you are.

Up to three badges warn you about what is ahead:

- **Paid**: a journey on the way costs silver. The distance is then the one you do on foot.
- **Red zones** and **black zones**, with how many of them you will cross.

| Switch | At first | When it is on |
|---|---|---|
| **Enemies** | On | The line goes around them |
| **Red zones**, **Black zones** | On | The Route crosses as few as possible. It never refuses: on foot from a royal city, Caerleon takes at least three red zones |
| **City portals** | On | The Route can use the portal of a Conquerors' Hall, and the free journey between a royal city and its Portal Town |
| **Fast travel** | Off | The Route can use the paid journeys of the Travel Planner, between the royal cities, Brecilien and Caerleon |
| **S.A.F.E. portals** | Off | The Route can use the paid portal of a Portal Town, which takes you to a random zone of the Outlands |

When there is no way, the panel names the switch that opens one.

### Paid journeys

Fast travel and S.A.F.E. portals cost silver, more with a full bag. The radar does not know the price: look at it in the game before you pay.

- **Caerleon**: the Travel Planner takes you there, or away from there, with an empty bag only. The step says `empty bag`.
- **S.A.F.E. portals**: there are 43 zones where you can land, and nobody knows which one before. The Route picks the portal only when that is better on average. The list then ends with `Arrival at random`, the badges have no number, and the Route starts again from where you land.

### When it pauses

The Route pauses in the Mists, in dungeons and on the Roads of Avalon, and goes on when you leave. In an [unknown zone](#zone-unknown-or-wrong-map), open the map of the zone in the game.

### What it does not do

- It leads to a zone, not to a point inside it: no chest, no dungeon.
- It never goes through a dungeon or the Roads of Avalon.
- It reaches Brecilien and the four zones around it only with **Fast travel** on.
- It does not avoid players, because the game encrypts their position.

---

## Radar settings

![Radar settings panel](images/radar_3.png)

The panel is under the radar, below the Route.

| Setting | Use |
|---|---|
| **Zoom** | Zoom out to see farther |
| **Icon size** | Makes the pictures, names and counters bigger or smaller |
| **Max size** | Makes the radar bigger, up to 1200 px. You see the same ground, only larger |
| **Fit to screen** | Makes the radar as large as the window allows |
| **Players beside radar** | Puts the player list to the right, when the window is wide enough |
| **Map background, Stats box** | Show or hide each of them |
| **Zone info box** | Shows the zone, its tier, its PvP type and the time left in a Mist. When it is off, the box still comes back while the [zone or its PvP type is unknown](#zone-unknown-or-wrong-map) |
| **Trace behind you** | [Dots where you went](#trace-behind-you). Under it, how long they stay and their color |
| **Resource count, Resource distance** | Add what is left on a node, and how far it is |
| **Tier color badges** | Replace the resource pictures with colored squares |
| **Keep screen awake** | On touch screens, keeps the screen on while the radar is open |

The same spot, with three ways to show resources:

![Pictures only, with count and distance, or as tier color badges](images/display_options.png)

---

## Players

![Player list with a hostile and a faction player](images/radar_2.png)

The list on the Radar page shows who is around, with their guild, alliance, gear, average item power and health. You can add their spells on the Players page. In a black zone, everyone counts as hostile.

<table>
<tr>
<td width="58%">

[![Players page](images/players.png)](images/players.png)

</td>
<td valign="top">

On the Players page, you choose who is listed, what a card shows, and how the radar warns you.

A card has its health bar as soon as the player shows up, and the bar follows every hit.

</td>
</tr>
</table>

### Alerts

**The three alerts are off by default.** Turn on the ones you want.

![Red border around the radar, with two hostile players in the list](images/alert.png)

| Alert | What it does |
|---|---|
| **Screen flash** | Flashes red once when a threat shows up |
| **Red border on threat** | Pulses around the radar for as long as the threat is there |
| **Sound alert** | Plays on the PC running the radar. You can pick one of eight sounds, and set the volume and the cooldown |

In a black zone, any player is a threat. In a yellow or red zone, hostile players are, and so are the players of the enemy factions you ticked. In a safe zone, nobody is. While the PvP type is [unknown](#zone-unknown-or-wrong-map), only hostile players are. The Mists, the Roads of Avalon and random dungeons have [their own rules](../README.md#threat-alerts).

### Enemy factions

The Alerts section of the Players page starts with the six faction cities. None is ticked at first. Tick the ones you want to be warned about, and turn on at least one of the three alerts above.

Players who fight for a ticked city then raise the same alerts as a hostile player, in yellow and red zones. In a black zone they already do, like everyone else.

![Red border in a yellow zone, for a player who fights for Thetford](images/alert_faction.png)

---

## Resources

![Resources page](images/resources.png)

Pick a family at the top, then click the pictures you want on the radar. To go faster, use the checkboxes: above a column for a whole tier, left of a row for a whole enchantment, next to the title for everything.

**Static** resources do not move. **Living** ones are creatures you kill first, then gather. T4 to T8 are on by default.

The last tab is [Fishing](#fishing).

---

## Fishing

![The radar while the float waits, when a fish bites, and with a fish on the hook](images/fishing_minigame.png)

Cast your line, and a band appears at the bottom of the radar:

| When | What the band says |
|---|---|
| **The float waits** | How long you have waited, whether the float is in a spot or in open water, and every fish that can bite with its chance. Rare fish are in violet |
| **A fish bites** | `BITE!`, and the 3 seconds you have to pull. Water rises around the radar |
| **The fish is on the hook** | `COMMON` or `RARE`, and the fish it can still be. You can land it, or cancel and cast again: a fish you do not land goes back to its spot |

The chances come from the game files, by tier and biome of the zone. They fit 263 fish hooked in tier 4 to 6 zones, in swamps and in the Mists. The other tiers, the other biomes, the sea and the cities have not been checked in game. A fishing chest or a shark has no list of fish.

The game never says which fish waits in the water. The radar knows no more than you do until the fish is on the hook.

In **Resources**, the **Fishing** tab has one checkbox per kind of spot, and a switch each for the odds, the waves and a sound at the bite. The sound is off by default. It plays on the PC running the radar, with its own volume, and stays silent for one second after a threat alert.

---

## Enemies

<table>
<tr>
<td width="58%">

[![Enemies page](images/enemies.png)](images/enemies.png)

</td>
<td valign="top">

Mobs are sorted by rank, and the named bosses by family.

Normal mobs are off by default. Turn them on if you want to see every camp.

**Hide mobs below** clears the small ones off the radar, by health. Named bosses always stay.

</td>
</tr>
</table>

---

## Chests

<table>
<tr>
<td width="58%">

[![Chests page](images/chests.png)](images/chests.png)

</td>
<td valign="top">

Loot chests have one checkbox per rarity.

Hidden treasures are the chests you break open.

Dragons, smuggler crates and power cores are announced by the zone, so the radar can point to them while they are still far away.

</td>
</tr>
</table>

---

## Dungeons & Mists

<table>
<tr>
<td width="58%">

[![Dungeons and Mists page](images/dungeons.png)](images/dungeons.png)

</td>
<td valign="top">

The first part is for dungeon entrances and boss lairs.

The second is for wisps, wisp cages, the Knightfall Abbey and the entrances to the Mists.

Each checkbox shows the picture you will see on the radar.

</td>
</tr>
</table>

### Inside a Mist

<table>
<tr>
<td width="58%">

![A river crossing, a camp and its pond, a heretic camp, the exit to the Roads of Avalon](images/mists_map.webp)

</td>
<td valign="top">

The zone box gives the tier of the Mist, and the map shows up most often as you arrive.

Every Mist draws its own camps, ponds and special exits. The radar shows plain woods in their place until you come close, then the real thing with its walls and its ways in.

The spots on the water follow the tier: the fish and the odds are those of the Mist.

</td>
</tr>
</table>

---

## Ignore list

<table>
<tr>
<td width="58%">

[![Ignore list page](images/ignorelist.png)](images/ignorelist.png)

</td>
<td valign="top">

Add your friends, your guild or your alliance here.

They will not set off any alert, but you still see them in the player list.

</td>
</tr>
</table>

---

## Settings

<table>
<tr>
<td width="50%">

[![Settings page](images/settings.png)](images/settings.png)

</td>
<td valign="top">

**If nothing shows up on the radar, look at Network first.** At least one interface must be ticked and applied, and the page must say "Capturing on".

If you play through a VPN, tick its interface.

The addresses to open on a phone are at the bottom of that section.

**Logs** and **Debug** are useful when you report a bug.

**Reset all settings** brings back the defaults. It keeps your ignore list, your network interfaces and what you chose to record.

</td>
</tr>
</table>

---

## Phone and second PC

![The radar on a phone, upright and turned](images/phone.png)

Open the `(LAN)` address on any device connected to the same network. You can do it at any time: the page starts with the zone that the radar on the PC already knows.

On a phone, turn on **Players beside radar** and hold it sideways. On most phones, the player list then fits next to the radar.

The alert sound always plays on the PC running the radar. Network interfaces, backend logs and recording can only be changed from that PC.

---

## Picture-in-Picture

<table>
<tr>
<td width="58%">

[![The radar in a small window above the game](images/pip.jpg)](images/pip.jpg)

</td>
<td valign="top">

Click **PiP mode** at the top right of the Radar page.

The radar opens in a small window that stays on top of the game, as long as you play in windowed or borderless mode. The red border and the flash show there too.

No button? Your browser does not support it. Chrome, Edge and Brave do.

</td>
</tr>
</table>

---

Something is missing from your radar? See the [common questions](../README.md#common-questions).
