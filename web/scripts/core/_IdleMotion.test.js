// synthetic: header.gohtml and radar.gohtml mounted, the connection status sent by hand
import {beforeEach, describe, expect, test} from 'vitest';
import {layoutOf, mountPage} from '../__fixtures__/pageMarkup.js';

const MOVING = '[class*="animate-"], .loading';

describe('what moves on the radar page while nothing happens', () => {
    beforeEach(() => {
        mountPage('radar');
        const header = document.createElement('div');
        const source = layoutOf('header');
        header.innerHTML = source.replace(/<script>[\s\S]*<\/script>/, '').replace(/\{\{[^}]*}}/g, '');
        header.querySelector('#fullscreenToggleBtn').remove();
        document.body.prepend(header);
        // The fullscreen button, removed above, is the only part that imports a module
        new Function(source.match(/<script>([\s\S]*)<\/script>/)[1].replace(/import\([^)]*\)/g, 'Promise.resolve({})'))();
    });

    const status = value => document.dispatchEvent(new CustomEvent('wsStatusChange', {detail: {status: value}}));

    test('@verified 2026-12-26: nothing moves once connected with no player around', () => {
        status('connected');
        expect(document.getElementById('wsStatusDot').className).toBe('status status-success');
        expect([...document.querySelectorAll(MOVING)].map(el => el.outerHTML)).toEqual([]);
        expect(document.querySelector('#playersEmpty [data-lucide]').dataset.lucide).toBe('users');
    });

    test('@verified 2026-12-26: the dot moves only while the radar connects', () => {
        status('connecting');
        expect(document.getElementById('wsStatusDot').classList.contains('animate-pulse')).toBe(true);
        status('connected');
        expect(document.getElementById('wsStatusDot').classList.contains('animate-pulse')).toBe(false);
    });
});
