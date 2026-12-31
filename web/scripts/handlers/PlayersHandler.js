import {CATEGORIES} from "../constants/LoggerConstants.js";
import zonesDatabase from "../data/ZonesDatabase.js";
import settingsSync from "../utils/SettingsSync.js";
import alertSound from "../utils/AlertSound.js";

const TRACKING_CAP = 100;

// Faction IDs: 0=passive, 1-6=faction city, 255=hostile
const FACTION_ALARM_KEYS = [
    null,
    'settingAlertFactionMartlock',
    'settingAlertFactionLymhurst',
    'settingAlertFactionBridgewatch',
    'settingAlertFactionFortSterling',
    'settingAlertFactionThetford',
    'settingAlertFactionCaerleon',
];

class Player {
    constructor(posX, posY, id, nickname, guildName1, faction, allianceName, equipments, spells) {
        this.posX = posX;
        this.posY = posY;
        this.id = id;
        this.nickname = nickname;
        this.guildName = guildName1;
        this.allianceName = allianceName || null;
        this.faction = faction ?? 0; // 0=passive, 1-6=faction city, 255=hostile
        this.hX = 0;
        this.hY = 0;
        this.currentHealth = 0;
        this.initialHealth = 0;
        this.equipments = equipments || null;
        this.spells = spells || null;
        this.mounted = false;
        this.detectedAt = Date.now();
        this.lastUpdateTime = Date.now();
    }

    touch() {
        this.lastUpdateTime = Date.now();
    }

    setMounted(mounted) {
        this.mounted = mounted;
    }

    isHostile() {
        return this.faction === 255;
    }

    isPassive() {
        return this.faction === 0;
    }

    isFactionPlayer() {
        return this.faction >= 1 && this.faction <= 6;
    }

    // Equipment slots: 0=MainHand, 1=OffHand, 2=Head, 3=Armor, 4=Shoes, 5=Bag, 6=Cape, 7=Mount, 8=Potion, 9=Food
    getAverageItemPower() {
        // Safety check: ensure equipments is an array
        if (!this.equipments || !Array.isArray(this.equipments) || this.equipments.length === 0) {
            return null;
        }

        // Wait for database to load
        const itemsDB = window.itemsDatabase;
        if (!itemsDB) {
            return null; // Database not loaded yet
        }

        const combatSlots = this.equipments.filter((itemId, index) => {
            return (index <= 4 || index === 8) && itemId && itemId > 0;
        });

        if (combatSlots.length === 0) return null;

        // Lookup actual itempower from database
        let totalPower = 0;
        let validItems = 0;

        for (const itemId of combatSlots) {
            const item = itemsDB.getItemById(itemId);
            if (item && item.itempower > 0) {
                totalPower += item.itempower;
                validItems++;
            }
        }

        return validItems > 0 ? Math.round(totalPower / validItems) : null;
    }
}

export class PlayersHandler {
    constructor() {
        this.playersList = [];
        this.localPlayer = new Player();
        this.lastFlashAt = 0;
        this.FLASH_DURATION_MS = 300;
        this.lastThreatSoundAt = -Infinity;
    }

    playThreatSound(faction = 0) {
        const at = Date.now();
        const cooldown = settingsSync.getNumber('settingAlertSoundCooldown');
        const sinceLastMs = at - this.lastThreatSoundAt;
        if (sinceLastMs < cooldown) {
            window.logger?.debug(CATEGORIES.PLAYERS, 'ThreatSoundDropped', {sinceLastMs, cooldown});
            return;
        }
        this.lastThreatSoundAt = at;
        if (faction >= 1 && faction <= 6) {
            // Faction alarms use the faction sound and volume settings.
            return alertSound.play(settingsSync.get('settingAlertFactionSoundFile'), settingsSync.getFloat('settingAlertFactionSoundVolume'));
        }
        return alertSound.play();
    }

    triggerScreenFlash() {
        this.lastFlashAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (typeof document === 'undefined') return;
        const flash = document.createElement('div');
        flash.className = 'fixed inset-0 bg-error/60 pointer-events-none z-[9999] transition-opacity duration-300';
        document.body.appendChild(flash);
        requestAnimationFrame(() => { flash.style.opacity = '0'; });
        setTimeout(() => flash.remove(), this.FLASH_DURATION_MS);
    }

    isIgnored({nickname, guildName, allianceName}, entries = settingsSync.getJSON('settingIgnoreList')) {
        if (!Array.isArray(entries) || entries.length === 0) return false;

        const identities = [nickname, guildName, allianceName]
            .filter(value => typeof value === 'string' && value.trim() !== '')
            .map(value => value.trim().toLowerCase());
        if (identities.length === 0) return false;

        return entries.some(entry =>
            typeof entry === 'string'
            && entry.trim() !== ''
            && identities.includes(entry.trim().toLowerCase())
        );
    }

