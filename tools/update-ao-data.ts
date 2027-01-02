import fs from 'fs';
import path from 'path';
import {pathToFileURL} from 'url';
import {downloadFile, DownloadStatus} from "./common";

const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/refs/heads/master';
export const OUTPUT_DIR = 'web/ao-bin-dumps';

// Zone types and their PvP classification
type PvpType = 'safe' | 'yellow' | 'red' | 'black';

interface ZoneInfo {
    name: string;
    type: string;
    pvpType: PvpType;
    tier: number;
    file: string;
    bounds?: {min: [number, number], max: [number, number]};
    areas?: [string, number, number][];
    landmarks?: [number, number][];
    slots?: [number, number, number, number][];
    links?: ZoneLink[];
    safePortal?: SafePortal;
}

type ZoneLink = [kind: string, zone: string, x: number, y: number, arrivalX: number, arrivalY: number];

interface SafePortal {
    at: Point;
    arrivals: string[];
}

// ============================================================================
// Minified Data Structures
// ============================================================================

/**
 * Minified item: { n: name, p: itempower }
 * Index in array = sequential ID (1-based in original, 0-based in minified)
 */
interface MinifiedItem {
    n: string;
    p: number;
    t?: string;
    cat?: string;
    slot?: string;
    h2?: boolean;
}

/**
 * Minified mob: { u: uniqueName, t: tier, c: category, n: namelocatag, l?: lootType, lt?: lootTier }
 * Index in array = typeId - MobsDatabase.OFFSET
 */
interface MinifiedMob {
    u: string;
    t: number;
    c?: string;
    n?: string;
    l?: string;
    lt?: number;
    fame?: number;
    hp?: number;
    avatar?: string;
    danger?: string;
    aggro?: number;
    wb?: string;
}

/**
 * Minified spell: { n: uniqueName, i: uiSprite }
 * Index in array = spell id on the wire: depth-first position in spells.xml, null for a channeling slot
 */
interface MinifiedSpell {
    n: string;  // uniqueName
    i?: string; // uiSprite (icon) - optional
    t?: string; // type (passivespell, activespell, togglespell)
}

/**
 * Minified harvestable: array index = position of the entry in harvestables.xml.
 * t is keyed by tier, y[k-1] is the yield of charge level k.
 */
interface MinifiedHarvestable {
    n: string;
    r: string | null;
    t: Record<string, {y: number[]}>;
}

interface MinifiedTreasure {
    h?: string;
    t?: number;
    a?: 1;
    c?: 1;
    i?: string;
    l?: number;
    s?: number;
    r?: number;
    u?: 1;
}

// ============================================================================
// Minification Functions
// ============================================================================

/**
 * items.txt is the canonical source of (numericId, uniqueName) pairs.
 * items.json only supplies metadata for a uniqueName.
 */
async function buildItemsArray(itemsJsonRaw: any): Promise<(MinifiedItem | null)[]> {
    const metaByName = new Map<string, {itempower: number, type: string, cat?: string, slot?: string, h2?: boolean}>();
    const itemsRoot = itemsJsonRaw?.items;

    if (itemsRoot) {
        const itemTypes = [
            'hideoutitem', 'trackingitem', 'farmableitem', 'simpleitem',
            'consumableitem', 'consumablefrominventoryitem', 'equipmentitem',
            'weapon', 'mount', 'furnitureitem', 'journalitem', 'labourercontract',
            'mountskin', 'crystalleagueitem'
        ];

        for (const itemType of itemTypes) {
            if (!itemsRoot[itemType]) continue;
            const arr = Array.isArray(itemsRoot[itemType]) ? itemsRoot[itemType] : [itemsRoot[itemType]];

            for (const item of arr) {
                const uniqueName = item['@uniquename'];
                if (!uniqueName) continue;

                const baseMeta = {
                    itempower: parseInt(item['@itempower'] || '0') || 0,
                    type: itemType,
                    cat: item['@shopcategory'] || undefined,
                    slot: item['@slottype'] || undefined,
                    h2: item['@twohanded'] === 'true' ? true : undefined,
                };
                metaByName.set(uniqueName, baseMeta);

                if (item.enchantments?.enchantment) {
                    const encs = Array.isArray(item.enchantments.enchantment)
                        ? item.enchantments.enchantment
                        : [item.enchantments.enchantment];

                    for (const enchant of encs) {
                        const lvl = parseInt(enchant['@enchantmentlevel'] || '0') || 0;
                        const power = parseInt(enchant['@itempower'] || '0') || 0;
                        const enchName = `${uniqueName}@${lvl}`;
                        metaByName.set(enchName, {
                            ...baseMeta,
                            itempower: power || baseMeta.itempower,
                        });
                    }
                }
            }
        }
    }

    console.log(`📥 Downloading items.txt for canonical IDs...`);
    const txtContent = await fetchText('formatted/items.txt');

    // Line format: "8952: T7_HEAD_PLATE_AVALON@2   : Avalonian Plate Helmet"
    const result: (MinifiedItem | null)[] = [];
    const lineRe = /^\s*(\d+)\s*:\s*([^\s:]+)/;

    for (const rawLine of txtContent.split(/\r?\n/)) {
        const m = rawLine.match(lineRe);
        if (!m) continue;
        const id = parseInt(m[1], 10);
        const uniqueName = m[2];

        while (result.length < id) result.push(null);

        const meta = metaByName.get(uniqueName);
        const minItem: MinifiedItem = {
            n: uniqueName,
            p: meta?.itempower ?? 0,
        };
        if (meta?.type) minItem.t = meta.type;
        if (meta?.cat) minItem.cat = meta.cat;
        if (meta?.slot) minItem.slot = meta.slot;
        if (meta?.h2) minItem.h2 = meta.h2;

        result[id] = minItem;
    }

    return result;
}

