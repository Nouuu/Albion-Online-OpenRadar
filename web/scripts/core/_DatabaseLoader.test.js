// synthetic: fetch answers the committed game data files, or fails on demand
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {readJSON} from '../__fixtures__/realDatabases.js';

const GLOBALS = ['itemsDatabase', 'spellsDatabase', 'harvestablesDatabase', 'mobsDatabase', 'treasuresDatabase', 'zonesDatabase'];
let broken;
let load;
let zonesDatabase;

beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    broken = new Map();
    window.toast = {error: vi.fn()};
    vi.stubGlobal('fetch', vi.fn(async path => {
        const left = broken.get(path) ?? 0;
        broken.set(path, left - 1);
        return left > 0 ? {ok: false, status: 503} : {ok: true, json: async () => readJSON(path.split('/').pop())};
    }));
    ({load} = await import('./DatabaseLoader.js'));
    zonesDatabase = (await import('../data/ZonesDatabase.js')).default;
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    for (const name of [...GLOBALS, 'toast']) delete window[name];
});

describe('loading the game data', () => {
    test('@verified 2026-12-26: every database answers from the shipped files', async () => {
        await load();

        expect(window.itemsDatabase.getItemById(1).name).toBe(readJSON('items.min.json')[1].n);
        const spell = readJSON('spells.min.json').findIndex(entry => entry?.n);
        expect(window.spellsDatabase.getSpellByIndex(spell).uniqueName).toBe(readJSON('spells.min.json')[spell].n);
        expect(window.harvestablesDatabase.entryAt(0).name).toBe(readJSON('harvestables.min.json')[0].n);
        expect(window.mobsDatabase.getMobInfo(16).uniqueName).toBe(readJSON('mobs.min.json')[0].u);
        expect(window.treasuresDatabase.at(0)).toEqual(readJSON('treasures.min.json')[0]);
        expect(zonesDatabase.getZone('0208').name).toBe(readJSON('zones.json')['0208'].name);
    });

    test('@verified 2026-12-26: a second visit of the radar page asks for nothing again', async () => {
        await load();
        fetch.mockClear();
        await load();
        expect(fetch).not.toHaveBeenCalled();
    });

    test.each([
        ['zones.json', () => zonesDatabase.getPvpType('3305'), 'black'],
        ['items.min.json', () => window.itemsDatabase?.getItemById(1).name, readJSON('items.min.json')[1].n],
    ])('@verified 2026-12-26: %s missing after three failures is asked again on the next visit, alone', async (file, read, expected) => {
        broken.set(`/ao-bin-dumps/${file}`, 3);
        const loading = load();
        await vi.advanceTimersByTimeAsync(3000);
        await loading;
        expect(read()).not.toBe(expected);

        fetch.mockClear();
        await load();
        expect(fetch.mock.calls.map(([path]) => path)).toEqual([`/ao-bin-dumps/${file}`]);
        expect(read()).toBe(expected);
    });

    test('@verified 2026-12-26: a file that fails is asked again after 1 then 2 seconds', async () => {
        broken.set('/ao-bin-dumps/mobs.min.json', 2);
        const loading = load();
        await vi.advanceTimersByTimeAsync(2999);
        expect(window.mobsDatabase).toBeUndefined();
        await vi.advanceTimersByTimeAsync(1);
        await loading;
        expect(window.mobsDatabase.getMobInfo(16)).not.toBeNull();
        expect(window.toast.error).not.toHaveBeenCalled();
    });

    test('@verified 2026-12-26: after three failures the player is told, and the other data still loads', async () => {
        broken.set('/ao-bin-dumps/spells.min.json', 3);
        const loading = load();
        await vi.advanceTimersByTimeAsync(3000);
        await loading;
        expect(window.toast.error).toHaveBeenCalledExactlyOnceWith('Could not load the Spells data');
        expect(document.body.textContent).toContain('Failed to fetch spells: 503');
        expect(window.spellsDatabase).toBeUndefined();
        expect(window.itemsDatabase).toBeDefined();
    });
});
