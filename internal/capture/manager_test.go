//go:build !android

package capture

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/gopacket"
	"github.com/google/gopacket/layers"
	"github.com/google/gopacket/pcapgo"
)

func filepathGlob(t *testing.T, dir, pattern string) ([]string, error) {
	t.Helper()
	return filepath.Glob(filepath.Join(dir, pattern))
}

func assertSinglePayload(t *testing.T, path string, want []byte) {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatalf("open %s: %v", path, err)
	}
	defer f.Close()

	reader, err := pcapgo.NewReader(f)
	if err != nil {
		t.Fatalf("pcapgo.NewReader on %s: %v", path, err)
	}

	src := gopacket.NewPacketSource(reader, reader.LinkType())
	got := 0
	for pkt := range src.Packets() {
		got++
		udp, ok := pkt.Layer(layers.LayerTypeUDP).(*layers.UDP)
		if !ok {
			t.Errorf("%s: packet %d has no UDP layer", path, got)
			continue
		}
		if !bytes.Equal(udp.Payload, want) {
			t.Errorf("%s: payload = %q, want %q", path, udp.Payload, want)
		}
	}
	if got != 1 {
		t.Errorf("%s recorded %d packets, want 1", path, got)
	}
}

func newStubCapturer(ctx context.Context, iface NetworkInterface) *Capturer {
	ctx, cancel := context.WithCancel(ctx)
	return &Capturer{
		iface:  iface,
		ctx:    ctx,
		cancel: cancel,
	}
}

func withStubFactory(t *testing.T, opens map[string]error) func() {
	t.Helper()
	prev := captureFactory
	captureFactory = func(ctx context.Context, iface NetworkInterface) (*Capturer, error) {
		if err, ok := opens[iface.Name]; ok && err != nil {
			return nil, err
		}
		return newStubCapturer(ctx, iface), nil
	}
	return func() { captureFactory = prev }
}

func TestManagerReconfigureAddsRemoves(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})

	if err := m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}, {Name: "b", Device: "b"}}); err != nil {
		t.Fatalf("Reconfigure add: %v", err)
	}
	state := m.State()
	if len(state.Active) != 2 {
		t.Fatalf("got %d active, want 2", len(state.Active))
	}

	if err := m.Reconfigure([]NetworkInterface{{Name: "b", Device: "b"}, {Name: "c", Device: "c"}}); err != nil {
		t.Fatalf("Reconfigure swap: %v", err)
	}
	state = m.State()
	names := make(map[string]bool)
	for _, i := range state.Active {
		names[i.Name] = true
	}
	if !names["b"] || !names["c"] || names["a"] {
		t.Errorf("after swap want {b,c}, got %+v", state.Active)
	}

	if err := m.Reconfigure(nil); err != nil {
		t.Fatalf("Reconfigure empty: %v", err)
	}
	state = m.State()
	if len(state.Active) != 0 {
		t.Errorf("after empty want 0 active, got %d", len(state.Active))
	}
	if state.Status != StatusAwaiting {
		t.Errorf("status %q, want %q", state.Status, StatusAwaiting)
	}

	m.Close(t.Context())
}

func TestManagerOpenFailureIsolatesOthers(t *testing.T) {
	defer withStubFactory(t, map[string]error{"bad": errors.New("boom")})()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	err := m.Reconfigure([]NetworkInterface{
		{Name: "good", Device: "good"},
		{Name: "bad", Device: "bad"},
	})
	if err == nil {
		t.Fatal("expected partial-failure error")
	}
	state := m.State()
	if len(state.Active) != 1 || state.Active[0].Name != "good" {
		t.Errorf("after partial failure want {good}, got %+v", state.Active)
	}
	if len(state.LastErrors) == 0 || state.LastErrors["bad"] == "" {
		t.Errorf("expected lastErrors[bad], got %+v", state.LastErrors)
	}

	m.Close(t.Context())
}

func TestManagerCloseTwiceSafe(t *testing.T) {
	defer withStubFactory(t, nil)()
	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	_ = m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}})
	m.Close(t.Context())
	m.Close(t.Context())
}

func TestManagerBytesReceivedAggregates(t *testing.T) {
	defer withStubFactory(t, nil)()
	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}, {Name: "b", Device: "b"}}); err != nil {
		t.Fatal(err)
	}
	if got := m.BytesReceived(); got != 0 {
		t.Errorf("got %d, want 0", got)
	}
	m.Close(t.Context())
}

