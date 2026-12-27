//go:build android

package capture

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"sync/atomic"
)

// SyntheticTunInterface is the single "interface" reported on Android: the
// local VpnService tunnel whose packets are observed by the native zdtun
// tunnel and fed straight into the packet handler. The Capturer never sees packets;
// it exists so Manager.State() and the Settings → Network page can show the
// tunnel as the active capture source.
var SyntheticTunInterface = NetworkInterface{
	Name:        "tun0",
	Description: "VPN local (TUN)",
	Address:     "10.0.0.2",
	Device:      "tun0",
}

type Capturer struct {
	iface     NetworkInterface
	onPacket  PacketHandler
	ctx       context.Context
	cancel    context.CancelFunc
	closeOnce sync.Once

	bytesReceived atomic.Uint64

	recordMu          sync.Mutex
	recording         bool
	recordWriteErrors atomic.Uint64
}

// captureFactory is overridable in tests on desktop; on Android it always
// yields the stub capturer.
var captureFactory = openLiveCapture

func openLiveCapture(ctx context.Context, iface NetworkInterface) (*Capturer, error) {
	//nolint:gosec // G118: cancel is stored on Capturer and invoked by Close().
	cctx, cancel := context.WithCancel(ctx)
	return &Capturer{iface: iface, ctx: cctx, cancel: cancel}, nil
}

func (c *Capturer) OnPacket(h PacketHandler) { c.onPacket = h }

// Start blocks until Close (stub-mode: real packets arrive via the native tunnel).
func (c *Capturer) Start() error {
	<-c.ctx.Done()
	return c.ctx.Err()
}

func (c *Capturer) Close() {
	c.closeOnce.Do(func() {
		if c.cancel != nil {
			c.cancel()
		}
		c.StopRecording() //nolint:errcheck // file close error is non-actionable during shutdown
	})
}

func (c *Capturer) Iface() NetworkInterface { return c.iface }

func (c *Capturer) BytesReceived() uint64 { return c.bytesReceived.Load() }

func (c *Capturer) StartRecording(dir string) error {
	c.recordMu.Lock()
	defer c.recordMu.Unlock()

	if c.recording {
		return errors.New("recording already in progress")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("create recording dir: %w", err)
	}
	// The Android capture path records raw IP packets from the VPN TUN
	// (internal/appcore/aggregateRecorder), so no file is created here.
	c.recording = true
	return nil
}

func (c *Capturer) StopRecording() error {
	c.recordMu.Lock()
	defer c.recordMu.Unlock()
	c.recording = false
	return nil
}

func (c *Capturer) IsRecording() bool {
	c.recordMu.Lock()
	defer c.recordMu.Unlock()
	return c.recording
}

func EnumerateInterfaces() ([]NetworkInterface, error) {
	return []NetworkInterface{SyntheticTunInterface}, nil
}

func ResolveByIP(ip string) (PersistedInterface, error) {
	if ip == SyntheticTunInterface.Address {
		return PersistedInterface{Name: SyntheticTunInterface.Name, Description: SyntheticTunInterface.Description}, nil
	}
	return PersistedInterface{}, fmt.Errorf("no interface with IP %s", ip)
}
