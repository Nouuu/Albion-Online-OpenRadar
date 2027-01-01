package server

import (
	"encoding/json/v2"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/require"

	"github.com/nospy/albion-openradar/internal/photon"
	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photonscan"
)

// synthetic
func TestBroadcastEvent_JSONShape(t *testing.T) {
	ws := &WebSocketHandler{}
	ws.BroadcastEvent(&photon.EventData{
		Code: 3,
		Parameters: map[byte]any{
			0:   int32(42),
			252: byte(3),
		},
	})
	out, err := encodeBatch(ws.batchBuffer)
	require.NoError(t, err)
	s := string(out)
	require.Contains(t, s, `"code":3`)
	require.Contains(t, s, `"252":3`)
	require.Contains(t, s, `"0":42`)
}

// synthetic
func TestBroadcastOperations_JSONShape(t *testing.T) {
	ws := &WebSocketHandler{}
	ws.BroadcastRequest(&photon.OperationRequest{OperationCode: 1, Parameters: map[byte]any{253: int16(22)}})
	ws.BroadcastResponse(&photon.OperationResponse{OperationCode: 1, ReturnCode: -1, DebugMessage: "no", Parameters: map[byte]any{253: int16(2)}})
	out, err := encodeBatch(ws.batchBuffer)
	require.NoError(t, err)
	require.JSONEq(t, `{"type":"batch","messages":[
		{"code":"request","dictionary":{"operationCode":1,"parameters":{"253":22}}},
		{"code":"response","dictionary":{"operationCode":1,"returnCode":-1,"debugMessage":"no","parameters":{"253":2}}}
	]}`, string(out))
}

// synthetic
func TestBroadcastEvent_ByteArray_BufferShape(t *testing.T) {
	ws := &WebSocketHandler{}
	ws.BroadcastEvent(&photon.EventData{
		Code:       3,
		Parameters: map[byte]any{1: photon.ByteArray{0x01, 0x02, 0xff}},
	})
	out, err := encodeBatch(ws.batchBuffer)
	require.NoError(t, err)
	require.Contains(t, string(out), `{"type":"Buffer","data":[1,2,255]}`)
}

func zoneTreasures(ids ...int16) *photon.EventData {
	return &photon.EventData{Code: 1, Parameters: map[byte]any{
		252: int16(eventcodes.LocalTreasuresUpdate),
		4:   ids,
	}}
}

func openPage(t *testing.T, ws *WebSocketHandler) *websocket.Conn {
	t.Helper()
	server := httptest.NewServer(ws)
	t.Cleanup(server.Close)
	conn, resp, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	require.NoError(t, err)
	require.NoError(t, resp.Body.Close())
	t.Cleanup(func() { _ = conn.Close() })
	return conn
}

func nextMessage(t *testing.T, conn *websocket.Conn) string {
	t.Helper()
	require.NoError(t, conn.SetReadDeadline(time.Now().Add(2*time.Second)))
	_, data, err := conn.ReadMessage()
	require.NoError(t, err)
	return string(data)
}

func newQuietHandler() *WebSocketHandler {
	return &WebSocketHandler{clients: map[*websocket.Conn]bool{}, stopBatch: make(chan struct{})}
}

// synthetic
func TestNewPage_GetsTheLastZoneTreasures(t *testing.T) {
	ws := newQuietHandler()
	ws.BroadcastEvent(zoneTreasures(20731, 21064))
	ws.BroadcastEvent(zoneTreasures(28600))
	ws.flushBatch()

	conn := openPageWithoutZone(t, ws)

	msg := nextMessage(t, conn)
	require.Contains(t, msg, `"type":"batch"`)
	require.Contains(t, msg, `"code":"event"`)
	require.Contains(t, msg, `"252":284`)
	require.Contains(t, msg, `28600`)
	require.NotContains(t, msg, `20731`)
}

func broadcastCapture(t *testing.T, ws *WebSocketHandler, name string) {
	t.Helper()
	parser := broadcastingParser(ws)
	path := filepath.Join("..", "photon", "testdata", "router", name)
	require.NoError(t, photonscan.Payloads(path, func(payload []byte) { parser.ReceivePacket(payload) }))
	ws.flushBatch()
}

