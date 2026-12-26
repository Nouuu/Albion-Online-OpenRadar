import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";
import zonesDatabase from "../data/ZonesDatabase.js";
import {RARE_FISH_COLOR} from "../constants/RadarPictures.js";

const KIND_SETTINGS = {
    Fish: 'settingResourcesFishingSingle',
    Swarm: 'settingResourcesFishingShoal',
    Chest: 'settingResourcesFishingChest',
    Shark: 'settingResourcesFishingShark',
};

const BEST_RARE = {3: 'T3 20%', 4: 'T3 20%', 5: 'T5 5%', 6: 'T5 5%', 7: 'T7 1.5%', 8: 'T7 2.5%'};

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
        const tier = zonesDatabase.getZoneTier(window.currentMapId);
        const bestRare = settingsSync.getBool("settingResourcesFishingRareChance") && BEST_RARE[tier];
        for (const fish of fishes)
        {
            if (fish.sizeSpawned === 0 || !settingsSync.getBool(KIND_SETTINGS[fish.kind])) continue;
            const point = this.transformPoint(fish.hX, fish.hY);

            this.drawSpot(ctx, point, fish, tier);
            if (bestRare && (fish.kind === 'Fish' || fish.kind === 'Swarm')) {
                this.drawResourceCountBadge(ctx, point.x, point.y, bestRare, 'top-right', RARE_FISH_COLOR);
            }
            if (showCount) this.drawResourceCountBadge(ctx, point.x, point.y, fish.sizeSpawned);
            this.lastVisibleCount++;
        }
    }

    drawSpot(ctx, {x, y}, {kind, ocean}, tier)
    {
        const draw = (image, size, dx = 0, dy = 0) =>
            this.DrawCustomImage(ctx, x + this.getScaledSize(dx), y + this.getScaledSize(dy), image, "Resources", size);

        if (kind === 'Shark') return draw('fish_shark', ICON_SIZES.padded);
        if (kind === 'Chest') return draw('fish_chest', ICON_SIZES.padded);
        const shoal = kind === 'Swarm';
        if (!tier) return draw('fish', shoal ? ICON_SIZES.boss : ICON_SIZES.standard);
        // T1 zones (islands, hideout interiors) give fish up to T2
        const tile = `${ocean ? 'fish_sea' : 'fish'}_${Math.max(tier, 2)}`;
        if (!shoal) return draw(tile, ICON_SIZES.padded);
        draw(tile, ICON_SIZES.padded, 4, -4);
        draw(tile, ICON_SIZES.padded, -2, 2);
    }
}