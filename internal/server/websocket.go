package server

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	"github.com/nospy/albion-openradar/internal/logger"
	"github.com/nospy/albion-openradar/internal/photon"
	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photon/operationcodes"
)

const (
	MaxWebSocketClients = 100
	BatchInterval       = 16 * time.Millisecond // ~60 fps
	MaxBatchSize        = 100
)

// WSBatchMessage represents a batch of messages
type WSBatchMessage struct {
	Type     string `json:"type"`
	Messages []any  `json:"messages"`
}

var wsJSONOptions = json.JoinOptions(
	jsontext.AllowInvalidUTF8(true),
	json.FormatNilMapAsNull(true),
	json.FormatNilSliceAsNull(true),
)

func encodeBatch(batch []any) ([]byte, error) {
	return json.Marshal(&WSBatchMessage{Type: "batch", Messages: batch}, wsJSONOptions)
}

// WSStats holds WebSocket statistics
type WSStats struct {
	BatchesSent   uint64
	MessagesSent  uint64
	MessagesQueue int
	BytesSent     uint64
}

// WebSocketHandler manages WebSocket connections and broadcasts
type WebSocketHandler struct {
	clients   map[*websocket.Conn]bool
	clientsMu sync.RWMutex
	upgrader  websocket.Upgrader
	logger    *logger.Logger

	// Batching
	batchBuffer   []any
	zoneTreasures any
	batchMu       sync.Mutex
	batchTicker   *time.Ticker
	stopBatch     chan struct{}

	// Stats
	batchesSent  uint64
	messagesSent uint64
	bytesSent    uint64
}

// NewWebSocketHandler creates a new WebSocket handler
func NewWebSocketHandler(log *logger.Logger) *WebSocketHandler {
	ws := &WebSocketHandler{
		clients:     make(map[*websocket.Conn]bool),
		logger:      log,
		batchBuffer: make([]any, 0, MaxBatchSize),
		stopBatch:   make(chan struct{}),
		upgrader: websocket.Upgrader{
			CheckOrigin: func(r *http.Request) bool {
				return true
			},
		},
	}
	ws.startBatchTicker()
	return ws
}

func (ws *WebSocketHandler) startBatchTicker() {
	ws.batchTicker = time.NewTicker(BatchInterval)
	go func() {
		for {
			select {
			case <-ws.batchTicker.C:
				ws.flushBatch()
			case <-ws.stopBatch:
				ws.batchTicker.Stop()
				return
			}
		}
	}()
}

func (ws *WebSocketHandler) flushBatch() {
	ws.batchMu.Lock()
	if len(ws.batchBuffer) == 0 {
		ws.batchMu.Unlock()
		return
	}
	batch := ws.batchBuffer
	msgCount := uint64(len(batch))
	ws.batchBuffer = make([]any, 0, MaxBatchSize)
	ws.batchMu.Unlock()

	data, err := encodeBatch(batch)
	if err != nil {
		logger.PrintWarn("WS", "batch marshal failed: %v (batch size=%d, DROPPED)", err, msgCount)
		// Try to identify which message failed by marshaling each one individually.
		for i, m := range batch {
			if _, err := json.Marshal(m, wsJSONOptions); err != nil {
				logger.PrintWarn("WS", "  offending message[%d]: %v (type=%T, value=%+v)", i, err, m, m)
			}
		}
		return
	}

	dataLen := uint64(len(data))
	var failedClients []*websocket.Conn
	var sentCount uint64

	ws.clientsMu.RLock()
	for client := range ws.clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			failedClients = append(failedClients, client)
		} else {
			sentCount++
		}
	}
	ws.clientsMu.RUnlock()

	ws.batchesSent++
	ws.messagesSent += msgCount
	ws.bytesSent += dataLen * sentCount

	if len(failedClients) > 0 {
		ws.clientsMu.Lock()
		for _, client := range failedClients {
			if _, exists := ws.clients[client]; exists {
				_ = client.Close()
				delete(ws.clients, client)
			}
		}
		ws.clientsMu.Unlock()
	}
}

// Stats returns current WebSocket statistics
func (ws *WebSocketHandler) Stats() WSStats {
	ws.batchMu.Lock()
	queueLen := len(ws.batchBuffer)
	ws.batchMu.Unlock()

	return WSStats{
		BatchesSent:   ws.batchesSent,
		MessagesSent:  ws.messagesSent,
		MessagesQueue: queueLen,
		BytesSent:     ws.bytesSent,
	}
}

// ServeHTTP implements http.Handler for WebSocket upgrades
func (ws *WebSocketHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ws.handleConnection(w, r)
}

