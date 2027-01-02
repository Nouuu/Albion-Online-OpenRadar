import {CanvasManager} from './CanvasManager.js';
import {CATEGORIES} from "../constants/LoggerConstants.js";
import settingsSync from "./SettingsSync.js";
import zonesDatabase from "../data/ZonesDatabase.js";
import {formatTime} from '../drawings/TreasuresDrawing.js';
import {serverNow} from '../handlers/TreasuresHandler.js';

const PVP_MARKS = {
    black: {icon: '\u{1F480}', color: '#ff4444'},
    red: {icon: '\u{2694}\uFE0F', color: '#ff8800'},
    yellow: {icon: '\u{1F536}', color: '#ffff00'},
    safe: {icon: '\u{1F6E1}\uFE0F', color: '#44ff44'},
    unknown: {icon: '\u{2754}', color: '#ffffff'},
};
const MAP_WANTED = 'Open this zone\'s map in game';
const ALERT_LIMIT = 'Alerts only for hostile players';

export class RadarRenderer {
    constructor(dependencies) {
        this.handlers = dependencies.handlers;
        this.drawings = dependencies.drawings;
        this.drawingUtils = dependencies.drawingUtils;

        this.canvasManager = new CanvasManager();
        this.contexts = {};

        this.lpX = 0;
        this.lpY = 0;
        this.map = null;
        this.resourceAreas = [];

        this.previousTime = performance.now();
        this.animationFrameId = null;

        this.TARGET_FPS = 30;
        this.FRAME_TIME = 1000 / this.TARGET_FPS;
        this.lastFrameTime = 0;
    }

    /**
     * Initialize the renderer (setup canvases)
     */
    initialize() {
        const { contexts } = this.canvasManager.initialize();
        this.contexts = contexts;

        window.logger?.info(CATEGORIES.MAP, 'RadarRendererInitialized', {});
    }

    /**
     * Update local player position
     * @param {number} x - Player X coordinate
     * @param {number} y - Player Y coordinate
     */
    setLocalPlayerPosition(x, y) {
        this.lpX = x;
        this.lpY = y;
    }

    /**
     * Update current map
     * @param {Object} mapData - Map object
     */
    setMap(mapData) {
        this.map = mapData;
        this.resourceAreas = (zonesDatabase.getZone(mapData.id)?.areas ?? []).map(([area, posX, posY]) => ({area, posX, posY, hX: 0, hY: 0}));
    }


    /**
     * Start the game loop
     */
    start() {
        this.animationFrameId = requestAnimationFrame(() => this.gameLoop());
        window.logger?.info(CATEGORIES.MAP, 'RadarRendererGameLoopStarted', {});
    }

    /**
     * Stop the game loop and cleanup resources
     */
    stop() {
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
            window.logger?.info(CATEGORIES.MAP, 'RadarRendererGameLoopStopped', {});
        }

