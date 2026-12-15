package mobilecore

import (
	"fmt"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"
)

func freePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

// The TUN itself now lives in the native zdtun library (started/stopped by
// TunService in Java); the Go core only receives packets and mirrors the
// tunnel's running state for the status JSON.
func TestCoreStartStatusAndPacketShims(t *testing.T) {
	dir := t.TempDir()
	port := freePort(t)
	core, err := newCoreWithPort(dir, port)
	if err != nil {
		t.Fatalf("newCoreWithPort: %v", err)
	}
	if err := core.Start(); err != nil {
		t.Fatalf("Start: %v", err)
	}
	defer core.Stop()

	// HTTP server comes up bound to loopback.
	url := fmt.Sprintf("http://127.0.0.1:%d/api/network/state", port)
	deadline := time.Now().Add(5 * time.Second)
	ok := false
	for time.Now().Before(deadline) {
		resp, err := http.Get(url) //nolint:gosec // test loopback
		if err == nil {
			resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				ok = true
				break
			}
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !ok {
		t.Fatal("http state endpoint never became ready")
	}

	status := core.Status()
	if !strings.Contains(status, `"httpRunning":true`) {
		t.Fatalf("status missing httpRunning:true -> %s", status)
	}
	if !strings.Contains(status, `"tunRunning":false`) {
		t.Fatalf("status missing tunRunning:false -> %s", status)
	}

	// TunService mirrors native tunnel state via SetTunRunning.
	core.SetTunRunning(true)
	if !core.TunRunning() {
		t.Fatal("TunRunning = false after SetTunRunning(true)")
	}
	if !strings.Contains(core.Status(), `"tunRunning":true`) {
		t.Fatalf("status missing tunRunning:true -> %s", core.Status())
	}
	core.SetTunRunning(false)
	if core.TunRunning() {
		t.Fatal("TunRunning still true after SetTunRunning(false)")
	}

	// Packet shims used by the native tunnel callback: a garbage payload is
	// counted as a parse error; a raw packet is accepted (recording off).
	core.HandlePacket([]byte{0xff, 0xff, 0xff})
	if !strings.Contains(core.Status(), `"packetsErrors":`) || strings.Contains(core.Status(), `"packetsErrors":0}`) {
		t.Fatalf("garbage payload not counted as parse error -> %s", core.Status())
	}
	core.HandleRawPacket([]byte{0x45, 0x00})
	if core.IsRecording() {
		t.Fatal("recording unexpectedly enabled")
	}
}
