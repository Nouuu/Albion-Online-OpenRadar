import {REALMGATE_PICTURES} from '../constants/RadarPictures.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {zonesToCross} from '../data/ZoneRoute.js';
import settingsSync from '../utils/SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const CITY_PORTALS = 'settingRouteCityPortals';
const ON_FOOT = ['exit'];
const BY_CITY_PORTALS = ['exit', 'portal', 'journey'];
const AVOID = {red: 'settingRouteAvoidRed', black: 'settingRouteAvoidBlack'};

function sideOf(x, y) {
    if (Math.abs(x) > Math.abs(y)) {
        return x > 0 ? 'se' : 'nw';
    }
    return y > 0 ? 'ne' : 'sw';
}

function pictureOf({zone, kind, exit}) {
    if (kind === 'portal') return REALMGATE_PICTURES[zone];
    if (kind === 'journey') return 'travel_planner';
    const center = zonesDatabase.getMapAssetCenter(zone);
    return `exit_${sideOf(exit.x - center.x, exit.y - center.y)}`;
}

function signOf(step) {
    return {sign: pictureOf(step), posX: step.exit.x, posY: step.exit.y, hX: 0, hY: 0};
}

export class RouteHandler {
    constructor() {
        this.onChange = () => {};
        this.speed = 0;
        this.start('');
    }

    start(destination) {
        this.destination = destination;
        this.chosenFor = null;
        this.become('waiting');
    }

    become(state, steps = []) {
        this.state = state;
        this.steps = steps;
        this.signs = steps.slice(0, 1).map(signOf);
        this.onChange();
    }

    refresh({id: zone, loading}, position) {
        const destination = settingsSync.get(DESTINATION);
        if (destination !== this.destination) this.start(destination);
        if (!destination || loading) return;
        if (zone === destination) {
            settingsSync.set(DESTINATION, '');
            return;
        }
        this.zone = zone;
        this.position = position;
        const avoided = Object.keys(AVOID).filter(pvpType => settingsSync.getBool(AVOID[pvpType]));
        const cityPortals = settingsSync.getBool(CITY_PORTALS);
        const chosenFor = [zone, cityPortals, ...avoided].join();
        if (chosenFor === this.chosenFor) return;
        if (!zonesDatabase.zones[zone]?.links) {
            this.chosenFor = chosenFor;
            this.become('paused');
            return;
        }
        if (!position.x && !position.y) return;
        this.chosenFor = chosenFor;
        const wayBy = kinds => zonesToCross(zonesDatabase.zones, {zone, ...position}, destination, avoided, kinds);
        const steps = wayBy(cityPortals ? BY_CITY_PORTALS : ON_FOOT);
        if (steps) {
            this.become('underWay', steps);
            return;
        }
        const portalsOpenOne = !cityPortals && wayBy(BY_CITY_PORTALS);
        this.become(portalsOpenOne ? 'cityPortalsOff' : 'noWay');
    }

    Clear() {
        this.chosenFor = null;
        this.signs = [];
    }
}
