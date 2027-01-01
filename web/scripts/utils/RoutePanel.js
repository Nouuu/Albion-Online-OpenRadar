import {PVP_COLORS} from '../constants/RadarPictures.js';
import {destinationsNamed, distanceLeft} from '../data/ZoneRoute.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {registryEntry} from './SettingsRegistry.js';
import settingsSync from './SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const MOST_PROPOSED = 6;
const FIGURES_INTERVAL_MS = 1500;
const PAID = ['paidJourney', 'emptyBagJourney'];

function nameWithTier({name, tier}) {
    return `${name} (T${tier})`;
}

function zoneHtml(zone, nameClass = '') {
    const ring = zone.pvpType === 'black' ? ' ring-1 ring-white/60' : '';
    return `<i class="setting-dot shrink-0${ring}" style="background: ${PVP_COLORS[zone.pvpType]}"></i>`
        + `<span class="min-w-0 grow ${nameClass}">${nameWithTier(zone)}</span>`
        + `<span class="text-note text-base-content/70 capitalize">${zone.pvpType}</span>`;
}

function proposalHtml([id, zone]) {
    return `<button type="button" data-destination="${id}" class="setting-item cursor-pointer text-left hover:bg-base-content/5">${zoneHtml(zone)}</button>`;
}

const NOTES = {
    portal: name => `City portal to ${name}`,
    journey: name => `Travel Planner to ${name}`,
    paidJourney: name => `Travel Planner to ${name}, paid`,
    emptyBagJourney: name => `Travel Planner to ${name}, paid, empty bag`,
};

function noteHtml(kind, next) {
    const note = NOTES[kind]?.(zonesDatabase.getZone(next.zone).name);
    return note ? `<span class="setting-reason">${note}</span>` : '';
}

function stepHtml({zone, kind}, index, steps) {
    const here = index === 0;
    return `<li class="setting-item"><span class="w-5 text-right font-mono text-note tabular-nums ${here ? 'text-primary' : 'text-base-content/70'}">${index + 1}</span>`
        + `${zoneHtml(zonesDatabase.getZone(zone), here ? 'font-medium text-primary' : '')}${noteHtml(kind, steps[index + 1])}</li>`;
}

function noteOn(typed, count) {
    if (!typed) return 'Pick where you go. The radar draws the way from where you stand.';
    if (count === 0) return 'No zone or city has this name. Check the spelling.';
    return count > MOST_PROPOSED ? `${count} zones match. Type more letters to see the others.` : '';
}

function lengthOf(meters) {
    return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1)} km`;
}

function figuresOf({steps, position, speed, line}) {
    const zonesLeft = steps.length - 1;
    const meters = Math.round(distanceLeft(steps, position, line?.meters));
    const paid = steps.some(({kind}) => PAID.includes(kind));
    const figures = [
        `${zonesLeft} ${zonesLeft === 1 ? 'zone' : 'zones'} left`,
        paid ? `${lengthOf(meters)} on foot` : lengthOf(meters),
    ];
    if (speed) figures.push(`${Math.max(1, Math.round(meters / speed / 60))}\u00A0min`);
    return figures.join(', ');
}

function placeOfPause(zone) {
    const type = zonesDatabase.getZone(zone)?.type ?? '';
    if (zone === -1) return 'in an unknown zone';
    if (zone.startsWith('@MISTS')) return 'in the Mists';
    if (zone.startsWith('@RANDOMDUNGEON@') || type.startsWith('DUNGEON_')) return 'in a dungeon';
    if (type.startsWith('TUNNEL_')) return 'on the Roads of Avalon';
    return 'here';
}

function noWayFrom({switchesToTurnOn}) {
    if (switchesToTurnOn.length === 0) return 'No way there from where you are';
    return `No way there, turn on ${switchesToTurnOn.map(key => registryEntry(key).label).join(' and ')}`;
}

const FACTS = {
    waiting: () => 'Waiting for your next step',
    underWay: figuresOf,
    paused: ({zone}) => `Paused ${placeOfPause(zone)}, goes on when you leave`,
    noWay: noWayFrom,
};

export function initRoutePanel(root, route, signal) {
    const title = root.querySelector('[data-setting-label="settingUiRouteOpen"]');
    const destination = root.querySelector('[data-route-destination]');
    const facts = destination.querySelector('[data-route-facts]');
    const stop = root.querySelector('[data-route-stop]');
    const search = root.querySelector('[data-route-search]');
    const field = search.querySelector('input');

    const propose = () => {
        const typed = field.value.trim();
        const zones = typed ? destinationsNamed(zonesDatabase.zones, typed) : [];
        search.querySelector('[data-route-matches]').innerHTML = zones.slice(0, MOST_PROPOSED).map(proposalHtml).join('');
        search.querySelector('.setting-note').textContent = noteOn(typed, zones.length);
    };
    const showFacts = () => {
        facts.textContent = FACTS[route.state](route);
        facts.dataset.state = route.state;
    };
    const show = () => {
        const zone = zonesDatabase.getZone(settingsSync.get(DESTINATION));
        title.hidden = Boolean(zone);
        search.hidden = Boolean(zone);
        destination.hidden = !zone;
        stop.hidden = !zone;
        if (zone) destination.querySelector('[data-route-name]').textContent = `Route to ${nameWithTier(zone)}`;
        root.querySelector('[data-route-zones]').innerHTML = route.steps.map(stepHtml).join('');
        showFacts();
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
    stop.addEventListener('click', () => goTo(''), {signal});
    route.onChange = show;
    const clock = setInterval(showFacts, FIGURES_INTERVAL_MS);
    signal.addEventListener('abort', () => clearInterval(clock), {once: true});
    show();
}
