// synthetic: binder markup built inline, values read and written through real SettingsSync instances.

import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import settingsSync, {SettingsSync} from './SettingsSync.js';
import {bindSettingControls, registerBoundPage} from './SettingControls.js';
import {buildSettingRows} from './SettingRows.js';
import {ALL_FALSE_MATRIX_STRING, FAMILIES, RESOURCE_TABS} from './SettingsRegistry.js';
import {registerPage} from '../core/PageController.js';
import {mountPage} from '../__fixtures__/pageMarkup.js';

vi.mock('../core/PageController.js', () => ({registerPage: vi.fn()}));

let syncs = [];
let controller = null;

function newSync() {
    const sync = new SettingsSync();
    syncs.push(sync);
    return sync;
}

function mount(html) {
    document.body.innerHTML = `<main id="page-content">${html}</main>`;
    return document.getElementById('page-content');
}

function bind(root, sync) {
    controller = new AbortController();
    bindSettingControls(root, controller.signal, sync);
    return controller;
}

function fire(el, type) {
    el.dispatchEvent(new Event(type, {bubbles: true}));
}

function wildcardCount(sync) {
    return sync.listeners.get('*')?.length ?? 0;
}

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    controller?.abort();
    controller = null;
    syncs.forEach(sync => sync.destroy());
    syncs = [];
    document.body.innerHTML = '';
    localStorage.clear();
});

describe('bindSettingControls checkbox', () => {
    test('shows the registry default, writes on change', () => {
        const sync = newSync();
        const root = mount('<input type="checkbox" data-setting="settingEnemiesBoss">');
        bind(root, sync);
        const box = root.querySelector('input');

        expect(box.checked).toBe(true);
        box.checked = false;
        fire(box, 'change');

        expect(localStorage.getItem('settingEnemiesBoss')).toBe('false');
    });

    test('shows a stored value', () => {
        localStorage.setItem('settingEnemiesNormal', 'true');
        const root = mount('<input type="checkbox" data-setting="settingEnemiesNormal">');
        bind(root, newSync());

        expect(root.querySelector('input').checked).toBe(true);
    });
});

describe('bindSettingControls, a switch and the settings that wait for it', () => {
    const open = () => {
        const sync = newSync();
        const root = mount('<div data-row="settingRadarTrace" data-with="settingRadarTraceSeconds settingRadarTraceColor"></div>');
        buildSettingRows(root);
        bind(root, sync);
        const [toggle, slider] = root.querySelectorAll('input');
        return {sync, root, toggle, slider, list: root.querySelector('select'), dot: root.querySelector('[data-color-for]')};
    };

    test('synthetic: the dot beside the list has the color chosen, at once', () => {
        const {list, dot} = open();
        expect([list.value, dot.style.background]).toEqual(['Pale', 'rgb(232, 236, 242)']);
        list.value = 'Turquoise';
        fire(list, 'change');
        expect(localStorage.getItem('settingRadarTraceColor')).toBe('Turquoise');
        expect(dot.style.background).toBe('rgb(31, 224, 200)');
    });

    test('synthetic: with the switch off, nothing that waits for it can change', () => {
        const {root, toggle, sync} = open();
        const waiting = [...root.querySelectorAll('[data-enabled-by]')];
        expect(waiting.map(({disabled}) => disabled)).toEqual(Array(5).fill(false));
        toggle.checked = false;
        fire(toggle, 'change');
        expect(waiting.map(({disabled}) => disabled)).toEqual(Array(5).fill(true));
        root.querySelector('[data-dir="1"]').click();
        expect(sync.get('settingRadarTraceSeconds')).toBe(30);
    });

    test('synthetic: the time goes from 10 to 300 s by steps of 10', () => {
        const {root, slider} = open();
        expect([slider.min, slider.max, slider.step, root.querySelector('[data-value-for]').textContent]).toEqual(['10', '300', '10', '30 s']);
        root.querySelector('[data-dir="1"]').click();
        expect(root.querySelector('[data-value-for]').textContent).toBe('40 s');
    });
});

