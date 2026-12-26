package main

import (
	"bytes"
	"encoding/binary"
	"maps"
	"slices"

	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photon/operationcodes"
	"github.com/nospy/albion-openradar/internal/photonscan"
)

const (
	kindEvent    = photonscan.KindEvent
	kindRequest  = photonscan.KindRequest
	kindResponse = photonscan.KindResponse
)

type fieldRef struct {
	kind  photonscan.Kind
	code  int
	index byte
}

// Fields observed carrying text a player typed or data identifying a machine
// or an account, one entry per (message kind, Albion code, parameter index).
// Derived by decoding captures. The codes go by name: a game patch shifts the numbers.
var identityFields = []fieldRef{
	{kindEvent, eventcodes.NewCharacter, 1},                     // nickname
	{kindEvent, eventcodes.NewCharacter, 8},                     // guild name
	{kindEvent, eventcodes.NewCharacter, 51},                    // alliance tag
	{kindEvent, eventcodes.NewCharacter, 64},                    // character identifier
	{kindEvent, eventcodes.NewEquipmentItem, 5},                 // crafter nickname, captures before Dragonfire
	{kindEvent, eventcodes.NewEquipmentItem, 6},                 // crafter nickname
	{kindEvent, eventcodes.NewBuilding, 11},                     // builder nickname
	{kindEvent, eventcodes.NewBuilding, 12},                     // owner nickname
	{kindEvent, eventcodes.ChatSay, 0},                          // nickname
	{kindEvent, eventcodes.ChatSay, 1},                          // chat text
	{kindEvent, eventcodes.NewLoot, 3},                          // corpse owner nickname
	{kindEvent, eventcodes.GuildUpdate, 2},                      // local player nickname
	{kindEvent, eventcodes.GuildUpdate, 15},                     // local player nickname
	{kindEvent, eventcodes.GuildPlayerUpdated, 1},               // nickname
	{kindEvent, eventcodes.NewMonolithObject, 4},                // guild name
	{kindEvent, eventcodes.NewMonolithObject, 6},                // alliance tag
	{kindEvent, eventcodes.NewCastleObject, 5},                  // guild name
	{kindEvent, eventcodes.NewCastleObject, 6},                  // alliance tag
	{kindEvent, eventcodes.NewMob, 6},                           // guild name of a guard
	{kindEvent, eventcodes.CharacterStats, 1},                   // nickname
	{kindEvent, eventcodes.CharacterStats, 2},                   // guild name
	{kindEvent, eventcodes.CharacterStatsKillHistory, 1},        // nickname
	{kindEvent, eventcodes.CharacterStatsKillHistory, 2},        // opponent nicknames
	{kindEvent, eventcodes.CharacterStatsDeathHistory, 1},       // nickname
	{kindEvent, eventcodes.CharacterStatsDeathHistory, 2},       // opponent nicknames
	{kindEvent, eventcodes.CharacterStatsKnockDownHistory, 1},   // nickname
	{kindEvent, eventcodes.CharacterStatsKnockDownHistory, 2},   // opponent nicknames
	{kindEvent, eventcodes.CharacterStatsKnockedDownHistory, 1}, // nickname
	{kindEvent, eventcodes.CharacterStatsKnockedDownHistory, 2}, // opponent nicknames
	{kindEvent, eventcodes.ItemKillHistoryDetails, 3},           // nickname
	{kindEvent, eventcodes.ItemKillHistoryDetails, 4},           // nickname
	{kindEvent, eventcodes.GameEvent, 2},                        // duel notice naming both players
	{kindEvent, eventcodes.Died, 2},                             // nickname
	{kindEvent, eventcodes.Died, 3},                             // guild name
	{kindEvent, eventcodes.Died, 10},                            // nickname
	{kindEvent, eventcodes.Died, 11},                            // guild name
	{kindEvent, eventcodes.KnockedDown, 3},                      // nickname
	{kindEvent, eventcodes.KnockedDown, 5},                      // nickname
	{kindEvent, eventcodes.Unconcious, 3},                       // nickname
	{kindEvent, eventcodes.Unconcious, 5},                       // nickname
	{kindEvent, eventcodes.NewRealEstate, 5},                    // owner nickname
	{kindEvent, eventcodes.AccessStatus, 6},                     // guild name
	{kindEvent, eventcodes.OtherGrabbedLoot, 2},                 // nickname
	{kindEvent, eventcodes.FriendInfos, 1},                      // nickname
	{kindEvent, eventcodes.PaymentTransactions, 1},              // nickname
	{kindEvent, eventcodes.GvgSeasonUpdate, 3},                  // guild name
	{kindEvent, eventcodes.GvgSeasonUpdate, 5},                  // guild name
	{kindEvent, eventcodes.GvgSeasonUpdate, 6},                  // player written text
	{kindEvent, eventcodes.NewHideoutObject, 7},                 // guild name
	{kindEvent, eventcodes.NewHideoutObject, 9},                 // alliance tag
	{kindEvent, eventcodes.NewHideoutObject, 10},                // nickname
	{kindEvent, eventcodes.NewKillTrophyFurnitureBuilding, 12},  // nickname

	{kindRequest, operationcodes.GetCharacterSteamAchievements, 0}, // local player nickname
	{kindRequest, operationcodes.GetCharacterStats, 0},             // nickname
	{kindRequest, operationcodes.ExtendedHardwareStats, 0},         // gpu model
	{kindRequest, operationcodes.ExtendedHardwareStats, 1},         // cpu model
	{kindRequest, operationcodes.ExtendedHardwareStats, 2},         // operating system

	{kindResponse, operationcodes.Join, 2},                          // local player nickname
	{kindResponse, operationcodes.Join, 58},                         // local player nickname
	{kindResponse, operationcodes.Join, 67},                         // account and island identifiers
	{kindResponse, operationcodes.GetCharacterSteamAchievements, 0}, // local player nickname
	{kindResponse, operationcodes.GetClusterMapInfo, 6},             // guild name
	{kindResponse, operationcodes.GetClusterMapInfo, 7},             // alliance tag
	{kindResponse, operationcodes.GetClusterMapInfo, 48},            // guild names
	{kindResponse, operationcodes.GetClusterMapInfo, 50},            // alliance tags
	{kindResponse, operationcodes.GetIslandInfos, 3},                // nickname
	{kindResponse, operationcodes.LoadoutRead, 2},                   // player written title
	{kindResponse, operationcodes.LoadoutReadHeaders, 4},            // player written titles
	{kindResponse, operationcodes.DeathRecap, 1},                    // nickname
	{kindResponse, operationcodes.AuctionGetOffers, 0},              // market orders, with the seller and buyer names
	{kindResponse, operationcodes.AuctionGetRequests, 0},            // market orders, with the seller and buyer names
	{kindResponse, operationcodes.AuctionGetLoadoutOffers, 1},       // market orders, with the seller and buyer names
}

