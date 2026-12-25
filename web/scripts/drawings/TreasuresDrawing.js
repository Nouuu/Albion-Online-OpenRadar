import {DrawingUtils, ICON_SIZES} from '../utils/DrawingUtils.js';
import settingsSync from '../utils/SettingsSync.js';
import {shouldRenderLivingResource, shouldRenderStaticResource} from '../utils/LivingResourceFilter.js';
import {chestImage} from './ChestsDrawing.js';

export function placeMarkers(points, size, margin, spacing) {
    const center = size / 2;
    const half = center - margin;
    const side = 2 * half;
    const edge = 4 * side;

    const along = (dx, dy) => {
        if (Math.abs(dy) >= Math.abs(dx)) return dy < 0 ? half - half * dx / dy : 2 * side + half - half * dx / dy;
        return dx > 0 ? side + half + half * dy / dx : 3 * side + half + half * dy / dx;
    };
    const spot = position => {
        const p = (position + edge) % edge;
        const offset = p % side - half;
        return [[offset, -half], [half, offset], [-offset, half], [-half, -offset]][Math.floor(p / side)];
    };

    const markers = points.map(({x, y}) => ({x, y, inside: Math.max(Math.abs(x - center), Math.abs(y - center)) <= half}));
    const far = markers.filter(marker => !marker.inside)
        .map(marker => ({marker, target: {x: marker.x, y: marker.y}, position: along(marker.x - center, marker.y - center)}))
        .sort((a, b) => a.position - b.position);

    const gap = spacing * Math.SQRT2;
    const before = i => far[i].position - (far.at(i - 1).position - (i ? 0 : edge));
    const first = far.reduce((best, _, i) => before(i) > before(best) ? i : best, 0);
    let last = -Infinity;
    for (let k = 0; k < far.length; k++) {
        const {marker, target, position} = far[(first + k) % far.length];
        last = Math.max(first + k < far.length ? position : position + edge, last + gap);
        const [dx, dy] = spot(last);
        marker.x = center + dx;
        marker.y = center + dy;
        marker.angle = Math.atan2(target.y - marker.y, target.x - marker.x);
    }
    return markers;
}

function isNear(treasure, {harvestables, mobs, chests}) {
    const same = entity => entity.id === treasure.id;
    return harvestables.some(same) || mobs.some(same) || chests.some(chest => same(chest)
        || (treasure.c && Math.hypot(chest.posX - treasure.posX, chest.posY - treasure.posY) < 1));
}

function iconOf({h, t, a, c, i, enchant, closesAt}) {
    if (h) {
        const shouldRender = a ? shouldRenderLivingResource : shouldRenderStaticResource;
        if (!shouldRender({name: h, tier: t, enchantmentLevel: enchant}, key => settingsSync.getJSON(key))) return null;
        return {image: `${h.toLowerCase()}_${t}_${enchant}`, size: ICON_SIZES.padded};
    }
    if (c) return {image: chestImage({rarity: -1}), size: ICON_SIZES.padded};
    if (closesAt <= Date.now() || !settingsSync.getBool('settingChestsZoneObjectives')) return null;
    return {image: i, size: ICON_SIZES.standard};
}

export class TreasuresDrawing extends DrawingUtils {
    interpolate(treasures, lpX, lpY, t) {
        for (const treasure of treasures) this.interpolateEntity(treasure, lpX, lpY, t);
    }

    draw(ctx, treasures, near) {
        const shown = treasures.filter(treasure => !isNear(treasure, near))
            .map(treasure => ({treasure, ...iconOf(treasure)}))
            .filter(({image}) => image);
        const spots = placeMarkers(shown.map(({treasure}) => this.transformPoint(treasure.hX, treasure.hY)), this.getCanvasSize(),
            this.getScaledSize(20) + this.getScaledSize(12), this.getScaledSize(24) + this.getScaledSize(14));

        shown.forEach(({treasure, image, size}, i) => {
            const {x, y, angle, inside} = spots[i];
            if (treasure.h) this.drawHalo(ctx, x, y, size);
            this.DrawCustomImage(ctx, x, y, image, 'Resources', size);
            if (inside) return;
            this.drawArrow(ctx, x, y, angle);
            this.drawDistance(ctx, x, y, angle, treasure);
        });
    }

    drawArrow(ctx, x, y, angle) {
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const at = (forward, side) => [
            x + this.getScaledSize(forward * cos - side * sin), y + this.getScaledSize(forward * sin + side * cos),
        ];
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(...at(26, 0));
        ctx.lineTo(...at(17, 5));
        ctx.lineTo(...at(19, 0));
        ctx.lineTo(...at(17, -5));
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
    }

    drawDistance(ctx, x, y, angle, {hX, hY}) {
        const offset = this.getScaledSize(ICON_SIZES.standard / 2);
        const baseline = Math.sin(angle) > 0.5 ? y - offset - this.getScaledSize(4) : y + offset + this.getScaledSize(11);
        ctx.save();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 3;
        this.drawText(x, baseline, `${this.convertGameUnitsToMeters(Math.hypot(hX, hY))}m`, ctx);
        ctx.restore();
    }
}