describe('bindSettingControls range', () => {
    const markup = `
        <input type="range" min="0.1" max="3" step="0.1" data-setting="settingRadarZoom">
        <span data-value-for="settingRadarZoom"></span>`;

    test('shows value and readout, writes on input', () => {
        const sync = newSync();
        const root = mount(markup);
        bind(root, sync);
        const slider = root.querySelector('input');
        const readout = root.querySelector('[data-value-for]');

        expect(slider.value).toBe('1');
        expect(readout.textContent).toBe('100%');

        slider.value = '1.5';
        fire(slider, 'input');

        expect(localStorage.getItem('settingRadarZoom')).toBe('1.5');
        expect(readout.textContent).toBe('150%');
    });

    test('readouts put a space before ms and px', () => {
        const root = mount(`<span data-value-for="settingAlertSoundCooldown"></span><span data-value-for="settingRadarSize"></span>`);
        bind(root, newSync());
        expect([...root.querySelectorAll('[data-value-for]')].map(el => el.textContent)).toEqual(['500 ms', '500 px']);
    });

    test('int slider writes with setNumber', () => {
        const sync = newSync();
        const root = mount('<input type="range" min="300" max="800" step="50" data-setting="settingRadarSize">');
        bind(root, sync);
        const slider = root.querySelector('input');

        slider.value = '650';
        fire(slider, 'input');

        expect(localStorage.getItem('settingRadarSize')).toBe('650');
    });

    const buttons = `
        <button type="button" data-nudge="settingRadarZoom" data-dir="-1"><i></i></button>
        <button type="button" data-nudge="settingRadarZoom" data-dir="1"><i></i></button>
        <button type="button" data-reset="settingRadarZoom"><i></i></button>`;

    function nudgeRow(stored) {
        if (stored !== undefined) localStorage.setItem('settingRadarZoom', stored);
        const root = mount(markup + buttons);
        bind(root, newSync());
        const [down, up, reset] = root.querySelectorAll('button');
        return {root, down, up, reset, slider: root.querySelector('input')};
    }

    test('nudge moves by the registry step and updates slider and readout', () => {
        const {root, down, up, slider} = nudgeRow('1.5');

        up.click();
        expect(localStorage.getItem('settingRadarZoom')).toBe('1.6');
        expect(slider.value).toBe('1.6');
        expect(root.querySelector('[data-value-for]').textContent).toBe('160%');

        down.querySelector('i').click();
        down.click();
        expect(localStorage.getItem('settingRadarZoom')).toBe('1.4');
    });

    test('nudge clamps at the registry max', () => {
        const {up} = nudgeRow('2.9');
        up.click();
        up.click();
        expect(localStorage.getItem('settingRadarZoom')).toBe('3');
    });

    test('nudge clamps at the registry min', () => {
        const {down} = nudgeRow('0.2');
        down.click();
        down.click();
        expect(localStorage.getItem('settingRadarZoom')).toBe('0.1');
    });

    test('reset writes the registry default', () => {
        const {reset, slider} = nudgeRow('2.5');

        reset.querySelector('i').click();

        expect(localStorage.getItem('settingRadarZoom')).toBe('1');
        expect(slider.value).toBe('1');
    });

    test('an int slider nudges with setNumber', () => {
        const root = mount('<input type="range" min="300" max="1200" step="50" data-setting="settingRadarSize">'
            + '<button type="button" data-nudge="settingRadarSize" data-dir="1"></button>');
        bind(root, newSync());

        root.querySelector('button').click();

        expect(localStorage.getItem('settingRadarSize')).toBe('550');
    });

    test.each([['missing', null], ['text', 'up'], ['zero', '0'], ['two', '2'], ['half', '0.5']])(
        'a nudge with a %s data-dir writes nothing', (_, dir) => {
            const root = mount(markup + `<button type="button" data-nudge="settingRadarZoom"${dir === null ? '' : ` data-dir="${dir}"`}></button>`);
            const sync = newSync();
            bind(root, sync);
            const broadcast = vi.spyOn(sync, 'broadcast');

            root.querySelector('button').click();

            expect(broadcast).not.toHaveBeenCalled();
            expect(localStorage.getItem('settingRadarZoom')).toBeNull();
        });

    test('nudge and reset on an unknown or backend key write nothing', () => {
        const root = mount('<button type="button" data-nudge="settingNope" data-dir="1"></button>'
            + '<button type="button" data-reset="settingNope"></button>'
            + '<button type="button" data-reset="settingDebugBackendLogs"></button>');
        const sync = newSync();
        bind(root, sync);
        const broadcast = vi.spyOn(sync, 'broadcast');

        root.querySelectorAll('button').forEach(button => button.click());

        expect(broadcast).not.toHaveBeenCalled();
    });
});

