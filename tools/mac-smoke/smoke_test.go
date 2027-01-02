//go:build macsmoke

package macsmoke

import (
	"encoding/json"
	"errors"
	"flag"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/gopacket"
	"github.com/google/gopacket/layers"
	"github.com/google/gopacket/pcap"
	"github.com/google/gopacket/pcapgo"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/require"

	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
)

const (
	unblockLine  = "Removing the block macOS puts on this download."
	passwordLine = "Reading the game traffic needs your Mac password. Nothing shows while you type."
	quarantine   = "com.apple.quarantine"
	radarHost    = "127.0.0.1:5001"
	harvestables = "../../internal/photon/testdata/harvestables/batch-spawn.pcap"
)

var zipPath = flag.String("zip", "", "zip made by make build-macos")

type networkCard struct{ Name string }

func TestFreshDownloadCapturesWithSudoPcapDerived(t *testing.T) {
	logNetworkCards(t)
	folder := unzip(t)
	radar := filepath.Join(folder, "OpenRadar")
	run(t, "xattr", "-w", quarantine, "0081;00000000;Safari;", radar)

	said := start(t, folder)

	require.Equal(t, "root", radarUser(t))
	require.Contains(t, said(), unblockLine)
	require.Contains(t, said(), passwordLine)
	require.Error(t, exec.Command("xattr", "-p", quarantine, radar).Run(), "the download flag is still there")
	require.DirExists(t, filepath.Join(folder, "logs", "sessions"))
	requireHarvestablesOnThePage(t)
}

func TestAllowedDownloadCapturesWithoutSudoForAUserWithCaptureRightsPcapDerived(t *testing.T) {
	run(t, "sudo", "sh", "-c", "chmod o+rw /dev/bpf*")
	t.Cleanup(func() { run(t, "sudo", "sh", "-c", "chmod o-rw /dev/bpf*") })
	folder := unzip(t)

	said := start(t, folder)

	require.NotEqual(t, "root", radarUser(t))
	require.NotContains(t, said(), unblockLine)
	require.NotContains(t, said(), passwordLine)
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
	folder := t.TempDir()
	run(t, "ditto", "-x", "-k", *zipPath, folder)
	t.Cleanup(func() { run(t, "sudo", "rm", "-rf", folder) })
	for _, name := range []string{"OpenRadar", "start.command"} {
		info, err := os.Stat(filepath.Join(folder, name))
		require.NoError(t, err)
		require.NotZero(t, info.Mode()&0o111, "%s is not executable", name)
	}
	return folder
}

func start(t *testing.T, folder string) func() string {
	t.Helper()
	require.Eventually(t, radarPortIsFree, time.Minute, time.Second, "port 5001 stays taken")
	output, err := os.Create(filepath.Join(t.TempDir(), "output"))
	require.NoError(t, err)
	script := exec.Command(filepath.Join(folder, "start.command"), "-ip", homeAddress(t).String())
	script.Dir = t.TempDir()
	script.Stdout = output
	script.Stderr = output
	require.NoError(t, script.Start())
	said := func() string {
		content, err := os.ReadFile(output.Name())
		require.NoError(t, err)
		return string(content)
	}
	t.Cleanup(func() {
		_ = exec.Command("sudo", "pkill", "-x", "OpenRadar").Run()
		_ = script.Wait()
		t.Log(said())
	})
	require.Eventually(t, capturesOnEn0, time.Minute, time.Second, "the radar does not capture on en0")
	return said
}

func radarPortIsFree() bool {
	listener, err := net.Listen("tcp", ":5001")
	if err != nil {
		return false
	}
	return listener.Close() == nil
}

func capturesOnEn0() bool {
	answer, err := http.Get("http://" + radarHost + "/api/network/state")
	if err != nil {
		return false
	}
	defer answer.Body.Close()
	var state struct{ CaptureInterfaces []networkCard }
	if err := json.NewDecoder(answer.Body).Decode(&state); err != nil {
		return false
	}
	return slices.Contains(state.CaptureInterfaces, networkCard{Name: "en0"})
}

func homeAddress(t *testing.T) net.IP {
	t.Helper()
	card, err := net.InterfaceByName("en0")
	require.NoError(t, err)
	addresses, err := card.Addrs()
	require.NoError(t, err)
	for _, address := range addresses {
		if ip := address.(*net.IPNet).IP.To4(); ip != nil {
			return ip
		}
	}
	t.Fatal("en0 has no IPv4 address")
	return nil
}

func radarUser(t *testing.T) string {
	t.Helper()
	process := strings.TrimSpace(run(t, "pgrep", "-x", "OpenRadar"))
	return strings.TrimSpace(run(t, "ps", "-o", "user=", "-p", process))
}

func requireHarvestablesOnThePage(t *testing.T) {
	t.Helper()
	page, upgrade, err := websocket.DefaultDialer.Dial("ws://"+radarHost+"/ws", nil)
	require.NoError(t, err)
	defer upgrade.Body.Close()
	defer page.Close()
	sendHarvestables(t)
	require.NoError(t, page.SetReadDeadline(time.Now().Add(20*time.Second)))
	for !slices.Contains(nextEventCodes(t, page), eventcodes.NewSimpleHarvestableObjectList) {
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
	wire, err := net.ListenUDP("udp4", &net.UDPAddr{IP: homeAddress(t), Port: 5056})
	require.NoError(t, err)
	defer wire.Close()
	file, err := os.Open(harvestables)
	require.NoError(t, err)
	defer file.Close()
	packets, err := pcapgo.NewReader(file)
	require.NoError(t, err)
	elsewhere := &net.UDPAddr{IP: net.IPv4(192, 0, 2, 1), Port: 5056}
	for {
		data, _, err := packets.ReadPacketData()
		if errors.Is(err, io.EOF) {
			return
		}
		require.NoError(t, err)
		packet := gopacket.NewPacket(data, layers.LayerTypeEthernet, gopacket.Default)
		datagram, ok := packet.Layer(layers.LayerTypeUDP).(*layers.UDP)
		if !ok {
			continue
		}
		_, err = wire.WriteToUDP(datagram.Payload, elsewhere)
		require.NoError(t, err)
	}
}

func logNetworkCards(t *testing.T) {
	t.Helper()
	cards, err := pcap.FindAllDevs()
	require.NoError(t, err)
	for _, card := range cards {
		t.Logf("card name=%q description=%q flags=%#x addresses=%v", card.Name, card.Description, card.Flags, card.Addresses)
	}
}