func zoneMessages(t *testing.T, message string) []string {
	t.Helper()
	var sent struct {
		Type     string
		Messages []struct {
			Code       string
			Dictionary struct{ Parameters map[string]any }
		}
	}
	require.NoError(t, json.Unmarshal([]byte(message), &sent, json.MatchCaseInsensitiveNames(true)))
	require.Equal(t, "zoneTrail", sent.Type)
	var seen []string
	for _, m := range sent.Messages {
		p := m.Dictionary.Parameters
		switch {
		case m.Code == "event":
			seen = append(seen, fmt.Sprintf("event %v from %v", p["252"], p["2"]))
		case p["253"] == 2.0:
			seen = append(seen, fmt.Sprintf("join %v", p["8"]))
		default:
			seen = append(seen, fmt.Sprintf("%s %v %v", m.Code, p["253"], p["0"]))
		}
	}
	return seen
}

func openPageWithoutZone(t *testing.T, ws *WebSocketHandler) *websocket.Conn {
	t.Helper()
	conn := openPage(t, ws)
	require.Empty(t, zoneMessages(t, nextMessage(t, conn)))
	return conn
}

func TestNewPage_GetsWhatLedToTheZoneThenItsTreasures_PcapDerived(t *testing.T) {
	ws := newQuietHandler()
	broadcastCapture(t, ws, "zone-trail.pcap")
	ws.BroadcastEvent(zoneTreasures(28600))
	ws.flushBatch()

	conn := openPage(t, ws)
	trail := nextMessage(t, conn)

	require.Equal(t, []string{
		"join 0212",
		"join @MISTS@1339d57f-4cf5-4d88-bda8-56893ecef550",
		"event 521 from 0212",
		"join @MISTS@00ffeaef-8216-4002-b2bd-4cc4fe3ccf3a",
		"event 521 from @MISTS@1339d57f-4cf5-4d88-bda8-56893ecef550",
	}, zoneMessages(t, trail))
	require.NotContains(t, trail, "epic-founder", "the page only needs the zone and the position")
	require.Contains(t, nextMessage(t, conn), `28600`)
}

func joinZone(zone string) *photon.OperationResponse {
	return &photon.OperationResponse{OperationCode: 1, Parameters: map[byte]any{253: int16(2), 8: zone}}
}

func TestNewPage_GetsTheZoneAnIslandIsMadeFrom_PcapDerivedAnnouncementSyntheticJoin(t *testing.T) {
	const island = "@ISLAND@XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
	ws := newQuietHandler()
	ws.BroadcastResponse(joinZone("0000"))
	broadcastCapture(t, ws, "enter-island.pcap")
	ws.BroadcastResponse(joinZone(island))
	ws.flushBatch()

	trail := nextMessage(t, openPage(t, ws))

	require.Equal(t, []string{"join 0000", "response 41 " + island, "join " + island}, zoneMessages(t, trail))
	require.Contains(t, trail, `"ISLAND-PLAYER-SWAMP-0001f"`)
}

func TestNewPage_GetsTheZoneAnnouncedBeforeItsJoin_PcapDerivedAnnouncementSyntheticJoin(t *testing.T) {
	ws := newQuietHandler()
	ws.BroadcastResponse(joinZone("0000"))
	broadcastCapture(t, ws, "enter-island.pcap")

	require.Equal(t, []string{
		"join 0000",
		"response 41 @ISLAND@XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
	}, zoneMessages(t, nextMessage(t, openPage(t, ws))))
}

func TestNewPage_GetsTheZoneThePlayerIsInWhenAnOldAnswerComesAgain_PcapDerived(t *testing.T) {
	ws := newQuietHandler()
	broadcastCapture(t, ws, "zone-answer-resent.pcap")

	require.Equal(t, []string{"join 0203"}, zoneMessages(t, nextMessage(t, openPage(t, ws))))
}

func TestNewPage_GetsTheChoiceMadeAtTheMistEntranceOfBrecilien_Synthetic(t *testing.T) {
	ws := newQuietHandler()
	ws.BroadcastResponse(joinZone("5001"))
	ws.BroadcastRequest(&photon.OperationRequest{OperationCode: 1, Parameters: map[byte]any{253: int16(477), 0: 1, 1: byte(8), 2: byte(2)}})
	ws.BroadcastResponse(joinZone("@MISTS@lethal"))
	ws.flushBatch()

	require.Equal(t, []string{"join 5001", "request 477 1", "join @MISTS@lethal"}, zoneMessages(t, nextMessage(t, openPage(t, ws))))
}

