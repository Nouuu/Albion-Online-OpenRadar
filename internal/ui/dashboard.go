package ui

import (
	"fmt"
	"image/color"
	"slices"
	"strconv"
	"strings"
	"time"

	"charm.land/bubbles/v2/textinput"
	"charm.land/bubbles/v2/viewport"
	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
)

const (
	maxLogs             = 1000
	sparklineHistory    = 60 // 60s of data
	sparklineDisplayLen = 42 // Display width (30% smaller)
)

// View tabs
type ViewTab int

const (
	TabLogs ViewTab = iota
	TabStats
	TabConfig
)

// Log levels for filtering
type LogLevel int

const (
	LevelAll LogLevel = iota
	LevelInfo
	LevelSuccess
	LevelWarn
	LevelError
)

var levelNames = map[LogLevel]string{
	LevelInfo:    "INFO",
	LevelSuccess: "SUCCESS",
	LevelWarn:    "WARN",
	LevelError:   "ERROR",
}

// Message types
type LogMsg struct {
	Level   string
	Tag     string
	Message string
}

// StatsMsg comes once per second and is also what refreshes the screen.
type StatsMsg struct {
	HTTPRunning    bool
	CaptureRunning bool

	Packets       uint64
	Errors        uint64
	WsClients     int
	MemoryMB      float64
	MemorySysMB   float64
	WsBatches     uint64
	WsMessages    uint64
	WsQueueSize   int
	BytesReceived uint64
	BytesSent     uint64
	LogEntries    uint64
	LogBatches    uint64
	LogBufferSize int
}

// CaptureSummary mirrors internal/capture.CaptureSummary so internal/ui has no
// dependency on internal/capture.
type CaptureSummary struct {
	Description string
	Address     string
	Category    string
}

type CaptureStateMsg struct {
	Active       []CaptureSummary
	LanAddresses []string
	Status       string
}

// LogEntry stores a log with its metadata
type LogEntry struct {
	Time     time.Time
	Level    string
	Tag      string
	Message  string
	Rendered string
}

// Dashboard is the main Bubble Tea model
type Dashboard struct {
	ready            bool
	quitting         bool
	restartRequested bool

	// Static info
	version   string
	serverURL string
	wsURL     string
	mode      string
	port      int
	startTime time.Time

	// Capture interfaces and LAN addresses (sourced from Manager.State() poll)
	captureInterfaces []CaptureSummary
	lanAddresses      []string
	captureStatus     string

	// Last stats received, and what changed since the ones before
	stats         StatsMsg
	batchesPerSec uint64
	rxPerSec      uint64
	txPerSec      uint64

	// Sparkline history
	packetsHistory   []uint64
	memoryHistory    []float64
	memorySysHistory []float64

	// Components
	viewport    viewport.Model
	searchInput textinput.Model
	logs        []LogEntry

	// UI State
	currentTab  ViewTab
	logFilter   LogLevel
	autoScroll  bool
	searching   bool
	searchQuery string

	// Dimensions
	width  int
	height int
}

// NewDashboard creates a new dashboard model
func NewDashboard(version string, port int, devMode bool, lanAddresses []string, captures []CaptureSummary) Dashboard {
	mode := "Production"
	if devMode {
		mode = "Development"
	}

	ti := textinput.New()
	ti.Placeholder = "Search logs..."
	ti.CharLimit = 50

	return Dashboard{
		version:           version,
		serverURL:         fmt.Sprintf("http://localhost:%d", port),
		wsURL:             fmt.Sprintf("ws://localhost:%d/ws", port),
		mode:              mode,
		port:              port,
		startTime:         time.Now(),
		logs:              make([]LogEntry, 0, maxLogs),
		autoScroll:        true,
		currentTab:        TabLogs,
		logFilter:         LevelAll,
		searchInput:       ti,
		captureInterfaces: captures,
		lanAddresses:      lanAddresses,
	}
}

