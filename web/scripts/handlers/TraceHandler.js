import {distance} from '../data/GroundRoute.js';

const METERS_BETWEEN_DOTS = 4;
const METERS_OF_A_BROKEN_TRACE = 20;
export const TRACE_MS = 30_000;

export class TraceHandler {
    constructor() {
        this.Clear();
    }

    follow({x, y}, now) {
        const last = this.dots.at(-1);
        const meters = last ? distance(last, {x, y}) : Infinity;
        if (meters > METERS_OF_A_BROKEN_TRACE) this.dots = [];
        if (meters >= METERS_BETWEEN_DOTS) this.dots.push({x, y, at: now});
        this.dots = this.dots.filter(({at}) => now - at <= TRACE_MS);
    }

    Clear() {
        this.dots = [];
    }
}
