// Package mobilecore is the gomobile entry point for the Android build.
//
// gomobile bind generates a Java class `mobilecore.Mobilecore` from this
// package. The Android shell owns the VpnService TUN fd and hands it to the
// native zdtun tunnel (libopenradar_tun.so, see TunNative/TunService); the
// tunnel forwards traffic itself and reports Albion UDP payloads back here
// via Core.HandlePacket (and raw packets via HandleRawPacket when recording).
package mobilecore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/nospy/albion-openradar/internal/appcore"
	"github.com/nospy/albion-openradar/internal/capture"
	"github.com/nospy/albion-openradar/internal/logger"
)

// Version and BuildTime are injected at APK build time via
// gomobile bind -ldflags "-X github.com/nospy/albion-openradar/mobilecore.Version=...".
var (
	Version          = "dev"
	BuildTime        = "unknown"
	RelayDefaultAddr = ""
)

const (
	defaultPort       = 5001
	stopTimeoutSecond = 5
)

// Core is the gomobile-facing handle. All methods are safe to call from
// Android UI/service threads.
type Core struct {
	app    *appcore.App
	cancel context.CancelFunc

	mu         sync.Mutex
	started    bool
	port       int
	tunRunning atomic.Bool
}

// NewCore creates the radar core rooted at appDir (Android: filesDir).
// The HTTP server binds 127.0.0.1:5001 (WebView-only; never LAN-exposed).
func NewCore(appDir string) (*Core, error) {
	return newCoreWithPort(appDir, defaultPort)
}

func newCoreWithPort(appDir string, port int) (*Core, error) {
	if appDir == "" {
		return nil, errors.New("mobilecore: appDir is required")
	}
	ctx, cancel := context.WithCancel(context.Background())

	allIfaces, _ := capture.EnumerateInterfaces()
	manager := capture.NewManager(ctx)

	persisted, _ := capture.ReadConfig(appDir)

	app, err := appcore.New(ctx, appcore.Config{
		AppDir:            appDir,
		Port:              port,
		BindAddr:          fmt.Sprintf("127.0.0.1:%d", port),
		Version:           Version,
		BuildTime:         BuildTime,
		ServerLogsEnabled: persisted.Logging.ServerLogsEnabled,
		CaptureDir:        filepath.Join(appDir, "logs", "captures"),
		MobilePCAPAddr:    RelayDefaultAddr,
	}, manager, allIfaces)
	if err != nil {
		cancel()
		manager.Close(context.Background())
		return nil, err
	}

	// On Android the only interface is the synthetic TUN entry; selecting
	// it puts it into Manager state for the Settings → Network page.
	var target []capture.NetworkInterface
	for _, iface := range allIfaces {
		if iface.Name == capture.SyntheticTunInterfaceName {
			target = append(target, iface)
		}
	}
	if err := manager.Reconfigure(target); err != nil {
		logger.PrintWarn("NET", "android capture setup: %v", err)
	}

	if persisted.Logging.PcapRecording {
		if err := app.Recorder().StartRecording(app.CaptureDir()); err != nil {
			logger.PrintWarn("PKT", "pcap recording could not start: %v", err)
		}
	}

	return &Core{app: app, cancel: cancel, port: port}, nil
}

// Start starts the HTTP/WebSocket server on background goroutines.
func (c *Core) Start() error {
	c.mu.Lock()
	if c.started {
		c.mu.Unlock()
		return errors.New("mobilecore: already started")
	}
	c.started = true
	c.mu.Unlock()
	return c.app.StartBackground()
}

// Stop shuts the core down (HTTP, capture). The native tunnel is stopped
// separately by TunService before this is called.
func (c *Core) Stop() {
	ctx, cancel := context.WithTimeout(context.Background(), stopTimeoutSecond*time.Second)
	defer cancel()
	c.app.Shutdown(ctx)
	c.cancel()
}

// SetTunRunning records whether the native zdtun tunnel is active. The
// tunnel state lives in libopenradar_tun.so; TunService mirrors it here so
// Status()/TunRunning() can report it to the UI. Called from Java only.
func (c *Core) SetTunRunning(running bool) { c.tunRunning.Store(running) }

// TunRunning reports whether the native tunnel is believed to be active
// (see SetTunRunning).
func (c *Core) TunRunning() bool { return c.tunRunning.Load() }

// IsRecording reports whether pcap recording is enabled (used by TunService
// to arm the tunnel's raw-packet callback).
func (c *Core) IsRecording() bool { return c.app.IsRecording() }

// HandlePacket feeds one Albion UDP payload directly into the Photon parser
// (called by the native tunnel via TunService).
func (c *Core) HandlePacket(data []byte) { c.app.HandlePacket(data) }

// HandleRawPacket records one raw IP packet from the TUN device (called by
// the native tunnel via TunService; no-op unless recording is enabled).
func (c *Core) HandleRawPacket(data []byte) { c.app.HandleRawPacket(data) }

// Status returns a JSON snapshot polling-friendly for the Android shell:
// {"version":..., "httpRunning":bool, "tunRunning":bool,
// "packetsProcessed":N, "packetsErrors":N, "packetsEncrypted":N}
func (c *Core) Status() string {
	st := struct {
		Version          string `json:"version"`
		Port             int    `json:"port"`
		HTTPRunning      bool   `json:"httpRunning"`
		TunRunning       bool   `json:"tunRunning"`
		PacketsProcessed uint64 `json:"packetsProcessed"`
		PacketsErrors    uint64 `json:"packetsErrors"`
		PacketsEncrypted uint64 `json:"packetsEncrypted"`
	}{
		Version:          c.app.Version(),
		Port:             c.port,
		HTTPRunning:      c.app.IsHTTPRunning(),
		TunRunning:       c.TunRunning(),
		PacketsProcessed: c.app.PacketsProcessed(),
		PacketsErrors:    c.app.PacketsErrors(),
		PacketsEncrypted: c.app.PacketsEncrypted(),
	}
	data, err := json.Marshal(st)
	if err != nil {
		return fmt.Sprintf("{\"error\":%q}", err.Error())
	}
	return string(data)
}
