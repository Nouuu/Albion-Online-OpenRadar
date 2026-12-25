import {CATEGORIES} from "../constants/LoggerConstants.js";
import imageCache from "./ImageCache.js";
import settingsSync from "./SettingsSync.js";

const SCALE_FACTOR = 1.0;
const BASE_ZOOM = 4;

export const ICON_SIZES = {standard: 22, padded: 26, boss: 28};

export class DrawingUtils {
    constructor() {
        this.fontSize = "12px";
        this.fontFamily = "Arial";
        this.textColor = "white";
        this.images = [];
    }

    getZoomLevel() {
        return settingsSync.getFloat('settingRadarZoom');
    }
    getIconSizeMultiplier() {
        return settingsSync.getFloat('settingRadarIconSize');
    }
    getCanvasScale() { return this.getCanvasSize() / 500; }
    getScaledSize(baseSize) { return baseSize * this.getZoomLevel() * this.getCanvasScale() * this.getIconSizeMultiplier(); }
    getPixelsPerUnit() { return BASE_ZOOM * this.getZoomLevel() * this.getCanvasScale(); }
    getCanvasSize() {
        if (typeof document !== 'undefined') {
            const c = document.getElementById('drawCanvas');
            if (c?.width) return c.width;
        }
        return settingsSync.getNumber('settingRadarSize');
    }
    getCanvasCenter() { return this.getCanvasSize() / 2; }

    drawFilledCircle(context, x, y, radius, color) {
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fillStyle = color;
        context.fill();
    }

    getResourceCategory(name) {
        if (typeof name !== 'string' || !name) return null;
        const n = name.toLowerCase();
        if (n.includes('fiber')) return 'Fiber';
        if (n.includes('hide')) return 'Hide';
        if (n.includes('wood') || n.includes('log')) return 'Wood';
        if (n.includes('ore')) return 'Ore';
        if (n.includes('rock')) return 'Rock';
        return null;
    }

    getResourceCategoryColor(category) {
        switch (category) {
            case 'Fiber': return '#4CAF50';
            case 'Hide':  return '#A1887F';
            case 'Wood':  return '#8D6E63';
            case 'Ore':   return '#42A5F5';
            case 'Rock':  return '#9C27B0';
            default:      return null;
        }
    }

