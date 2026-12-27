// synthetic: the page container of the layout, and htmx events sent by hand
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

describe('page lifecycle', () => {
    let registerPage;
    let log;

    const hooks = name => ({init: vi.fn(async () => { log.push(`${name} starts`); }), destroy: vi.fn(async () => { log.push(`${name} ends`); })});
    const container = () => document.getElementById('page-content');
    const htmx = name => container().dispatchEvent(new CustomEvent(name, {bubbles: true, detail: {target: container()}}));

    function swapTo(name) {
        htmx('htmx:beforeSwap');
        container().dataset.page = name;
    }

    beforeEach(async () => {
        vi.resetModules();
        document.body.innerHTML = '<main id="page-content" data-page="radar"></main>';
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        window.toast = {error: vi.fn()};
        log = [];
        ({registerPage} = await import('./PageController.js'));
    });

    // The module of each test keeps its listener on the body: leave it no page to end
    afterEach(() => htmx('htmx:beforeSwap'));

    test('@verified 2026-12-26: a page starts once, when its script registers it, whatever event comes after', async () => {
        await registerPage('radar', hooks('radar'));
        document.dispatchEvent(new Event('DOMContentLoaded'));
        htmx('htmx:afterSettle');
        await new Promise(resolve => setTimeout(resolve, 5));
        expect(log).toEqual(['radar starts']);
    });

    test('@verified 2026-12-26: a page ends before the next one starts, on each visit', async () => {
        await registerPage('radar', hooks('radar'));
        swapTo('chests');
        await registerPage('chests', hooks('chests'));
        swapTo('radar');
        await registerPage('radar', hooks('radar'));
        expect(log).toEqual(['radar starts', 'radar ends', 'chests starts', 'chests ends', 'radar starts']);
    });

    test('@verified 2026-12-26: opening the page you are on ends it and starts it again', async () => {
        await registerPage('radar', hooks('radar'));
        swapTo('radar');
        await registerPage('radar', hooks('radar'));
        expect(log).toEqual(['radar starts', 'radar ends', 'radar starts']);
    });

    test('@verified 2026-12-26: a script that arrives after the player moved on starts nothing', async () => {
        swapTo('chests');
        await registerPage('radar', hooks('radar'));
        await registerPage('chests', hooks('chests'));
        expect(log).toEqual(['chests starts']);
    });

    test('@verified 2026-12-26: a page that fails to start says so, and still ends', async () => {
        const broken = {init: vi.fn(async () => { throw new Error('offline'); }), destroy: vi.fn()};
        await registerPage('radar', broken);
        expect(window.toast.error).toHaveBeenCalledExactlyOnceWith('The radar page could not start');
        swapTo('chests');
        expect(broken.destroy).toHaveBeenCalledTimes(1);
    });

    test('@verified 2026-12-26: a page that fails to end does not hold the next one', async () => {
        await registerPage('radar', {init: vi.fn(), destroy: vi.fn(async () => { throw new Error('observer'); })});
        swapTo('chests');
        await registerPage('chests', hooks('chests'));
        expect(log).toEqual(['chests starts']);
        expect(window.logger.error).toHaveBeenCalledWith('SYSTEM', 'PageController_DestroyError', {page: 'radar', error: 'observer'});
    });

    test('@verified 2026-12-26: a swap elsewhere in the layout leaves the page running', async () => {
        await registerPage('radar', hooks('radar'));
        document.body.dispatchEvent(new CustomEvent('htmx:beforeSwap', {bubbles: true, detail: {target: document.body}}));
        expect(log).toEqual(['radar starts']);
    });
});
