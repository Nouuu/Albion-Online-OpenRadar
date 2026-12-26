package logger

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"
)

const (
	FlushInterval = 2 * time.Second
	MaxBufferSize = 500
)

type LogEntry struct {
	Timestamp string         `json:"timestamp"`
	Level     string         `json:"level"`
	Category  string         `json:"category"`
	Event     string         `json:"event"`
	Data      any            `json:"data"`
	Context   map[string]any `json:"context"`
}

type Logger struct {
	logsDir            string
	currentSessionFile string
	currentDebugFile   string
	sessionStartTime   time.Time
	enabled            atomic.Bool
	fileMu             sync.Mutex

	// Batching
	serverBuffer []any
	clientBuffer []any
	bufferMu     sync.Mutex
	stopFlush    chan struct{}
	flushLoop    sync.WaitGroup

	// Stats
	totalEntries atomic.Uint64
	totalBatches atomic.Uint64
}

func New(logsDir string, enabled bool) *Logger {
	l := &Logger{
		logsDir:          logsDir,
		sessionStartTime: time.Now(),
		serverBuffer:     make([]any, 0, MaxBufferSize),
		clientBuffer:     make([]any, 0, MaxBufferSize),
		stopFlush:        make(chan struct{}),
	}
	l.enabled.Store(enabled)
	l.initializeDirectories()
	l.createSessionFile()
	l.startFlushLoop()

	return l
}

func (l *Logger) startFlushLoop() {
	ticker := time.NewTicker(FlushInterval)
	l.flushLoop.Go(func() {
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				l.Flush()
			case <-l.stopFlush:
				l.Flush()
				return
			}
		}
	})
}

// Stop writes what is still waiting before it returns.
func (l *Logger) Stop() {
	close(l.stopFlush)
	l.flushLoop.Wait()
}

func (l *Logger) PrintSessionInfo() {
	PrintInfo("LOG", "Session file: %s", l.currentSessionFile)
}

func (l *Logger) SetEnabled(enabled bool) {
	l.enabled.Store(enabled)
	if enabled {
		PrintSuccess("LOG", "Server Side Logging ENABLED")
	} else {
		PrintWarn("LOG", "Server Side Logging DISABLED")
	}
}

func (l *Logger) IsEnabled() bool {
	return l.enabled.Load()
}

func (l *Logger) initializeDirectories() {
	dirs := []string{
		filepath.Join(l.logsDir, "sessions"),
		filepath.Join(l.logsDir, "errors"),
		filepath.Join(l.logsDir, "debug"),
	}

	for _, dir := range dirs {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			PrintError("LOG", "Failed to create directory %s: %v", dir, err)
		}
	}
}

func (l *Logger) createSessionFile() {
	timestamp := time.Now().Format("2006-01-02T15-04-05")
	l.currentSessionFile = filepath.Join(
		l.logsDir,
		"sessions",
		fmt.Sprintf("session_%s.jsonl", timestamp),
	)
	l.currentDebugFile = filepath.Join(
		l.logsDir,
		"debug",
		fmt.Sprintf("front_%s.jsonl", timestamp),
	)
}

// WriteLogs queues client logs for batched writing and mirrors ERROR/CRITICAL synchronously.
func (l *Logger) WriteLogs(logs []any) {
	if len(logs) == 0 {
		return
	}

	for _, raw := range logs {
		if m, ok := raw.(map[string]any); ok {
			level, _ := m["level"].(string)
			if level == "ERROR" || level == "CRITICAL" {
				category, _ := m["category"].(string)
				event, _ := m["event"].(string)
				l.writeErrorLine(category, event, m["data"])
			}
		}
	}

	l.bufferMu.Lock()
	l.clientBuffer = append(l.clientBuffer, logs...)
	shouldFlush := len(l.clientBuffer) >= MaxBufferSize
	l.bufferMu.Unlock()

	if shouldFlush {
		l.Flush()
	}
}

// Flush writes buffered logs to their respective files.
func (l *Logger) Flush() {
	l.bufferMu.Lock()
	serverBatch := l.serverBuffer
	clientBatch := l.clientBuffer
	if len(serverBatch) == 0 && len(clientBatch) == 0 {
		l.bufferMu.Unlock()
		return
	}
	l.serverBuffer = make([]any, 0, MaxBufferSize)
	l.clientBuffer = make([]any, 0, MaxBufferSize)
	l.bufferMu.Unlock()

	l.fileMu.Lock()
	defer l.fileMu.Unlock()
	appendJSONL(l.currentSessionFile, serverBatch)
	appendJSONL(l.currentDebugFile, clientBatch)

	l.totalEntries.Add(uint64(len(serverBatch) + len(clientBatch)))
	l.totalBatches.Add(1)
}

// appendJSONL writes one JSON line per entry and skips an entry that cannot be encoded.
func appendJSONL(path string, batch []any) {
	if len(batch) == 0 {
		return
	}
	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()

	w := bufio.NewWriter(f)
	enc := json.NewEncoder(w)
	for _, entry := range batch {
		_ = enc.Encode(entry)
	}
	w.Flush()
}

// Log queues a server-side log entry.
func (l *Logger) Log(level, category, event string, data any, context map[string]any) {
	if !l.enabled.Load() {
		return
	}

	if context == nil {
		context = make(map[string]any)
	}
	context["sessionDuration"] = int(time.Since(l.sessionStartTime).Seconds())

	entry := LogEntry{
		Timestamp: time.Now().UTC().Format(time.RFC3339),
		Level:     level,
		Category:  "[SERVER] " + category,
		Event:     event,
		Data:      data,
		Context:   context,
	}

	l.bufferMu.Lock()
	l.serverBuffer = append(l.serverBuffer, entry)
	l.bufferMu.Unlock()
}

// writeErrorLine appends one line to the daily errors file.
func (l *Logger) writeErrorLine(category, event string, data any) {
	date := time.Now().Format(time.DateOnly)
	errorFile := filepath.Join(l.logsDir, "errors", fmt.Sprintf("errors_%s.log", date))

	f, err := os.OpenFile(errorFile, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()

	dataJSON, _ := json.Marshal(data)
	line := fmt.Sprintf("[%s] %s.%s: %s\n", time.Now().UTC().Format(time.RFC3339), category, event, string(dataJSON))
	f.WriteString(line)
}

func (l *Logger) Error(category, event string, data any, context map[string]any) {
	l.writeErrorLine("[SERVER] "+category, event, data)
	l.Log("ERROR", category, event, data, context)
}

func (l *Logger) Debug(category, event string, data any, context map[string]any) {
	l.Log("DEBUG", category, event, data, context)
}

type LogStats struct {
	TotalEntries uint64
	TotalBatches uint64
	BufferSize   int
}

func (l *Logger) GetStats() LogStats {
	l.bufferMu.Lock()
	defer l.bufferMu.Unlock()
	return LogStats{
		TotalEntries: l.totalEntries.Load(),
		TotalBatches: l.totalBatches.Load(),
		BufferSize:   len(l.serverBuffer) + len(l.clientBuffer),
	}
}
