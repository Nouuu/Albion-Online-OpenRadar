// synthetic: a fake WebSocket that opens or closes on demand
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    static all = [];

    constructor() {
        this.listeners = {};
        this.readyState = 3;
        this.at = Date.now();
        FakeSocket.all.push(this);
    }

    addEventListener(type, listener) { this.listeners[type] = listener; }
    removeEventListener(type) { delete this.listeners[type]; }
    close() {}
}

describe('reconnection to the radar', () => {
    let manager;

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.resetModules();
        FakeSocket.all = [];
        vi.stubGlobal('WebSocket', FakeSocket);
        manager = await import('./WebSocketManager.js');
    });

    afterEach(() => {
        manager.disconnect();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    async function failures(count) {
        const from = FakeSocket.all.length - 1;
        for (let i = 0; i < count; i++) {
            FakeSocket.all.at(-1).listeners.close();
            await vi.advanceTimersToNextTimerAsync();
        }
        return FakeSocket.all.slice(from + 1).map((socket, i) => socket.at - FakeSocket.all[from + i].at);
    }

    test('@verified 2026-12-26: each failed try waits twice as long, up to 30 seconds', async () => {
        manager.connect();
        expect(await failures(7)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    });

    test('@verified 2026-12-26: a connection that opens starts the waits over', async () => {
        manager.connect();
        await failures(4);
        FakeSocket.all.at(-1).listeners.open();
        expect(await failures(2)).toEqual([1000, 2000]);
    });

    test('@verified 2026-12-26: leaving the radar page and coming back starts the waits over', async () => {
        manager.connect();
        await failures(4);
        manager.disconnect();
        expect(vi.getTimerCount()).toBe(0);
        manager.connect();
        expect(await failures(2)).toEqual([1000, 2000]);
    });
});
