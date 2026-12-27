# OpenRadar macOS

Building from source: required materials and steps.

## 1. Install dependencies

```bash
# Go 1.27+ and Node.js 26+ are required to build.
# libpcap is needed for packet capture (CGO).
brew install libpcap
```

## 2. Build

macOS binaries can only be built on a macOS host — Apple's EULA blocks
macOS Docker images, so there is no cross-build from Linux/Windows.

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar

make build-darwin
```

This produces two binaries:

- `dist/OpenRadar-darwin-amd64` — Intel Mac
- `dist/OpenRadar-darwin-arm64` — Apple Silicon

## 3. Run

Packet capture on macOS requires root:

```bash
sudo ./dist/OpenRadar-darwin-amd64     # Intel Mac
# or
sudo ./dist/OpenRadar-darwin-arm64    # Apple Silicon
```

The terminal prints `http://localhost:5001` and, when available,
`http://<your-lan-ip>:5001 (LAN)`. Open one in a browser, then launch Albion.

Capture interfaces are picked automatically on first run. To change them,
open the radar in a browser and go to **Settings -> Network**.

## Troubleshooting

| Symptom | Cause & fix |
|---|---|
| `libpcap.dylib: cannot open shared object file` | `brew install libpcap` was not run, or Homebrew isn't on your library path. |
| `permission denied` on capture interfaces | Packet capture needs root on macOS — run with `sudo`. |
| No traffic detected | Make sure an interface is ticked and applied in **Settings -> Network**, and that the page says "Capturing on". No ExitLag/VPN/proxy in the way. |
| Build fails on non-macOS host | `make build-darwin` skips with a message on Linux/Windows — macOS host required. |

## CLI options

```bash
OpenRadar-darwin-amd64 -version       # print version and exit
OpenRadar-darwin-amd64 -ip X.X.X.X    # capture on the interface with this IP, this run only
OpenRadar-darwin-amd64 -dev           # development mode (read files from disk)
```

The radar remembers your interfaces in `network.json`, in the folder you
start it from. Change them in **Settings -> Network**, or by hand if the
Mac has no screen.
