package server

import (
	"strings"
	"sync"

	"github.com/nospy/albion-openradar/internal/photon"
)

type zoneTrail struct {
	mu           sync.Mutex
	messages     []any
	instanceZone *photon.OperationResponse
}

func (t *zoneTrail) read() []any {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.messages
}

func (t *zoneTrail) add(code string, message any) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.messages = append(t.messages, wsMessage{code, message})
}

func (t *zoneTrail) announce(change *photon.OperationResponse) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if change.Parameters[1] != nil {
		t.instanceZone = change
	}
}

func (t *zoneTrail) enter(join *photon.OperationResponse) {
	t.mu.Lock()
	defer t.mu.Unlock()
	zone, _ := join.Parameters[8].(string)
	if !strings.HasPrefix(zone, "@") {
		t.messages = nil
	}
	if t.instanceZone != nil && t.instanceZone.Parameters[0] == zone {
		t.messages = append(t.messages, wsMessage{"response", t.instanceZone})
	}
	t.messages = append(t.messages, wsMessage{"response", join})
}
