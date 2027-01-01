import zonesDatabase from '../data/ZonesDatabase.js';
import {zonesToCross} from '../data/ZoneRoute.js';
import settingsSync from '../utils/SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const ON_FOOT = ['exit'];
const AVOID = {red: 'settingRouteAvoidRed', black: 'settingRouteAvoidBlack'};

function sideOf(x, y) {
    if (Math.abs(x) > Math.abs(y)) {
        return x > 0 ? 'se' : 'nw';
    }
    return y > 0 ? 'ne' : 'sw';
}

function signAt(zone, {x, y}) {
    const center = zonesDatabase.getMapAssetCenter(zone);
    return {exitSide: sideOf(x - center.x, y - center.y), posX: x, posY: y, hX: 0, hY: 0};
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
        this.signs = steps.slice(0, 1).map(({zone, exit}) => signAt(zone, exit));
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
        const chosenFor = [zone, ...avoided].join();
        if (chosenFor === this.chosenFor) return;
        if (!zonesDatabase.zones[zone]?.links) {
            this.chosenFor = chosenFor;
            this.become('paused');
            return;
        }
        if (!position.x && !position.y) return;
        this.chosenFor = chosenFor;
        const steps = zonesToCross(zonesDatabase.zones, {zone, ...position}, destination, avoided, ON_FOOT);
        if (steps) this.become('underWay', steps);
        else this.become('noWay');
    }

    Clear() {
        this.chosenFor = null;
        this.signs = [];
    }
}
