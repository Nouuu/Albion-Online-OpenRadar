import {spreadAround, spreadOverZone} from '../data/GroundRoute.js';

export function spreadFrom(ground, exit, attackers, campEntered) {
    return spreadAround(spreadOverZone(ground, exit, attackers !== null, campEntered), attackers ?? []);
}
