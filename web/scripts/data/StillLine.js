import {lineAlong, lineFrom, metersNearEnemies} from './GroundRoute.js';

const SECONDS_TO_JOIN = 2;
const LEAST_METERS_TO_JOIN = 12;
const MOST_METERS_TO_JOIN = 25;
const METERS_TOO_FAR = 10;
const METERS_SAVED_BY_A_BETTER_WAY = 12;
const METERS_NEAR_ENEMIES_WORTH_A_NEW_WAY = 1;
const MS_BETWEEN_TWO_LOOKS = 1000;
const PASSAGE_MS = 300;

export class StillLine {
    constructor() {
        this.way = null;
        this.wayBefore = null;
        this.line = null;
        this.lineBefore = null;
        this.laidAt = -Infinity;
    }

    setSpread(spread) {
        this.spread = spread;
        this.lookedAt = -Infinity;
    }

    follow(player, speed, now) {
        const metersToJoin = Math.min(MOST_METERS_TO_JOIN, Math.max(LEAST_METERS_TO_JOIN, speed * SECONDS_TO_JOIN));
        const along = way => way && lineAlong(this.spread, way, player, metersToJoin);
        this.line = along(this.way);
        if (!this.line || this.needsNewWay(player, now)) {
            this.wayBefore = this.way;
            this.way = {points: lineFrom(this.spread, player).points, passed: 0};
            this.laidAt = now;
            this.line = along(this.way);
        }
        this.way.passed = this.line.passed;
        if (this.shownAt(now) === 1) this.wayBefore = null;
        this.lineBefore = along(this.wayBefore);
    }

    needsNewWay(player, now) {
        if (this.line.gap > METERS_TOO_FAR || this.line.meetsWall) return true;
        if (now - this.lookedAt < MS_BETWEEN_TWO_LOOKS) return false;
        this.lookedAt = now;
        const other = lineFrom(this.spread, player);
        const still = this.line.points.slice(this.line.joinAt);
        const metersAvoided = metersNearEnemies(this.spread, still) - metersNearEnemies(this.spread, other.points);
        return metersAvoided > METERS_NEAR_ENEMIES_WORTH_A_NEW_WAY || this.line.meters - other.meters > METERS_SAVED_BY_A_BETTER_WAY;
    }

    shownAt(now) {
        return Math.min(1, (now - this.laidAt) / PASSAGE_MS);
    }
}
