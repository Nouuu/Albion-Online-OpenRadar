import {CHEST_PICTURES} from "../constants/RadarPictures.js";
import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

const RARITY_TO_ASSET = {
    0: {asset: "green", settingKey: "settingChestsGreen"},
    1: {asset: "blue", settingKey: "settingChestsBlue"},
    2: {asset: "rare", settingKey: "settingChestsPurple"},
    3: {asset: "rare", settingKey: "settingChestsPurple"},
    4: {asset: "legendary", settingKey: "settingChestsYellow"},
};

const NORMAL_ICON_SIZE = ICON_SIZES.padded;

// The handler clamps out-of-range rarities to Legendary; keep the drawing
// defensive when a synthetic chest carries one directly. -1 (not unlocked)
// and null/undefined stay meaningful and are handled below.
function normalizedRarity(rarity) {
    return typeof rarity === "number" && rarity > 4 ? 4 : rarity;
}

export class ChestsDrawing extends DrawingUtils {
    chestImage(chest) {
        if (chest.secondState === 8) return null;

        const rarity = normalizedRarity(chest.rarity);
        if (typeof rarity === "number" && RARITY_TO_ASSET.hasOwnProperty(rarity)) {
            const {asset, settingKey} = RARITY_TO_ASSET[rarity];
            return settingsSync.getBool(settingKey) ? asset : null;
        }

        if (rarity === -1) {
            // Explicit unknown rarity: use the generic icon if any chest icon is enabled.
            return Object.values(CHEST_PICTURES).some(key => settingsSync.getBool(key)) ? "unknown" : null;
        }

        // Rarity not stored (or null): guess from the chest name.
        const name = chest.chestName.toLowerCase();
        if (settingsSync.getBool("settingChestsGreen") && ["standard", "green"].some(sub => name.includes(sub))) {
            return "green";
        }
        if (settingsSync.getBool("settingChestsBlue") && ["uncommon", "blue"].some(sub => name.includes(sub))) {
            return "blue";
        }
        if (settingsSync.getBool("settingChestsPurple") && ["rare", "purple"].some(sub => name.includes(sub))) {
            return "rare";
        }
        if (settingsSync.getBool("settingChestsYellow") && ["legendary", "yellow"].some(sub => name.includes(sub))) {
            return "legendary";
        }
        return null;
    }

    rarityAsset(chestOne) {
        const rarity = normalizedRarity(chestOne.rarity);
        if (typeof rarity === "number" && RARITY_TO_ASSET.hasOwnProperty(rarity)) {
            return RARITY_TO_ASSET[rarity];
        }
        return null;
    }

    invalidate(ctx, chests) {
        for (const chestOne of chests) {
            const image = this.chestImage(chestOne);
            if (!image) continue;
            const point = this.transformPoint(chestOne.hX, chestOne.hY);
            const size = image === "unknown" ? ICON_SIZES.padded : NORMAL_ICON_SIZE;
            this.DrawCustomImage(ctx, point.x, point.y, image, "Resources", size);
        }
    }
}
