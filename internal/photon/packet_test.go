package photon

import (
	"encoding/binary"
	"testing"

	"github.com/stretchr/testify/require"
)

func buildReliableEventPacket() []byte {
	return newReliableMessagePacket(msgEvent, []byte{
		0x03,
		0x01,
		0xfc, typeByte, 0x03,
	})
}

func TestPhotonParser_TooShort(t *testing.T) {
	p := NewPhotonParser(nil, nil, nil)
	require.False(t, p.ReceivePacket([]byte{0x01, 0x02, 0x03}))
}

func TestPhotonParser_HeaderOnly_ZeroCommands(t *testing.T) {
	payload := []byte{
		0x00, 0x00,
		0x00,
		0x00,
		0, 0, 0, 0,
		0, 0, 0, 0,
	}
	p := NewPhotonParser(nil, nil, nil)
	require.True(t, p.ReceivePacket(payload))
}

func TestPhotonParser_ReliableEvent_FiresOnEvent(t *testing.T) {
	var got *EventData
	p := NewPhotonParser(func(e *EventData) { got = e }, nil, nil)
	require.True(t, p.ReceivePacket(buildReliableEventPacket()))
	require.NotNil(t, got)
	require.Equal(t, byte(3), got.Code)
	require.Equal(t, byte(3), got.Parameters[252])
}

func buildFragmentedEventPackets(n int) [][]byte {
	reliablePayload := append([]byte{0x00, msgEvent}, 0x03, 0x01, 0xfc, typeByte, 0x03)
	total := len(reliablePayload)
	chunkSize := (total + n - 1) / n

	packets := make([][]byte, 0, n)
	for i := range n {
		start := i * chunkSize
		end := min(start+chunkSize, total)
		chunk := reliablePayload[start:end]

		fragHeader := make([]byte, fragmentHeaderLength)
		binary.BigEndian.PutUint32(fragHeader[0:], 100) // startSeq
		binary.BigEndian.PutUint32(fragHeader[4:], uint32(n))
		binary.BigEndian.PutUint32(fragHeader[8:], uint32(i))
		binary.BigEndian.PutUint32(fragHeader[12:], uint32(total))
		binary.BigEndian.PutUint32(fragHeader[16:], uint32(start))

		packet := newSingleCommandPhotonPacket(cmdSendFragment, append(fragHeader, chunk...))
		packets = append(packets, withNumber(packet, uint32(100+i)))
	}
	return packets
}

func TestPhotonParser_Fragment_SingleChunk(t *testing.T) {
	var got *EventData
	p := NewPhotonParser(func(e *EventData) { got = e }, nil, nil)
	packets := buildFragmentedEventPackets(1)
	require.True(t, p.ReceivePacket(packets[0]))
	require.NotNil(t, got)
	require.Equal(t, byte(3), got.Code)
}

func TestPhotonParser_Fragment_TwoChunks_InOrder(t *testing.T) {
	var got *EventData
	p := NewPhotonParser(func(e *EventData) { got = e }, nil, nil)
	packets := buildFragmentedEventPackets(2)
	require.True(t, p.ReceivePacket(packets[0]))
	require.Nil(t, got)
	require.True(t, p.ReceivePacket(packets[1]))
	require.NotNil(t, got)
	require.Equal(t, byte(3), got.Code)
}

func TestPhotonParser_Fragment_TwoChunks_OutOfOrder(t *testing.T) {
	var got *EventData
	p := NewPhotonParser(func(e *EventData) { got = e }, nil, nil)
	packets := buildFragmentedEventPackets(2)
	require.True(t, p.ReceivePacket(packets[1]))
	require.Nil(t, got)
	require.True(t, p.ReceivePacket(packets[0]))
	require.NotNil(t, got)
}

func TestPhotonParser_Fragment_DuplicateIgnored(t *testing.T) {
	var got *EventData
	p := NewPhotonParser(func(e *EventData) { got = e }, nil, nil)
	packets := buildFragmentedEventPackets(2)

	require.True(t, p.ReceivePacket(packets[0]))
	require.Nil(t, got)
	require.True(t, p.ReceivePacket(packets[0]))
	require.Nil(t, got, "duplicate fragment must not trigger completion")
	require.True(t, p.ReceivePacket(packets[1]))
	require.NotNil(t, got)
	require.Equal(t, byte(3), got.Code)
}

func TestPhotonParser_Fragment_Eviction(t *testing.T) {
	p := NewPhotonParser(nil, nil, nil)
	buildIncompleteFragment := func(startSeq uint32) []byte {
		fragHeader := make([]byte, fragmentHeaderLength)
		binary.BigEndian.PutUint32(fragHeader[0:], startSeq)
		binary.BigEndian.PutUint32(fragHeader[4:], 2)   // fragCount
		binary.BigEndian.PutUint32(fragHeader[8:], 0)   // fragNum
		binary.BigEndian.PutUint32(fragHeader[12:], 10) // totalLen
		binary.BigEndian.PutUint32(fragHeader[16:], 0)  // fragOffset
		packet := newSingleCommandPhotonPacket(cmdSendFragment,
			append(fragHeader, 0x00, 0x00, 0x00, 0x00, 0x00))
		return withNumber(packet, startSeq)
	}
	for i := range uint32(maxPendingSegments + 5) {
		p.ReceivePacket(buildIncompleteFragment(i))
	}
	require.LessOrEqual(t, len(p.pendingSegments), maxPendingSegments)
}

