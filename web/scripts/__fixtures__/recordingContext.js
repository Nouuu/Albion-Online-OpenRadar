import {vi} from 'vitest';

const LOGGED_METHODS = [
    'arc', 'beginPath', 'clearRect', 'closePath', 'drawImage', 'fill', 'fillRect', 'fillText',
    'lineTo', 'moveTo', 'quadraticCurveTo', 'rect', 'restore', 'rotate', 'roundRect', 'save', 'scale', 'setLineDash',
    'stroke', 'strokeRect', 'translate',
];

export function createRecordingContext(canvas) {
    const calls = [];
    const ctx = {
        canvas,
        calls,
        font: '',
        _fillStyle: '',
        _strokeStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        textAlign: 'start',
        textBaseline: 'alphabetic',
        shadowColor: '',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        globalAlpha: 1,
        measureText: text => ({width: String(text).length * 0.6 * parseFloat(ctx.font.match(/([\d.]+)px/)?.[1] ?? 10)}),
        createLinearGradient: () => ({addColorStop() {}}),
createRadialGradient: () => ({addColorStop() {}}),
        get fillStyle() { return this._fillStyle; },
        set fillStyle(v) { this._fillStyle = v; calls.push(['fillStyle', v]); },
        get strokeStyle() { return this._strokeStyle; },
        set strokeStyle(v) { this._strokeStyle = v; calls.push(['strokeStyle', v]); },
    };
    for (const name of LOGGED_METHODS) {
        ctx[name] = (...args) => calls.push([name, ...args]);
    }
    return ctx;
}

export function installRecordingContext() {
    return vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockImplementation(function () { return createRecordingContext(this); });
}