func TestNewPage_GetsTheMapsOpenedWhileTheZoneIsUnknown_PcapDerived(t *testing.T) {
	ws := newQuietHandler()
	broadcastCapture(t, ws, "map-request-after-world-map.pcap")

	require.Equal(t, []string{
		"request 141 [2322]",
		"request 197 1000",
		"request 141 []",
		"request 197 0000",
	}, zoneMessages(t, nextMessage(t, openPage(t, ws))))
}

func TestNewPage_GetsTheMapsOpenedBeforeTheMist_PcapDerivedMapsSyntheticJoin(t *testing.T) {
	ws := newQuietHandler()
	broadcastCapture(t, ws, "map-request-after-world-map.pcap")
	ws.BroadcastResponse(joinZone("@MISTS@next"))
	broadcastCapture(t, ws, "map-request-after-world-map.pcap")

	require.Equal(t, []string{
		"request 141 [2322]",
		"request 197 1000",
		"request 141 []",
		"request 197 0000",
		"join @MISTS@next",
	}, zoneMessages(t, nextMessage(t, openPage(t, ws))))
}

func TestNewPage_GetsNoMapOpenedInAKnownZone_PcapDerivedMapsSyntheticJoin(t *testing.T) {
	ws := newQuietHandler()
	broadcastCapture(t, ws, "map-request-after-world-map.pcap")
	ws.BroadcastResponse(joinZone("0000"))
	broadcastCapture(t, ws, "map-request-after-world-map.pcap")

	require.Equal(t, []string{"join 0000"}, zoneMessages(t, nextMessage(t, openPage(t, ws))))
}

func TestNewPage_LearnsThatTheProgramKnowsNoZone_Synthetic(t *testing.T) {
	trail := nextMessage(t, openPage(t, newQuietHandler()))

	require.JSONEq(t, `{"type":"zoneTrail","messages":[]}`, trail)
}

func TestNewPage_GetsNoTreasuresBeforeTheFirstList_Synthetic(t *testing.T) {
	ws := newQuietHandler()

	conn := openPageWithoutZone(t, ws)
	require.Eventually(t, func() bool { return ws.ClientCount() == 1 }, 2*time.Second, 5*time.Millisecond)
	ws.BroadcastEvent(zoneTreasures(20731))
	ws.flushBatch()

	require.Contains(t, nextMessage(t, conn), `20731`)
	require.NoError(t, conn.SetReadDeadline(time.Now().Add(50*time.Millisecond)))
	_, _, err := conn.ReadMessage()
	require.Error(t, err)
}

// synthetic
func TestWebSocket_ClosesOnAMessageOverTheLimit(t *testing.T) {
	ws := newQuietHandler()
	conn := openPageWithoutZone(t, ws)

	require.NoError(t, conn.WriteMessage(websocket.TextMessage, make([]byte, maxClientMessage+1)))

	require.NoError(t, conn.SetReadDeadline(time.Now().Add(2*time.Second)))
	_, _, err := conn.ReadMessage()
	require.True(t, websocket.IsCloseError(err, websocket.CloseMessageTooBig), "got %v", err)
	require.Eventually(t, func() bool { return ws.ClientCount() == 0 }, 2*time.Second, 5*time.Millisecond)
}

// synthetic: the heaviest real batch is 200 log lines and about 170 KB
func TestWebSocket_KeepsAPageThatSendsAHeavyLogBatch(t *testing.T) {
	ws := newQuietHandler()
	conn := openPageWithoutZone(t, ws)
	line := `{"level":"DEBUG","data":"` + strings.Repeat("x", 4000) + `"}`

	require.NoError(t, conn.WriteMessage(websocket.TextMessage,
		[]byte(`{"type":"logs","logs":[`+strings.Repeat(line+",", 199)+line+`]}`)))
	require.NoError(t, conn.WriteMessage(websocket.TextMessage, []byte(`{"type":"ping"}`)))
	ws.BroadcastEvent(zoneTreasures(20731))
	ws.flushBatch()

	require.Contains(t, nextMessage(t, conn), `20731`)
}

