import {CATEGORIES} from '../constants/LoggerConstants.js';
import {LEGENDS, legendHtml} from './SettingLegends.js';
import {registryEntry} from './SettingsRegistry.js';

function tipHtml(tip, key) {
    if (!tip) return '';
    return `<div class="tooltip" ${key ? `data-setting-tip="${key}"` : 'data-note-tip'} data-tip="${tip}">
        <span tabindex="0" role="img" aria-label="${tip}"><i data-lucide="info"></i></span></div>`;
}

function nameHtml({key, label}, extra = 'setting-name') {
    return `<span id="label-${key}" data-setting-label="${key}" class="${extra}">${label}</span>`;
}

function buttonHtml(attributes, icon, title) {
    return `<button type="button" ${attributes} aria-label="${title}" title="${title}" class="btn btn-ghost btn-xs btn-square"><i data-lucide="${icon}"></i></button>`;
}

function controlHtml(entry, attributes = '') {
    const {key, label, min, max, step} = entry;
    const named = `data-setting="${key}" aria-labelledby="label-${key}" ${attributes}`;
    if (entry.type === 'bool') {
        return `<input type="checkbox" ${named} class="${entry.filter ? 'checkbox checkbox-primary checkbox-xs' : 'toggle toggle-primary toggle-sm'}">`;
    }
    if (entry.type === 'enum') return `<select ${named} class="select select-sm"></select>`;
    if (!entry.unit) {
        return `<input type="number" ${named} min="${min}" max="${max}" step="${step}" class="input input-sm">${entry.suffix ? `<span>${entry.suffix}</span>` : ''}`;
    }
    const noun = label.toLowerCase();
    return buttonHtml(`data-nudge="${key}" data-dir="-1"`, 'minus', `Decrease ${noun}`)
        + `<input type="range" ${named} min="${min}" max="${max}" step="${step}" class="range range-primary range-xs">`
        + buttonHtml(`data-nudge="${key}" data-dir="1"`, 'plus', `Increase ${noun}`)
        + `<span data-value-for="${key}" class="setting-value"></span>`
        + buttonHtml(`data-reset="${key}"`, 'rotate-ccw', `Reset ${noun}`);
}

function rowHtml(entry, gated) {
    const legend = LEGENDS[entry.key] ? legendHtml(LEGENDS[entry.key]) : '';
    const tip = tipHtml(entry.tooltip, entry.key);
    if (entry.type !== 'bool') return `<div class="setting-row">${nameHtml(entry)}${tip}${controlHtml(entry)}</div>`;
    const parts = controlHtml(entry) + legend + nameHtml(entry) + tip;
    if (!gated) return `<label class="setting-row">${parts}</label>`;
    return `<div class="setting-row"><label class="setting-switch">${parts}</label>${nameHtml(gated, 'sr-only')}${
        controlHtml(gated, `data-enabled-by="${entry.key}"`)}</div>`;
}

function buildRow(row) {
    const entry = registryEntry(row.dataset.row);
    if (!entry) {
        window.logger?.error(CATEGORIES.SYSTEM, 'SettingRowUnknownKey', {key: row.dataset.row});
        return;
    }
    const own = [...row.children];
    row.innerHTML = rowHtml(entry, registryEntry(row.dataset.with));
    row.firstElementChild.append(...own);
}

function buildSection(section) {
    const {section: key, sectionTitle, icon, tag, tagTip} = section.dataset;
    const content = document.createElement('div');
    content.append(...section.childNodes);
    const name = key ? nameHtml(registryEntry(key), '') : sectionTitle;
    const head = `<h2><i data-lucide="${icon}"></i>${name}${tag ? `<span class="setting-tag">${tag}</span>` : ''}${tipHtml(tagTip)}</h2>`;
    section.innerHTML = key ? `<input type="checkbox" data-setting="${key}" aria-labelledby="label-${key}">${head}` : head;
    section.classList.add('setting-section');
    if (key) {
        section.classList.add('collapse', 'collapse-arrow');
        section.querySelector('h2').classList.add('collapse-title');
        content.className = 'collapse-content';
    }
    section.append(content);
}

function buildPresets(presets) {
    presets.innerHTML = '<button type="button" data-preset="all" class="btn btn-primary btn-sm">All</button>'
        + '<button type="button" data-preset="clear" class="btn btn-ghost btn-sm">Clear</button>';
}

const BUILDERS = [['[data-section], [data-section-title]', buildSection], ['[data-row]', buildRow], ['[data-presets]', buildPresets]];

export function buildSettingRows(root) {
    let built = 0;
    for (const [selector, build] of BUILDERS) {
        for (const el of root.querySelectorAll(selector)) {
            if ('built' in el.dataset) continue;
            build(el);
            el.dataset.built = '';
            built++;
        }
    }
    if (built) window.lucide?.createIcons();
}