// RestartRequested returns true if user requested a restart
func (d Dashboard) RestartRequested() bool {
	return d.restartRequested
}

// Init initializes the dashboard
func (d Dashboard) Init() tea.Cmd {
	return nil
}

// Update handles messages
func (d Dashboard) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	next, cmd := d.update(msg)
	if nd, ok := next.(Dashboard); ok && nd.ready {
		nd.viewport.SetHeight(nd.bodyHeight())
		return nd, cmd
	}
	return next, cmd
}

// bodyHeight is the height left for the bordered body once the header and
// footer have taken what they really need at the current width.
func (d *Dashboard) bodyHeight() int {
	free := d.height - lipgloss.Height(d.renderHeader()) - lipgloss.Height(d.renderFooter()) - 2
	return max(free, 1)
}

func (d Dashboard) update(msg tea.Msg) (tea.Model, tea.Cmd) {
	var (
		cmd  tea.Cmd
		cmds []tea.Cmd
	)

	// The search box takes the keys; logs, stats and resizes go on below
	if d.searching {
		switch msg := msg.(type) {
		case tea.KeyPressMsg:
			switch msg.String() {
			case "enter":
				d.searchQuery = d.searchInput.Value()
				d.searching = false
				d.viewport.SetContent(d.renderLogs())
			case "esc":
				d.searching = false
				d.searchInput.SetValue("")
				d.searchQuery = ""
				d.viewport.SetContent(d.renderLogs())
			default:
				d.searchInput, cmd = d.searchInput.Update(msg)
			}
			return d, cmd
		case tea.PasteMsg:
			d.searchInput, cmd = d.searchInput.Update(msg)
			return d, cmd
		}
	}

	switch msg := msg.(type) {
	case tea.KeyPressMsg:
		switch msg.String() {
		case "q", "ctrl+c":
			d.quitting = true
			return d, tea.Quit
		case "r":
			d.restartRequested = true
			d.quitting = true
			return d, tea.Quit
		case "g":
			d.viewport.GotoTop()
			return d, nil
		case "G":
			d.viewport.GotoBottom()
			return d, nil
		case "p":
			d.autoScroll = !d.autoScroll
			return d, nil
		case "c":
			d.logs = make([]LogEntry, 0, maxLogs)
			d.viewport.SetContent(d.renderLogs())
			return d, nil
		case "f":
			d.logFilter = (d.logFilter + 1) % 5
			d.viewport.SetContent(d.renderLogs())
			return d, nil
		case "/":
			d.searching = true
			return d, tea.Batch(d.searchInput.Focus(), textinput.Blink)
		case "1":
			d.currentTab = TabLogs
			return d, nil
		case "2":
			d.currentTab = TabStats
			return d, nil
		case "3":
			d.currentTab = TabConfig
			return d, nil
		case "tab":
			d.currentTab = (d.currentTab + 1) % 3
			return d, nil
		}

	case tea.WindowSizeMsg:
		d.width = msg.Width
		d.height = msg.Height

		if !d.ready {
			d.viewport = viewport.New(viewport.WithWidth(d.width-2), viewport.WithHeight(1))
			d.viewport.SetContent(d.renderLogs())
			d.ready = true
		} else {
			d.viewport.SetWidth(d.width - 2)
		}

	case LogMsg:
		d.addLog(msg)
		if !d.ready {
			// unsized viewport → bubbles/viewport slice-bounds panic
			return d, nil
		}
		d.viewport.SetContent(d.renderLogs())
		if d.autoScroll {
			d.viewport.GotoBottom()
		}

	case StatsMsg:
		prev := d.stats
		d.stats = msg
		d.batchesPerSec = msg.WsBatches - prev.WsBatches
		d.rxPerSec = msg.BytesReceived - prev.BytesReceived
		d.txPerSec = msg.BytesSent - prev.BytesSent
		d.packetsHistory = pushHistory(d.packetsHistory, msg.Packets-prev.Packets)
		d.memoryHistory = pushHistory(d.memoryHistory, msg.MemoryMB)
		d.memorySysHistory = pushHistory(d.memorySysHistory, msg.MemorySysMB)

	case CaptureStateMsg:
		d.captureInterfaces = msg.Active
		d.lanAddresses = msg.LanAddresses
		d.captureStatus = msg.Status
	}

	// Of the keys, only the scroll ones reach the viewport
	key, isKey := msg.(tea.KeyPressMsg)
	if !isKey || slices.Contains([]string{"up", "down", "pgup", "pgdown"}, key.String()) {
		d.viewport, cmd = d.viewport.Update(msg)
		cmds = append(cmds, cmd)
	}

	return d, tea.Batch(cmds...)
}

