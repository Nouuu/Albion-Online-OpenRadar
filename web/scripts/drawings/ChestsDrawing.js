import {CHEST_PICTURES} from "../constants/RadarPictures.js";
import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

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
        const settings = image === "unknown" ? Object.values(CHEST_PICTURES) : [CHEST_PICTURES[image]];
        return settings.some(key => settingsSync.getBool(key)) ? image : null;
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
