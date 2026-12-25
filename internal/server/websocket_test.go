package server

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/require"

	"github.com/nospy/albion-openradar/internal/photon"
	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photon/operationcodes"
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

func joinResponse() *photon.OperationResponse {
	return &photon.OperationResponse{OperationCode: 1, Parameters: map[byte]any{253: int16(operationcodes.Join)}}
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

	conn := openPage(t, ws)

	msg := nextMessage(t, conn)
	require.Contains(t, msg, `"type":"batch"`)
	require.Contains(t, msg, `"code":"event"`)
	require.Contains(t, msg, `"252":284`)
	require.Contains(t, msg, `28600`)
	require.NotContains(t, msg, `20731`)
}

// synthetic
func TestNewPage_GetsNoTreasuresOfThePreviousZone(t *testing.T) {
	ws := newQuietHandler()
	ws.BroadcastEvent(zoneTreasures(20731))
	ws.BroadcastResponse(joinResponse())
	ws.flushBatch()

	conn := openPage(t, ws)
	require.Eventually(t, func() bool { return ws.ClientCount() == 1 }, 2*time.Second, 5*time.Millisecond)
	ws.BroadcastEvent(&photon.EventData{Code: 1, Parameters: map[byte]any{252: int16(eventcodes.Leave), 0: int32(777)}})
	ws.flushBatch()

	msg := nextMessage(t, conn)
	require.Contains(t, msg, `777`)
	require.NotContains(t, msg, `20731`)
}

// synthetic
func TestNewPage_GetsNothingBeforeTheFirstList(t *testing.T) {
	ws := newQuietHandler()

	conn := openPage(t, ws)
	require.Eventually(t, func() bool { return ws.ClientCount() == 1 }, 2*time.Second, 5*time.Millisecond)
	ws.BroadcastEvent(zoneTreasures(20731))
	ws.flushBatch()

	require.Contains(t, nextMessage(t, conn), `20731`)
	require.NoError(t, conn.SetReadDeadline(time.Now().Add(50*time.Millisecond)))
	_, _, err := conn.ReadMessage()
	require.Error(t, err)
}