func pushHistory[T any](history []T, v T) []T {
	history = append(history, v)
	return history[max(0, len(history)-sparklineHistory):]
}

func (d *Dashboard) addLog(log LogMsg) {
	entry := LogEntry{
		Time:    time.Now(),
		Level:   log.Level,
		Tag:     log.Tag,
		Message: log.Message,
	}

	// Pre-render the log line
	ts := TimestampStyle.Render(fmt.Sprintf("[%s]", entry.Time.Format(time.TimeOnly)))
	tag := GetTagStyle(log.Level).Render(fmt.Sprintf("[%s]", log.Tag))
	entry.Rendered = fmt.Sprintf("%s %s %s", ts, tag, log.Message)

	d.logs = append(d.logs, entry)

	if len(d.logs) > maxLogs {
		d.logs = d.logs[len(d.logs)-maxLogs:]
	}
}

func (d *Dashboard) filterLogs() []LogEntry {
	if d.logFilter == LevelAll && d.searchQuery == "" {
		return d.logs
	}

	filtered := make([]LogEntry, 0)
	for _, log := range d.logs {
		if d.logFilter != LevelAll && log.Level != levelNames[d.logFilter] {
			continue
		}

		// Filter by search query
		if d.searchQuery != "" {
			if !strings.Contains(strings.ToLower(log.Message), strings.ToLower(d.searchQuery)) &&
				!strings.Contains(strings.ToLower(log.Tag), strings.ToLower(d.searchQuery)) {
				continue
			}
		}

		filtered = append(filtered, log)
	}
	return filtered
}

func (d *Dashboard) renderLogs() string {
	logs := d.filterLogs()
	if len(logs) == 0 {
		if d.searchQuery != "" {
			return TimestampStyle.Render(fmt.Sprintf("  No logs matching '%s'", d.searchQuery))
		}
		return TimestampStyle.Render("  Waiting for logs...")
	}

	lines := make([]string, len(logs))
	for i, log := range logs {
		lines[i] = log.Rendered
	}
	return strings.Join(lines, "\n")
}

// View renders the dashboard
func (d Dashboard) View() tea.View {
	v := tea.NewView(d.render())
	v.AltScreen = true
	return v
}

func (d Dashboard) render() string {
	if d.quitting {
		return ""
	}

	if !d.ready {
		return "Initializing..."
	}

	header := d.renderHeader()

	var content string
	switch d.currentTab {
	case TabLogs:
		content = BorderStyle.Width(d.width).Render(d.viewport.View())
	case TabStats:
		content = BorderStyle.Width(d.width).Render(lipgloss.NewStyle().MaxHeight(d.bodyHeight()).Render(d.renderStatsView()))
	case TabConfig:
		content = BorderStyle.Width(d.width).Render(lipgloss.NewStyle().MaxHeight(d.bodyHeight()).Render(d.renderConfigView()))
	}

	footer := d.renderFooter()

	return lipgloss.JoinVertical(lipgloss.Left, header, content, footer)
}

