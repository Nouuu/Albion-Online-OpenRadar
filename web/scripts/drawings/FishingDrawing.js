import {DrawingUtils, ICON_SIZES} from "../utils/DrawingUtils.js";
import settingsSync from "../utils/SettingsSync.js";
import zonesDatabase, {quarterTurn} from "../data/ZonesDatabase.js";
import {familyOnHook, possibleFish} from "../data/FishOdds.js";
import {FLOAT_STATES} from "../handlers/FishingHandler.js";
import {RARE_FISH_COLOR} from "../constants/RadarPictures.js";

const KIND_SETTINGS = {
    Fish: 'settingResourcesFishingSingle',
    Swarm: 'settingResourcesFishingShoal',
    Chest: 'settingResourcesFishingChest',
    Shark: 'settingResourcesFishingShark',
};

const DRAWN_SIZE = 500;
const BAND = {left: 10, right: 490, bottom: 490, headHeight: 28, rowHeight: 60};
const CALM_COLOR = '#cbd5e1';
const DETAIL_COLOR = '#94a3b8';
const BITE_COLOR = '#22d3ee';
const BITE_SECONDS = 3;
const POOL_NAMES = {Fish: 'Single fish', Swarm: 'Shoal', Chest: 'Chest', Shark: 'Shark'};

const LAPS = Array.from({length: 360}, (_, index) => index / 360);
const CORNER = 50;
const SIDE = DRAWN_SIZE - 2 * CORNER;
const WAVES = [
    {water: 'rgba(14, 116, 144, 0.38)', crest: 'rgba(165, 243, 252, 0.35)', width: 1, depth: 13.5, swell: 7, count: 26, speed: 1.2, phase: 0},
    {water: 'rgba(34, 211, 238, 0.34)', crest: 'rgba(207, 250, 254, 0.6)', width: 1.2, depth: 10.35, swell: 5.95, count: 23, speed: -1.7, phase: 2.1},
    {water: 'rgba(103, 232, 249, 0.38)', crest: 'rgba(255, 255, 255, 0.95)', width: 2, depth: 6.3, swell: 5.25, count: 20, speed: 2.4, phase: 4.2},
];

const secondsSince = time => (Date.now() - time) / 1000;

const waterText = pool => POOL_NAMES[pool?.kind] ?? 'Open water';

function chanceText(chance)
{
    const decimals = chance < 10 ? 1 : 0;
    const rounded = Number(chance.toFixed(decimals));
    return `${rounded}%`;
}

function hookTitle({pool, hookValues})
{
    if (pool?.kind === 'Chest') return 'CHEST';
    const family = familyOnHook(hookValues);
    if (!family) return 'HOOKED';
    return family.rare ? 'RARE' : 'COMMON';
}

const waitingBand = ({stateSince, pool}) => ({
    title: `WAITING ${secondsSince(stateSince).toFixed(1)} s`,
    color: CALM_COLOR,
    detail: waterText(pool),
    detailColor: DETAIL_COLOR,
});

function bitingBand({stateSince})
{
    const secondsLeft = Math.max(0, BITE_SECONDS - secondsSince(stateSince));
    return {
        title: 'BITE!',
        strong: true,
        color: BITE_COLOR,
        detail: `${secondsLeft.toFixed(1)} s`,
        detailColor: BITE_COLOR,
        timeLeft: secondsLeft / BITE_SECONDS,
    };
}

function hookedBand(ownFloat)
{
    const title = hookTitle(ownFloat);
    const rare = title === 'RARE';
    return {
        title,
        strong: rare,
        color: rare ? RARE_FISH_COLOR : CALM_COLOR,
        detail: waterText(ownFloat.pool),
        detailColor: DETAIL_COLOR,
    };
}

const BAND_BY_STATE = {
    [FLOAT_STATES.WAITING]: waitingBand,
    [FLOAT_STATES.BITING]: bitingBand,
    [FLOAT_STATES.HOOKED]: hookedBand,
};

function waterDepth({depth, swell, count, speed, phase}, lap, seconds)
{
    const angle = lap * 2 * Math.PI;
    const crest = ((Math.sin(angle * count + seconds * speed * 2 + phase) + 1) / 2) ** 1.6;
    const drift = 0.35 * Math.sin(angle * 5 - seconds * speed + phase);
    return depth + swell * (crest + drift);
}

function shorePoint(lap, depth)
{
    const quarters = lap * 4;
    const along = (quarters % 1) * (SIDE + CORNER * Math.PI / 2);
    const bend = Math.max(0, along - SIDE) / CORNER;
    const across = Math.min(along, SIDE) - SIDE / 2 + Math.sin(bend) * (CORNER - depth);
    const out = SIDE / 2 + Math.cos(bend) * (CORNER - depth);
    const [x, y] = quarterTurn([across, -out], Math.floor(quarters));
    return [DRAWN_SIZE / 2 + x, DRAWN_SIZE / 2 + y];
}

