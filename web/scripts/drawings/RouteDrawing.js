import {ROUTE_LINE} from '../constants/RadarPictures.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';

export class RouteDrawing extends DrawingUtils {
    draw(ctx, line, map) {
        if (!line) return;
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        this.strokePath(ctx, line.points, map, ROUTE_LINE.edgeColor, ROUTE_LINE.widthWithEdge);
        for (const {attacked, points} of line.pieces) {
            ctx.lineCap = attacked ? 'butt' : 'round';
            ctx.setLineDash(attacked ? ROUTE_LINE.attackedDashes.map(length => this.getScaledSize(length)) : []);
            this.strokePath(ctx, points, map, attacked ? ROUTE_LINE.attackedColor : ROUTE_LINE.color, ROUTE_LINE.width);
        }
        ctx.restore();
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
