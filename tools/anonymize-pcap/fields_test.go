package main

import (
	"io/fs"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photon/operationcodes"
	"github.com/nospy/albion-openradar/internal/photonscan"
)

func TestScrubPrefixedValues_ReplacesTheLengthPrefixedOccurrenceOnly(t *testing.T) {
	// "sak" appears twice: once as a Photon string (0x03 prefix) and once as
	// three bytes that happen to spell it inside binary noise.
	payload := []byte("\x00\xff\x03sak\x10noise-sak-noise")
	counts := map[string]int{}

	out := scrubPrefixedValues(payload, []string{"sak"}, counts)

	require.Equal(t, []byte("\x00\xff\x03XXX\x10noise-sak-noise"), out)
	require.Equal(t, 1, counts["sak"])
	require.Len(t, out, len(payload))
}

func TestScrubPrefixedValues_KeepsPayloadLength(t *testing.T) {
	payload := []byte("\x0bCrafterPatient")
	counts := map[string]int{}

	out := scrubPrefixedValues(payload, []string{"CrafterPatient"}, counts)

	require.Len(t, out, len(payload))
}

func TestScrubPrefixedValues_LeavesUnrelatedPayloadAlone(t *testing.T) {
	payload := []byte("\x05Alice")
	counts := map[string]int{}

	out := scrubPrefixedValues(payload, []string{"Bob"}, counts)

	require.Equal(t, payload, out)
	require.Equal(t, 0, counts["Bob"])
}

func TestScrubPrefixedValues_CountsEveryOccurrence(t *testing.T) {
	payload := []byte("\x03sak---\x03sak")
	counts := map[string]int{}

	scrubPrefixedValues(payload, []string{"sak"}, counts)

	require.Equal(t, 2, counts["sak"])
}

func TestScrubSplitValues_PatchesAValueCutBetweenTwoPackets(t *testing.T) {
	payloads := [][]byte{
		[]byte("tail\x0eCrafter"),
		[]byte("Patient head"),
	}
	counts := map[string]int{}

	scrubSplitValues(payloads, []string{"CrafterPatient"}, counts)

	require.Equal(t, []byte("tail\x0eXXXXXXX"), payloads[0])
	require.Equal(t, []byte("XXXXXXX head"), payloads[1])
	require.Equal(t, 1, counts["CrafterPatient"])
}

// synthetic: a real fragment starts with its headers, the rest of the value comes after
func TestScrubSplitValues_LooksAfterTheHeadersOfAFragment(t *testing.T) {
	fragment := func(data string) []byte {
		b := make([]byte, fragmentDataOffset, fragmentDataOffset+len(data))
		b[commandTypeOffset] = commandSendFragment
		return append(b, data...)
	}
	payloads := [][]byte{fragment("tail\x0eCrafter"), fragment("Patient head")}
	counts := map[string]int{}

	scrubSplitValues(payloads, []string{"CrafterPatient"}, counts)

	require.Equal(t, fragment("tail\x0eXXXXXXX"), payloads[0])
	require.Equal(t, fragment("XXXXXXX head"), payloads[1])
	require.Equal(t, 1, counts["CrafterPatient"])
}

func TestScrubSplitValues_IgnoresAHalfMatchWithoutItsCounterpart(t *testing.T) {
	payloads := [][]byte{
		[]byte("tail Crafter"),
		[]byte("unrelated"),
	}
	counts := map[string]int{}

	scrubSplitValues(payloads, []string{"CrafterPatient"}, counts)

	require.Equal(t, []byte("tail Crafter"), payloads[0])
	require.Equal(t, 0, counts["CrafterPatient"])
}

func TestScrubSplitValues_LeavesAContiguousValueToTheOtherPass(t *testing.T) {
	payloads := [][]byte{[]byte("\x0eCrafterPatient"), []byte("x")}
	counts := map[string]int{}

	scrubSplitValues(payloads, []string{"CrafterPatient"}, counts)

	require.Equal(t, []byte("\x0eCrafterPatient"), payloads[0])
}