    isPlayerThreat(faction, pvpType) {
        if (pvpType === 'safe') return false;
        if (pvpType === 'black') return true;
        // Faction-flagged players (1-6) are enemies in faction warfare zones.
        return faction === 255 || (faction >= 1 && faction <= 6);
    }

    updateItems(id, Parameters) {
        const equipment = Parameters[2];

        if (!Array.isArray(equipment) || equipment.length === 0) {
            return;
        }

        const player = this.playersList.find(p => p.id === id);
        if (!player) return;

        player.equipments = equipment;
        player.touch();

        window.logger?.debug(CATEGORIES.PLAYERS, 'EquipmentUpdated', {
            playerId: id,
            nickname: player.nickname,
            slotCount: equipment.length
        });
    }

    handleNewPlayerEvent(id, Parameters) {
        const nickname = Parameters[1];
        const guildName = Parameters[8];
        const faction = Parameters[53] ?? 0; // 0=passive, 1-6=faction, 255=hostile
        const allianceName = Parameters[51] || null;
        const equipments = Parameters[40] || null;
        const spells = Parameters[43] || null;

        const hasAllianceName = Parameters[51] !== undefined;
        const hasFaction = Parameters[53] !== undefined;

        const existingPlayer = this.playersList.find(player => player.id === id);
        if (existingPlayer) {
            if (Array.isArray(equipments) && equipments.length > 0) {
                existingPlayer.equipments = equipments;
            }
            if (Array.isArray(spells) && spells.length > 0) {
                existingPlayer.spells = spells;
            }
            if (nickname !== undefined) existingPlayer.nickname = nickname;
            if (guildName !== undefined) existingPlayer.guildName = guildName;
            if (hasAllianceName) existingPlayer.allianceName = allianceName;
            if (hasFaction) existingPlayer.faction = faction;
            existingPlayer.touch();
        } else if (this.playersList.length < TRACKING_CAP) {
            const player = new Player(0, 0, id, nickname, guildName, faction, allianceName, equipments, spells);
            this.playersList.push(player);
        }

        const pvpType = zonesDatabase.getPvpType(window.currentMapId);
        const ignored = this.isIgnored({nickname, guildName, allianceName});
        const isThreat = this.isAlertThreat(id);

        window.logger?.info(CATEGORIES.PLAYERS, 'PlayerDetected', {
            id,
            nickname,
            guild: guildName,
            alliance: allianceName,
            faction,
            pvpType,
            ignored,
            isThreat,
            playersCount: this.playersList.length
        });

        this.triggerHostileAlert(id);

        return 2;
    }

    handleMountedPlayerEvent(id, parameters) {
        let ten = parameters[10];

        let mounted = parameters[11];

        if (mounted == "true" || mounted == true) {
            this.updatePlayerMounted(id, true);
        } else if (ten == "-1") {
            this.updatePlayerMounted(id, true);
        } else {
            this.updatePlayerMounted(id, false);
        }
    }

    updatePlayerMounted(id, mounted) {
        const player = this.playersList.find(p => p.id === id);
        if (player) {
            player.setMounted(mounted);
            player.touch();
        }
    }

    removePlayer(id) {
        this.playersList = this.playersList.filter(player => player.id !== id);
    }

    updateLocalPlayerPosition(posX, posY) {
        this.localPlayer.posX = posX;
        this.localPlayer.posY = posY;
    }

    UpdatePlayerHealth(Parameters) {
        const uPlayer = this.playersList.find(player => player.id === Parameters[0]);

        if (!uPlayer) return;

        window.logger?.debug(CATEGORIES.PLAYERS, 'health_update_detail', {playerId: uPlayer.id, allParameters: Parameters});

        // events 91 and 96 keys: [2] health, left out at 0, [3] maximum; fixture players/health
        uPlayer.currentHealth = Parameters[2] ?? 0;
        uPlayer.initialHealth = Parameters[3];
        uPlayer.touch();
    }

    UpdatePlayerLooseHealth(Parameters) {
        const uPlayer = this.playersList.find(player => player.id === Parameters[0]);

        if (!uPlayer) return;

        uPlayer.currentHealth = Parameters[3];
        uPlayer.touch();
    }

    Clear() {
        this.playersList = [];
    }

