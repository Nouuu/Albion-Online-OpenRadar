import {vi} from 'vitest';
import settingsSync from '../utils/SettingsSync.js';

export const ALERTS = ['settingAlertFlash', 'settingAlertBorder', 'settingAlertSound'];

export function turnAlertsOn() {
    vi.stubGlobal('fetch', vi.fn(async () => ({ok: true, status: 204})));
    ALERTS.forEach(key => settingsSync.setBool(key, true));
}

export function alertsOf(radarRenderer) {
    const {uiCanvas} = radarRenderer.contexts;
    uiCanvas.calls.length = 0;
    radarRenderer.renderUI();
    return {
        flash: document.querySelector('.bg-error\\/60') !== null,
        border: uiCanvas.calls.some(([name, x, y]) => name === 'strokeRect' && x === 3 && y === 3),
        sound: fetch.mock.calls.some(([url]) => url === '/api/alert/play'),
    };
}
