const FIRST_TIER = {
    Static: {Fiber: 2, Hide: 1, Wood: 1, Ore: 2, Rock: 1},
    Living: {Fiber: 3, Hide: 1, Wood: 3, Ore: 3, Rock: 3},
};

// Resource settings by key, each with the tiers and enchantments the game can match: no enchantment under T4, no E4 rock
export const RESOURCE_CELLS = Object.fromEntries(Object.entries(FIRST_TIER).flatMap(([kind, families]) => Object.entries(families)
    .map(([family, first]) => [`settingResources${kind}${family}`, [1, 2, 3, 4, 5, 6, 7, 8].filter(tier => tier >= first)
        .flatMap(tier => (tier < 4 ? [0] : family === 'Rock' ? [0, 1, 2, 3] : [0, 1, 2, 3, 4]).map(enchant => ({tier, enchant})))])));

export function lineState(matrix, cells) {
    const on = cells.filter(({tier, enchant}) => matrix[`e${enchant}`]?.[tier - 1]).length;
    return on === 0 ? 'none' : on === cells.length ? 'all' : 'some';
}

// The cells of a box: one with its tier and enchantment, a line with one of them, the whole card with none
export function lineCells(key, {tier, enchant}) {
    return RESOURCE_CELLS[key].filter(cell => (!tier || cell.tier === Number(tier)) && (!enchant || cell.enchant === Number(enchant)));
}

export const imageName = family => (family === 'Wood' ? 'log' : family.toLowerCase());

export const tabPicture = tab => (tab === 'Fishing' ? 'fish_4' : `${imageName(tab)}_4_0`);

function lineBox(axis, value, column) {
    const name = `${axis === 'tier' ? 'T' : 'E'}${value}`;
    return `<label class="setting-line${axis === 'tier' ? ' flex-col' : ''}" style="grid-column: ${column}"><span>${name}</span>`
        + `<input type="checkbox" data-${axis}="${value}" aria-label="All ${name}" class="checkbox checkbox-primary checkbox-xs"></label>`;
}

function note(legend, name, info) {
    return `<span class="setting-name"><span data-legend="${legend}"></span>${name}<span data-info="${info}"></span></span>`;
}

function notesOf(kind, family) {
    const rich = name => note(`rich${family}`, name, 'It has a golden halo, and shows when its tier and enchantment are ticked above.');
    if (kind === 'Static') return rich('Rich deposit') + note(`area${family}`, 'Resource area', 'A fixed area of the zone for this resource. It shows as soon as one picture above is on.');
    return family === 'Hide' ? rich('Rich animal') : '';
}

export function resourceCard({key, label, tooltip}) {
    const [, kind, family] = key.match(/(Static|Living)(\w+)$/);
    const cells = RESOURCE_CELLS[key];
    const tiers = [...new Set(cells.map(({tier}) => tier))];
    const column = tier => tiers.indexOf(tier) + 2;
    const rows = [...new Set(cells.map(({enchant}) => enchant))].map(enchant =>
        lineBox('enchant', enchant, 1) + cells.filter(cell => cell.enchant === enchant).map(({tier}) =>
            `<label class="setting-cell" title="T${tier} E${enchant}" style="grid-column: ${column(tier)}"><input type="checkbox" data-tier="${tier}" data-enchant="${enchant}" aria-label="T${tier} E${enchant}">`
            + `<img src="/images/Resources/${imageName(family)}_${tier}_${enchant}.webp" alt="" loading="lazy"></label>`).join(''));
    const notes = notesOf(kind, family);
    return `<h2><label><input type="checkbox" aria-label="All ${kind} ${family}" class="checkbox checkbox-primary checkbox-sm">`
        + `<span id="label-${key}" data-setting-label="${key}">${label}</span></label><span data-info="${tooltip}"></span><span data-count></span></h2>`
        + `<div class="setting-cells">${tiers.map(tier => lineBox('tier', tier, column(tier))).join('')}${rows.join('')}</div>`
        + (notes && `<p class="setting-note">${notes}</p>`);
}
