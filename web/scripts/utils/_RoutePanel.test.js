import {afterEach, beforeEach, describe, expect, test} from 'vitest';
import {mountPage, textOf} from '../__fixtures__/pageMarkup.js';
import {defaultZonesDatabase, readJSON} from '../__fixtures__/realDatabases.js';
import {initRoutePanel} from './RoutePanel.js';
import settingsSync from './SettingsSync.js';

const DESTINATION = 'settingRouteDestination';
const FALSESTEP_MARSH = '0220';
const PICK = 'Pick where you go. The radar draws the way from where you stand.';

describe('synthetic: Route panel, on the radar page and the real zones', () => {
    let panel;
    let activation;

    const open = () => {
        const root = mountPage('radar');
        activation = new AbortController();
        initRoutePanel(root, activation.signal);
        panel = root.querySelector('#routePanel');
    };
    const field = () => panel.querySelector('input[type="search"]');
    const type = text => {
        field().value = text;
        field().dispatchEvent(new Event('input', {bubbles: true}));
    };
    const proposed = () => [...panel.querySelectorAll('[data-destination]')];
    const note = () => textOf(panel.querySelector('.setting-note'));
    const searching = () => !panel.querySelector('[data-route-search]').hidden;
    const destination = () => panel.querySelector('[data-route-destination]');

    beforeEach(() => {
        defaultZonesDatabase.zones = readJSON('zones.json');
        open();
    });

    afterEach(() => {
        activation.abort();
        settingsSync.remove(DESTINATION);
        document.body.innerHTML = '';
    });

    test('without a Route, the field waits for a name', () => {
        expect([searching(), destination().hidden, proposed().length, note()]).toEqual([true, true, 0, PICK]);
    });

    test('a name proposes six zones at most, each with its tier and its color, and says how many match', () => {
        type('marsh');
        expect(proposed().map(textOf).slice(0, 2)).toEqual(['Bonepool Marsh (T6)yellow', 'Falsestep Marsh (T5)yellow']);
        expect(proposed()).toHaveLength(6);
        expect(note()).toBe('12 zones match. Type more letters to see the others.');
    });

    test('few zones match: they are all there, without a word', () => {
        type('thetford');
        expect(proposed().map(textOf)).toEqual(['Thetford (T1)safe', 'Thetford Portal (T1)safe']);
        expect(note()).toBe('');
    });

    test('no zone has this name, then the field is emptied', () => {
        type('lymhrst');
        expect([proposed().length, note()]).toEqual([0, 'No zone or city has this name. Check the spelling.']);
        type(' ');
        expect([proposed().length, note()]).toEqual([0, PICK]);
    });

    test('a click on a zone starts the Route, Stop ends it', () => {
        type('falsestep');
        proposed()[0].click();
        expect(settingsSync.get(DESTINATION)).toBe(FALSESTEP_MARSH);
        expect([searching(), destination().hidden]).toEqual([false, false]);
        expect(textOf(destination())).toBe('Falsestep Marsh (T5) Stop');

        destination().querySelector('button').click();
        expect(settingsSync.get(DESTINATION)).toBe('');
        expect([searching(), destination().hidden, field().value, proposed().length, note()]).toEqual([true, true, '', 0, PICK]);
    });

    test('a destination kept from before shows when the page opens', () => {
        activation.abort();
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        open();
        expect([searching(), textOf(destination())]).toEqual([false, 'Falsestep Marsh (T5) Stop']);
    });

    test('a destination that left the game data brings the field back', () => {
        settingsSync.set(DESTINATION, 'GONE');
        expect([searching(), destination().hidden]).toEqual([true, true]);
    });

    test('leaving the page releases the panel', () => {
        activation.abort();
        settingsSync.set(DESTINATION, FALSESTEP_MARSH);
        expect(searching()).toBe(true);
    });
});