    drawHalo(ctx, x, y) {
        const radius = this.getScaledSize(ICON_SIZES.padded) * 0.75;
        const glow = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius);
        glow.addColorStop(0, 'rgba(255, 217, 90, 1)');
        glow.addColorStop(1, 'rgba(255, 217, 90, 0)');
        this.drawFilledCircle(ctx, x, y, radius, glow);
    }

    drawResourceBadge(ctx, x, y, baseSize, category, tier, enchant, isLiving) {
        const size = this.getScaledSize(baseSize);
        const color = this.getResourceCategoryColor(category) || '#4169E1';
        const half = size / 2;

        ctx.save();

        ctx.fillStyle = color;
        ctx.fillRect(x - half, y - half, size, size);

        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - half, y - half, size, size);

        if (isLiving) {
            ctx.strokeStyle = '#FFD700';
            ctx.lineWidth = Math.max(2, this.getScaledSize(2));
            ctx.strokeRect(x - half, y - half, size, size);
        }

        const tierFontSize = this.getScaledSize(baseSize * 0.55);
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 3;
        ctx.font = `bold ${tierFontSize}px ${this.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (enchant > 0) {
            ctx.fillText(`T${tier}`, x - size * 0.12, y);
            const enchantFontSize = this.getScaledSize(baseSize * 0.30);
            ctx.font = `bold ${enchantFontSize}px ${this.fontFamily}`;
            ctx.fillText(`+${enchant}`, x + size * 0.28, y - size * 0.18);
        } else {
            ctx.fillText(`T${tier}`, x, y);
        }

        ctx.restore();
    }

    lerp(a, b, t) { return a + (b - a) * t; }

    interpolateEntity(entity, lpX, lpY, t) {
        const hX = -1 * entity.posX + lpX;
        const hY = entity.posY - lpY;

        if (entity.hY === 0 && entity.hX === 0) {
            entity.hX = hX;
            entity.hY = hY;
        }

        entity.hX = this.lerp(entity.hX, hX, t);
        entity.hY = this.lerp(entity.hY, hY, t);
    }

    DrawCustomImage(ctx, x, y, imageName, folder, size) {
        if (!imageName) return;

        const folderR = (!folder) ? "" : folder + "/";
        const src = "/images/" + folderR + imageName + ".webp";
        const preloadedImage = imageCache.GetPreloadedImage(src, folder);
        const scaledSize = this.getScaledSize(size);

        if (preloadedImage === null) {
            this.drawFilledCircle(ctx, x, y, this.getScaledSize(10), "#4169E1");
            return;
        }

        if (preloadedImage) {
            const ratio = scaledSize / Math.max(preloadedImage.width, preloadedImage.height);
            const w = preloadedImage.width * ratio;
            const h = preloadedImage.height * ratio;
            ctx.drawImage(preloadedImage, x - w / 2, y - h / 2, w, h);
        } else {
            imageCache.preloadImageAndAddToList(src, folder)
                .then(() => window.logger?.info(CATEGORIES.SYSTEM, 'item_loaded', {src, folder}))
                .catch((error) => window.logger?.warn(CATEGORIES.SYSTEM, 'item_load_failed', {
                    src,
                    folder,
                    error: error?.message
                }));
        }
    }

    transformPoint(x, y) {
        const scale = this.getPixelsPerUnit() * Math.SQRT1_2;
        const center = this.getCanvasCenter();
        return {x: center + (y - x) * scale, y: center - (x + y) * scale};
    }

    drawLabels(ctx, x, y, above, labels) {
        const lines = labels.filter(Boolean);
        if (lines.length === 0) return;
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

    drawTextItems(xTemp, yTemp, text, ctx, size, color) {
        ctx.font = size + " " + this.fontFamily;
        ctx.fillStyle = color;
        ctx.fillText(text, xTemp, yTemp);
    }

    drawResourceCountBadge(ctx, x, y, count, position = 'bottom-right', color = '#FFFFFF') {
        const text = count.toString();
        ctx.save();

        const fontSize = this.getScaledSize(10);
        ctx.font = `bold ${fontSize}px monospace`;
        const textWidth = ctx.measureText(text).width;

        const padding = this.getScaledSize(4);
        const rectWidth = textWidth + (padding * 2);
        const rectHeight = this.getScaledSize(14);
        const radius = this.getScaledSize(4);

        const offset8 = this.getScaledSize(8);
        const offset6 = this.getScaledSize(6);
        const offset20 = this.getScaledSize(20);

        const positions = {
            'bottom-right': { x: x + offset8, y: y + offset6 },
            'top-right': { x: x + offset8, y: y - offset20 },
            'bottom-left': { x: x - rectWidth - offset8, y: y + offset6 }
        };
        const pos = positions[position] || positions['bottom-right'];
        const rectX = pos.x; const rectY = pos.y;

        const gradient = ctx.createLinearGradient(rectX, rectY, rectX, rectY + rectHeight);
        gradient.addColorStop(0, "rgba(0,0,0,0.85)");
        gradient.addColorStop(1, "rgba(0,0,0,0.75)");
        ctx.fillStyle = gradient;

        ctx.beginPath();
        ctx.moveTo(rectX + radius, rectY);
        ctx.lineTo(rectX + rectWidth - radius, rectY);
        ctx.quadraticCurveTo(rectX + rectWidth, rectY, rectX + rectWidth, rectY + radius);
        ctx.lineTo(rectX + rectWidth, rectY + rectHeight - radius);
        ctx.quadraticCurveTo(rectX + rectWidth, rectY + rectHeight, rectX + rectWidth - radius, rectY + rectHeight);
        ctx.lineTo(rectX + radius, rectY + rectHeight);
        ctx.quadraticCurveTo(rectX, rectY + rectHeight, rectX, rectY + rectHeight - radius);
        ctx.lineTo(rectX, rectY + radius);
        ctx.quadraticCurveTo(rectX, rectY, rectX + radius, rectY);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(255,255,255,0.3)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.shadowColor = "rgba(0,0,0,0.9)";
        ctx.shadowBlur = 2;
        ctx.fillStyle = color;
        ctx.fillText(text, rectX + padding, rectY + fontSize);
        ctx.restore();
    }

    drawDistanceIndicator(ctx, x, y, distance) {
        if (!distance || distance <= 0) return;
        ctx.save();

        const realDistanceFloat = (distance / 3) * SCALE_FACTOR;
        if (realDistanceFloat <= 2) { ctx.restore(); return; }

        const realDistance = Math.round(realDistanceFloat);
        const fontSize = this.getScaledSize(9);
        ctx.font = `bold ${fontSize}px monospace`;
        const text = realDistance < 1000 ? `${realDistance}m` : `${(realDistance / 1000).toFixed(1)}km`;

        const textWidth = ctx.measureText(text).width;
        const padding = this.getScaledSize(3);
        const rectWidth = textWidth + (padding * 2);
        const rectHeight = this.getScaledSize(12);
        const radius = this.getScaledSize(3);
        const rectX = x - rectWidth - this.getScaledSize(8);
        const rectY = y - this.getScaledSize(20);

        let color;
        if (realDistance < 10) color = "rgba(0,200,0,0.85)";
        else if (realDistance < 20) color = "rgba(255,200,0,0.85)";
        else color = "rgba(255,100,0,0.85)";

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(rectX + radius, rectY);
        ctx.lineTo(rectX + rectWidth - radius, rectY);
        ctx.quadraticCurveTo(rectX + rectWidth, rectY, rectX + rectWidth, rectY + radius);
        ctx.lineTo(rectX + rectWidth, rectY + rectHeight - radius);
        ctx.quadraticCurveTo(rectX + rectWidth, rectY + rectHeight, rectX + rectWidth - radius, rectY + rectHeight);
        ctx.lineTo(rectX + radius, rectY + rectHeight);
        ctx.quadraticCurveTo(rectX, rectY + rectHeight, rectX, rectY + rectHeight - radius);
        ctx.lineTo(rectX, rectY + radius);
        ctx.quadraticCurveTo(rectX, rectY, rectX + radius, rectY);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(255,255,255,0.4)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.shadowColor = "rgba(0,0,0,0.9)";
        ctx.shadowBlur = 2;
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(text, rectX + padding, rectY + fontSize);
        ctx.restore();
    }

    drawHealthBar(ctx, x, y, currentHP, maxHP, width = 50, height = 6) {
        if (!currentHP || !maxHP || maxHP <= 0) return;

        ctx.save();
        const hpPercent = Math.max(0, Math.min(100, (currentHP / maxHP) * 100));
        const fillWidth = (width * hpPercent) / 100;
        const barX = x - width / 2;
        const barY = y + this.getScaledSize(16);

        ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
        ctx.fillRect(barX, barY, width, height);

        const gradient = ctx.createLinearGradient(barX, barY, barX + width, barY);
        if (hpPercent > 75) { gradient.addColorStop(0, "#00FF00"); gradient.addColorStop(1, "#88FF88"); }
        else if (hpPercent > 50) { gradient.addColorStop(0, "#BBFF00"); gradient.addColorStop(1, "#FFFF00"); }
        else if (hpPercent > 25) { gradient.addColorStop(0, "#FFAA00"); gradient.addColorStop(1, "#FF6600"); }
        else { gradient.addColorStop(0, "#FF3300"); gradient.addColorStop(1, "#FF0000"); }

        ctx.fillStyle = gradient;
        ctx.fillRect(barX, barY, fillWidth, height);

        ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
        ctx.lineWidth = 1;
        ctx.strokeRect(barX, barY, width, height);

        const hpFontSize = this.getScaledSize(11);
        ctx.font = `bold ${hpFontSize}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        let hpText = maxHP < 10000 ? `${Math.round(currentHP)}/${maxHP}` : `${Math.round(hpPercent)}%`;

        ctx.shadowColor = "rgba(0, 0, 0, 1.0)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetX = 1;
        ctx.shadowOffsetY = 1;
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(hpText, x, barY + height / 2);
        ctx.restore();
    }

    calculateDistance(x1, y1, x2, y2) {
        const dx = x2 - x1; const dy = y2 - y1;
        return Math.sqrt(dx * dx + dy * dy);
    }

    convertGameUnitsToMeters(gameUnits) {
        return Math.round((gameUnits / 3) * SCALE_FACTOR);
    }

    metersToGameUnits(meters) {
        if (!meters || meters <= 0) return 0;
        return Math.ceil((meters / SCALE_FACTOR) * 3);
    }
}