const WORLD_BOSS_MARKER = 'minimap_icon_worldboss_';

export function minifyMobs(rawData: any): MinifiedMob[] {
    const mobs: MinifiedMob[] = [];
    const mobsRoot = rawData?.Mobs || rawData;
    const mobArray = mobsRoot?.Mob || mobsRoot?.Mobs?.Mob || [];

    if (!Array.isArray(mobArray)) return mobs;

    for (const mob of mobArray) {
        const uniqueName = mob['@uniquename'] || '';
        const tier = parseInt(mob['@tier']) || 0;
        const category = mob['@mobtypecategory'] || mob['@category'] || '';
        const namelocatag = mob['@namelocatag'] || '';

        const minMob: MinifiedMob = {
            u: uniqueName,
            t: tier
        };

        // Add category if present
        if (category) {
            minMob.c = category;
        }

        // Add namelocatag if present (useful for display)
        if (namelocatag) {
            minMob.n = namelocatag;
        }

        const fame = parseInt(mob['@fame']) || 0;
        if (fame > 0) minMob.fame = fame;

        const hp = parseInt(mob['@hitpointsmax']) || 0;
        if (hp > 0) minMob.hp = hp;

        if (mob['@avatar']) minMob.avatar = mob['@avatar'];
        if (mob['@dangerstate']) minMob.danger = mob['@dangerstate'];

        const attacks = mob['@npchostility'] === 'hostile' && !uniqueName.startsWith('MOB_UNIQUE_');
        const aggro = parseFloat(mob['@aggroradius']) || 0;
        if (attacks && aggro > 0) minMob.aggro = aggro;

        const marker = [].concat(mob.MinimapDisplay ?? [])
            .map((d: any): string => d['@minimapmarker'] ?? '')
            .find(m => m.startsWith(WORLD_BOSS_MARKER));
        if (marker) minMob.wb = marker.slice(WORLD_BOSS_MARKER.length);

        const harvestable = mob?.Loot?.Harvestable;
        if (harvestable) {
            const lootType = harvestable['@type'];
            const lootTier = parseInt(harvestable['@tier']) || tier;

            if (lootType) {
                minMob.l = lootType;
                minMob.lt = lootTier;
            }
        }

        mobs.push(minMob);
    }

    return mobs;
}

const SPELL_TAGS = new Set(['activespell', 'passivespell', 'togglespell']);
export const XML_TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

function xmlAttr(attrs: string, name: string): string | undefined {
    return attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
}

export function minifySpellsXml(xml: string): (MinifiedSpell | null)[] {
    const spells: (MinifiedSpell | null)[] = [];
    let depth = 0;
    let channelSlotPending = false;

    for (const [, closing, tag, attrs] of xml.matchAll(XML_TOKEN)) {
        if (!tag) continue;
        if (closing) {
            depth--;
            continue;
        }
        if (depth === 1) {
            channelSlotPending = tag === 'activespell' || tag === 'togglespell';
            if (SPELL_TAGS.has(tag)) {
                const uniqueName = xmlAttr(attrs, 'uniquename');
                const uiSprite = xmlAttr(attrs, 'uisprite');
                spells.push(uniqueName ? {n: uniqueName, t: tag, ...(uiSprite ? {i: uiSprite} : {})} : null);
            }
        } else if (depth === 2 && tag === 'channelingspell' && channelSlotPending) {
            spells.push(null);
            channelSlotPending = false;
        }
        if (!attrs.endsWith('/')) depth++;
    }

    if (depth !== 0 || spells.length === 0) throw new Error('spells.xml is empty or unbalanced');
    return spells;
}

