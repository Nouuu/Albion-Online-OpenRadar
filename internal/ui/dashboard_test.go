package ui

import (
	"slices"
	"strconv"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
)

func TestCaptureStateMsgUpdatesFields(t *testing.T) {
	d := NewDashboard("v0", 5001, true, nil, nil)
	msg := CaptureStateMsg{
		Active: []CaptureSummary{
			{Description: "Wi-Fi", Address: "192.168.1.42", Category: "wifi"},
			{Description: "Realtek", Address: "192.168.1.10", Category: "ethernet"},
		},
		LanAddresses: []string{"192.168.1.42", "192.168.1.10"},
		Status:       "running",
	}
	updated, _ := d.Update(msg)
	out, ok := updated.(Dashboard)
	if !ok {
		t.Fatal("Update did not return Dashboard")
	}
	if len(out.captureInterfaces) != 2 {
		t.Errorf("captureInterfaces len=%d, want 2", len(out.captureInterfaces))
	}
	if out.captureStatus != "running" {
		t.Errorf("status=%q, want running", out.captureStatus)
	}
	if out.lanServerURL == "" {
		t.Error("lanServerURL not derived from first LAN address")
	}
}

func TestCaptureStateMsgClearsLANUrlsWhenEmpty(t *testing.T) {
	d := NewDashboard("v0", 5001, true, []string{"192.168.1.42"}, nil)
	if d.lanServerURL == "" {
		t.Fatal("expected non-empty lanServerURL after init with LAN address")
	}
	msg := CaptureStateMsg{
		Active:       []CaptureSummary{},
		LanAddresses: nil,
		Status:       "awaiting_interfaces",
	}
	updated, _ := d.Update(msg)
	out, ok := updated.(Dashboard)
	if !ok {
		t.Fatal("Update did not return Dashboard")
	}
	if out.lanServerURL != "" {
		t.Errorf("lanServerURL should be cleared, got %q", out.lanServerURL)
	}
	if out.lanWsURL != "" {
		t.Errorf("lanWsURL should be cleared, got %q", out.lanWsURL)
	}
	if out.captureStatus != "awaiting_interfaces" {
		t.Errorf("status=%q, want awaiting_interfaces", out.captureStatus)
	}
}

