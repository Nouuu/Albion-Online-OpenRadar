import {ROUTE_LINE} from '../constants/RadarPictures.js';
import {DrawingUtils} from '../utils/DrawingUtils.js';

export class RouteDrawing extends DrawingUtils {
    draw(ctx, line, map) {
        if (!line) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const {x, y} of line.points) {
            const place = this.transformPoint(map.hX - x, y + map.hY);
            ctx.lineTo(place.x, place.y);
        }
        this.strokeLine(ctx, ROUTE_LINE.edgeColor, ROUTE_LINE.widthWithEdge);
        this.strokeLine(ctx, ROUTE_LINE.color, ROUTE_LINE.width);
        ctx.restore();
    }

    strokeLine(ctx, color, width) {
        ctx.strokeStyle = color;
        ctx.lineWidth = this.getScaledSize(width);
        ctx.stroke();
    }
}