const TREASURE_FAMILIES: Record<string, string> = {WOOD: 'Log', ROCK: 'Rock', STONE: 'Rock', ORE: 'Ore', FIBER: 'Fiber', HIDE: 'Hide'};

const OBJECTIVE_ICONS: Record<string, string> = {
    smuggler_crates: 'smuggler_crates',
    dragons_portal_small: 'dragon_portal_small',
    dragons_portal_medium: 'dragon_portal_medium',
    dragons_portal_big: 'dragon_portal_big',
    dragon_shadow: 'DRAGONFIRE1',
    minimap_hideout_power_core_standard_storm: 'power_core_0',
    minimap_hideout_power_core_uncommon_storm: 'power_core_1',
    minimap_hideout_power_core_rare_storm: 'power_core_2',
    minimap_hideout_power_core_legendary_storm: 'power_core_3',
    minimap_wisp_power_core_storm: 'power_core_wisp',
};

const CHEST_RARITIES = ['STANDARD', 'UNCOMMON', 'RARE', 'LEGENDARY'];

function minifyTreasure(tag: string, attrs: string, entrances: Map<string | undefined, {l: number; s: number}>): MinifiedTreasure | null {
    const icon = xmlAttr(attrs, 'minimapicon');
    if (!icon) return null;
    if (OBJECTIVE_ICONS[icon]) {
        if (icon === 'smuggler_crates') return {i: OBJECTIVE_ICONS[icon], l: 0};
        if (tag !== 'TreasureDragonAreaEntrance') return {i: OBJECTIVE_ICONS[icon]};
        const times = entrances.get(xmlAttr(attrs, 'entrancetype'));
        if (!times?.l || !times.s) throw new Error(`no times for the dragon area entrance ${attrs}`);
        return {i: OBJECTIVE_ICONS[icon], ...times};
    }
    if (icon.startsWith('treasure_resource_')) {
        const [, tier, locked, family] = xmlAttr(attrs, 'mob')?.match(/^T(\d)_MOB_(UNIQUE_)?TREASURE_([A-Z]+)/)
            ?? [null, xmlAttr(attrs, 'tier'), true, xmlAttr(attrs, 'harvestable')?.split('_')[0]];
        return locked ? {h: TREASURE_FAMILIES[family ?? ''], t: Number(tier)} : {h: 'Hide', t: Number(tier), a: 1};
    }
    if (tag !== 'TreasureLootchest') return null;
    const rarity = CHEST_RARITIES.indexOf(xmlAttr(attrs, 'uniquename')?.split('_').at(-1) ?? '');
    return rarity < 0 ? {c: 1, l: 0} : {c: 1, l: 0, r: rarity};
}

export function minifyTreasuresXml(xml: string, dragonAreaXml: string): (MinifiedTreasure | null)[] {
    const entrances = new Map<string | undefined, {l: number; s: number}>();
    for (const [, , tag, attrs] of dragonAreaXml.matchAll(XML_TOKEN)) {
        if (tag !== 'entrancetype' || !attrs) continue;
        entrances.set(xmlAttr(attrs, 'name'), {l: Number(xmlAttr(attrs, 'locktime')), s: Number(xmlAttr(attrs, 'lifetime'))});
    }

    const order = new Set<string>();
    const definitions = new Map<string, MinifiedTreasure | null>();
    let inDistribution = false;
    for (const [, closing, tag, attrs] of xml.matchAll(XML_TOKEN)) {
        if (tag === 'GameobjectDistribution') inDistribution = !closing;
        if (closing || !tag?.startsWith('Treasure')) continue;
        const name = xmlAttr(attrs, inDistribution ? 'name' : 'uniquename');
        if (!name) continue;
        if (inDistribution) order.add(`${tag} ${name}`);
        else {
            const treasure = minifyTreasure(tag, attrs, entrances);
            if (treasure && xmlAttr(attrs, 'showmoblifetime') === 'true') treasure.u = 1;
            definitions.set(`${tag} ${name}`, treasure);
        }
    }
    if (order.size === 0) throw new Error('treasuredistribution.xml places no treasure');
    for (const key of definitions.keys()) order.add(key);

    return [null, null, ...[...order].map(key => {
        const treasure = definitions.get(key);
        if (treasure === undefined) throw new Error(`treasuredistribution.xml places ${key} without defining it`);
        return treasure;
    })];
}