func TestFormatCaptureLine(t *testing.T) {
	cases := []struct {
		name string
		in   []CaptureSummary
		want string
	}{
		{"nil", nil, "(awaiting)"},
		{"empty slice", []CaptureSummary{}, "(awaiting)"},
		{"one", []CaptureSummary{{Description: "Wi-Fi", Address: "10.0.0.1"}}, "Wi-Fi (10.0.0.1)"},
		{"two", []CaptureSummary{
			{Description: "Wi-Fi", Address: "10.0.0.1"},
			{Description: "Ethernet", Address: "10.0.0.2"},
		}, "Wi-Fi (10.0.0.1), Ethernet (10.0.0.2)"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := formatCaptureLine(tc.in); got != tc.want {
				t.Errorf("formatCaptureLine(%v) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func sparkRunes(s string) []rune {
	var out []rune
	for _, r := range s {
		if slices.Contains(sparkChars, r) {
			out = append(out, r)
		}
	}
	return out
}

func TestRenderSparkline(t *testing.T) {
	if got := renderSparkline([]uint64{}, ColorPrimary); got != "" {
		t.Errorf("empty data rendered %q, want empty", got)
	}
	if got := sparkRunes(renderSparkline([]uint64{0, 0, 0}, ColorPrimary)); string(got) != "▁▁▁" {
		t.Errorf("all zeros rendered %q, want ▁▁▁", string(got))
	}
	if got := sparkRunes(renderSparkline([]uint64{0, 4, 8}, ColorPrimary)); string(got) != "▁▄█" {
		t.Errorf("0,4,8 rendered %q, want ▁▄█", string(got))
	}
	if got := sparkRunes(renderSparkline([]float64{2.5, 5}, ColorPrimary)); string(got) != "▄█" {
		t.Errorf("2.5,5 rendered %q, want ▄█", string(got))
	}
	long := make([]uint64, sparklineHistory)
	for i := range long {
		long[i] = uint64(i)
	}
	if got := sparkRunes(renderSparkline(long, ColorPrimary)); len(got) != sparklineDisplayLen {
		t.Errorf("%d points rendered %d chars, want %d", len(long), len(got), sparklineDisplayLen)
	}
}

func TestSparklineStats(t *testing.T) {
	d := NewDashboard("v0", 5001, true, nil, nil)
	if got := d.getSparklineStats(nil, ""); !strings.Contains(got, "No data") {
		t.Errorf("nil data = %q, want No data", got)
	}
	if got := d.getSparklineStats([]uint64{3, 1, 2}, "p/s"); !strings.Contains(got, "min: 1  avg: 2  max: 3 p/s") {
		t.Errorf("uint64 stats = %q", got)
	}
	if got := d.getSparklineStatsFloat([]float64{1.5, 0.5}, "MB"); !strings.Contains(got, "min: 0.5  avg: 1.0  max: 1.5 MB") {
		t.Errorf("float64 stats = %q", got)
	}
}

func press(t *testing.T, d Dashboard, k tea.KeyPressMsg) (Dashboard, tea.Cmd) {
	t.Helper()
	updated, cmd := d.Update(k)
	out, ok := updated.(Dashboard)
	if !ok {
		t.Fatalf("Update returned %T, want Dashboard", updated)
	}
	return out, cmd
}

func typed(r rune) tea.KeyPressMsg { return tea.KeyPressMsg{Code: r, Text: string(r)} }

func sized(t *testing.T, d Dashboard, w, h int) Dashboard {
	t.Helper()
	updated, _ := d.Update(tea.WindowSizeMsg{Width: w, Height: h})
	return updated.(Dashboard)
}

// synthetic
func TestViewDeclaresAltScreenInEveryState(t *testing.T) {
	d := NewDashboard("t", 5001, false, nil, nil)
	if !d.View().AltScreen {
		t.Error("AltScreen must be set before the first window size")
	}
	d = sized(t, d, 100, 40)
	if !d.View().AltScreen {
		t.Error("AltScreen must be set once ready")
	}
	d, _ = press(t, d, typed('q'))
	if !d.View().AltScreen {
		t.Error("AltScreen must be set while quitting")
	}
}

// synthetic
func TestQuitKeys(t *testing.T) {
	d := sized(t, NewDashboard("t", 5001, false, nil, nil), 100, 40)
	for _, k := range []tea.KeyPressMsg{typed('q'), {Code: 'c', Mod: tea.ModCtrl}} {
		_, cmd := press(t, d, k)
		if cmd == nil {
			t.Fatalf("%s returned no command", k.String())
		}
		if _, ok := cmd().(tea.QuitMsg); !ok {
			t.Errorf("%s did not quit", k.String())
		}
	}
	d, _ = press(t, d, typed('r'))
	if !d.RestartRequested() {
		t.Error("r must request a restart")
	}
}

// synthetic
func TestResizeAfterReadyResizesViewport(t *testing.T) {
	d := sized(t, NewDashboard("t", 5001, false, nil, nil), 100, 40)
	d = sized(t, d, 120, 50)
	if got := d.viewport.Width(); got != 118 {
		t.Errorf("viewport width = %d, want 118", got)
	}
	if got, want := d.viewport.Height(), d.bodyHeight(); got != want {
		t.Errorf("viewport height = %d, want %d", got, want)
	}
}

// synthetic
func TestSearchFlow(t *testing.T) {
	d := sized(t, NewDashboard("t", 5001, false, nil, nil), 100, 40)
	d, _ = press(t, d, typed('/'))
	d, _ = press(t, d, typed('a'))
	d, _ = press(t, d, typed('b'))
	d, _ = press(t, d, tea.KeyPressMsg{Code: tea.KeyEnter})
	if d.searchQuery != "ab" || d.searching {
		t.Fatalf("after enter: query=%q searching=%v, want \"ab\" false", d.searchQuery, d.searching)
	}
	d, _ = press(t, d, typed('/'))
	d, _ = press(t, d, tea.KeyPressMsg{Code: tea.KeyEscape})
	if d.searchQuery != "" || d.searching {
		t.Errorf("after esc: query=%q searching=%v, want empty false", d.searchQuery, d.searching)
	}
}

// synthetic
func TestTabKeysSwitchTabs(t *testing.T) {
	d := sized(t, NewDashboard("t", 5001, false, nil, nil), 100, 40)
	d, _ = press(t, d, tea.KeyPressMsg{Code: tea.KeyTab})
	if d.currentTab != TabStats {
		t.Errorf("tab: currentTab = %v, want TabStats", d.currentTab)
	}
	d, _ = press(t, d, typed('3'))
	if d.currentTab != TabConfig {
		t.Errorf("3: currentTab = %v, want TabConfig", d.currentTab)
	}
}

// synthetic
func TestZeroValueDashboardViewDoesNotPanic(t *testing.T) {
	_ = Dashboard{}.View()
}

// synthetic
func TestEveryTabFillsTheTerminalWidth(t *testing.T) {
	d := sized(t, NewDashboard("t", 5001, false, nil, nil), 100, 40)
	for _, tab := range []string{"1", "2", "3"} {
		d, _ = press(t, d, typed(rune(tab[0])))
		for i, line := range strings.Split(ansi.Strip(d.View().Content), "\n") {
			if !strings.HasPrefix(line, "╭") && !strings.HasPrefix(line, "│") && !strings.HasPrefix(line, "╰") {
				continue
			}
			if w := lipgloss.Width(strings.TrimRight(line, " ")); w != 100 {
				t.Errorf("tab %s box line %d is %d columns wide, want 100", tab, i, w)
			}
		}
	}
}

// synthetic
func TestPasteReachesTheSearchBox(t *testing.T) {
	d := sized(t, NewDashboard("t", 5001, false, nil, nil), 100, 40)
	d, _ = press(t, d, typed('/'))
	updated, _ := d.Update(tea.PasteMsg{Content: "ab"})
	d = updated.(Dashboard)
	d, _ = press(t, d, tea.KeyPressMsg{Code: tea.KeyEnter})
	if d.searchQuery != "ab" {
		t.Errorf("searchQuery = %q, want \"ab\"", d.searchQuery)
	}
}

// synthetic
func TestEveryTabFitsTheWindowHeight(t *testing.T) {
	for _, sz := range [][2]int{{120, 40}, {100, 30}, {80, 24}, {60, 20}, {140, 50}} {
		d := NewDashboard("t", 5001, false, []string{"192.168.1.42"}, []CaptureSummary{{Description: "Wi-Fi", Address: "192.168.1.42"}})
		for i := range 60 {
			updated, _ := d.Update(LogMsg{Level: "INFO", Tag: "T", Message: strconv.Itoa(i)})
			d = updated.(Dashboard)
		}
		d = sized(t, d, sz[0], sz[1])
		for _, tab := range []string{"1", "2", "3"} {
			d, _ = press(t, d, typed(rune(tab[0])))
			lines := strings.Split(d.View().Content, "\n")
			if len(lines) > sz[1] {
				t.Errorf("%dx%d tab %s renders %d lines, window has %d", sz[0], sz[1], tab, len(lines), sz[1])
			}
		}
	}
}