        this.canvasManager?.destroy();
    }

    /**
     * Main game loop - runs every frame (throttled to TARGET_FPS)
     */
    gameLoop() {
        this.animationFrameId = requestAnimationFrame(() => this.gameLoop());

        const currentTime = performance.now();

        const elapsed = currentTime - this.lastFrameTime;
        if (elapsed < this.FRAME_TIME) return;

        this.lastFrameTime = currentTime - (elapsed % this.FRAME_TIME);

        this.update();
        this.render();
        window.pipManager?.onRadarRendered();
    }

    farMarks() {
        const {treasuresHandler, routeHandler} = this.handlers;
        return [...treasuresHandler.treasureList, ...this.resourceAreas, ...routeHandler.signs];
    }

    /**
     * Update phase - interpolate entity positions
     */
    update() {
        const {handlers, drawings} = this;
        const currentTime = performance.now();
        const t = Math.min(1, (currentTime - this.previousTime) / 100);

        this.canvasManager.turnArrow(t);

        drawings.mapsDrawing.interpolate(this.map, this.lpX, this.lpY, t);

        handlers.harvestablesHandler.removeNotInRange(this.lpX, this.lpY);
        handlers.routeHandler.refresh(this.map, {x: this.lpX, y: this.lpY});
        handlers.traceHandler.refresh(this.map, {x: this.lpX, y: this.lpY});

        for (const [drawing, entities] of [
            [drawings.harvestablesDrawing, handlers.harvestablesHandler.harvestableList],
            [drawings.mobsDrawing, handlers.mobsHandler.mobsList],
            [drawings.playersDrawing, handlers.playersHandler.getFilteredPlayers()],
            [drawings.chestsDrawing, handlers.chestsHandler.chestsList],
            [drawings.wispCageDrawing, handlers.wispCageHandler.cages],
            [drawings.mistsWispDrawing, handlers.mobsHandler.mistList],
            [drawings.fishingDrawing, handlers.fishingHandler.fishes],
            [drawings.dungeonsDrawing, handlers.dungeonsHandler.dungeonList],
            [drawings.treasuresDrawing, this.farMarks()],
        ]) {
            drawing.interpolate(entities, this.lpX, this.lpY, t);
        }

        this.previousTime = currentTime;
    }

    /**
     * Render phase - draw all entities, the first ones under the next
     */
    render() {
        const {handlers, drawings} = this;
        const context = this.contexts.drawCanvas;
        this.canvasManager.clearDynamicLayers();

        drawings.mapsDrawing.draw(this.contexts.mapCanvas, this.map);
        drawings.traceDrawing.draw(context, handlers.traceHandler.places, this.map);
        drawings.routeDrawing.draw(context, handlers.routeHandler, this.map);
        drawings.harvestablesDrawing.invalidate(context, handlers.harvestablesHandler.harvestableList);
        drawings.mobsDrawing.invalidate(context, handlers.mobsHandler.mobsList);
        drawings.chestsDrawing.invalidate(context, handlers.chestsHandler.chestsList);
        drawings.playersDrawing.invalidate(context, handlers.playersHandler.getFilteredPlayers());
        drawings.wispCageDrawing.draw(context, handlers.wispCageHandler.cages);
        drawings.mistsWispDrawing.invalidate(context, handlers.mobsHandler.mistList);
        drawings.fishingDrawing.draw(context, handlers.fishingHandler.fishes);
        drawings.dungeonsDrawing.draw(context, handlers.dungeonsHandler.dungeonList);
        drawings.treasuresDrawing.draw(context, this.farMarks(), {
            harvestables: handlers.harvestablesHandler.harvestableList,
            mobs: handlers.mobsHandler.mobsList,
            chests: handlers.chestsHandler.chestsList
        });

        this.renderUI();
    }

    /**
     * Render UI overlay elements (zone, counters, etc.)
     */
    renderUI() {
        const ctx = this.contexts.uiCanvas;
        if (!ctx) return;

        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

        this.renderDistanceRings(ctx);
        const {ownFloat} = this.handlers.fishingHandler;
        if (ownFloat) this.drawings.fishingDrawing.drawOwnCast(ctx, ownFloat);
        this.renderZoneInfo(ctx);
        if (settingsSync.getBool('settingRadarHudStats')) this.renderStatsBox(ctx);
        this.renderThreatBorder(ctx);
        this.renderFlashOverlay(ctx);
    }

    renderFlashOverlay(ctx) {
        if (!settingsSync.getBool('settingAlertFlash')) return;
        const handler = this.handlers.playersHandler;
        if (!handler?.lastFlashAt) return;

        const duration = handler.FLASH_DURATION_MS || 300;
        const elapsed = performance.now() - handler.lastFlashAt;
        if (elapsed < 0 || elapsed > duration) return;

        const alpha = 0.6 * (1 - elapsed / duration);
        ctx.save();
        ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
    }

    /**
     * Render distance rings centered on player
     */
    renderDistanceRings(ctx) {
        const canvasSize = ctx.canvas.width;
        const center = canvasSize / 2;
        const distances = [15, 30, 60];
        const labelScale = Math.max(1, canvasSize / 500);

        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.lineWidth = 1;

        distances.forEach(dist => {
            const radius = dist * this.drawingUtils.getPixelsPerUnit();
            if (radius < 26 * labelScale || radius > center - 5) return;

            ctx.beginPath();
            ctx.arc(center, center, radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.font = `${9 * labelScale}px monospace`;
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${dist}m`, center + radius - 4 * labelScale, center);
            ctx.setLineDash([4, 6]);
        });

        ctx.restore();
    }

    zoneLine(icon) {
        const {id} = this.map;
        const tier = zonesDatabase.getZoneTier(id);
        const left = zonesDatabase.getMistClosingTime(id) - serverNow();
        const timer = left > 0 ? ` ⏳ ${formatTime(left)}` : '';
        return `${zonesDatabase.getZoneName(id)}${tier ? ` (T${tier})` : ''} ${icon}${timer}`;
    }

    zoneInfoLines(pvpType, icon) {
        if (this.map.id === -1) return [`Zone unknown ${icon}`, MAP_WANTED, ALERT_LIMIT];
        const isShown = settingsSync.getBool('settingRadarHudZoneInfo');
        const isUnknown = pvpType === 'unknown';
        if (isShown && isUnknown) return [this.zoneLine(icon), 'PvP type unknown', ALERT_LIMIT];
        if (isShown) return [this.zoneLine(icon)];
        if (isUnknown) return [`PvP type unknown ${icon}`, ALERT_LIMIT];
        return [];
    }

    renderZoneInfo(ctx) {
        const pvpType = zonesDatabase.getPvpType(this.map.id);
        const {icon, color} = PVP_MARKS[pvpType];
        const lines = this.zoneInfoLines(pvpType, icon);
        if (lines.length === 0) return;

        const scale = Math.min(1, ctx.canvas.width / 500);
        const fontPx = Math.max(8, Math.round(11 * scale));
        const lineHeight = Math.round(15 * scale) + 1;
        const boxH = Math.round(22 * scale) + 4 + lineHeight * (lines.length - 1);
        ctx.font = `bold ${fontPx}px monospace`;
        const textWidth = Math.max(...lines.map(line => ctx.measureText(line).width));

        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(10, 10, textWidth + 16, boxH);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(10, 10, textWidth + 16, boxH);

        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        lines.forEach((line, index) => ctx.fillText(line, 18, 16 + index * lineHeight));
    }

    /**
     * Render stats box (top right, conditional based on settings)
     */
    renderStatsBox(ctx) {
        const playerCount = this.handlers.playersHandler?.getFilteredPlayers?.()?.length ?? 0;
        const resourceCount = this.drawings.harvestablesDrawing?.lastVisibleCount ?? 0;
        const mobCount = this.drawings.mobsDrawing?.lastVisibleCount ?? 0;

        const stats = [];
        if (settingsSync.getBool('settingPlayersDetect')) {
            stats.push({ emoji: '👥', count: playerCount, label: 'players', color: '#ffffff' });
        }
        stats.push({ emoji: '📦', count: resourceCount, label: 'resources', color: '#00d4ff' });
        stats.push({ emoji: '👾', count: mobCount, label: 'mobs', color: '#ff6b6b' });

        const canvasSize = ctx.canvas.width;
        const scale = Math.min(1, canvasSize / 500);
        const fontPx = Math.max(8, Math.round(11 * scale));
        const lineHeight = Math.max(11, Math.round(14 * scale));
        const padX = Math.max(4, Math.round(8 * scale));
        const padY = Math.max(4, Math.round(8 * scale));

        ctx.font = `bold ${fontPx}px monospace`;
        const labels = stats.map(s => `${s.emoji} ${s.count} ${s.label}`);
        const maxTextWidth = labels.reduce((m, t) => Math.max(m, ctx.measureText(t).width), 0);
        const boxWidth = Math.ceil(maxTextWidth) + padX * 2;
        const boxHeight = padY + stats.length * lineHeight + padY;
        const boxX = canvasSize - boxWidth - 10;
        const boxY = 10;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        stats.forEach((stat, index) => {
            ctx.fillStyle = stat.color;
            ctx.fillText(labels[index], boxX + padX, boxY + padY + index * lineHeight);
        });
    }

    /**
     * Render threat border when hostile players detected
     */
    renderThreatBorder(ctx) {
        if (!settingsSync.getBool('settingAlertBorder')) return;

        const threats = this.handlers.playersHandler?.getThreatPlayers?.() || [];

        if (threats.length === 0) return;

        const pulse = Math.sin(Date.now() / 140) * 0.35 + 0.6;
        const canvasSize = ctx.canvas.width;

        ctx.save();
        ctx.shadowColor = `rgba(255, 50, 50, ${pulse})`;
        ctx.shadowBlur = 24;
        ctx.strokeStyle = `rgba(255, 50, 50, ${pulse})`;
        ctx.lineWidth = 5;
        ctx.strokeRect(3, 3, canvasSize - 6, canvasSize - 6);
        ctx.restore();
    }
}
