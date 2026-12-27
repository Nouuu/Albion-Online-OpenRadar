// PageController - Manages page lifecycle for SPA navigation
// The script of a page registers it, on a full load and after every swap: that starts the page

import {CATEGORIES} from '../constants/LoggerConstants.js';

let current = null;

async function endCurrentPage() {
    const page = current;
    current = null;
    if (!page) return;
    try {
        window.logger?.info(CATEGORIES.SYSTEM, 'PageController_Destroying', {page: page.name});
        await page.destroy();
    } catch (error) {
        window.logger?.error(CATEGORIES.SYSTEM, 'PageController_DestroyError', {page: page.name, error: error.message});
    }
}

export async function registerPage(name, {init, destroy}) {
    // A script can arrive after the player has opened another page
    if (document.getElementById('page-content')?.dataset.page !== name) return;

    await endCurrentPage();
    current = {name, destroy};
    try {
        window.logger?.info(CATEGORIES.SYSTEM, 'PageController_Initializing', {page: name});
        await init();
    } catch (error) {
        window.logger?.error(CATEGORIES.SYSTEM, 'PageController_InitError', {page: name, error: error.message});
        window.toast?.error(`The ${name} page could not start`);
    }
}

document.body.addEventListener('htmx:beforeSwap', event => {
    if (event.detail.target?.id === 'page-content') endCurrentPage();
});

// Handle browser back/forward navigation
window.addEventListener('popstate', () => window.location.reload());
