// pcap-derived: treasures/zone-list, the zone treasure lists of two captures; synthetic where the title says so.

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
        const ids = lists.slice(2, 7).map(list => { handler.updateList(list); return handler.treasureList.map(t => t.id); });
        expect(ids).toEqual([[40044, 38993, 38072, 28600], [38993, 38072, 28600], [38993, 28600], [28600], []]);
    });

    test('@verified 2026-12-25: a dragon portal closes 25 minutes after its start when small, 3 h 05 when large; nothing else has a closing time', () => {
        handler.updateList(lists[2]);
        const closing = Object.fromEntries(handler.treasureList.map(({i, c, closesAt}) => [i ?? (c && 'chest'), closesAt && new Date(closesAt).toISOString().slice(0, 19)]));
        expect(closing).toEqual({
            smuggler_crates: undefined, chest: undefined,
            dragon_portal_small: '2026-12-04T18:10:02', dragon_portal_big: '2026-12-04T18:46:54',
        });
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

    test('@verified 2026-12-25: Clear empties the list', () => {
        handler.updateList(lists[0]);
        handler.Clear();
        expect(handler.treasureList).toEqual([]);
    });
});
