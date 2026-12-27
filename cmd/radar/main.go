package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/signal"
	"runtime/metrics"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	tea "charm.land/bubbletea/v2"

	assets "github.com/nospy/albion-openradar"
	"github.com/nospy/albion-openradar/internal/capture"
	"github.com/nospy/albion-openradar/internal/logger"
	"github.com/nospy/albion-openradar/internal/photon"
	"github.com/nospy/albion-openradar/internal/server"
	"github.com/nospy/albion-openradar/internal/ui"
)

// Version info (injected at build time via ldflags)
// Default values are used when running with 'go run' without ldflags
var (
	Version          = "dev"
	BuildTime        = "unknown"
	RelayDefaultAddr = "" // set via -X ldflags (e.g. make build-linux RELAY=on -> :5057)
)

const (
	serverPort      = 5001
	shutdownTimeout = 10 * time.Second
	pcapCaptureDir  = "./logs/captures"
)

type App struct {
	ctx            context.Context
	cancel         context.CancelFunc
	wg             sync.WaitGroup
	logger         *logger.Logger
	httpServer     *server.HTTPServer
	wsHandler      *server.WebSocketHandler
	captureManager *capture.Manager
	photonParser   *photon.PhotonParser
	packetMu       sync.Mutex // each capture interface calls handlePacket from its own goroutine
	program        *tea.Program

	// Packet statistics (atomic for thread safety)
	packetsProcessed atomic.Uint64
	packetsErrors    atomic.Uint64
	packetsEncrypted atomic.Uint64

	// Server status (atomic for thread safety)
	httpRunning atomic.Bool

	// mobilePcapAddr, when non-empty, starts a PCAP-over-TCP receiver for
	// Android PCAPdroid-style feeds (relay mode). Resolved at runtime:
	// CLI flag --mobile-pcap takes precedence over build-time RelayDefaultAddr.
	mobilePcapAddr string
}

func main() {
	cfg := parseFlags()
	if cfg.showVersion {
		fmt.Printf("OpenRadar v%s (built: %s)\n", Version, BuildTime)
		return
	}

	printBanner()

	for {
		shouldRestart := runApp(cfg)
		if !shouldRestart {
			break
		}
		fmt.Println("Restarting...")
	}
}

func runApp(cfg Config) bool {
	appDir, err := os.Getwd()
	if err != nil {
		exitWithError("Failed to get working directory", err)
	}

	ctx, cancel := context.WithCancel(context.Background())

	allIfaces, err := capture.EnumerateInterfaces()
	if err != nil {
		cancel()
		exitWithError("Failed to enumerate interfaces", err)
	}

	if _, mErr := capture.MigrateIPTxt(appDir, capture.ResolveByIP); mErr != nil {
		logger.PrintWarn("NET", "ip.txt migration failed: %v", mErr)
	}

	cfgPersisted, _ := capture.ReadConfig(appDir)
	target := bootInterfaces(appDir, cfgPersisted, allIfaces, cfg.ipAddr)

	manager := capture.NewManager(ctx)

	app, err := newApp(appDir, cfg, ctx, cancel, manager, allIfaces, cfgPersisted.Logging.ServerLogsEnabled)
	if err != nil {
		cancel()
		manager.Close(context.Background())
		exitWithError("Failed to create app", err)
	}

	if err := manager.Reconfigure(target); err != nil {
		logger.PrintWarn("NET", "Some interfaces failed to open: %v", err)
	}

	if cfgPersisted.Logging.PcapRecording {
		if err := manager.StartRecording(pcapCaptureDir); err != nil {
			logger.PrintWarn("PKT", "pcap recording could not start: %v", err)
			if pErr := capture.MutateConfig(appDir, func(cfg *capture.Config) {
				cfg.Logging.PcapRecording = false
			}); pErr != nil {
				logger.PrintWarn("PKT", "pcapRecording could not be reset in network.json: %v", pErr)
			}
		}
	}

	dashboard := ui.NewDashboard(Version, serverPort, cfg.devMode, capture.LANAddresses(), nil)
	app.program = tea.NewProgram(dashboard)

	app.startCaptureStatePoll()

	// Set up log callback to send logs to dashboard
	logger.SetLogCallback(func(level, tag, message string) {
		app.program.Send(ui.LogMsg{
			Level:   level,
			Tag:     tag,
			Message: message,
		})
	})

	// Start servers in background (will also print session info)
	go app.startServers()

	// Start stats updater
	go app.updateStats()

	// Run dashboard (blocking)
	restartRequested := runInterface(app.program.Run, waitForInterrupt)

	// Cleanup
	logger.ClearLogCallback()
	app.shutdown()

	return restartRequested
}