// handleConnection handles new WebSocket connections
func (ws *WebSocketHandler) handleConnection(w http.ResponseWriter, r *http.Request) {
	// Upgrade connection first (doesn't require lock)
	conn, err := ws.upgrader.Upgrade(w, r, nil)
	if err != nil {
		logger.PrintError("WS", "Upgrade error: %v", err)
		return
	}

	// Check limit AND register atomically to fix race condition
	ws.clientsMu.Lock()
	if len(ws.clients) >= MaxWebSocketClients {
		ws.clientsMu.Unlock()
		_ = conn.Close()
		logger.PrintWarn("WS", "Connection rejected: max clients reached (%d)", MaxWebSocketClients)
		return
	}
	ws.sendZoneTreasures(conn)
	ws.clients[conn] = true
	clientCount := len(ws.clients)
	ws.clientsMu.Unlock()

	logger.PrintInfo("WS", "Client connected (%d total)", clientCount)

	// Handle incoming messages (for logs from client)
	go ws.handleMessages(conn)
}

// The game sends the list on zone entry and on change only: a page opened later would miss it.
func (ws *WebSocketHandler) sendZoneTreasures(conn *websocket.Conn) {
	ws.batchMu.Lock()
	treasures := ws.zoneTreasures
	ws.batchMu.Unlock()
	if treasures == nil {
		return
	}
	data, err := encodeBatch([]any{treasures})
	if err == nil {
		err = conn.WriteMessage(websocket.TextMessage, data)
	}
	if err != nil {
		logger.PrintWarn("WS", "zone treasures not sent to the new client: %v", err)
	}
}

// handleMessages handles incoming messages from a client
func (ws *WebSocketHandler) handleMessages(conn *websocket.Conn) {
	defer func() {
		ws.clientsMu.Lock()
		delete(ws.clients, conn)
		clientCount := len(ws.clients)
		ws.clientsMu.Unlock()
		_ = conn.Close()
		logger.PrintInfo("WS", "Client disconnected (%d remaining)", clientCount)
	}()

	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(
				err,
				websocket.CloseGoingAway,
				websocket.CloseAbnormalClosure,
			) {
				logger.PrintError("WS", "Read error: %v", err)
			}
			break
		}

		if logs := parseClientLogs(message); len(logs) > 0 && ws.logger != nil {
			ws.logger.WriteLogs(logs)
		}
	}
}

func parseClientLogs(message []byte) []any {
	var data struct {
		Type string `json:"type"`
		Logs []any  `json:"logs"`
	}
	if err := json.Unmarshal(message, &data, jsontext.AllowInvalidUTF8(true)); err != nil || data.Type != "logs" {
		return nil
	}
	return data.Logs
}

// CloseAllClients closes all WebSocket connections gracefully
func (ws *WebSocketHandler) CloseAllClients() {
	close(ws.stopBatch)
	ws.flushBatch() // Flush remaining events

	ws.clientsMu.Lock()
	for client := range ws.clients {
		_ = client.WriteMessage(
			websocket.CloseMessage,
			websocket.FormatCloseMessage(websocket.CloseGoingAway, "server shutting down"),
		)
		_ = client.Close()
		delete(ws.clients, client)
	}
	ws.clientsMu.Unlock()
}

// broadcastPayload adds a message to the batch buffer
func (ws *WebSocketHandler) broadcastPayload(code string, payload any) {
	ws.batchMu.Lock()
	ws.batchBuffer = append(ws.batchBuffer, wsMessage(code, payload))
	ws.batchMu.Unlock()
}

func wsMessage(code string, payload any) map[string]any {
	return map[string]any{"code": code, "dictionary": payload}
}

// BroadcastEvent broadcasts an event to all clients
func (ws *WebSocketHandler) BroadcastEvent(event *photon.EventData) {
	payload := map[string]any{
		"code":       event.Code,
		"parameters": event.Parameters,
	}
	if event.Parameters[252] == int16(eventcodes.LocalTreasuresUpdate) {
		ws.setZoneTreasures(wsMessage("event", payload))
	}
	ws.broadcastPayload("event", payload)
}

// BroadcastRequest broadcasts a request to all clients
func (ws *WebSocketHandler) BroadcastRequest(req *photon.OperationRequest) {
	ws.broadcastPayload("request", map[string]any{
		"operationCode": req.OperationCode,
		"parameters":    req.Parameters,
	})
}

// BroadcastResponse broadcasts a response to all clients
func (ws *WebSocketHandler) BroadcastResponse(resp *photon.OperationResponse) {
	if resp.Parameters[253] == int16(operationcodes.Join) {
		ws.setZoneTreasures(nil)
	}
	ws.broadcastPayload("response", map[string]any{
		"operationCode": resp.OperationCode,
		"returnCode":    resp.ReturnCode,
		"debugMessage":  resp.DebugMessage,
		"parameters":    resp.Parameters,
	})
}

func (ws *WebSocketHandler) setZoneTreasures(msg any) {
	ws.batchMu.Lock()
	ws.zoneTreasures = msg
	ws.batchMu.Unlock()
}

// ClientCount returns the number of connected clients
func (ws *WebSocketHandler) ClientCount() int {
	ws.clientsMu.RLock()
	defer ws.clientsMu.RUnlock()
	return len(ws.clients)
}
