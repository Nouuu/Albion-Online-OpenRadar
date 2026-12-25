import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

import {HarvestablesDatabase} from '../data/HarvestablesDatabase.js';
import {ItemsDatabase} from '../data/ItemsDatabase.js';
import {MobsDatabase} from '../data/MobsDatabase.js';
import {SpellsDatabase} from '../data/SpellsDatabase.js';
import {TreasuresDatabase} from '../data/TreasuresDatabase.js';
import zonesDatabase, {ZonesDatabase} from '../data/ZonesDatabase.js';

const here = dirname(fileURLToPath(import.meta.url));
const dumps = join(here, '..', '..', 'ao-bin-dumps');

export function readJSON(name) {
    return JSON.parse(readFileSync(join(dumps, name), 'utf8'));
}

export function loadRealHarvestablesDatabase() {
    const db = new HarvestablesDatabase();
    db._parseHarvestables(readJSON('harvestables.min.json'));
    db.isLoaded = true;
    return db;
}

export function loadRealMobsDatabase() {
    const db = new MobsDatabase();
    db._parseMobs(readJSON('mobs.min.json'));
    db.isLoaded = true;
    return db;
}

export function loadRealItemsDatabase() {
    const db = new ItemsDatabase();
    db._parseItems(readJSON('items.min.json'));
    db.isLoaded = true;
    return db;
}

export async function loadRealSpellsDatabase() {
    const db = new SpellsDatabase();
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ok: true, json: async () => readJSON('spells.min.json')});
    try {
        await db.load('spells.min.json');
    } finally {
        globalThis.fetch = realFetch;
    }
    return db;
}

export function loadRealZonesDatabase() {
    const db = new ZonesDatabase();
    db.zones = readJSON('zones.json');
    db.loaded = true;
    return db;
}

export function loadRealTreasuresDatabase() {
    const db = new TreasuresDatabase();
    db.types = readJSON('treasures.min.json');
    return db;
}

export function installRealDatabasesOnWindow() {
    window.harvestablesDatabase = loadRealHarvestablesDatabase();
    window.mobsDatabase = loadRealMobsDatabase();
    window.treasuresDatabase = loadRealTreasuresDatabase();
    return {
        harvestablesDatabase: window.harvestablesDatabase,
        mobsDatabase: window.mobsDatabase,
    };
}

export function newMobParams(uniqueName, id = 97000, maxHealth = 5000) {
    return {0: id, 1: window.mobsDatabase.getTypeIdByName(uniqueName), 2: 255, 7: [0, 0], 13: maxHealth, 34: 0};
}

export {zonesDatabase as defaultZonesDatabase};
