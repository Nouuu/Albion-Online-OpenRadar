import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";
import {countdownOf} from "./TreasuresDrawing.js";

const enabled = key => settingsSync.getBool(key);

export class DungeonsDrawing extends DrawingUtils
{
    draw(ctx, dungeons)
    {
        for (const dungeonOne of dungeons)
        {
            if (!dungeonOne.settingKeys.every(enabled)) continue;

            const point = this.transformPoint(dungeonOne.hX, dungeonOne.hY);
            this.DrawCustomImage(ctx, point.x, point.y, dungeonOne.drawName, "Resources", ICON_SIZES.standard);
            this.drawLabels(ctx, point.x, point.y, false, [countdownOf(dungeonOne)]);
        }
    }
}