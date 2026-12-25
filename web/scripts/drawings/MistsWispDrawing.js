import {DrawingUtils, ICON_SIZES} from '../utils/DrawingUtils.js';
import settingsSync from '../utils/SettingsSync.js';

export class MistsWispDrawing extends DrawingUtils {
    interpolate(mists, lpX, lpY, t) {
        for (const m of mists) {
            this.interpolateEntity(m, lpX, lpY, t);
        }
    }

    invalidate(ctx, mists) {
        if (!settingsSync.getBool('settingMistsWisps')) return;

        const showId = settingsSync.getBool('settingDebugMistsWispIds');
        const fontSize = `${this.getScaledFontSize(10, 7)}px`;
        const yOffset = this.getMarkerSize(16) + this.getScaledSize(10);

        for (const m of mists) {
            if (m.enchant === undefined || m.enchant === null || !settingsSync.getBool('settingMistsEnchant' + m.enchant)) continue;

            const soloAllowed = settingsSync.getBool('settingMistsSolo') && m.type == 0;
            const duoAllowed = settingsSync.getBool('settingMistsDuo') && m.type == 1;
            if (!soloAllowed && !duoAllowed) continue;

            const p = this.transformPoint(m.hX, m.hY);
            this.DrawCustomImage(ctx, p.x, p.y, 'mist_' + m.enchant, 'Resources', ICON_SIZES.standard);

            if (showId && m.id !== undefined) {
                const idText = m.id.toString();
                ctx.font = `${fontSize} ${this.fontFamily}`;
                const idWidth = ctx.measureText(idText).width;
                this.drawTextItems(p.x - idWidth / 2, p.y + yOffset, idText, ctx, fontSize, '#CCCCCC');
            }
        }
    }
}
