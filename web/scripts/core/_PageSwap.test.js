// synthetic: the shipped htmx, with the configuration of the base layout, swaps a page for itself.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {layoutOf} from '../__fixtures__/pageMarkup.js';

const HTMX = readFileSync(join(import.meta.dirname, '../vendors/htmx.min.js'), 'utf8');

// htmx looks for hx-on attributes with XPath, which happy-dom does not have
class NoHxOn {
    createExpression() {
        return {evaluate: () => ({iterateNext: () => null})};
    }
}

test('@verified 2026-12-26: opening the page you are on keeps the classes and styles the scripts give its elements', async () => {
    document.head.innerHTML = layoutOf('base').match(/<meta name="htmx-config"[^>]*>/)?.[0] ?? '';
    const htmx = new Function('XPathEvaluator', `${HTMX}; return htmx;`)(NoHxOn);
    const page = '<section id="panel" class="mt-s13">Radar settings</section>';
    document.body.innerHTML = `<main id="page-content">${page}</main>`;

    htmx.swap('#page-content', page, {swapStyle: 'innerHTML', swapDelay: 0, settleDelay: 20});
    const panel = document.getElementById('panel');
    panel.classList.add('setting-section');
    panel.style.width = '500px';
    await new Promise(done => setTimeout(done, 60));

    expect([panel.isConnected, panel.className, panel.style.width]).toEqual([true, 'mt-s13 setting-section', '500px']);
});
