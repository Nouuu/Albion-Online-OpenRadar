import {CATEGORIES} from "../constants/LoggerConstants.js";
import imageCache from "./ImageCache.js";

const ARROW = '/images/Resources/player_arrow.webp';
const ARROW_SIZE = 21;
const RADAR_TURN = 45;
const STEPS_TO_TURN = 1.5;

function shortestTurn(from, to) {
    return ((to - from) % 360 + 540) % 360 - 180;
}

export class CanvasManager {
    constructor() {
        this.canvases = {};
        this.contexts = {};
        this._onCanvasSizeChanged = null;
        this.heading = null;
        this.shownHeading = null;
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

        this.setupOurPlayerCanvas();
        imageCache.preloadImageAndAddToList(ARROW, 'Resources')
            .then(() => this.setupOurPlayerCanvas())
            .catch(error => window.logger?.warn(CATEGORIES.SYSTEM, 'item_load_failed', {src: ARROW, error: error?.message}));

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
        this.heading = heading;
        if (this.shownHeading === null) {
            this.shownHeading = heading;
            this.setupOurPlayerCanvas();
            return;
        }
        this.stepsLeft = STEPS_TO_TURN;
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

        const center = ourPlayerCanvas.width / 2;
        const arrow = imageCache.GetPreloadedImage(ARROW, 'Resources');
        if (arrow && this.shownHeading !== null) {
            const size = ARROW_SIZE * ourPlayerCanvas.width / 500;
            contextOurPlayer.save();
            contextOurPlayer.imageSmoothingQuality = 'high';
            contextOurPlayer.translate(center, center);
            contextOurPlayer.rotate((this.shownHeading + RADAR_TURN) * Math.PI / 180);
            contextOurPlayer.drawImage(arrow, -size / 2, -size / 2, size, size);
            contextOurPlayer.restore();
            return;
        }

        contextOurPlayer.fillStyle = 'blue';
        contextOurPlayer.beginPath();
        contextOurPlayer.arc(center, center, ourPlayerCanvas.width / 100, 0, 2 * Math.PI);
        contextOurPlayer.fill();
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
