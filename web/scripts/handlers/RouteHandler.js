import zonesDatabase from '../data/ZonesDatabase.js';
import {zonesToCross} from '../data/ZoneRoute.js';
import settingsSync from '../utils/SettingsSync.js';

const DESTINATION = 'settingRouteDestination';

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
        this.Clear();
    }

    refresh({id: zone, loading}, {x, y}) {
        if (loading) return;
        if (!x && !y) return;
        const destination = settingsSync.get(DESTINATION);
        if (zone === this.zone && destination === this.destination) return;
        this.zone = zone;
        this.destination = destination;
        this.signs = [];
        if (!destination) return;
        if (zone === destination) {
            settingsSync.set(DESTINATION, '');
            return;
        }
        const steps = zonesToCross(zonesDatabase.zones, {zone, x, y}, destination);
        if (steps) this.signs = [signAt(zone, steps[0].exit)];
    }

    Clear() {
        this.zone = null;
        this.signs = [];
    }
}
