//go:build android

package audio

import (
	"errors"
	"io/fs"
)

// Player is the Android stub: backend alert audio (oto) is not available in
// the gomobile build, so NewPlayer always fails and server.NewAlertAPI
// degrades to a nil player. Audible alerts on Android come from the
// WebView frontend instead.
type Player struct{}

func NewPlayer(soundsFS fs.FS) (*Player, error) {
	_ = soundsFS
	return nil, errors.New("alert audio unavailable on Android (browser plays alerts)")
}

func (p *Player) Play(file string, volume float64) bool { return false }
