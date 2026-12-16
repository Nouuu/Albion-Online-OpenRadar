import {DrawingUtils} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

// Chest rarity value (from Parameters[5]) -> {asset, settingKey}.
// 0 = Common, 1 = Uncommon, 2 = Rare, 3 = Epic, 4 = Legendary.
// Epic has no dedicated asset; reuse the Rare asset.
const RARITY_TO_ASSET = {
    0: {asset: "green", settingKey: "settingChestsGreen"},
    1: {asset: "blue", settingKey: "settingChestsBlue"},
    2: {asset: "rare", settingKey: "settingChestsPurple"},
    3: {asset: "rare", settingKey: "settingChestsPurple"},
    4: {asset: "legendary", settingKey: "settingChestsYellow"},
};

export class ChestsDrawing extends DrawingUtils {
    interpolate(chests, lpX, lpY, t) {
        for (const chestOne of chests) {
            this.interpolateEntity(chestOne, lpX, lpY, t);
        }
    }

    rarityAsset(chestOne) {
        const rarity = chestOne.rarity;
        if (typeof rarity === "number" && RARITY_TO_ASSET.hasOwnProperty(rarity)) {
            return RARITY_TO_ASSET[rarity];
        }
        return null;
    }

    invalidate(ctx, chests) {
        for (const chestOne of chests) {
            const point = this.transformPoint(chestOne.hX, chestOne.hY);

            const rarity = this.rarityAsset(chestOne);
            if (rarity) {
                if (settingsSync.getBool(rarity.settingKey)) {
                    this.DrawCustomImage(ctx, point.x, point.y, rarity.asset, "Resources", 35);
                }
                continue;
            }

            // Fallback: rarity not stored on the entity, guess from the chest name.
            const name = chestOne.chestName.toLowerCase();
            if (settingsSync.getBool("settingChestsGreen") && ["standard", "green"].some(sub => name.includes(sub))) {
                this.DrawCustomImage(ctx, point.x, point.y, "green", "Resources", 35);
            } else if (settingsSync.getBool("settingChestsBlue") && ["uncommon", "blue"].some(sub => name.includes(sub))) {
                this.DrawCustomImage(ctx, point.x, point.y, "blue", "Resources", 35);
            } else if (settingsSync.getBool("settingChestsPurple") && ["rare", "purple"].some(sub => name.includes(sub))) {
                this.DrawCustomImage(ctx, point.x, point.y, "rare", "Resources", 35);
            } else if (settingsSync.getBool("settingChestsYellow") && ["legendary", "yellow"].some(sub => name.includes(sub))) {
                this.DrawCustomImage(ctx, point.x, point.y, "legendary", "Resources", 35);
            }
        }
    }
}
