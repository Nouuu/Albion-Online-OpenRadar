import settingsSync from './SettingsSync.js';
import threatSound, {biteSound} from './AlertSound.js';
import {registerPage} from '../core/PageController.js';
import {SETTINGS, registryEntry} from './SettingsRegistry.js';
import {buildSettingRows} from './SettingRows.js';
import {lineCells, lineState} from './ResourcesHelper.js';

function formatReadout(entry, value) {
    if (entry.unit === '%') return `${Math.round(value * 100)}%`;
    if (entry.unit) return `${value}${entry.unit}`;
    return String(value);
}

function snap(entry, value) {
    const decimals = (String(entry.step).split('.')[1] ?? '').length;
    const stepped = entry.min + Math.round((value - entry.min) / entry.step) * entry.step;
    return Number(Math.min(entry.max, Math.max(entry.min, stepped)).toFixed(decimals));
}

function showValue(el, entry, value) {
    el.value = String(value);
}

const PREVIEWS = {threat: threatSound, bite: biteSound};

function countBoxes(root) {
    const boxes = [...root.querySelectorAll('.setting-cell input, [data-row] .checkbox')];
    return {on: boxes.filter(box => box.checked).length, total: boxes.length};
}

function showTabCount(control) {
    const panel = control.closest('[data-panel]');
    const tab = panel?.parentElement.querySelector(`[data-tab="${panel.dataset.panel}"]`);
    if (!tab) return;
    const {on, total} = countBoxes(panel);
    tab.toggleAttribute('data-off', !on);
    tab.querySelector('[data-count]').textContent = `${on}/${total}`;
}

const KINDS = {
    checkbox: {
        show(el, entry, value) {
            el.checked = value;
        },
        listen(el, entry, sync, signal) {
            el.addEventListener('change', () => sync.setBool(entry.key, el.checked), {signal});
        },
    },
    range: {
        show: showValue,
        listen(el, entry, sync, signal) {
            el.addEventListener('input', () => sync.setNumber(entry.key, snap(entry, Number(el.value))), {signal});
        },
    },
    number: {
        show: showValue,
        listen(el, entry, sync, signal) {
            el.addEventListener('change', () => {
                const typed = el.value.trim() === '' ? NaN : Number(el.value);
                if (!Number.isFinite(typed)) {
                    el.value = String(sync.get(entry.key));
                    return;
                }
                const value = snap(entry, typed);
                el.value = String(value);
                sync.setNumber(entry.key, value);
            }, {signal});
        },
    },
    select: {
        show: showValue,
        listen(el, entry, sync, signal) {
            el.addEventListener('change', () => sync.set(entry.key, el.value), {signal});
        },
    },
    matrix: {
        show(card, entry, value) {
            for (const box of card.querySelectorAll('input')) {
                const state = lineState(value, lineCells(entry.key, box.dataset));
                box.checked = state === 'all';
                box.indeterminate = state === 'some';
            }
            const {on, total} = countBoxes(card);
            card.querySelector('[data-count]').textContent = `${on}/${total}`;
        },
        listen(card, entry, sync, signal) {
            card.addEventListener('change', ({target}) => {
                const matrix = structuredClone(sync.getJSON(entry.key));
                for (const {tier, enchant} of lineCells(entry.key, target.dataset)) matrix[`e${enchant}`][tier - 1] = target.checked;
                sync.setJSON(entry.key, matrix);
            }, {signal});
        },
    },
    tabs: {
        show(list, entry, value) {
            for (const tab of list.children) {
                const on = tab.dataset.tab === value;
                tab.setAttribute('aria-selected', String(on));
                tab.tabIndex = on ? 0 : -1;
                document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
            }
        },
        listen(list, entry, sync, signal) {
            list.addEventListener('click', event => {
                const tab = event.target.closest('[data-tab]');
                if (tab) sync.set(entry.key, tab.dataset.tab);
            }, {signal});
            list.addEventListener('keydown', event => {
                if (event.altKey || event.ctrlKey || event.metaKey) return;
                const {values} = entry;
                const index = values.indexOf(sync.get(entry.key));
                const next = {ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: -1}[event.key];
                if (next === undefined) return;
                event.preventDefault();
                const value = values.at(next % values.length);
                sync.set(entry.key, value);
                list.querySelector(`[data-tab="${value}"]`).focus();
            }, {signal});
        },
    },
    list: {
        show(el, entry, value) {
            const names = Array.isArray(value) ? value : [];
            const rows = names.map(name => {
                const row = document.createElement('div');
                row.className = 'setting-item';
                const label = document.createElement('span');
                label.className = 'min-w-0 flex-1 wrap-anywhere';
                label.dataset.ignoreName = '';
                label.textContent = name;
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'btn btn-ghost btn-sm btn-square';
                remove.title = `Remove ${name}`;
                remove.setAttribute('aria-label', remove.title);
                remove.innerHTML = '<i data-lucide="x" class="size-4"></i>';
                row.append(label, remove);
                return row;
            });
            el.querySelector('[data-ignore-items]').replaceChildren(...rows);
            window.lucide?.createIcons({root: el});
            el.querySelector('[data-ignore-count]').textContent = String(names.length);
            el.querySelector('[data-ignore-empty]').hidden = names.length > 0;
        },
        listen(el, entry, sync, signal) {
            const input = el.querySelector('[data-ignore-input]');
            const current = () => {
                const value = sync.getJSON(entry.key);
                return Array.isArray(value) ? value : [];
            };
            const add = () => {
                const name = input.value.trim();
                input.value = '';
                if (!name) return;
                const list = current();
                if (list.some(item => item.trim().toLowerCase() === name.toLowerCase())) return;
                sync.setJSON(entry.key, [...list, name]);
            };
            el.addEventListener('click', event => {
                if (event.target.closest('[data-ignore-add]')) add();
                const row = event.target.closest('[data-ignore-items] > *');
                if (row && event.target.closest('button')) {
                    const name = row.querySelector('[data-ignore-name]').textContent;
                    sync.setJSON(entry.key, current().filter(item => item !== name));
                }
            }, {signal});
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter') add();
            }, {signal});
        },
    },
};

