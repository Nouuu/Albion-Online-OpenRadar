import {vi} from 'vitest';
import * as EventRouter from '../core/EventRouter.js';
import {loadFixture, normalizeParams} from './loader.js';

export const routeFishingMessages = fishingHandler => EventRouter.init({
    handlers: {
        fishingHandler,
        playersHandler: {removePlayer: vi.fn()},
        mobsHandler: {removeMist: vi.fn(), removeMob: vi.fn()},
        dungeonsHandler: {removeDungeon: vi.fn()},
        chestsHandler: {removeChest: vi.fn()},
        wispCageHandler: {removeCage: vi.fn()},
        harvestablesHandler: {removeHarvestable: vi.fn()},
    },
    map: {id: -1},
});

export const loadCast = async scenario => (await loadFixture('fishing', `cast-${scenario}`)).messages
    .map(({kind, parameters}) => ({kind, parameters: normalizeParams(parameters)}));

export const receive = ({kind, parameters}) => {
    if (kind === 'request') EventRouter.onRequest(parameters);
    else EventRouter.onEvent(parameters);
};

export const playUntil = (fishingHandler, messages, state) => {
    for (const message of messages) {
        receive(message);
        if (fishingHandler.ownFloat?.state === state) return;
    }
};
