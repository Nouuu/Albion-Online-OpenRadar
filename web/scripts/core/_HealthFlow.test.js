// pcap-derived: players/health.json and mobs/health-reset.json, sent through the real router and handlers
// synthetic: the spawn of the player, whose real one carries a name
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {MobsHandler} from '../handlers/MobsHandler.js';
import {PlayersHandler} from '../handlers/PlayersHandler.js';
import settingsSync from '../utils/SettingsSync.js';
import * as EventRouter from './EventRouter.js';
import * as PlayerListRenderer from './PlayerListRenderer.js';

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

    describe('on the player card', () => {
        beforeEach(() => {
            document.body.innerHTML = '<div id="playersList"><div id="playersFaction"><div id="factionList"></div></div><div id="playersPassive"><div id="passiveList"></div></div></div>';
            window.settingsSync = settingsSync;
            PlayerListRenderer.reset();
        });

        async function shownAfter(parameters) {
            EventRouter.onEvent(normalizeParams(parameters));
            PlayerListRenderer.update(playersHandler);
            await new Promise(resolve => requestAnimationFrame(resolve));
            return document.querySelector('[data-health-text]')?.textContent;
        }

        test.each([
            {
                title: 'a player who comes in hurt has a health bar at once, and it follows each change',
                scenario: 'hurt-spawn',
                bar: ['88%', '92%', '100%', '100%', '96%', '93%'],
            },
            {
                title: 'two hits in one message leave the health after the last one, and the bar goes at death',
                scenario: 'several-hits',
                bar: ['74%', '30%', '38%', '17%', undefined],
            },
            {
                title: 'hits and heals in one message leave the health after the last one, before and after a death',
                scenario: 'hits-and-heals',
                bar: ['23%', '3%', undefined, undefined, '100%', '93%', '78%'],
            },
        ])('pcap-derived: $title', async ({scenario, bar}) => {
            const {messages} = await loadFixture('players', scenario);
            const shown = [];
            for (const {parameters} of messages) shown.push(await shownAfter(parameters));
            expect(shown).toEqual(bar);
        });

        test('synthetic: a player already listed who spawns again shows the health of the new spawn', async () => {
            const [{parameters: spawn}] = (await loadFixture('players', 'hurt-spawn')).messages;
            await shownAfter(spawn);
            expect(await shownAfter({...spawn, 22: 1232})).toBe('50%');
        });
    });
});
