import {ROUTE_LINE} from '../constants/RadarPictures.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';

export class RouteDrawing extends DrawingUtils {
    draw(ctx, {still}, map) {
        const shown = still.shownAt(performance.now());
        ctx.save();
        ctx.lineJoin = 'round';
        if (still.lineBefore) this.drawLine(ctx, still.lineBefore, map, 1 - shown);
        if (still.line) this.drawLine(ctx, still.line, map, shown);
        ctx.restore();
    }

    drawLine(ctx, {points, pieces}, map, shown) {
        ctx.globalAlpha = shown;
        ctx.lineCap = 'round';
        ctx.setLineDash([]);
        this.strokePath(ctx, points, map, ROUTE_LINE.edgeColor, ROUTE_LINE.widthWithEdge);
        for (const {attacked, points} of pieces) {
            ctx.lineCap = attacked ? 'butt' : 'round';
            ctx.setLineDash(attacked ? ROUTE_LINE.attackedDashes.map(length => this.getScaledSize(length)) : []);
            this.strokePath(ctx, points, map, attacked ? ROUTE_LINE.attackedColor : ROUTE_LINE.color, ROUTE_LINE.width);
        }
    }

    strokePath(ctx, points, map, color, width) {
        ctx.beginPath();
        for (const {x, y} of points) {
            const place = this.transformPoint(map.hX - x, y + map.hY);
            ctx.lineTo(place.x, place.y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = this.getScaledSize(width);
        ctx.stroke();
    }
}
