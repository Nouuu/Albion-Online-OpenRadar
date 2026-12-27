import {CATEGORIES} from "../constants/LoggerConstants.js";

export class CanvasManager {
    constructor() {
        this.canvases = {};
        this.contexts = {};
        this._onCanvasSizeChanged = null;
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

    /**
     * Setup the local player canvas with static blue dot at center
     */
    setupOurPlayerCanvas() {
        const ourPlayerCanvas = this.canvases.ourPlayerCanvas;
        const contextOurPlayer = this.contexts.ourPlayerCanvas;

        if (!ourPlayerCanvas || !contextOurPlayer) return;

        contextOurPlayer.clearRect(0, 0, ourPlayerCanvas.width, ourPlayerCanvas.height);

        const center = ourPlayerCanvas.width / 2;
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
