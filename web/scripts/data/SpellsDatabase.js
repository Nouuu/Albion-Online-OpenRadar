/**
 * SpellsDatabase - Manages spell data from spells.min.json
 *
 * Index mapping: the array index is the spell id players send, the depth-first position in
 * spells.xml. A null entry is the slot of a channeling spell and resolves to no spell.
 */

export class SpellsDatabase {
    constructor() {
        this.spells = new Map(); // Map<index, spell>
    }

    async load(jsonPath) {
        const response = await fetch(jsonPath, {cache: 'no-cache'});
        if (!response.ok) throw new Error(`Failed to fetch spells: ${response.status}`);
        const spells = await response.json();
        if (!Array.isArray(spells)) throw new Error('Invalid spells.min.json structure: expected array');
        spells.forEach((spell, index) => {
            if (spell?.n) this.spells.set(index, {index, uniqueName: spell.n, uiSprite: spell.i || ''});
        });
    }

    /**
     * Get spell by sequential index
     * @param {number} index - Sequential spell index from packet data
     * @returns {Object|null} Spell object or null if not found
     */
    getSpellByIndex(index) {
        return this.spells.get(index) || null;
    }
}
