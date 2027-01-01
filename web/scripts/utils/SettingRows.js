import {CATEGORIES} from '../constants/LoggerConstants.js';
import {resourceCard, tabPicture} from './ResourcesHelper.js';
import {LEGENDS, legendHtml} from './SettingLegends.js';
import {registryEntry} from './SettingsRegistry.js';

// The name of a field or of a list is its label: a click on it goes to the control
function nameHtml({key, label, type, unit}, hidden) {
    const [tag, target] = ['bool', 'json'].includes(type) || unit ? ['span', ''] : ['label', ` for="control-${key}"`];
    return `<${tag} id="label-${key}" data-setting-label="${key}"${target}${hidden ? ' class="sr-only"' : ''}>${label}</${tag}>`;
}

function buttonHtml(attributes, icon, title) {
    return `<button type="button" ${attributes} aria-label="${title}" title="${title}" class="btn btn-ghost btn-xs btn-square"><i data-lucide="${icon}"></i></button>`;
}

function controlHtml({key, label, type, filter, options, min, max, step, unit, suffix}, attributes = '') {
    const named = `id="control-${key}" data-setting="${key}" aria-labelledby="label-${key}" ${attributes}`;
    if (type === 'bool') return `<input type="checkbox" ${named} class="${filter ? 'checkbox checkbox-primary checkbox-xs' : 'toggle toggle-primary toggle-sm'}">`;
    if (type === 'enum') return `<select ${named} class="select select-sm">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select>`;
    const bounds = `min="${min}" max="${max}" step="${step}"`;
    if (!unit) return `<input type="number" ${named} ${bounds} class="input input-sm">${suffix ? `<span>${suffix}</span>` : ''}`;
    const noun = label.toLowerCase();
    return buttonHtml(`data-nudge="${key}" data-dir="-1" ${attributes}`, 'minus', `Decrease ${noun}`)
        + `<input type="range" ${named} ${bounds} class="range range-primary range-xs">`
        + buttonHtml(`data-nudge="${key}" data-dir="1" ${attributes}`, 'plus', `Increase ${noun}`)
        + `<span data-value-for="${key}" class="setting-value"></span>`
        + buttonHtml(`data-reset="${key}" ${attributes}`, 'rotate-ccw', `Reset ${noun}`);
}

function waitingHtml(entry, switchKey) {
    const color = entry.colors ? `<i class="setting-dot" data-color-for="${entry.key}"></i>` : '';
    return nameHtml(entry, entry.type !== 'enum') + color + controlHtml(entry, `data-enabled-by="${switchKey}"`);
}

function knownEntry(key) {
    const entry = registryEntry(key);
    if (!entry) window.logger?.error(CATEGORIES.SYSTEM, 'SettingRowUnknownKey', {key});
    return entry;
}

function buildRow(row) {
    const entry = knownEntry(row.dataset.row);
    if (!entry) return;
    const {key, tooltip} = entry;
    const info = tooltip && `<span data-info="${tooltip}"></span>`;
    const lead = `${LEGENDS[key] ? `<span data-legend="${key}"></span>` : ''}<span class="setting-name">${nameHtml(entry)}${info}</span>`;
    const waiting = row.dataset.with?.split(' ').map(registryEntry) ?? [];
    const locked = entry.scope === 'backend' && row.closest('[data-is-host="false"]');
    const controls = entry.type === 'bool' ? waiting.map(each => waitingHtml(each, key)) : [controlHtml(entry)];
    const own = [...row.childNodes];
    row.innerHTML = (entry.type === 'bool' ? `<label class="setting-lead">${controlHtml(entry, locked ? 'disabled' : '')}${lead}</label>` : `<span class="setting-lead">${lead}</span>`)
        + controls.map(control => `<span class="setting-control">${control}</span>`).join('')
        + (locked ? '<span class="setting-reason">Only the PC running the radar can change this.</span>' : '');
    row.append(...own);
}

function buildSection(section) {
    const entry = knownEntry(section.dataset.section);
    if (!entry) return;
    const folds = entry.scope === 'ui';
    const inHead = section.querySelectorAll(':scope > [data-head]');
    const content = document.createElement('div');
    content.append(...section.childNodes);
    section.innerHTML = (folds ? `<input type="checkbox" data-setting="${entry.key}" aria-labelledby="label-${entry.key}">` : '')
        + `<h2><i data-lucide="${section.dataset.icon}"></i>${nameHtml(entry)}</h2>`;
    section.lastElementChild.append(...inHead);
    section.classList.add('setting-section');
    if (folds) {
        section.classList.add('collapse', 'collapse-arrow');
        section.lastElementChild.className = 'collapse-title';
        content.className = 'collapse-content';
    } else {
        section.dataset.setting = entry.key;
    }
    section.append(content);
}

function buildMatrix(card) {
    const entry = knownEntry(card.dataset.matrix);
    if (!entry) return;
    card.dataset.setting = entry.key;
    card.classList.add('setting-section');
    card.innerHTML = resourceCard(entry);
}

function buildTabs(list) {
    const entry = knownEntry(list.dataset.tabs);
    if (!entry) return;
    list.dataset.setting = entry.key;
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', entry.label);
    list.innerHTML = entry.values.map(value => `<button type="button" role="tab" id="tab-${value}" data-tab="${value}" aria-controls="panel-${value}">`
        + `<img src="/images/Resources/${tabPicture(value)}.webp" alt="">${value}<span data-count></span></button>`).join('');
    for (const panel of list.parentElement.querySelectorAll('[data-panel]')) {
        panel.id = `panel-${panel.dataset.panel}`;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', `tab-${panel.dataset.panel}`);
    }
}

function buildPresets(presets) {
    presets.setAttribute('role', 'group');
    presets.setAttribute('aria-label', 'All filters');
    presets.innerHTML = '<button type="button" data-preset="all" class="btn btn-primary btn-sm text-note">All</button>'
        + '<button type="button" data-preset="clear" class="btn btn-ghost btn-sm text-note">Clear</button>';
}

function buildInfo(info) {
    const text = info.dataset.info;
    info.classList.add('tooltip');
    info.dataset.tip = text;
    info.innerHTML = `<span tabindex="0" role="img" aria-label="${text}"><i data-lucide="info"></i></span>`;
}

function buildLegend(legend) {
    legend.setAttribute('aria-hidden', 'true');
    legend.innerHTML = legendHtml(LEGENDS[legend.dataset.legend]);
}

// Rows and cards come before the info icons and the legends, which they hold
const BUILDERS = {section: buildSection, row: buildRow, matrix: buildMatrix, tabs: buildTabs, presets: buildPresets, info: buildInfo, legend: buildLegend};

export function buildSettingRows(root) {
    let built = false;
    for (const [name, build] of Object.entries(BUILDERS)) {
        for (const el of root.querySelectorAll(`[data-${name}]:not([data-built])`)) {
            build(el);
            el.dataset.built = '';
            built = true;
        }
    }
    if (built) window.lucide?.createIcons({root});
}
