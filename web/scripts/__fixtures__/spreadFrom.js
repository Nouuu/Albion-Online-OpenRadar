import {spreadAround, spreadOverZone} from '../data/GroundRoute.js';

export function spreadFrom(ground, exit, attackers) {
    return spreadAround(spreadOverZone(ground, exit, attackers !== null), attackers ?? []);
}
