export class TreasuresDatabase {
    constructor() {
        this.types = [];
    }

    async load(jsonPath) {
        const response = await fetch(jsonPath, {cache: 'no-cache'});
        if (!response.ok) throw new Error(`Failed to fetch treasures: ${response.status}`);
        const types = await response.json();
        if (!Array.isArray(types)) throw new Error('Invalid treasures.min.json structure: expected array');
        this.types = types;
    }

    at(index) {
        return this.types[index];
    }
}
