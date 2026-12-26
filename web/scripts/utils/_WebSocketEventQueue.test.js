// synthetic: hand-built WebSocket batches fed to the queue, frames flushed by hand.
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import settingsSync from './SettingsSync.js';
import {WebSocketEventQueue} from './WebSocketEventQueue.js';

function event(code, id, value) {
    return {code: 'event', dictionary: {parameters: {0: id, 1: value, 252: code}}};
}

function response(operation) {
    return {code: 'response', dictionary: {parameters: {253: operation}}};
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

    // synthetic: the browser runs no animation frame while the tab is hidden
    describe('hidden or minimized tab', () => {
        const hide = hidden => Object.defineProperty(document, 'hidden', {value: hidden, configurable: true});

        afterEach(() => delete document.hidden);

        test('@verified 2026-12-26: events are delivered as they arrive, and none pile up', () => {
            hide(true);
            queue.queueRawMessage(batch(event(29, 1, 'player'), event(1, 1, 'left')));
            expect(delivered).toEqual(['29:1:player', '1:1:left']);
            expect(queue.eventQueue.size).toBe(0);
        });

        test('@verified 2026-12-26: events that were waiting for a frame when the tab got hidden go first', () => {
            queue.queueRawMessage(batch(event(29, 1, 'a')));
            hide(true);
            queue.queueRawMessage(batch(event(1, 1, 'b')));
            expect(delivered).toEqual(['29:1:a', '1:1:b']);
        });

        test('@verified 2026-12-26: the spawns of a new zone still wait for the Join response', () => {
            hide(true);
            queue.queueRawMessage(batch(response(0), event(123, 1, 'mob')));
            expect(delivered).not.toContain('123:1:mob');
            queue.queueRawMessage(batch(response(2)));
            expect(delivered.at(-1)).toBe('123:1:mob');
        });
    });

    describe('a message the radar cannot handle', () => {
        const failOn = code => (type, params) => {
            if ((params[252] ?? params[253]) === code) throw new Error('shape changed');
            delivered.push(params[252] ?? params[253]);
        };

        beforeEach(() => vi.stubGlobal('logger', {warn: vi.fn(), error: vi.fn()}));

        test('@verified 2026-12-26: the events around it are delivered once, and it is not tried again', () => {
            queue.setFlushCallback(failOn(29));
            queue.queueRawMessage(batch(event(1, 1), event(29, 2), event(123, 3)));
            queue.flush();
            queue.flush();
            expect(delivered).toEqual([1, 123]);
            expect(window.logger.error).toHaveBeenCalledExactlyOnceWith('NETWORK', 'MessageHandlerFailed', {messageType: 'event', code: 29, error: 'shape changed'});
        });

        test('@verified 2026-12-26: a response that fails does not drop the rest of its batch', () => {
            queue.setFlushCallback(failOn(41));
            queue.queueRawMessage(batch(response(41), event(123, 3)));
            queue.flush();
            expect(delivered).toEqual([123]);
            expect(window.logger.warn).not.toHaveBeenCalled();
        });
    });

    describe('zone entry: a new connection (operation 0) opens, the first spawns arrive, then the Join response (operation 2)', () => {
        beforeEach(() => {
            vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
            queue.setFlushCallback((type, params) => delivered.push(type === 'event' ? `spawn ${params[0]}` : `operation ${params[253]}`));
        });

        afterEach(() => vi.useRealTimers());

        test('@verified 2026-12-25: spawns received before the Join response are delivered after it, even when a frame passes in between', () => {
            queue.queueRawMessage(batch(response(0)));
            queue.queueRawMessage(batch(event(123, 1, 'mob'), event(29, 2, 'player')));
            queue.flush();
            expect(delivered).toEqual(['operation 0']);

            queue.queueRawMessage(batch(event(40, 3, 'node'), response(2)));
            expect(delivered).toEqual(['operation 0', 'operation 2', 'spawn 1', 'spawn 2', 'spawn 3']);
        });

        test('@verified 2026-12-25: events of the old zone still waiting for a frame are delivered before the new connection opens', () => {
            queue.queueRawMessage(batch(event(123, 1, 'old zone'), response(0)));
            expect(delivered).toEqual(['spawn 1', 'operation 0']);
        });

        test('@verified 2026-12-25: events flow frame by frame again after the Join response', () => {
            queue.queueRawMessage(batch(response(0), response(2), event(123, 1, 'mob')));
            expect(delivered).toEqual(['operation 0', 'operation 2']);
            queue.flush();
            expect(delivered).toEqual(['operation 0', 'operation 2', 'spawn 1']);
        });

        test('@verified 2026-12-25: a zone entered less than 5 seconds after the previous one holds its spawns until its own Join response', () => {
            queue.queueRawMessage(batch(response(0), response(2)));
            vi.advanceTimersByTime(4960);
            queue.queueRawMessage(batch(response(0), event(123, 1, 'mob')));
            vi.advanceTimersByTime(60);
            expect(delivered).toEqual(['operation 0', 'operation 2', 'operation 0']);
        });

        test('@verified 2026-12-25: a second connection opened before any Join response delivers the events of the first and keeps one timer', () => {
            queue.queueRawMessage(batch(response(0), event(123, 1, 'mob'), response(0)));
            expect(delivered).toEqual(['operation 0', 'spawn 1', 'operation 0']);
            expect(vi.getTimerCount()).toBe(1);
        });

        test('@verified 2026-12-25: a connection that never joins stops holding events after 5 seconds', () => {
            queue.queueRawMessage(batch(response(0), event(123, 1, 'mob')));
            vi.advanceTimersByTime(4999);
            queue.flush();
            expect(delivered).toEqual(['operation 0']);

            vi.advanceTimersByTime(1);
            expect(delivered).toEqual(['operation 0', 'spawn 1']);
        });

        test('@verified 2026-12-25: destroying the queue while it holds events leaves no timer and delivers nothing', () => {
            queue.queueRawMessage(batch(response(0), event(123, 1, 'mob')));
            queue.destroy();
            expect(vi.getTimerCount()).toBe(0);
            expect(delivered).toEqual(['operation 0']);
        });
    });
});
