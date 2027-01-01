import {TRACE} from '../constants/RadarPictures.js';
import {TRACE_MS} from '../handlers/TraceHandler.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';

export class TraceDrawing extends DrawingUtils {
    draw(ctx, dots, map) {
        const now = performance.now();
        ctx.save();
        for (const dot of dots) this.drawDot(ctx, dot, map, 1 - (now - dot.at) / TRACE_MS);
        ctx.restore();
    }

    drawDot(ctx, {x, y}, map, freshness) {
        const place = this.transformPoint(map.hX - x, y + map.hY);
        ctx.globalAlpha = TRACE.shown * freshness;
        this.drawFilledCircle(ctx, place.x, place.y, this.getScaledSize(TRACE.radiusWithEdge), TRACE.edgeColor);
        this.drawFilledCircle(ctx, place.x, place.y, this.getScaledSize(TRACE.radius), TRACE.color);
    }
}
