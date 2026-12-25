import {DrawingUtils} from "../utils/DrawingUtils.js";
import {CATEGORIES} from "../constants/LoggerConstants.js";
import settingsSync from "../utils/SettingsSync.js";
import imageCache from "../utils/ImageCache.js";
import zonesDatabase from "../data/ZonesDatabase.js";

export class MapDrawing extends DrawingUtils
{
    interpolate(curr_map, lpX, lpY , t)
    {
        const hX = lpX;
        const hY = -lpY;

        curr_map.hX = this.lerp(curr_map.hX, hX, t);
        curr_map.hY = this.lerp(curr_map.hY, hY, t);
    }

    draw(ctx, curr_map)
    {
        if (curr_map.id < 0)
            return;

        const scaleFactor = this.getPixelsPerUnit();
        const id = curr_map.id.toString();
        const extent = zonesDatabase.getMapAssetExtent(id);
        const center = zonesDatabase.getMapAssetCenter(id);
        const size = extent * scaleFactor;
        const adjX = (curr_map.hX - center.x) * scaleFactor;
        const adjY = (curr_map.hY + center.y) * scaleFactor;
        this.DrawImageMap(ctx, adjX, adjY, zonesDatabase.getMapImageName(id), size, size);
    }
    DrawImageMap(ctx, x, y, imageName, drawWidth, drawHeight)
    {
        // Fill background => if no map image or corner to prevent glitch textures
        ctx.fillStyle = '#1a1c23';
        ctx.fillRect(0, 0, ctx.width, ctx.height);

        if (!settingsSync.getBool("settingRadarMapBackground")) return;

        if (imageName === undefined || imageName == "undefined")
            return;

        const src = "/images/Maps/" + imageName + ".webp";

        const preloadedImage = imageCache.GetPreloadedImage(src, "Maps");

        if (preloadedImage === null) return;

        if (preloadedImage)
        {
            ctx.save();

            ctx.scale(1, -1);
            const center = this.getCanvasCenter();
            ctx.translate(center, -center);

            ctx.rotate(-0.785398);
            ctx.translate(-x, y);

            // A 500 px file is a 512 px map cut by 12 px.
            const [start, side] = preloadedImage.width === 500 ? [3.5 / 512, 500 / 512] : [0, 1];
            ctx.drawImage(preloadedImage, (start - 0.5) * drawWidth, (start - 0.5) * drawHeight, side * drawWidth, side * drawHeight);
            ctx.restore();
        }
        else
        {
            imageCache.preloadImageAndAddToList(src, "Maps")
            .then(() => {
                window.logger?.info(CATEGORIES.MAP, 'map_loaded', {src: src});
            })
            .catch((error) => {
                window.logger?.warn(CATEGORIES.MAP, 'map_load_failed', {src: src, error: error?.message});
            });
        }
    }
}