import {CATEGORIES} from '../constants/LoggerConstants.js';
import settingsSync from './SettingsSync.js';
import {DEFAULT_SOUND, findSound} from './AlertSoundCatalog.js';

const UNAVAILABLE_MESSAGE = 'The radar PC could not play the alert sound.';

export class AlertSound {
    constructor(fileSetting = 'settingAlertSoundFile', volumeSetting = 'settingAlertSoundVolume') {
        this.fileSetting = fileSetting;
        this.volumeSetting = volumeSetting;
        this.playedAt = -Infinity;
        this.reported = false;
    }

    async play() {
        this.playedAt = Date.now();
        await this.emit(settingsSync.getFloat(this.volumeSetting));
    }

    async preview() {
        const volume = settingsSync.getFloat(this.volumeSetting);
        await this.emit(volume > 0 ? volume : 1);
    }

    resolve() {
        const stored = settingsSync.get(this.fileSetting);
        const entry = findSound(stored);
        if (entry) return entry;
        window.logger?.warn(CATEGORIES.PLAYERS, 'AlertSoundMissing', {stored});
        return findSound(DEFAULT_SOUND);
    }

    async emit(volume) {
        const file = this.resolve().file;
        try {
            const {ok, status} = await fetch('/api/alert/play', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({file, volume}),
            });
            if (!ok) return this.report(`alert play refused with HTTP ${status}`, status);
            window.logger?.debug(CATEGORIES.PLAYERS, 'ThreatSoundPlayed', {file, volume});
        } catch (err) {
            this.report(err?.message);
        }
    }

    report(error, status) {
        window.logger?.warn(CATEGORIES.PLAYERS, 'ThreatSoundFailed', {status, error});
        if (this.reported) return;
        this.reported = true;
        window.toast?.warning(UNAVAILABLE_MESSAGE, 0);
    }
}

export default new AlertSound();
export const biteSound = new AlertSound('settingResourcesFishingBiteSoundFile', 'settingResourcesFishingBiteSoundVolume');
