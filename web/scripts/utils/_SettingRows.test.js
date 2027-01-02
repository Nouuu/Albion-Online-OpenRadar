// synthetic: rows, section heads and presets built from the settings registry.
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {buildSettingRows} from './SettingRows.js';
import {RESOURCE_TABS, SETTINGS, registryEntry} from './SettingsRegistry.js';
import {textOf} from '../__fixtures__/pageMarkup.js';

function build(html) {
    document.body.innerHTML = `<main id="page-content">${html}</main>`;
    const root = document.getElementById('page-content');
    buildSettingRows(root);
    return root;
}

const row = (key, attrs = '', inside = '') => build(`<div data-row="${key}"${attrs}>${inside}</div>`).querySelector('[data-row]');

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

    test('@verified 2026-12-26: a boolean row leads with one label: control, legend, then the name and its info kept together', () => {
        const label = row('settingEnemiesChampion').firstElementChild;
        expect(label.tagName).toBe('LABEL');
        const [control, legend, name] = label.children;
        expect(label.children).toHaveLength(3);
        [[control, 'input'], [legend, '[data-legend]'], [name.children[0], '[data-setting-label]'], [name.children[1], '[data-info]']]
            .forEach(([el, selector]) => expect(el.matches(selector), selector).toBe(true));
    });

    test('@verified 2026-12-26: a setting without a tooltip or a legend shows neither', () => {
        const el = row('settingPlayersShowSpells');
        expect(el.querySelector('.tooltip')).toBeNull();
        expect(el.querySelector('[data-legend]')).toBeNull();
    });

    test('@verified 2026-12-26: a number with a unit is a slider with minus, plus, readout and reset', () => {
        const sliders = SETTINGS.filter(entry => entry.unit).map(entry => entry.key);
        expect(sliders).toEqual(['settingRadarZoom', 'settingRadarSize', 'settingRadarIconSize', 'settingRadarTraceSeconds', 'settingAlertSoundVolume', 'settingAlertSoundCooldown', 'settingResourcesFishingBiteSoundVolume']);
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

    test('@verified 2026-12-26: the parts of a control stay together, after the name', () => {
        const parts = el => [...el.children[1].children].map(child => child.dataset.dir ?? child.type ?? (textOf(child) || 'value'));
        expect(parts(row('settingRadarZoom'))).toEqual(['-1', 'range', '1', 'value', 'button']);
        expect(parts(row('settingLogLevel'))).toEqual(['select-one']);
        expect(parts(row('settingPlayersMaxDisplayed'))).toEqual(['number']);
        expect(parts(row('settingEnemiesMinHealthFilter', ' data-with="settingEnemiesMinHealth"'))).toEqual(['Minimum HP', 'number', 'HP']);
    });

    test('@verified 2026-12-26: a number without a unit is a field with the registry bounds, an enum a select', () => {
        const field = row('settingPlayersMaxDisplayed').querySelector('input');
        expect([field.type, field.min, field.max, field.step]).toEqual(['number', '1', '100', '1']);
        expect(field.getAttribute('aria-labelledby')).toBe('label-settingPlayersMaxDisplayed');
        const select = row('settingLogLevel').querySelector('select');
        expect(select.dataset.setting).toBe('settingLogLevel');
        expect(select.getAttribute('aria-labelledby')).toBe('label-settingLogLevel');
        for (const key of ['settingLogLevel', 'settingAlertSoundFile']) {
            expect([...row(key).querySelectorAll('option')].map(option => [option.value, option.textContent]), key).toEqual(registryEntry(key).options);
        }
    });

    test('@verified 2026-12-26: the name of a field or of a list is its label, so a click on it goes to the control', () => {
        for (const key of ['settingPlayersMaxDisplayed', 'settingAlertSoundFile', 'settingLogLevel']) {
            const el = row(key);
            const control = el.querySelector(`[data-setting="${key}"]`);
            expect(el.querySelector(`#label-${key}`).control, key).toBe(control);
            expect(control.labels, key).toHaveLength(1);
        }
    });

    test('@verified 2026-12-26: a gated number sits in the row of its switch, with its suffix, outside the label of the switch', () => {
        const el = row('settingEnemiesMinHealthFilter', ' data-with="settingEnemiesMinHealth"');
        const field = el.querySelector('input[type="number"]');
        expect(field.dataset.enabledBy).toBe('settingEnemiesMinHealthFilter');
        expect(field.closest('label')).toBeNull();
        expect(field.getAttribute('aria-labelledby')).toBe('label-settingEnemiesMinHealth');
    });

    test('synthetic: several settings can wait for one switch: each has its own line, in order, and a list shows its name and its color', () => {
        const el = row('settingRadarTrace', ' data-with="settingRadarTraceSeconds settingRadarTraceColor"');
        const [lead, time, color] = el.children;
        expect(el.children).toHaveLength(3);
        expect(lead.contains(time)).toBe(false);
        expect([...time.children].map(child => child.dataset.dir ?? child.type ?? (textOf(child) || 'value'))).toEqual(['Trace time', '-1', 'range', '1', 'value', 'button']);
        expect(time.firstElementChild.className).toBe('sr-only');
        expect([...color.children].map(child => [child.tagName, child.className])).toEqual([['LABEL', ''], ['I', 'setting-dot'], ['SELECT', 'select select-sm']]);
        expect(color.querySelector('label').control).toBe(color.querySelector('select'));
        expect(color.querySelector('i').dataset.colorFor).toBe('settingRadarTraceColor');
        expect([...color.querySelectorAll('option')].map(textOf)).toEqual(['Pale', 'Pink', 'Violet', 'Turquoise']);
    });

    test('synthetic: what waits for a switch waits whole: the slider, its minus, its plus and its reset', () => {
        const el = row('settingRadarTrace', ' data-with="settingRadarTraceSeconds settingRadarTraceColor"');
        const waiting = [...el.querySelectorAll('.setting-control :is(input, button, select)')];
        expect(waiting.map(control => control.dataset.enabledBy)).toEqual(Array(5).fill('settingRadarTrace'));
    });

    test('@verified 2026-12-26: what the template puts in a row stays, after the built part and outside the label', () => {
        for (const key of ['settingAlertSoundFile', 'settingAlertSound']) {
            const own = row(key, '', '<button id="previewSound">Play</button>').lastElementChild;
            expect(own.id, key).toBe('previewSound');
        }
    });

    test('@verified 2026-12-26: no control carries a default value', () => {
        const html = SETTINGS.filter(entry => entry.scope !== 'ui' && !entry.shape).map(entry => `<div data-row="${entry.key}"></div>`).join('');
        const root = build(html);
        expect(root.querySelectorAll('[value]:not(option), [checked], [selected]')).toHaveLength(0);
        expect([...root.querySelectorAll('[data-value-for]')].filter(el => el.textContent !== '')).toEqual([]);
    });

    test('@verified 2026-12-26: a key outside the registry leaves the row empty, logs an error, and the next rows are built', () => {
        const root = build('<div data-row="settingNope"></div><div data-row="settingEnemiesBoss"></div>');
        expect(root.querySelector('[data-row="settingNope"]').children).toHaveLength(0);
        expect(root.querySelector('[data-setting="settingEnemiesBoss"]')).not.toBeNull();
        expect(window.logger.error).toHaveBeenCalledWith(expect.any(String), 'SettingRowUnknownKey', {key: 'settingNope'});
    });

    test('@verified 2026-12-26: a second build changes nothing', () => {
        const root = build('<section data-section="settingUiEnemiesClassicOpen" data-icon="swords"><div data-row="settingEnemiesBoss"></div><div data-presets></div></section>');
        const before = root.innerHTML;
        buildSettingRows(root);
        expect(root.innerHTML).toBe(before);
    });
});