describe('bindSettingControls number (change only)', () => {
    function numberField(key, stored) {
        if (stored !== undefined) localStorage.setItem(key, stored);
        const sync = newSync();
        const root = mount(`<input type="number" data-setting="${key}">`);
        bind(root, sync);
        return {sync, input: root.querySelector('input')};
    }

    test('input events write nothing', () => {
        const {input} = numberField('settingEnemiesMinHealth');
        input.value = '4000';
        fire(input, 'input');

        expect(localStorage.getItem('settingEnemiesMinHealth')).toBeNull();
    });

    test('cleared and left restores the stored value and writes nothing', () => {
        const {input} = numberField('settingEnemiesMinHealth', '4500');
        expect(input.value).toBe('4500');

        input.value = '';
        fire(input, 'change');

        expect(input.value).toBe('4500');
        expect(localStorage.getItem('settingEnemiesMinHealth')).toBe('4500');
    });

    test('non-numeric entry writes nothing', () => {
        const {input} = numberField('settingEnemiesMinHealth');
        input.value = 'abc';
        fire(input, 'change');

        expect(input.value).toBe('2100');
        expect(localStorage.getItem('settingEnemiesMinHealth')).toBeNull();
    });

    test('typing 50 in min HP stores and shows 100', () => {
        const {input} = numberField('settingEnemiesMinHealth');
        input.value = '50';
        fire(input, 'change');

        expect(localStorage.getItem('settingEnemiesMinHealth')).toBe('100');
        expect(input.value).toBe('100');
    });

    test('rounds to the step and clamps to max', () => {
        const {input} = numberField('settingEnemiesMinHealth');
        input.value = '4360';
        fire(input, 'change');
        expect(localStorage.getItem('settingEnemiesMinHealth')).toBe('4400');

        input.value = '4000000';
        fire(input, 'change');
        expect(localStorage.getItem('settingEnemiesMinHealth')).toBe('1000000');
        expect(input.value).toBe('1000000');
    });

    test('a focused number field is not rewritten by a change elsewhere', () => {
        const {sync, input} = numberField('settingEnemiesMinHealth');
        input.focus();
        input.value = '35';

        sync.setNumber('settingEnemiesMinHealth', 5000);

        expect(input.value).toBe('35');
    });
});

describe('bindSettingControls focus guard', () => {
    test.each([
        ['slider', '<input type="range" min="0.1" max="3" step="0.1" data-setting="settingRadarZoom">', el => el.value, '1', sync => sync.setNumber('settingRadarZoom', 2), '2'],
        ['select', '<select data-setting="settingLogLevel"><option>WARN</option><option>DEBUG</option></select>', el => el.value, 'WARN', sync => sync.set('settingLogLevel', 'DEBUG'), 'DEBUG'],
    ])('a focused %s is not rewritten by a change elsewhere, and catches up on blur', (_, markup, read, before, write, after) => {
        const sync = newSync();
        const root = mount(markup);
        bind(root, sync);
        const el = root.querySelector('[data-setting]');
        el.focus();

        write(sync);
        expect(read(el)).toBe(before);

        el.blur();
        expect(read(el)).toBe(after);
    });

    test('@verified 2026-12-26: a focused checkbox follows a change made elsewhere at once, nothing is being typed in it', () => {
        const sync = newSync();
        const root = mount('<input type="checkbox" data-setting="settingEnemiesNormal">');
        bind(root, sync);
        const box = root.querySelector('input');
        box.focus();

        sync.setBool('settingEnemiesNormal', true);
        expect(document.activeElement).toBe(box);
        expect(box.checked).toBe(true);
    });

    test('a focused number field catches up on blur', () => {
        const sync = newSync();
        const root = mount('<input type="number" data-setting="settingEnemiesMinHealth">');
        bind(root, sync);
        const input = root.querySelector('input');
        input.focus();

        sync.setNumber('settingEnemiesMinHealth', 5000);
        input.blur();

        expect(input.value).toBe('5000');
    });
});

describe('bindSettingControls select', () => {
    test('select shows the stored option and writes on change', () => {
        const sync = newSync();
        const root = mount('<div data-row="settingAlertSoundFile"></div>');
        buildSettingRows(root);
        bind(root, sync);
        const select = root.querySelector('select');

        expect([...select.options].map(o => o.value)).toContain('brass.wav');
        expect([...select.options].find(o => o.value === 'brass.wav').textContent).toBe('Brass');
        expect(select.value).toBe('player.wav');

        select.value = 'coin.wav';
        fire(select, 'change');

        expect(localStorage.getItem('settingAlertSoundFile')).toBe('coin.wav');
    });
});

