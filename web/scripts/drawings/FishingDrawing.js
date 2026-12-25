import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

export class FishingDrawing extends DrawingUtils
{
    constructor() {
        super();
        this.lastVisibleCount = 0;
    }

    interpolate(fishes, lpX, lpY, t)
    {
        for (const fish of fishes)
        {
            this.interpolateEntity(fish, lpX, lpY, t);
        }
    }

    draw(ctx, fishes)
    {
        this.lastVisibleCount = 0;
        if (!settingsSync.getBool("settingResourcesFishing")) return;
        const showCount = settingsSync.getBool("settingRadarResourceCount");
        for (const fish of fishes)
        {
            const point = this.transformPoint(fish.hX, fish.hY);

            this.DrawCustomImage(ctx, point.x, point.y, "fish", "Resources", ICON_SIZES.standard);
            if (showCount) {
                this.drawText(point.x, point.y + this.getMarkerSize(ICON_SIZES.standard / 2) + this.getScaledSize(10), `${fish.sizeSpawned}/${fish.totalSize}`, ctx);
            }
            this.lastVisibleCount++;
        }
    }
}