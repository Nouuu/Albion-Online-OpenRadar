// synthetic: a fake WebSocket behind the real logger and settings
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

class FakeSocket {
    static OPEN = 1;
    static all = [];

    constructor() {
        this.listeners = {};
        this.readyState = 0;
        this.sent = [];
        this.closed = false;
        FakeSocket.all.push(this);
    }

    addEventListener(type, listener) { this.listeners[type] = listener; }
    removeEventListener(type) { delete this.listeners[type]; }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() { this.closed = true; }
    open() { this.readyState = 1; this.listeners.open(); }
}

describe('connection that saves the browser logs on the radar PC', () => {
    let settingsSync;

    async function openPage(saving) {
        localStorage.clear();
        if (saving) localStorage.setItem('settingLogToServer', 'true');
        ({default: settingsSync} = await import('./utils/SettingsSync.js'));
        await import('./logger.js');
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.resetModules();
        FakeSocket.all = [];
        vi.stubGlobal('WebSocket', FakeSocket);
    });

    afterEach(() => {
        settingsSync.destroy();
        vi.useRealTimers();
        vi.unstubAllGlobals();
        localStorage.clear();
        delete window.logger;
    });

    test('@verified 2026-12-26: stays closed while the option is off, since the server sends all game traffic to every connection', async () => {
        await openPage(false);
        await vi.advanceTimersByTimeAsync(60000);
        expect(FakeSocket.all).toHaveLength(0);
    });

    test('@verified 2026-12-26: opens with the page when the option is on, and sends the logs every 5 seconds', async () => {
        await openPage(true);
        expect(FakeSocket.all).toHaveLength(1);
        FakeSocket.all[0].open();
        window.logger.error('MAP', 'Broken', {why: 'test'});
        await vi.advanceTimersByTimeAsync(5000);
        expect(FakeSocket.all[0].sent).toMatchObject([{type: 'logs', logs: [{level: 'ERROR', event: 'Broken'}]}]);
    });

    test('@verified 2026-12-26: follows the option without a reload, and sends what is waiting before it closes', async () => {
        await openPage(false);
        settingsSync.setBool('settingLogToServer', true);
        expect(FakeSocket.all).toHaveLength(1);
        FakeSocket.all[0].open();
        window.logger.error('MAP', 'Last', {});
        settingsSync.setBool('settingLogToServer', false);
        expect(FakeSocket.all[0].sent).toMatchObject([{logs: [{event: 'Last'}]}]);
        expect(FakeSocket.all[0].closed).toBe(true);
        await vi.advanceTimersByTimeAsync(60000);
        expect(FakeSocket.all).toHaveLength(1);
    });
});
