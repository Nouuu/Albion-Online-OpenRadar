import {distance} from '../data/GroundRoute.js';
import {registryEntry} from '../utils/SettingsRegistry.js';

const METERS_BETWEEN_PLACES = 1;
const METERS_OF_A_JUMP = 20;
const LONGEST_TRACE_MS = registryEntry('settingRadarTraceSeconds').max * 1000;

export class TraceHandler {
    constructor() {
        this.position = {x: 0, y: 0};
        this.Clear();
    }

    refresh(map, position) {
        this.forgetOldPlaces(performance.now());
        const isPositionKnown = position.x || position.y;
        if (map.loading || !isPositionKnown) return;
        const hasJumped = distance(this.position, position) > METERS_OF_A_JUMP;
        if (hasJumped) this.last = null;
        this.position = position;
        const player = {x: map.hX, y: -map.hY};
        if (!this.last) {
            const hasMapCaughtUp = distance(player, position) < METERS_BETWEEN_PLACES;
            if (hasMapCaughtUp) this.leave(position, 0);
            return;
        }
        const meters = distance(this.last, player);
        if (meters >= METERS_BETWEEN_PLACES) this.leave(player, meters);
    }

    leave({x, y}, meters) {
        this.metersRidden += meters;
        this.last = {x, y, at: performance.now(), meters: this.metersRidden};
        this.places.push(this.last);
    }

    forgetOldPlaces(now) {
        while (now - this.places[0]?.at > LONGEST_TRACE_MS) this.places.shift();
    }

    Clear() {
        this.places = [];
        this.last = null;
        this.metersRidden = 0;
    }
}