func runInterface(runDashboard func() (tea.Model, error), waitForSignal func()) bool {
	model, err := runDashboard()
	if err != nil {
		logger.ClearLogCallback()
		logger.PrintWarn("APP", "Console dashboard unavailable: %v", err)
		logger.PrintInfo("APP", "Radar still running, press Ctrl+C to stop")
		waitForSignal()
		return false
	}

	if d, ok := model.(ui.Dashboard); ok {
		return d.RestartRequested()
	}
	return false
}

func waitForInterrupt() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
}

// Config holds command-line configuration
type Config struct {
	devMode        bool
	showVersion    bool
	ipAddr         string
	mobilePcapAddr string
}

func parseFlags() Config {
	cfg := Config{}
	flag.BoolVar(&cfg.devMode, "dev", false, "Run in development mode (read files from disk)")
	flag.BoolVar(&cfg.showVersion, "version", false, "Show version information")
	flag.StringVar(&cfg.ipAddr, "ip", "", "Capture on the interface holding this IP, this run only (network.json is not written)")
	flag.StringVar(&cfg.mobilePcapAddr, "mobile-pcap", "", "PCAP-over-TCP listen address for Android relay (e.g. :5057). Overrides build-time RelayDefaultAddr.")
	flag.Parse()
	return cfg
}

func printBanner() {
	fmt.Printf("OpenRadar v%s\n", Version)
	fmt.Println("====================")
}

func exitWithError(msg string, err error) {
	fmt.Printf("%s: %v\n", msg, err)
	os.Exit(1)
}

