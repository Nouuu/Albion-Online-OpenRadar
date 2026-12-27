// synthetic: the map-only PiP rules are CSS in the radar template plus a body
// class toggled by the Android shell; happy-dom applies the extracted <style>.
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, describe, expect, test} from 'vitest';

const RADAR_PATH = join(dirname(fileURLToPath(import.meta.url)), '../../../internal/templates/pages/radar.gohtml');
const MAIN_ACTIVITY_PATH = join(dirname(fileURLToPath(import.meta.url)),
    '../../../android/app/src/main/java/com/nospy/openradar/MainActivity.java');

function radarStyleCss() {
    const template = readFileSync(RADAR_PATH, 'utf8');
    const match = template.match(/<style>([\s\S]*?)<\/style>/);
    if (!match) throw new Error('radar template has no <style> block');
    return match[1];
}

function mountSkeleton() {
    document.head.innerHTML = `<style>${radarStyleCss()}</style>`;
    document.body.innerHTML = `
        <div class="flex">
            <aside id="desktop-sidebar"></aside>
            <aside id="mobile-sidebar"></aside>
            <div>
                <header></header>
                <main id="page-content">
                    <div class="container">
                        <div id="radarLayout">
                            <div class="card">
                                <div class="card-body">
                                    <div id="canvasContainer"></div>
                                    <div id="radarSettingsPanel"></div>
                                </div>
                            </div>
                            <div id="playersSection"></div>
                        </div>
                    </div>
                </main>
            </div>
        </div>
        <div id="mobile-overlay"></div>
    `;
}

afterEach(() => {
    document.body.classList.remove('openradar-native-pip');
    document.body.innerHTML = '';
    document.head.innerHTML = '';
});

describe('native PiP map-only CSS (radar.gohtml)', () => {
    test('page chrome is visible without the PiP class', () => {
        mountSkeleton();
        expect(getComputedStyle(document.getElementById('playersSection')).display).not.toBe('none');
        expect(getComputedStyle(document.querySelector('header')).display).not.toBe('none');
    });

    test('only the radar canvas remains visible with the PiP class', () => {
        mountSkeleton();
        document.body.classList.add('openradar-native-pip');

        expect(getComputedStyle(document.getElementById('desktop-sidebar')).display).toBe('none');
        expect(getComputedStyle(document.getElementById('mobile-sidebar')).display).toBe('none');
        expect(getComputedStyle(document.getElementById('mobile-overlay')).display).toBe('none');
        expect(getComputedStyle(document.querySelector('header')).display).toBe('none');
        expect(getComputedStyle(document.getElementById('radarSettingsPanel')).display).toBe('none');
        expect(getComputedStyle(document.getElementById('playersSection')).display).toBe('none');
        expect(getComputedStyle(document.getElementById('canvasContainer')).display).not.toBe('none');
        expect(getComputedStyle(document.getElementById('page-content')).overflow).toBe('hidden');
    });

    test('removing the PiP class restores the chrome', () => {
        mountSkeleton();
        document.body.classList.add('openradar-native-pip');
        document.body.classList.remove('openradar-native-pip');
        expect(getComputedStyle(document.getElementById('playersSection')).display).not.toBe('none');
    });
});

describe('MainActivity native PiP contract', () => {
    const mainActivity = readFileSync(MAIN_ACTIVITY_PATH, 'utf8');

    test('PiP window is square like the radar canvas the browser PiP shows', () => {
        expect(mainActivity).toContain('new Rational(1, 1)');
        expect(mainActivity).not.toContain('new Rational(16, 9)');
    });

    test('native code toggles the map-only PiP class on the web body', () => {
        expect(mainActivity).toContain('openradar-native-pip');
    });
});