function traceShore(ctx, [first, ...others])
{
    ctx.moveTo(...first);
    for (const point of others) ctx.lineTo(...point);
    ctx.closePath();
}

export class FishingDrawing extends DrawingUtils
{
    drawOwnCast(ctx, ownFloat)
    {
        const biting = ownFloat.state === FLOAT_STATES.BITING;
        if (biting && settingsSync.getBool("settingResourcesFishingBiteWaves")) this.drawBiteWaves(ctx, ownFloat);
        if (settingsSync.getBool("settingResourcesFishingOdds")) this.drawFishingBand(ctx, ownFloat);
    }

    drawBiteWaves(ctx, {stateSince})
    {
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const seconds = still ? 0 : secondsSince(stateSince);

        ctx.save();
        ctx.scale(this.getCanvasScale(), this.getCanvasScale());
        for (const wave of WAVES)
        {
            const shore = LAPS.map(lap => shorePoint(lap, waterDepth(wave, lap, seconds)));

            ctx.beginPath();
            ctx.rect(0, 0, DRAWN_SIZE, DRAWN_SIZE);
            traceShore(ctx, shore);
            ctx.fillStyle = wave.water;
            ctx.fill('evenodd');

            ctx.beginPath();
            traceShore(ctx, shore);
            ctx.strokeStyle = wave.crest;
            ctx.lineWidth = wave.width;
            ctx.stroke();
        }
        ctx.restore();
    }

    drawFishingBand(ctx, ownFloat)
    {
        const describeBand = BAND_BY_STATE[ownFloat.state];
        if (!describeBand) return;

        const fish = possibleFish(window.currentMapId, ownFloat);
        const {title, strong, color, detail, detailColor, timeLeft} = describeBand(ownFloat);
        const commons = fish.filter(({rare}) => !rare);
        const rares = fish.filter(({rare}) => rare);
        const rows = [commons, rares].filter(row => row.length);
        const height = BAND.headHeight + BAND.rowHeight * rows.length;
        const width = BAND.right - BAND.left;
        const top = BAND.bottom - height;
        const scale = this.getCanvasScale();

        ctx.save();
        ctx.scale(scale, scale);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        ctx.fillRect(BAND.left, top, width, height);
        ctx.strokeStyle = color;
        ctx.lineWidth = (strong ? 2 : 1) / scale;
        ctx.strokeRect(BAND.left, top, width, height);

        this.drawBandText(ctx, title, BAND.left + 8, top + 13, {align: 'left', size: strong ? 16 : 13, color});
        this.drawBandText(ctx, detail, BAND.right - 8, top + 13, {align: 'right', size: 12, color: detailColor});
        if (timeLeft !== undefined)
        {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
            ctx.fillRect(BAND.left, top + 24, width, 3);
            ctx.fillStyle = color;
            ctx.fillRect(BAND.left, top + 24, width * timeLeft, 3);
        }
        rows.forEach((row, line) => this.drawFishRow(ctx, row, top + BAND.headHeight + BAND.rowHeight * line));
        ctx.restore();
    }

    drawFishRow(ctx, fish, top)
    {
        const step = Math.min(76, (BAND.right - BAND.left) / fish.length);
        fish.forEach(({picture, rare, chance}, index) =>
        {
            const x = DRAWN_SIZE / 2 + step * (index - (fish.length - 1) / 2);
            this.DrawCustomImage(ctx, x, top + 20, picture, "Resources", 40 / this.getScaledSize(1));
            this.drawBandText(ctx, chanceText(chance), x, top + 50, {align: 'center', size: 13, color: rare ? RARE_FISH_COLOR : '#ffffff'});
        });
    }

    drawBandText(ctx, text, x, y, {align, size, color})
    {
        const readableSize = 9 / this.getCanvasScale();
        ctx.font = `bold ${Math.max(size, readableSize)}px monospace`;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
    }

    draw(ctx, fishes)
    {
        if (!settingsSync.getBool("settingResourcesFishing")) return;
        const showCount = settingsSync.getBool("settingRadarResourceCount");
        const tier = zonesDatabase.getZoneTier(window.currentMapId);
        for (const fish of fishes)
        {
            if (fish.sizeSpawned === 0 || !settingsSync.getBool(KIND_SETTINGS[fish.kind])) continue;
            const point = this.transformPoint(fish.hX, fish.hY);

            this.drawSpot(ctx, point, fish, tier);
            if (showCount) this.drawResourceCountBadge(ctx, point.x, point.y, fish.sizeSpawned);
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