// synthetic
func TestWebSocket_OnlyAcceptsPagesOfTheRadar(t *testing.T) {
	ws := NewWebSocketHandler(nil)
	t.Cleanup(ws.CloseAllClients)
	server := httptest.NewServer(ws)
	t.Cleanup(server.Close)
	host := strings.TrimPrefix(server.URL, "http://")

	for origin, wantOpen := range map[string]bool{
		"":                          true, // not a browser
		"http://" + host:            true, // the radar page, on the PC or a phone
		"https://evil.example":      false,
		"http://localhost.evil.com": false,
		"null":                      false, // a sandboxed frame or a local file
	} {
		header := http.Header{}
		if origin != "" {
			header.Set("Origin", origin)
		}
		conn, resp, err := websocket.DefaultDialer.Dial("ws://"+host, header)
		if resp != nil {
			_ = resp.Body.Close()
		}
		if conn != nil {
			_ = conn.Close()
		}
		require.Equal(t, wantOpen, err == nil, "origin %q: %v", origin, err)
	}
}

// synthetic
func TestFlushBatch_DropsAPageThatStopsReading(t *testing.T) {
	previous := writeTimeout
	writeTimeout = 100 * time.Millisecond
	t.Cleanup(func() { writeTimeout = previous })

	ws := newQuietHandler()
	openPage(t, ws) // never reads
	reading := openPage(t, ws)
	require.Eventually(t, func() bool { return ws.ClientCount() == 2 }, 2*time.Second, 5*time.Millisecond)
	var received atomic.Int64
	go func() {
		for {
			if _, _, err := reading.ReadMessage(); err != nil {
				return
			}
			received.Add(1)
		}
	}()

	done := make(chan struct{})
	go func() {
		defer close(done)
		megabyte := strings.Repeat("x", 1<<20)
		for range 100 {
			ws.BroadcastEvent(&photon.EventData{Code: 1, Parameters: map[byte]any{0: megabyte}})
			ws.flushBatch()
			if ws.ClientCount() == 1 {
				return
			}
		}
	}()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("a page that stopped reading blocks the others")
	}
	require.Equal(t, 1, ws.ClientCount(), "only the page that reads stays")

	before := received.Load()
	ws.BroadcastEvent(zoneTreasures(20731))
	ws.flushBatch()
	require.Eventually(t, func() bool { return received.Load() > before }, 2*time.Second, 5*time.Millisecond)
}

// synthetic
func TestCloseAllClients_WaitsForTheBatchGoingOut(t *testing.T) {
	ws := NewWebSocketHandler(nil)
	queued := func() int { return ws.Stats().MessagesQueue }

	ws.clientsMu.Lock() // holds the batch loop in the middle of a send
	ws.BroadcastEvent(zoneTreasures(20731))
	require.Eventually(t, func() bool { return queued() == 0 }, 2*time.Second, time.Millisecond)
	ws.BroadcastEvent(zoneTreasures(28600))

	closed := make(chan struct{})
	go func() {
		defer close(closed)
		ws.CloseAllClients()
	}()
	require.Never(t, func() bool { return queued() == 0 }, 100*time.Millisecond, time.Millisecond,
		"a second batch starts while the first one is still going out")

	ws.clientsMu.Unlock()
	<-closed
	require.Zero(t, queued(), "the last messages leave before the pages close")
}

// synthetic
func TestFlushBatch_OneMessageThatCannotBeEncodedDoesNotTakeTheOthers(t *testing.T) {
	ws := newQuietHandler()
	conn := openPageWithoutZone(t, ws)
	require.Eventually(t, func() bool { return ws.ClientCount() == 1 }, 2*time.Second, 5*time.Millisecond)

	ws.BroadcastEvent(&photon.EventData{Code: 1, Parameters: map[byte]any{0: "before"}})
	ws.BroadcastEvent(&photon.EventData{Code: 1, Parameters: map[byte]any{0: float32(math.NaN())}})
	ws.BroadcastEvent(&photon.EventData{Code: 1, Parameters: map[byte]any{0: "after"}})
	ws.flushBatch()

	msg := nextMessage(t, conn)
	require.Contains(t, msg, "before")
	require.Contains(t, msg, "after")
	require.Equal(t, uint64(2), ws.Stats().MessagesSent)
}

// synthetic: the race detector is the check
func TestStats_WhileBatchesAreGoingOut(t *testing.T) {
	ws := newQuietHandler()
	done := make(chan struct{})
	go func() {
		defer close(done)
		for range 200 {
			ws.BroadcastEvent(zoneTreasures(20731))
			ws.flushBatch()
		}
	}()
	for range 200 {
		_ = ws.Stats()
	}
	<-done
	require.Equal(t, uint64(200), ws.Stats().BatchesSent)
}
