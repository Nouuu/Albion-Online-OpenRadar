package capture

import "time"

const (
	AlbionPort  = 5056
	SnapLen     = 65536
	Promiscuous = false
	ReadTimeout = 100 * time.Millisecond
)

type PacketHandler func(payload []byte)

// SyntheticTunInterfaceName is the name of the synthetic Android TUN
// interface (see pcap_android.go).
const SyntheticTunInterfaceName = "tun0"

// NetworkInterface describes one capturable interface. On desktop it comes
// from libpcap enumeration; on Android a single synthetic entry represents
// the local VPN tunnel.
type NetworkInterface struct {
	Name        string
	Description string
	Address     string
	Device      string
}
