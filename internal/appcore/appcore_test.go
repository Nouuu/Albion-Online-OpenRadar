package appcore

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/nospy/albion-openradar/internal/capture"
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

func TestAppCoreServesHTTPAndCountsPackets(t *testing.T) {
	dir := t.TempDir()
	port := freePort(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	mgr := capture.NewManager(ctx)
	app, err := New(ctx, Config{
		AppDir:   dir,
		Port:     port,
		BindAddr: fmt.Sprintf("127.0.0.1:%d", port),
		Version:  "test",
	}, mgr, nil)
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if err := app.StartBackground(); err != nil {
		t.Fatalf("StartBackground: %v", err)
	}
	defer func() {
		cctx, ccancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer ccancel()
		app.Shutdown(cctx)
	}()

	url := fmt.Sprintf("http://127.0.0.1:%d/api/network/state", port)
	deadline := time.Now().Add(5 * time.Second)
	var resp *http.Response
	for time.Now().Before(deadline) {
		resp, err = http.Get(url) //nolint:gosec // test loopback
		if err == nil && resp.StatusCode == http.StatusOK {
			break
		}
		if resp != nil {
			resp.Body.Close()
		}
		time.Sleep(50 * time.Millisecond)
	}
	if resp == nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("state endpoint not serving: resp=%v err=%v", resp, err)
	}
	resp.Body.Close()

	// Garbage payload must be counted as a parse error, not processed.
	app.HandlePacket([]byte{0xff, 0xff, 0xff})
	if app.PacketsErrors() == 0 {
		t.Fatal("expected parse error counter to increment for garbage payload")
	}
	if !app.IsHTTPRunning() {
		t.Fatal("expected HTTP running after StartBackground")
	}
}
