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
        this.DrawImageMap(ctx, adjX, adjY, zonesDatabase.getMapImageName(id), size, size, zonesDatabase.getMapTurns(id), zonesDatabase.getMapCamps(id));
    }
    DrawImageMap(ctx, x, y, imageName, drawWidth, drawHeight, turns, camps)
    {
        // Fill background => if no map image or corner to prevent glitch textures
        ctx.fillStyle = '#1a1c23';
        ctx.fillRect(0, 0, ctx.width, ctx.height);

        if (!settingsSync.getBool("settingRadarMapBackground")) return;

        if (!imageName) return;

        const preloadedImage = this.mapImage(imageName);

        if (preloadedImage)
        {
            ctx.save();

            ctx.scale(1, -1);
            const center = this.getCanvasCenter();
            ctx.translate(center, -center);

            ctx.rotate(-0.785398);
            ctx.translate(-x, y);
            ctx.rotate(turns * Math.PI / 2);

            ctx.drawImage(preloadedImage, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            for (const camp of camps) this.drawCamp(ctx, camp);
            ctx.restore();
        }
    }

    drawCamp(ctx, {imageName, x, y, side, turns})
    {
        const image = this.mapImage(imageName);
        if (!image) return;

        const scale = this.getPixelsPerUnit();
        ctx.save();
        ctx.translate(x * scale, y * scale);
        ctx.rotate(turns * Math.PI / 2);
        ctx.drawImage(image, -side * scale / 2, -side * scale / 2, side * scale, side * scale);
        ctx.restore();
    }

    mapImage(imageName)
    {
        const src = "/images/Maps/" + imageName + ".webp";
        const image = imageCache.GetPreloadedImage(src, "Maps");
        if (image === undefined)
        {
            imageCache.preloadImageAndAddToList(src, "Maps")
            .then(() => {
                window.logger?.info(CATEGORIES.MAP, 'map_loaded', {src: src});
            })
            .catch((error) => {
                window.logger?.warn(CATEGORIES.MAP, 'map_load_failed', {src: src, error: error?.message});
            });
        }
        return image;
    }
}