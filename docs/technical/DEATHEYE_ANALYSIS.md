# DEATHEYE comparison

Why OpenRadar diverged from DEATHEYE on architecture and what we kept from its design.

*Last verified against code: 2026-12-27.*

## Two philosophies

DEATHEYE is an older Albion radar. It used a Photon MITM proxy (Cryptonite) to decrypt the encrypted events and parsed full XML dumps for items, mobs, and harvestables. The result was a complete picture of the game state at the cost of a complex, detection-prone runtime.

OpenRadar took the AlbionRadar route: passive pcap on UDP 5056, no MITM, no game traffic modification. The runtime is simpler and the threat model is lighter, but live player positions are not available (see `PLAYER_POSITIONS_MITM.md`).

| Concern | DEATHEYE | OpenRadar |
|---|---|---|
| Capture | Photon MITM (Cryptonite) | passive pcap (gopacket, libpcap) |
| Player positions | yes | no (XOR-encrypted, see MITM doc) |
| Player spawn / identity | yes | yes |
| Mobs / resources | yes | yes |
| Harvestables (static) | yes | yes |
| Living harvestables (critters) | yes | yes |
| Item database | XML parse | JSON dumps (`web/ao-bin-dumps`) |
| Item power | real values from XML | real values from `itemsDatabase` |
| Mob TypeID resolution | offset 16 | offset 16 |
| Dungeon enchant source | `Parameters[8]`, before the 2026-08-31 update | `Parameters[9]` |

## Lessons we kept

1. **The mob TypeID is the position in `mobs.min.json` plus 16.** `MobsDatabase.OFFSET` holds the 16. The tier of a living resource is the `t` field of its entry, with no correction. `tools/offset-validate` lists the TypeIDs of a capture, to compare after a data refresh.
2. **Dungeon enchant has its own key.** `DungeonsHandler` reads it from `Parameters[9]` of `NewRandomDungeonExit`. `Parameters[7]` is a type or variant id. Mists entrances carry their rarity in the same `Parameters[9]`.
3. **Item power comes from real values.** Guessing it from item id ranges gives misleading numbers. `ItemsDatabase` loads `items.min.json`, and `Player.getAverageItemPower` in `PlayersHandler.js` reads `itempower` through `getItemById(id)`.
4. **Item ids and mob TypeIDs are separate.** The same number can be a quest token in the item catalog and a T1 Hide rabbit in the mob catalog. Each has its own lookup table.

## Lessons we did not adopt

- **MITM proxy.** Three to four weeks of work, increased detection risk, no PvE gain.
- **XML parsing in the browser.** OpenRadar uses precomputed minified JSON dumps shipped under `web/ao-bin-dumps`. `tools/update-ao-data.ts` turns the upstream data into the subset the radar reads, and `tools/compress-game-data.ts` compresses it. `tools/download-and-optimize-item-icons.ts` and `tools/download-and-optimize-spell-icons.ts` fetch the icons.
- **Full mobs.xml import.** `mobs.min.json` carries only the fields the radar reads, and `MobsDatabase.js` indexes it. `tools/update-ao-data.ts` regenerates it after a game update, because a TypeID is a position and every inserted mob shifts the next ones.

## Files involved

| File | Source of truth |
|---|---|
| `web/scripts/data/ItemsDatabase.js` | item id, name, tier, enchant, item power |
| `web/scripts/data/MobsDatabase.js` | mob template, harvest type, `OFFSET = 16` |
| `web/scripts/data/HarvestablesDatabase.js` | harvestable entry by position: family, yields |
| `web/ao-bin-dumps/*.min.json`, `zones.json` | precomputed JSONs |
| `tools/update-ao-data.ts` | upstream data to JSON pipeline |

## Reference

Public DEATHEYE source: `W4RPWISH/AlbionRadar-DEATHEYE_2pc`, last updated in January 2025. When the protocol drifts, OpenRadar checks against two maintained projects: `Triky313/AlbionOnline-StatisticsAnalysis` and `ao-data/albiondata-client`.
