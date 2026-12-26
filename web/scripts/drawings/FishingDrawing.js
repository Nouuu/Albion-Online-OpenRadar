import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";
import zonesDatabase from "../data/ZonesDatabase.js";

const KIND_SETTINGS = {
    Fish: 'settingResourcesFishingSingle',
    Swarm: 'settingResourcesFishingShoal',
    Chest: 'settingResourcesFishingChest',
    Shark: 'settingResourcesFishingShark',
};

function fishTier()
{
    const zone = zonesDatabase.getZone(window.currentMapId);
    return zone?.tier >= 3 && !/CITY|ISLAND|HIDEOUT/.test(zone.type) ? zone.tier : 0;
}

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
        const tier = fishTier();
        const rareChance = tier && settingsSync.getBool("settingResourcesFishingRareChance") ? (tier === 8 ? '33%' : '20%') : null;
        for (const fish of fishes)
        {
            if (!settingsSync.getBool(KIND_SETTINGS[fish.kind])) continue;
            const point = this.transformPoint(fish.hX, fish.hY);

            this.drawSpot(ctx, point, fish, tier);
            if (rareChance && (fish.kind === 'Fish' || fish.kind === 'Swarm')) {
                this.drawResourceCountBadge(ctx, point.x, point.y, rareChance, 'top-right', '#D8A0FF');
            }
            if (showCount) {
                this.drawText(point.x, point.y + this.getScaledSize(21), `${fish.sizeSpawned}/${fish.totalSize}`, ctx);
            }
            this.lastVisibleCount++;
        }
    }

    drawSpot(ctx, {x, y}, {kind, ocean}, tier)
    {
        const draw = (image, size, dx = 0, dy = 0) =>
            this.DrawCustomImage(ctx, x + this.getScaledSize(dx), y + this.getScaledSize(dy), image, "Resources", size);

        if (kind === 'Shark') return draw('fish_shark', ICON_SIZES.padded);
        if (kind === 'Chest') {
            draw('green', ICON_SIZES.padded);
            return draw('fish', 15, 10, -9);
        }
        const shoal = kind === 'Swarm';
        if (!tier) return draw('fish', shoal ? ICON_SIZES.boss : ICON_SIZES.standard);
        const tile = `${ocean ? 'fish_sea' : 'fish'}_${tier}`;
        if (!shoal) return draw(tile, ICON_SIZES.padded);
        draw(tile, ICON_SIZES.padded, 4, -4);
        draw(tile, ICON_SIZES.padded, -2, 2);
    }
}