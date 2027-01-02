package server

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"net/http"
	"slices"
	"sync"
	"sync/atomic"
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

	// Pages only send their logs: 200 lines, about 170 KB at worst.
	maxClientMessage = 1 << 20
)

const timeBeforeAStuckPageIsDropped = time.Second

// WSBatchMessage represents a batch of messages
type WSBatchMessage struct {
	Type     string `json:"type"`
	Messages []any  `json:"messages"`
}

type wsMessage struct {
	Code       string `json:"code"`
	Dictionary any    `json:"dictionary"`
}

var wsJSONOptions = json.JoinOptions(
	jsontext.AllowInvalidUTF8(true),
	json.FormatNilMapAsNull(true),
	json.FormatNilSliceAsNull(true),
)

func encodeBatch(batch []any) ([]byte, error) {
	return encodeMessages("batch", batch)
}

func encodeMessages(kind string, messages []any) ([]byte, error) {
	return json.Marshal(&WSBatchMessage{Type: kind, Messages: messages}, wsJSONOptions)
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

	writeTimeout time.Duration

	// Batching
	batchBuffer []any
	batchMu     sync.Mutex
	stopBatch   chan struct{}
	batchLoop   sync.WaitGroup

	zoneTrail     zoneTrail
	zoneTreasures atomic.Pointer[photon.EventData]

	// Stats
	batchesSent  atomic.Uint64
	messagesSent atomic.Uint64
	bytesSent    atomic.Uint64
}

// NewWebSocketHandler creates a new WebSocket handler
func NewWebSocketHandler(log *logger.Logger) *WebSocketHandler {
	ws := &WebSocketHandler{
		clients:      make(map[*websocket.Conn]bool),
		logger:       log,
		writeTimeout: timeBeforeAStuckPageIsDropped,
		batchBuffer:  make([]any, 0, MaxBatchSize),
		stopBatch:    make(chan struct{}),
	}
	ws.startBatchTicker()
	return ws
}

func (ws *WebSocketHandler) startBatchTicker() {
	ticker := time.NewTicker(BatchInterval)
	ws.batchLoop.Go(func() {
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				ws.flushBatch()
			case <-ws.stopBatch:
				return
			}
		}
	})
}

func (ws *WebSocketHandler) writeMessage(conn *websocket.Conn, messageType int, data []byte) error {
	if err := conn.SetWriteDeadline(time.Now().Add(ws.writeTimeout)); err != nil {
		return err
	}
	return conn.WriteMessage(messageType, data)
}

func (ws *WebSocketHandler) flushBatch() {
	ws.batchMu.Lock()
	if len(ws.batchBuffer) == 0 {
		ws.batchMu.Unlock()
		return
	}
	batch := ws.batchBuffer
	ws.batchBuffer = make([]any, 0, MaxBatchSize)
	ws.batchMu.Unlock()

	data, err := encodeBatch(batch)
	if err != nil {
		batch = slices.DeleteFunc(batch, func(m any) bool {
			_, err := json.Marshal(m, wsJSONOptions)
			if err != nil {
				logger.PrintWarn("WS", "message dropped, it cannot be encoded: %v (%+v)", err, m)
			}
			return err != nil
		})
		if data, err = encodeBatch(batch); err != nil || len(batch) == 0 {
			return
		}
	}

	dataLen := uint64(len(data))
	var failedClients []*websocket.Conn
	var sentCount uint64

	ws.clientsMu.RLock()
	for client := range ws.clients {
		if err := ws.writeMessage(client, websocket.TextMessage, data); err != nil {
			failedClients = append(failedClients, client)
		} else {
			sentCount++
		}
	}
	ws.clientsMu.RUnlock()

	ws.batchesSent.Add(1)
	ws.messagesSent.Add(uint64(len(batch)))
	ws.bytesSent.Add(dataLen * sentCount)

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
		BatchesSent:   ws.batchesSent.Load(),
		MessagesSent:  ws.messagesSent.Load(),
		MessagesQueue: queueLen,
		BytesSent:     ws.bytesSent.Load(),
	}
}