    updatePlayerFaction(id, newFaction) {
        const player = this.playersList.find(p => p.id === id);
        if (!player) return;

        const wasThreat = this.isPlayerThreat(player.faction, zonesDatabase.getPvpType(window.currentMapId));
        player.faction = newFaction;
        player.touch();

        // Trigger alert if the player became a threat, whether hostile or faction-flagged
        if (!wasThreat && this.isAlertThreat(id)) {
            this.triggerHostileAlert(id);
            window.logger?.info(CATEGORIES.PLAYERS, 'PlayerBecameHostile', {
                id: player.id,
                nickname: player.nickname,
                faction: player.faction
            });
        }
    }

    isAlertThreat(id) {
        if (!settingsSync.getBool('settingPlayersDetect')) return false;
        const mapId = window.currentMapId;
        if (!mapId) return false;
        const player = this.playersList.find(p => p.id === id);
        if (!player || this.isIgnored(player)) return false;
        if (!this.isPlayerThreat(player.faction, zonesDatabase.getPvpType(mapId))) return false;
        // A faction-flagged player only alerts when its own faction alarm is on.
        const alarmKey = FACTION_ALARM_KEYS[player.faction];
        return alarmKey ? settingsSync.getBool(alarmKey) : true;
    }

    triggerHostileAlert(id) {
        if (!this.isAlertThreat(id)) return false;

        if (settingsSync.getBool('settingAlertFlash')) {
            this.triggerScreenFlash();
        }

        if (settingsSync.getBool('settingAlertSound')) {
            const player = this.playersList.find(p => p.id === id);
            this.playThreatSound(player?.faction ?? 0);
        }
        return true;
    }

    /**
     * Remove players not updated for a given time period
     * @param {number} maxAgeMs - Maximum age in milliseconds (default: 5 minutes for players)
     * @returns {number} - Number of players removed
     */
    cleanupStaleEntities(maxAgeMs = 300000) {
        const now = Date.now();
        const before = this.playersList.length;

        this.playersList = this.playersList.filter(player =>
            (now - player.lastUpdateTime) < maxAgeMs
        );

        const removed = before - this.playersList.length;
        if (removed > 0) {
            window.logger?.debug(CATEGORIES.PLAYERS, 'cleanup', {removed, maxAgeMs});
        }
        return removed;
    }

    /**
     * Get current list size for monitoring
     * @returns {number}
     */
    getSize() {
        return this.playersList.length;
    }

    /**
     * Get filtered players based on type settings (zone-aware)
     * In blackzone, ALL players are threats - filter uses showDangerous setting
     * @returns {Player[]} - Filtered list of players
     */
    getFilteredPlayers() {
        const showPassive = settingsSync.getBool('settingPlayersPassive');
        const showFaction = settingsSync.getBool('settingPlayersFaction');
        const showDangerous = settingsSync.getBool('settingPlayersHostile');

        const pvpType = zonesDatabase.getPvpType(window.currentMapId);

        return this.playersList.filter(player => {
            // In blackzone, ALL players are threats - use showDangerous setting
            if (pvpType === 'black') {
                return showDangerous;
            }

            // In other zones, filter based on player's internal faction
            if (player.isPassive()) return showPassive;
            if (player.isFactionPlayer()) return showFaction;
            return showDangerous;
        });
    }

    getPlayersByType() {
        const players = this.getFilteredPlayers();
        const inBlackZone = zonesDatabase.getPvpType(window.currentMapId) === 'black';
        const groups = {
            hostile: inBlackZone ? players : players.filter(p => p.isHostile()),
            faction: inBlackZone ? [] : players.filter(p => p.isFactionPlayer()),
            passive: inBlackZone ? [] : players.filter(p => p.isPassive())
        };

        // A full list leaves out passive players first, then factions
        let room = settingsSync.getNumber('settingPlayersMaxDisplayed');
        for (const type of ['hostile', 'faction', 'passive']) {
            groups[type] = groups[type].slice(0, room);
            room -= groups[type].length;
        }
        return groups;
    }

    /**
     * Get players for PiP detection mode - prioritizes Enemy Faction & Hostile,
     * excludes Passive players. Respects individual type settings.
     * @returns {Player[]} - Hostile and faction players only
     */
    getPipPlayers() {
        const byType = this.getPlayersByType();
        return [...byType.hostile, ...byType.faction];
    }

    getThreatPlayers() {
        if (!settingsSync.getBool('settingPlayersDetect')) return [];
        const pvpType = zonesDatabase.getPvpType(window.currentMapId);
        const entries = settingsSync.getJSON('settingIgnoreList');
        return this.playersList.filter(p => this.isPlayerThreat(p.faction, pvpType) && !this.isIgnored(p, entries));
    }
}