import {ZONE_COLORS} from '../constants/RadarPictures.js';
import {destinationsNamed} from '../data/ZoneRoute.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import settingsSync from './SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const MOST_PROPOSED = 6;

function nameWithTier({name, tier}) {
    return `${name} (T${tier})`;
}

function proposalHtml([id, zone]) {
    const ring = zone.pvpType === 'black' ? ' ring-1 ring-white/60' : '';
    return `<button type="button" data-destination="${id}" class="setting-item cursor-pointer text-left hover:bg-base-content/5">`
        + `<i class="setting-dot shrink-0${ring}" style="background: ${ZONE_COLORS[zone.pvpType]}"></i>`
        + `<span class="min-w-0 grow">${nameWithTier(zone)}</span>`
        + `<span class="text-note text-base-content/70 capitalize">${zone.pvpType}</span></button>`;
}

function noteOn(typed, count) {
    if (!typed) return 'Pick where you go. The radar draws the way from where you stand.';
    if (count === 0) return 'No zone or city has this name. Check the spelling.';
    return count > MOST_PROPOSED ? `${count} zones match. Type more letters to see the others.` : '';
}

export function initRoutePanel(root, signal) {
    const search = root.querySelector('[data-route-search]');
    const field = search.querySelector('input');
    const row = root.querySelector('[data-route-destination]');

    const propose = () => {
        const typed = field.value.trim();
        const zones = typed ? destinationsNamed(zonesDatabase.zones, typed) : [];
        search.querySelector('[data-route-matches]').innerHTML = zones.slice(0, MOST_PROPOSED).map(proposalHtml).join('');
        search.querySelector('.setting-note').textContent = noteOn(typed, zones.length);
    };
    const show = () => {
        const zone = zonesDatabase.getZone(settingsSync.get(DESTINATION));
        search.hidden = Boolean(zone);
        row.hidden = !zone;
        if (zone) row.querySelector('[data-route-name]').textContent = nameWithTier(zone);
    };
    const goTo = id => {
        field.value = '';
        propose();
        settingsSync.set(DESTINATION, id);
    };

    field.addEventListener('input', propose, {signal});
    search.addEventListener('click', event => {
        const proposal = event.target.closest('[data-destination]');
        if (proposal) goTo(proposal.dataset.destination);
    }, {signal});
    row.querySelector('button').addEventListener('click', () => goTo(''), {signal});
    settingsSync.on(DESTINATION, show);
    signal.addEventListener('abort', () => settingsSync.off(DESTINATION, show), {once: true});
    show();
}