describe('bindSettingControls matrix', () => {
    const KEY = 'settingResourcesStaticRock';
    const EVERY = value => Object.fromEntries(['e0', 'e1', 'e2', 'e3', 'e4'].map(enchant => [enchant, Array(8).fill(value)]));

    function mountMatrix(stored) {
        if (stored) localStorage.setItem(KEY, typeof stored === 'string' ? stored : JSON.stringify(stored));
        const sync = newSync();
        const root = mount(`<section data-matrix="${KEY}"></section>`);
        buildSettingRows(root);
        bind(root, sync);
        const cell = (tier, enchant) => root.querySelector(`.setting-cell [data-tier="${tier}"][data-enchant="${enchant}"]`);
        const line = name => root.querySelector(name === 'all' ? 'h2 input' : `.setting-line [data-${name.replace(':', '="')}"]`);
        const state = name => (line(name).indeterminate ? 'some' : line(name).checked ? 'all' : 'none');
        return {sync, root, cell, line, state, count: () => root.querySelector('[data-count]').textContent};
    }

    test('@verified 2026-12-26: shows the default matrix: T4 and up on, every line in its state, the count of the cells that exist', () => {
        const {cell, state, count} = mountMatrix();
        expect([cell(1, 0).checked, cell(4, 0).checked, cell(4, 3).checked]).toEqual([false, true, true]);
        expect(['all', 'tier:1', 'tier:4', 'enchant:0', 'enchant:3'].map(state)).toEqual(['some', 'none', 'all', 'some', 'all']);
        expect(count()).toBe('20/23');
    });

    test('@verified 2026-12-26: a damaged stored matrix shows the defaults', () => {
        for (const damaged of ['{"e0":[true]}', 'not json', '[]']) expect(mountMatrix(damaged).count(), damaged).toBe('20/23');
    });

    test('@verified 2026-12-26: a cell change re-reads the key before writing', () => {
        const {sync, cell} = mountMatrix();
        const external = structuredClone(sync.getJSON(KEY));
        external.e0[0] = true;
        sync.setJSON(KEY, external);

        cell(5, 0).click();

        const stored = sync.getJSON(KEY);
        expect([stored.e0[0], stored.e0[4]]).toEqual([true, false]);
    });

    test.each([
        ['an empty line turns on', 'tier:4', EVERY(false), 'all'],
        ['a partial line turns on', 'enchant:0', {...EVERY(false), e0: [true, ...Array(7).fill(false)]}, 'all'],
        ['a full line turns off', 'enchant:2', EVERY(true), 'none'],
        ['the whole card turns on', 'all', EVERY(false), 'all'],
        ['the whole card turns off', 'all', EVERY(true), 'none'],
    ])('@verified 2026-12-26: %s', (_, name, stored, after) => {
        const {line, state} = mountMatrix(stored);
        line(name).click();
        expect(state(name)).toBe(after);
        line(name).click();
        expect(state(name)).toBe(after === 'all' ? 'none' : 'all');
    });

    test('@verified 2026-12-26: a line writes its own cells and leaves the cells the game never fills as they are', () => {
        const stored = {...EVERY(false), e1: [true, false, false, false, false, false, false, false], e4: Array(8).fill(true)};
        const {sync, line} = mountMatrix(stored);
        line('all').click();
        const on = sync.getJSON(KEY);
        expect([on.e0, on.e1, on.e4]).toEqual([Array(8).fill(true), [true, false, false, true, true, true, true, true], Array(8).fill(true)]);
        line('tier:4').click();
        expect(sync.getJSON(KEY).e4[3]).toBe(true);
        expect(sync.getJSON(KEY).e0[3]).toBe(false);
    });

    test('@verified 2026-12-26: a change from elsewhere shows on the cells, the lines and the count', () => {
        const {sync, cell, state, count} = mountMatrix();
        sync.setJSON(KEY, {...EVERY(false), e0: [false, false, false, true, false, false, false, false]});
        expect([cell(4, 0).checked, cell(5, 0).checked]).toEqual([true, false]);
        expect(['all', 'tier:4', 'enchant:0', 'tier:5'].map(state)).toEqual(['some', 'some', 'some', 'none']);
        expect(count()).toBe('1/23');
    });

    test('@verified 2026-12-26: a click on the info icon of the card changes nothing', () => {
        const {root} = mountMatrix();
        root.querySelector('h2 .tooltip [tabindex]').click();
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    test('@verified 2026-12-26: leaving and coming back leaves one listener per box', () => {
        const {sync, root, line, state} = mountMatrix(EVERY(false));
        buildSettingRows(root);
        bind(root, sync);
        expect(root.querySelectorAll('.setting-line [data-tier="4"]')).toHaveLength(1);
        line('tier:4').click();
        expect(state('tier:4')).toBe('all');
    });
});

describe('bindSettingControls tabs', () => {
    const KEY = 'settingUiResourcesTab';

    function mountTabs() {
        const sync = newSync();
        const root = mountPage('resources');
        bind(root, sync);
        const tab = family => root.querySelector(`[data-tab="${family}"]`);
        const shown = () => [...root.querySelectorAll('[data-panel]')].filter(panel => !panel.hidden).map(panel => panel.dataset.panel);
        const press = key => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
        return {sync, root, tab, shown, press};
    }

    test('@verified 2026-12-26: one tab is selected and is the only tab stop, its panel the only one shown', () => {
        const {tab, shown} = mountTabs();
        expect(shown()).toEqual(['Fiber']);
        tab('Ore').click();
        expect(shown()).toEqual(['Ore']);
        expect(RESOURCE_TABS.map(name => [tab(name).getAttribute('aria-selected'), tab(name).tabIndex]))
            .toEqual([['false', -1], ['false', -1], ['false', -1], ['true', 0], ['false', -1], ['false', -1]]);
        expect(localStorage.getItem(KEY)).toBe('Ore');
    });

    test('@verified 2026-12-26: arrows, Home and End move the selection and the focus, around the ends', () => {
        const {tab, shown, press} = mountTabs();
        tab('Fiber').focus();
        for (const [key, family] of [['ArrowRight', 'Hide'], ['ArrowLeft', 'Fiber'], ['ArrowLeft', 'Fishing'], ['ArrowRight', 'Fiber'], ['End', 'Fishing'], ['Home', 'Fiber']]) {
            press(key);
            expect([shown(), document.activeElement.dataset.tab], key).toEqual([[family], family]);
        }
        press('a');
        expect(shown()).toEqual(['Fiber']);
    });

    test.each(['altKey', 'ctrlKey', 'metaKey'])('@verified 2026-12-26: an arrow with %s stays a browser shortcut', modifier => {
        const {tab, shown} = mountTabs();
        tab('Hide').click();
        const event = new KeyboardEvent('keydown', {key: 'ArrowLeft', [modifier]: true, bubbles: true, cancelable: true});
        tab('Hide').dispatchEvent(event);
        expect([shown(), event.defaultPrevented]).toEqual([['Hide'], false]);
    });

    test('@verified 2026-12-26: the tab in use survives a reload, a value that is no family falls back to the first', () => {
        localStorage.setItem(KEY, 'Wood');
        expect(mountTabs().shown()).toEqual(['Wood']);
        localStorage.setItem(KEY, 'Gold');
        expect(mountTabs().shown()).toEqual(['Fiber']);
    });

    test('@verified 2026-12-26: every tab says how many pictures of its family are on, static and living together', () => {
        const {sync, root, tab} = mountTabs();
        const counts = () => FAMILIES.map(family => tab(family).querySelector('[data-count]').textContent);
        expect(counts()).toEqual(['50/53', '50/56', '50/54', '50/53', '40/44']);

        root.querySelector('[data-matrix="settingResourcesStaticOre"] .setting-cell input:checked').click();
        root.querySelector('[data-matrix="settingResourcesLivingHide"] h2 input').click();
        expect(counts()).toEqual(['50/53', '53/56', '50/54', '49/53', '40/44']);

        sync.handleMessage({type: 'setting-changed', key: 'settingResourcesStaticRock', value: ALL_FALSE_MATRIX_STRING});
        expect(counts()[4]).toBe('20/44');
    });

    test('@verified 2026-12-27: the Fishing tab says how many kinds of pools are on, and is off with none', () => {
        const {root, tab} = mountTabs();
        const count = () => [tab('Fishing').querySelector('[data-count]').textContent, tab('Fishing').hasAttribute('data-off')];
        const kinds = ['Single', 'Shoal', 'Chest', 'Shark'].map(kind => root.querySelector(`[data-setting="settingResourcesFishing${kind}"]`));
        expect(count()).toEqual(['4/4', false]);

        root.querySelector('[data-setting="settingResourcesFishingBiteSound"]').click();
        kinds[3].click();
        expect(count()).toEqual(['3/4', false]);

        kinds.slice(0, 3).forEach(kind => kind.click());
        expect(count()).toEqual(['0/4', true]);
    });

    test('@verified 2026-12-26: the picture of a family with nothing on is off', () => {
        const {root, tab} = mountTabs();
        expect(tab('Hide').hasAttribute('data-off')).toBe(false);
        const lineOf = kind => root.querySelector(`[data-matrix="settingResources${kind}Hide"] h2 input`);
        for (const kind of ['Static', 'Living']) while (lineOf(kind).checked || lineOf(kind).indeterminate) lineOf(kind).click();
        expect(FAMILIES.filter(family => tab(family).hasAttribute('data-off'))).toEqual(['Hide']);
        lineOf('Living').click();
        expect(tab('Hide').hasAttribute('data-off')).toBe(false);
    });
});

describe('bindSettingControls reflection and teardown', () => {
    test('reflects a removal into the control', () => {
        localStorage.setItem('settingEnemiesBoss', 'false');
        const sync = newSync();
        const root = mount('<input type="checkbox" data-setting="settingEnemiesBoss">');
        bind(root, sync);
        const box = root.querySelector('input');
        expect(box.checked).toBe(false);

        sync.remove('settingEnemiesBoss');

        expect(box.checked).toBe(true);
    });

    test('reflects a write from another tab', async () => {
        const local = newSync();
        const remote = newSync();
        const root = mount('<input type="checkbox" data-setting="settingEnemiesNormal">');
        bind(root, local);

        remote.setBool('settingEnemiesNormal', true);
        await vi.waitFor(() => expect(root.querySelector('input').checked).toBe(true));
    });

    test('abort restores the listener count and releases DOM listeners', () => {
        const sync = newSync();
        const before = wildcardCount(sync);
        const root = mount('<input type="checkbox" data-setting="settingEnemiesNormal">');
        const ctrl = bind(root, sync);
        expect(wildcardCount(sync)).toBe(before + 1);

        ctrl.abort();
        const box = root.querySelector('input');
        box.checked = true;
        fire(box, 'change');

        expect(wildcardCount(sync)).toBe(before);
        expect(localStorage.getItem('settingEnemiesNormal')).toBeNull();
    });

    test('double bind on the same root leaves one set', () => {
        const sync = newSync();
        const before = wildcardCount(sync);
        const root = mount('<input type="range" min="300" max="800" step="50" data-setting="settingRadarSize">');
        const first = new AbortController();
        bindSettingControls(root, first.signal, sync);
        bind(root, sync);

        expect(wildcardCount(sync)).toBe(before + 1);
        const broadcast = vi.spyOn(sync, 'broadcast');
        const slider = root.querySelector('input');
        slider.value = '550';
        fire(slider, 'input');
        expect(broadcast).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('settingRadarSize')).toBe('550');

        controller.abort();
        expect(wildcardCount(sync)).toBe(before);
        first.abort();
        expect(wildcardCount(sync)).toBe(before);
    });

    test('@verified 2026-12-26: a click on the info icon of a row does not tick the row', () => {
        const root = mount('<div data-row="settingEnemiesChampion"></div>');
        buildSettingRows(root);
        bind(root, newSync());
        const input = root.querySelector('input');
        expect(input.checked).toBe(true);

        root.querySelector('.tooltip [tabindex]').click();

        expect(input.checked).toBe(true);
        expect(localStorage.getItem('settingEnemiesChampion')).toBeNull();
    });

    test('ignores a data-setting outside the registry', () => {
        const sync = newSync();
        const root = mount('<input type="checkbox" data-setting="settingNotARealKey">');

        expect(() => bind(root, sync)).not.toThrow();
    });

    test('an already aborted signal registers nothing', () => {
        const sync = newSync();
        const root = mount('<input type="checkbox" data-setting="settingEnemiesBoss">');
        const before = wildcardCount(sync);
        const aborted = new AbortController();
        aborted.abort();

        expect(() => bindSettingControls(root, aborted.signal, sync)).not.toThrow();

        expect(wildcardCount(sync)).toBe(before);
        const box = root.querySelector('input');
        expect(box.checked).toBe(false);
        box.checked = true;
        fire(box, 'change');
        expect(localStorage.getItem('settingEnemiesBoss')).toBeNull();
    });
});

describe('registerBoundPage', () => {
    beforeEach(() => {
        vi.mocked(registerPage).mockClear();
        window.onGlobalsReady = callback => callback();
    });

    afterEach(() => {
        delete window.onGlobalsReady;
    });

    function handlersOf(name) {
        return vi.mocked(registerPage).mock.calls.find(([pageName]) => pageName === name)[1];
    }

    test('@verified 2026-12-26: each visit registers its page', () => {
        registerBoundPage('visited');
        registerBoundPage('visited');

        expect(vi.mocked(registerPage).mock.calls.map(([pageName]) => pageName)).toEqual(['visited', 'visited']);
    });

    test('@verified 2026-12-26: rows show the stored values as soon as they are built, before the binding', () => {
        window.onGlobalsReady = vi.fn();
        settingsSync.setBool('settingEnemiesNormal', true);
        settingsSync.setNumber('settingEnemiesMinHealth', 3000);
        settingsSync.set('settingUiResourcesTab', 'Ore');
        const root = mount('<div data-row="settingEnemiesNormal"></div><div data-row="settingEnemiesMinHealthFilter" data-with="settingEnemiesMinHealth"></div>'
            + '<div data-tabs="settingUiResourcesTab"></div>' + RESOURCE_TABS.map(name => `<div data-panel="${name}"></div>`).join(''));

        registerBoundPage('stored');

        expect(root.querySelector('[data-setting="settingEnemiesNormal"]').checked).toBe(true);
        const field = root.querySelector('[data-setting="settingEnemiesMinHealth"]');
        expect([field.value, field.disabled]).toEqual(['3000', true]);
        expect([...root.querySelectorAll('[data-panel]')].filter(panel => !panel.hidden).map(panel => panel.dataset.panel)).toEqual(['Ore']);
        for (const key of ['settingEnemiesNormal', 'settingEnemiesMinHealth', 'settingUiResourcesTab']) settingsSync.remove(key);
    });

    test('@verified 2026-12-26: rows are built at once, before the globals are ready, and show the value stored since', async () => {
        let ready;
        window.onGlobalsReady = callback => { ready = callback; };
        const root = mount('<div data-row="settingEnemiesBoss"></div>');

        registerBoundPage('early');

        const input = root.querySelector('[data-setting="settingEnemiesBoss"]');
        expect(input).not.toBeNull();
        expect(registerPage).not.toHaveBeenCalled();
        settingsSync.setBool('settingEnemiesBoss', false);
        ready();
        await handlersOf('early').init();
        expect(root.querySelector('[data-setting="settingEnemiesBoss"]')).toBe(input);
        expect(input.checked).toBe(false);
        await handlersOf('early').destroy();
        settingsSync.remove('settingEnemiesBoss');
    });

    test('init binds #page-content and passes root and signal to the page init', async () => {
        const init = vi.fn();
        registerBoundPage('bound', {init});
        const root = mount('<input type="checkbox" data-setting="settingEnemiesBoss">');

        await handlersOf('bound').init();

        expect(root.querySelector('input').checked).toBe(true);
        expect(init).toHaveBeenCalledWith({root, signal: expect.any(AbortSignal)});
        expect(init.mock.calls[0][0].signal.aborted).toBe(false);
        await handlersOf('bound').destroy();
    });

    test('a second init aborts the first activation', async () => {
        const init = vi.fn();
        registerBoundPage('twice', {init});
        mount('');
        const handlers = handlersOf('twice');

        await handlers.init();
        await handlers.init();

        expect(init.mock.calls[0][0].signal.aborted).toBe(true);
        expect(init.mock.calls[1][0].signal.aborted).toBe(false);
    });

    test('destroy aborts before the page destroy runs', async () => {
        let seen = null;
        const init = vi.fn();
        const destroy = vi.fn(() => {
            seen = init.mock.calls[0][0].signal.aborted;
        });
        registerBoundPage('teardown', {init, destroy});
        mount('');
        const handlers = handlersOf('teardown');

        await handlers.init();
        await handlers.destroy();

        expect(destroy).toHaveBeenCalledTimes(1);
        expect(seen).toBe(true);
    });
});

describe('settings page backend toggles', () => {
    const BACKEND_KEYS = ['settingDebugBackendLogs', 'settingDebugPcapRecording'];

    test('ticking a backend toggle stores nothing in this browser', () => {
        const root = mountPage('settings');
        bind(root, newSync());

        for (const key of BACKEND_KEYS) {
            const toggle = root.querySelector(`[data-setting="${key}"]`);
            toggle.checked = true;
            fire(toggle, 'change');
        }

        expect(BACKEND_KEYS.map(key => localStorage.getItem(key))).toEqual([null, null]);
    });

    test('a stored or broadcast value never reaches a backend toggle', () => {
        BACKEND_KEYS.forEach(key => localStorage.setItem(key, 'true'));
        const sync = newSync();
        const root = mountPage('settings');
        bind(root, sync);
        const toggles = BACKEND_KEYS.map(key => root.querySelector(`[data-setting="${key}"]`));
        expect(toggles.map(toggle => toggle.checked)).toEqual([false, false]);

        BACKEND_KEYS.forEach(key => sync.handleMessage({type: 'setting-changed', key, value: 'true'}));

        expect(toggles.map(toggle => toggle.checked)).toEqual([false, false]);
    });
});

describe('bindSettingControls ignore list', () => {
    const KEY = 'settingIgnoreList';
    const markup = `<div data-setting="${KEY}">
        <input type="text" data-ignore-input>
        <button data-ignore-add>Add name</button>
        <span data-ignore-count></span>
        <p data-ignore-empty>No names yet. Add a player, a guild or an alliance above.</p>
        <div data-ignore-items></div>
    </div>`;

    function mountList(stored) {
        if (stored) localStorage.setItem(KEY, JSON.stringify(stored));
        const sync = newSync();
        const root = mount(markup);
        bind(root, sync);
        return {sync, root, input: root.querySelector('[data-ignore-input]')};
    }

    function names(root) {
        return [...root.querySelectorAll('[data-ignore-items] [data-ignore-name]')].map(el => el.textContent);
    }

    test('adding "invented guild" when "Invented Guild" exists is rejected', () => {
        const {sync, root, input} = mountList(['Invented Guild']);
        input.value = '  invented guild ';
        root.querySelector('[data-ignore-add]').click();

        expect(sync.getJSON(KEY)).toEqual(['Invented Guild']);
        expect(input.value).toBe('');
    });

    test('Enter adds the trimmed name, count and empty state follow', () => {
        const {sync, root, input} = mountList();
        expect(root.querySelector('[data-ignore-count]').textContent).toBe('0');
        expect(root.querySelector('[data-ignore-empty]').hidden).toBe(false);

        input.value = ' Nouuu ';
        input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));

        expect(sync.getJSON(KEY)).toEqual(['Nouuu']);
        expect(names(root)).toEqual(['Nouuu']);
        expect(root.querySelector('[data-ignore-count]').textContent).toBe('1');
        expect(root.querySelector('[data-ignore-empty]').hidden).toBe(true);
    });

    test('an empty name adds nothing', () => {
        const {root, input} = mountList();
        input.value = '   ';
        root.querySelector('[data-ignore-add]').click();

        expect(localStorage.getItem(KEY)).toBeNull();
    });

    test('@verified 2026-12-26: each name has a button that says what it removes, shown without hovering', () => {
        const {root} = mountList(['Alpha']);
        const button = root.querySelector('[data-ignore-items] button');
        expect(button.getAttribute('aria-label')).toBe('Remove Alpha');
        expect(button.className).not.toMatch(/opacity-0/);
    });

    test('rows render names as text, never as markup', () => {
        const {root} = mountList(['<img src=x onerror=alert(1)>']);

        expect(names(root)).toEqual(['<img src=x onerror=alert(1)>']);
        expect(root.querySelector('[data-ignore-items] img')).toBeNull();
    });

    test('remove deletes by value from the current list', async () => {
        const {sync, root} = mountList(['Alpha', 'Beta']);
        newSync().setJSON(KEY, ['Gamma', 'Alpha', 'Beta']);
        await vi.waitFor(() => expect(names(root)).toEqual(['Gamma', 'Alpha', 'Beta']));

        const alpha = [...root.querySelectorAll('[data-ignore-items] > *')].find(row => row.textContent.includes('Alpha'));
        alpha.querySelector('button').click();

        expect(sync.getJSON(KEY)).toEqual(['Gamma', 'Beta']);
    });
});

