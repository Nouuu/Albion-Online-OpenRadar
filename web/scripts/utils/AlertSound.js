import {CATEGORIES} from '../constants/LoggerConstants.js';
import settingsSync from './SettingsSync.js';
import {DEFAULT_SOUND, findSound} from './AlertSoundCatalog.js';

const UNAVAILABLE_MESSAGE = 'The radar PC could not play the alert sound.';

/* The Android shell injects this bridge (window.OpenRadarNative, the same
 * detection as FullscreenButton.js). There the Go audio player is a stub
 * that always refuses, and the WebView runs on the same phone as the
 * loopback-only server, so alerts play locally from /sounds/ instead of
 * being POSTed to a backend that can never play them. */
function isNativeWebView() {
    return typeof window.OpenRadarNative?.toggleFullscreen === 'function';
}

export class AlertSound {
    constructor(fileSetting = 'settingAlertSoundFile', volumeSetting = 'settingAlertSoundVolume') {
        this.fileSetting = fileSetting;
        this.volumeSetting = volumeSetting;
        this.playedAt = -Infinity;
        this.reported = false;
        this.current = null;
    }

    async play(file = null, volume = null) {
        this.playedAt = Date.now();
        await this.emit(file ?? this.resolve().file, volume ?? settingsSync.getFloat(this.volumeSetting));
    }

    async preview() {
        const volume = settingsSync.getFloat(this.volumeSetting);
        await this.emit(this.resolve().file, volume > 0 ? volume : 1);
    }

    async previewFaction() {
        const volume = settingsSync.getFloat('settingAlertFactionSoundVolume');
        await this.emit(settingsSync.get('settingAlertFactionSoundFile'), volume > 0 ? volume : 1);
    }

    resolve() {
        const stored = settingsSync.get(this.fileSetting);
        const entry = findSound(stored);
        if (entry) return entry;
        window.logger?.warn(CATEGORIES.PLAYERS, 'AlertSoundMissing', {stored});
        return findSound(DEFAULT_SOUND);
    }

    async emit(file, volume) {
        if (isNativeWebView()) return this.playLocally(file, volume);
        try {
            const {ok, status} = await fetch('/api/alert/play', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({file, volume}),
            });
            if (!ok) return this.report(`alert play refused with HTTP ${status}`, status);
            window.logger?.debug(CATEGORIES.PLAYERS, 'AlertSoundPlayed', {file, volume});
        } catch (err) {
            this.report(err?.message);
        }
    }

    async playLocally(file, volume) {
        try {
            // Fresh element per alert: reusing one drifts silent over long
            // sessions, one per detection never does.
            const audio = new Audio(`/sounds/${file}`);
            audio.volume = Math.min(1, Math.max(0, volume));
            this.current = audio;
            await audio.play();
            window.logger?.debug(CATEGORIES.PLAYERS, 'ThreatSoundPlayed', {file, volume});
        } catch (err) {
            this.report(err?.message);
        }
    }

    report(error, status) {
        window.logger?.warn(CATEGORIES.PLAYERS, 'AlertSoundFailed', {status, error});
        if (this.reported) return;
        this.reported = true;
        window.toast?.warning(UNAVAILABLE_MESSAGE, 0);
    }
}

export default new AlertSound();
export const biteSound = new AlertSound('settingResourcesFishingBiteSoundFile', 'settingResourcesFishingBiteSoundVolume');