export async function fetchText(filename: string): Promise<string> {
    const res = await downloadFile(`${GITHUB_RAW_BASE}/${filename}`);
    if (res.status !== DownloadStatus.SUCCESS || !res.buffer) throw new Error(`Failed to download ${filename}: ${res.message}`);
    return res.buffer.toString('utf-8');
}

function chargeYields(tier: any): number[] {
    const y: number[] = [];
    for (const charge of [].concat(tier.Charge ?? [])) {
        const [from, to = from] = (charge as any)['@level'].split('-').map(Number);
        for (let level = Math.max(from, 1); level <= to; level++) {
            y[level - 1] = Number((charge as any)['@yield'] ?? 0);
        }
    }
    return y;
}

export function minifyHarvestables(rawData: any): MinifiedHarvestable[] {
    const entries = [].concat(rawData?.['AO-Harvestables']?.Harvestable ?? []);

    return entries.map((entry: any) => {
        const t: Record<string, {y: number[]}> = {};
        for (const tier of [].concat(entry.Tier ?? [])) {
            t[(tier as any)['@tier']] = {y: chargeYields(tier)};
        }
        return {n: entry['@name'], r: entry['@resource'] ?? null, t};
    });
}

export function diffHarvestablePositions(previous: {n: string}[], next: {n: string}[]) {
    const moved: {position: number, from: string, to: string}[] = [];
    const added: {position: number, name: string}[] = [];
    const removed: {position: number, name: string}[] = [];
    for (let position = 0; position < Math.max(previous.length, next.length); position++) {
        if (position >= previous.length) added.push({position, name: next[position].n});
        else if (position >= next.length) removed.push({position, name: previous[position].n});
        else if (previous[position].n !== next[position].n) moved.push({position, from: previous[position].n, to: next[position].n});
    }
    return {moved, added, removed};
}

function minifyHarvestablesAndReportPositions(rawData: any): MinifiedHarvestable[] {
    const next = minifyHarvestables(rawData);
    let previous: unknown;
    try {
        previous = JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, 'harvestables.min.json'), 'utf-8'));
    } catch {
        previous = null;
    }
    if (!Array.isArray(previous)) {
        console.log('   ℹ️ No previous harvestables position list to compare');
        return next;
    }
    const {moved, added, removed} = diffHarvestablePositions(previous, next);
    for (const m of moved) console.log(`   ↔️ harvestables position ${m.position}: ${m.from} -> ${m.to}`);
    for (const a of added) console.log(`   ➕ harvestables position ${a.position}: ${a.name}`);
    for (const r of removed) console.log(`   ➖ harvestables position ${r.position}: ${r.name}`);
    if (!moved.length && !added.length && !removed.length) console.log('   ✅ harvestables: no position change');
    return next;
}

// ============================================================================
// Zone Processing (unchanged)
// ============================================================================

function getPvpType(type: string): PvpType {
    if (!type) return 'safe';
    const t = type.toUpperCase();

    // Safe zones (check first - exceptions)
    if (t.startsWith('PLAYERCITY_')) return 'safe';
    if (t.includes('ISLAND')) return 'safe';
    if (['HIDEOUT', 'TUNNEL_HIDEOUT', 'TUNNEL_HIDEOUT_DEEP'].includes(t)) return 'safe';
    if (['SAFEAREA', 'STARTAREA', 'STARTINGCITY', 'TUTORIAL',
        'PASSAGE_SAFEAREA', 'DUNGEON_SAFEAREA'].includes(t)) return 'safe';
    if (t.includes('EXPEDITION')) return 'safe';
    if (t.startsWith('ARENA_')) return 'safe';
    if (t === 'TUNNEL_ROYAL') return 'safe';

    // Red zones (check before black - TUNNEL_ROYAL_RED)
    if (t.includes('RED')) return 'red';

    // Yellow zones
    if (t.includes('YELLOW')) return 'yellow';
    if (t.includes('HELL') && t.includes('NON_LETHAL')) return 'yellow';

    // Black zones
    if (t.includes('BLACK')) return 'black';
    if (t.startsWith('TUNNEL_')) return 'black';  // Roads of Avalon
    if (t.includes('CORRUPTED_DUNGEON')) return 'black';
    if (t.includes('HELL') && t.includes('LETHAL')) return 'black';

    return 'safe';
}