func (d *Dashboard) renderHeader() string {
	// Title and status indicators
	title := TitleStyle.Render("OpenRadar v" + d.version)

	httpStatus := statusIndicator(d.stats.HTTPRunning, "HTTP")
	wsStatus := statusIndicator(d.stats.HTTPRunning, "WS") // the HTTP server carries the WebSocket
	captureStatus := statusIndicator(d.stats.CaptureRunning, "CAP")
	status := fmt.Sprintf("%s %s %s", httpStatus, wsStatus, captureStatus)

	// Mode and capture interfaces
	mode := ModeStyle.Render("Mode: " + d.mode)
	captureLine := "Capture: " + formatCaptureLine(d.captureInterfaces)
	adapter := TimestampStyle.Render(captureLine)

	httpLine := d.serverURL
	wsLine := d.wsURL
	if len(d.lanAddresses) > 0 {
		httpLine += fmt.Sprintf("  |  http://%s:%d (LAN)", d.lanAddresses[0], d.port)
		wsLine += fmt.Sprintf("  |  ws://%s:%d/ws", d.lanAddresses[0], d.port)
	}
	httpURL := URLStyle.Render(httpLine)
	wsURL := URLStyle.Render(wsLine)

	// Started time
	startedAt := TimestampStyle.Render("Started: " + d.startTime.Format(time.TimeOnly))

	// Tabs
	tabs := d.renderTabs()

	left := lipgloss.JoinVertical(lipgloss.Left, title, mode, adapter, startedAt)
	right := lipgloss.JoinVertical(lipgloss.Right, status, httpURL, wsURL, "")

	leftWidth := lipgloss.Width(left)
	rightWidth := lipgloss.Width(right)
	spacing := max(d.width-leftWidth-rightWidth-4, 1)

	row := lipgloss.JoinHorizontal(lipgloss.Top, left, strings.Repeat(" ", spacing), right)
	headerContent := lipgloss.JoinVertical(lipgloss.Left, row, tabs)

	return HeaderStyle.Width(d.width).Render(headerContent)
}

func (d *Dashboard) renderTabs() string {
	tabs := []string{"[1] Logs", "[2] Stats", "[3] Config"}
	rendered := make([]string, len(tabs))

	for i, tab := range tabs {
		if ViewTab(i) == d.currentTab {
			rendered[i] = TabActiveStyle.Render(tab)
		} else {
			rendered[i] = TabStyle.Render(tab)
		}
	}

	return strings.Join(rendered, "  ")
}

func statusIndicator(running bool, label string) string {
	if running {
		return StatusOnStyle.Render("●") + " " + StatLabelStyle.Render(label)
	}
	return StatusOffStyle.Render("●") + " " + StatLabelStyle.Render(label)
}

func (d *Dashboard) renderFooter() string {
	uptime := time.Since(d.startTime).Round(time.Second)

	// Sparkline
	packetsSparkline := renderSparkline(d.packetsHistory, ColorPrimary)

	// Stats line 1: Packets & Memory
	stats1 := fmt.Sprintf(
		"%s %s %s  |  %s %s  %s %s  |  %s %s",
		StatLabelStyle.Render("Pkts:"),
		StatValueStyle.Render(formatNumber(d.stats.Packets)),
		packetsSparkline,
		StatLabelStyle.Render("Heap:"),
		StatValueStyle.Render(fmt.Sprintf("%.0fMB", d.stats.MemoryMB)),
		StatLabelStyle.Render("Sys:"),
		StatValueStyle.Render(fmt.Sprintf("%.0fMB", d.stats.MemorySysMB)),
		StatLabelStyle.Render("Up:"),
		StatValueStyle.Render(formatDuration(uptime)),
	)

	// Stats line 2: WS batching & system
	stats2 := fmt.Sprintf(
		"%s %s  |  %s %s  |  %s %s  |  %s %s",
		StatLabelStyle.Render("Batch:"),
		StatValueStyle.Render(fmt.Sprintf("%s/%s", formatNumber(d.stats.WsBatches), formatNumber(d.stats.WsMessages))),
		StatLabelStyle.Render("WS:"),
		StatValueStyle.Render(strconv.Itoa(d.stats.WsClients)),
		StatLabelStyle.Render("Err:"),
		StatValueStyle.Render(formatNumber(d.stats.Errors)),
		StatLabelStyle.Render("Logs:"),
		StatValueStyle.Render(strconv.Itoa(len(d.logs))),
	)

	// Filter and scroll status
	filterStr := d.getFilterString()
	scrollStr := ""
	if !d.autoScroll {
		scrollStr = " | " + ModeStyle.Render("PAUSED")
	}
	if d.searchQuery != "" {
		scrollStr += " | " + URLStyle.Render("Search: "+d.searchQuery)
	}
	statusLine := filterStr + scrollStr

	// Help
	help := HelpStyle.Render(
		"q:quit  r:restart  p:pause  c:clear  f:filter  /:search  tab:switch  ↑↓:scroll",
	)

	// Search input if active
	if d.searching {
		searchBox := d.searchInput.View()
		return FooterStyle.Width(d.width).Align(lipgloss.Center).Render(
			lipgloss.JoinVertical(lipgloss.Center, stats1, stats2, searchBox, help),
		)
	}

	return FooterStyle.Width(d.width).Align(lipgloss.Center).Render(
		lipgloss.JoinVertical(lipgloss.Center, stats1, stats2, statusLine, help),
	)
}

