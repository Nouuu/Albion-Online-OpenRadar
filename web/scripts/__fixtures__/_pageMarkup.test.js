// synthetic: mounts the committed page templates, no capture involved.

import {afterEach, describe, expect, test} from 'vitest';
import {mountPage} from './pageMarkup.js';

afterEach(() => {
    document.body.innerHTML = '';
});

describe('mountPage', () => {
    test('mounts the page body under #page-content with its data-page', () => {
        const root = mountPage('enemies');

        expect(root).toBe(document.getElementById('page-content'));
        expect(root.tagName).toBe('MAIN');
        expect(root.dataset.page).toBe('enemies');
        expect(root.innerHTML).not.toContain('{{');
        expect(root.querySelector('script')).toBeNull();
        expect(root.querySelector('[data-setting="settingEnemiesBoss"]')).not.toBeNull();
    });

    test.each(['chests', 'enemies', 'ignorelist', 'players', 'radar', 'resources', 'settings'])('mounts %s', name => {
        expect(mountPage(name).children.length).toBeGreaterThan(0);
    });

    test('@verified 2026-12-26: mounts the page as the radar PC or as a device of the network', () => {
        const isHost = options => mountPage('settings', options).querySelector('[data-is-host]').dataset.isHost;
        expect([isHost(), isHost({host: false})]).toEqual(['true', 'false']);
        expect(document.querySelector('#network-section').hasAttribute('data-locked')).toBe(true);
    });

    test('@verified 2026-12-26: builds the rows of the page', () => {
        expect([...mountPage('enemies').querySelectorAll('[data-presets] button')]).toHaveLength(2);
    });

    test('throws for a template without a page define', () => {
        expect(() => mountPage('missing')).toThrow();
    });
});
