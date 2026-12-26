// DatabaseLoader.js - Coordinated database initialization
// Extracted from Utils.js during Phase 1B refactor

import {ItemsDatabase} from '../data/ItemsDatabase.js';
import {SpellsDatabase} from '../data/SpellsDatabase.js';
import {HarvestablesDatabase} from '../data/HarvestablesDatabase.js';
import {MobsDatabase} from '../data/MobsDatabase.js';
import {TreasuresDatabase} from '../data/TreasuresDatabase.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {CATEGORIES} from '../constants/LoggerConstants.js';

const MAX_RETRIES = 3;

window.databasesReady = false;

async function loadDatabaseWithRetry(database, path, name) {
    let retryCount = 0;

    while (retryCount < MAX_RETRIES) {
        try {
            await database.load(path);
            window.logger?.debug(CATEGORIES.SYSTEM, `${name}Loaded`, {});
            return {success: true};
        } catch (error) {
            retryCount++;
            const isLastAttempt = retryCount >= MAX_RETRIES;

            window.logger?.error(CATEGORIES.SYSTEM, `${name}LoadFailed`, {
                error: error.message,
                path,
                attempt: retryCount,
                maxRetries: MAX_RETRIES,
                isLastAttempt
            });

            if (isLastAttempt) {
                return {success: false, error, name};
            }

            // Exponential backoff: 1s, 2s, 4s
            const delay = 1000 * Math.pow(2, retryCount - 1);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
}

function showDatabaseError(databaseName, error) {
    if (window.toast) {
        window.toast.error(`Could not load the ${databaseName} data`);
    }

    // Also create a DOM notification for persistent visibility
    const notification = document.createElement('div');
    notification.className = 'error-notification';
    notification.innerHTML = `
        <div class="error-content">
            <h3>Database Loading Failed</h3>
            <p>Unable to load <strong>${databaseName}</strong> database.</p>
            <p class="error-details">${error.message}</p>
            <div class="error-actions">
                <button onclick="location.reload()">Reload Page</button>
                <button onclick="this.parentElement.parentElement.parentElement.remove()">
                    Continue Anyway
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(notification);
}

export async function load() {
    // Skip if already loaded (cached from previous radar visit)
    if (window.databasesReady &&
        window.itemsDatabase &&
        window.spellsDatabase &&
        window.harvestablesDatabase &&
        window.mobsDatabase &&
        window.treasuresDatabase) {
        window.logger?.info(CATEGORIES.SYSTEM, 'DatabasesCached', {});
        return;
    }

    window.logger?.info(CATEGORIES.SYSTEM, 'LoadingStart', {});

    const results = await Promise.all([
        ['itemsDatabase', new ItemsDatabase(), 'items.min.json', 'Items'],
        ['spellsDatabase', new SpellsDatabase(), 'spells.min.json', 'Spells'],
        ['harvestablesDatabase', new HarvestablesDatabase(), 'harvestables.min.json', 'Harvestables'],
        ['mobsDatabase', new MobsDatabase(), 'mobs.min.json', 'Mobs'],
        ['treasuresDatabase', new TreasuresDatabase(), 'treasures.min.json', 'Treasures'],
        ['zonesDatabase', zonesDatabase, 'zones.json', 'Zones'],
    ].map(async ([key, database, file, name]) => {
        const result = await loadDatabaseWithRetry(database, `/ao-bin-dumps/${file}`, name);
        if (result.success) window[key] = database;
        return result;
    }));

    const failures = results.filter(result => !result.success);
    failures.forEach(({name, error}) => showDatabaseError(name, error));

    // Mark as ready even if some databases failed (graceful degradation)
    window.databasesReady = true;
    window.logger?.info(CATEGORIES.SYSTEM, 'LoadingComplete', {
        success: results.length - failures.length,
        failed: failures.length
    });
}