function extractTier(file: string): number {
    if (!file) return 0;
    const tierMatch = file.match(/_T(\d+)_/);
    return tierMatch ? parseInt(tierMatch[1], 10) : 0;
}

export function resourceAreas(cluster: any): ZoneInfo['areas'] {
    const areas = [].concat(cluster.minimapmarkers?.marker ?? []).flatMap((marker: any) => {
        const family = TREASURE_FAMILIES[marker['@type'].toUpperCase()];
        const [x, y] = marker['@pos'].split(' ').map(Number);
        return family ? [[family, x, y] as [string, number, number]] : [];
    });
    return areas.length > 0 ? areas : undefined;
}

export type Point = [number, number];

function positionOf(place: any): Point {
    return place['@pos'].split(' ').map(Number);
}

export function exitLinks(clusters: any[]): Map<string, ZoneLink[]> {
    const exits = clusters
        .filter(cluster => !cluster['@id'].includes('DNG'))
        .flatMap(cluster => [].concat(cluster.exits?.exit ?? []).map((exit: any) => ({
            zone: cluster['@id'] as string,
            place: `${exit['@id']}@${cluster['@id']}`,
            target: exit['@targetid'] as string,
            at: positionOf(exit),
        })));
    const arrivals = new Map(exits.map(exit => [exit.place, exit]));
    const links = new Map<string, ZoneLink[]>();
    for (const {zone, target, at} of exits) {
        const arrival = arrivals.get(target);
        if (!arrival) continue;
        links.set(zone, [...links.get(zone) ?? [], ['exit', arrival.zone, ...at, ...arrival.at]]);
    }
    return links;
}

type LinkOfZone = [zone: string, link: ZoneLink];

function bothWays(kind: string, zone: string, place: any, otherZone: string, otherPlace: any): LinkOfZone[] {
    const here = positionOf(place);
    const there = positionOf(otherPlace);
    return [
        [zone, [kind, otherZone, ...here, ...there]],
        [otherZone, [kind, zone, ...there, ...here]],
    ];
}

export function portalTownLinks(clusters: any[]): LinkOfZone[] {
    const clusterOf = new Map(clusters.map(cluster => [cluster['@id'], cluster]));
    return clusters.filter(cluster => cluster['@type'] === 'PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE').flatMap(town => {
        const {portalexit: realmgate} = town.portalexits;
        const {travelpoint: travelPlanner} = town.travelpoints;
        const [, hall] = realmgate['@targetid'].split('@');
        const [, city] = travelPlanner.connections.connection['@to'].split('@');
        return [
            ...bothWays('portal', town['@id'], realmgate, hall, clusterOf.get(hall).portalentrances.portalentrance),
            ...bothWays('journey', town['@id'], travelPlanner, city, clusterOf.get(city).travelpoints.travelpoint),
        ];
    });
}

export function fastTravelLinks(clusters: any[]): LinkOfZone[] {
    const clusterOf = new Map(clusters.map(cluster => [cluster['@id'], cluster]));
    const caerleon = clusterOf.get('3003');
    const offered = caerleon.travelpoints.travelpoint.connections.connection.map((connection: any) => clusterOf.get(connection['@to'].split('@')[1]));
    const cities = [caerleon, ...offered];
    return cities.flatMap((city, i) => cities.slice(i + 1).flatMap(other => {
        const kind = city === caerleon ? 'emptyBagJourney' : 'paidJourney';
        return bothWays(kind, city['@id'], city.travelpoints.travelpoint, other['@id'], other.travelpoints.travelpoint);
    }));
}

export function safePortals(source: any, clusters: any[]): Record<string, SafePortal> {
    const clusterOf = new Map(clusters.map(cluster => [cluster['@id'], cluster]));
    const {portal: portals} = source.outlandsteleportationportals.destinationselection;
    return Object.fromEntries(portals.map((portal: any) => {
        const town = portal['@cluster'];
        const marker = clusterOf.get(town).minimapmarkers.marker.find((place: any) => place['@type'] === 'outlands_teleportation_portal');
        const arrivals = portal.destination.map((destination: any) => destination['@cluster']);
        return [town, {at: positionOf(marker), arrivals}];
    }));
}

interface Tile {
    name: string;
    layer?: string;
    at: Point;
}

function tileAt(attrs: string): Point {
    const [x, , y] = xmlAttr(attrs, 'pos')!.split(' ').map(Number);
    return [x, y];
}

