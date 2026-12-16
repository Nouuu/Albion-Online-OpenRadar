import {CanvasManager} from './CanvasManager.js';
import {CATEGORIES} from "../constants/LoggerConstants.js";
import settingsSync from "./SettingsSync.js";
import zonesDatabase from "../data/ZonesDatabase.js";
import {isMobOrigin, shouldRenderLivingResource, shouldRenderStaticResource} from './LivingResourceFilter.js';
import {EnemyType} from '../handlers/MobsHandler.js';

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

        this.previousTime = performance.now();
        this.animationFrameId = null;
        this.backgroundTimerId = null;
        this.isRunning = false;
        this._onVisibilityChange = () => this.resetFrameScheduler();

        this.TARGET_FPS = 30;
        this.FRAME_TIME = 1000 / this.TARGET_FPS;
        this.CLUSTER_UPDATE_INTERVAL = 2000;
        this.lastFrameTime = 0;
        this.lastClusterUpdate = 0;
        this.cachedClusters = null;

        // PiP detection mode: when true, only Enemy Faction & Hostile players are shown
        this.pipMode = false;
        this._onPipStatusChange = (e) => {
            this.pipMode = !!e.detail?.isActive;
        };
    }

    /**
     * Initialize the renderer (setup canvases)
     */
    initialize() {
        const { contexts } = this.canvasManager.initialize();
        this.contexts = contexts;

        // Listen for Picture-in-Picture status changes to toggle detection mode
        document.addEventListener('pipStatusChange', this._onPipStatusChange);

        window.logger?.info(CATEGORIES.MAP, 'RadarRendererInitialized', {});
    }

    /**
     * Update local player position
     * @param {number} x - Player X coordinate
     * @param {number} y - Player Y coordinate
     */
    setLocalPlayerPosition(x, y) {
        const positionChanged = this.lpX !== x || this.lpY !== y;
        this.lpX = x;
        this.lpY = y;

        if (positionChanged && this.isRunning && document.hidden && window.pipManager?.isActive) {
            this.update();
            this.render();
            window.pipManager.onRadarRendered();
        }
    }

    /**
     * Update current map
     * @param {Object} mapData - Map object
     */
    setMap(mapData) {
        this.map = mapData;
    }


    /**
     * Start the game loop
     */
    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        document.addEventListener('visibilitychange', this._onVisibilityChange);
        this.scheduleNextFrame();
        window.logger?.info(CATEGORIES.MAP, 'RadarRendererGameLoopStarted', {});
    }

    /**
     * Stop the game loop and cleanup resources
     */
    stop() {
        this.isRunning = false;
        document.removeEventListener('visibilitychange', this._onVisibilityChange);
        document.removeEventListener('pipStatusChange', this._onPipStatusChange);
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
            window.logger?.info(CATEGORIES.MAP, 'RadarRendererGameLoopStopped', {});
        }
        if (this.backgroundTimerId !== null) {
            clearTimeout(this.backgroundTimerId);
            this.backgroundTimerId = null;
        }

        this.canvasManager?.destroy();
    }

    scheduleNextFrame() {
        if (!this.isRunning) return;

        if (document.hidden) {
            this.backgroundTimerId = setTimeout(() => {
                this.backgroundTimerId = null;
                this.gameLoop();
            }, 250);
            return;
        }

        this.animationFrameId = requestAnimationFrame(() => this.gameLoop());
    }

    resetFrameScheduler() {
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.backgroundTimerId !== null) {
            clearTimeout(this.backgroundTimerId);
            this.backgroundTimerId = null;
        }
        this.scheduleNextFrame();
    }

    /**
     * Main game loop - runs every frame (throttled to TARGET_FPS)
     */
    gameLoop() {
        this.animationFrameId = null;
        this.scheduleNextFrame();

        const currentTime = performance.now();

        const elapsed = currentTime - this.lastFrameTime;
        if (elapsed < this.FRAME_TIME) return;

        this.lastFrameTime = currentTime - (elapsed % this.FRAME_TIME);

        this.update();
        this.render();
        window.pipManager?.onRadarRendered();
    }

    /**
     * Update phase - interpolate entity positions
     */
    update() {
        const currentTime = performance.now();
        const deltaTime = currentTime - this.previousTime;
        const t = Math.min(1, deltaTime / 100);

        if (settingsSync.getBool('settingRadarMapBackground') && this.drawings.mapsDrawing) {
            this.drawings.mapsDrawing.interpolate(this.map, this.lpX, this.lpY, t);
        }

        if (this.handlers.harvestablesHandler && this.drawings.harvestablesDrawing) {
            this.handlers.harvestablesHandler.removeNotInRange(this.lpX, this.lpY);
            this.drawings.harvestablesDrawing.interpolate(
                this.handlers.harvestablesHandler.harvestableList,
                this.lpX,
                this.lpY,
                t
            );
        }

        if (this.handlers.mobsHandler && this.drawings.mobsDrawing) {
            this.drawings.mobsDrawing.interpolate(
                this.handlers.mobsHandler.mobsList,
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.playersHandler && this.drawings.playersDrawing) {
            this.drawings.playersDrawing.interpolate(
                this.handlers.playersHandler.getFilteredPlayers(),
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.chestsHandler && this.drawings.chestsDrawing) {
            this.drawings.chestsDrawing.interpolate(
                this.handlers.chestsHandler.chestsList,
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.wispCageHandler && this.drawings.wispCageDrawing) {
            this.drawings.wispCageDrawing.interpolate(
                this.handlers.wispCageHandler.cages,
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.mistsDungeonHandler && this.drawings.mistsDungeonDrawing) {
            this.drawings.mistsDungeonDrawing.interpolate(
                this.handlers.mistsDungeonHandler.portalList,
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.mobsHandler && this.drawings.mistsWispDrawing) {
            this.drawings.mistsWispDrawing.interpolate(
                this.handlers.mobsHandler.mistList,
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.fishingHandler && this.drawings.fishingDrawing) {
            this.drawings.fishingDrawing.interpolate(
                this.handlers.fishingHandler.fishes,
                this.lpX, this.lpY, t
            );
        }

        if (this.handlers.dungeonsHandler && this.drawings.dungeonsDrawing) {
            this.drawings.dungeonsDrawing.interpolate(
                this.handlers.dungeonsHandler.dungeonList,
                this.lpX,
                this.lpY,
                t
            );
        }

        this.previousTime = currentTime;
    }

    /**
     * Render phase - draw all entities
     */
    render() {
        this.canvasManager.clearDynamicLayers();

        const contextMap = this.contexts.mapCanvas;
        const context = this.contexts.drawCanvas;

        if (this.drawings.mapsDrawing && contextMap) {
            this.drawings.mapsDrawing.draw(contextMap, this.map);
        }

        // Cluster detection with caching (recalculated every CLUSTER_UPDATE_INTERVAL)
        let clustersForInfo = null;
        if (settingsSync.getBool('settingRadarResourceClusters') && context) {
            const currentTime = performance.now();
            const timeSinceLastUpdate = currentTime - this.lastClusterUpdate;

            if (!this.cachedClusters || timeSinceLastUpdate > this.CLUSTER_UPDATE_INTERVAL) {
                try {
                    const merged = this._collectClusterCandidates();

                    this.cachedClusters = this.drawingUtils.detectClusters(
                        merged,
                        settingsSync.getNumber('settingRadarClusterRadius'),
                        settingsSync.getNumber('settingRadarClusterMinSize')
                    );
                    this.lastClusterUpdate = currentTime;
                } catch (e) {
                    window.logger?.error(CATEGORIES.HARVESTABLES, 'cluster_compute_failed', e);
                }
            }

            clustersForInfo = this.cachedClusters;

            if (clustersForInfo) {
                for (const cluster of clustersForInfo) {
                    if (typeof this.drawingUtils?.drawClusterRingsFromCluster === 'function') {
                        this.drawingUtils.drawClusterRingsFromCluster(context, cluster);
                    } else if (typeof this.drawingUtils?.drawClusterIndicatorFromCluster === 'function') {
                        this.drawingUtils.drawClusterIndicatorFromCluster(context, cluster);
                    }
                }
            }
        }

        if (context) {
            if (this.drawings.harvestablesDrawing && this.handlers.harvestablesHandler) {
                this.drawings.harvestablesDrawing.invalidate(
                    context,
                    this.handlers.harvestablesHandler.harvestableList
                );
            }

            if (this.drawings.mobsDrawing && this.handlers.mobsHandler) {
                this.drawings.mobsDrawing.invalidate(
                    context,
                    this.handlers.mobsHandler.mobsList
                );
            }

            if (this.drawings.chestsDrawing && this.handlers.chestsHandler) {
                this.drawings.chestsDrawing.invalidate(
                    context,
                    this.handlers.chestsHandler.chestsList
                );
            }

            if (this.drawings.playersDrawing && this.handlers.playersHandler) {
                this.drawings.playersDrawing.invalidate(
                    context,
                    this.handlers.playersHandler.getFilteredPlayers()
                );
            }

            if (this.drawings.wispCageDrawing && this.handlers.wispCageHandler) {
                this.drawings.wispCageDrawing.draw(
                    context,
                    this.handlers.wispCageHandler.cages
                );
            }

            if (this.drawings.mistsDungeonDrawing && this.handlers.mistsDungeonHandler) {
                this.drawings.mistsDungeonDrawing.draw(
                    context,
                    this.handlers.mistsDungeonHandler.portalList
                );
            }

            if (this.drawings.mistsWispDrawing && this.handlers.mobsHandler) {
                this.drawings.mistsWispDrawing.invalidate(
                    context,
                    this.handlers.mobsHandler.mistList
                );
            }

            if (this.drawings.fishingDrawing && this.handlers.fishingHandler) {
                this.drawings.fishingDrawing.draw(
                    context,
                    this.handlers.fishingHandler.fishes
                );
            }

            if (this.drawings.dungeonsDrawing && this.handlers.dungeonsHandler) {
                this.drawings.dungeonsDrawing.draw(
                    context,
                    this.handlers.dungeonsHandler.dungeonList
                );
            }
        }

        if (clustersForInfo?.length && context) {
            for (const cluster of clustersForInfo) {
                try {
                    if (typeof this.drawingUtils?.drawClusterInfoBox === 'function') {
                        this.drawingUtils.drawClusterInfoBox(context, cluster);
                    } else if (typeof this.drawingUtils?.drawClusterIndicatorFromCluster === 'function') {
                        this.drawingUtils.drawClusterIndicatorFromCluster(context, cluster);
                    }
                } catch (e) {
                    window.logger?.error(CATEGORIES.HARVESTABLES, 'cluster_draw_failed', e);
                }
            }
        }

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
        if (settingsSync.getBool('settingRadarHudZoneInfo')) this.renderZoneInfo(ctx);
        if (settingsSync.getBool('settingRadarHudStats')) this.renderStatsBox(ctx);
        if (settingsSync.getBool('settingPlayersDetect')) this.renderPlayerList(ctx, this.pipMode);
        this.renderThreatBorder(ctx);
        this.renderFlashOverlay(ctx);
    }

    /**
     * Render compact detected players list for PiP mode
     * Draws at bottom of radar canvas, scales with canvas size
     * @param {CanvasRenderingContext2D} ctx - Canvas context
     * @param {boolean} pipMode - When true, only Enemy Faction & Hostile players are shown (Passive excluded)
     */
    renderPlayerList(ctx, pipMode = false) {
        if (!this.handlers.playersHandler) return;

        const playersByType = this.handlers.playersHandler.getPlayersByType();
        const allPlayers = pipMode
            ? [...playersByType.hostile, ...playersByType.faction]   // PiP: threat only, no passive
            : [...playersByType.hostile, ...playersByType.faction, ...playersByType.passive];

        if (allPlayers.length === 0) return;

        const canvasSize = ctx.canvas.width;
        const scale = Math.min(2.4, Math.max(0.6, canvasSize / 500));

        // Responsive sizing - card width grows slower than canvas to fit more at larger sizes
        const fontPx = Math.max(8, Math.round(11 * scale));
        const smallFontPx = Math.max(7, Math.round(9 * scale));
        const cardHeight = Math.round(50 * scale);
        // Base width 120px, grows with sqrt(scale) so it doesn't scale 1:1 with canvas
        const cardWidth = Math.min(canvasSize * 0.85, Math.round(120 + 60 * Math.sqrt(scale)));
        const cardGap = Math.max(4, Math.round(6 * scale));
        const padding = Math.max(6, Math.round(8 * scale));
        const radius = Math.max(4, Math.round(6 * scale));

        // Layout: horizontal row at bottom, centered
        const maxVisible = Math.min(
            allPlayers.length,
            Math.max(1, Math.floor((canvasSize - padding * 2) / (cardWidth + cardGap)))
        );

        const totalWidth = maxVisible * cardWidth + (maxVisible - 1) * cardGap;
        const startX = (canvasSize - totalWidth) / 2;
        const startY = canvasSize - cardHeight - padding;

        // Faction city -> player name colors
        // faction value: 0=passive, 1=Martlock, 2=Lymhurst, 3=Bridgewatch,
        // 4=Fort Sterling, 5=Thetford, 6=Caerleon, 255=hostile
        const FACTION_NAME_COLORS = {
            1: '#06b6d4',   // Martlock  - Cyan
            2: '#22c55e',   // Lymhurst  - Green
            3: '#f97316',   // Bridgewatch - Orange
            4: '#ffffff',   // Fort Sterling - White
            5: '#d946ef',   // Thetford  - Magenta
            6: '#000000',   // Caerleon  - Black
            255: '#f87171', // Hostile   - Red
        };

        // Faction indicator bar colors by type (kept for passive/hostile bars)
        const factionColors = {
            passive: '#a855f7',   // purple
            hostile: '#f87171'    // red
        };

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        let drawIndex = 0;
        const playerTypes = pipMode
            ? [
                {type: 'hostile', players: playersByType.hostile},
                {type: 'faction', players: playersByType.faction}
              ]
            : [
                {type: 'hostile', players: playersByType.hostile},
                {type: 'faction', players: playersByType.faction},
                {type: 'passive', players: playersByType.passive}
              ];

        for (const {type, players} of playerTypes) {
            for (const player of players) {
                if (drawIndex >= maxVisible) break;

                const x = startX + drawIndex * (cardWidth + cardGap);
                const y = startY;

                // Card background
                ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
                ctx.beginPath();
                ctx.roundRect(x, y, cardWidth, cardHeight, radius);
                ctx.fill();

                // Player name color by faction city
                let nameColor = '#fff';
                if (player.isFactionPlayer?.()) {
                    nameColor = FACTION_NAME_COLORS[player.faction] ?? '#fff';
                } else if (player.isHostile?.()) {
                    nameColor = FACTION_NAME_COLORS[255];
                } else {
                    nameColor = factionColors.passive; // passive - purple
                }

                const maxNameWidth = cardWidth - 16;
                const name = this._truncateText(ctx, player.nickname || 'Unknown', maxNameWidth);

                // Faction indicator bar (left edge) - type color, faction uses its city color
                let barColor = factionColors[type] || '#888';
                if (type === 'faction' && player.isFactionPlayer?.()) {
                    barColor = FACTION_NAME_COLORS[player.faction] ?? barColor;
                }
                ctx.fillStyle = barColor;
                ctx.beginPath();
                ctx.roundRect(x, y, 3, cardHeight, {topLeft: radius, bottomLeft: radius, topRight: 0, bottomRight: 0});
                ctx.fill();

                // Player name
                ctx.font = `bold ${fontPx}px monospace`;
                ctx.fillStyle = nameColor;
                ctx.fillText(name, x + cardWidth / 2, y + cardHeight * 0.3);

                // Guild/Alliance
                if (settingsSync.getBool('settingPlayersShowGuild')) {
                    const guild = player.guildName || player.allianceName;
                    if (guild) {
                        ctx.font = `${smallFontPx}px monospace`;
                        ctx.fillStyle = type === 'faction' ? '#60a5fa' : '#aaa';
                        const guildText = player.guildName ? `[${guild}]` : `<${guild}>`;
                        const truncatedGuild = this._truncateText(ctx, guildText, maxNameWidth);
                        ctx.fillText(truncatedGuild, x + cardWidth / 2, y + cardHeight * 0.55);
                    }
                }

                // Average IP
                if (settingsSync.getBool('settingPlayersShowTotalIp')) {
                    const avgIp = player.getAverageItemPower?.();
                    if (avgIp) {
                        ctx.font = `${smallFontPx}px monospace`;
                        ctx.fillStyle = '#fbbf24'; // amber
                        ctx.fillText(`IP ${avgIp}`, x + cardWidth / 2, y + cardHeight * 0.8);
                    }
                }

                // Mounted indicator
                if (settingsSync.getBool('settingPlayersShowMounted') && player.mounted) {
                    ctx.font = `${smallFontPx}px monospace`;
                    ctx.fillStyle = '#60a5fa';
                    ctx.fillText('🐎', x + cardWidth - 10, y + cardHeight * 0.2);
                }

                drawIndex++;
            }
            if (drawIndex >= maxVisible) break;
        }

        // Overflow indicator
        if (allPlayers.length > maxVisible) {
            ctx.font = `${smallFontPx}px monospace`;
            ctx.fillStyle = '#888';
            ctx.fillText(`+${allPlayers.length - maxVisible} more`, canvasSize / 2, startY + cardHeight / 2);
        }

        ctx.restore();
    }

    /**
     * Truncate text to fit within maxWidth
     */
    _truncateText(ctx, text, maxWidth) {
        if (ctx.measureText(text).width <= maxWidth) return text;
        let truncated = text;
        while (truncated.length > 1 && ctx.measureText(truncated + '…').width > maxWidth) {
            truncated = truncated.slice(0, -1);
        }
        return truncated + '…';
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
        const distances = [10, 20];
        const zoomLevel = this.drawingUtils.getZoomLevel();
        const pixelsPerMeter = (canvasSize / 60) * zoomLevel;

        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.lineWidth = 1;

        distances.forEach(dist => {
            const radius = dist * pixelsPerMeter;
            if (radius > center - 5) return;

            ctx.beginPath();
            ctx.arc(center, center, radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.font = '9px monospace';
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${dist}m`, center + radius + 4, center);
            ctx.setLineDash([4, 6]);
        });

        ctx.restore();
    }

    renderZoneInfo(ctx) {
        if (!this.map || this.map.id === -1) return;

        const zone = zonesDatabase.getZone(this.map.id);
        const zoneName = zone?.name || this.map.id;
        const tier = zone?.tier ? `T${zone.tier}` : '';
        const pvpType = zone?.pvpType || 'safe';

        const pvpStyles = {
            'black': {icon: '\u{1F480}', color: '#ff4444'},
            'red': {icon: '\u{2694}\uFE0F', color: '#ff8800'},
            'yellow': {icon: '\u{1F536}', color: '#ffff00'},
            'safe': {icon: '\u{1F6E1}\uFE0F', color: '#44ff44'}
        };
        const style = pvpStyles[pvpType] || pvpStyles.safe;

        const scale = Math.min(1, ctx.canvas.width / 500);
        const fontPx = Math.max(8, Math.round(11 * scale));
        const boxH = Math.round(22 * scale) + 4;
        const zoneText = `${zoneName}${tier ? ` (${tier})` : ''} ${style.icon}`;
        ctx.font = `bold ${fontPx}px monospace`;
        const textWidth = ctx.measureText(zoneText).width;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(10, 10, textWidth + 16, boxH);
        ctx.strokeStyle = style.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(10, 10, textWidth + 16, boxH);

        ctx.fillStyle = style.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(zoneText, 18, 16);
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

    _collectClusterCandidates() {
        const getSetting = key => settingsSync.getJSON(key);
        const staticList = (this.handlers.harvestablesHandler?.harvestableList || []).filter(h => {
            const entity = {name: h.stringType, tier: h.tier, enchantmentLevel: h.rareState};
            return isMobOrigin(h.mobileTypeId)
                ? shouldRenderLivingResource(entity, getSetting)
                : shouldRenderStaticResource(entity, getSetting);
        });
        const livingList = (this.handlers.mobsHandler?.mobsList || [])
            .filter(mob => mob.type === EnemyType.LivingHarvestable
                || mob.type === EnemyType.LivingSkinnable)
            .filter(mob => shouldRenderLivingResource(mob, getSetting));
        return staticList.concat(livingList);
    }
}

/**
 * Factory function to create RadarRenderer instance
 * @param {Object} dependencies - Handlers, drawings, settings, etc.
 * @returns {RadarRenderer}
 */
export function createRadarRenderer(dependencies) {
    return new RadarRenderer(dependencies);
}