function kindOf(el, entry) {
    if (entry?.shape === 'matrix') return 'matrix';
    if (entry?.shape === 'stringList') return 'list';
    if (el.getAttribute?.('role') === 'tablist') return 'tabs';
    if (el.tagName === 'SELECT') return 'select';
    if (el.tagName === 'INPUT') return el.type;
    return null;
}

function localEntry(key) {
    const entry = registryEntry(key);
    return entry?.scope === 'backend' ? undefined : entry;
}

function render(root, sync, key) {
    const entry = localEntry(key);
    if (!entry) return;
    const value = sync.get(key);
    for (const el of root.querySelectorAll(`[data-setting="${key}"]`)) {
        const kind = KINDS[kindOf(el, entry)];
        if (!kind || (el === document.activeElement && el.type !== 'checkbox')) continue;
        kind.show(el, entry, value);
        showTabCount(el);
    }
    for (const readout of root.querySelectorAll(`[data-value-for="${key}"]`)) {
        readout.textContent = formatReadout(entry, value);
    }
    for (const dot of root.querySelectorAll(`[data-color-for="${key}"]`)) {
        dot.style.background = `rgb(${entry.colors[value]})`;
    }
    for (const dependent of root.querySelectorAll(`[data-enabled-by="${key}"]`)) {
        dependent.disabled = value !== true;
    }
}

function renderAll(root, sync) {
    const keys = [...root.querySelectorAll('[data-setting], [data-value-for], [data-enabled-by]')]
        .flatMap(({dataset}) => [dataset.setting, dataset.valueFor, dataset.enabledBy]);
    new Set(keys).forEach(key => render(root, sync, key));
}

