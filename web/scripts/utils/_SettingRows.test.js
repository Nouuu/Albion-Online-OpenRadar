// synthetic: rows, section heads and presets built from the settings registry.
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {buildSettingRows} from './SettingRows.js';
import {SETTINGS, registryEntry} from './SettingsRegistry.js';

function build(html) {
    document.body.innerHTML = `<main id="page-content">${html}</main>`;
    const root = document.getElementById('page-content');
    buildSettingRows(root);
    return root;
}

const row = (key, attrs = '', inside = '') => build(`<div data-row="${key}"${attrs}>${inside}</div>`).querySelector('[data-row]');
const text = el => el.textContent.replace(/\s+/g, ' ').trim();

beforeEach(() => {
    window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
});

describe('setting rows', () => {
    test('@verified 2026-12-26: a filter is a primary checkbox, any other boolean a primary toggle', () => {
        const kinds = SETTINGS.filter(entry => entry.type === 'bool' && entry.scope !== 'ui').map(entry => {
            const classes = [...row(entry.key).querySelector('input').classList].join(' ');
            return [entry.key, classes, entry.filter ? 'checkbox checkbox-primary checkbox-xs' : 'toggle toggle-primary toggle-sm'];
        });
        expect(kinds.length).toBeGreaterThan(80);
        expect(kinds.filter(([, got, expected]) => got !== expected)).toEqual([]);
    });

    test('@verified 2026-12-26: a boolean row is one label: control, legend, name, tooltip', () => {
        const el = row('settingEnemiesChampion');
        const label = el.firstElementChild;
        expect(label.tagName).toBe('LABEL');
        expect([...label.children].map(child => child.tagName === 'INPUT' ? 'control' : child.matches('[data-legend]') ? 'legend'
            : child.matches('[data-setting-label]') ? 'name' : child.matches('.tooltip') ? 'tooltip' : child.tagName)).toEqual(['control', 'legend', 'name', 'tooltip']);
        const input = label.querySelector('input');
        expect(input.dataset.setting).toBe('settingEnemiesChampion');
        expect(input.getAttribute('aria-labelledby')).toBe('label-settingEnemiesChampion');
        expect(text(el.querySelector('#label-settingEnemiesChampion'))).toBe(registryEntry('settingEnemiesChampion').label);
        const tip = el.querySelector('.tooltip');
        expect(tip.dataset.settingTip).toBe('settingEnemiesChampion');
        expect(tip.dataset.tip).toBe(registryEntry('settingEnemiesChampion').tooltip);
        const icon = tip.querySelector('[tabindex]');
        expect([icon.getAttribute('tabindex'), icon.getAttribute('role'), icon.getAttribute('aria-label')]).toEqual(['0', 'img', tip.dataset.tip]);
    });

    test('@verified 2026-12-26: a setting without a tooltip or a legend shows neither', () => {
        const el = row('settingPlayersShowSpells');
        expect(el.querySelector('.tooltip')).toBeNull();
        expect(el.querySelector('[data-legend]')).toBeNull();
    });

    test('@verified 2026-12-26: a number with a unit is a slider with minus, plus, readout and reset', () => {
        const sliders = SETTINGS.filter(entry => entry.unit).map(entry => entry.key);
        expect(sliders).toEqual(['settingRadarZoom', 'settingRadarSize', 'settingRadarIconSize', 'settingAlertSoundVolume', 'settingAlertSoundCooldown']);
        for (const key of sliders) {
            const el = row(key);
            const {min, max, step, label} = registryEntry(key);
            const range = el.querySelector('input[type="range"]');
            expect([range.min, range.max, range.step].map(Number), key).toEqual([min, max, step]);
            expect([...el.querySelectorAll('[data-nudge]')].map(button => [button.dataset.nudge, button.dataset.dir, button.getAttribute('aria-label')]))
                .toEqual([[key, '-1', `Decrease ${label.toLowerCase()}`], [key, '1', `Increase ${label.toLowerCase()}`]]);
            expect(el.querySelector('[data-reset]').getAttribute('aria-label')).toBe(`Reset ${label.toLowerCase()}`);
            expect(el.querySelector('[data-value-for]').dataset.valueFor).toBe(key);
        }
    });

    test('@verified 2026-12-26: a number without a unit is a field with the registry bounds, an enum a select', () => {
        const field = row('settingPlayersMaxDisplayed').querySelector('input');
        expect([field.type, field.min, field.max, field.step]).toEqual(['number', '1', '100', '1']);
        expect(field.getAttribute('aria-labelledby')).toBe('label-settingPlayersMaxDisplayed');
        const select = row('settingLogLevel').querySelector('select');
        expect(select.dataset.setting).toBe('settingLogLevel');
        expect(select.getAttribute('aria-labelledby')).toBe('label-settingLogLevel');
    });

    test('@verified 2026-12-26: a gated number sits in the row of its switch, with its suffix, outside the label of the switch', () => {
        const el = row('settingEnemiesMinHealthFilter', ' data-with="settingEnemiesMinHealth"');
        const field = el.querySelector('input[type="number"]');
        expect(field.dataset.enabledBy).toBe('settingEnemiesMinHealthFilter');
        expect(field.closest('label')).toBeNull();
        expect(text(el.querySelector('#label-settingEnemiesMinHealth'))).toBe('Minimum HP');
        expect(text(el)).toMatch(/HP$/);
    });

    test('@verified 2026-12-26: what the template puts in a row stays, after the built part', () => {
        const el = row('settingAlertSoundFile', '', '<button id="previewSound">Play</button>');
        expect(el.querySelector('select').compareDocumentPosition(el.querySelector('#previewSound')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test('@verified 2026-12-26: no control carries a default value', () => {
        const html = SETTINGS.filter(entry => entry.scope !== 'ui' && !entry.shape).map(entry => `<div data-row="${entry.key}"></div>`).join('');
        const root = build(html);
        expect(root.querySelectorAll('[value], [checked], [selected]')).toHaveLength(0);
        expect([...root.querySelectorAll('[data-value-for]')].filter(el => el.textContent !== '')).toEqual([]);
    });

    test('@verified 2026-12-26: a key outside the registry leaves the row empty, logs an error, and the next rows are built', () => {
        const root = build('<div data-row="settingNope"></div><div data-row="settingEnemiesBoss"></div>');
        expect(root.querySelector('[data-row="settingNope"]').children).toHaveLength(0);
        expect(root.querySelector('[data-setting="settingEnemiesBoss"]')).not.toBeNull();
        expect(window.logger.error).toHaveBeenCalledWith(expect.any(String), 'SettingRowUnknownKey', {key: 'settingNope'});
    });

    test('@verified 2026-12-26: a second build changes nothing', () => {
        const root = build('<section data-section="settingUiEnemiesClassicOpen" data-icon="swords"><div data-row="settingEnemiesBoss"></div><div data-presets="Enemies"></div></section>');
        const before = root.innerHTML;
        buildSettingRows(root);
        expect(root.innerHTML).toBe(before);
    });
});

describe('sections and presets', () => {
    test('@verified 2026-12-26: a folding section is a collapse: toggle, title with icon, name and tag, then its content', () => {
        const root = build('<section data-section="settingUiEnemiesClassicOpen" data-icon="swords" data-tag="Experimental" data-tag-tip="Still a work in progress."><p>Inside</p></section>');
        const section = root.querySelector('section');
        expect(section.classList.contains('collapse')).toBe(true);
        const [toggle, title, content] = section.children;
        expect([toggle.type, toggle.dataset.setting, toggle.getAttribute('aria-labelledby')]).toEqual(['checkbox', 'settingUiEnemiesClassicOpen', 'label-settingUiEnemiesClassicOpen']);
        expect(title.firstElementChild.dataset.lucide).toBe('swords');
        expect(text(title.querySelector('[data-setting-label]'))).toBe(registryEntry('settingUiEnemiesClassicOpen').label);
        expect(text(title)).toContain('Experimental');
        expect(title.querySelector('.tooltip').dataset.tip).toBe('Still a work in progress.');
        expect(content.classList.contains('collapse-content')).toBe(true);
        expect(text(content)).toBe('Inside');
    });

    test('@verified 2026-12-26: a section with a title in place of a key does not fold', () => {
        const section = build('<section data-section-title="Ignored names" data-icon="user-x"><p>Inside</p></section>').querySelector('section');
        expect(section.classList.contains('collapse')).toBe(false);
        expect(section.querySelector('input')).toBeNull();
        expect(text(section.querySelector('h2'))).toBe('Ignored names');
    });

    test('@verified 2026-12-26: presets are the All and Clear buttons of a page', () => {
        const buttons = [...build('<div data-presets="Enemies"></div>').querySelectorAll('[data-presets] button')];
        expect(buttons.map(button => [button.type, button.dataset.preset, text(button)])).toEqual([['button', 'all', 'All'], ['button', 'clear', 'Clear']]);
    });

    test('@verified 2026-12-26: registry texts hold no character to escape', () => {
        expect(SETTINGS.filter(entry => /[<>"&]/.test(entry.label + entry.tooltip)).map(entry => entry.key)).toEqual([]);
    });
});
