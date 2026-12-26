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
	{kindEvent, eventcodes.NewCharacter, 1},        // nickname
	{kindEvent, eventcodes.NewCharacter, 8},        // guild name
	{kindEvent, eventcodes.NewCharacter, 51},       // alliance tag
	{kindEvent, eventcodes.NewCharacter, 64},       // character identifier
	{kindEvent, eventcodes.NewEquipmentItem, 5},    // crafter nickname, captures before Dragonfire
	{kindEvent, eventcodes.NewEquipmentItem, 6},    // crafter nickname
	{kindEvent, eventcodes.NewBuilding, 11},        // builder nickname
	{kindEvent, eventcodes.NewBuilding, 12},        // owner nickname
	{kindEvent, eventcodes.ChatSay, 0},             // nickname
	{kindEvent, eventcodes.ChatSay, 1},             // chat text
	{kindEvent, eventcodes.NewLoot, 3},             // corpse owner nickname
	{kindEvent, eventcodes.GuildUpdate, 2},         // local player nickname
	{kindEvent, eventcodes.GuildUpdate, 15},        // local player nickname
	{kindEvent, eventcodes.GuildPlayerUpdated, 1},  // nickname
	{kindEvent, eventcodes.GameEvent, 2},           // duel notice naming both players
	{kindEvent, eventcodes.AccessStatus, 6},        // guild name
	{kindEvent, eventcodes.OtherGrabbedLoot, 2},    // nickname
	{kindEvent, eventcodes.FriendInfos, 1},         // nickname
	{kindEvent, eventcodes.PaymentTransactions, 1}, // nickname
	{kindEvent, eventcodes.GvgSeasonUpdate, 3},     // guild name
	{kindEvent, eventcodes.GvgSeasonUpdate, 5},     // guild name
	{kindEvent, eventcodes.GvgSeasonUpdate, 6},     // player written text

	{kindResponse, operationcodes.Join, 2},  // local player nickname
	{kindResponse, operationcodes.Join, 58}, // local player nickname
	{kindResponse, operationcodes.Join, 67}, // account and island identifiers

	{kindRequest, operationcodes.ExtendedHardwareStats, 0}, // gpu model
	{kindRequest, operationcodes.ExtendedHardwareStats, 1}, // cpu model
	{kindRequest, operationcodes.ExtendedHardwareStats, 2}, // operating system
}

// collectIdentityValues decodes the whole capture and returns every distinct
// string sitting in an identity field.
func collectIdentityValues(path string) ([]string, error) {
	seen := map[string]struct{}{}
	err := photonscan.Scan(path, func(m photonscan.Message) {
		for _, field := range identityFields {
			if field.kind != m.Kind || field.code != m.Code {
				continue
			}
			for _, v := range photonscan.StringsIn(m.Params[field.index]) {
				seen[v] = struct{}{}
			}
		}
	})
	if err != nil {
		return nil, err
	}

	return slices.Collect(maps.Keys(seen)), nil
}

// scrubSplitValues handles a value the Photon layer cut between two packets.
// Both halves must line up, one ending a payload and the other starting the
// next, so a partial byte sequence on its own is never touched.
func scrubSplitValues(payloads [][]byte, values []string, counts map[string]int) {
	for i := 0; i+1 < len(payloads); i++ {
		left, right := payloads[i], payloads[i+1]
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
