package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	tea "charm.land/bubbletea/v2"

	"github.com/nospy/albion-openradar/internal/capture"
	"github.com/nospy/albion-openradar/internal/logger"
	"github.com/nospy/albion-openradar/internal/photon"
	"github.com/nospy/albion-openradar/internal/ui"
)

func TestResolvePersistedWithIPOverride(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "n1", Description: "Wi-Fi", Address: "192.168.1.1"},
		{Name: "n2", Description: "Eth", Address: "192.168.1.2"},
	}
	got := resolvePersisted(capture.Config{}, all, "192.168.1.2")
	if len(got) != 1 || got[0].Name != "n2" {
		t.Errorf("override match: got %+v", got)
	}
	got = resolvePersisted(capture.Config{}, all, "10.0.0.99")
	if got != nil {
		t.Errorf("override miss should return nil, got %+v", got)
	}
}

func TestResolvePersistedFromConfig(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "n1", Description: "Wi-Fi", Address: "192.168.1.1"},
		{Name: "n2", Description: "Eth", Address: "192.168.1.2"},
	}
	cfg := capture.Config{CaptureInterfaces: []capture.PersistedInterface{
		{Name: "n2"},
		{Name: "missing"},
	}}
	got := resolvePersisted(cfg, all, "")
	if len(got) != 1 || got[0].Name != "n2" {
		t.Errorf("got %+v, want one entry n2", got)
	}
}

func TestAutoPickDefaults(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "lo", Description: "Software Loopback", Address: "127.0.0.1"},
		{Name: "vbox", Description: "VirtualBox Host-Only", Address: "192.168.56.1"},
		{Name: "wifi", Description: "Wi-Fi", Address: "192.168.1.42"},
		{Name: "eth", Description: "Realtek PCIe GbE Family Controller", Address: "10.0.0.10"},
		{Name: "publicEth", Description: "Some Ethernet", Address: "8.8.8.8"},
		{Name: "exitlag", Description: "ExitLag LightWeight Filter", Address: "192.168.99.1"},
	}
	got := autoPickDefaults(all)
	if len(got) != 3 {
		t.Fatalf("len=%d, want 3 (eth, wifi, exitlag)", len(got))
	}
	names := []string{got[0].Name, got[1].Name, got[2].Name}
	want := []string{"eth", "wifi", "exitlag"}
	for i, w := range want {
		if names[i] != w {
			t.Errorf("position %d: got %q, want %q (full: %v)", i, names[i], w, names)
		}
	}
}

func TestAutoPickDefaultsExcludesNonRFC1918(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "publicEth", Description: "Some Ethernet", Address: "8.8.8.8"},
		{Name: "publicWifi", Description: "Wi-Fi", Address: "1.2.3.4"},
	}
	got := autoPickDefaults(all)
	if len(got) != 0 {
		t.Errorf("got %d, want 0 (no RFC1918)", len(got))
	}
}

func TestAutoPickDefaultsExcludesVirtualAndVPN(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "tun0", Description: "WireGuard", Address: "10.8.0.5"},
		{Name: "vbox", Description: "VirtualBox Host-Only", Address: "192.168.56.1"},
	}
	got := autoPickDefaults(all)
	if len(got) != 0 {
		t.Errorf("got %d, want 0 (vpn+virtual excluded)", len(got))
	}
}

func TestAutoPickDefaultsTicksTheHomeCardOfAMacRunner(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "en0", Address: "192.168.64.9"},
		{Name: "lo0", Address: "127.0.0.1"},
	}
	got := autoPickDefaults(all)
	if len(got) != 1 || got[0].Name != "en0" {
		t.Errorf("got %+v, want en0 only", got)
	}
}

func TestAutoPickDefaultsTicksASecondCardOfAMacSynthetic(t *testing.T) {
	all := []capture.NetworkInterface{{Name: "en1", Address: "192.168.1.50"}}
	got := autoPickDefaults(all)
	if len(got) != 1 {
		t.Errorf("got %+v, want en1", got)
	}
}

func TestAutoPickDefaultsSkipsTheOtherCardsOfAMacSynthetic(t *testing.T) {
	all := []capture.NetworkInterface{
		{Name: "utun4", Address: "10.8.0.5"},
		{Name: "awdl0", Address: "192.168.2.1"},
		{Name: "bridge0", Address: "192.168.3.1"},
	}
	got := autoPickDefaults(all)
	if len(got) != 0 {
		t.Errorf("got %+v, want none", got)
	}
}

func TestRunInterfaceKeepsRunningWhenTheDashboardCannotStart(t *testing.T) {
	waited := false

	restart := runInterface(
		func() (tea.Model, error) { return nil, errors.New("error making raw: The parameter is incorrect.") },
		func() { waited = true },
	)

	if !waited {
		t.Error("a dashboard that cannot start must leave the radar running until a signal, capture and the web server are unaffected")
	}
	if restart {
		t.Error("a failed dashboard must not request a restart")
	}
}

