// pcap-derived, synthetic where the title says so

import {describe, test, expect, beforeEach, vi} from 'vitest';
import {TreasuresHandler} from './TreasuresHandler.js';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';

let handler;
let lists;

beforeEach(async () => {
    window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
    installRealDatabasesOnWindow();
    handler = new TreasuresHandler();
    lists = (await loadFixture('treasures', 'zone-list')).messages.map(m => normalizeParams(m.parameters));
});

const summary = () => handler.treasureList.map(({id, posX, posY, h, t, a, c, i, enchant}) =>
    [id, posX, posY, i ?? (c ? 'chest' : `${a ? 'animal ' : ''}${h} T${t}.${enchant}`)]);

describe('TreasuresHandler.updateList', () => {
    test('@verified 2026-12-25: a list gives every treasure its spot, its kind and its enchant', () => {
        handler.updateList(lists[0]);
        expect(summary()).toEqual([[5568, 221, 363, 'Ore T8.4'], [41892, 119, -329, 'Rock T8.1']]);

        handler.updateList(lists[1]);
        expect(summary()).toEqual([[5168, -93, 341, 'Rock T5.1'], [27163, -93, 123, 'Rock T5.1'], [28520, 31, -50, 'chest']]);
    });

    test('@verified 2026-12-25: a type number above 255 changes the wire form of the list, not its reading', () => {
        handler.updateList(lists.find(p => Array.isArray(p[2])));
        expect(summary()).toEqual([[17530, 197, 83, 'Fiber T7.0'], [17859, 200, -12, 'power_core_0'], [14045, 312, -145, 'Ore T6.0']]);
    });

    test('@verified 2026-12-25: each list replaces the previous one, down to an empty one', () => {
        const ids = lists.slice(2, 5).map(list => { handler.updateList(list); return handler.treasureList.map(t => t.id); });
        expect(ids).toEqual([[40044, 38993, 38072, 28600], [28600], []]);
    });

    test('@verified 2026-12-25: synthetic: a type out of the table is skipped with one warning, a type without a marker silently, the others stay', () => {
        const list = {...lists[1], 2: [9999, 0, 107]};
        handler.updateList(list);
        expect(summary()).toEqual([[28520, 31, -50, 'chest']]);
        expect(window.logger.warn).toHaveBeenCalledTimes(1);
        expect(window.logger.warn).toHaveBeenCalledWith('MAP', 'unknown_treasure_type', {type: 9999});
    });

    test('@verified 2026-12-25: synthetic: an entry without its whole position is left out, the others stay', () => {
        handler.updateList({...lists[1], 5: lists[1][5].slice(0, 5)});
        expect(summary().map(([id]) => id)).toEqual([5168, 27163]);
    });

    test('@verified 2026-12-25: synthetic: a message without its arrays empties the list instead of failing', () => {
        handler.updateList(lists[0]);
        handler.updateList({252: 284});
        expect(handler.treasureList).toEqual([]);
    });
});

test('turbulent Mists, a power core and a locked .4 deposit open at the time the list gives in [7]', async () => {
    const mists = normalizeParams((await loadFixture('treasures', 'turbulent-mist')).messages[0].parameters);
    const opening = (list, id) => {
        handler.updateList(list);
        return new Date(handler.treasureList.find(t => t.id === id).opensAt).toISOString();
    };
    expect([opening(mists, 2686), opening(lists[5], 17859), opening(lists[0], 5568)])
        .toEqual(['2026-12-26T17:19:41.853Z', '2026-12-05T13:38:45.094Z', '2026-12-04T22:59:37.775Z']);
});

describe('what a power core or turbulent Mists release', () => {
    let spawned;
    let pickedUp;
    const released = () => handler.treasureList.filter(t => t.released).map(({id, i, posX, posY}) => [id, i, posX, posY]);

    beforeEach(async () => {
        [spawned, pickedUp] = (await loadFixture('treasures', 'released-object')).messages.map(m => normalizeParams(m.parameters));
    });

    test('it stays on its spot until a player picks it up', () => {
        handler.updateReleased(spawned);
        expect(released()).toEqual([[2767, 'power_core_wisp', 191, 81]]);
        handler.updateReleased(pickedUp);
        expect(released()).toEqual([]);
    });

    test('it goes when the server removes it, and only it', async () => {
        handler.updateList(lists[0]);
        handler.updateReleased(spawned);
        handler.removeReleased(5568);
        handler.removeReleased(2767);
        expect(handler.treasureList.map(t => t.id)).toEqual([5568, 41892]);
    });

    test('a new list of the zone keeps it, a zone change does not', () => {
        handler.updateReleased(spawned);
        handler.updateList(lists[0]);
        expect(released()).toHaveLength(1);
        handler.Clear();
        expect(handler.treasureList).toEqual([]);
    });

    test('sent twice, it is one object', () => {
        handler.updateReleased(spawned);
        handler.updateReleased(spawned);
        expect(released()).toHaveLength(1);
    });

    test.each([
        [1, 0, 'power_core_0'], [2, 3, 'power_core_3'], [4, 2, 'power_core_wisp'], [5, 0, 'power_core_wisp'],
        [0, 1, undefined], [3, 0, undefined], [8, 0, undefined],
    ])('synthetic: kind %i of rarity %i shows %s', (kind, rarity, image) => {
        handler.updateReleased({...spawned, 3: kind, 4: rarity});
        expect(released().map(([, i]) => i)).toEqual(image ? [image] : []);
    });
});
