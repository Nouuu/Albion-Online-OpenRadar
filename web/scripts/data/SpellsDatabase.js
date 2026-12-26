/**
 * SpellsDatabase - Manages spell data from spells.min.json
 *
 * Index mapping: the array index is the spell id players send, the depth-first position in
 * spells.xml. A null entry is the slot of a channeling spell and resolves to no spell.
 */

import {CATEGORIES} from '../constants/LoggerConstants.js';

export class SpellsDatabase {
    constructor() {
        this.spells = new Map(); // Map<index, spell>
        this.isLoaded = false;
    }

    /**
     * Load and parse spells.json
     * @param {string} jsonPath - Path to spells.json file
     */
    async load(jsonPath) {
        try {
            window.logger?.info(CATEGORIES.SYSTEM, 'SpellsLoading', {path: jsonPath});

            const response = await fetch(jsonPath, {cache: 'no-cache'});
            if (!response.ok) {
                throw new Error(`Failed to fetch spells: ${response.status}`);
            }

            const spells = await response.json();

            if (!Array.isArray(spells)) {
                throw new Error('Invalid spells.min.json structure: expected array');
            }

            for (let i = 0; i < spells.length; i++) {
                const spell = spells[i];
                if (!spell?.n) continue;

                this.spells.set(i, {
                    index: i,
                    uniqueName: spell.n,
                    uiSprite: spell.i || ''
                });
            }

            this.isLoaded = true;
            window.logger?.info(CATEGORIES.SYSTEM, 'SpellsLoaded', {count: this.spells.size});

        } catch (error) {
            window.logger?.error(CATEGORIES.SYSTEM, 'SpellsLoadError', {error: error.message});
            throw error;
        }
    }

    /**
     * Get spell by sequential index
     * @param {number} index - Sequential spell index from packet data
     * @returns {Object|null} Spell object or null if not found
     */
    getSpellByIndex(index) {
        if (!this.isLoaded) {
            window.logger?.warn(CATEGORIES.SYSTEM, 'SpellsDatabase_NotLoaded', {method: 'getSpellByIndex', index});
            return null;
        }

        return this.spells.get(index) || null;
    }
}