func TestRunInterfaceDoesNotWaitWhenTheDashboardExitsNormally(t *testing.T) {
	waited := false

	restart := runInterface(
		func() (tea.Model, error) { return ui.Dashboard{}, nil },
		func() { waited = true },
	)

	if waited {
		t.Error("a clean dashboard exit means the user asked to quit, no extra wait")
	}
	if restart {
		t.Error("a dashboard that did not ask for a restart must report false")
	}
}

func TestBootInterfacesAutoPickKeepsLoggingBlock(t *testing.T) {
	dir := t.TempDir()
	seed := capture.Config{Logging: capture.LoggingConfig{ServerLogsEnabled: true, PcapRecording: true}}
	if err := capture.WriteConfig(dir, seed); err != nil {
		t.Fatalf("seed WriteConfig: %v", err)
	}

	all := []capture.NetworkInterface{
		{Name: "eth", Description: "Realtek PCIe GbE Family Controller", Address: "10.0.0.10"},
	}

	got := bootInterfaces(dir, capture.Config{}, all, "")
	if len(got) != 1 || got[0].Name != "eth" {
		t.Fatalf("got %+v, want auto-picked eth", got)
	}

	cfg, err := capture.ReadConfig(dir)
	if err != nil {
		t.Fatalf("ReadConfig: %v", err)
	}
	if !cfg.Logging.ServerLogsEnabled || !cfg.Logging.PcapRecording {
		t.Errorf("logging block lost after auto-pick persist: %+v", cfg.Logging)
	}
	if len(cfg.CaptureInterfaces) != 1 || cfg.CaptureInterfaces[0].Name != "eth" {
		t.Errorf("auto-picked interface not persisted: %+v", cfg.CaptureInterfaces)
	}
}

func TestBootInterfacesIPMissLeavesConfigUnchanged(t *testing.T) {
	dir := t.TempDir()
	seed := capture.Config{
		CaptureInterfaces: []capture.PersistedInterface{{Name: "old", Description: "Old"}},
		Logging:           capture.LoggingConfig{ServerLogsEnabled: true},
	}
	if err := capture.WriteConfig(dir, seed); err != nil {
		t.Fatalf("seed WriteConfig: %v", err)
	}
	path := filepath.Join(dir, "network.json")
	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("ReadFile before: %v", err)
	}
	infoBefore, err := os.Stat(path)
	if err != nil {
		t.Fatalf("Stat before: %v", err)
	}

	all := []capture.NetworkInterface{
		{Name: "eth", Description: "Realtek PCIe GbE Family Controller", Address: "10.0.0.10"},
	}

	got := bootInterfaces(dir, seed, all, "10.0.0.99")
	if len(got) != 1 || got[0].Name != "eth" {
		t.Fatalf("got %+v, want auto-picked eth for this run", got)
	}

	after, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("ReadFile after: %v", err)
	}
	if !bytes.Equal(before, after) {
		t.Errorf("network.json bytes changed on -ip miss")
	}
	infoAfter, err := os.Stat(path)
	if err != nil {
		t.Fatalf("Stat after: %v", err)
	}
	if !infoBefore.ModTime().Equal(infoAfter.ModTime()) {
		t.Errorf("network.json mtime changed on -ip miss")
	}
}

func TestMemoryStatsMB(t *testing.T) {
	heap, sys := memoryStatsMB()
	if heap <= 0 || sys <= 0 || sys < heap {
		t.Errorf("heap=%.2f sys=%.2f, want 0 < heap <= sys", heap, sys)
	}
}

func TestBootInterfacesIPMissWithNothingToPickWarns(t *testing.T) {
	var warns []string
	logger.SetLogCallback(func(level, _, msg string) {
		if level == "WARN" {
			warns = append(warns, msg)
		}
	})
	t.Cleanup(logger.ClearLogCallback)

	got := bootInterfaces(t.TempDir(), capture.Config{}, nil, "10.0.0.99")
	if len(got) != 0 {
		t.Fatalf("got %+v, want nothing", got)
	}
	if !slices.ContainsFunc(warns, func(m string) bool {
		return strings.Contains(m, "10.0.0.99") && !strings.Contains(m, "auto-select")
	}) {
		t.Errorf("no -ip miss warning without auto-select claim, got %v", warns)
	}
}

// synthetic: the first piece of a two-piece message, one message per seq
func firstFragment(seq uint32) []byte {
	const header, command, fragment = 12, 12, 20
	b := make([]byte, header+command+fragment+4)
	b[3] = 1 // one command
	b[header] = 8
	binary.BigEndian.PutUint32(b[header+4:], command+fragment+4)
	binary.BigEndian.PutUint32(b[header+command:], seq)
	binary.BigEndian.PutUint32(b[header+command+12:], 8)
	return b
}

// synthetic
func TestHandlePacket_FromTwoInterfacesAtOnce(t *testing.T) {
	const perInterface = 20000
	app := &App{photonParser: photon.NewPhotonParser(nil, nil, nil)}

	var wg sync.WaitGroup
	for iface := range 2 {
		wg.Go(func() {
			for i := range perInterface {
				app.handlePacket(firstFragment(uint32(2*i + iface)))
			}
		})
	}
	wg.Wait()

	if got := app.packetsProcessed.Load(); got != 2*perInterface {
		t.Errorf("packets processed = %d, want %d", got, 2*perInterface)
	}
}
