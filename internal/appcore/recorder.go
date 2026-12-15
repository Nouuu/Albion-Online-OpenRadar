package appcore

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/gopacket"
	"github.com/google/gopacket/layers"
	"github.com/google/gopacket/pcapgo"

	"github.com/nospy/albion-openradar/internal/capture"
	"github.com/nospy/albion-openradar/internal/logger"
)

// aggregateRecorder implements server.Recorder for the HTTP settings API.
// Desktop pcap recording stays in the libpcap capturers (Manager); the TUN
// recorder additionally captures raw IP packets reported by the native
// Android tunnel (LinkTypeRaw) while it is running. The two never write at once in
// practice (a build uses one packet source), but both are driven by the
// same Start/Stop calls so behaviour is uniform.
type aggregateRecorder struct {
	mgr *capture.Manager

	mu      sync.Mutex
	enabled bool
	dir     string
	file    *os.File
	writer  *pcapgo.Writer
	errs    atomic.Uint64
}

func newAggregateRecorder(mgr *capture.Manager) *aggregateRecorder {
	return &aggregateRecorder{mgr: mgr}
}

// StartRecording enables recording via the capture Manager and arms the TUN
// recorder (its file is created lazily on the first TUN packet). If the
// Manager fails (desktop capturers), the TUN side stays off — matching the
// previous all-or-nothing desktop behaviour.
func (r *aggregateRecorder) StartRecording(dir string) error {
	if r.mgr != nil {
		if err := r.mgr.StartRecording(dir); err != nil {
			return err
		}
	}
	r.mu.Lock()
	r.enabled = true
	r.dir = dir
	r.mu.Unlock()
	return nil
}

func (r *aggregateRecorder) StopRecording() error {
	r.mu.Lock()
	r.enabled = false
	var err error
	if r.file != nil {
		err = r.file.Close()
		r.file = nil
		r.writer = nil
	}
	r.mu.Unlock()
	if r.mgr != nil {
		if mErr := r.mgr.StopRecording(); mErr != nil && err == nil {
			err = mErr
		}
	}
	return err
}

func (r *aggregateRecorder) IsRecording() bool {
	r.mu.Lock()
	enabled := r.enabled
	r.mu.Unlock()
	if enabled {
		return true
	}
	return r.mgr != nil && r.mgr.IsRecording()
}

// recordRaw writes one raw IP packet from the TUN device to the recording
// file, creating it on first use. Called from the native tunnel's read loop
// (via TunService); the packet slice is only valid for the call duration.
func (r *aggregateRecorder) recordRaw(packet []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.enabled {
		return
	}
	if r.writer == nil {
		if err := os.MkdirAll(r.dir, 0o755); err != nil {
			r.noteErr(err)
			return
		}
		ts := time.Now().Format("2006-01-02T15-04-05")
		path := filepath.Join(r.dir, fmt.Sprintf("capture_%s_tun.pcap", ts))
		f, err := os.Create(path)
		if err != nil {
			r.noteErr(err)
			return
		}
		w := pcapgo.NewWriter(f)
		if err := w.WriteFileHeader(capture.SnapLen, layers.LinkTypeRaw); err != nil {
			f.Close()
			r.noteErr(err)
			return
		}
		r.file = f
		r.writer = w
		logger.PrintSuccess("PKT", "Tunnel pcap recording to %s", path)
	}
	info := gopacket.CaptureInfo{
		Timestamp:     time.Now(),
		CaptureLength: len(packet),
		Length:        len(packet),
	}
	if err := r.writer.WritePacket(info, packet); err != nil {
		r.noteErr(err)
		if r.file != nil {
			_ = r.file.Close()
			r.file = nil
			r.writer = nil
		}
	}
}

func (r *aggregateRecorder) noteErr(err error) {
	n := r.errs.Add(1)
	if n%100 == 1 {
		logger.PrintWarn("PKT", "tun pcap recorder: %v", err)
	}
}
