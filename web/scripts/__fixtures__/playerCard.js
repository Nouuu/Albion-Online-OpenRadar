import * as EventRouter from '../core/EventRouter.js';
import * as PlayerListRenderer from '../core/PlayerListRenderer.js';
import settingsSync from '../utils/SettingsSync.js';
import {normalizeParams} from './loader.js';

export function openPlayerList() {
    document.body.innerHTML = '<div id="playersList"><div id="playersFaction"><div id="factionList"></div></div><div id="playersPassive"><div id="passiveList"></div></div></div>';
    window.settingsSync = settingsSync;
    PlayerListRenderer.reset();
}

export async function cardAfter(parameters, playersHandler) {
    EventRouter.onEvent(normalizeParams(parameters));
    PlayerListRenderer.update(playersHandler);
    await new Promise(resolve => requestAnimationFrame(resolve));
    return document.querySelector('[data-player-id]');
}
