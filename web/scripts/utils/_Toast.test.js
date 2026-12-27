// synthetic: toasts shown under fake timers
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

const shown = () => [...document.querySelectorAll('#toast-container > *')].map(toast => toast.querySelector('span').textContent);

describe('toasts', () => {
    beforeEach(async () => {
        vi.useFakeTimers();
        vi.resetModules();
        document.body.innerHTML = '';
        await import('./Toast.js');
    });

    afterEach(() => {
        vi.useRealTimers();
        delete window.toast;
    });

    test('@verified 2026-12-26: two toasts of the same millisecond both leave', async () => {
        window.toast.error('Could not load the Mobs data');
        window.toast.error('Could not load the Zones data');
        expect(shown()).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(3200);
        expect(shown()).toEqual([]);
    });

    test('@verified 2026-12-26: toasts that leave close together take none of the others with them', async () => {
        window.toast.success('first');
        await vi.advanceTimersByTimeAsync(50);
        window.toast.success('second');
        await vi.advanceTimersByTimeAsync(350);
        window.toast.success('third');
        await vi.advanceTimersByTimeAsync(2900);
        expect(shown()).toEqual(['third']);
        await vi.advanceTimersByTimeAsync(300);
        expect(shown()).toEqual([]);
    });

    test('@verified 2026-12-26: the button closes its own toast, and a toast without a duration waits for it', async () => {
        window.toast.warning('stays', 0);
        window.toast.warning('closed', 0);
        document.querySelectorAll('#toast-container button')[1].click();
        await vi.advanceTimersByTimeAsync(60000);
        expect(shown()).toEqual(['stays']);
    });

    test('@verified 2026-12-26: a message is shown as text', () => {
        window.toast.error('<b>refused</b>');
        expect(shown()).toEqual(['<b>refused</b>']);
    });
});
