import {EXIT_PICTURES, JOURNEY_PICTURE, REALMGATE_PICTURES, SAFE_PORTAL_PICTURE} from '../constants/RadarPictures.js';
import {CATEGORIES} from '../constants/LoggerConstants.js';
import {distance, isInCamp, METERS_KEPT_FROM_AN_ATTACKER} from '../data/GroundRoute.js';
import {StillLine} from '../data/StillLine.js';
import zonesDatabase from '../data/ZonesDatabase.js';
import {zonesToCross} from '../data/ZoneRoute.js';
import settingsSync from '../utils/SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const AVOID_ENEMIES = 'settingRouteAvoidEnemies';
const CITY_PORTALS = 'settingRouteCityPortals';
const FAST_TRAVEL = 'settingRouteFastTravel';
const SAFE_PORTALS = 'settingRouteSafePortals';
const METERS_IN_SIGHT = 40;
const METERS_THE_MAP_LAGS = 10;
const SHORTCUTS = {[CITY_PORTALS]: ['portal', 'journey'], [FAST_TRAVEL]: ['paidJourney', 'emptyBagJourney'], [SAFE_PORTALS]: ['safe']};
const OPEN_NEW_WAYS = [CITY_PORTALS, FAST_TRAVEL];
const AVOID = {red: 'settingRouteAvoidRed', black: 'settingRouteAvoidBlack'};

function sideOf(x, y) {
    if (Math.abs(x) > Math.abs(y)) {
        return x > 0 ? 'se' : 'nw';
    }
    return y > 0 ? 'ne' : 'sw';
}

function pictureOf({zone, kind, exit}) {
    if (kind === 'portal') return REALMGATE_PICTURES[zone];
    if (kind === 'safe') return SAFE_PORTAL_PICTURE;
    if (kind !== 'exit') return JOURNEY_PICTURE;
    const center = zonesDatabase.getMapAssetCenter(zone);
    return EXIT_PICTURES[sideOf(exit.x - center.x, exit.y - center.y)];
}

function signOf(step) {
    return {sign: pictureOf(step), posX: step.exit.x, posY: step.exit.y, hX: 0, hY: 0};
}

export class RouteHandler {
    constructor(spreadOver) {
        this.spreadOver = spreadOver;
        this.onChange = () => {};
        this.speed = 0;
        this.forgetAttackers();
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
        this.forgetLine();
        this.onChange();
    }

    forgetAttackers() {
        this.attackers = [];
        this.onThePlayer = [];
    }

    forgetLine() {
        this.asked = null;
        this.campEntered = null;
        this.still = new StillLine();
    }

    get line() {
        return this.still.line;
    }

    get isGroundKnown() {
        return Boolean(this.still.spread);
    }

    async measureGround({zone, exit}) {
        const {bounds} = zonesDatabase.zones[zone];
        const attackers = settingsSync.getBool(AVOID_ENEMIES) ? this.attackersToAvoid() : null;
        const asked = this.spreadOver({name: zonesDatabase.getMapImageName(zone), bounds, exit, attackers, campEntered: this.campEntered});
        this.asked = asked;
        const answer = await asked;
        if (asked !== this.asked) return;
        this.asked = null;
        if (!answer) return;
        this.measuredFor = attackers;
        this.still.setSpread(answer.spread);
        this.signs[0].endsTheLine = true;
        window.logger?.info(CATEGORIES.MAP, 'RouteGroundMeasured', {zone, ms: Math.round(answer.ms)});
    }

