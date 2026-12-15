import {CATEGORIES} from '../constants/LoggerConstants.js';

let initialized = false;
/* Android WebView has no Fullscreen API, but the app shell injects this
 * bridge (window.OpenRadarNative) whose toggleFullscreen() hides/shows the
 * native control bar instead. Desktop Chrome keeps using the web API. */
let nativeFullscreenActive = false;

function nativeBridge() {
    return typeof window.OpenRadarNative?.toggleFullscreen === 'function'
        ? window.OpenRadarNative
        : null;
}

function isRadarPage() {
    return document.getElementById('page-content')?.dataset?.page === 'radar';
}

function isSupported() {
    return nativeBridge() !== null || document.fullscreenEnabled === true;
}

function isActive() {
    return nativeBridge() ? nativeFullscreenActive : Boolean(document.fullscreenElement);
}

function updateVisibility(button) {
    button.style.display = (isRadarPage() && isSupported()) ? 'flex' : 'none';
}

function render(button) {
    const active = isActive();
    const label = button.querySelector('span');
    if (label) label.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
    const icon = button.querySelector('[data-lucide]');
    if (icon) icon.setAttribute('data-lucide', active ? 'minimize' : 'maximize');
    window.lucide?.createIcons({root: button});
}

function toggleViaBridge(button, logEvent) {
    const bridge = nativeBridge();
    try {
        const result = bridge.toggleFullscreen();
        nativeFullscreenActive = typeof result === 'boolean' ? result : !nativeFullscreenActive;
    } catch (error) {
        window.logger?.warn(CATEGORIES.SYSTEM, logEvent, {error: error?.message});
    }
    render(button);
}

export function initFullscreenButton(button) {
    if (initialized) return;
    initialized = true;

    button.addEventListener('click', () => {
        if (nativeBridge()) {
            toggleViaBridge(button, 'FullscreenToggleFailed');
            return;
        }
        const toggle = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        toggle?.catch(error => window.logger?.warn(CATEGORIES.SYSTEM, 'FullscreenToggleFailed', {error: error?.message}));
    });

    document.addEventListener('fullscreenchange', () => render(button));
    document.addEventListener('openRadarFullscreenChange', event => {
        nativeFullscreenActive = Boolean(event.detail?.isActive);
        render(button);
    });
    document.body.addEventListener('htmx:afterSettle', event => {
        if (event.detail?.target?.id === 'page-content') updateVisibility(button);
    });

    updateVisibility(button);
    render(button);
}

export function exitFullscreenIfActive() {
    if (nativeBridge() && nativeFullscreenActive) {
        try {
            const result = nativeBridge().toggleFullscreen();
            if (typeof result === 'boolean') nativeFullscreenActive = result;
        } catch (error) {
            window.logger?.warn(CATEGORIES.SYSTEM, 'FullscreenExitFailed', {error: error?.message});
        }
        return;
    }
    if (!document.fullscreenElement) return;
    document.exitFullscreen()?.catch(error => window.logger?.warn(CATEGORIES.SYSTEM, 'FullscreenExitFailed', {error: error?.message}));
}
