// synthetic: drives the PictureInPictureManager singleton's compositeFrame directly with a recording context.
import {afterEach, beforeEach, describe, expect, test} from 'vitest';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import pictureInPictureManager from './PictureInPictureManager.js';

const SIZE = 500;

function makeCanvases() {
    return {
        mapCanvas: {width: SIZE, height: SIZE},
        drawCanvas: {width: SIZE, height: SIZE},
        ourPlayerCanvas: {width: SIZE, height: SIZE},
        uiCanvas: {width: SIZE, height: SIZE},
    };
}

describe('PictureInPictureManager.compositeFrame', () => {
    let ctx;
    let canvases;

    beforeEach(() => {
        localStorage.clear();
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        ctx = createRecordingContext(canvas);
        canvases = makeCanvases();

        pictureInPictureManager.pipCanvas = canvas;
        pictureInPictureManager.pipCtx = ctx;
        pictureInPictureManager.size = SIZE;
        pictureInPictureManager.canvasManager = {canvases};
    });

    afterEach(() => {
        pictureInPictureManager.pipCanvas = null;
        pictureInPictureManager.pipCtx = null;
        pictureInPictureManager.canvasManager = null;
    });

    test('@verified 2026-09-25: clears then draws the map, draw, player and UI layers in canvas layer order', () => {
        pictureInPictureManager.compositeFrame();

        expect(ctx.calls).toEqual([
            ['clearRect', 0, 0, SIZE, SIZE],
            ['drawImage', canvases.mapCanvas, 0, 0],
            ['drawImage', canvases.drawCanvas, 0, 0],
            ['drawImage', canvases.ourPlayerCanvas, 0, 0],
            ['drawImage', canvases.uiCanvas, 0, 0],
        ]);
    });

    test('@verified 2026-10-10: a 358 px source on a 500 px PiP canvas resizes the canvas and clears 358', () => {
        const narrow = 358;
        Object.values(canvases).forEach(canvas => {
            canvas.width = narrow;
            canvas.height = narrow;
        });

        pictureInPictureManager.compositeFrame();

        expect([pictureInPictureManager.pipCanvas.width, pictureInPictureManager.pipCanvas.height]).toEqual([narrow, narrow]);
        expect(pictureInPictureManager.size).toBe(narrow);
        expect(ctx.calls[0]).toEqual(['clearRect', 0, 0, narrow, narrow]);
    });
});

describe('PictureInPictureManager.createVideoElement', () => {
    afterEach(() => {
        pictureInPictureManager.videoElement?.remove();
        pictureInPictureManager.videoElement = null;
    });

    test('@verified 2026-10-10: the hidden video is pinned to the top left so it adds no page scroll', () => {
        pictureInPictureManager.createVideoElement();
        const style = pictureInPictureManager.videoElement.style;
        expect([style.position, style.top, style.left]).toEqual(['absolute', '0px', '0px']);
        expect([style.opacity, style.pointerEvents]).toEqual(['0', 'none']);
    });
});

describe('PictureInPictureManager with player list integration', () => {
    let ctx;
    let canvases;
    let pipCanvas;

    beforeEach(() => {
        localStorage.clear();
        pipCanvas = document.createElement('canvas');
        pipCanvas.width = SIZE;
        pipCanvas.height = SIZE;
        ctx = createRecordingContext(pipCanvas);
        canvases = makeCanvases();

        pictureInPictureManager.pipCanvas = pipCanvas;
        pictureInPictureManager.pipCtx = ctx;
        pictureInPictureManager.size = SIZE;
        pictureInPictureManager.canvasManager = {canvases};
    });

    afterEach(() => {
        pictureInPictureManager.pipCanvas = null;
        pictureInPictureManager.pipCtx = null;
        pictureInPictureManager.canvasManager = null;
    });

    // @verified 2026-12-16: PiP composite includes player list from uiCanvas
    test('compositeFrame includes uiCanvas which contains player list', () => {
        // Draw something on uiCanvas to simulate player list
        const uiCtx = createRecordingContext(canvases.uiCanvas);
        uiCtx.fillStyle = '#f87171';
        uiCtx.fillRect(100, 400, 100, 50); // Simulated player card

        // Composite to PiP
        pictureInPictureManager.compositeFrame();

        // Verify uiCanvas was drawn (includes our player list drawing)
        const drawImageCalls = ctx.calls.filter(c => c[0] === 'drawImage');
        const uiCanvasDraw = drawImageCalls.find(c => c[1] === canvases.uiCanvas);
        expect(uiCanvasDraw).toBeDefined();
        expect(uiCanvasDraw).toEqual(['drawImage', canvases.uiCanvas, 0, 0]);
    });

    // @verified 2026-12-16: PiP resizes correctly when radar canvas size changes
    test('compositeFrame resizes PiP canvas when radar size changes', () => {
        const newSize = 358;
        Object.values(canvases).forEach(canvas => {
            canvas.width = newSize;
            canvas.height = newSize;
        });

        pictureInPictureManager.compositeFrame();

        expect([pictureInPictureManager.pipCanvas.width, pictureInPictureManager.pipCanvas.height]).toEqual([newSize, newSize]);
        expect(pictureInPictureManager.size).toBe(newSize);
    });
});
