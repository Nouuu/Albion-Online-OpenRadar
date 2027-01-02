import {CATEGORIES} from "../constants/LoggerConstants.js";
import {PLAYER_ARROW} from "../constants/RadarPictures.js";
import imageCache from "./ImageCache.js";

const ARROW_SIZE = 17;
const RADAR_TURN = 45;
const TURN_MS = 80;
const STEP_MS = 100;

function shortestTurn(from, to) {
    return ((to - from) % 360 + 540) % 360 - 180;
}

export class CanvasManager {
    constructor() {
        this.canvases = {};
        this.contexts = {};
        this._onCanvasSizeChanged = null;
        this.heading = null;
        this.shownHeading = -RADAR_TURN;
        this.stepsLeft = 0;
    }

    /**
     * Initialize all canvas elements and their 2D contexts
     * @returns {Object} Object containing all canvases and contexts
     */
    initialize() {
        const canvasIds = [
            'mapCanvas',
            'drawCanvas',
            'ourPlayerCanvas',
            'uiCanvas'
        ];

        canvasIds.forEach(id => {
            const canvas = document.getElementById(id);
            if (!canvas) {
                window.logger?.error(CATEGORIES.MAP, 'CanvasManagerInitialize', `Canvas element not found: ${id}`);
                return;
            }

            this.canvases[id] = canvas;
            this.contexts[id] = canvas.getContext('2d');
        });

        imageCache.preloadImageAndAddToList(PLAYER_ARROW, 'Resources')
            .then(() => this.setupOurPlayerCanvas())
            .catch(error => window.logger?.warn(CATEGORIES.SYSTEM, 'item_load_failed', {src: PLAYER_ARROW, error: error?.message}));

        if (this._onCanvasSizeChanged) {
            window.removeEventListener('canvasSizeChanged', this._onCanvasSizeChanged);
        }

        this._onCanvasSizeChanged = () => this.setupOurPlayerCanvas();
        window.addEventListener('canvasSizeChanged', this._onCanvasSizeChanged);

        return {
            canvases: this.canvases,
            contexts: this.contexts
        };
    }

    setHeading(heading) {
        if (heading === this.heading) return;
        const isFirst = this.heading === null;
        this.heading = heading;
        if (isFirst) {
            this.shownHeading = heading;
            this.setupOurPlayerCanvas();
            return;
        }
        this.stepsLeft = TURN_MS / STEP_MS;
    }

    turnArrow(t) {
        if (this.stepsLeft <= 0) return;
        const share = Math.min(1, t / this.stepsLeft);
        this.shownHeading += shortestTurn(this.shownHeading, this.heading) * share;
        this.stepsLeft -= t;
        this.setupOurPlayerCanvas();
    }

    setupOurPlayerCanvas() {
        const ourPlayerCanvas = this.canvases.ourPlayerCanvas;
        const contextOurPlayer = this.contexts.ourPlayerCanvas;

        if (!ourPlayerCanvas || !contextOurPlayer) return;

        contextOurPlayer.clearRect(0, 0, ourPlayerCanvas.width, ourPlayerCanvas.height);

        const arrow = imageCache.GetPreloadedImage(PLAYER_ARROW, 'Resources');
        if (!arrow) return;

        const center = ourPlayerCanvas.width / 2;
        const size = ARROW_SIZE * ourPlayerCanvas.width / 500;
        contextOurPlayer.save();
        contextOurPlayer.imageSmoothingQuality = 'high';
        contextOurPlayer.translate(center, center);
        contextOurPlayer.rotate((this.shownHeading + RADAR_TURN) * Math.PI / 180);
        contextOurPlayer.drawImage(arrow, -size / 2, -size / 2, size, size);
        contextOurPlayer.restore();
    }

    /**
     * Clear specific canvas layers
     * @param {Array<string>} layerIds - Array of canvas IDs to clear
     */
    clearLayers(layerIds) {
        layerIds.forEach(id => {
            const canvas = this.canvases[id];
            const context = this.contexts[id];
            if (canvas && context) {
                context.clearRect(0, 0, canvas.width, canvas.height);
            }
        });
    }

    /**
     * Clear all dynamic layers (called every frame)
     */
    clearDynamicLayers() {
        this.clearLayers(['mapCanvas', 'drawCanvas', 'uiCanvas']);
    }

    /**
     * Cleanup resources and remove event listeners
     * Called when radar is destroyed to prevent memory leaks
     */
    destroy() {
        if (this._onCanvasSizeChanged) {
            window.removeEventListener('canvasSizeChanged', this._onCanvasSizeChanged);
            this._onCanvasSizeChanged = null;
        }
        this.canvases = {};
        this.contexts = {};
    }
}
