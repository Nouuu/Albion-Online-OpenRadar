package capture

import (
	"bytes"
	"net"
	"testing"

	"github.com/google/gopacket"
	"github.com/google/gopacket/layers"
	"github.com/google/gopacket/pcapgo"
)

func makePCAPStream(t *testing.T, srcPort, dstPort layers.UDPPort, payload []byte) []byte {
	t.Helper()

	const snapLen = 65536
	var stream bytes.Buffer
	writer := pcapgo.NewWriter(&stream)
	if err := writer.WriteFileHeader(snapLen, layers.LinkTypeEthernet); err != nil {
		t.Fatalf("write PCAP header: %v", err)
	}

	eth := &layers.Ethernet{SrcMAC: net.HardwareAddr{0, 1, 2, 3, 4, 5}, DstMAC: net.HardwareAddr{6, 7, 8, 9, 10, 11}, EthernetType: layers.EthernetTypeIPv4}
	ip := &layers.IPv4{Version: 4, TTL: 64, SrcIP: net.IPv4(192, 168, 1, 20), DstIP: net.IPv4(192, 168, 1, 30), Protocol: layers.IPProtocolUDP}
	udp := &layers.UDP{SrcPort: srcPort, DstPort: dstPort}
	if err := udp.SetNetworkLayerForChecksum(ip); err != nil {
		t.Fatalf("set UDP checksum layer: %v", err)
	}
	data := gopacket.NewSerializeBuffer()
	err := gopacket.SerializeLayers(data, gopacket.SerializeOptions{ComputeChecksums: true, FixLengths: true}, eth, ip, udp, gopacket.Payload(payload))
	if err != nil {
		t.Fatalf("serialize packet: %v", err)
	}
	if err := writer.WritePacket(gopacket.CaptureInfo{CaptureLength: len(data.Bytes()), Length: len(data.Bytes())}, data.Bytes()); err != nil {
		t.Fatalf("write packet: %v", err)
	}
	return stream.Bytes()
}

func TestReadPCAPStreamForwardsAlbionUDP(t *testing.T) {
	want := []byte("photon-payload")
	stream := makePCAPStream(t, 52000, AlbionPort, want)
	var got [][]byte

	if err := readPCAPStream(bytes.NewReader(stream), func(payload []byte) {
		got = append(got, append([]byte(nil), payload...))
	}); err != nil {
		t.Fatalf("readPCAPStream: %v", err)
	}
	if len(got) != 1 || !bytes.Equal(got[0], want) {
		t.Fatalf("payloads = %q, want [%q]", got, want)
	}
}

func TestReadPCAPStreamIgnoresOtherUDPPorts(t *testing.T) {
	stream := makePCAPStream(t, 52000, 53, []byte("dns"))
	called := false
	if err := readPCAPStream(bytes.NewReader(stream), func([]byte) { called = true }); err != nil {
		t.Fatalf("readPCAPStream: %v", err)
	}
	if called {
		t.Fatal("handler called for non-Albion UDP traffic")
	}
}

func TestReadPCAPStreamRejectsInvalidHeader(t *testing.T) {
	if err := readPCAPStream(bytes.NewReader([]byte("not a pcap")), func([]byte) {}); err == nil {
		t.Fatal("expected invalid PCAP header error")
	}
}
