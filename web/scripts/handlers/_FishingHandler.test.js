// pcap-derived fixture: web/scripts/__fixtures__/ws/fishing/spawn.json
// synthetic: inline parameter objects

import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {loadCast, receive, routeFishingMessages} from '../__fixtures__/fishingCast.js';

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        getBool: vi.fn(() => true),
        get: vi.fn(() => 'pop.wav'),
        getFloat: vi.fn(() => 1),
    },
}));

const {FishingHandler, FLOAT_STATES} = await import('./FishingHandler.js');
const settingsSync = (await import('../utils/SettingsSync.js')).default;
const {default: threatSound, biteSound} = await import('../utils/AlertSound.js');

describe('FishingHandler', () => {
    let handler;

    beforeEach(() => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        vi.spyOn(biteSound, 'play').mockResolvedValue();
        handler = new FishingHandler();
    });

    describe('newFishEvent (event 359)', () => {
        // @verified 2026-04-18: fixture message with type="FishingNodeFish" (id=136) adds one Fish entry with correct fields.
        test('pcap-derived spawn: FishingNodeFish type adds Fish with type, size, and position', async () => {
            const fx = await loadFixture('fishing', 'spawn');
            const msg = fx.messages.find(m => m.parameters['4'] === 'FishingNodeFish');
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.newFishEvent(p);

            expect(handler.fishes).toHaveLength(1);
            expect(handler.fishes[0].id).toBe(p[0]);
            expect(handler.fishes[0].kind).toBe('Fish');
            expect(handler.fishes[0].posX).toBe(p[1][0]);
            expect(handler.fishes[0].posY).toBe(p[1][1]);
            expect(handler.fishes[0].sizeSpawned).toBe(p[2]);
        });

        // @verified 2026-04-24: empty-string type entries are phantom zone broadcasts, not real pools; filter drops them.
        test('pcap-derived spawn: entries with type="" are filtered out', async () => {
            const fx = await loadFixture('fishing', 'spawn');
            const emptyTypeMsgs = fx.messages.filter(m => m.parameters['4'] === '');
            expect(emptyTypeMsgs.length).toBeGreaterThan(0);

            for (const msg of emptyTypeMsgs) {
                handler.newFishEvent(normalizeParams(msg.parameters));
            }

            expect(handler.fishes).toHaveLength(0);
        });

        // @verified 2026-04-18: second event for the same id updates position and size in place without adding a new entry.
        test('pcap-derived spawn: two consecutive events for same id update existing fish in place', async () => {
            const fx = await loadFixture('fishing', 'spawn');
            const msgs = fx.messages.filter(m => m.parameters['4'] === 'FishingNodeFish');
            expect(msgs.length).toBeGreaterThanOrEqual(2);
            const firstP = normalizeParams(msgs[0].parameters);
            const id = firstP[0];

            handler.newFishEvent(firstP);
            expect(handler.fishes).toHaveLength(1);

            const updateP = {...firstP, 0: id, 1: [99.9, 88.8], 2: 7, 3: 2};
            handler.newFishEvent(updateP);

            expect(handler.fishes).toHaveLength(1);
            expect(handler.fishes[0].posX).toBe(99.9);
            expect(handler.fishes[0].posY).toBe(88.8);
            expect(handler.fishes[0].sizeSpawned).toBe(7);
        });

        test('@verified 2026-12-26: pcap-derived: each spot knows its kind and its water', async () => {
            const fx = await loadFixture('fishing', 'kinds');
            for (const msg of fx.messages) handler.newFishEvent(normalizeParams(msg.parameters));

            expect(handler.fishes.map(({id, kind, ocean}) => [id, kind, ocean])).toEqual([
                [396, 'Chest', false], [1323, 'Swarm', true], [46, 'Fish', false], [48, 'Swarm', false], [1904, 'Swarm', false],
            ]);
        });

        test.each([
            ['FishingNodeOceanShark', 'Shark', true],
            ['FishingNodeOceanChest', 'Chest', true],
            ['FishingNodeNew', 'Fish', false],
        ])('@verified 2026-12-26: synthetic: %s is a %s', (type, kind, ocean) => {
            handler.newFishEvent({0: 1, 1: [0, 0], 2: 1, 3: 0, 4: type});

            expect(handler.fishes[0]).toMatchObject({kind, ocean});
        });

        // @verified 2026-04-24: settingResourcesFishing=false no longer gates spawn; filter is applied at render so toggles take effect instantly.
        test('synthetic: settingResourcesFishing=false still adds pool to list (render-time filter only)', () => {
            settingsSync.getBool.mockReturnValue(false);

            handler.newFishEvent({0: 1, 1: [0, 0], 2: 5, 3: 0, 4: 'FishingNodeFish'});

            expect(handler.fishes).toHaveLength(1);
        });

        // @verified 2026-04-18: missing Parameters[4] (null) is falsy; newFishEvent returns early.
        test('synthetic: missing type (Parameters[4]=null) skips spawn', () => {
            handler.newFishEvent({0: 1, 1: [0, 0], 2: 5, 3: 0, 4: null});

            expect(handler.fishes).toHaveLength(0);
        });

        // @verified 2026-04-18: missing Parameters[1] (null) is falsy; newFishEvent returns early.
        test('synthetic: missing coor (Parameters[1]=null) skips spawn', () => {
            handler.newFishEvent({0: 1, 1: null, 2: 5, 3: 0, 4: 'FishingNodeFish'});

            expect(handler.fishes).toHaveLength(0);
        });
    });

    describe('fishingEnd (event 356)', () => {
        // @verified 2026-04-18: fishingEnd removes a known id.
        test('synthetic: fishingEnd removes known id from fishes', () => {
            handler.fishes.push({id: 42, posX: 0, posY: 0, sizeSpawned: 1, hX: 0, hY: 0, lastUpdateTime: Date.now(), touch() {}});

            handler.fishingEnd({0: 42});

            expect(handler.fishes).toHaveLength(0);
        });

        // @verified 2026-04-18: fishingEnd with unknown id is a no-op; list length unchanged.
        test('synthetic: fishingEnd on unknown id is no-op', () => {
            handler.fishes.push({id: 42, posX: 0, posY: 0, sizeSpawned: 1, hX: 0, hY: 0, lastUpdateTime: Date.now(), touch() {}});

            handler.fishingEnd({0: 9999});

            expect(handler.fishes).toHaveLength(1);
        });

        // @verified 2026-04-24: fishingEnd now removes fish regardless of settingResourcesFishing, mirroring the render-time filter migration.
        test('synthetic: fishingEnd removes fish even when settingResourcesFishing=false', () => {
            handler.fishes.push({id: 55, posX: 0, posY: 0, sizeSpawned: 1, hX: 0, hY: 0, lastUpdateTime: Date.now(), touch() {}});
            settingsSync.getBool.mockReturnValue(false);

            handler.fishingEnd({0: 55});

            expect(handler.fishes).toHaveLength(0);
        });
    });

    describe('cleanupStaleEntities', () => {
        // @verified 2026-04-18: entities older than maxAgeMs are removed; fresh ones stay.
        test('synthetic: cleanupStaleEntities removes stale fish, keeps fresh', () => {
            const now = Date.now();
            handler.fishes.push({id: 1, lastUpdateTime: now - 200000, posX: 0, posY: 0, touch() {}});
            handler.fishes.push({id: 2, lastUpdateTime: now - 10, posX: 0, posY: 0, touch() {}});

            const removed = handler.cleanupStaleEntities(120000);

            expect(removed).toBe(1);
            expect(handler.fishes).toHaveLength(1);
            expect(handler.fishes[0].id).toBe(2);
        });
    });

    describe('own cast', () => {
        const {WAITING, BITING, HOOKED, CAUGHT, ESCAPED} = FLOAT_STATES;

        const statesAfterEach = messages => messages.map(message => {
            receive(message);
            return handler.ownFloat?.state;
        });

        const playUntil = (messages, state) => {
            for (const message of messages) {
                receive(message);
                if (handler.ownFloat?.state === state) return;
            }
        };

        beforeEach(() => routeFishingMessages(handler));

        test.each(['win-t1', 'win-t3', 'win-t5', 'win-t3-rare', 'win-t5-rare', 'win-chest'])(
            '@verified 2026-12-27: pcap-derived: the float of a won cast is followed until it leaves (%s)', async scenario => {
                const messages = await loadCast(scenario);

                expect(statesAfterEach(messages)).toEqual([
                    undefined, undefined, WAITING, BITING, BITING, HOOKED, HOOKED, CAUGHT, undefined,
                ]);
            });

        test('@verified 2026-12-27: pcap-derived: after a missed bite the same float waits again', async () => {
            const messages = await loadCast('missed-then-win');

            expect(statesAfterEach(messages)).toEqual([
                undefined, undefined, WAITING, BITING, WAITING, BITING, BITING, HOOKED, HOOKED, CAUGHT, undefined,
            ]);
        });

        test('@verified 2026-12-27: pcap-derived: a lost fish gives its catch back to the pool', async () => {
            const messages = await loadCast('lost');
            playUntil(messages, HOOKED);
            const {pool} = handler.ownFloat;
            expect(pool.sizeSpawned).toBe(0);

            const states = statesAfterEach(messages.slice(-3));

            expect(states).toEqual([ESCAPED, ESCAPED, undefined]);
            expect(pool.sizeSpawned).toBe(1);
        });

        test('@verified 2026-12-27: pcap-derived: a cast cancelled before the bite leaves nothing', async () => {
            const messages = await loadCast('cancelled');

            expect(statesAfterEach(messages)).toEqual([undefined, undefined, WAITING, undefined]);
        });

        test('@verified 2026-12-27: pcap-derived: the float of another player is never the own one', async () => {
            const messages = await loadCast('other-player');
            const castPoint = messages.find(({kind}) => kind === 'request').parameters[1];
            const floats = messages.filter(({parameters}) => parameters[252] === 359);
            const ownIds = floats.filter(({parameters}) => parameters[1][0] === castPoint[0]).map(({parameters}) => parameters[0]);
            const allIds = floats.map(({parameters}) => parameters[0]);

            const seen = messages.map(message => {
                receive(message);
                return handler.ownFloat?.id;
            });

            expect(new Set(allIds).size).toBe(2);
            expect(new Set(seen.filter(Boolean))).toEqual(new Set(ownIds));
        });

        test.each([
            ['win-t1', [1, 3.5]],
            ['win-t3', [2, 4]],
            ['win-t5', [1.2, 30]],
            ['win-t3-rare', [1.5, 3]],
            ['win-t5-rare', [1.1, 35]],
            ['win-chest', [0.75, 60]],
        ])('@verified 2026-12-27: pcap-derived: the hook brings the values of the mini-game (%s)', async (scenario, [first, second]) => {
            const messages = await loadCast(scenario);
            playUntil(messages, HOOKED);
            expect(handler.ownFloat.hookValues).toBeUndefined();

            playUntil(messages.slice(-3), CAUGHT);

            expect(handler.ownFloat.hookValues).toEqual([expect.closeTo(first, 5), expect.closeTo(second, 5)]);
        });

        test.each([
            ['win-t5-rare', 'Swarm', 4],
            ['win-t5', 'Fish', 1],
            ['win-chest', 'Chest', 1],
        ])('@verified 2026-12-27: pcap-derived: the float knows the pool under it (%s)', async (scenario, kind, sizeSpawned) => {
            playUntil(await loadCast(scenario), WAITING);

            expect(handler.ownFloat.pool).toMatchObject({kind, sizeSpawned});
        });

        test('@verified 2026-12-27: pcap-derived: a float that lands beside a lone fish is in open water', async () => {
            playUntil(await loadCast('cancelled'), WAITING);

            expect(handler.fishes).toHaveLength(1);
            expect(handler.ownFloat.pool).toBeUndefined();
        });

        test.each([
            ['FishingNodeFish', 2],
            ['FishingNodeChest', 2],
            ['FishingNodeOceanShark', 2],
            ['FishingNodeSwarm', 4],
            ['FishingNodeOceanSwarm', 5],
        ])('synthetic: a %s holds the points up to %d away', (type, radius) => {
            handler.newFishEvent({0: 1, 1: [10, 10], 2: 1, 3: 0, 4: type});

            expect(handler.poolAt(10, 10 + radius)?.id).toBe(1);
            expect(handler.poolAt(10, 10.1 + radius)).toBeUndefined();
        });

        test.each([
            ['on a sea shoal', ['OceanSwarm'], true],
            ['on a freshwater shoal, with a sea shoal elsewhere', ['Swarm', 'OceanSwarm'], false],
            ['in open water, with a sea shoal elsewhere', [null, 'OceanSwarm'], true],
            ['in open water, with a freshwater shoal elsewhere', [null, 'Swarm'], false],
        ])('synthetic: the water under a float %s', (_, [here, elsewhere], atSea) => {
            if (here) handler.newFishEvent({0: 1, 1: [0, 0], 2: 1, 3: 0, 4: `FishingNode${here}`});
            if (elsewhere) handler.newFishEvent({0: 2, 1: [90, 90], 2: 1, 3: 0, 4: `FishingNode${elsewhere}`});
            handler.castLine({1: [0, 0]});
            handler.updateFloat({0: 3, 1: [0, 0], 4: WAITING});

            expect(handler.ownFloat.atSea).toBe(atSea);
        });

        test('@verified 2026-12-27: pcap-derived: the clock starts again at each change of the float', async () => {
            vi.useFakeTimers({now: 1000});
            const messages = await loadCast('missed-then-win');
            playUntil(messages, WAITING);
            expect(handler.ownFloat.stateSince).toBe(1000);

            vi.setSystemTime(2500);
            playUntil(messages.slice(3), BITING);

            expect(handler.ownFloat.stateSince).toBe(2500);
            vi.useRealTimers();
        });

        describe('bite sound', () => {
            const playCast = async scenario => (await loadCast(scenario)).forEach(receive);

            beforeEach(() => {
                threatSound.playedAt = -Infinity;
            });

            afterEach(() => vi.useRealTimers());

            test.each([
                ['win-t5', 1],
                ['missed-then-win', 2],
                ['other-player', 1],
                ['cancelled', 0],
            ])('@verified 2026-12-27: pcap-derived: one sound per bite on the own line (%s: %i)', async (scenario, bites) => {
                await playCast(scenario);

                expect(biteSound.play).toHaveBeenCalledTimes(bites);
            });

            test('@verified 2026-12-27: pcap-derived: no sound when it is off', async () => {
                settingsSync.getBool.mockImplementation(key => key !== 'settingResourcesFishingBiteSound');

                await playCast('win-t5');

                expect(biteSound.play).not.toHaveBeenCalled();
            });

            test.each([[999, 0], [1000, 1]])('@verified 2026-12-27: pcap-derived: %i ms after a threat sound, %i bite sound', async (wait, sounds) => {
                vi.useFakeTimers({now: 5000});
                vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok: true}));
                await threatSound.play();
                vi.advanceTimersByTime(wait);

                await playCast('win-t5');

                expect(biteSound.play).toHaveBeenCalledTimes(sounds);
                vi.unstubAllGlobals();
            });
        });

        test('@verified 2026-12-27: pcap-derived: a radar page opened after the cast shows nothing', async () => {
            const messages = await loadCast('win-t5');
            const afterTheCast = messages.slice(messages.findIndex(({kind}) => kind === 'request') + 1);

            expect(statesAfterEach(afterTheCast)).toEqual(afterTheCast.map(() => undefined));
        });

        test('@verified 2026-12-27: pcap-derived: a new cast starts afresh when the end of the last one was missed', async () => {
            const won = await loadCast('win-t5-rare');
            won.slice(0, -1).forEach(receive);
            const next = await loadCast('cancelled');

            expect(statesAfterEach(next)).toEqual([CAUGHT, undefined, WAITING, undefined]);
        });

        test('@verified 2026-12-27: pcap-derived: a pool the page learns of during the cast is the one under the float', async () => {
            const [, ...withoutThePool] = await loadCast('win-chest');
            playUntil(withoutThePool, WAITING);
            expect(handler.ownFloat.pool).toBeUndefined();

            playUntil(withoutThePool.slice(2), HOOKED);

            expect(handler.ownFloat.pool.kind).toBe('Chest');
        });

        test('@verified 2026-12-27: pcap-derived: a zone change ends the cast, in the water or on its way', async () => {
            const messages = await loadCast('win-t5');
            playUntil(messages, WAITING);
            handler.Clear();
            expect(handler.ownFloat).toBeNull();

            const [pool, cast, landing] = messages;
            receive(pool);
            receive(cast);
            handler.Clear();
            receive(landing);

            expect(handler.ownFloat).toBeNull();
        });
    });
});