func newApp(
	appDir string,
	cfg Config,
	ctx context.Context,
	cancel context.CancelFunc,
	manager *capture.Manager,
	allIfaces []capture.NetworkInterface,
	serverLogsEnabled bool,
) (*App, error) {
	log := logger.New("./logs", serverLogsEnabled)
	wsHandler := server.NewWebSocketHandler(log)

	files := fs.FS(assets.Files)
	if cfg.devMode {
		logger.PrintInfo("MODE", "Development mode: reading files from disk")
		files = os.DirFS(appDir)
	} else {
		logger.PrintInfo("MODE", "Production mode: using embedded assets")
	}
	httpServer, err := server.NewHTTPServer(&server.HTTPServerConfig{
		Port:       serverPort,
		Files:      files,
		DevMode:    cfg.devMode,
		Version:    Version,
		BuildTime:  BuildTime,
		AppDir:     appDir,
		CaptureDir: pcapCaptureDir,
		Interfaces: allIfaces,
		Manager:    manager,
		Recorder:   manager,
		WebSocket:  wsHandler,
		Logger:     log,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to create HTTP server: %w", err)
	}

	app := &App{
		ctx:            ctx,
		cancel:         cancel,
		logger:         log,
		wsHandler:      wsHandler,
		httpServer:     httpServer,
		captureManager: manager,
		mobilePcapAddr: cfg.mobilePcapAddr,
	}
	app.photonParser = photon.NewPhotonParser(
		app.onPhotonEvent,
		app.onPhotonRequest,
		app.onPhotonResponse,
	)
	app.photonParser.OnEncrypted = app.onPhotonEncrypted
	app.photonParser.OnParseError = app.onPhotonParseError

	app.captureManager.OnPacket(app.handlePacket)

	return app, nil
}

func (app *App) startServers() {
	app.logger.PrintSessionInfo()
	logger.PrintInfo("APP", "Starting servers...")

	if err := app.httpServer.Listen(); err != nil {
		logger.PrintError("HTTP", "Error: %v", err)
	} else {
		app.wg.Go(app.serve)
		printAddresses()
	}

	// Relay mode: PCAP-over-TCP receiver for Android PCAPdroid-style feeds.
	// CLI flag --mobile-pcap takes precedence over build-time RelayDefaultAddr.
	relayAddr := app.mobilePcapAddr
	if relayAddr == "" {
		relayAddr = RelayDefaultAddr
	}
	if relayAddr != "" {
		listener, err := net.Listen("tcp", relayAddr)
		if err != nil {
			logger.PrintWarn("NET", "Android PCAP receiver unavailable on %s: %v", relayAddr, err)
		} else {
			logger.PrintSuccess("NET", "Android PCAP receiver: %s (TCP)", listener.Addr())
			app.wg.Go(func() {
				if err := capture.ServePCAP(app.ctx, listener, app.handlePacket, func(err error) {
					logger.PrintWarn("PKT", "%v", err)
				}); err != nil && app.ctx.Err() == nil {
					logger.PrintError("PKT", "Android PCAP receiver stopped: %v", err)
				}
			})
		}
	}

	logger.PrintInfo("PKT", "Listening for Albion packets on UDP port 5056...")
	for _, s := range app.captureManager.State().Active {
		logger.PrintInfo("NET", "Capturing on %s [%s]", s.Description, s.Address)
	}
}

func (app *App) serve() {
	app.httpRunning.Store(true)
	defer app.httpRunning.Store(false)
	if err := app.httpServer.Serve(); !errors.Is(err, http.ErrServerClosed) && app.ctx.Err() == nil {
		logger.PrintError("HTTP", "Error: %v", err)
	}
}

func printAddresses() {
	lan := capture.LANAddresses()
	logger.PrintSuccess("HTTP", "Server: http://localhost:%d", serverPort)
	for _, ip := range lan {
		logger.PrintSuccess("HTTP", "Server: http://%s:%d  (LAN)", ip, serverPort)
	}
	logger.PrintSuccess("WS", "WebSocket: ws://localhost:%d/ws", serverPort)
	for _, ip := range lan {
		logger.PrintSuccess("WS", "WebSocket: ws://%s:%d/ws  (LAN)", ip, serverPort)
	}
}

func (app *App) updateStats() {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-app.ctx.Done():
			return
		case <-ticker.C:
			// TODO(#91): aggregate pcap.Stats across active capturers.
			heapMB, sysMB := memoryStatsMB()
			wsStats := app.wsHandler.Stats()
			logStats := app.logger.GetStats()
			app.program.Send(ui.StatsMsg{
				HTTPRunning:    app.httpRunning.Load(),
				CaptureRunning: len(app.captureManager.State().Active) > 0,
				Packets:        app.packetsProcessed.Load(),
				Errors:         app.packetsErrors.Load(),
				WsClients:      app.wsHandler.ClientCount(),
				MemoryMB:       heapMB,
				MemorySysMB:    sysMB,
				WsBatches:      wsStats.BatchesSent,
				WsMessages:     wsStats.MessagesSent,
				WsQueueSize:    wsStats.MessagesQueue,
				BytesReceived:  app.captureManager.BytesReceived(),
				BytesSent:      wsStats.BytesSent,
				LogEntries:     logStats.TotalEntries,
				LogBatches:     logStats.TotalBatches,
				LogBufferSize:  logStats.BufferSize,
			})
		}
	}
}

func memoryStatsMB() (heapMB, sysMB float64) {
	samples := []metrics.Sample{
		{Name: "/memory/classes/heap/objects:bytes"},
		{Name: "/memory/classes/total:bytes"},
	}
	metrics.Read(samples)
	return float64(samples[0].Value.Uint64()) / 1024 / 1024, float64(samples[1].Value.Uint64()) / 1024 / 1024
}

func (app *App) handlePacket(payload []byte) {
	app.packetMu.Lock()
	processed := app.photonParser.ReceivePacket(payload)
	app.packetMu.Unlock()
	if processed {
		app.packetsProcessed.Add(1)
	}
}

func (app *App) onPhotonParseError(reason string, payloadLen int) {
	n := app.packetsErrors.Add(1)
	if n%100 == 1 {
		logger.PrintWarn("PKT", "Parsing errors: %d (last reason: %s, payload len: %d)",
			n, reason, payloadLen)
	}
}

func (app *App) onPhotonEvent(event *photon.EventData) {
	photon.PostProcessEvent(event)
	if app.logger.IsEnabled() {
		realCode := event.Parameters[252]
		app.logger.Debug("EVENT_CAPTURE", fmt.Sprintf("Event_%v", realCode), map[string]any{
			"code":       realCode,
			"paramCount": len(event.Parameters),
		}, nil)
	}
	app.wsHandler.BroadcastEvent(event)
}

func (app *App) onPhotonRequest(req *photon.OperationRequest) {
	photon.PostProcessRequest(req)
	app.wsHandler.BroadcastRequest(req)
}