func (d *Dashboard) getFilterString() string {
	switch d.logFilter {
	case LevelInfo:
		return LogInfoStyle.Render("Filter: INFO")
	case LevelSuccess:
		return LogSuccessStyle.Render("Filter: SUCCESS")
	case LevelWarn:
		return LogWarnStyle.Render("Filter: WARN")
	case LevelError:
		return LogErrorStyle.Render("Filter: ERROR")
	default:
		return StatLabelStyle.Render("Filter: ALL")
	}
}

func (d *Dashboard) renderStatsView() string {
	uptime := time.Since(d.startTime).Round(time.Second)

	// Calculate derived metrics
	avgMsgsPerBatch := float64(0)
	if d.stats.WsBatches > 0 {
		avgMsgsPerBatch = float64(d.stats.WsMessages) / float64(d.stats.WsBatches)
	}
	errorRate := float64(0)
	if d.stats.Packets > 0 {
		errorRate = float64(d.stats.Errors) / float64(d.stats.Packets) * 100
	}
	packetsPerSec := uint64(0)
	if len(d.packetsHistory) > 0 {
		packetsPerSec = d.packetsHistory[len(d.packetsHistory)-1]
	}

	// Fixed-width stat helper
	labelStyle := StatLabelStyle.Width(12).Align(lipgloss.Right)
	valStyle := func(c color.Color) lipgloss.Style {
		return lipgloss.NewStyle().Bold(true).Foreground(c).Width(12)
	}
	stat := func(label, value string, c color.Color) string {
		return fmt.Sprintf(" %s %s", labelStyle.Render(label), valStyle(c).Render(value))
	}

	// Left column: Server, WebSocket, Traffic
	leftLines := []string{
		section("📊", "Server"),
		stat("Uptime:", formatDuration(uptime), ColorHighlight),
		stat("Packets:", formatNumber(d.stats.Packets), ColorSuccess),
		stat("Pkts/sec:", strconv.FormatUint(packetsPerSec, 10), ColorPrimary),
		stat("Errors:", formatNumber(d.stats.Errors), d.getErrorColor(errorRate)),
		stat("Err rate:", fmt.Sprintf("%.2f%%", errorRate), d.getErrorColor(errorRate)),
		"",
		section("🔌", "WebSocket"),
		stat("Clients:", strconv.Itoa(d.stats.WsClients), ColorPrimary),
		stat("Batches:", formatNumber(d.stats.WsBatches), ColorSuccess),
		stat("Batch/s:", strconv.FormatUint(d.batchesPerSec, 10), ColorPrimary),
		stat("Messages:", formatNumber(d.stats.WsMessages), ColorSuccess),
		stat("Avg/batch:", fmt.Sprintf("%.1f", avgMsgsPerBatch), ColorWarning),
		stat("Queue:", strconv.Itoa(d.stats.WsQueueSize), d.getQueueColor()),
		"",
		section("📡", "Traffic"),
		stat("RX total:", formatBytes(d.stats.BytesReceived), ColorPrimary),
		stat("RX/sec:", formatBytes(d.rxPerSec)+"/s", ColorSuccess),
		stat("TX total:", formatBytes(d.stats.BytesSent), ColorPrimary),
		stat("TX/sec:", formatBytes(d.txPerSec)+"/s", ColorWarning),
	}

	// Right column: Sparklines + Logging
	rightLines := []string{
		section("📈", "Packets/s"),
		" " + renderSparkline(d.packetsHistory, ColorPrimary),
		" " + sparklineStats(d.packetsHistory, 0),
		"",
		section("🧠", "Heap MB"),
		" " + renderSparkline(d.memoryHistory, ColorWarning),
		" " + sparklineStats(d.memoryHistory, 1),
		"",
		section("💾", "Sys MB"),
		" " + renderSparkline(d.memorySysHistory, ColorError),
		" " + sparklineStats(d.memorySysHistory, 1),
		"",
		section("📝", "Logging"),
		stat("Entries:", formatNumber(d.stats.LogEntries), ColorSuccess),
		stat("Batches:", formatNumber(d.stats.LogBatches), ColorPrimary),
		stat("Buffer:", strconv.Itoa(d.stats.LogBufferSize), ColorWarning),
	}

	return d.twoColumns(leftLines, rightLines)
}

