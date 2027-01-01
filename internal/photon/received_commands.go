package photon

const maxReceivedCommands = 4096

type reliableCommand struct {
	connection uint32
	sender     uint16
	channel    byte
	number     uint32
}

type receivedCommands struct {
	known  map[reliableCommand]struct{}
	latest []reliableCommand
}

func (r *receivedCommands) isRepeat(command reliableCommand) bool {
	if _, known := r.known[command]; known {
		return true
	}
	if len(r.latest) == maxReceivedCommands {
		delete(r.known, r.latest[0])
		r.latest = r.latest[1:]
	}
	r.known[command] = struct{}{}
	r.latest = append(r.latest, command)
	return false
}
