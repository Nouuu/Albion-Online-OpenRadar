// synthetic: hand-built WebSocket batches fed to the queue, frames flushed by hand.
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import settingsSync from './SettingsSync.js';
import {WebSocketEventQueue} from './WebSocketEventQueue.js';

function event(code, id, value) {
    return {code: 'event', dictionary: {parameters: {0: id, 1: value, 252: code}}};
}

function batch(...messages) {
    return JSON.stringify({type: 'batch', messages});
}

describe('WebSocketEventQueue', () => {
    let queue;
    let delivered;

    beforeEach(() => {
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        settingsSync.remove('settingDebugWsCoalescing');
        delivered = [];
        queue = new WebSocketEventQueue();
        queue.setFlushCallback((type, params) => delivered.push(`${params[252]}:${params[0]}:${params[1]}`));
    });

    afterEach(() => {
        queue.destroy();
        vi.unstubAllGlobals();
        settingsSync.remove('settingDebugWsCoalescing');
    });

    test('coalescing keeps the latest move, health and regeneration event per entity in a frame', () => {
        queue.queueRawMessage(batch(
            event(3, 1, 'a'), event(3, 1, 'b'), event(3, 1, 'c'),
            event(6, 1, 'a'), event(6, 1, 'b'),
            event(91, 1, 'a'), event(91, 1, 'b'),
            event(3, 2, 'a'), event(6, 2, 'a'),
        ));
        queue.flush();
        expect(delivered.sort()).toEqual(['3:1:c', '3:2:a', '6:1:b', '6:2:a', '91:1:b']);
    });

    test('other events are never merged', () => {
        queue.queueRawMessage(batch(event(1, 1, 'a'), event(1, 1, 'b')));
        queue.flush();
        expect(delivered).toEqual(['1:1:a', '1:1:b']);
    });

    test('health and regeneration updates of consecutive frames all reach the router', () => {
        for (const value of ['a', 'b', 'c']) {
            queue.queueRawMessage(batch(event(6, 1, value), event(91, 1, value)));
            queue.flush();
        }
        expect(delivered).toEqual(['6:1:a', '91:1:a', '6:1:b', '91:1:b', '6:1:c', '91:1:c']);
    });

    test('coalescing stays on by default without the settingsSync global', () => {
        vi.stubGlobal('settingsSync', undefined);
        queue.queueRawMessage(batch(event(3, 1, 'a'), event(3, 1, 'b')));
        queue.flush();
        expect(delivered).toEqual(['3:1:b']);
    });

    test('turning coalescing off delivers every move', () => {
        settingsSync.setBool('settingDebugWsCoalescing', false);
        queue.queueRawMessage(batch(event(3, 1, 'a'), event(3, 1, 'b')));
        queue.flush();
        expect(delivered).toEqual(['3:1:a', '3:1:b']);
    });

    test('flushes queued events on a timer while the document is hidden', () => {
        const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        Object.defineProperty(document, 'hidden', {configurable: true, value: true});

        try {
            queue.queueRawMessage(batch(event(3, 1, 'hidden')));

            expect(requestAnimationFrame).not.toHaveBeenCalled();
            expect(delivered).toEqual([]);

            vi.advanceTimersByTime(100);

            expect(delivered).toEqual(['3:1:hidden']);
        } finally {
            vi.useRealTimers();
            if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor);
            else delete document.hidden;
        }
    });

    test('moves a pending animation-frame flush to a timer when the document becomes hidden', () => {
        const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());

        try {
            queue.queueRawMessage(batch(event(3, 1, 'pip')));
            expect(requestAnimationFrame).toHaveBeenCalledOnce();

            Object.defineProperty(document, 'hidden', {configurable: true, value: true});
            document.dispatchEvent(new Event('visibilitychange'));
            vi.advanceTimersByTime(100);

            expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
            expect(delivered).toEqual(['3:1:pip']);
        } finally {
            vi.useRealTimers();
            if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor);
            else delete document.hidden;
        }
    });

    test('flushes queued events immediately when the document becomes visible', () => {
        const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
        Object.defineProperty(document, 'hidden', {configurable: true, value: true});

        try {
            queue.queueRawMessage(batch(event(3, 1, 'resumed')));
            Object.defineProperty(document, 'hidden', {configurable: true, value: false});
            document.dispatchEvent(new Event('visibilitychange'));

            expect(delivered).toEqual(['3:1:resumed']);
        } finally {
            if (hiddenDescriptor) Object.defineProperty(document, 'hidden', hiddenDescriptor);
            else delete document.hidden;
        }
    });
});
