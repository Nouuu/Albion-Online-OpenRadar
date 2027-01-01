package photon

import (
	"encoding/binary"
	"time"
)

const (
	photonHeaderLength   = 12
	commandHeaderLength  = 12
	fragmentHeaderLength = 20

	// Caps reassembly memory at ~64 × 1 MB per parser under packet loss.
	maxPendingSegments = 64
)

const (
	cmdSendReliable   = byte(6)
	cmdSendUnreliable = byte(7)
	cmdSendFragment   = byte(8)
)

const (
	msgRequest     = byte(2)
	msgResponse    = byte(3)
	msgEvent       = byte(4)
	msgResponseAlt = byte(7)
	msgEncrypted   = byte(131)
)

type segmentedPackage struct {
	totalLength  int
	bytesWritten int
	payload      []byte
	createdAt    time.Time
	// seenOffsets deduplicates repeated fragments under UDP loss/retransmit.
	// Without it, a duplicate fragment would bump bytesWritten twice and
	// trigger premature completion with a partially zeroed payload.
	seenOffsets map[int]struct{}
}

type PhotonParser struct {
	pendingSegments map[uint32]*segmentedPackage
	received        receivedCommands

	OnEvent      func(*EventData)
	OnRequest    func(*OperationRequest)
	OnResponse   func(*OperationResponse)
	OnEncrypted  func()
	OnParseError func(reason string, payloadLen int)
}

func NewPhotonParser(
	onEvent func(*EventData),
	onRequest func(*OperationRequest),
	onResponse func(*OperationResponse),
) *PhotonParser {
	return &PhotonParser{
		pendingSegments: make(map[uint32]*segmentedPackage),
		received:        receivedCommands{known: make(map[reliableCommand]struct{})},
		OnEvent:         onEvent,
		OnRequest:       onRequest,
		OnResponse:      onResponse,
	}
}

func (p *PhotonParser) ReceivePacket(payload []byte) bool {
	if len(payload) < photonHeaderLength {
		if p.OnParseError != nil {
			p.OnParseError("payload shorter than photon header", len(payload))
		}
		return false
	}
	// peerId(2), flags(1), commandCount(1), timestamp(4), challenge(4)
	flags := payload[2]
	commandCount := int(payload[3])
	offset := photonHeaderLength

	if flags == 1 {
		if p.OnEncrypted != nil {
			p.OnEncrypted()
		}
		return false
	}

	for range commandCount {
		var ok bool
		offset, ok = p.handleCommand(payload, offset)
		if !ok {
			if p.OnParseError != nil {
				p.OnParseError("handleCommand failed", len(payload))
			}
			return false
		}
	}
	return true
}

func (p *PhotonParser) handleCommand(src []byte, offset int) (int, bool) {
	if !available(src, offset, commandHeaderLength) {
		return offset, false
	}
	// cmdType(1), channelId(1), commandFlags(1), reserved(1), length(4), reliableSequenceNumber(4)
	cmdType := src[offset]
	command := reliableCommand{
		connection: binary.BigEndian.Uint32(src[8:]),
		sender:     binary.BigEndian.Uint16(src),
		channel:    src[offset+1],
		number:     binary.BigEndian.Uint32(src[offset+8:]),
	}
	bodyLen := int(binary.BigEndian.Uint32(src[offset+4:])) - commandHeaderLength
	offset += commandHeaderLength
	if !available(src, offset, bodyLen) {
		return offset, false
	}
	body := src[offset : offset+bodyLen]
	offset += bodyLen

	isReliable := cmdType == cmdSendReliable || cmdType == cmdSendFragment
	if isReliable && p.received.isRepeat(command) {
		return offset, true
	}

	switch cmdType {
	case cmdSendUnreliable:
		if len(body) < 4 {
			return offset, false
		}
		p.handleSendReliable(body[4:])
	case cmdSendReliable:
		p.handleSendReliable(body)
	case cmdSendFragment:
		p.handleSendFragment(body)
	}
	return offset, true
}

func (p *PhotonParser) handleSendReliable(body []byte) {
	if len(body) < 2 {
		return
	}
	msgType, data := body[1], body[2:] // body[0] is the signal byte

	switch msgType {
	case msgEncrypted:
		if p.OnEncrypted != nil {
			p.OnEncrypted()
		}
	case msgRequest:
		if req, err := DeserializeRequest(data); err == nil && p.OnRequest != nil {
			p.OnRequest(req)
		}
	case msgResponse, msgResponseAlt:
		if resp, err := DeserializeResponse(data); err == nil && p.OnResponse != nil {
			p.OnResponse(resp)
		}
	case msgEvent:
		if ev, err := DeserializeEvent(data); err == nil && p.OnEvent != nil {
			p.OnEvent(ev)
		}
	}
}

func (p *PhotonParser) handleSendFragment(body []byte) {
	if len(body) < fragmentHeaderLength {
		return
	}
	// startSeq(4), fragmentCount(4), fragmentNumber(4), totalLength(4), fragmentOffset(4)
	startSeq := binary.BigEndian.Uint32(body)
	totalLen := int(binary.BigEndian.Uint32(body[12:]))
	fragOffset := int(binary.BigEndian.Uint32(body[16:]))
	data := body[fragmentHeaderLength:]
	if totalLen < 0 || totalLen > maxArraySize*16 {
		return
	}

	seg, ok := p.pendingSegments[startSeq]
	if !ok {
		p.evictIfFull()
		seg = &segmentedPackage{
			totalLength: totalLen,
			payload:     make([]byte, totalLen),
			createdAt:   time.Now(),
			seenOffsets: make(map[int]struct{}),
		}
		p.pendingSegments[startSeq] = seg
	}

	end := fragOffset + len(data)
	if _, dup := seg.seenOffsets[fragOffset]; !dup && fragOffset >= 0 && end <= len(seg.payload) {
		copy(seg.payload[fragOffset:end], data)
		seg.bytesWritten += len(data)
		seg.seenOffsets[fragOffset] = struct{}{}
	}

	if seg.bytesWritten >= seg.totalLength {
		delete(p.pendingSegments, startSeq)
		p.handleSendReliable(seg.payload)
	}
}

func (p *PhotonParser) evictIfFull() {
	if len(p.pendingSegments) < maxPendingSegments {
		return
	}
	var oldestKey uint32
	var oldestTime time.Time
	first := true
	for k, v := range p.pendingSegments {
		if first || v.createdAt.Before(oldestTime) {
			oldestKey = k
			oldestTime = v.createdAt
			first = false
		}
	}
	delete(p.pendingSegments, oldestKey)
}

func available(src []byte, offset, count int) bool {
	return count >= 0 && offset >= 0 && len(src)-offset >= count
}
