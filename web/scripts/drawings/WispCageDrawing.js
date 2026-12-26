import {CAGE_PICTURES} from "../constants/RadarPictures.js";
import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";

function cagePicture(name) {
    const kind = /CAGE_WISP_([A-Z]+)/.exec(name)?.[1];
    return CAGE_PICTURES[kind] ?? "cage";
}

export class WispCageDrawing extends DrawingUtils
{
    constructor(Settings)
    {
        super(Settings);
    }

    interpolate(cages, lpX, lpY, t)
    {
        for (const cage of cages)
        {
            this.interpolateEntity(cage, lpX, lpY, t);
        }
    }

    draw(ctx, cages)
    {
        if (!settingsSync.getBool('settingMistsWispCages')) return;

        for (const cage of cages)
        {
            const point = this.transformPoint(cage.hX, cage.hY);

            this.DrawCustomImage(ctx, point.x, point.y, cagePicture(cage.name), "Resources", ICON_SIZES.standard);
        }
    }
}