func TestManagerNoGoroutineLeak(t *testing.T) {
	defer withStubFactory(t, nil)()

	var workerStarted, workerExited atomic.Int32
	prev := managerStartWorker
	managerStartWorker = func(c *Capturer, wg *sync.WaitGroup, _ func(string, error)) {
		workerStarted.Add(1)
		wg.Go(func() {
			defer workerExited.Add(1)
			<-c.ctx.Done()
		})
	}
	defer func() { managerStartWorker = prev }()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	_ = m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}, {Name: "b", Device: "b"}})

	closeCtx, cancel := context.WithTimeout(t.Context(), 1*time.Second)
	defer cancel()
	m.Close(closeCtx)

	if got, want := workerStarted.Load(), int32(2); got != want {
		t.Errorf("workerStarted=%d, want %d", got, want)
	}
	if got, want := workerExited.Load(), int32(2); got != want {
		t.Errorf("workerExited=%d, want %d (goroutine leak)", got, want)
	}
}

func TestManager_StartRecording_PropagatesToActive(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}}); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}

	dir := t.TempDir()
	if err := m.StartRecording(dir); err != nil {
		t.Fatalf("StartRecording: %v", err)
	}

	m.mu.Lock()
	mc := m.active["a"]
	m.mu.Unlock()
	if mc == nil {
		t.Fatal("active capturer 'a' not found")
	}
	if !mc.cap.IsRecording() {
		t.Error("capturer 'a' is not recording after Manager.StartRecording")
	}

	m.Close(t.Context())
}

func TestManager_StartRecording_AppliesToFutureCapturers(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})

	dir := t.TempDir()
	if err := m.StartRecording(dir); err != nil {
		t.Fatalf("StartRecording before Reconfigure: %v", err)
	}

	if err := m.Reconfigure([]NetworkInterface{{Name: "b", Device: "b"}}); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}

	m.mu.Lock()
	mc := m.active["b"]
	m.mu.Unlock()
	if mc == nil {
		t.Fatal("active capturer 'b' not found")
	}
	if !mc.cap.IsRecording() {
		t.Error("capturer 'b' added after StartRecording is not recording")
	}

	m.Close(t.Context())
}

// TestManager_StartRecording_MultiInterface_PerCapturerFiles confirms that
// when multiple interfaces are selected, each Capturer writes to its own
// pcap file with the sanitized interface name in the filename, and that
// packets fed to one Capturer never appear in another's file.
//
// synthetic: stub Capturers (nil handle) plus in-process UDP packets.
func TestManager_StartRecording_MultiInterface_PerCapturerFiles(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{
		{Name: "alpha", Device: "alpha"},
		{Name: "beta", Device: "beta"},
	}); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}

	dir := t.TempDir()
	if err := m.StartRecording(dir); err != nil {
		t.Fatalf("StartRecording: %v", err)
	}

	m.mu.Lock()
	alpha := m.active["alpha"].cap
	beta := m.active["beta"].cap
	m.mu.Unlock()

	alphaPayload := []byte("from-alpha")
	betaPayload := []byte("from-beta")
	alpha.processPacket(buildUDPPacket(t, alphaPayload))
	beta.processPacket(buildUDPPacket(t, betaPayload))

	if err := m.StopRecording(); err != nil {
		t.Fatalf("StopRecording: %v", err)
	}

	alphaMatches, _ := filepathGlob(t, dir, "capture_*_alpha.pcap")
	betaMatches, _ := filepathGlob(t, dir, "capture_*_beta.pcap")

	if len(alphaMatches) != 1 {
		t.Fatalf("want 1 alpha capture file, got %d: %v", len(alphaMatches), alphaMatches)
	}
	if len(betaMatches) != 1 {
		t.Fatalf("want 1 beta capture file, got %d: %v", len(betaMatches), betaMatches)
	}

	assertSinglePayload(t, alphaMatches[0], alphaPayload)
	assertSinglePayload(t, betaMatches[0], betaPayload)

	m.Close(t.Context())
}

func TestManager_StopRecording_StopsAllActive(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{
		{Name: "c", Device: "c"},
		{Name: "d", Device: "d"},
	}); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}

	dir := t.TempDir()
	if err := m.StartRecording(dir); err != nil {
		t.Fatalf("StartRecording: %v", err)
	}

	if err := m.StopRecording(); err != nil {
		t.Fatalf("StopRecording: %v", err)
	}

	m.mu.Lock()
	caps := make([]*Capturer, 0, len(m.active))
	for _, mc := range m.active {
		caps = append(caps, mc.cap)
	}
	m.mu.Unlock()

	for _, c := range caps {
		if c.IsRecording() {
			t.Errorf("capturer %s is still recording after StopRecording", c.iface.Name)
		}
	}

	if m.IsRecording() {
		t.Error("Manager.IsRecording() still true after StopRecording")
	}

	m.Close(t.Context())
}

func TestStartWorkerIgnoresContextCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	c := newStubCapturer(ctx, NetworkInterface{Name: "stub"})
	var wg sync.WaitGroup
	var reported atomic.Int32
	startWorker(c, &wg, func(string, error) { reported.Add(1) })
	cancel()
	wg.Wait()
	if n := reported.Load(); n != 0 {
		t.Errorf("onError called %d times for context.Canceled, want 0", n)
	}
}

func recordingCapturers(m *Manager) []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	var names []string
	for name, mc := range m.active {
		if mc.cap.IsRecording() {
			names = append(names, name)
		}
	}
	return names
}

func TestManager_StartRecording_TwiceReturnsNil(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}}); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}
	dir := t.TempDir()
	if err := m.StartRecording(dir); err != nil {
		t.Fatalf("first StartRecording: %v", err)
	}
	if err := m.StartRecording(dir); err != nil {
		t.Errorf("second StartRecording = %v, want nil", err)
	}
	if !m.IsRecording() {
		t.Error("IsRecording false after StartRecording")
	}
	m.Close(t.Context())
}

func TestManager_StartRecording_PartialFailureRecordsNothing(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{
		{Name: "ok1", Device: "ok1"},
		{Name: "broken", Device: "broken"},
		{Name: "ok2", Device: "ok2"},
	}); err != nil {
		t.Fatalf("Reconfigure: %v", err)
	}
	m.mu.Lock()
	broken := m.active["broken"].cap
	m.mu.Unlock()
	if err := broken.StartRecording(t.TempDir()); err != nil {
		t.Fatalf("pre-arm broken: %v", err)
	}

	err := m.StartRecording(t.TempDir())
	if err == nil {
		t.Fatal("StartRecording = nil, want error")
	}
	if !strings.Contains(err.Error(), "broken") {
		t.Errorf("error %q does not name the failing interface", err)
	}
	if m.IsRecording() {
		t.Error("IsRecording true after partial failure")
	}
	if got := recordingCapturers(m); len(got) != 0 {
		t.Errorf("capturers still recording after partial failure: %v", got)
	}
	m.Close(t.Context())
}

func TestManager_Reconfigure_RecordingFailureResetsState(t *testing.T) {
	armedDir := t.TempDir()
	prev := captureFactory
	captureFactory = func(ctx context.Context, iface NetworkInterface) (*Capturer, error) {
		c := newStubCapturer(ctx, iface)
		if iface.Name == "late" {
			if err := c.StartRecording(armedDir); err != nil {
				return nil, err
			}
		}
		return c, nil
	}
	t.Cleanup(func() { captureFactory = prev })

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	if err := m.Reconfigure([]NetworkInterface{{Name: "early", Device: "early"}}); err != nil {
		t.Fatalf("Reconfigure early: %v", err)
	}
	if err := m.StartRecording(t.TempDir()); err != nil {
		t.Fatalf("StartRecording: %v", err)
	}

	err := m.Reconfigure([]NetworkInterface{{Name: "early", Device: "early"}, {Name: "late", Device: "late"}})
	if err == nil {
		t.Fatal("Reconfigure = nil, want recording error")
	}
	if !strings.Contains(err.Error(), "late") {
		t.Errorf("error %q does not name the failing interface", err)
	}
	if m.IsRecording() {
		t.Error("IsRecording true after recording failure in Reconfigure")
	}
	if got := recordingCapturers(m); len(got) != 0 {
		t.Errorf("capturers still recording: %v", got)
	}
	if e, ok := m.State().LastErrors["late"]; ok {
		t.Errorf("lastErrors[late] = %q, want no entry for a capturing interface", e)
	}
	m.Close(t.Context())
}

func TestManager_Reconfigure_AfterCloseReturnsErrClosed(t *testing.T) {
	defer withStubFactory(t, nil)()

	m := NewManager(t.Context())
	m.OnPacket(func([]byte) {})
	m.Close(t.Context())
	if err := m.Reconfigure([]NetworkInterface{{Name: "a", Device: "a"}}); !errors.Is(err, ErrClosed) {
		t.Errorf("Reconfigure after Close = %v, want ErrClosed", err)
	}
}