// identityValues returns the strings a message holds in its identity fields. A single
// character is left out: it says nothing, and masking it would hit unrelated bytes.
func identityValues(m photonscan.Message) []string {
	var out []string
	for _, field := range identityFields {
		if field.kind != m.Kind || field.code != m.Code {
			continue
		}
		for _, v := range photonscan.StringsIn(m.Params[field.index]) {
			if len(v) > 1 {
				out = append(out, v)
			}
		}
	}
	return out
}

// collectIdentityValues decodes the whole capture and returns every distinct
// string sitting in an identity field.
func collectIdentityValues(path string) ([]string, error) {
	seen := map[string]struct{}{}
	err := photonscan.Scan(path, func(m photonscan.Message) {
		for _, v := range identityValues(m) {
			seen[v] = struct{}{}
		}
	})
	if err != nil {
		return nil, err
	}

	return slices.Collect(maps.Keys(seen)), nil
}

// Layout of a packet that starts with a piece of a longer message: packet header (12),
// command header (12), fragment header (20), then the piece.
const (
	commandTypeOffset   = 12
	commandSendFragment = 8
	fragmentDataOffset  = 44
)

// scrubSplitValues handles a value the Photon layer cut between two packets.
// Both halves must line up, one ending a payload and the other starting the
// next, so a partial byte sequence on its own is never touched.
func scrubSplitValues(payloads [][]byte, values []string, counts map[string]int) {
	for i := 0; i+1 < len(payloads); i++ {
		left, right := payloads[i], payloads[i+1]
		if len(right) > fragmentDataOffset && right[commandTypeOffset] == commandSendFragment {
			right = right[fragmentDataOffset:]
		}
		for _, v := range values {
			if len(v) < 2 {
				continue
			}
			for k := len(v) - 1; k >= 1; k-- {
				head, tail := []byte(v[:k]), []byte(v[k:])
				if !bytes.HasSuffix(left, head) || !bytes.HasPrefix(right, tail) {
					continue
				}
				copy(left[len(left)-k:], bytes.Repeat([]byte{scrubByte}, k))
				copy(right[:len(tail)], bytes.Repeat([]byte{scrubByte}, len(tail)))
				counts[v]++
				break
			}
		}
	}
}

// scrubPrefixedValues replaces each value where it appears as a Photon string,
// that is preceded by its own varint length. The bare byte sequence elsewhere in
// the payload is left alone, which is what makes short names safe to remove.
func scrubPrefixedValues(payload []byte, values []string, counts map[string]int) []byte {
	if len(values) == 0 {
		return payload
	}
	out := bytes.Clone(payload)
	for _, v := range values {
		if v == "" {
			continue
		}
		needle := append(binary.AppendUvarint(nil, uint64(len(v))), v...)
		hits := bytes.Count(out, needle)
		if hits == 0 {
			continue
		}
		counts[v] += hits
		replacement := append(binary.AppendUvarint(nil, uint64(len(v))), bytes.Repeat([]byte{scrubByte}, len(v))...)
		out = bytes.ReplaceAll(out, needle, replacement)
	}
	return out
}