    watchAttackers(inSight) {
        if (this.state !== 'underWay') return;
        const places = inSight.map(({id, posX: x, posY: y, aggro}) => {
            const known = this.attackers.find(attacker => attacker.id === id);
            const keepsItsPlace = known && distance(known, {x, y}) <= METERS_KEPT_FROM_AN_ATTACKER;
            return keepsItsPlace ? known : {id, x, y, aggro};
        });
        const outOfSight = this.attackers.filter(({id}) => !inSight.some(mob => mob.id === id));
        const remembered = outOfSight.filter(place => distance(place, this.position) >= METERS_IN_SIGHT);
        this.attackers = [...remembered, ...places];
        this.onThePlayer = inSight.filter(mob => this.isOnThePlayer(mob)).map(({id}) => id);
        const goesAroundThem = this.isGroundKnown && this.measuredFor;
        if (goesAroundThem && !this.asked && this.haveAttackersChanged()) this.measureGround(this.steps[0]);
    }

    isOnThePlayer({id, posX, posY, aggro}) {
        const reach = this.onThePlayer.includes(id) ? aggro + METERS_KEPT_FROM_AN_ATTACKER : aggro;
        return distance({x: posX, y: posY}, this.position) < reach;
    }

    attackersToAvoid() {
        return this.attackers.filter(({id}) => !this.onThePlayer.includes(id));
    }

    haveAttackersChanged() {
        const attackers = this.attackersToAvoid();
        return attackers.length !== this.measuredFor.length || attackers.some(attacker => !this.measuredFor.includes(attacker));
    }

    refresh(map, position) {
        this.chooseZones(map, position);
        const player = {x: map.hX, y: -map.hY};
        const mapStillSlides = distance(player, position) > METERS_THE_MAP_LAGS;
        if (!this.isGroundKnown || mapStillSlides) return;
        if (this.measuredFor) this.watchCamp(player);
        this.still.follow(player, this.speed, performance.now());
    }

    watchCamp(player) {
        const wasInCamp = this.campEntered !== null;
        if (isInCamp(this.still.spread, player, wasInCamp) === wasInCamp) return;
        this.campEntered = wasInCamp ? null : player;
        this.measureGround(this.steps[0]);
    }

    chooseZones({id: zone, loading}, position) {
        const destination = settingsSync.get(DESTINATION);
        if (destination !== this.destination) this.start(destination);
        if (!destination) return;
        const mustWait = loading && zone !== -1;
        const saysZoneUnknown = this.state === 'paused' && this.zone === -1;
        if (mustWait && saysZoneUnknown) this.become('waiting');
        if (mustWait) return;
        if (zone === destination) {
            settingsSync.set(DESTINATION, '');
            return;
        }
        this.zone = zone;
        this.position = position;
        const avoided = Object.keys(AVOID).filter(pvpType => settingsSync.getBool(AVOID[pvpType]));
        const turnedOn = Object.keys(SHORTCUTS).filter(shortcut => settingsSync.getBool(shortcut));
        const chosenFor = [zone, settingsSync.getBool(AVOID_ENEMIES), ...turnedOn, ...avoided].join();
        if (chosenFor === this.chosenFor) return;
        if (!zonesDatabase.zones[zone]?.links) {
            this.chosenFor = chosenFor;
            this.become('paused');
            return;
        }
        if (!position.x && !position.y) return;
        this.chosenFor = chosenFor;
        const wayWith = shortcuts => {
            const kinds = ['exit', ...shortcuts.flatMap(shortcut => SHORTCUTS[shortcut])];
            return zonesToCross(zonesDatabase.zones, {zone, ...position}, destination, avoided, kinds);
        };
        const steps = wayWith(turnedOn);
        if (steps) {
            this.become('underWay', steps);
            this.measureGround(steps[0]);
            return;
        }
        const turnedOff = OPEN_NEW_WAYS.filter(shortcut => !turnedOn.includes(shortcut));
        const oneThenAll = [...turnedOff.map(shortcut => [shortcut]), turnedOff];
        this.switchesToTurnOn = oneThenAll.find(shortcuts => wayWith([...turnedOn, ...shortcuts])) ?? [];
        this.become('noWay');
    }

    Clear() {
        this.chosenFor = null;
        this.signs = [];
        this.forgetAttackers();
        this.forgetLine();
    }
}
