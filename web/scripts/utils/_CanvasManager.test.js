// synthetic: DOM-mocked canvases with a recording 2D context.
import {beforeEach, describe, test, expect, vi} from 'vitest';
import {createCanvasManager} from './CanvasManager.js';
import {installRecordingContext} from '../__fixtures__/recordingContext.js';

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('CanvasManager.setupOurPlayerCanvas', () => {
    test.each([[343, 3.5], [500, 5], [1000, 10]])('@verified 2026-12-25: on a %i px radar the blue dot sits at the centre with a radius of %d', (size, radius) => {
        const op = {width: size, height: size};
        const ctx = {
            clearRect: vi.fn(),
            beginPath: vi.fn(),
            arc: vi.fn(),
            fill: vi.fn(),
            fillStyle: ''
        };

        const mgr = createCanvasManager();
        mgr.canvases.ourPlayerCanvas = op;
        mgr.contexts.ourPlayerCanvas = ctx;

        mgr.setupOurPlayerCanvas();

        expect(ctx.arc).toHaveBeenCalledWith(size / 2, size / 2, radius, 0, 2 * Math.PI);
    });
});

describe('CanvasManager canvasSizeChanged listener', () => {
    test('@verified 2026-09-24: only redraws the player dot and leaves the bitmaps to the panel', () => {
        const getContext = installRecordingContext();
        document.body.innerHTML = ['mapCanvas', 'drawCanvas', 'ourPlayerCanvas', 'uiCanvas']
            .map(id => `<canvas id="${id}" width="500" height="500"></canvas>`).join('');
        const mgr = createCanvasManager();
        mgr.initialize();
        const dot = mgr.getContext('ourPlayerCanvas');
        dot.calls.length = 0;

        window.dispatchEvent(new CustomEvent('canvasSizeChanged', {detail: {size: 300}}));

        expect(Object.values(mgr.getAllCanvases()).map(canvas => [canvas.width, canvas.height]))
            .toEqual(Array(4).fill([500, 500]));
        expect(dot.calls).toContainEqual(['arc', 250, 250, 5, 0, 2 * Math.PI]);
        mgr.destroy();
        getContext.mockRestore();
    });
});
