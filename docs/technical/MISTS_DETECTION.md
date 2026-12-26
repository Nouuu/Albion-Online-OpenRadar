# Mists Detection

How OpenRadar detects portals, feu follets (wisp signs), and wisp cages in the Mists biome.

*Last verified against code: 2026-11-01. Codes are post 2026-10-12 patch, which removed one event after NewMob and moved every code at or above 124 down by 1.*

## Detection surface

The Mists has three radar-visible facets. All three are reached via the existing event pipeline. No event code is dedicated to feu follets in the way one might expect from naming.

| Facet | Source event | Handler path | Drawing |
|---|---|---|---|
| Mist portal (open) | `EventCodes.NewMob` (123) with `MISTS_<TYPE>_<COLOR>` name | `MobsHandler.NewMobEvent` -> `AddMist` -> `mobs.mistList` | `MobsDrawing.invalidate` (portal) and `MistsWispDrawing.invalidate` (feu follet view) |
| Wisp cage (interior) | `EventCodes.NewCagedObject` (532) | `WispCageHandler.newCageEvent` | `WispCageDrawing.invalidate` |
| Feu follet (pre-portal) | Same as portal: NewMob 123 with `MISTS_<TYPE>_<COLOR>` name | `MobsHandler.mistList` (shared) | `MistsWispDrawing.invalidate` reads `mobs.mistList` |

Feu follets and open portals share the same backing store. The visual difference is rendered by two separate Drawings reading the same list.

The wisp route is gated on the `MISTS_` name prefix. A NewMob carrying any other server name falls through to `AddEnemy` and picks up its classification from the mob table. Without that gate every named mob reached the wisp list, which is how event champions, power-crystal wisps and anniversary statues ended up drawn as wisp signs (#145). The prefix is the discriminant rather than the portal typeIds because a portal is not pinned to one typeId: the local capture corpus carries `MISTS_*` names on typeIds 94, 95, 96, 116 and 121.

## Portal naming and rarity

Portal names follow the pattern `MISTS_<TYPE>_<COLOR>`:

- `<TYPE>` is one of `SOLO`, `DUO`.
- `<COLOR>` is the PvP zone tag: `YELLOW`, `GREEN`, `BLUE`, `PURPLE`, `RED`. **It is not the rarity.**

`MobsHandler.NewMobEvent` reads the rarity from `Parameters[34]` and passes it into `AddMist`, which stores it as `mist.enchant`. Values 0 to 4 map to Common, Uncommon, Rare, Epic, Legendary. Live evidence from a "Peu commun" YELLOW portal confirmed the path on 2026-04-23 (green `mist_1` icon), back when the enchant sat at `Parameters[33]`; Dragonfire (2026-08-31) shifted it to `[34]`. Settings gate uses `settingMistsEnchant<enchant>`.

Pre-patch captures also carried the rarity in `Parameters[8]` (evidence behind the PR #78 dungeon enchant fix). Since the 2026-06-29 patch and before Dragonfire, `Parameters[8]` on portal NewMob events held an `[x, y]` position instead (2026-07-05 capture, typeId 116), with the enchant still at `Parameters[33]` at that time. Only Common portals (`Parameters[33]=0` in that capture) were observed in that window, so the rarity slot needed confirmation against a non-Common portal. The 2026-09-03 capture shows a non-Common value at the post-Dragonfire index, but which rarity each value names is still open (see Open observations).

## Feu follet rendering

`MistsWispDrawing.invalidate` iterates `mobs.mistList` and gates each entry through:

1. `settingMistsWisps` master toggle (early return when off).
2. `settingMistsEnchant<rarity>` based on `mist.enchant`.
3. `settingMistsSolo` or `settingMistsDuo` based on the portal type.
4. `settingDebugMistsWispIds` (optional overlay of the entity id for live capture work).

The image is `mist_<enchant>.webp`. The drawing reuses the portal asset rather than a dedicated `wisp_sign.webp`.

## Wisp cage indexing

`WispCageHandler.newCageEvent` maps the parameters as follows (re-verified against the 2026-07-05 capture, 9 occurrences of event 532):

| Parameter | Meaning |
|---|---|
| `Parameters[0]` | entity id |
| `Parameters[2]` | `[x, y]` position |
| `Parameters[4]` | cage name string (e.g. `SHARED_FILL_CAGE_WISP_MOR_A`) |
| `Parameters[5]` | cage state: 1 closed, 2 open, 0 seen on a smuggler cage |

The pre-patch `Parameters[1]` scalar is no longer present.

A cage announced with `Parameters[5]==2` is already open and cannot be used: the handler skips it, and removes a known cage announced again as open. `CagedObjectStateUpdated` carries the same state at `Parameters[1]`; the 2026-11-01 capture shows a cage spawned with 1, then `CagedObjectStateUpdated` with 2 when it was opened.

## Mists instance map identifier

The Join response sets the map. `Event 521 MistsPlayerJoinedInfo` follows it on every Mists instance (Mist or Mists dungeon):

- `Parameters[2]` = the place the immediate return exit leads back to, never the current instance.
- `Parameters[3]` = `true` when that place is a Mists instance (`@MISTS@` or `@MISTSDUNGEON@`), absent for a world zone.
- `Parameters[4]` = the world zone the border exits lead to.
- `Parameters[5]` = closing time of the current instance, in ticks of 100 ns. The zone box counts down to it.

`EventRouter.onEvent` keeps the closing time. It applies `Parameters[2]` as the map only when `Parameters[3]` is true and the map is not a Mists instance. `Event 520 NewMistsImmediateReturnExit` fires on ImmediateReturn exits and matches the op `MistsUseImmediateReturnExit` responses observed in browser logs; 520, 522 and 531 remain unrouted.

## Reference event codes

| Code | Symbol | Status |
|---|---|---|
| 123 | NewMob | Routed. Mob spawns; a portal wisp carries its `MISTS_*` tag at `Parameters[33]` since Dragonfire, its enchant at `[34]`. |
| 532 | NewCagedObject | Routed. Wisp cages. |
| 533 | CagedObjectStateUpdated | Routed. Cage opened. |
| 521 | MistsPlayerJoinedInfo | Routed. Sent after each Mists Join; carries the closing time of the instance. |
| 520 | NewMistsImmediateReturnExit | Not routed. Mists exit signal. |
| 522 | NewMistsStaticEntrance | Not routed. |
| 531 | MistsEntranceDataChanged | Not routed. |
| 525 | NewMistsWispSpawn | Not routed. Initial design assumed this carried feu follets; runtime evidence (re-confirmed post-patch on 2026-07-05, feu follets detected live via NewMob name) shows otherwise. Payload observed x22 in the 2026-07-05 Mists capture: `Parameters[0]` id, `Parameters[1]` `[x, y]`, `Parameters[2]` in {90, 180, 270} (likely an orientation), no rarity field. Out of scope until live evidence clarifies its semantics. |

## Open observations

- Mists rarity at the cluster level (instance-wide, before portals appear) lives in the `ChangeCluster` operation response `Parameters[3]` byte array, last byte. Reaching it requires plumbing a Mists-zone capture with opcode 41 response into a fixture and a cluster-level rarity store.
- Events 520/522/525/531 are received but not consumed. A follow-up PR should route them into a Mists state surface readable by drawings.
- Portal rarity arrives at `Parameters[34]` since Dragonfire; the 2026-09-03 capture carries a duo portal (`MISTS_DUO_BLACK`) with value 2. The 0 to 4 map reads 2 as Rare, while that portal was noted as Uncommon. No capture pairs a value with the rarity shown in game, so the map is unconfirmed.
