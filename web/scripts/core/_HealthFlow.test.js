// pcap-derived: players/health.json and mobs/health-reset.json, sent through the real router and handlers
// synthetic: the spawn of the player, whose real one carries a name
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {MobsHandler} from '../handlers/MobsHandler.js';
import {PlayersHandler} from '../handlers/PlayersHandler.js';
import * as EventRouter from './EventRouter.js';

describe('health told by the game, from the event to the entity', () => {
    let playersHandler;
    let mobsHandler;

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        playersHandler = new PlayersHandler();
        mobsHandler = new MobsHandler();
        EventRouter.reset();
        EventRouter.init({handlers: {playersHandler, mobsHandler}, map: {id: -1}, radarRenderer: null});
    });

    async function play(folder, scenario, read) {
        const {messages} = await loadFixture(folder, scenario);
        return messages.map(({parameters}) => {
            EventRouter.onEvent(normalizeParams(parameters));
            return read();
        });
    }

    test('@verified 2026-12-26: a mob that leaves the fight is shown full again', async () => {
        const seen = await play('mobs', 'health-reset', () => {
            const [mob] = mobsHandler.getMobList();
            return [mob.getCurrentHP(), mob.maxHealth];
        });
        expect(seen).toEqual([[2894, 2894], [1623, 2894], [1623, 2894], [2894, 2894]]);
    });

    test('@verified 2026-12-26: a player has a health and a maximum before the first hit', async () => {
        playersHandler.handleNewPlayerEvent(41334, {1: 'Alder', 53: 0});
        const [player] = playersHandler.playersList;
        const seen = await play('players', 'health', () => [player.currentHealth, player.initialHealth]);
        expect(seen).toEqual([[1327, 2995], [1247, 2995]]);
    });
});
