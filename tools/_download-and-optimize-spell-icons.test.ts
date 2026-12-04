// synthetic: hand-built upstream spells.json shape, tests the transform only.
import {describe, expect, test} from 'vitest';
import {firstSpellBySprite} from './download-and-optimize-spell-icons';

describe('firstSpellBySprite', () => {
    const spells = {
        passivespell: {'@uniquename': 'PASSIVE_A', '@uisprite': 'SHARED_ICON'},
        activespell: [
            {'@uniquename': 'HELMET_FIREBREATH', '@uisprite': 'FLAMECONE'},
            {'@uniquename': 'OTHER_FLAME', '@uisprite': 'FLAMECONE'},
            {'@uniquename': 'NO_SPRITE'},
            {'@uniquename': 'ACTIVE_SHARED', '@uisprite': ' SHARED_ICON '},
        ],
        togglespell: [{'@uniquename': 'TOGGLE_A', '@uisprite': 'TOGGLE_ICON'}],
    };

    test('@verified 2026-12-04: each sprite maps to the first spell that uses it, passive before active before toggle', () => {
        expect(Object.fromEntries(firstSpellBySprite(spells))).toEqual({
            SHARED_ICON: 'PASSIVE_A',
            FLAMECONE: 'HELMET_FIREBREATH',
            TOGGLE_ICON: 'TOGGLE_A',
        });
    });

    test('@verified 2026-12-04: a missing spell type is skipped', () => {
        expect(firstSpellBySprite({activespell: {'@uniquename': 'A', '@uisprite': 'S'}}).get('S')).toBe('A');
    });
});
