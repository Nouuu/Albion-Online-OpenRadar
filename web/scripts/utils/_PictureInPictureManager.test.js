// synthetic: drives the PictureInPictureManager singleton directly, and the button of the page header it reports to.
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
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

describe('Picture in Picture button of the header', () => {
    const HEADER = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../internal/templates/layouts/header.gohtml'), 'utf8');
    let button;

    beforeEach(() => {
        document.body.innerHTML = `${HEADER}<main id="page-content" data-page="radar"></main>`;
        button = document.getElementById('pipToggleBtn');
        new Function(HEADER.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/import\([^)]*\)/, 'new Promise(() => {})'))();
        // The header script runs first, then the shipped icon script puts new elements in place of the icons
        const icon = button.querySelector('[data-lucide]');
        icon.replaceWith(Object.assign(document.createElement('b'), {id: icon.id}));
        button.querySelector('b').dataset.lucide = icon.dataset.lucide;
    });

    afterEach(() => {
        pictureInPictureManager.isActive = false;
        document.body.innerHTML = '';
    });

    const shown = () => [button.textContent.trim(), button.querySelector('[data-lucide]').dataset.lucide, button.classList.contains('btn-primary')];
    const REST = ['PiP Mode', 'picture-in-picture-2', false];
    const OPEN = ['Exit PiP', 'picture-in-picture', true];

    test('@verified 2026-12-26: words, icon and color follow the window', () => {
        expect(shown()).toEqual(REST);
        pictureInPictureManager.isActive = true;
        pictureInPictureManager.dispatchStatusEvent('started');
        expect(shown()).toEqual(OPEN);
        pictureInPictureManager.onPipClosed();
        expect(shown()).toEqual(REST);
    });

    test('@verified 2026-12-26: leaving the radar page closes the window and puts the button back at rest', () => {
        pictureInPictureManager.isActive = true;
        pictureInPictureManager.dispatchStatusEvent('started');
        pictureInPictureManager.destroy();
        expect(shown()).toEqual(REST);
    });
});
