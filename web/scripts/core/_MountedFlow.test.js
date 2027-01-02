import {beforeEach, describe, expect, test, vi} from 'vitest';
import {loadFixture} from '../__fixtures__/loader.js';
import {cardAfter, openPlayerList} from '../__fixtures__/playerCard.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';
import {PlayersHandler} from '../handlers/PlayersHandler.js';
import * as EventRouter from './EventRouter.js';

describe('mounted badge of a player card', () => {
    let playersHandler;

    beforeEach(() => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        playersHandler = new PlayersHandler();
        EventRouter.reset();
        EventRouter.init({handlers: {playersHandler}, map: {id: -1}, radarRenderer: null});
        openPlayerList();
    });

    async function badgeAfterEach(messages) {
        const shown = [];
        for (const {parameters} of messages) {
            const card = await cardAfter(parameters, playersHandler);
            shown.push(card.innerHTML.includes('>Mounted<'));
        }
        return shown;
    }

    test.each([
        {title: 'a player who appears mounted, then gets off', scenario: 'dismount'},
        {title: 'a player who gets on, then off', scenario: 'mount-and-dismount'},
        {title: 'a player who appears mounted, then is thrown off', scenario: 'thrown-off'},
    ])('pcap-derived: $title, has the badge only while mounted', async ({scenario}) => {
        const {messages} = await loadFixture('players', scenario);
        expect(await badgeAfterEach(messages)).toEqual([false, true, false]);
    });

    test('synthetic: a mount id of 0 takes the badge away', async () => {
        const [spawn, mounted] = (await loadFixture('players', 'dismount')).messages;
        const noMount = {parameters: {...mounted.parameters, 2: 0}};
        expect(await badgeAfterEach([spawn, mounted, noMount])).toEqual([false, true, false]);
    });
});
