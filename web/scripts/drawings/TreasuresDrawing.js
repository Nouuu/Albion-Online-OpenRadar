import {DrawingUtils, ICON_SIZES} from '../utils/DrawingUtils.js';
import settingsSync from '../utils/SettingsSync.js';
import {isStaticResourceTicked, shouldRenderLivingResource, shouldRenderStaticResource} from '../utils/LivingResourceFilter.js';
import {ChestsDrawing} from './ChestsDrawing.js';

export function placeMarkers(points, size, margin, spacing) {
    const center = size / 2;
    const half = center - margin;
    const direction = ({x, y}) => Math.atan2(y - center, x - center);
    const markers = points.map(({x, y}) => ({x, y, inside: Math.max(Math.abs(x - center), Math.abs(y - center)) < center}));

    let last = -Infinity;
    for (const marker of markers.filter(({inside}) => !inside).sort((a, b) => direction(a) - direction(b))) {
        const {x, y} = marker;
        last = Math.max(direction(marker), last + spacing / half);
        const [cos, sin] = [Math.cos(last), Math.sin(last)];
        const reach = half / Math.max(Math.abs(cos), Math.abs(sin));
        marker.x = center + cos * reach;
        marker.y = center + sin * reach;
        marker.angle = Math.atan2(y - marker.y, x - marker.x);
    }
    return markers;
}

function isNear({id}, {harvestables, mobs}) {
    return [harvestables, mobs].some(list => list.some(entity => entity.id === id));
}

function iconOf({area, h, t, a, c, i, enchant, closesAt, chest}) {
    if (area) {
        return isStaticResourceTicked(area, key => settingsSync.getJSON(key)) ? {image: `area_${area.toLowerCase()}`, size: ICON_SIZES.standard} : null;
    }
    if (h) {
        const shouldRender = a ? shouldRenderLivingResource : shouldRenderStaticResource;
        if (!shouldRender({name: h, tier: t, enchantmentLevel: enchant}, key => settingsSync.getJSON(key))) return null;
        return {image: `${h.toLowerCase()}_${t}_${enchant}`, size: ICON_SIZES.padded};
    }
    if (c) {
        const image = ChestsDrawing.prototype.chestImage(chest ?? {rarity: -1});
        return image && {image, size: ICON_SIZES.padded};
    }
    const setting = i.startsWith('power_core') ? 'settingChestsPowerCores' : i === 'smuggler_crates' ? 'settingChestsCrates' : 'settingChestsDragons';
    if (closesAt <= Date.now() || !settingsSync.getBool(setting)) return null;
    return {image: i, size: ICON_SIZES.standard};
}

function countdownOf({opensAt, closesAt}) {
    const now = Date.now();
    if (now < opensAt) return [formatTime(opensAt - now), '#FFA500'];
    return now < closesAt ? [formatTime(closesAt - now), '#7CFC00'] : null;
}

function formatTime(ms) {
    const seconds = Math.ceil(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const two = n => String(n).padStart(2, '0');
    return minutes < 60 ? `${minutes}:${two(seconds % 60)}` : `${Math.floor(minutes / 60)}h${two(minutes % 60)}`;
}

export class TreasuresDrawing extends DrawingUtils {
    interpolate(treasures, lpX, lpY, t) {
        for (const treasure of treasures) this.interpolateEntity(treasure, lpX, lpY, t);
    }

    draw(ctx, treasures, near) {
        const shown = [];
        for (const treasure of treasures) {
            const chest = treasure.c && near.chests.find(({guid}) => guid === treasure.guid);
            if (chest) treasure.chest = chest;
            const icon = iconOf(treasure);
            if (!icon) continue;
            const {x, y} = this.transformPoint(treasure.hX, treasure.hY);
            if (chest || isNear(treasure, near)) this.drawLabels(ctx, x, y, false, [countdownOf(treasure)]);
            else shown.push({treasure, ...icon, x, y});
        }
        const spots = placeMarkers(shown, this.getCanvasSize(),
            this.getScaledSize(32), this.getScaledSize(50));

        shown.forEach(({treasure, image, size}, i) => {
            const {x, y, angle, inside} = spots[i];
            if (treasure.h) this.drawHalo(ctx, x, y, size);
            this.DrawCustomImage(ctx, x, y, image, 'Resources', size);
            if (!inside) this.drawArrow(ctx, x, y, angle);
            const distance = `${this.convertGameUnitsToMeters(Math.hypot(treasure.hX, treasure.hY))}m`;
            this.drawLabels(ctx, x, y, Math.sin(angle) > 0.5, [inside ? null : [distance, this.textColor], countdownOf(treasure)]);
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

    drawLabels(ctx, x, y, above, labels) {
        const lines = labels.filter(Boolean);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 3;
        lines.forEach(([text, color], i) => {
            const baseline = above ? -15 - 12 * (lines.length - 1 - i) : 22 + 12 * i;
            this.drawTextItems(x, y + this.getScaledSize(baseline), text, ctx, `${this.getScaledSize(12)}px`, color);
        });
        ctx.restore();
    }
}