describe('ignorelist page', () => {
    test('shows the ignore list texts and binds the editor', () => {
        localStorage.setItem('settingIgnoreList', JSON.stringify(['Invented Guild']));
        const root = mountPage('ignorelist');
        bind(root, newSync());
        const text = root.textContent.replace(/\s+/g, ' ');

        expect(text).toContain('These names never set off the sound, the screen flash or the red border. You still see them in the player list.');
        expect(text).not.toContain("Manage players that won't trigger alerts or be shown on radar.");
        expect(text).not.toContain('A player name, a guild name or an alliance name all work.');
        expect(root.querySelector('h2 [data-setting-label="settingIgnoreList"]').textContent.trim()).toBe('Ignored names');
        expect(root.querySelector('[data-ignore-add]').textContent.trim()).toBe('Add name');
        expect(root.querySelector('[data-ignore-input]').placeholder).toBe('Player, guild or alliance name');
        expect(root.querySelector('[data-ignore-empty]').textContent.trim()).toBe('No names yet. Add a player, a guild or an alliance above.');
        expect(root.querySelector('[data-ignore-items]').textContent).toContain('Invented Guild');
    });
});

describe('enemies page', () => {
    function mountEnemies() {
        const sync = newSync();
        const root = mountPage('enemies');
        bind(root, sync);
        return {sync, root};
    }

    function checkedStates(root) {
        return [...root.querySelectorAll('input[type="checkbox"][data-setting]')].map(el => [el.dataset.setting, el.checked]);
    }

    test.each([['all', true], ['clear', false]])('the %s preset button writes %s to every enemy filter', (name, value) => {
        const {sync, root} = mountEnemies();

        root.querySelector(`[data-preset="${name}"]`).click();

        for (const key of ['settingEnemiesNormal', 'settingEnemiesChampion', 'settingEnemiesBoss', 'settingEnemiesMistsGriffin',
            'settingEnemiesWorldBossKeeper', 'settingEnemiesAvalonianDrones']) {
            expect(sync.getBool(key)).toBe(value);
            expect(root.querySelector(`[data-setting="${key}"]`).checked).toBe(value);
        }
        expect(sync.getBool('settingEnemiesMinHealthFilter')).toBe(false);
        expect(localStorage.getItem('settingEnemiesShowHealthBars')).toBeNull();
    });

    test('the min HP field is enabled only while its filter is on', () => {
        const {sync, root} = mountEnemies();
        const filter = root.querySelector('[data-setting="settingEnemiesMinHealthFilter"]');
        const field = root.querySelector('[data-setting="settingEnemiesMinHealth"]');
        expect(field.disabled).toBe(true);

        filter.checked = true;
        fire(filter, 'change');
        expect(field.disabled).toBe(false);

        sync.setBool('settingEnemiesMinHealthFilter', false);
        expect(field.disabled).toBe(true);
    });

    test('turning on the min HP filter changes no other control', () => {
        const {root} = mountEnemies();
        const before = checkedStates(root).filter(([key]) => key !== 'settingEnemiesMinHealthFilter');
        const filter = root.querySelector('[data-setting="settingEnemiesMinHealthFilter"]');

        filter.checked = true;
        fire(filter, 'change');

        expect(checkedStates(root).filter(([key]) => key !== 'settingEnemiesMinHealthFilter')).toEqual(before);
        expect(Object.keys(localStorage).filter(key => key !== 'settingSchemaVersion')).toEqual(['settingEnemiesMinHealthFilter']);
    });
});
