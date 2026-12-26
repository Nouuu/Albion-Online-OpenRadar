package photon

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"strconv"
)

// Hashtable serializes with stringified keys; json.Marshal does not accept
// map[any]any.
type Hashtable map[any]any

func (h Hashtable) MarshalJSONTo(enc *jsontext.Encoder) error {
	out := make(map[string]any, len(h))
	for k, v := range h {
		out[fmt.Sprintf("%v", k)] = v
	}
	return json.MarshalEncode(enc, out)
}

// ByteArray serializes as {"type":"Buffer","data":[...]} because the web
// front-end parses byte arrays assuming the Node.js Buffer shape.
type ByteArray []byte

func (b ByteArray) MarshalJSON() ([]byte, error) {
	const prefix = `{"type":"Buffer","data":[`
	const suffix = `]}`
	out := make([]byte, 0, len(prefix)+len(suffix)+4*len(b))
	out = append(out, prefix...)
	for i, v := range b {
		if i > 0 {
			out = append(out, ',')
		}
		out = strconv.AppendUint(out, uint64(v), 10)
	}
	out = append(out, suffix...)
	return out, nil
}

// The json tags of these three are the WebSocket contract with the web front-end.

type EventData struct {
	Code       byte         `json:"code"`
	Parameters map[byte]any `json:"parameters"`
}

type OperationRequest struct {
	OperationCode byte         `json:"operationCode"`
	Parameters    map[byte]any `json:"parameters"`
}

type OperationResponse struct {
	OperationCode byte         `json:"operationCode"`
	ReturnCode    int16        `json:"returnCode"`
	DebugMessage  string       `json:"debugMessage"`
	Parameters    map[byte]any `json:"parameters"`
}