func TestIdentityFields_CoverEveryPlaceAPlayerTextWasSeen(t *testing.T) {
	for _, want := range []fieldRef{
		{kindEvent, eventcodes.NewCharacter, 1},
		{kindEvent, eventcodes.NewCharacter, 8},
		{kindEvent, eventcodes.NewCharacter, 51},
		{kindEvent, eventcodes.NewCharacter, 64},
		{kindEvent, eventcodes.NewEquipmentItem, 6},
		{kindEvent, eventcodes.ChatSay, 0},
		{kindEvent, eventcodes.ChatSay, 1},
		{kindEvent, eventcodes.NewLoot, 3},
		{kindEvent, eventcodes.GameEvent, 2},
		{kindEvent, eventcodes.AccessStatus, 6},
		{kindEvent, eventcodes.OtherGrabbedLoot, 2},
		{kindEvent, eventcodes.FriendInfos, 1},
		{kindEvent, eventcodes.PaymentTransactions, 1},
		{kindEvent, eventcodes.GvgSeasonUpdate, 3},
		{kindEvent, eventcodes.GvgSeasonUpdate, 5},
		{kindEvent, eventcodes.GvgSeasonUpdate, 6},
		{kindEvent, eventcodes.NewMonolithObject, 4},
		{kindEvent, eventcodes.NewCastleObject, 5},
		{kindEvent, eventcodes.NewMob, 6},
		{kindEvent, eventcodes.CharacterStats, 1},
		{kindEvent, eventcodes.CharacterStatsDeathHistory, 2},
		{kindEvent, eventcodes.ItemKillHistoryDetails, 4},
		{kindEvent, eventcodes.Died, 2},
		{kindEvent, eventcodes.Died, 10},
		{kindEvent, eventcodes.KnockedDown, 5},
		{kindEvent, eventcodes.Unconcious, 5},
		{kindEvent, eventcodes.NewRealEstate, 5},
		{kindEvent, eventcodes.NewHideoutObject, 10},
		{kindEvent, eventcodes.NewKillTrophyFurnitureBuilding, 12},
		{kindRequest, operationcodes.GetCharacterStats, 0},
		{kindResponse, operationcodes.GetClusterMapInfo, 48},
		{kindResponse, operationcodes.GetIslandInfos, 3},
		{kindResponse, operationcodes.LoadoutReadHeaders, 4},
		{kindResponse, operationcodes.DeathRecap, 1},
		{kindResponse, operationcodes.AuctionGetOffers, 0},
		{kindResponse, operationcodes.AuctionGetRequests, 0},
		{kindResponse, operationcodes.AuctionGetLoadoutOffers, 1},
	} {
		require.Contains(t, identityFields, want)
	}
}

func TestIdentityFields_DoNotCoverTheAccessModeField(t *testing.T) {
	require.NotContains(t, identityFields, fieldRef{kindEvent, eventcodes.AccessStatus, 5})
}

// synthetic: "1" with its length is two bytes, found by chance all over a capture
func TestIdentityValues_LeaveOutASingleCharacter(t *testing.T) {
	chat := func(text string) photonscan.Message {
		return photonscan.Message{Kind: kindEvent, Code: eventcodes.ChatSay, Params: map[byte]any{0: "Someone", 1: text}}
	}

	require.Equal(t, []string{"Someone"}, identityValues(chat("1")))
	require.Equal(t, []string{"Someone", "gg"}, identityValues(chat("gg")))
	require.Empty(t, identityValues(photonscan.Message{Kind: kindEvent, Code: eventcodes.Move, Params: map[byte]any{1: "Someone"}}))
}

// pcap-derived: every committed capture
func TestCommittedFixtures_CarryNoPlayerText(t *testing.T) {
	var captures []string
	root := filepath.Join("..", "..", "internal", "photon", "testdata")
	require.NoError(t, filepath.WalkDir(root, func(path string, _ fs.DirEntry, err error) error {
		if filepath.Ext(path) == ".pcap" {
			captures = append(captures, path)
		}
		return err
	}))
	require.NotEmpty(t, captures)

	for _, path := range captures {
		values, err := collectIdentityValues(path)
		require.NoError(t, err)
		for _, v := range values {
			masked := strings.Trim(v, string(scrubByte)) == ""
			// The loot of a monster carries the monster id where a player's carries the name.
			if !masked && !strings.HasPrefix(v, "@MOB_") {
				t.Errorf("%s holds an unmasked text of %d characters, run anonymize-pcap on it", path, len(v))
			}
		}
	}
}
