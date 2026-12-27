// synthetic: players template mounted from internal/templates and bound to the stored settings.
import {expect, test, vi} from 'vitest';
import {bindSettingControls} from './SettingControls.js';
import {SettingsSync} from './SettingsSync.js';
import {DEFAULT_SOUND} from './AlertSoundCatalog.js';
import threatSound, {biteSound} from './AlertSound.js';
import {mountPage} from '../__fixtures__/pageMarkup.js';

test.each([
    ['players', 'settingAlertSoundFile', 'Play the selected alert sound', threatSound, biteSound],
    ['resources', 'settingResourcesFishingBiteSoundFile', 'Play the selected bite sound', biteSound, threatSound],
])('@verified 2026-12-27: on the %s page, the button that ends the row plays its sound, the list never does', (page, key, name, sound, otherSound) => {
    const [played, other] = [sound, otherSound].map(one => vi.spyOn(one, 'preview').mockResolvedValue());
    const root = mountPage(page);
    bindSettingControls(root, new AbortController().signal, new SettingsSync());
    const select = root.querySelector(`select[data-setting="${key}"]`);
    const button = root.querySelector(`[data-row="${key}"]`).lastElementChild;
    expect(root.querySelector(`#${select.getAttribute('aria-labelledby')}`).textContent).toBe('Sound');
    expect(button.getAttribute('aria-label')).toBe(name);

    select.dispatchEvent(new Event('change', {bubbles: true}));
    select.click();
    expect(played).not.toHaveBeenCalled();

    button.click();
    expect(played).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    localStorage.clear();
});

test('@verified 2026-12-26: a stored sound that no longer ships shows the default one, never an empty list', () => {
    localStorage.setItem('settingAlertSoundFile', 'missing.wav');
    const root = mountPage('players');
    bindSettingControls(root, new AbortController().signal, new SettingsSync());
    expect(root.querySelector('select[data-setting="settingAlertSoundFile"]').value).toBe(DEFAULT_SOUND);
    localStorage.clear();
});
