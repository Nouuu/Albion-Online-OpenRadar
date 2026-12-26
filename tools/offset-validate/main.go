// offset-validate dumps every NewMob event's (typeId, HP, AP, movespeed) tuple
// from one or more pcap files. Diagnostic-only; prints JSONL to stdout.
package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/nospy/albion-openradar/internal/photon/eventcodes"
	"github.com/nospy/albion-openradar/internal/photonscan"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: offset-validate <pcap> [<pcap>...]")
		os.Exit(2)
	}
	enc := json.NewEncoder(os.Stdout)
	totalEvents := 0
	totalNewMob := 0
	for _, path := range os.Args[1:] {
		err := photonscan.Scan(path, func(m photonscan.Message) {
			if m.Kind != photonscan.KindEvent {
				return
			}
			totalEvents++
			if m.Code != eventcodes.NewMob {
				return
			}
			totalNewMob++
			_ = enc.Encode(map[string]any{
				"source":  path,
				"typeId":  m.Params[1],
				"hp":      m.Params[13],
				"ap":      m.Params[18],
				"ms":      m.Params[11],
				"enchant": m.Params[33],
			})
		})
		if err != nil {
			fmt.Fprintf(os.Stderr, "pcap %s: %v\n", path, err)
		}
	}
	fmt.Fprintf(os.Stderr, "totalEvents=%d totalNewMob=%d\n", totalEvents, totalNewMob)
}
