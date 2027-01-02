//go:build macsmoke

package macsmoke

import (
	"encoding/json"
	"flag"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/require"

	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photonscan"
)

const (
	unblockLine  = "Removing the block macOS puts on this download."
	passwordLine = "Reading the game traffic needs your Mac password. Nothing shows while you type."
	quarantine   = "com.apple.quarantine"
	homeCard     = "en0"
	radarPort    = ":5001"
	radarHost    = "127.0.0.1" + radarPort
	harvestables = "../../internal/photon/testdata/harvestables/batch-spawn.pcap"
)

var zipPath = flag.String("zip", "", "zip made by make build-macos")

type networkCard struct{ Name, Category string }

func TestFreshDownloadCapturesWithSudoPcapDerived(t *testing.T) {
	folder := unzip(t)
	radar := filepath.Join(folder, "OpenRadar")
	run(t, "xattr", "-w", quarantine, "0081;00000000;Safari;", radar)

	output := start(t, folder)

	require.Equal(t, "root", radarProcess(t, "user="))
	require.Equal(t, []networkCard{{Name: homeCard, Category: "ethernet"}}, capturedCards())
	require.Contains(t, output(), unblockLine)
	require.Contains(t, output(), passwordLine)
	require.Error(t, exec.Command("xattr", "-p", quarantine, radar).Run(), "the download flag is still there")
	require.DirExists(t, filepath.Join(folder, "logs", "sessions"))
	requireHarvestablesOnThePage(t)
}

func TestArgumentsReachTheRadarThroughSudoSynthetic(t *testing.T) {
	start(t, unzip(t), "-ip", "192.0.2.1")

	require.Contains(t, radarProcess(t, "args="), "-ip 192.0.2.1")
}

func TestAllowedDownloadCapturesWithoutSudoForAUserWithCaptureRightsPcapDerived(t *testing.T) {
	run(t, "sudo", "sh", "-c", "chmod o+rw /dev/bpf*")
	t.Cleanup(func() { run(t, "sudo", "sh", "-c", "chmod o-rw /dev/bpf*") })
	folder := unzip(t)

	output := start(t, folder, "-ip", homeCardAddress(t).String())

	require.NotEqual(t, "root", radarProcess(t, "user="))
	require.Contains(t, radarProcess(t, "args="), "-ip")
	require.NotContains(t, output(), unblockLine)
	require.NotContains(t, output(), passwordLine)
	requireHarvestablesOnThePage(t)
}

func TestShippedRadarAsksForMacOS13AndSystemLibrariesOnly(t *testing.T) {
	radar := filepath.Join(unzip(t), "OpenRadar")

	require.Contains(t, run(t, "otool", "-l", radar), "minos 13.0")
	libraries := strings.Split(strings.TrimSpace(run(t, "otool", "-L", radar)), "\n")[1:]
	for _, library := range libraries {
		require.Regexp(t, `^\t(/usr/lib/|/System/)`, library)
	}
}

func run(t *testing.T, name string, args ...string) string {
	t.Helper()
	output, err := exec.Command(name, args...).CombinedOutput()
	require.NoError(t, err, "%s %v: %s", name, args, output)
	return string(output)
}

func unzip(t *testing.T) string {
	t.Helper()
	folder := filepath.Join(t.TempDir(), "Open Radar")
	run(t, "ditto", "-x", "-k", *zipPath, folder)
	t.Cleanup(func() { run(t, "sudo", "rm", "-rf", folder) })
	for _, name := range []string{"OpenRadar", "start.command"} {
		info, err := os.Stat(filepath.Join(folder, name))
		require.NoError(t, err)
		require.NotZero(t, info.Mode()&0o111, "%s is not executable", name)
	}
	require.FileExists(t, filepath.Join(folder, "README-macos.txt"))
	return folder
}

func start(t *testing.T, folder string, args ...string) func() string {
	t.Helper()
	require.Eventually(t, radarPortIsFree, time.Minute, time.Second, "the radar port stays taken")
	log, err := os.Create(filepath.Join(t.TempDir(), "output"))
	require.NoError(t, err)
	script := exec.Command(filepath.Join(folder, "start.command"), args...)
	script.Dir = t.TempDir()
	script.Stdout = log
	script.Stderr = log
	require.NoError(t, script.Start())
	output := func() string {
		content, err := os.ReadFile(log.Name())
		require.NoError(t, err)
		return string(content)
	}
	t.Cleanup(func() {
		_ = exec.Command("sudo", "pkill", "-x", "OpenRadar").Run()
		_ = script.Wait()
		t.Log(output())
	})
	require.Eventually(t, capturesOnHomeCard, time.Minute, time.Second, "the radar does not capture on the home card")
	return output
}

func radarPortIsFree() bool {
	listener, err := net.Listen("tcp", radarPort)
	if err != nil {
		return false
	}
	return listener.Close() == nil
}

func capturesOnHomeCard() bool {
	return slices.ContainsFunc(capturedCards(), func(card networkCard) bool { return card.Name == homeCard })
}

func capturedCards() []networkCard {
	answer, err := http.Get("http://" + radarHost + "/api/network/state")
	if err != nil {
		return nil
	}
	defer answer.Body.Close()
	var state struct{ CaptureInterfaces []networkCard }
	if err := json.NewDecoder(answer.Body).Decode(&state); err != nil {
		return nil
	}
	return state.CaptureInterfaces
}

func homeCardAddress(t *testing.T) net.IP {
	t.Helper()
	card, err := net.InterfaceByName(homeCard)
	require.NoError(t, err)
	addresses, err := card.Addrs()
	require.NoError(t, err)
	for _, address := range addresses {
		if ip := address.(*net.IPNet).IP.To4(); ip != nil {
			return ip
		}
	}
	t.Fatal("the home card has no IPv4 address")
	return nil
}

func radarProcess(t *testing.T, column string) string {
	t.Helper()
	process := strings.TrimSpace(run(t, "pgrep", "-x", "OpenRadar"))
	return strings.TrimSpace(run(t, "ps", "-o", column, "-p", process))
}

func requireHarvestablesOnThePage(t *testing.T) {
	t.Helper()
	page, upgrade, err := websocket.DefaultDialer.Dial("ws://"+radarHost+"/ws", nil)
	require.NoError(t, err)
	defer upgrade.Body.Close()
	defer page.Close()
	sendHarvestables(t)
	require.NoError(t, page.SetReadDeadline(time.Now().Add(20*time.Second)))
	var codes []int
	for !slices.Contains(codes, eventcodes.NewSimpleHarvestableObjectList) {
		codes = nextEventCodes(t, page)
	}
}

func nextEventCodes(t *testing.T, page *websocket.Conn) []int {
	t.Helper()
	var batch struct {
		Messages []struct {
			Dictionary struct {
				Parameters struct {
					Event int `json:"252"`
				}
			}
		}
	}
	require.NoError(t, page.ReadJSON(&batch), "no harvestable list reached the page")
	var codes []int
	for _, message := range batch.Messages {
		codes = append(codes, message.Dictionary.Parameters.Event)
	}
	return codes
}

func sendHarvestables(t *testing.T) {
	t.Helper()
	socket, err := net.ListenUDP("udp4", &net.UDPAddr{IP: homeCardAddress(t), Port: 5056})
	require.NoError(t, err)
	defer socket.Close()
	beyondTheRunner := &net.UDPAddr{IP: net.IPv4(192, 0, 2, 1), Port: 5056}
	require.NoError(t, photonscan.Payloads(harvestables, func(payload []byte) {
		_, err := socket.WriteToUDP(payload, beyondTheRunner)
		require.NoError(t, err)
	}))
}