func section(icon, title string) string {
	return fmt.Sprintf(" %s %s", icon, TitleStyle.Render(title))
}

func (d *Dashboard) twoColumns(left, right []string) string {
	column := lipgloss.NewStyle().Width((d.width - 4) / 2)
	return lipgloss.JoinHorizontal(lipgloss.Top,
		" ", column.Render(strings.Join(left, "\n")), " ", column.Render(strings.Join(right, "\n")))
}

func (d *Dashboard) getErrorColor(rate float64) color.Color {
	if rate > 5 {
		return ColorError
	} else if rate > 1 {
		return ColorWarning
	}
	return ColorSuccess
}

func (d *Dashboard) getQueueColor() color.Color {
	if d.stats.WsQueueSize > 50 {
		return ColorError
	} else if d.stats.WsQueueSize > 20 {
		return ColorWarning
	}
	return ColorSuccess
}

func sparklineStats[T uint64 | float64](data []T, decimals int) string {
	if len(data) == 0 {
		return StatLabelStyle.Render("No data")
	}
	lo, hi, avg := float64(slices.Min(data)), float64(slices.Max(data)), avgVal(data)
	return StatLabelStyle.Render(fmt.Sprintf("min: %.*f  avg: %.*f  max: %.*f", decimals, lo, decimals, avg, decimals, hi))
}

