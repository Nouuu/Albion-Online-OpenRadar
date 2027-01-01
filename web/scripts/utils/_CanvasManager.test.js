// synthetic: DOM-mocked canvases with a recording 2D context.
import {afterEach, beforeEach, describe, test, expect, vi} from 'vitest';
import sharp from 'sharp';
import {CanvasManager} from './CanvasManager.js';
import imageCache from './ImageCache.js';
import {createRecordingContext, installRecordingContext} from '../__fixtures__/recordingContext.js';

beforeEach(() => {
    document.body.innerHTML = '';
});

afterEach(() => vi.restoreAllMocks());

describe('Arrow of the player', () => {
    const PICTURE = {src: '/images/Resources/player_arrow.webp'};

    function managerOf(size) {
        const mgr = new CanvasManager();
        mgr.canvases.ourPlayerCanvas = {width: size, height: size};
        mgr.contexts.ourPlayerCanvas = createRecordingContext();
        return mgr;
    }

    test.each([[300, 12.6], [500, 21], [1000, 42], [1200, 50.4]])('synthetic: on a %i px radar the arrow sits at the center, %d px wide, with an even outline', (size, wide) => {
        vi.spyOn(imageCache, 'GetPreloadedImage').mockReturnValue(PICTURE);
        const mgr = managerOf(size);

        mgr.setHeading(90);

        const {calls, imageSmoothingQuality} = mgr.contexts.ourPlayerCanvas;
        expect(imageSmoothingQuality).toBe('high');
        expect(calls).toContainEqual(['translate', size / 2, size / 2]);
        expect(calls).toContainEqual(['drawImage', PICTURE, -wide / 2, -wide / 2, wide, wide]);
    });

    test('synthetic: a new radar size draws the arrow again at its new size, the same way', () => {
        vi.spyOn(imageCache, 'GetPreloadedImage').mockReturnValue(PICTURE);
        const mgr = managerOf(500);
        mgr.initialize();
        mgr.setHeading(90);
        const {calls} = mgr.contexts.ourPlayerCanvas;
        const before = calls.find(([name]) => name === 'rotate');
        calls.length = 0;
        mgr.canvases.ourPlayerCanvas.width = 300;

        window.dispatchEvent(new CustomEvent('canvasSizeChanged', {detail: {size: 300}}));

        expect(calls.find(([name]) => name === 'rotate')).toEqual(before);
        expect(calls.find(([name]) => name === 'drawImage').slice(2)).toEqual([-6.3, -6.3, 12.6, 12.6]);
        mgr.destroy();
    });

    test('synthetic: as soon as its picture is there the arrow shows, pointing to the top of the radar', async () => {
        const picture = vi.spyOn(imageCache, 'GetPreloadedImage').mockReturnValue(undefined);
        vi.spyOn(imageCache, 'preloadImageAndAddToList').mockImplementation(async () => { picture.mockReturnValue(PICTURE); });
        const mgr = managerOf(500);

        mgr.initialize();
        await Promise.resolve();

        const {calls} = mgr.contexts.ourPlayerCanvas;
        expect(calls.filter(([name]) => name === 'rotate')).toEqual([['rotate', 0]]);
        expect(calls.filter(([name]) => name === 'drawImage')).toHaveLength(1);
        mgr.destroy();
    });

    describe('turning', () => {
        const FRAME = 1 / 3;
        let mgr;

        beforeEach(() => {
            vi.spyOn(imageCache, 'GetPreloadedImage').mockReturnValue(PICTURE);
            mgr = managerOf(500);
        });

        const shown = () => mgr.contexts.ourPlayerCanvas.calls.filter(([name]) => name === 'rotate').map(([, angle]) => Math.round(angle * 1800 / Math.PI - 450) / 10);

        function turnFrom(first, ...headings) {
            mgr.setHeading(first);
            for (const heading of headings) {
                mgr.setHeading(heading);
                mgr.turnArrow(FRAME);
            }
            for (let frame = 0; frame < 30; frame++) mgr.turnArrow(FRAME);
            return shown();
        }

        test('synthetic: the first known heading shows at once', () => {
            mgr.setHeading(200);
            expect(shown()).toEqual([200]);
        });

        test.each([[350, 10, [350, 358.3, 366.7, 370]], [10, 350, [10, 1.7, -6.7, -10]]])('synthetic: from %i to %i degrees it turns 20 degrees past 0, in 3 frames of 33 ms, then is not drawn again', (from, to, angles) => {
            expect(turnFrom(from, to)).toEqual(angles);
        });

        test('synthetic: a half turn keeps its side, even when the next heading falls on the other side', () => {
            const angles = turnFrom(90, 270.5, 269.5);
            const steps = angles.slice(1).map((angle, i) => Math.sign(angle - angles[i]));
            expect(new Set(steps).size).toBe(1);
            expect((angles.at(-1) + 360) % 360).toBe(269.5);
        });

        test('synthetic: a new heading on the way goes on from the angle shown', () => {
            const angles = turnFrom(0, 30, 60);
            expect(Math.max(...angles.slice(1).map((angle, i) => angle - angles[i]))).toBeLessThan(25);
            expect(angles.at(-1)).toBe(60);
        });
    });

    test('the picture points up: narrow at the top, wide at the bottom', async () => {
        const {data, info} = await sharp('web/images/Resources/player_arrow.webp').extractChannel('alpha').raw().toBuffer({resolveWithObject: true});
        const inkOfRow = y => data.subarray(y * info.width, (y + 1) * info.width).filter(alpha => alpha > 128).length;

        expect([info.width, info.height]).toEqual([128, 128]);
        expect(inkOfRow(16)).toBeLessThan(inkOfRow(96) / 3);
    });
});

describe('CanvasManager canvasSizeChanged listener', () => {
    test('synthetic: only draws the arrow again and leaves the bitmaps to the panel', () => {
        const getContext = installRecordingContext();
        vi.spyOn(imageCache, 'GetPreloadedImage').mockReturnValue({});
        document.body.innerHTML = ['mapCanvas', 'drawCanvas', 'ourPlayerCanvas', 'uiCanvas']
            .map(id => `<canvas id="${id}" width="500" height="500"></canvas>`).join('');
        const mgr = new CanvasManager();
        mgr.initialize();
        const {calls} = mgr.contexts.ourPlayerCanvas;
        calls.length = 0;

        window.dispatchEvent(new CustomEvent('canvasSizeChanged', {detail: {size: 300}}));

        expect(Object.values(mgr.canvases).map(canvas => [canvas.width, canvas.height]))
            .toEqual(Array(4).fill([500, 500]));
        expect(calls.filter(([name]) => name === 'drawImage')).toHaveLength(1);
        mgr.destroy();
        getContext.mockRestore();
    });
});
