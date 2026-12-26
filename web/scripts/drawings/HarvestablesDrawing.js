import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";
import {isLivingNode, shouldRenderResource} from '../utils/LivingResourceFilter.js';

export class HarvestablesDrawing extends DrawingUtils  {
    constructor() {
        super();
        this.lastVisibleCount = 0;
    }

    drawEntryName(ctx, point, harvestable) {
        if (!settingsSync.getBool('settingDebugResourcesDbName')) return;
        const entryName = window.harvestablesDatabase?.entryAt(harvestable.position)?.name;
        if (!entryName) return;
        const text = `T${harvestable.tier}_${entryName}${harvestable.rareState > 0 ? `@${harvestable.rareState}` : ''}`;
        this.drawCenteredText(ctx, point.x, point.y + this.getScaledSize(32), text, `${this.getScaledSize(9)}px`, '#FFD700');
    }

    drawPositionText(ctx, point, harvestable) {
        if (!settingsSync.getBool('settingDebugResourcesTypeId')) return;
        this.drawCenteredText(ctx, point.x, point.y + this.getScaledSize(20), harvestable.position.toString(), `${this.getScaledSize(10)}px`, '#CCCCCC');
    }

    drawOverlays(ctx, point, harvestable) {
        this.drawPositionText(ctx, point, harvestable);

        this.drawEntryName(ctx, point, harvestable);

        // Distance indicator (if enabled) - use game-units (hX/hY)
        if (settingsSync.getBool('settingRadarResourceDistance')) {
            const distanceGameUnits = this.calculateDistance(harvestable.hX, harvestable.hY, 0, 0);
            this.drawDistanceIndicator(ctx, point.x, point.y, distanceGameUnits);
        }

        if (settingsSync.getBool('settingRadarResourceCount'))
            this.drawResourceCountBadge(ctx, point.x, point.y, harvestable.count);
    }

    invalidate(ctx, harvestables)
    {
        this.lastVisibleCount = 0;

        for (const harvestableOne of harvestables)
        {
            if (harvestableOne.chargeLevel <= 0) continue;

            const filterEntity = {
                name: harvestableOne.stringType,
                tier: harvestableOne.tier,
                enchantmentLevel: harvestableOne.rareState,
            };
            if (!shouldRenderResource(filterEntity, isLivingNode(harvestableOne.mobileTypeId), key => settingsSync.getJSON(key))) {
                continue;
            }

            const point = this.transformPoint(harvestableOne.hX, harvestableOne.hY);

            this.lastVisibleCount++;

            if (harvestableOne.richDeposit) this.drawHalo(ctx, point.x, point.y);

            const useBadge = settingsSync.getBool('settingRadarResourceTierBadges');
            const category = useBadge ? this.getResourceCategory(harvestableOne.stringType) : null;
            if (useBadge && category) {
                this.drawResourceBadge(
                    ctx, point.x, point.y, ICON_SIZES.padded,
                    category, harvestableOne.tier, harvestableOne.rareState, false
                );
            } else {
                const picture = `${harvestableOne.stringType.toLowerCase()}_${harvestableOne.tier}_${harvestableOne.rareState}`;
                this.DrawCustomImage(ctx, point.x, point.y, picture, "Resources", ICON_SIZES.padded);
            }

            this.drawOverlays(ctx, point, harvestableOne);
        }
    }
}