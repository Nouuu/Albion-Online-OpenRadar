package capture

import (
	"net"
	"net/netip"
)

func IsRFC1918(addr string) bool {
	ip, err := netip.ParseAddr(addr)
	if err != nil {
		return false
	}
	ip = ip.Unmap()
	return ip.Is4() && ip.IsPrivate()
}

func LANAddresses() []string {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	var found []NetworkInterface
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			ipnet, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			ip4 := ipnet.IP.To4()
			if ip4 == nil {
				continue
			}
			s := ip4.String()
			if IsRFC1918(s) {
				found = append(found, NetworkInterface{Name: iface.Name, Address: s})
			}
		}
	}
	out := make([]string, 0, len(found))
	for _, i := range RankCandidates(found) {
		out = append(out, i.Address)
	}
	return out
}
