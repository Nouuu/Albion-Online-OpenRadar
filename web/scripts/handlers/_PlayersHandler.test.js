import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';
import {loadFixture, normalizeParams} from '../__fixtures__/loader.js';
import {loadRealItemsDatabase, loadRealZonesDatabase} from '../__fixtures__/realDatabases.js';
import {mountPage} from '../__fixtures__/pageMarkup.js';
import * as PlayerListRenderer from '../core/PlayerListRenderer.js';

const {registryDefault} = await vi.hoisted(() => import('../utils/SettingsRegistry.js'));

vi.mock('../utils/SettingsSync.js', () => ({
    default: {
        get: vi.fn(key => registryDefault(key)),
        getBool: vi.fn(() => true),
        getNumber: vi.fn(key => registryDefault(key)),
        getFloat: vi.fn(key => registryDefault(key)),
        getJSON: vi.fn(() => null),
    },
}));

vi.mock('../data/ZonesDatabase.js', async importOriginal => ({
    ...await importOriginal(),
    default: {
        getPvpType: vi.fn(() => 'safe'),
    },
}));

const {PlayersHandler} = await import('./PlayersHandler.js');
const alertSound = (await import('../utils/AlertSound.js')).default;
const settingsSync = (await import('../utils/SettingsSync.js')).default;
const zonesDatabase = (await import('../data/ZonesDatabase.js')).default;
const realZones = loadRealZonesDatabase();
const redZoneId = '1205';