export function compoundTiles(xml: string): Map<string, Tile[]> {
    const compounds = new Map<string, Tile[]>();
    for (const [, name, content] of xml.matchAll(/<compoundtile name="(_MISTS_GREEN_[^"]*)">([\s\S]*?)<\/compoundtile>/g)) {
        const tiles: Tile[] = [];
        let layer: string | undefined;
        for (const [, closing, tag, attrs] of content.matchAll(XML_TOKEN)) {
            if (tag === 'layer') layer = closing ? undefined : xmlAttr(attrs, 'id');
            else if (tag === 'tile' && !closing) tiles.push({name: xmlAttr(attrs, 'name')!, layer, at: tileAt(attrs)});
        }
        compounds.set(name, tiles);
    }
    return compounds;
}

export function tilePositions(template: string, compounds: Map<string, Tile[]>, wanted: RegExp): Point[] {
    const positions = new Map<string, Point>();
    for (const [, closing, tag, attrs] of template.matchAll(XML_TOKEN)) {
        if (closing || (tag !== 'tile' && tag !== 'compoundtile')) continue;
        const name = xmlAttr(attrs, 'name')!;
        const active = xmlAttr(attrs, 'activelayers')?.split(' ') ?? [];
        const tiles = tag === 'tile' ? [{name, at: [0, 0]} as Tile] : compounds.get(name) ?? [];
        const [x, y] = tileAt(attrs);
        for (const tile of tiles) {
            if (!wanted.test(tile.name) || (tile.layer && !active.includes(tile.layer))) continue;
            let [dx, dy] = tile.at;
            for (let turn = Math.round(Number(xmlAttr(attrs, 'roty') ?? 0) / 90); turn > 0; turn--) [dx, dy] = [dy, -dx];
            const position: Point = [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10];
            positions.set(String(position), position);
        }
    }
    return [...positions.values()];
}

const SLOT_HALF_SIZE: Record<string, number> = {Small: 40, Medium: 80};

// MISTS_1xx and MISTS_2xx, the resource Mists, are left out: no capture holds one
async function mistZones(): Promise<Record<string, ZoneInfo>> {
    const compounds = compoundTiles(await fetchText('cluster/tiles.xml'));
    const zones: Record<string, ZoneInfo> = {};
    const add = async (name: string, file: string, [min, max]: Point[], landmarks: RegExp) => zones[file] = {
        name, type: 'MISTS', pvpType: 'black', tier: 0, file, bounds: {min, max},
        landmarks: tilePositions(await fetchText(`templates/GREEN/${name}.template.xml`), compounds, landmarks),
    };
    let plan: ZoneInfo | undefined;
    for (const [, closing, tag, attrs] of (await fetchText('miststemplatemetadata.xml')).matchAll(XML_TOKEN)) {
        if (closing) continue;
        const name = xmlAttr(attrs ?? '', 'name') ?? '';
        const half = SLOT_HALF_SIZE[xmlAttr(attrs ?? '', 'size') ?? ''];
        if (tag === 'master') {
            const corners = ['minimapBoundsMin', 'minimapBoundsMax'].map(corner => xmlAttr(attrs, corner)!.split(' ').map(Number) as Point);
            plan = name.startsWith('MISTS_0') ? await add(name, name.split('_', 2).join('-'), corners, /^MistsBorderExit$|_WISP_SPAWN_/) : undefined;
            if (plan) plan.slots = [];
        } else if (tag === 'slot') {
            const [x, height, y] = xmlAttr(attrs, 'pos')!.split(' ').map(value => Math.round(Number(value)));
            plan?.slots?.push([x, y, height, half]);
        } else if (tag === 'template') {
            await add(name, name.replaceAll('_', '-'), [[-half, -half], [half, half]], /^SpawnPoint_|_NODE$|^MISTS_GREEN_T\d_/);
        }
    }
    return zones;
}

