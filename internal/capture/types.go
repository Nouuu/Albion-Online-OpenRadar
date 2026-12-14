package capture

import "time"

const (
	AlbionPort  = 5056
	SnapLen     = 65536
	Promiscuous = false
	ReadTimeout = 100 * time.Millisecond
)

type PacketHandler func(payload []byte)
