package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"runtime"
	"runtime/metrics"
	"syscall"
	"time"

	tea "charm.land/bubbletea/v2"

	"github.com/nospy/albion-openradar/internal/appcore"
	"github.com/nospy/albion-openradar/internal/capture"
	"github.com/nospy/albion-openradar/internal/logger"
	"github.com/nospy/albion-openradar/internal/ui"
)

// Version info (injected at build time via ldflags)
// Default values are used when running with 'go run' without ldflags
var (
	Version         = "dev"
	BuildTime       = "unknown"
	RelayDefaultAddr = ":5057"
)

const (
	serverPort       = 5001
	shutdownTimeout  = 10 * time.Second
	pcapCaptureDir   = "./logs/captures"
)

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
	defer cancel()

	allIfaces, err := capture.EnumerateInterfaces()
	if err != nil {
		exitWithError("Failed to enumerate interfaces", err)
	}

	if _, mErr := capture.MigrateIPTxt(appDir, capture.ResolveByIP); mErr != nil {
		logger.PrintWarn("NET", "ip.txt migration failed: %v", mErr)
	}

	cfgPersisted, _ := capture.ReadConfig(appDir)
	target := bootInterfaces(appDir, cfgPersisted, allIfaces, cfg.ipAddr)

	manager := capture.NewManager(ctx)
	app, err := appcore.New(ctx, appcore.Config{
		AppDir:            appDir,
		LoggerDir:         "./logs",
		Port:              serverPort,
		Version:           Version,
		BuildTime:         BuildTime,
		DevMode:           cfg.devMode,
		DevAssetsDir:      appDir,
		ServerLogsEnabled: cfgPersisted.Logging.ServerLogsEnabled,
		CaptureDir:        pcapCaptureDir,
		MobilePCAPAddr:    cfg.mobilePCAPAddr,
	}, manager, allIfaces)
	if err != nil {
		manager.Close(context.Background())
		exitWithError("Failed to create app", err)
	}

	if err := manager.Reconfigure(target); err != nil {
		logger.PrintWarn("NET", "Some interfaces failed to open: %v", err)
	}

	if cfgPersisted.Logging.PcapRecording {
		if err := app.Recorder().StartRecording(pcapCaptureDir); err != nil {
			logger.PrintWarn("PKT", "pcap recording could not start: %v", err)
			if pErr := capture.MutateConfig(appDir, func(c *capture.Config) {
				c.Logging.PcapRecording = false
			}); pErr != nil {
				logger.PrintWarn("PKT", "pcapRecording could not be reset in network.json: %v", pErr)
			}
		}
	}

	dashboard := ui.NewDashboard(Version, serverPort, cfg.devMode, capture.LANAddresses(), nil)
	program := tea.NewProgram(dashboard)

	// Set up log callback to send logs to dashboard
	logger.SetLogCallback(func(level, tag, message string) {
		program.Send(ui.LogMsg{
			Level:   level,
			Tag:     tag,
			Message: message,
		})
	})

	// Start servers in background (PCAP receiver + HTTP), then print URLs.
	go func() { _ = app.StartBackground() }()
	go printServerURLs(app)
	go updateStatsLoop(app, program)
	go startCaptureStatePoll(app, program)

	// Run dashboard (blocking)
	restartRequested := runInterface(program.Run, waitForInterrupt)

	// Cleanup
	logger.ClearLogCallback()
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer shutdownCancel()
	app.Shutdown(shutdownCtx)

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
	mobilePCAPAddr string
}

func parseFlags() Config {
	cfg := Config{}
	flag.BoolVar(&cfg.devMode, "dev", false, "Run in development mode (read files from disk)")
	flag.BoolVar(&cfg.showVersion, "version", false, "Show version information")
	flag.StringVar(&cfg.ipAddr, "ip", "", "Capture on the interface holding this IP, this run only (network.json is not written)")
	flag.StringVar(&cfg.mobilePCAPAddr, "mobile-pcap", RelayDefaultAddr, "Accept PCAP-over-TCP feeds from Android (empty disables; default :5057)")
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

// printServerURLs mirrors the original startServers banner output.
func printServerURLs(app *appcore.App) {
	time.Sleep(100 * time.Millisecond)

	logger.PrintSuccess("HTTP", "Server: http://localhost:%d", serverPort)
	for _, ip := range capture.LANAddresses() {
		logger.PrintSuccess("HTTP", "Server: http://%s:%d  (LAN)", ip, serverPort)
	}
	logger.PrintSuccess("WS", "WebSocket: ws://localhost:%d/ws", serverPort)
	for _, ip := range capture.LANAddresses() {
		logger.PrintSuccess("WS", "WebSocket: ws://%s:%d/ws  (LAN)", ip, serverPort)
	}
	logger.PrintInfo("PKT", "Listening for Albion packets on UDP port 5056...")
	for _, s := range app.CaptureManager().State().Active {
		logger.PrintInfo("NET", "Capturing on %s [%s]", s.Description, s.Address)
	}
}

func updateStatsLoop(app *appcore.App, program *tea.Program) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-app.Context().Done():
			return
		case <-ticker.C:
			// TODO(#91): aggregate pcap.Stats across active capturers.
			if program != nil {
				heapMB, sysMB := memoryStatsMB()
				wsStats := app.WebSocketHandler().Stats()
				logStats := app.Logger().GetStats()
				program.Send(ui.StatsMsg{
					Packets:       app.PacketsProcessed(),
					Errors:        app.PacketsErrors(),
					WsClients:     app.WebSocketHandler().ClientCount(),
					MemoryMB:      heapMB,
					MemorySysMB:   sysMB,
					Goroutines:    runtime.NumGoroutine(),
					WsBatches:     wsStats.BatchesSent,
					WsMessages:    wsStats.MessagesSent,
					WsQueueSize:   wsStats.MessagesQueue,
					BytesReceived: app.CaptureManager().BytesReceived(),
					BytesSent:     wsStats.BytesSent,
					LogEntries:    logStats.TotalEntries,
					LogBatches:    logStats.TotalBatches,
					LogBufferSize: logStats.BufferSize,
				})

				captureActive := len(app.CaptureManager().State().Active) > 0
				program.Send(ui.StatusMsg{
					HTTPRunning:    app.IsHTTPRunning(),
					WSRunning:      app.WebSocketHandler().ClientCount() >= 0,
					CaptureRunning: captureActive,
				})
			}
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
func startCaptureStatePoll(app *appcore.App, program *tea.Program) {
	t := time.NewTicker(2 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-app.Context().Done():
			return
		case <-t.C:
			if program == nil {
				continue
			}
			s := app.CaptureManager().State()
			summaries := make([]ui.CaptureSummary, 0, len(s.Active))
			for _, a := range s.Active {
				summaries = append(summaries, ui.CaptureSummary{
					Description: a.Description,
					Address:     a.Address,
					Category:    string(a.Category),
				})
			}
			program.Send(ui.CaptureStateMsg{
				Active:       summaries,
				LanAddresses: capture.LANAddresses(),
				Status:       string(s.Status),
			})
		}
	}
}
