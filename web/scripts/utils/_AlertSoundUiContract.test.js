// synthetic: players template mounted from internal/templates and bound to the stored settings.
import {expect, test} from 'vitest';
import {bindSettingControls} from './SettingControls.js';
import {SettingsSync} from './SettingsSync.js';
import {DEFAULT_SOUND} from './AlertSoundCatalog.js';
import {mountPage, templateOf} from '../__fixtures__/pageMarkup.js';

const template = templateOf('players');

// @verified 2026-08-23: preview binds to the button, never to the select, or arrowing fires audio.
test('the picker and its preview button are labelled and keyboard safe', () => {
    const root = mountPage('players');
    const select = root.querySelector('select[data-setting="settingAlertSoundFile"]');
    expect(root.querySelector(`#${select.getAttribute('aria-labelledby')}`).textContent).toBe('Sound');
    expect(root.querySelector('#previewSound').getAttribute('aria-label')).toBe('Play the selected alert sound');
    expect(template).toContain("querySelector('#previewSound').addEventListener('click', () => alertSound.preview()");
    expect(template).not.toMatch(/'change',\s*\(\)\s*=>\s*alertSound\.preview/);
});

test('@verified 2026-12-26: a stored sound that no longer ships shows the default one, never an empty list', () => {
    localStorage.setItem('settingAlertSoundFile', 'missing.wav');
    const root = mountPage('players');
    bindSettingControls(root, new AbortController().signal, new SettingsSync());
    expect(root.querySelector('select[data-setting="settingAlertSoundFile"]').value).toBe(DEFAULT_SOUND);
    localStorage.clear();
});
