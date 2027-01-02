import {TRACE, TRACE_COLORS} from '../constants/RadarPictures.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';
import settingsSync from '../utils/SettingsSync.js';

const AGES_TOLD_APART = 20;

export class TraceDrawing extends DrawingUtils {
    draw(ctx, places, map) {
        if (!settingsSync.getBool('settingRadarTrace')) return;
        const longest = settingsSync.getNumber('settingRadarTraceSeconds') * 1000;
        const metersToTheCorner = this.getCanvasCenter() * Math.SQRT2 / this.getPixelsPerUnit();
        const now = performance.now();
        const dotsByAge = new Map();
        for (const {x, y, at} of this.dotsAlong(places, now - longest)) {
            if (this.calculateDistance(x, y, map.hX, -map.hY) > metersToTheCorner) continue;
            const age = Math.round(Math.sqrt((now - at) / longest) * AGES_TOLD_APART) / AGES_TOLD_APART;
            if (!dotsByAge.has(age)) dotsByAge.set(age, []);
            dotsByAge.get(age).push(this.transformPoint(map.hX - x, y + map.hY));
        }
        ctx.save();
        for (const [age, dots] of dotsByAge) this.drawDots(ctx, dots, age);
        ctx.restore();
    }

    dotsAlong(places, oldest) {
        const metersBetweenDots = TRACE.space * this.getCanvasScale() / this.getPixelsPerUnit();
        const dotsPassed = meters => Math.floor(meters / metersBetweenDots);
        const dots = [];
        places.forEach((to, i) => {
            if (to.at < oldest) return;
            const from = places[i - 1] ?? to;
            for (let dot = dotsPassed(from.meters) + 1; dot <= dotsPassed(to.meters); dot++) {
                const part = (dot * metersBetweenDots - from.meters) / (to.meters - from.meters);
                dots.push({x: this.lerp(from.x, to.x, part), y: this.lerp(from.y, to.y, part), at: to.at});
            }
        });
        return dots;
    }

    drawDots(ctx, dots, age) {
        const color = TRACE_COLORS[settingsSync.get('settingRadarTraceColor')];
        const aged = color.map((part, i) => this.lerp(part, TRACE.darkColor[i], TRACE.darkenedAtTheEnd * age));
        ctx.globalAlpha = this.lerp(TRACE.shown, TRACE.shownAtTheEnd, age);
        this.fillCircles(ctx, dots, TRACE.radiusWithEdge, TRACE.edgeColor);
        this.fillCircles(ctx, dots, TRACE.radius, `rgb(${aged})`);
    }

    fillCircles(ctx, dots, baseRadius, color) {
        const radius = baseRadius * this.getCanvasScale();
        ctx.beginPath();
        for (const {x, y} of dots) {
            ctx.moveTo(x + radius, y);
            ctx.arc(x, y, radius, 0, 2 * Math.PI);
        }
        ctx.fillStyle = color;
        ctx.fill();
    }
}
