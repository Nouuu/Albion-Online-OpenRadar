import settingsSync from './SettingsSync.js';
import {registerPage, reinitCurrentPage} from '../core/PageController.js';
import {SETTINGS, registryEntry} from './SettingsRegistry.js';
import {buildSettingRows} from './SettingRows.js';
import {generateResourceGrid, renderedEnchants, tierState} from './ResourcesHelper.js';

const GLYPHS = {all: '✓', some: '◐', none: '☐'};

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

function writeNumber(sync, entry, value) {
    if (entry.type === 'int') sync.setNumber(entry.key, value);
    else sync.setFloat(entry.key, value);
}

function showValue(el, entry, value) {
    el.value = String(value);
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
            el.addEventListener('input', () => writeNumber(sync, entry, snap(entry, Number(el.value))), {signal});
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
                writeNumber(sync, entry, value);
            }, {signal});
        },
    },
    select: {
        show(el, entry, value) {
            if (!el.options.length) {
                const choices = entry.options?.map(({file, label}) => [file, label]) ?? entry.values.map(v => [v, v]);
                for (const [optionValue, label] of choices) {
                    const option = document.createElement('option');
                    option.value = String(optionValue);
                    option.textContent = String(label);
                    el.append(option);
                }
            }
            el.value = String(value);
        },
        listen(el, entry, sync, signal) {
            el.addEventListener('change', () => sync.set(entry.key, el.value), {signal});
        },
    },
    matrix: {
        show(el, entry, value) {
            if (!el.querySelector('[data-enchant]')) el.innerHTML = generateResourceGrid(entry);
            for (const cell of el.querySelectorAll('[data-enchant]')) {
                cell.checked = value[cell.dataset.enchant][Number(cell.dataset.tier)];
            }
            for (const button of el.querySelectorAll('[data-tier-toggle]')) {
                const tier = Number(button.dataset.tierToggle);
                const state = tierState(value, tier);
                button.textContent = `${GLYPHS[state]}T${tier + 1}`;
                button.classList.toggle('opacity-50', state === 'none');
            }
        },
        listen(el, entry, sync, signal) {
            el.addEventListener('change', event => {
                const cell = event.target.closest('[data-enchant]');
                if (!cell) return;
                const next = structuredClone(sync.getJSON(entry.key));
                next[cell.dataset.enchant][Number(cell.dataset.tier)] = cell.checked;
                sync.setJSON(entry.key, next);
            }, {signal});
            el.addEventListener('click', event => {
                const button = event.target.closest('[data-tier-toggle]');
                if (!button) return;
                const tier = Number(button.dataset.tierToggle);
                const matrix = structuredClone(sync.getJSON(entry.key));
                const turnOn = tierState(matrix, tier) !== 'all';
                for (const enchant of renderedEnchants(tier)) matrix[enchant][tier] = turnOn;
                sync.setJSON(entry.key, matrix);
            }, {signal});
        },
    },
    list: {
        show(el, entry, value) {
            const names = Array.isArray(value) ? value : [];
            const rows = names.map(name => {
                const row = document.createElement('div');
                row.className = 'flex items-center justify-between p-3 bg-base-300 rounded-lg group';
                const label = document.createElement('span');
                label.className = 'text-base-content font-medium';
                label.dataset.ignoreName = '';
                label.textContent = name;
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'btn btn-ghost btn-xs text-error opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity';
                remove.textContent = 'Remove';
                row.append(label, remove);
                return row;
            });
            el.querySelector('[data-ignore-items]').replaceChildren(...rows);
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
    }
    for (const readout of root.querySelectorAll(`[data-value-for="${key}"]`)) {
        readout.textContent = formatReadout(entry, value);
    }
    for (const dependent of root.querySelectorAll(`[data-enabled-by="${key}"]`)) {
        dependent.disabled = value !== true;
    }
}

function showStored(el, sync) {
    const entry = localEntry(el.dataset?.setting);
    const kind = KINDS[kindOf(el, entry)];
    if (entry && kind) kind.show(el, entry, sync.get(entry.key));
}

function onButton(root, sync, event) {
    const preset = event.target.closest('[data-preset]');
    if (preset && root.contains(preset)) {
        applyPreset(preset.closest('[data-presets]').dataset.presets, preset.dataset.preset, sync);
        return;
    }
    const button = event.target.closest('[data-nudge], [data-reset]');
    if (!button || !root.contains(button)) return;
    const entry = localEntry(button.dataset.nudge ?? button.dataset.reset);
    if (entry?.step === undefined) return;
    if (button.dataset.reset !== undefined) {
        writeNumber(sync, entry, entry.default);
        return;
    }
    const dir = Number(button.dataset.dir);
    if (dir !== 1 && dir !== -1) return;
    writeNumber(sync, entry, snap(entry, sync.get(entry.key) + dir * entry.step));
}

const bindings = new WeakMap();

export function bindSettingControls(root, signal, sync = settingsSync) {
    if (signal.aborted) return;
    bindings.get(root)?.abort();
    const binding = new AbortController();
    bindings.set(root, binding);
    signal.addEventListener('abort', () => binding.abort(), {once: true});
    const bound = binding.signal;

    const keys = new Set();
    for (const el of root.querySelectorAll('[data-setting]')) {
        const entry = localEntry(el.dataset.setting);
        const kind = KINDS[kindOf(el, entry)];
        if (!entry || !kind) continue;
        kind.listen(el, entry, sync, bound);
        keys.add(entry.key);
    }
    for (const readout of root.querySelectorAll('[data-value-for]')) keys.add(readout.dataset.valueFor);
    for (const dependent of root.querySelectorAll('[data-enabled-by]')) keys.add(dependent.dataset.enabledBy);
    keys.forEach(key => render(root, sync, key));

    root.addEventListener('click', event => {
        if (event.target.closest('.tooltip')) event.preventDefault();
    }, {capture: true, signal: bound});
    root.addEventListener('click', event => onButton(root, sync, event), {signal: bound});
    root.addEventListener('focusout', event => showStored(event.target, sync), {signal: bound});
    const onChange = key => render(root, sync, key);
    sync.on('*', onChange);
    bound.addEventListener('abort', () => sync.off('*', onChange), {once: true});
}

const PRESETS = {all: true, clear: false};

export function applyPreset(page, name, sync = settingsSync) {
    if (!Object.hasOwn(PRESETS, name)) return;
    for (const entry of SETTINGS) {
        if (entry.filter && entry.page === page) sync.setBool(entry.key, PRESETS[name]);
    }
}

const registeredPages = new Set();

export function registerBoundPage(name, {init, destroy} = {}) {
    const page = document.getElementById('page-content');
    if (page) buildSettingRows(page);
    if (!registeredPages.has(name)) {
        registeredPages.add(name);
        let activation = null;
        registerPage(name, {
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
        });
    }
    window.onGlobalsReady(() => reinitCurrentPage());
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
