import {DrawingUtils, ICON_SIZES} from '../utils/DrawingUtils.js';
import settingsSync from '../utils/SettingsSync.js';

export class MistsWispDrawing extends DrawingUtils {
    invalidate(ctx, mists) {
        if (!settingsSync.getBool('settingMistsWisps')) return;

        const showId = settingsSync.getBool('settingDebugMistsWispIds');
        const fontSize = `${this.getScaledSize(10)}px`;
        const yOffset = this.getScaledSize(26);

        for (const m of mists) {
            if (m.enchant === undefined || m.enchant === null || !settingsSync.getBool('settingMistsEnchant' + m.enchant)) continue;

            const soloAllowed = settingsSync.getBool('settingMistsSolo') && m.type == 0;
            const duoAllowed = settingsSync.getBool('settingMistsDuo') && m.type == 1;
            if (!soloAllowed && !duoAllowed) continue;

            const p = this.transformPoint(m.hX, m.hY);
            this.DrawCustomImage(ctx, p.x, p.y, 'mist_' + m.enchant, 'Resources', ICON_SIZES.standard);

            if (showId && m.id !== undefined) {
                this.drawCenteredText(ctx, p.x, p.y + yOffset, m.id.toString(), fontSize, '#CCCCCC');
            }
        }
    }
}