function showStored(el, sync) {
    const entry = localEntry(el.dataset?.setting);
    const kind = KINDS[kindOf(el, entry)];
    if (entry && kind) kind.show(el, entry, sync.get(entry.key));
}

function onButton(root, sync, event) {
    const preset = event.target.closest('[data-preset]');
    if (preset && root.contains(preset)) {
        applyPreset(root, preset.dataset.preset, sync);
        return;
    }
    const preview = event.target.closest('[data-preview-sound]');
    if (preview && root.contains(preview)) {
        PREVIEWS[preview.dataset.previewSound].preview();
        return;
    }
    const button = event.target.closest('[data-nudge], [data-reset]');
    if (!button || !root.contains(button)) return;
    const entry = localEntry(button.dataset.nudge ?? button.dataset.reset);
    if (entry?.step === undefined) return;
    if (button.dataset.reset !== undefined) {
        sync.setNumber(entry.key, entry.default);
        return;
    }
    const dir = Number(button.dataset.dir);
    if (dir !== 1 && dir !== -1) return;
    sync.setNumber(entry.key, snap(entry, sync.get(entry.key) + dir * entry.step));
}

const bindings = new WeakMap();

export function bindSettingControls(root, signal, sync = settingsSync) {
    if (signal.aborted) return;
    bindings.get(root)?.abort();
    const binding = new AbortController();
    bindings.set(root, binding);
    signal.addEventListener('abort', () => binding.abort(), {once: true});
    const bound = binding.signal;

    for (const el of root.querySelectorAll('[data-setting]')) {
        const entry = localEntry(el.dataset.setting);
        if (entry) KINDS[kindOf(el, entry)]?.listen(el, entry, sync, bound);
    }
    renderAll(root, sync);

    root.addEventListener('click', event => {
        if (event.target.closest('.tooltip')) event.preventDefault();
    }, {capture: true, signal: bound});
    root.addEventListener('click', event => onButton(root, sync, event), {signal: bound});
    root.addEventListener('focusout', event => showStored(event.target, sync), {signal: bound});
    const onChange = key => render(root, sync, key);
    sync.on('*', onChange);
    bound.addEventListener('abort', () => sync.off('*', onChange), {once: true});
}

export function applyPreset(root, name, sync) {
    for (const {dataset} of root.querySelectorAll('[data-setting]')) {
        if (registryEntry(dataset.setting)?.filter) sync.setBool(dataset.setting, name === 'all');
    }
}

export function registerBoundPage(name, {init, destroy} = {}) {
    const page = document.getElementById('page-content');
    if (page) {
        buildSettingRows(page);
        renderAll(page, settingsSync);
    }
    let activation = null;
    window.onGlobalsReady(() => registerPage(name, {
        async init() {
            activation?.abort();
            activation = new AbortController();
            const {signal} = activation;
            const root = document.getElementById('page-content');
            bindSettingControls(root, signal);
            await init?.({root, signal});
        },
        async destroy() {
            activation?.abort();
            activation = null;
            await destroy?.();
        },
    }));
}

function exportableEntries() {
    return SETTINGS.filter(entry => (entry.scope === 'setting' || entry.scope === 'ui') && entry.key !== 'settingIgnoreList');
}

export function resetAllSettings(sync = settingsSync) {
    for (const entry of exportableEntries()) sync.remove(entry.key);
}

export async function buildDebugExport(sync, fetchImpl) {
    const settings = {};
    for (const entry of exportableEntries()) settings[entry.key] = sync.get(entry.key);

    let backend;
    try {
        const response = await fetchImpl('/api/settings/logging');
        if (!response.ok) throw new Error(`status ${response.status}`);
        backend = await response.json();
    } catch (error) {
        backend = {error: error?.message ?? String(error)};
    }

    return {
        settings,
        settingSchemaVersion: sync.getSchemaVersion(),
        backend,
        browser: {
            userAgent: navigator.userAgent,
            screenResolution: `${window.screen.width}x${window.screen.height}`,
            language: navigator.language,
        },
    };
}