// ServeHTTP implements http.Handler for WebSocket upgrades
func (ws *WebSocketHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Upgrade connection first (doesn't require lock)
	conn, err := ws.upgrader.Upgrade(w, r, nil)
	if err != nil {
		logger.PrintError("WS", "Upgrade error: %v", err)
		return
	}

	conn.SetReadLimit(maxClientMessage)

	// Check limit AND register atomically to fix race condition
	ws.clientsMu.Lock()
	if len(ws.clients) >= MaxWebSocketClients {
		ws.clientsMu.Unlock()
		_ = conn.Close()
		logger.PrintWarn("WS", "Connection rejected: max clients reached (%d)", MaxWebSocketClients)
		return
	}
	ws.sendZone(conn)
	ws.clients[conn] = true
	clientCount := len(ws.clients)
	ws.clientsMu.Unlock()

	logger.PrintInfo("WS", "Client connected (%d total)", clientCount)

	// Handle incoming messages (for logs from client)
	go ws.handleMessages(conn)
}

func (ws *WebSocketHandler) sendZone(conn *websocket.Conn) {
	ws.sendToNewPage(conn, "zoneTrail", ws.zoneTrail.read())
	if treasures := ws.zoneTreasures.Load(); treasures != nil {
		ws.sendToNewPage(conn, "batch", []any{wsMessage{"event", treasures}})
	}
}

func (ws *WebSocketHandler) sendToNewPage(conn *websocket.Conn, kind string, messages []any) {
	data, err := encodeMessages(kind, messages)
	if err == nil {
		err = ws.writeMessage(conn, websocket.TextMessage, data)
	}
	if err != nil {
		logger.PrintWarn("WS", "zone not sent to the new client: %v", err)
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
	ws.batchLoop.Wait() // two flushes at once would write to the same connection
	ws.flushBatch()     // Flush remaining events

	ws.clientsMu.Lock()
	for client := range ws.clients {
		_ = ws.writeMessage(client,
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
	ws.batchBuffer = append(ws.batchBuffer, wsMessage{code, payload})
	ws.batchMu.Unlock()
}

// BroadcastEvent broadcasts an event to all clients
func (ws *WebSocketHandler) BroadcastEvent(event *photon.EventData) {
	switch event.Parameters[252] {
	case int16(eventcodes.LocalTreasuresUpdate):
		ws.zoneTreasures.Store(event)
	case int16(eventcodes.MistsPlayerJoinedInfo):
		ws.zoneTrail.add("event", event)
	}
	ws.broadcastPayload("event", event)
}

// BroadcastRequest broadcasts a request to all clients
func (ws *WebSocketHandler) BroadcastRequest(req *photon.OperationRequest) {
	switch req.Parameters[253] {
	case int16(operationcodes.MistsUseStaticEntrance):
		ws.zoneTrail.add("request", req)
	case int16(operationcodes.SubscribeToCluster), int16(operationcodes.GetClusterMapInfo):
		ws.zoneTrail.addMapOrWorldMap(req)
	}
	ws.broadcastPayload("request", req)
}

// BroadcastResponse broadcasts a response to all clients
func (ws *WebSocketHandler) BroadcastResponse(resp *photon.OperationResponse) {
	switch resp.Parameters[253] {
	case int16(operationcodes.ChangeCluster):
		ws.zoneTrail.enter(resp.Parameters[0], resp)
	case int16(operationcodes.Join):
		ws.zoneTrail.enter(resp.Parameters[8], withOnly(resp, 8, 9, 253))
	}
	ws.broadcastPayload("response", resp)
}

// ClientCount returns the number of connected clients
func (ws *WebSocketHandler) ClientCount() int {
	ws.clientsMu.RLock()
	defer ws.clientsMu.RUnlock()
	return len(ws.clients)
}
