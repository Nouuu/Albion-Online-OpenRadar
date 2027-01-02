// pcap-derived, synthetic where the title says so

import {existsSync} from 'node:fs';
import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
import {createRecordingContext} from '../__fixtures__/recordingContext.js';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {installRealDatabasesOnWindow} from '../__fixtures__/realDatabases.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));
const radar = vi.hoisted(() => ({settings: {}}));

vi.mock('../utils/ImageCache.js', () => ({default: {GetPreloadedImage: src => ({src, width: 40, height: 40}), preloadImageAndAddToList: () => Promise.resolve()}}));

vi.mock('../utils/SettingsSync.js', () => {
    const read = key => radar.settings[key] ?? registryDefault(key);
    return {default: {getBool: read, getNumber: read, getFloat: read, getJSON: read}};
});

const {REALMGATE_PICTURES} = await import('../constants/RadarPictures.js');
const {placeMarkers, TreasuresDrawing} = await import('./TreasuresDrawing.js');
const {TreasuresHandler} = await import('../handlers/TreasuresHandler.js');
const {HarvestablesHandler} = await import('../handlers/HarvestablesHandler.js');
const {MobsHandler} = await import('../handlers/MobsHandler.js');
const {ChestsHandler} = await import('../handlers/ChestsHandler.js');

const SIZE = 500;
const MARGIN = 40;
const SPACING = 40;
const place = (...points) => placeMarkers(points.map(([x, y]) => ({x, y})), SIZE, MARGIN, SPACING);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function expectApartOnTheEdge(markers) {
    for (const marker of markers) {
        expect(marker.inside).toBe(false);
        expect(Math.max(Math.abs(marker.x - 250), Math.abs(marker.y - 250))).toBeCloseTo(210, 6);
    }
    markers.forEach((a, i) => markers.slice(i + 1).forEach(b => expect(distance(a, b)).toBeGreaterThanOrEqual(SPACING - 1e-6)));
}

describe('placeMarkers', () => {
    test('@verified 2026-12-25: a treasure in view stays on its spot', () => {
        expect(place([250, 250], [300, 120], [1, 499])).toEqual([
            {x: 250, y: 250, inside: true}, {x: 300, y: 120, inside: true}, {x: 1, y: 499, inside: true},
        ]);
    });

    test.each([
        ['right', [2250, 250], [460, 250], 0],
        ['left', [-750, 250], [40, 250], Math.PI],
        ['top', [250, -1750], [250, 40], -Math.PI / 2],
        ['bottom right corner', [1250, 1250], [460, 460], Math.PI / 4],
        ['mostly right', [1250, 650], [460, 334], Math.atan2(400, 1000)],
        ['just past the edge', [501, 250], [460, 250], 0],
    ])('@verified 2026-12-25: a treasure out of view to the %s is pinned on the edge in its direction, the arrow points to it', (_, far, [x, y], angle) => {
        const [marker] = place(far);
        expect(marker.inside).toBe(false);
        expect(marker.x).toBeCloseTo(x, 6);
        expect(marker.y).toBeCloseTo(y, 6);
        expect(Math.cos(marker.angle)).toBeCloseTo(Math.cos(angle), 6);
        expect(Math.sin(marker.angle)).toBeCloseTo(Math.sin(angle), 6);
    });

    test.each([
        ['the same direction', [[2000, 700], [3000, 960]]],
        ['one corner', [[1250, 1250], [1300, 1250], [1250, 1300], [2250, 2250]]],
        ['one spot', [[900, 250], [900, 250], [900, 250], [900, 250]]],
    ])('@verified 2026-12-25: treasures in %s sit side by side on the edge', (_, points) => {
        const markers = place(...points);
        expect(markers).toHaveLength(points.length);
        expectApartOnTheEdge(markers);
    });

    test('@verified 2026-12-25: each marker keeps the rank of its treasure, whatever the order around the edge', () => {
        const markers = place([-750, 250], [300, 300], [1250, 250]);
        expect(markers.map(m => Math.round(m.x))).toEqual([40, 300, 460]);
        expect(place()).toEqual([]);
    });
});