func (app *App) onPhotonResponse(resp *photon.OperationResponse) {
	photon.PostProcessResponse(resp)
	app.wsHandler.BroadcastResponse(resp)
}

func (app *App) onPhotonEncrypted() {
	n := app.packetsEncrypted.Add(1)
	if n%100 == 1 {
		logger.PrintWarn("PKT", "Encrypted traffic seen (%d so far, ignored)", n)
	}
}

func (app *App) shutdown() {
	logger.PrintInfo("APP", "Shutting down gracefully...")

	ctx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()

	app.cancel()
	app.captureManager.Close(ctx)
	app.logger.Stop()

	if err := app.httpServer.Shutdown(ctx); err != nil {
		logger.PrintError("HTTP", "Shutdown error: %v", err)
	}

	done := make(chan struct{})
	go func() {
		app.wg.Wait()
		close(done)
	}()

	select {
	case <-done:
		logger.PrintSuccess("APP", "Shutdown complete")
	case <-ctx.Done():
		logger.PrintWarn("APP", "Shutdown timed out")
	}
}

// resolvePersisted maps a persisted (or CLI-overridden) selection to currently
// available NetworkInterface entries. Returns nil if the override IP no longer
// resolves; the caller falls back to autoPickDefaults.
func resolvePersisted(cfg capture.Config, all []capture.NetworkInterface, ipOverride string) []capture.NetworkInterface {
	if ipOverride != "" {
		for _, i := range all {
			if i.Address == ipOverride {
				return []capture.NetworkInterface{i}
			}
		}
		return nil
	}
	available := make(map[string]capture.NetworkInterface, len(all))
	for _, i := range all {
		available[i.Name] = i
	}
	out := make([]capture.NetworkInterface, 0, len(cfg.CaptureInterfaces))
	for _, p := range cfg.CaptureInterfaces {
		if i, ok := available[p.Name]; ok {
			out = append(out, i)
		}
	}
	return out
}

func bootInterfaces(appDir string, persisted capture.Config, all []capture.NetworkInterface, ipOverride string) []capture.NetworkInterface {
	target := resolvePersisted(persisted, all, ipOverride)
	if len(target) > 0 {
		return target
	}

	target = autoPickDefaults(all)
	if len(target) == 0 {
		if ipOverride != "" {
			logger.PrintWarn("NET", "No interface matches -ip %s and no default interface was found.", ipOverride)
		}
		return target
	}

	if ipOverride != "" {
		logger.PrintWarn("NET", "No interface matches -ip %s, auto-selecting for this run only.", ipOverride)
		return target
	}

	toPersist := make([]capture.PersistedInterface, 0, len(target))
	for _, i := range target {
		toPersist = append(toPersist, capture.PersistedInterface{Name: i.Name, Description: i.Description})
	}
	if err := capture.MutateConfig(appDir, func(cfg *capture.Config) {
		cfg.CaptureInterfaces = toPersist
	}); err != nil {
		logger.PrintWarn("NET", "Could not persist auto-selected interfaces: %v", err)
	}
	logger.PrintInfo("NET", "Auto-selected %d interface(s). Change in /settings if needed.", len(target))
	return target
}

func autoPickDefaults(all []capture.NetworkInterface) []capture.NetworkInterface {
	out := make([]capture.NetworkInterface, 0)
	for _, i := range capture.RankCandidates(all) {
		c := capture.Categorize(i.Name, i.Description)
		if (c == capture.CategoryEthernet || c == capture.CategoryWiFi || c == capture.CategoryExitLag) && capture.IsRFC1918(i.Address) {
			out = append(out, i)
		}
	}
	return out
}

// startCaptureStatePoll pushes a CaptureStateMsg to the TUI every 2s so
// header and Config tab reflect live Manager state without coupling ui to capture.
func (app *App) startCaptureStatePoll() {
	app.wg.Go(func() {
		t := time.NewTicker(2 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-app.ctx.Done():
				return
			case <-t.C:
				s := app.captureManager.State()
				summaries := make([]ui.CaptureSummary, 0, len(s.Active))
				for _, a := range s.Active {
					summaries = append(summaries, ui.CaptureSummary{
						Description: a.Description,
						Address:     a.Address,
						Category:    string(a.Category),
					})
				}
				app.program.Send(ui.CaptureStateMsg{
					Active:       summaries,
					LanAddresses: capture.LANAddresses(),
					Status:       string(s.Status),
				})
			}
		}
	})
}
