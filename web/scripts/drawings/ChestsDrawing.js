import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

export const CHEST_PICTURES = {
    unknown: null, green: "settingChestsGreen", blue: "settingChestsBlue", rare: "settingChestsPurple", legendary: "settingChestsYellow",
};
const RARITY_SETTINGS = Object.values(CHEST_PICTURES).filter(Boolean);
const PICTURE_OF_RARITY = {"-1": "unknown", 1: "blue", 2: "rare", 3: "legendary"};

export class ChestsDrawing extends DrawingUtils {
    interpolate(chests, lpX, lpY, t) {
        for (const chestOne of chests) {
            this.interpolateEntity(chestOne, lpX, lpY, t);
        }
    }

    chestImage(chest) {
        if (chest.secondState === 8) return null;
        const image = PICTURE_OF_RARITY[chest.rarity] ?? "green";
        const shown = image === "unknown" ? RARITY_SETTINGS.some(key => settingsSync.getBool(key)) : settingsSync.getBool(CHEST_PICTURES[image]);
        return shown ? image : null;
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