async function processWorldJson(): Promise<{ success: boolean, zonesCount: number }> {
    const worldJsonUrl = `${GITHUB_RAW_BASE}/cluster/world.json`;
    const outputPath = path.join(OUTPUT_DIR, 'zones.json');

    console.log('\n📍 Processing world.json for zone data...');

    const res = await downloadFile(worldJsonUrl);
    if (res.status !== DownloadStatus.SUCCESS || !res.buffer) {
        console.error(`❌ Failed to download world.json: ${res.message}`);
        return {success: false, zonesCount: 0};
    }

    console.log(`✅ Downloaded world.json (${res.size})`);

    try {
        const worldData = JSON.parse(res.buffer.toString('utf-8'));
        const clusters = worldData?.world?.clusters?.cluster || [];

        if (!Array.isArray(clusters)) {
            console.error('❌ Invalid world.json structure: clusters.cluster is not an array');
            return {success: false, zonesCount: 0};
        }

        const zones: Record<string, ZoneInfo> = {};
        const links = exitLinks(clusters);
        for (const [zone, link] of [...portalTownLinks(clusters), ...fastTravelLinks(clusters)]) links.get(zone)!.push(link);
        const safePortalOf = safePortals(JSON.parse(await fetchText('outlandsteleportationportals.json')), clusters);

        for (const cluster of clusters) {
            const id = cluster['@id'];
            if (!id) continue;
            if (id.toLowerCase().includes('debug')) continue;

            const displayName = cluster['@displayname'] || id;
            const type = cluster['@type'] || '';
            const file = cluster['@file'] || '';
            const filename = file.replace('.cluster.xml', '');

            const zone: ZoneInfo = {
                name: displayName,
                type: type,
                pvpType: getPvpType(type),
                tier: extractTier(file),
                file: filename
            };

            const minAttr = cluster['@minimapBoundsMin'];
            const maxAttr = cluster['@minimapBoundsMax'];
            if (typeof minAttr === 'string' && typeof maxAttr === 'string') {
                const mins = minAttr.trim().split(/\s+/).map(parseFloat);
                const maxs = maxAttr.trim().split(/\s+/).map(parseFloat);
                if (
                    mins.length === 2 && maxs.length === 2 &&
                    mins.every(Number.isFinite) && maxs.every(Number.isFinite)
                ) {
                    zone.bounds = {min: [mins[0], mins[1]], max: [maxs[0], maxs[1]]};
                }
            }

            zone.areas = resourceAreas(cluster);
            zone.links = links.get(id);
            zone.safePortal = safePortalOf[id];
            zones[id] = zone;
        }
        Object.assign(zones, await mistZones());

        fs.writeFileSync(outputPath, JSON.stringify(zones));
        console.log(`💾 Generated zones.json with ${Object.keys(zones).length} zones`);

        const pvpCounts = {safe: 0, yellow: 0, red: 0, black: 0};
        for (const zone of Object.values(zones)) {
            pvpCounts[zone.pvpType]++;
        }
        console.log(`   🛡️ Safe: ${pvpCounts.safe} | 🔶 Yellow: ${pvpCounts.yellow} | ⚔️ Red: ${pvpCounts.red} | 💀 Black: ${pvpCounts.black}`);

        return {success: true, zonesCount: Object.keys(zones).length};
    } catch (error) {
        console.error(`❌ Failed to parse world.json: ${error}`);
        return {success: false, zonesCount: 0};
    }
}

// ============================================================================
// Main Processing
// ============================================================================

interface ProcessResult {
    name: string;
    success: boolean;
    originalSize: number;
    minifiedSize: number;
    itemCount?: number;
}

async function downloadAndMinify<T>(
    filename: string,
    minifyFn: (data: any) => T | Promise<T>,
    outputFilename: string,
    parse: (text: string) => any = JSON.parse
): Promise<ProcessResult> {
    const url = `${GITHUB_RAW_BASE}/${filename}`;
    const outputPath = path.join(OUTPUT_DIR, outputFilename);

    console.log(`\n📥 Downloading ${filename}...`);

    const res = await downloadFile(url);
    if (res.status !== DownloadStatus.SUCCESS || !res.buffer) {
        console.error(`❌ Failed to download ${filename}: ${res.message}`);
        return {name: filename, success: false, originalSize: 0, minifiedSize: 0};
    }

    const originalSize = res.buffer.length;
    console.log(`✅ Downloaded ${filename} (${formatSize(originalSize)})`);

    try {
        const rawData = parse(res.buffer.toString('utf-8'));
        const minified = await minifyFn(rawData);

        const minifiedJson = JSON.stringify(minified);
        fs.writeFileSync(outputPath, minifiedJson);

        const minifiedSize = Buffer.byteLength(minifiedJson);
        const reduction = ((1 - minifiedSize / originalSize) * 100).toFixed(1);
        const count = Array.isArray(minified) ? minified.length : Object.keys(minified as object).length;

        console.log(`💾 Saved ${outputFilename} (${formatSize(minifiedSize)}, -${reduction}%, ${count} entries)`);

        return {
            name: filename,
            success: true,
            originalSize,
            minifiedSize,
            itemCount: count
        };
    } catch (error) {
        console.error(`❌ Failed to process ${filename}: ${error}`);
        return {name: filename, success: false, originalSize, minifiedSize: 0};
    }
}

function formatSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}


async function downloadAndMinifyItems(): Promise<ProcessResult> {
    const url = `${GITHUB_RAW_BASE}/items.json`;
    const outputPath = path.join(OUTPUT_DIR, 'items.min.json');

    console.log(`\n📥 Downloading items.json...`);
    const res = await downloadFile(url);
    if (res.status !== DownloadStatus.SUCCESS || !res.buffer) {
        console.error(`❌ Failed to download items.json: ${res.message}`);
        return {name: 'items.json', success: false, originalSize: 0, minifiedSize: 0};
    }
    const originalSize = res.buffer.length;
    console.log(`✅ Downloaded items.json (${formatSize(originalSize)})`);

    try {
        const rawData = JSON.parse(res.buffer.toString('utf-8'));
        const minified = await buildItemsArray(rawData);

        const minifiedJson = JSON.stringify(minified);
        fs.writeFileSync(outputPath, minifiedJson);

        const minifiedSize = Buffer.byteLength(minifiedJson);
        const reduction = ((1 - minifiedSize / originalSize) * 100).toFixed(1);
        const nonNullCount = minified.filter(x => x !== null).length;

        console.log(`💾 Saved items.min.json (${formatSize(minifiedSize)}, -${reduction}%, ${nonNullCount} non-null / ${minified.length} total slots)`);

        return {
            name: 'items.json',
            success: true,
            originalSize,
            minifiedSize,
            itemCount: nonNullCount,
        };
    } catch (error) {
        console.error(`❌ Failed to process items.json: ${error}`);
        return {name: 'items.json', success: false, originalSize, minifiedSize: 0};
    }
}

async function main() {
    console.log('Albion Online Data Updater');
    console.log('==========================');
    console.log('Downloading and minifying game data...\n');

    if (!fs.existsSync(OUTPUT_DIR)) {
        fs.mkdirSync(OUTPUT_DIR, {recursive: true});
        console.log(`✅ Created directory: ${OUTPUT_DIR}\n`);
    }

    const startTime = Date.now();
    const results: ProcessResult[] = [];

    // Process each data file with minification
    results.push(await downloadAndMinifyItems());
    results.push(await downloadAndMinify('mobs.json', minifyMobs, 'mobs.min.json'));
    results.push(await downloadAndMinify('spells.xml', minifySpellsXml, 'spells.min.json', text => text));
    results.push(await downloadAndMinify('harvestables.json', minifyHarvestablesAndReportPositions, 'harvestables.min.json'));
    results.push(await downloadAndMinify('treasuredistribution.xml', async xml => minifyTreasuresXml(xml, await fetchText('dragonarea.xml')), 'treasures.min.json', text => text));

    // Process zones
    const zonesResult = await processWorldJson();
    results.push({
        name: 'world.json',
        success: zonesResult.success,
        originalSize: 0,
        minifiedSize: 0,
        itemCount: zonesResult.zonesCount
    });

    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 Summary');
    console.log('='.repeat(60));

    let totalOriginal = 0;
    let totalMinified = 0;
    let successCount = 0;
    let failCount = 0;

    for (const r of results) {
        if (r.success) {
            successCount++;
            totalOriginal += r.originalSize;
            totalMinified += r.minifiedSize;
            if (r.originalSize > 0) {
                console.log(`   ✅ ${r.name}: ${formatSize(r.originalSize)} → ${formatSize(r.minifiedSize)} (${r.itemCount} entries)`);
            } else {
                console.log(`   ✅ ${r.name}: ${r.itemCount} entries`);
            }
        } else {
            failCount++;
            console.log(`   ❌ ${r.name}: FAILED`);
        }
    }

    if (totalOriginal > 0) {
        const reduction = ((1 - totalMinified / totalOriginal) * 100).toFixed(1);
        console.log(`\n   📦 Total: ${formatSize(totalOriginal)} → ${formatSize(totalMinified)} (${reduction}% reduction)`);
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n   ⏱️ Completed in ${elapsed}s`);
    console.log(`   ✅ Success: ${successCount} | ❌ Failed: ${failCount}`);

    console.log('\n💡 Note: localization.json and items.xml are fetched on-demand by icon download scripts');
    console.log('='.repeat(60) + '\n');

    process.exit(failCount > 0 ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    main().catch(err => {
        console.error('❌ Fatal error:', err);
        process.exit(1);
    });
}
