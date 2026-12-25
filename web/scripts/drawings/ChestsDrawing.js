import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

export class ChestsDrawing extends DrawingUtils {
    interpolate(chests, lpX, lpY, t) {
        for (const chestOne of chests) {
            this.interpolateEntity(chestOne, lpX, lpY, t);
        }
    }

    chestImage(chest) {
        if (chest.secondState === 8) return null;
        const green = settingsSync.getBool("settingChestsGreen");
        const blue = settingsSync.getBool("settingChestsBlue");
        const purple = settingsSync.getBool("settingChestsPurple");
        const yellow = settingsSync.getBool("settingChestsYellow");
        switch (chest.rarity) {
            case -1: return green || blue || purple || yellow ? "unknown" : null;
            case 1: return blue ? "blue" : null;
            case 2: return purple ? "rare" : null;
            case 3: return yellow ? "legendary" : null;
            default: return green ? "green" : null;
        }
    }

    invalidate(ctx, chests) {
        for (const chestOne of chests) {
            const image = this.chestImage(chestOne);
            if (!image) continue;
            const point = this.transformPoint(chestOne.hX, chestOne.hY);
            this.DrawCustomImage(ctx, point.x, point.y, image, "Resources", ICON_SIZES.padded);
        }
    }
}