func (d *Dashboard) renderConfigView() string {
	labelStyle := StatLabelStyle.Width(12).Align(lipgloss.Right)
	cfgLine := func(label, value string, style lipgloss.Style) string {
		return fmt.Sprintf(" %s %s", labelStyle.Render(label), style.Render(value))
	}
	keyStyle := lipgloss.NewStyle().Bold(true).Foreground(ColorPrimary).Width(6)
	keyLine := func(key, desc string) string {
		return fmt.Sprintf(" %s %s", keyStyle.Render(key), StatLabelStyle.Render(desc))
	}

	// Left column: Configuration
	leftLines := []string{
		section("⚙️", "Configuration"),
		cfgLine("Version:", d.version, StatValueStyle),
		cfgLine("Mode:", d.mode, ModeStyle),
		cfgLine("HTTP URL:", d.serverURL, URLStyle),
		cfgLine("WS URL:", d.wsURL, URLStyle),
		cfgLine("Capture:", formatCaptureLine(d.captureInterfaces), StatValueStyle),
		cfgLine("LAN:", strings.Join(d.lanAddresses, ", "), StatValueStyle),
		"",
		section("ℹ️", "About"),
		cfgLine("", "OpenRadar - Albion Online", StatLabelStyle),
		cfgLine("", "Real-time packet radar", StatLabelStyle),
	}

	// Right column: Keyboard shortcuts (single column for alignment)
	rightLines := []string{
		section("⌨️", "Shortcuts"),
		keyLine("q", "Quit application"),
		keyLine("r", "Restart application"),
		keyLine("p", "Toggle auto-scroll"),
		keyLine("c", "Clear logs"),
		keyLine("f", "Cycle log filter"),
		keyLine("/", "Search logs"),
		keyLine("↑↓", "Scroll logs"),
		keyLine("g/G", "Go to top/bottom"),
		keyLine("1-3", "Switch tabs"),
		keyLine("tab", "Next tab"),
		"",
		section("📋", "Log Levels"),
		" " + LogInfoStyle.Render("INFO") + " " + LogSuccessStyle.Render("SUCCESS") + " " + LogWarnStyle.Render("WARN") + " " + LogErrorStyle.Render("ERROR"),
	}

	return d.twoColumns(leftLines, rightLines)
}

// Sparkline rendering
var sparkChars = []rune{'▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'}

func renderSparkline[T uint64 | float64](data []T, c color.Color) string {
	if len(data) == 0 {
		return ""
	}

	// Downsample if needed (60 data points -> 42 display chars)
	displayData := data
	if len(data) > sparklineDisplayLen {
		displayData = make([]T, sparklineDisplayLen)
		ratio := float64(len(data)) / float64(sparklineDisplayLen)
		for i := range sparklineDisplayLen {
			// Average the values in each bucket
			start := int(float64(i) * ratio)
			end := min(int(float64(i+1)*ratio), len(data))
			var sum float64
			for j := start; j < end; j++ {
				sum += float64(data[j])
			}
			displayData[i] = T(sum / float64(end-start))
		}
	}

	peak := slices.Max(displayData)
	if peak == 0 {
		return lipgloss.NewStyle().
			Foreground(c).
			Render(strings.Repeat(string(sparkChars[0]), len(displayData)))
	}

	var sb strings.Builder
	for _, v := range displayData {
		idx := min(int(float64(v)/float64(peak)*float64(len(sparkChars)-1)), len(sparkChars)-1)
		sb.WriteRune(sparkChars[idx])
	}

	return lipgloss.NewStyle().Foreground(c).Render(sb.String())
}

func avgVal[T uint64 | float64](data []T) float64 {
	if len(data) == 0 {
		return 0
	}
	var sum float64
	for _, v := range data {
		sum += float64(v)
	}
	return sum / float64(len(data))
}

func formatNumber(n uint64) string {
	str := strconv.FormatUint(n, 10)
	if len(str) <= 3 {
		return str
	}

	var result strings.Builder
	for i, c := range str {
		if i > 0 && (len(str)-i)%3 == 0 {
			result.WriteRune(',')
		}
		result.WriteRune(c)
	}
	return result.String()
}

func formatBytes(b uint64) string {
	const unit = 1024
	if b < unit {
		return fmt.Sprintf("%d B", b)
	}
	div, exp := uint64(unit), 0
	for n := b / unit; n >= unit; n /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(b)/float64(div), "KMGTPE"[exp])
}

func formatCaptureLine(summaries []CaptureSummary) string {
	if len(summaries) == 0 {
		return "(awaiting)"
	}
	parts := make([]string, 0, len(summaries))
	for _, c := range summaries {
		parts = append(parts, fmt.Sprintf("%s (%s)", c.Description, c.Address))
	}
	return strings.Join(parts, ", ")
}

func formatDuration(d time.Duration) string {
	d = d.Round(time.Second)
	if d < time.Hour {
		return d.String()
	}
	return fmt.Sprintf("%dh%dm", d/time.Hour, d%time.Hour/time.Minute)
}
