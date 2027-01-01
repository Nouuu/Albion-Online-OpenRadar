package server

import (
	"strings"
	"sync"
	"sync/atomic"

	"github.com/nospy/albion-openradar/internal/photon"
)

type zoneTrail struct {
	mu          sync.Mutex
	messages    []any
	hasSeenZone atomic.Bool
}

func (t *zoneTrail) read() []any {
	t.mu.Lock()
	defer t.mu.Unlock()
	return append([]any{}, t.messages...)
}

func (t *zoneTrail) add(code string, message any) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.messages = append(t.messages, wsMessage{code, message})
}

func (t *zoneTrail) addMapOrWorldMap(request *photon.OperationRequest) {
	if !t.hasSeenZone.Load() {
		t.add("request", request)
	}
}

func (t *zoneTrail) enter(zone any, answer *photon.OperationResponse) {
	name, named := zone.(string)
	if !named {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if !strings.HasPrefix(name, "@") {
		t.messages = nil
	}
	t.messages = append(t.messages, wsMessage{"response", answer})
	t.hasSeenZone.Store(true)
}

func withOnly(resp *photon.OperationResponse, keys ...byte) *photon.OperationResponse {
	kept := &photon.OperationResponse{OperationCode: resp.OperationCode, Parameters: map[byte]any{}}
	for _, key := range keys {
		kept.Parameters[key] = resp.Parameters[key]
	}
	return kept
}