func TestPhotonParser_AnAnswerOfTheZoneLeftComesOnce_PcapDerived(t *testing.T) {
	var zones []string
	parser := NewPhotonParser(nil, nil, func(resp *OperationResponse) {
		switch intFromParam(resp.Parameters[253]) {
		case 2:
			zones = append(zones, "joined "+resp.Parameters[8].(string))
		case 41:
			zones = append(zones, "announced "+resp.Parameters[0].(string))
		}
	})

	receivePcap(t, fixturePath(t, "router/zone-answer-resent.pcap"), parser)

	require.Equal(t, []string{"joined 0000", "announced 0203", "announced 0000", "joined 0203"}, zones)
}

func TestPhotonParser_TheSameNumberFromElsewhereIsAnotherMessage_Synthetic(t *testing.T) {
	const connectionAt, channelAt = 11, photonHeaderLength + 1
	for name, changedByte := range map[string]int{"connection": connectionAt, "channel": channelAt} {
		t.Run(name, func(t *testing.T) {
			received := 0
			p := NewPhotonParser(func(*EventData) { received++ }, nil, nil)
			first := withNumber(buildReliableEventPacket(), 7)
			other := withNumber(buildReliableEventPacket(), 7)
			other[changedByte]++

			for _, packet := range [][]byte{first, other, first, other} {
				require.True(t, p.ReceivePacket(packet))
			}

			require.Equal(t, 2, received)
		})
	}
}

func TestPhotonParser_RemembersALimitedNumberOfMessages_Synthetic(t *testing.T) {
	p := NewPhotonParser(nil, nil, nil)
	for number := range uint32(maxReceivedCommands + 5) {
		require.True(t, p.ReceivePacket(withNumber(buildReliableEventPacket(), number)))
	}
	require.Len(t, p.received.known, maxReceivedCommands)
	require.Len(t, p.received.latest, maxReceivedCommands)
}

func TestPhotonParser_UnreliableEvent_FiresOnEvent(t *testing.T) {
	// Unreliable wraps a reliable payload with an extra 4-byte prefix.
	eventPayload := []byte{0x03, 0x01, 0xfc, typeByte, 0x03}
	reliable := append([]byte{0x00, msgEvent}, eventPayload...)
	cmdPayload := append([]byte{0, 0, 0, 0}, reliable...)
	pkt := newSingleCommandPhotonPacket(cmdSendUnreliable, cmdPayload)

	var got *EventData
	p := NewPhotonParser(func(e *EventData) { got = e }, nil, nil)
	require.True(t, p.ReceivePacket(pkt))
	require.NotNil(t, got)
	require.Equal(t, byte(3), got.Code)
}

func TestPhotonParser_ReliableEncryptedMsgType_FiresOnEncrypted(t *testing.T) {
	pkt := newReliableMessagePacket(msgEncrypted, []byte{0xde, 0xad, 0xbe, 0xef})
	called := false
	p := NewPhotonParser(nil, nil, nil)
	p.OnEncrypted = func() { called = true }
	require.True(t, p.ReceivePacket(pkt))
	require.True(t, called)
}

func TestPhotonParser_EncryptedFlag(t *testing.T) {
	payload := []byte{
		0x00, 0x00,
		0x01,
		0x00,
		0, 0, 0, 0,
		0, 0, 0, 0,
	}
	called := false
	parseErrCalled := false
	p := NewPhotonParser(nil, nil, nil)
	p.OnEncrypted = func() { called = true }
	p.OnParseError = func(string, int) { parseErrCalled = true }
	require.False(t, p.ReceivePacket(payload))
	require.True(t, called)
	require.False(t, parseErrCalled, "encrypted packet must not count as a parsing error")
}

func TestPhotonParser_ShortPayload_FiresOnParseError(t *testing.T) {
	payload := []byte{0x01, 0x02, 0x03}
	var reason string
	var gotLen int
	p := NewPhotonParser(nil, nil, nil)
	p.OnParseError = func(r string, l int) { reason = r; gotLen = l }
	require.False(t, p.ReceivePacket(payload))
	require.Contains(t, reason, "photon header")
	require.Equal(t, 3, gotLen)
}

func TestPhotonParser_BadCommand_FiresOnParseError(t *testing.T) {
	payload := []byte{
		0x00, 0x00,
		0x00, 0x01,
		0, 0, 0, 0,
		0, 0, 0, 0,
		cmdSendReliable, 0, 0, 0,
		0xff, 0xff, 0xff, 0xff,
		0, 0, 0, 0,
	}
	var reason string
	p := NewPhotonParser(nil, nil, nil)
	p.OnParseError = func(r string, _ int) { reason = r }
	require.False(t, p.ReceivePacket(payload))
	require.Contains(t, reason, "handleCommand")
}