describe('PlayersHandler', () => {
    let handler;

    beforeEach(() => {
        vi.clearAllMocks();
        settingsSync.getBool.mockReturnValue(true);
        settingsSync.getNumber.mockImplementation(key => registryDefault(key));
        zonesDatabase.getPvpType.mockReturnValue('safe');

        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        window.currentMapId = 'safe-zone-01';
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok: true, status: 204}));

        handler = new PlayersHandler();
    });

    afterEach(() => {
        document.body.querySelectorAll('.bg-error\\/60').forEach(el => el.remove());
    });

    // ---------------------------------------------------------------------------
    // handleNewPlayerEvent (event 29)
    // ---------------------------------------------------------------------------
    describe('handleNewPlayerEvent (event 29)', () => {
        // @verified 2026-09-03: pcap-derived players/naked-spawn.json, 2026-09-03 Mists capture. Two of 112 spawns
        // carry Parameters[40] as a byte array of ten zeros instead of an int array, and no equipment event ever
        // follows. The player lists with no items and no item power, and nothing throws.
        test('pcap-derived naked-spawn: byte-array equipment lists the player with no items', async () => {
            window.itemsDatabase = loadRealItemsDatabase();
            const fx = await loadFixture('players', 'naked-spawn');
            expect(fx.messages).toHaveLength(2);

            for (const msg of fx.messages) {
                const p = normalizeParams(msg.parameters);
                expect(Array.isArray(p[40])).toBe(false);
                handler.handleNewPlayerEvent(p[0], p);
            }

            expect(handler.getSize()).toBe(2);
            for (const player of handler.playersList) {
                expect(player.getAverageItemPower()).toBeNull();
            }
        });

        // @verified 2026-04-18: passive player (faction=0) from pcap adds a Player entity to the list.
        test('pcap-derived spawn: passive player faction=0 adds entity', async () => {
            const fx = await loadFixture('players', 'spawn');
            const msg = fx.messages.find(m => m.parameters['53'] === 0);
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.handleNewPlayerEvent(p[0], p);

            expect(handler.getSize()).toBe(1);
            const player = handler.playersList[0];
            expect(player.id).toBe(p[0]);
            expect(player.nickname).toBe(p[1]);
            expect(player.faction).toBe(0);
        });

        // @verified 2026-04-18: faction player (faction=5) lands with stored faction value.
        // pcap-derived players/faction-spawn.json, 2026-04 capture: the only faction-flagged spawn in the corpus.
        // Its equipment ids predate Dragonfire; only Parameters[53] is read here.
        test('pcap-derived faction-spawn: faction=5 player stores faction field', async () => {
            const fx = await loadFixture('players', 'faction-spawn');
            const msg = fx.messages.find(m => m.parameters['53'] === 5);
            expect(msg).toBeDefined();
            const p = normalizeParams(msg.parameters);

            handler.handleNewPlayerEvent(p[0], p);

            expect(handler.playersList[0].faction).toBe(5);
        });

        // @suspect 2026-04-18 PLAY-1 (issue #65): hostile player in unknown zone does not trigger alert because zonesDatabase falls back to 'safe' for missing zones, and isPlayerThreat returns false for 'safe'.
        test('synthetic hostile in unknown zone: alert should fire but does not', () => {
            zonesDatabase.getPvpType.mockReturnValue('safe');
            window.currentMapId = 'UNMAPPED_AVALON_HIDEOUT';
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(handler.getSize()).toBe(1);
            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: duplicate id does not add second entity to list.
        test('synthetic: duplicate spawn for same id keeps list size at 1', () => {
            const params = {1: 'Alice', 8: '', 53: 0, 51: null, 40: [], 43: []};
            handler.handleNewPlayerEvent(42, params);
            handler.handleNewPlayerEvent(42, params);

            expect(handler.getSize()).toBe(1);
        });

        // @verified 2026-04-18: duplicate spawn still returns 2 (the normal return value of the method).
        test('synthetic: duplicate spawn returns 2', () => {
            const params = {1: 'Alice', 8: '', 53: 0, 51: null, 40: [], 43: []};
            handler.handleNewPlayerEvent(42, params);
            const result = handler.handleNewPlayerEvent(42, params);

            expect(result).toBe(2);
        });

        // @verified 2026-09-24: detection off still tracks the player, so turning it on shows the list at once,
        // while the alert gate stays shut.
        test('synthetic: settingPlayersDetect=false tracks the player without alerting and returns 2', () => {
            zonesDatabase.getPvpType.mockImplementation(id => realZones.getPvpType(id));
            window.currentMapId = redZoneId;
            settingsSync.getBool.mockImplementation(k => k !== 'settingPlayersDetect');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            const flashSpy = vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});

            const result = handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(handler.getSize()).toBe(1);
            expect(result).toBe(2);
            expect(playSpy).not.toHaveBeenCalled();
            expect(flashSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-09-24: tracking stops at a fixed 100; Max players only caps the displayed list.
        test('synthetic: tracking caps at 100 while Max players caps the displayed list', () => {
            settingsSync.getNumber.mockImplementation(k => k === 'settingPlayersMaxDisplayed' ? 2 : registryDefault(k));
            for (let id = 1; id <= 101; id++) {
                handler.handleNewPlayerEvent(id, {1: `P${id}`, 8: '', 53: 0, 51: null, 40: [], 43: []});
            }

            expect(handler.getSize()).toBe(100);
            expect(handler.playersList.some(p => p.id === 101)).toBe(false);
            expect(handler.getPlayersByType().passive.map(p => p.id)).toEqual([1, 2]);
        });

        // @verified 2026-04-18: passive player in safe zone does not trigger audio.
        test('synthetic: passive faction=0 in safe zone does not play sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('safe');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: hostile in safe zone does not trigger audio (isPlayerThreat returns false for 'safe').
        test('synthetic: hostile faction=255 in safe zone does not play sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('safe');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: hostile faction=255 in red zone triggers audio alert.
        test('synthetic: hostile faction=255 in red zone plays sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-04-18: in black zone isPlayerThreat returns true for any faction including passive=0.
        test('synthetic: passive faction=0 in black zone plays sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('black');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-04-18: alert gate requires mapId to be truthy; null mapId blocks both flash and sound.
        test('synthetic: missing mapId suppresses alert even in red zone', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            window.currentMapId = null;
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: when both settingAlertFlash and settingAlertSound are false, no DOM flash element is created and no audio fires.
        test('synthetic: settingAlertFlash=false and settingAlertSound=false suppress all alerts in red zone', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getBool.mockImplementation(k => {
                if (k === 'settingAlertFlash' || k === 'settingAlertSound') return false;
                return true;
            });
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
            expect(document.body.querySelectorAll('.bg-error\\/60').length).toBe(0);
        });

        // @verified 2026-08-02: the ignore list written by the Ignore List page gates the spawn alert. The page states
        // that listed players do not trigger sound alerts or screen flashes, and PLAYERS.md specifies the match runs
        // on nickname, guild or alliance.
        test.each([
            ['nickname', ['Ignored'], {1: 'Ignored', 8: 'SomeGuild', 51: 'SomeAlliance'}],
            ['guild', ['IgnoredGuild'], {1: 'Someone', 8: 'IgnoredGuild', 51: 'SomeAlliance'}],
            ['alliance', ['IgnoredAlliance'], {1: 'Someone', 8: 'SomeGuild', 51: 'IgnoredAlliance'}],
        ])('synthetic: player ignored by %s does not alert in red zone', (_label, settingIgnoreList, identity) => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? settingIgnoreList : null);
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            const flashSpy = vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {...identity, 53: 255, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
            expect(flashSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-08-02: the match is case and whitespace insensitive, so a list entry typed by hand still hits.
        test('synthetic: ignore list match is case and whitespace insensitive', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? ['  iGnOrEd  '] : null);
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Ignored', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-08-02: a non-empty ignore list that does not match still lets the alert through, so the gate
        // cannot silence every threat once the user adds a single name.
        test('synthetic: non-matching ignore list still alerts in red zone', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? ['SomeoneElse'] : null);
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-08-02: an empty guild must not match an empty ignore entry, which would ignore everyone.
        test('synthetic: blank identity fields do not match a blank ignore entry', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? ['   '] : null);
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-09-24: the PlayerDetected log reports the same threat verdict as the alert gate.
        test.each([
            ['repeat spawn of a known hostile without faction', true, [{1: 'Bob', 8: '', 53: 255, 51: null, 40: [], 43: []}, {1: 'Bob', 40: [], 43: []}], true],
            ['hostile spawn with detection off', false, [{1: 'Bob', 8: '', 53: 255, 51: null, 40: [], 43: []}], false],
        ])('synthetic: logged isThreat follows the alert gate on %s', (_label, detect, spawns, expected) => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getBool.mockImplementation(k => k === 'settingPlayersDetect' ? detect : true);
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});

            spawns.forEach(params => handler.handleNewPlayerEvent(1, params));

            const logged = window.logger.info.mock.calls.filter(([, event]) => event === 'PlayerDetected').at(-1)[2];
            expect(logged.isThreat).toBe(expected);
            expect(playSpy).toHaveBeenCalledTimes(expected ? spawns.length : 0);
        });

        // @characterization 2026-04-18: settingAlertFlash=true and threat present appends a flash div to document.body.
        test('synthetic: settingAlertFlash=true with threat appends flash div to body', () => {
            zonesDatabase.getPvpType.mockImplementation(id => realZones.getPvpType(id));
            window.currentMapId = redZoneId;
            settingsSync.getBool.mockImplementation(k => k !== 'settingAlertSound');

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(document.body.querySelectorAll('.bg-error\\/60').length).toBeGreaterThanOrEqual(1);
        });
    });

    // ---------------------------------------------------------------------------
    // handleNewPlayerEvent upsert on a repeat event
    // ---------------------------------------------------------------------------
    describe('handleNewPlayerEvent upsert (event 29)', () => {
        // @verified 2026-07-24: a repeat spawn refreshes equipment instead of dropping the event.
        test('synthetic: repeat spawn refreshes equipments', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [1, 2], 43: []});

            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [5453, 5478], 43: []});

            expect(handler.getSize()).toBe(1);
            expect(handler.playersList[0].equipments).toEqual([5453, 5478]);
        });

        // @verified 2026-07-24: a repeat spawn with no equipment keeps the known set.
        test('synthetic: repeat spawn with empty equipment keeps the known set', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [5453], 43: []});

            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});

            expect(handler.playersList[0].equipments).toEqual([5453]);
        });

        // @verified 2026-07-24: a repeat spawn refreshes spells the same way.
        test('synthetic: repeat spawn refreshes spells', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: [10]});

            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: [20, 30]});

            expect(handler.playersList[0].spells).toEqual([20, 30]);
        });

        // @verified 2026-07-24: identity fields follow the latest event.
        test('synthetic: repeat spawn refreshes nickname, guild, alliance and faction', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: 'OldGuild', 53: 0, 51: 'OldAlly', 40: [], 43: []});

            handler.handleNewPlayerEvent(1, {1: 'Bobby', 8: 'NewGuild', 53: 255, 51: 'NewAlly', 40: [], 43: []});

            const p = handler.playersList[0];
            expect(p.nickname).toBe('Bobby');
            expect(p.guildName).toBe('NewGuild');
            expect(p.allianceName).toBe('NewAlly');
            expect(p.faction).toBe(255);
        });

        // @verified 2026-07-24: an upsert refreshes the staleness clock so cleanup does not drop a live player.
        test('synthetic: repeat spawn touches lastUpdateTime', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});
            const touchSpy = vi.spyOn(handler.playersList[0], 'touch');

            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});

            expect(touchSpy).toHaveBeenCalled();
        });

        // @verified 2026-08-02: a repeat spawn without alliance or faction must not reset a hostile to passive and silence the alert.
        test('synthetic: repeat spawn without alliance or faction keeps them, along with nickname and guild', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: 'Guild', 53: 5, 51: 'Ally', 40: [], 43: []});

            handler.handleNewPlayerEvent(1, {40: [], 43: []});

            const p = handler.playersList[0];
            expect(p.nickname).toBe('Bob');
            expect(p.guildName).toBe('Guild');
            expect(p.allianceName).toBe('Ally');
            expect(p.faction).toBe(5);
        });
    });

    // ---------------------------------------------------------------------------
    // updatePlayerFaction (event 363)
    // ---------------------------------------------------------------------------
    describe('updatePlayerFaction (event 363)', () => {
        // @verified 2026-04-18: pcap faction-change event has newFaction=5 for all 3 observed messages.
        test('pcap-derived faction-change: faction stored on known player', async () => {
            const fx = await loadFixture('players', 'faction-change');
            const msg = fx.messages[0];
            const id = msg.parameters['0'];
            const newFaction = msg.parameters['1'];

            handler.handleNewPlayerEvent(id, {1: 'TestPlayer', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.updatePlayerFaction(id, newFaction);

            const player = handler.playersList.find(p => p.id === id);
            expect(player.faction).toBe(newFaction);
        });

        // @verified 2026-04-18: unknown id is a no-op; no exception, no entity created.
        test('synthetic: unknown id is no-op', () => {
            expect(() => handler.updatePlayerFaction(9999, 255)).not.toThrow();
            expect(handler.getSize()).toBe(0);
        });

        // @verified 2026-04-18: passive to hostile transition in red zone fires audio alert.
        test('synthetic: passive-to-hostile transition in red zone plays sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            handler.handleNewPlayerEvent(1, {1: 'Alice', 8: '', 53: 0, 51: null, 40: [], 43: []});
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.updatePlayerFaction(1, 255);

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-04-18: already-hostile player does not re-fire alert on repeated hostile update.
        test('synthetic: hostile-to-hostile does not play sound again', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            handler.handleNewPlayerEvent(1, {1: 'Alice', 8: '', 53: 255, 51: null, 40: [], 43: []});
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.updatePlayerFaction(1, 255);

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: hostile-to-passive transition does not play sound.
        test('synthetic: hostile-to-passive does not play sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            handler.handleNewPlayerEvent(1, {1: 'Alice', 8: '', 53: 255, 51: null, 40: [], 43: []});
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.updatePlayerFaction(1, 0);

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-04-18: passive-to-hostile in safe zone does not play sound (isPlayerThreat false for safe).
        test('synthetic: passive-to-hostile in safe zone does not play sound', () => {
            zonesDatabase.getPvpType.mockReturnValue('safe');
            handler.handleNewPlayerEvent(1, {1: 'Alice', 8: '', 53: 0, 51: null, 40: [], 43: []});
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.updatePlayerFaction(1, 255);

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-08-02 (PLAY-2): a player on the ignore list stays silent when their faction flips to hostile.
        test('synthetic PLAY-2: ignored player does not trigger alert on faction change in red zone', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? ['Alice'] : null);
            handler.handleNewPlayerEvent(1, {1: 'Alice', 8: '', 53: 0, 51: null, 40: [], 43: []});
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.updatePlayerFaction(1, 255);

            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-08-02: a player absent from the ignore list still alerts on the same transition.
        test('synthetic: non-ignored player still triggers alert on faction change in red zone', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? ['SomeoneElse'] : null);
            handler.handleNewPlayerEvent(1, {1: 'Alice', 8: '', 53: 0, 51: null, 40: [], 43: []});
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.updatePlayerFaction(1, 255);

            expect(playSpy).toHaveBeenCalled();
        });
    });

    // ---------------------------------------------------------------------------
    // handleMountedPlayerEvent (event 211)
    // ---------------------------------------------------------------------------
    describe('handleMountedPlayerEvent (event 211)', () => {
        // @verified 2026-04-18: pcap message with param11=true (boolean) sets mounted=true.
        test('pcap-derived mounted: param11=true sets player mounted', async () => {
            const fx = await loadFixture('players', 'mounted');
            const msg = fx.messages.find(m => m.parameters['11'] === true);
            expect(msg).toBeDefined();
            const id = msg.parameters['0'];

            handler.handleNewPlayerEvent(id, {1: 'Rider', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleMountedPlayerEvent(id, normalizeParams(msg.parameters));

            expect(handler.playersList.find(p => p.id === id).mounted).toBe(true);
        });

        // @verified 2026-04-18: pcap message with param10=-1 (number) is coerced equal to '-1' string and sets mounted=true.
        test('pcap-derived mounted: param10=-1 (numeric) sets player mounted via ten==-1 branch', async () => {
            const fx = await loadFixture('players', 'mounted');
            const msg = fx.messages.find(m => m.parameters['10'] === -1 && m.parameters['11'] !== true);
            if (!msg) {
                // All pcap messages with param10=-1 also have param11=true; use synthetic.
                const id = 77;
                handler.handleNewPlayerEvent(id, {1: 'MountUser', 8: '', 53: 0, 51: null, 40: [], 43: []});
                handler.handleMountedPlayerEvent(id, {10: -1, 11: false});
                expect(handler.playersList.find(p => p.id === id).mounted).toBe(true);
            } else {
                const id = msg.parameters['0'];
                handler.handleNewPlayerEvent(id, {1: 'Rider', 8: '', 53: 0, 51: null, 40: [], 43: []});
                handler.handleMountedPlayerEvent(id, normalizeParams(msg.parameters));
                expect(handler.playersList.find(p => p.id === id).mounted).toBe(true);
            }
        });

        // @verified 2026-04-18: param11=false and param10 absent sets mounted=false.
        test('synthetic: param11=false and no param10 sets mounted=false', () => {
            const id = 88;
            handler.handleNewPlayerEvent(id, {1: 'Walker', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.playersList[0].mounted = true;

            handler.handleMountedPlayerEvent(id, {10: undefined, 11: false});

            expect(handler.playersList[0].mounted).toBe(false);
        });
    });

    // ---------------------------------------------------------------------------
    // Health updates (events 91 and 6)
    // ---------------------------------------------------------------------------
    describe('UpdatePlayerHealth (events 91 and 96)', () => {
        // synthetic: the values of a capture where a player goes down, at 83 of 2147, and the health is left out
        test('@verified 2026-12-26: a health left out of the event is 0', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.UpdatePlayerHealth({0: 1, 2: 83, 3: 2147});
            handler.UpdatePlayerHealth({0: 1, 3: 2147, 5: 357.8});
            expect([handler.playersList[0].currentHealth, handler.playersList[0].initialHealth]).toEqual([0, 2147]);
        });

        // @verified 2026-04-18: both currentHealth and initialHealth stored for known player.
        test('synthetic: sets currentHealth and initialHealth for known player', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});

            handler.UpdatePlayerHealth({0: 1, 2: 850, 3: 1000});

            const p = handler.playersList[0];
            expect(p.currentHealth).toBe(850);
            expect(p.initialHealth).toBe(1000);
        });

        // @verified 2026-04-18: unknown id is a no-op.
        test('synthetic: unknown id is no-op', () => {
            expect(() => handler.UpdatePlayerHealth({0: 9999, 2: 500, 3: 1000})).not.toThrow();
        });
    });

    describe('UpdatePlayerLooseHealth (event 6)', () => {
        // @verified 2026-04-18: sets currentHealth from param[3], does not touch initialHealth.
        test('synthetic: sets currentHealth from param[3] for known player', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.playersList[0].initialHealth = 1000;

            handler.UpdatePlayerLooseHealth({0: 1, 3: 600});

            const p = handler.playersList[0];
            expect(p.currentHealth).toBe(600);
            expect(p.initialHealth).toBe(1000);
        });

        // @verified 2026-04-18: unknown id is a no-op.
        test('synthetic: unknown id is no-op', () => {
            expect(() => handler.UpdatePlayerLooseHealth({0: 9999, 3: 200})).not.toThrow();
        });
    });

    // ---------------------------------------------------------------------------
    // updateItems (event 90)
    // ---------------------------------------------------------------------------
    describe('updateItems (event 90)', () => {
        // @verified 2026-07-24: pcap equipment message stores slots on the field PlayerListRenderer reads.
        test('pcap-derived equipment: slots stored on equipments and touch called', async () => {
            const fx = await loadFixture('players', 'equipment');
            const msg = fx.messages[0];
            const id = msg.parameters['0'];
            const items = msg.parameters['2'];

            handler.handleNewPlayerEvent(id, {1: 'Geared', 8: '', 53: 0, 51: null, 40: [], 43: []});
            const touchSpy = vi.spyOn(handler.playersList[0], 'touch');

            handler.updateItems(id, normalizeParams(msg.parameters));

            const p = handler.playersList[0];
            expect(p.equipments).toEqual(items);
            expect(touchSpy).toHaveBeenCalled();
        });

        // @verified 2026-04-18: unknown id results in no entity created and no throw.
        test('synthetic: unknown id is no-op', () => {
            expect(() => handler.updateItems(9999, {2: [1, 2, 3]})).not.toThrow();
            expect(handler.getSize()).toBe(0);
        });

        // @verified 2026-07-24: a message with no Parameters[2] leaves the stored slots untouched.
        test('synthetic: missing Parameters[2] leaves equipments untouched', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.updateItems(1, {2: [0, 0, 5453]});

            handler.updateItems(1, {0: 1});

            expect(handler.playersList[0].equipments).toEqual([0, 0, 5453]);
        });

        // @verified 2026-07-24: an empty slot array does not erase what the player already carries.
        test('synthetic: empty array does not downgrade stored equipment', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.updateItems(1, {2: [0, 0, 5453]});

            handler.updateItems(1, {2: []});

            expect(handler.playersList[0].equipments).toEqual([0, 0, 5453]);
        });

        // @verified 2026-07-24: a non-array payload is ignored rather than stored.
        test('synthetic: non-array Parameters[2] is ignored', () => {
            handler.handleNewPlayerEvent(1, {1: 'Bob', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.updateItems(1, {2: [0, 0, 5453]});

            handler.updateItems(1, {2: 'not-an-array'});

            expect(handler.playersList[0].equipments).toEqual([0, 0, 5453]);
        });
    });

    // ---------------------------------------------------------------------------
    // Local player position (opRequest 22)
    // ---------------------------------------------------------------------------
    describe('updateLocalPlayerPosition', () => {
        // @verified 2026-04-18: posX and posY stored on localPlayer.
        test('synthetic: stores posX and posY on localPlayer', () => {
            handler.updateLocalPlayerPosition(123.4, 567.8);

            expect(handler.localPlayer.posX).toBe(123.4);
            expect(handler.localPlayer.posY).toBe(567.8);
        });
    });

    // ---------------------------------------------------------------------------
    // Lifecycle
    // ---------------------------------------------------------------------------
    describe('lifecycle', () => {
        // @verified 2026-04-18: removePlayer removes matching entity from list.
        test('synthetic: removePlayer removes the target entity', () => {
            handler.handleNewPlayerEvent(1, {1: 'A', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'B', 8: '', 53: 0, 51: null, 40: [], 43: []});

            handler.removePlayer(1);

            expect(handler.getSize()).toBe(1);
            expect(handler.playersList[0].id).toBe(2);
        });

        // @verified 2026-04-18: Clear empties playersList.
        test('synthetic: Clear empties playersList', () => {
            handler.handleNewPlayerEvent(1, {1: 'A', 8: '', 53: 0, 51: null, 40: [], 43: []});

            handler.Clear();

            expect(handler.getSize()).toBe(0);
        });

        // @verified 2026-04-18: cleanupStaleEntities removes players older than maxAgeMs and returns count.
        test('synthetic: cleanupStaleEntities removes stale players', () => {
            handler.handleNewPlayerEvent(1, {1: 'Old', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Fresh', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.playersList[0].lastUpdateTime = Date.now() - 400000;
            handler.playersList[1].lastUpdateTime = Date.now();

            const removed = handler.cleanupStaleEntities(300000);

            expect(removed).toBe(1);
            expect(handler.getSize()).toBe(1);
            expect(handler.playersList[0].id).toBe(2);
        });

        // @verified 2026-04-18: getSize returns the current player count.
        test('synthetic: getSize reflects current list size', () => {
            expect(handler.getSize()).toBe(0);
            handler.handleNewPlayerEvent(1, {1: 'A', 8: '', 53: 0, 51: null, 40: [], 43: []});
            expect(handler.getSize()).toBe(1);
        });
    });

    // ---------------------------------------------------------------------------
    // getFilteredPlayers
    // ---------------------------------------------------------------------------
    describe('getFilteredPlayers', () => {
        // @verified 2026-04-18: in black zone with settingPlayersHostile=false, list is empty regardless of player faction.
        test('synthetic: black zone with settingPlayersHostile=false returns empty list', () => {
            zonesDatabase.getPvpType.mockReturnValue('black');
            settingsSync.getBool.mockImplementation(k => k !== 'settingPlayersHostile');
            handler.handleNewPlayerEvent(1, {1: 'A', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'B', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(handler.getFilteredPlayers()).toHaveLength(0);
        });

        // @verified 2026-04-18: in red zone with settingPlayersPassive=false, passive players are removed but hostile kept.
        test('synthetic: red zone with settingPlayersPassive=false removes passive, keeps hostile', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getBool.mockImplementation(k => {
                if (k === 'settingPlayersPassive') return false;
                return true;
            });
            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            const result = handler.getFilteredPlayers();

            expect(result).toHaveLength(1);
            expect(result[0].faction).toBe(255);
        });
    });

    // ---------------------------------------------------------------------------
    // getPlayersByType
    // ---------------------------------------------------------------------------
    describe('getPlayersByType', () => {
        // synthetic: five passive players arrive first, then one of a faction, then one hostile
        describe('more players around than the list may show', () => {
            const listed = max => {
                settingsSync.getNumber.mockImplementation(k => k === 'settingPlayersMaxDisplayed' ? max : registryDefault(k));
                [0, 0, 0, 0, 0, 3, 255].forEach((faction, i) => handler.handleNewPlayerEvent(i + 1, {1: `P${i + 1}`, 8: '', 53: faction, 51: null, 40: [], 43: []}));
                const {hostile, faction, passive} = handler.getPlayersByType();
                return [hostile, faction, passive].map(players => players.map(p => p.id));
            };

            test.each([[5, [[7], [6], [1, 2, 3]]], [2, [[7], [6], []]], [1, [[7], [], []]], [50, [[7], [6], [1, 2, 3, 4, 5]]]])('@verified 2026-12-26: a list of %i keeps hostile players first, then factions, then passive ones as they came', (max, expected) => {
                zonesDatabase.getPvpType.mockReturnValue('yellow');
                expect(listed(max)).toEqual(expected);
            });

            test('@verified 2026-12-26: in a black zone everyone is hostile and the first ones that came stay', () => {
                zonesDatabase.getPvpType.mockReturnValue('black');
                expect(listed(3)).toEqual([[1, 2, 3], [], []]);
            });
        });

        // @verified 2026-04-18: in black zone, all players land in hostile bucket, faction and passive buckets are empty.
        test('synthetic: black zone places all players in hostile bucket', () => {
            zonesDatabase.getPvpType.mockReturnValue('black');
            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Faction', 8: '', 53: 5, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(3, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            const buckets = handler.getPlayersByType();

            expect(buckets.hostile).toHaveLength(3);
            expect(buckets.faction).toHaveLength(0);
            expect(buckets.passive).toHaveLength(0);
        });

        // @verified 2026-04-18: outside black zone, players are sorted into correct buckets by isPassive/isFactionPlayer/isHostile.
        test('synthetic: red zone buckets players by faction type', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Faction', 8: '', 53: 5, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(3, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            const buckets = handler.getPlayersByType();

            expect(buckets.passive.map(p => p.id)).toContain(1);
            expect(buckets.faction.map(p => p.id)).toContain(2);
            expect(buckets.hostile.map(p => p.id)).toContain(3);
        });
    });

    describe('triggerScreenFlash', () => {
        // @verified 2026-04-24: triggerScreenFlash stamps lastFlashAt so RadarRenderer can mirror the alert on the radar overlay.
        test('synthetic: triggerScreenFlash sets lastFlashAt to a recent timestamp', () => {
            const before = performance.now();
            handler.triggerScreenFlash();
            expect(handler.lastFlashAt).toBeGreaterThanOrEqual(before);
        });

        // @verified 2026-04-24: triggerScreenFlash appends a DOM overlay visible to the full-viewport flash.
        test('synthetic: triggerScreenFlash appends bg-error/60 div to body', () => {
            handler.triggerScreenFlash();
            expect(document.body.querySelectorAll('.bg-error\\/60').length).toBeGreaterThanOrEqual(1);
        });
    });

    describe('playThreatSound (detection cooldown)', () => {
        const stubBackend = () => {
            const fetchMock = vi.fn().mockResolvedValue({ok: true, status: 204});
            vi.stubGlobal('fetch', fetchMock);
            return fetchMock;
        };

        beforeEach(() => {
            handler.lastThreatSoundAt = -Infinity;
            alertSound.reported = false;
        });

        afterEach(() => {
            vi.unstubAllGlobals();
            vi.useRealTimers();
        });

        // @verified 2026-08-23: two detections past the cooldown are two alerts, each naming the
        // selected sound so the process plays what the player chose.
        test('synthetic: each detection past the cooldown asks the backend to play', () => {
            const fetchMock = stubBackend();
            vi.useFakeTimers();

            handler.playThreatSound();
            vi.advanceTimersByTime(500);
            handler.playThreatSound();

            expect(fetchMock).toHaveBeenCalledTimes(2);
            expect(fetchMock.mock.calls[0][0]).toBe('/api/alert/play');
            expect(JSON.parse(fetchMock.mock.calls[0][1].body).file).toBe('player.wav');
        });

        // @verified 2026-08-23: a burst of detections is one alert. The gate lives here, on the detection
        // path, so a sound played from the settings page can never suppress a real threat alert.
        test('synthetic: a detection under the cooldown does not play', () => {
            settingsSync.getNumber.mockImplementation(k => k === 'settingAlertSoundCooldown' ? 500 : registryDefault(k));
            const fetchMock = stubBackend();
            vi.useFakeTimers();

            handler.playThreatSound();
            vi.advanceTimersByTime(499);
            handler.playThreatSound();

            expect(fetchMock).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1);
            handler.playThreatSound();

            expect(fetchMock).toHaveBeenCalledTimes(2);
        });

        // @verified 2026-08-23: the interval is a player setting, not a constant baked into the code.
        test('synthetic: the cooldown comes from settings', () => {
            settingsSync.getNumber.mockImplementation(k => k === 'settingAlertSoundCooldown' ? 2000 : registryDefault(k));
            const fetchMock = stubBackend();
            vi.useFakeTimers();

            handler.playThreatSound();
            vi.advanceTimersByTime(1500);
            handler.playThreatSound();

            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        // @verified 2026-08-23: zero means the player wants every detection to sound.
        test('synthetic: a cooldown of zero plays every detection', () => {
            settingsSync.getNumber.mockImplementation(k => k === 'settingAlertSoundCooldown' ? 0 : registryDefault(k));
            const fetchMock = stubBackend();
            vi.useFakeTimers();

            handler.playThreatSound();
            handler.playThreatSound();
            handler.playThreatSound();

            expect(fetchMock).toHaveBeenCalledTimes(3);
        });

        // @verified 2026-08-09: a refused alert is reported at warn level so a silent alert is visible in the logs.
        test('synthetic: a refused alert is caught and reported', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok: false, status: 503}));

            await expect(handler.playThreatSound()).resolves.toBeUndefined();

            expect(window.logger.warn).toHaveBeenCalled();
        });
    });

    describe('getThreatPlayers (zone-aware threat list)', () => {
        // @verified 2026-04-24: safe zone yields zero threats regardless of faction.
        test('synthetic: safe zone returns no threats', () => {
            zonesDatabase.getPvpType.mockReturnValue('safe');
            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(handler.getThreatPlayers()).toHaveLength(0);
        });

        // @verified 2026-04-24: red zone returns only faction=255 players.
        test('synthetic: red zone returns faction=255 only', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            const threats = handler.getThreatPlayers();
            expect(threats).toHaveLength(1);
            expect(threats[0].id).toBe(2);
        });

        // @verified 2026-04-24: black zone returns every player regardless of faction (fix for Pulsating Border bug).
        test('synthetic: black zone returns passive AND hostile as threats', () => {
            zonesDatabase.getPvpType.mockReturnValue('black');
            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(handler.getThreatPlayers()).toHaveLength(2);
        });

        // @verified 2026-09-25: the zone check runs first, so a non-threat never scans the ignore list.
        test('synthetic: red zone never matches a passive player against the ignore list', () => {
            zonesDatabase.getPvpType.mockImplementation(id => realZones.getPvpType(id));
            window.currentMapId = redZoneId;
            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.handleNewPlayerEvent(2, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});
            const ignoredSpy = vi.spyOn(handler, 'isIgnored');

            expect(handler.getThreatPlayers().map(p => p.id)).toEqual([2]);
            expect(ignoredSpy.mock.calls.map(([player]) => player.id)).toEqual([2]);
        });
    });

    // pcap-derived: players/spawn.json (8 spawns) and players/faction-spawn.json (4 spawns) replayed in zone 0317,
    // a black zone in the real zones database, and in red zone 1205 for the faction test; synthetic: the faction flip and the 1500 ms list tick.
    describe('detection switch, threat list and display cap', () => {
        let detect;

        const spawnAll = async scenario => {
            const fx = await loadFixture('players', scenario);
            for (const msg of fx.messages) {
                const p = normalizeParams(msg.parameters);
                handler.handleNewPlayerEvent(p[0], p);
            }
            return fx.messages.map(m => m.parameters['0']);
        };

        const cards = () => document.querySelectorAll('#hostileList [data-player-id]').length;

        beforeEach(() => {
            detect = true;
            settingsSync.getBool.mockImplementation(k => k === 'settingPlayersDetect' ? detect : true);
            zonesDatabase.getPvpType.mockImplementation(id => realZones.getPvpType(id));
            window.currentMapId = '0317';
            window.settingsSync = settingsSync;
            mountPage('radar');
            PlayerListRenderer.reset();
        });

        afterEach(() => {
            vi.useRealTimers();
            PlayerListRenderer.reset();
            delete window.settingsSync;
            document.body.innerHTML = '';
        });

        // @verified 2026-09-24: players seen while detection is off show on the first list tick after it turns on,
        // and turning it on raises no alert for them.
        test('detection off then on in 0317 lists the 8 spawns after one tick with no flash or sound', async () => {
            vi.useFakeTimers();
            detect = false;
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            const flashSpy = vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});
            await spawnAll('spawn');
            setInterval(() => PlayerListRenderer.update(handler), 1500);

            detect = true;
            vi.advanceTimersByTime(1500);
            vi.advanceTimersToNextFrame();

            expect(cards()).toBe(8);
            expect(handler.getThreatPlayers()).toHaveLength(8);
            expect(playSpy).not.toHaveBeenCalled();
            expect(flashSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-10-10: a player type filter applies at the next list refresh, with no new spawn.
        test('faction-spawn in red zone 1205: unticking Faction drops the 4 cards, ticking it brings them back on the next update', async () => {
            vi.useFakeTimers();
            let faction = true;
            settingsSync.getBool.mockImplementation(k => k === 'settingPlayersFaction' ? faction : true);
            window.currentMapId = redZoneId;
            vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});
            const factionCards = () => document.querySelectorAll('#factionList [data-player-id]').length;
            await spawnAll('faction-spawn');

            PlayerListRenderer.update(handler);
            vi.advanceTimersToNextFrame();
            expect(factionCards()).toBe(4);

            faction = false;
            PlayerListRenderer.update(handler);
            vi.advanceTimersToNextFrame();
            expect(factionCards()).toBe(0);

            faction = true;
            PlayerListRenderer.update(handler);
            vi.advanceTimersToNextFrame();
            expect(factionCards()).toBe(4);
        });

        // @verified 2026-09-24: with detection off, a tracked player turning hostile fires no flash, sound or border.
        test('detection off: a tracked player turning hostile raises no flash, sound or border', async () => {
            detect = false;
            const [id] = await spawnAll('spawn');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            const flashSpy = vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});

            handler.updatePlayerFaction(id, 255);

            expect(handler.playersList.find(p => p.id === id)?.faction).toBe(255);
            expect(playSpy).not.toHaveBeenCalled();
            expect(flashSpy).not.toHaveBeenCalled();
            expect(handler.getThreatPlayers()).toEqual([]);
        });

        // @verified 2026-09-24: the threat list honors the ignore list; 1441 belongs to the ignored guild.
        test('faction-spawn in 0317 with ignore list ["Treasure Map"] returns 3 threats, not 1441', async () => {
            settingsSync.getJSON.mockImplementation(k => k === 'settingIgnoreList' ? ['Treasure Map'] : null);
            await spawnAll('faction-spawn');

            const ids = handler.getThreatPlayers().map(p => p.id);

            expect(ids).toHaveLength(3);
            expect(ids).not.toContain(1441);
        });

        // @verified 2026-09-24: Max players caps the cards and #playerStats; the HUD row counts every filtered player.
        test('Max players 2 then 50 shows 2 then 8, #playerStats follows, the HUD row counts all', async () => {
            vi.useFakeTimers();
            settingsSync.getNumber.mockImplementation(k => k === 'settingPlayersMaxDisplayed' ? 2 : registryDefault(k));
            await spawnAll('spawn');

            PlayerListRenderer.update(handler);
            vi.advanceTimersToNextFrame();
            expect(cards()).toBe(2);
            expect(document.getElementById('statHostile').textContent).toBe('2');
            expect(handler.getFilteredPlayers()).toHaveLength(8);

            settingsSync.getNumber.mockImplementation(k => registryDefault(k));
            PlayerListRenderer.update(handler);
            vi.advanceTimersToNextFrame();
            expect(cards()).toBe(8);
            expect(document.getElementById('statHostile').textContent).toBe('8');
            expect(handler.getFilteredPlayers()).toHaveLength(8);
        });
    });

    // ---------------------------------------------------------------------------
    // Faction alarms
    // ---------------------------------------------------------------------------
    describe('faction alarms (per-faction toggles and faction sound)', () => {
        beforeEach(() => {
            vi.clearAllMocks();
            settingsSync.getBool.mockReturnValue(true);
            settingsSync.getNumber.mockImplementation(key => registryDefault(key));
            zonesDatabase.getPvpType.mockReturnValue('safe');

            window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
            window.currentMapId = '1205'; // red zone
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok: true, status: 204}));

            handler = new PlayersHandler();
        });

        afterEach(() => {
            vi.unstubAllGlobals();
            document.body.querySelectorAll('.bg-error\\/60').forEach(el => el.remove());
        });

        // @verified 2026-12-31: a faction-flagged player in a red zone plays sound when their faction alarm is on (default).
        test('synthetic: Martlock faction player in red zone plays sound with faction alarm on', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Martlocker', 8: '', 53: 1, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-12-31: a faction-flagged player whose faction alarm is off does not alert.
        test('synthetic: faction player with their faction alarm off does not alert', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getBool.mockImplementation(k => k !== 'settingAlertFactionLymhurst');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});
            const flashSpy = vi.spyOn(handler, 'triggerScreenFlash').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Lymhurster', 8: '', 53: 2, 51: null, 40: [], 43: []});

            expect(playSpy).not.toHaveBeenCalled();
            expect(flashSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-12-31: hostile players (255) still alert even when every faction alarm is off.
        test('synthetic: hostile player alerts even with all faction alarms off', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.getBool.mockImplementation(k => {
                if (k.startsWith('settingAlertFaction')) return false;
                return true;
            });
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-12-31: passive players (0) are never gated by faction toggles.
        test('synthetic: passive player alerts with all faction alarms off in black zone', () => {
            zonesDatabase.getPvpType.mockReturnValue('black');
            settingsSync.getBool.mockImplementation(k => {
                if (k.startsWith('settingAlertFaction')) return false;
                return true;
            });
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Passive', 8: '', 53: 0, 51: null, 40: [], 43: []});

            expect(playSpy).toHaveBeenCalled();
        });

        // @verified 2026-12-31: passive-to-faction transition only alerts when the target faction alarm is on.
        test('synthetic: passive-to-faction transition only alerts when the target faction alarm is on', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            const playSpy = vi.spyOn(handler, 'playThreatSound').mockImplementation(() => {});

            handler.handleNewPlayerEvent(1, {1: 'Player', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.updatePlayerFaction(1, 3);
            expect(playSpy).toHaveBeenCalled();

            playSpy.mockClear();
            settingsSync.getBool.mockImplementation(k => k !== 'settingAlertFactionBridgewatch');
            handler.handleNewPlayerEvent(2, {1: 'Other', 8: '', 53: 0, 51: null, 40: [], 43: []});
            handler.updatePlayerFaction(2, 3);
            expect(playSpy).not.toHaveBeenCalled();
        });

        // @verified 2026-12-31: a faction alert plays the faction sound file at the faction volume.
        test('synthetic: a faction alert uses the faction sound and volume settings', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.get.mockImplementation(k => k === 'settingAlertFactionSoundFile' ? 'drums.wav' : registryDefault(k));
            settingsSync.getFloat.mockImplementation(k => k === 'settingAlertFactionSoundVolume' ? 0.5 : registryDefault(k));

            handler.handleNewPlayerEvent(1, {1: 'Factioner', 8: '', 53: 4, 51: null, 40: [], 43: []});

            const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
            expect(body).toEqual({file: 'drums.wav', volume: 0.5});
        });

        // @verified 2026-12-31: a hostile alert plays the main sound file at the main volume (not faction).
        test('synthetic: a hostile alert uses the main sound and volume settings', () => {
            zonesDatabase.getPvpType.mockReturnValue('red');
            settingsSync.get.mockImplementation(k => k === 'settingAlertSoundFile' ? 'brass.wav' : registryDefault(k));
            settingsSync.getFloat.mockImplementation(k => k === 'settingAlertSoundVolume' ? 0.8 : registryDefault(k));

            handler.handleNewPlayerEvent(1, {1: 'Hostile', 8: '', 53: 255, 51: null, 40: [], 43: []});

            const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
            expect(body).toEqual({file: 'brass.wav', volume: 0.8});
        });
    });
});