describe('sections and presets', () => {
    test('@verified 2026-12-26: a section named by an open key folds: toggle, title with icon and name, then its content', () => {
        const section = build('<section data-section="settingUiEnemiesClassicOpen" data-icon="swords"><p>Inside</p></section>').querySelector('section');
        expect(section.matches('.collapse.setting-section')).toBe(true);
        const [toggle, title, content] = section.children;
        expect([toggle.type, toggle.dataset.setting, toggle.getAttribute('aria-labelledby')]).toEqual(['checkbox', 'settingUiEnemiesClassicOpen', 'label-settingUiEnemiesClassicOpen']);
        expect(title.matches('h2.collapse-title')).toBe(true);
        expect(title.firstElementChild.dataset.lucide).toBe('swords');
        expect(textOf(title.querySelector('[data-setting-label="settingUiEnemiesClassicOpen"]'))).toBe(registryEntry('settingUiEnemiesClassicOpen').label);
        expect(content.classList.contains('collapse-content')).toBe(true);
        expect(textOf(content)).toBe('Inside');
    });

    test('@verified 2026-12-26: a section named by another key does not fold and is bound to it', () => {
        const section = build('<section data-section="settingIgnoreList" data-icon="user-x"><p>Inside</p></section>').querySelector('section');
        expect(section.matches('.setting-section:not(.collapse)')).toBe(true);
        expect(section.querySelector('input')).toBeNull();
        expect(section.dataset.setting).toBe('settingIgnoreList');
        expect(textOf(section.querySelector('h2 > #label-settingIgnoreList'))).toBe('Ignored names');
        expect(textOf(section.lastElementChild)).toBe('Inside');
    });

    test('@verified 2026-12-26: what the template marks for the head of a section goes after its name', () => {
        const [, title, content] = build('<section data-section="settingUiEnemiesClassicOpen" data-icon="swords"><span data-head>Experimental</span><p>Inside</p></section>')
            .querySelector('section').children;
        expect([...title.children].map(textOf)).toEqual(['', 'Mobs', 'Experimental']);
        expect(textOf(content)).toBe('Inside');
    });

    test('@verified 2026-12-26: a section with a key outside the registry keeps its content and logs an error', () => {
        const root = build('<section data-section="settingNope"><div data-row="settingEnemiesBoss"></div></section>');
        expect(root.querySelector('[data-setting="settingEnemiesBoss"]')).not.toBeNull();
        expect(window.logger.error).toHaveBeenCalledWith(expect.any(String), 'SettingRowUnknownKey', {key: 'settingNope'});
    });

    test('@verified 2026-12-26: an info text becomes a tooltip with one focusable icon, wherever it stands', () => {
        const tip = build('<h1>Chests <span data-info="Still a work in progress."></span></h1>').querySelector('[data-info]');
        expect([tip.classList.contains('tooltip'), tip.dataset.tip]).toEqual([true, 'Still a work in progress.']);
        const [icon] = tip.children;
        expect([icon.getAttribute('tabindex'), icon.getAttribute('role'), icon.getAttribute('aria-label')]).toEqual(['0', 'img', 'Still a work in progress.']);
    });

    test('@verified 2026-12-26: a legend shows the marks of its setting wherever it stands, hidden from assistive technology', () => {
        const legend = build('<p><span data-legend="settingChestsGreen"></span></p>').querySelector('[data-legend]');
        expect(legend.getAttribute('aria-hidden')).toBe('true');
        expect(legend.querySelector('img').getAttribute('src')).toBe('/images/Resources/green.webp');
    });

    test('@verified 2026-12-26: family tabs follow the tab list pattern, each with the picture of its family and its panel', () => {
        const panels = RESOURCE_TABS.map(name => `<div data-panel="${name}"></div>`).join('');
        const root = build(`<div data-tabs="settingUiResourcesTab"></div>${panels}`);
        const list = root.querySelector('[data-tabs]');
        expect([list.getAttribute('role'), list.getAttribute('aria-label'), list.dataset.setting]).toEqual(['tablist', 'Resource family', 'settingUiResourcesTab']);
        const tabs = [...list.children];
        expect(tabs.map(tab => [tab.getAttribute('role'), tab.type, textOf(tab)])).toEqual(RESOURCE_TABS.map(name => ['tab', 'button', name]));
        expect(tabs.map(tab => tab.querySelector('img').getAttribute('src').match(/(\w+)\.webp$/)[1]))
            .toEqual(['fiber_4_0', 'hide_4_0', 'log_4_0', 'ore_4_0', 'rock_4_0', 'fish_4']);
        for (const tab of tabs) {
            const panel = root.querySelector(`#${tab.getAttribute('aria-controls')}`);
            expect([panel.dataset.panel, panel.getAttribute('role'), panel.getAttribute('aria-labelledby')]).toEqual([textOf(tab), 'tabpanel', tab.id]);
        }
    });

    test('@verified 2026-12-26: a matrix is a card bound to its setting, with its info and legends built', () => {
        const card = build('<section data-matrix="settingResourcesStaticOre"></section>').querySelector('section');
        expect([card.dataset.setting, card.classList.contains('setting-section')]).toEqual(['settingResourcesStaticOre', true]);
        expect(card.querySelectorAll('.setting-cell')).toHaveLength(27);
        expect(card.querySelector('h2 .tooltip').dataset.tip).toBe('Nodes that do not move.');
        expect([...card.querySelectorAll('.setting-note img')].map(img => img.getAttribute('src'))).toEqual(['/images/Resources/ore_6_1.webp', '/images/Resources/area_ore.webp']);
    });

    test('@verified 2026-12-26: presets are the All and Clear buttons of a page, read as one group', () => {
        const presets = build('<div data-presets></div>').querySelector('[data-presets]');
        expect([presets.getAttribute('role'), presets.getAttribute('aria-label')]).toEqual(['group', 'All filters']);
        const buttons = [...presets.children];
        expect(buttons.map(button => [button.type, button.dataset.preset, textOf(button)])).toEqual([['button', 'all', 'All'], ['button', 'clear', 'Clear']]);
    });

    test('@verified 2026-12-26: registry texts hold no character to escape', () => {
        expect(SETTINGS.filter(entry => /[<>"&]/.test(entry.label + entry.tooltip)).map(entry => entry.key)).toEqual([]);
    });
});