describe('TreasuresDrawing', () => {
    const ALL = Object.fromEntries([0, 1, 2, 3, 4].map(e => [`e${e}`, Array(8).fill(true)]));
    const RESOURCES = Object.fromEntries(['Static', 'Living'].flatMap(origin => ['Fiber', 'Hide', 'Wood', 'Ore', 'Rock'].map(family => [`settingResources${origin}${family}`, ALL])));
    const LISTS = {ore4: 0, rocks: 1, portals: 2, core: 5, solo: 6};
    let lists;
    let near;

    beforeEach(async () => {
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        installRealDatabasesOnWindow();
        vi.useFakeTimers({now: Date.parse('2026-12-04T18:00:00Z')});
        radar.settings = {...RESOURCES};
        lists = (await loadFixture('treasures', 'zone-list')).messages.map(m => normalizeParams(m.parameters));
        near = {harvestables: new HarvestablesHandler(), mobs: new MobsHandler(), chests: new ChestsHandler()};
    });

    afterEach(() => vi.useRealTimers());

    function draw(list, x, y, handler = new TreasuresHandler()) {
        handler.updateList(typeof list === 'string' ? lists[LISTS[list]] : list);
        return paint(handler.treasureList, x, y);
    }

    function paint(treasures, x, y) {
        const drawing = new TreasuresDrawing();
        drawing.interpolate(treasures, x, y, 1);
        const ctx = createRecordingContext();
        ctx.fillText = (text, left, top) => ctx.calls.push(['fillText', text, left, top, ctx.fillStyle]);
        drawing.draw(ctx, treasures, {
            harvestables: near.harvestables.harvestableList, mobs: near.mobs.mobsList, chests: near.chests.chestsList,
        });
        const images = ctx.calls.filter(c => c[0] === 'drawImage').map(([, {src}, left, top, width]) => ({name: src.match(/([^/]+)\.webp$/)[1], x: left + width / 2, y: top + width / 2, width}));
        return {images, names: images.map(i => i.name), texts: ctx.calls.filter(c => c[0] === 'fillText').map(c => c[1]), calls: ctx.calls};
    }

    test('@verified 2026-12-25: far treasures are pinned on the edge with their icon and their distance in metres', () => {
        const {names, texts, images, calls} = draw('rocks', 0, -30);
        expect(names).toEqual(['rock_5_1', 'rock_5_1', 'unknown']);
        expect(texts).toEqual(['382m', '179m', '16:43']);
        expect(calls.filter(c => c[0] === 'arc')).toHaveLength(2);
        for (const {x, y} of images.slice(0, 2)) expect(Math.max(Math.abs(x - 250), Math.abs(y - 250))).toBeCloseTo(218, 6);
    });

    test('@verified 2026-12-25: a treasure in view has its icon on its spot even near the edge, without arrow nor distance', () => {
        const {names, texts, calls, images} = draw('core', 190, 60);
        expect(names[0]).toBe('fiber_7_0');
        expect(images[0].x).toBeCloseTo(250 + (7 + 23) * Math.SQRT1_2 * 4, 6);
        expect(images[0].y).toBeCloseTo(250 + (7 - 23) * Math.SQRT1_2 * 4, 6);
        expect(names[1]).toBe('power_core_0');
        expect(images[1].y).toBeCloseTo(250 + (10 + 72) * Math.SQRT1_2 * 4, 6);
        expect(texts.filter(text => text.endsWith('m'))).toHaveLength(1);
        expect(calls.filter(c => c[0] === 'stroke')).toHaveLength(1);
    });

    test('@verified 2026-12-25: the arrow lies between the icon and the target, the distance on the other side when it points down', () => {
        const list = positions => ({...lists[LISTS.solo], 2: [106], 3: [0], 4: [1], 5: positions, 6: [0]});
        for (const [position, dy] of [[[-500, 500], -1], [[500, -500], 1], [[500, 500], 0]]) {
            const {images: [icon], calls} = draw(list(position), 0, 0);
            const tip = calls.find(c => c[0] === 'moveTo');
            const text = calls.find(c => c[0] === 'fillText');
            expect(Math.sign(Math.round(tip[2] - icon.y))).toBe(dy);
            expect(Math.hypot(tip[1] - icon.x, tip[2] - icon.y)).toBeCloseTo(26, 6);
            const down = tip[2] - icon.y > 13;
            expect(text[3] > icon.y).toBe(!down);
            for (const value of [tip[1], tip[2], text[3]]) {
                expect(value).toBeGreaterThan(0);
                expect(value).toBeLessThan(500);
            }
        }
    });

    test('@verified 2026-12-25: pcap-derived: the deposit and the power core of the list are not drawn again once near, even filtered out or emptied', async () => {
        expect(draw('core', 190, 40).names).toEqual(['fiber_7_0', 'power_core_0', 'ore_6_0']);

        const node = (await loadFixture('harvestables', 'treasure')).messages.map(m => normalizeParams(m.parameters)).find(p => p[0] === 17530);
        near.harvestables.newHarvestableObject(node[0], node);
        near.mobs.NewMobEvent(normalizeParams((await loadFixture('mobs', 'power-core')).messages[0].parameters));
        expect(draw('core', 190, 40).names).toEqual(['ore_6_0']);
    });

    test('@verified 2026-12-25: pcap-derived: a listed chest is not drawn again once near, although its object carries another id', async () => {
        const list = normalizeParams((await loadFixture('treasures', 'listed-chest')).messages[0].parameters);
        const chest = normalizeParams((await loadFixture('chests', 'update')).messages[0].parameters);
        expect([list[4][0], chest[0]]).toEqual([2706, 2707]);
        expect(draw(list, 20, -100).names).toContain('unknown');

        near.chests.addChestEvent(chest);
        expect(draw(list, 20, -100).names).not.toContain('unknown');
        near.chests.chestsList[0].guid = '948561aa-f61e-50dd-9f03-a11f0e662854';
        expect(draw(list, 20, -100).names).toContain('unknown');
    });

    test('@verified 2026-12-25: pcap-derived: a listed chest keeps what was seen up close once the player is far again, through the next lists', async () => {
        const list = normalizeParams((await loadFixture('treasures', 'listed-chest')).messages[0].parameters);
        const [spawn, , emptied] = (await loadFixture('chests', 'update')).messages.map(m => normalizeParams(m.parameters));
        const handler = new TreasuresHandler();
        const drawFrom = (x, y) => draw(list, x, y, handler).names;
        expect(drawFrom(-155, 125)).toContain('unknown');

        near.chests.addChestEvent(spawn);
        drawFrom(20, -100);
        near.chests.Clear();
        expect(drawFrom(-155, 125)).toEqual(['rare', 'log_6_0']);
        expect(drawFrom(-155, 125)).toEqual(['rare', 'log_6_0']);

        near.chests.addChestEvent(spawn);
        near.chests.updateChestEvent(emptied);
        drawFrom(20, -100);
        near.chests.Clear();
        expect(drawFrom(-155, 125)).toEqual(['log_6_0']);
    });

    test('@verified 2026-12-26: a castle chest shows its colour from afar and follows its own checkbox', () => {
        const castle = type => draw({...lists[LISTS.solo], 2: [type], 3: [0], 4: [1], 5: [300, 300], 6: [0]}, 0, 0).names;
        expect([362, 363, 364, 365, 366, 367, 368, 369].map(type => castle(type)[0])).toEqual(['green', 'blue', 'rare', 'legendary', 'green', 'blue', 'rare', 'legendary']);
        radar.settings = {settingChestsBlue: false};
        expect([castle(363), castle(364)]).toEqual([[], ['rare']]);
    });

    test('@verified 2026-12-25: deposits follow the static checkboxes by family, tier and enchant, animals the living ones', () => {
        const only = (key, e, t) => { radar.settings = {...Object.fromEntries(Object.keys(RESOURCES).map(k => [k, {}])), [key]: {[`e${e}`]: Array.from({length: 8}, (_, i) => i === t - 1)}, settingChestsGreen: false, settingChestsBlue: false, settingChestsPurple: false, settingChestsYellow: false}; };
        only('settingResourcesStaticRock', 1, 5);
        expect(draw('rocks', 0, 0).names).toEqual(['rock_5_1', 'rock_5_1']);
        only('settingResourcesStaticRock', 0, 5);
        expect(draw('rocks', 0, 0).names).toEqual([]);
        only('settingResourcesLivingRock', 1, 5);
        expect(draw('rocks', 0, 0).names).toEqual([]);
        only('settingResourcesStaticOre', 4, 8);
        expect(draw('ore4', 0, 0).names).toEqual(['ore_8_4']);

        const animal = {...lists[LISTS.ore4], 2: [130, 130], 3: [0, 2]};
        only('settingResourcesLivingHide', 2, 6);
        expect(draw(animal, 0, 0).names).toEqual(['hide_6_2']);
        only('settingResourcesStaticHide', 2, 6);
        expect(draw(animal, 0, 0).names).toEqual([]);
    });

    test('@verified 2026-12-25: a chest shows while one rarity is ticked, an objective while its own checkbox is', () => {
        const rarities = {settingChestsGreen: false, settingChestsBlue: false, settingChestsPurple: false, settingChestsYellow: false};
        const all = ['smuggler_crates', 'unknown', 'dragon_portal_small', 'dragon_portal_big'];
        expect(draw('portals', 0, 0).names).toEqual(all);
        radar.settings = {...rarities};
        expect(draw('portals', 0, 0).names).toEqual(all.filter(n => n !== 'unknown'));
        radar.settings = {settingChestsDragons: false};
        expect(draw('portals', 0, 0).names).toEqual(['smuggler_crates', 'unknown']);
        radar.settings = {settingChestsCrates: false};
        expect(draw('portals', 0, 0).names).toEqual(all.filter(n => n !== 'smuggler_crates'));
        expect(draw('core', 200, 0).names).toContain('power_core_0');
        radar.settings = {settingChestsPowerCores: false};
        expect(draw('core', 200, 0).names).not.toContain('power_core_0');
        radar.settings = {settingChestsDragons: false};
        const fireDragon = {...lists[LISTS.solo], 2: [window.treasuresDatabase.types.findIndex(row => row?.i === 'DRAGONFIRE1')], 3: [0], 4: [1], 5: [0, 0], 6: [0]};
        expect(draw(fireDragon, 0, 0).names).toEqual([]);
    });

    describe('countdowns', () => {
        const ORANGE = '#FFA500';
        const GREEN = '#7CFC00';
        const at = time => vi.setSystemTime(Date.parse(`2026-12-25T${time}Z`));
        const labels = ({calls}) => calls.filter(c => c[0] === 'fillText').map(c => [c[1], c[4]]);
        let list;

        beforeEach(async () => { list = normalizeParams((await loadFixture('treasures', 'unlock-times')).messages[0].parameters); });

        test('@verified 2026-12-25: pcap-derived: the time left before a portal and a chest open shows in orange under the distance', () => {
            at('21:46:48');
            const drawn = draw(list, 0, 0);
            expect(labels(drawn)).toEqual([['235m', 'white'], ['12:10', ORANGE], ['375m', 'white'], ['3:01', ORANGE]]);
            const heights = drawn.calls.filter(c => c[0] === 'fillText').map(c => c[3]);
            expect([heights[1] - heights[0], heights[3] - heights[2]]).toEqual([12, 12]);
        });

        test('@verified 2026-12-25: pcap-derived: an open chest has no time, an open portal shows in green when it closes, then goes', () => {
            at('21:59:57');
            expect(labels(draw(list, 0, 0))).toEqual([['235m', 'white'], ['9:01', GREEN], ['375m', 'white']]);
            at('22:08:58');
            expect(draw(list, 0, 0).names).toEqual(['unknown']);
        });

        test('@verified 2026-12-25: synthetic: above an hour the time is in hours and minutes', () => {
            at('21:43:57');
            expect(labels(draw({...list, 2: [7, 104]}, 0, 0))[1]).toEqual(['3h00', ORANGE]);
        });

        test('@verified 2026-12-25: a treasure in view has its time right under its icon, without a distance', () => {
            at('21:46:48');
            const drawn = draw(list, 295, 231);
            const [text] = drawn.calls.filter(c => c[0] === 'fillText' && c[1] === '3:01');
            const icon = drawn.images[1];
            expect(text[2]).toBeCloseTo(icon.x, 6);
            expect(text[3]).toBeGreaterThan(icon.y + 11);
            expect(labels(drawn).filter(([label]) => label.endsWith('m'))).toHaveLength(1);
        });

        test('@verified 2026-12-25: a near chest keeps its time while it is locked, unless its checkboxes hide it', async () => {
            at('21:35:00');
            const locked = normalizeParams((await loadFixture('treasures', 'listed-chest')).messages[0].parameters);
            near.chests.addChestEvent(normalizeParams((await loadFixture('chests', 'update')).messages[0].parameters));
            const drawn = draw(locked, 20, -100);
            expect(drawn.names).toEqual(['log_6_0']);
            expect(labels(drawn)).toContainEqual(['0:41', ORANGE]);
            radar.settings = {settingChestsGreen: false, settingChestsBlue: false, settingChestsPurple: false, settingChestsYellow: false};
            expect(labels(draw(locked, 20, -100))).toEqual([['86m', 'white']]);
        });

        test('turbulent Mists count down in orange to their opening, far and near, then show no time', async () => {
            const mists = normalizeParams((await loadFixture('treasures', 'turbulent-mist')).messages[0].parameters);
            vi.setSystemTime(Date.parse('2026-12-26T17:18:40Z'));
            expect(labels(draw(mists, 0, 0))).toContainEqual(['1:02', ORANGE]);
            near.mobs.mobsList = [{id: 2686}];
            expect(labels(draw(mists, 180, 81))).toContainEqual(['1:02', ORANGE]);
            near.mobs.mobsList = [];
            vi.advanceTimersByTime(62000);
            expect(draw(mists, 0, 0).texts.filter(text => !text.endsWith('m'))).toEqual([]);
        });

        test('an animal has no time, although the list gives one for it', () => {
            expect(draw({...lists[LISTS.core], 2: [128, 128, 128]}, 0, 0).texts.filter(text => !text.endsWith('m'))).toEqual([]);
        });
    });

    test('what a core or turbulent Mists release is drawn on its spot, or pointed at from the edge, under the Power cores checkbox', async () => {
        const [spawned] = (await loadFixture('treasures', 'released-object')).messages.map(m => normalizeParams(m.parameters));
        const handler = new TreasuresHandler();
        handler.updateReleased(spawned);
        const onSpot = paint(handler.treasureList, 191, 81);
        expect(onSpot.names).toEqual(['power_core_wisp']);
        expect([onSpot.images[0].x, onSpot.images[0].y]).toEqual([250, 250]);
        expect(onSpot.texts).toEqual([]);
        expect(paint(handler.treasureList, 0, 0).texts).toEqual(['207m']);
        radar.settings = {settingChestsPowerCores: false};
        expect(paint(handler.treasureList, 191, 81).names).toEqual([]);
    });

    describe('sign of the Route', () => {
        const sign = (picture, posX, posY) => ({sign: picture, posX, posY, hX: 0, hY: 0});
        const exits = ['ne', 'nw', 'se', 'sw'].map(side => `exit_${side}`);

        test.each([...exits, 'travel_planner', 'safe_portal', ...Object.values(REALMGATE_PICTURES)])('synthetic: %s has its picture, a little larger than the far treasures', picture => {
            const {images} = paint([sign(picture, 30, 10)], 0, 0);
            expect(images).toEqual([expect.objectContaining({name: picture, width: 26})]);
            expect(existsSync(`web/images/Resources/${picture}.webp`)).toBe(true);
        });

        test('pcap-derived treasures, synthetic exit: a far sign points the way, apart from the treasures that lie in the same direction', () => {
            const handler = new TreasuresHandler();
            handler.updateList(lists[LISTS.rocks]);
            const [rock] = handler.treasureList;
            const {names, images, texts, calls} = paint([...handler.treasureList, sign('exit_ne', rock.posX + 1, rock.posY)], 0, -30);
            expect(names).toEqual(['rock_5_1', 'rock_5_1', 'unknown', 'exit_ne']);
            expect(texts.at(-1)).toBe('382m');
            expect(calls.filter(c => c[0] === 'stroke')).toHaveLength(3);
            expect(distance(images[0], images[3])).toBeGreaterThanOrEqual(50 - 1e-6);
        });
    });

    describe('resource areas', () => {
        const drawArea = (x, y) => paint([{area: 'Fiber', posX: 192, posY: -202, hX: 0, hY: 0}], x, y);

        test('@verified 2026-12-25: a resource area points from the edge with its distance, then sits on its spot', () => {
            near.chests.addChest(1, 192, -202, 'without a guid');
            expect(drawArea(0, 0)).toMatchObject({names: ['area_fiber'], texts: ['279m']});
            expect(drawArea(180, -190)).toMatchObject({names: ['area_fiber'], texts: []});
        });

        test('@verified 2026-12-25: it shows while one static box of its resource is ticked', () => {
            const none = Object.fromEntries([0, 1, 2, 3, 4].map(e => [`e${e}`, Array(8).fill(false)]));
            radar.settings = {...RESOURCES, settingResourcesStaticFiber: none};
            expect(drawArea(0, 0).names).toEqual([]);
            radar.settings = {settingResourcesStaticFiber: {...none, e3: [false, false, false, false, false, true, false, false]}};
            expect(drawArea(0, 0).names).toEqual(['area_fiber']);
        });

        test('@verified 2026-12-26: a box the game never fills does not show it: enchantment 4 of rock is on in every profile', () => {
            const rock = () => paint([{area: 'Rock', posX: 192, posY: -202, hX: 0, hY: 0}], 0, 0).names;
            const off = Object.fromEntries([0, 1, 2, 3].map(e => [`e${e}`, Array(8).fill(false)]));
            radar.settings = {settingResourcesStaticRock: {...off, e4: [false, false, false, true, true, true, true, true]}};
            expect(rock()).toEqual([]);
            radar.settings = {settingResourcesStaticRock: {...off, e4: Array(8).fill(false), e3: [false, false, false, true, false, false, false, false]}};
            expect(rock()).toEqual(['area_rock']);
        });
    });

    test('@verified 2026-12-25: a radar twice as large draws the edge markers twice as large and twice as far', () => {
        const at = size => { radar.settings = {...RESOURCES, settingRadarSize: size}; return draw('portals', 0, 0); };
        const [small, large] = [at(500), at(1000)];
        large.images.forEach(({x, y, width}, i) => {
            expect(x).toBeCloseTo(small.images[i].x * 2, 6);
            expect(y).toBeCloseTo(small.images[i].y * 2, 6);
            expect(width).toBeCloseTo(small.images[i].width * 2, 6);
        });
    });

    test('@verified 2026-12-25: the icon size applies to them, and the ones on the edge stay inside the radar at every setting', () => {
        const width = icon => { radar.settings = {...RESOURCES, settingRadarIconSize: icon}; return draw('portals', 0, 0).images[0].width; };
        expect([width(0.5), width(1), width(2)]).toEqual([11, 22, 44]);
        for (const settingRadarZoom of [0.1, 0.5, 1, 3]) for (const settingRadarIconSize of [0.5, 1, 2]) {
            radar.settings = {...RESOURCES, settingRadarZoom, settingRadarIconSize};
            for (const {x, y, width: w} of draw('portals', 1000, 1000).images) {
                expect(Math.min(x, y) - w / 2).toBeGreaterThan(0);
                expect(Math.max(x, y) + w / 2).toBeLessThan(500);
            }
        }
    });
});
