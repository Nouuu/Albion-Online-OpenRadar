import {PVP_COLORS} from '../constants/RadarPictures.js';
import {destinationsNamed, distanceLeft} from '../data/ZoneRoute.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {registryEntry} from './SettingsRegistry.js';
import settingsSync from './SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const MOST_PROPOSED = 6;
const FIGURES_INTERVAL_MS = 1500;
const PAID = ['paidJourney', 'emptyBagJourney', 'safe'];
const PAID_TAG = '<span class="setting-tag"><i data-lucide="coins"></i>Paid</span>';
const NOT_COUNTED = {red: 'Red zones', black: 'Black zones'};
const ARRIVAL_AT_RANDOM = {pvpType: 'black'};

function nameWithTier({name, tier}) {
    return `${name} (T${tier})`;
}

function dotHtml(pvpType) {
    const ring = pvpType === 'black' ? ' ring-1 ring-white/60' : '';
    return `<i class="setting-dot shrink-0${ring}" style="background: ${PVP_COLORS[pvpType]}"></i>`;
}

function zoneHtml(zone, nameClass = '') {
    return `${dotHtml(zone.pvpType)}<span class="min-w-0 grow ${nameClass}">${nameWithTier(zone)}</span>`
        + `<span class="text-note text-base-content/70 capitalize">${zone.pvpType}</span>`;
}

function proposalHtml([id, zone]) {
    return `<button type="button" data-destination="${id}" class="setting-item cursor-pointer text-left hover:bg-base-content/5">${zoneHtml(zone)}</button>`;
}

const NOTES = {
    portal: name => `City portal to ${name}`,
    journey: name => `Travel Planner to ${name}`,
    paidJourney: name => `Travel Planner to ${name} ${PAID_TAG}`,
    emptyBagJourney: name => `Travel Planner to ${name}, empty bag ${PAID_TAG}`,
    safe: () => `S.A.F.E. portal ${PAID_TAG}`,
};

function noteHtml(kind, next) {
    const note = NOTES[kind]?.(zonesDatabase.getZone(next.zone).name);
    return note ? `<span class="setting-reason flex flex-wrap items-center gap-s5">${note}</span>` : '';
}

function stepHtml({zone, kind}, index, steps) {
    const here = index === 0;
    return `<li class="setting-item"><span class="w-5 text-right font-mono text-note tabular-nums ${here ? 'text-primary' : 'text-base-content/70'}">${index + 1}</span>`
        + `${zoneHtml(zonesDatabase.getZone(zone), here ? 'font-medium text-primary' : '')}${noteHtml(kind, steps[index + 1])}</li>`;
}

function arrivalAtRandomHtml() {
    const {pvpType} = ARRIVAL_AT_RANDOM;
    return '<li class="setting-item"><span class="w-5 text-base-content/70"><i data-lucide="shuffle" class="size-4"></i></span>'
        + `${dotHtml(pvpType)}<span class="min-w-0 grow">Arrival at random</span><span class="text-note text-base-content/70 capitalize">${pvpType}</span>`
        + '<span class="setting-reason">The Route starts again from there</span></li>';
}

function endsAtRandom(steps) {
    return steps.at(-2)?.kind === 'safe';
}

function stepsHtml(steps) {
    const rows = steps.map(stepHtml);
    if (endsAtRandom(steps)) rows.splice(-1, 1, arrivalAtRandomHtml());
    return rows.join('');
}

function noteOn(typed, count) {
    if (!typed) return 'Pick where you go. The radar draws the way from where you stand.';
    if (count === 0) return 'No zone or city has this name. Check the spelling.';
    return count > MOST_PROPOSED ? `${count} zones match. Type more letters to see the others.` : '';
}

function lengthOf(meters) {
    return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1)} km`;
}

function isPaid(steps) {
    return steps.some(({kind}) => PAID.includes(kind));
}

function zonesTag(zonesAhead, pvpType, isCounted) {
    const count = zonesAhead.filter(zone => zone.pvpType === pvpType).length;
    if (count === 0) return '';
    const counted = `${count} ${pvpType} ${count === 1 ? 'zone' : 'zones'}`;
    return `<span class="setting-tag">${dotHtml(pvpType)}${isCounted ? counted : NOT_COUNTED[pvpType]}</span>`;
}

function warningsHtml(steps) {
    const isCounted = !endsAtRandom(steps);
    const zonesAhead = steps.slice(1).map(({zone}) => zonesDatabase.getZone(zone));
    if (!isCounted) zonesAhead.splice(-1, 1, ARRIVAL_AT_RANDOM);
    return (isPaid(steps) ? PAID_TAG : '') + zonesTag(zonesAhead, 'red', isCounted) + zonesTag(zonesAhead, 'black', isCounted);
}

function figuresOf({steps, position, speed, line}) {
    const zonesLeft = steps.length - 1;
    const meters = Math.round(distanceLeft(steps, position, line?.meters));
    const figures = endsAtRandom(steps) ? [`${lengthOf(meters)} to the S.A.F.E. portal`] : [
        `${zonesLeft} ${zonesLeft === 1 ? 'zone' : 'zones'} left`,
        isPaid(steps) ? `${lengthOf(meters)} on foot` : lengthOf(meters),
    ];
    if (speed) figures.push(`${Math.max(1, Math.round(meters / speed / 60))}\u00A0min`);
    return figures.join(', ');
}

function placeOfPause(zone) {
    const type = zonesDatabase.getZone(zone)?.type ?? '';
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
    paused: ({zone}) => zone === -1 ? 'Paused in an unknown zone, open its map in game' : `Paused ${placeOfPause(zone)}, goes on when you leave`,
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
        root.querySelector('[data-route-zones]').innerHTML = stepsHtml(route.steps);
        root.querySelector('[data-route-warnings]').innerHTML = warningsHtml(route.steps);
        window.lucide?.createIcons({root});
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
