# OpenRadar on Linux

Download `OpenRadar-linux-amd64` from
[Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases/latest),
or build it yourself with the steps below.

## Runtime Requirements (to run)

| Requirement | Debian/Ubuntu | Arch | Notes |
|---|---|---|---|
| libpcap (runtime) | `libpcap0.8` | `libpcap` | Packet capture. |
| ALSA (runtime) | `libasound2` | `alsa-lib` | Alert sounds. PulseAudio/PipeWire is used first when present. |
| Capture permission | — | — | Grant `cap_net_raw` once (step 2 under [Run](#run)); no root needed afterwards. |

```bash
sudo apt install libpcap0.8 libasound2   # Debian, Ubuntu
sudo pacman -S libpcap alsa-lib          # Arch
```

No other runtime libraries are needed: the web UI, fonts, icons and game data
are embedded in the single binary. Once Albion connects, the radar needs no
internet.

## Build Requirements

| Requirement | Version | Notes |
|---|---|---|
| Go | 1.27+ | Backend toolchain (`go.mod`). |
| Node.js | 26+ | Web assets (`npm ci`, Tailwind CSS, vendors run automatically via the Makefile/Docker build). |
| GNU Make + bash | current | Build entry point. |
| Git | current | To clone the repository. |
| C compiler (gcc) + `make` | current | CGO is enabled for the capture/audio bindings. Debian/Ubuntu: `build-essential`. |
| libpcap **dev** headers | distro latest | Debian/Ubuntu: `libpcap-dev`. The Docker build installs it automatically. |
| ALSA **dev** headers | distro latest | Debian/Ubuntu: `libasound2-dev`. The Docker build installs it automatically. |
| Docker | latest | Optional: cross-build from macOS/Windows, or a reproducible Linux build via `Dockerfile.linux`. |

Internet access is needed on the first build for Go modules, npm packages and
Docker images.

## Build Steps

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar
```

**Native build (on Linux):**

```bash
# Debian/Ubuntu
sudo apt install build-essential libpcap-dev libasound2-dev
# Arch: sudo pacman -S base-devel libpcap alsa-lib

make build-linux     # -> dist/OpenRadar-linux-amd64 (CGO_ENABLED=1, GOOS=linux, GOARCH=amd64)
```

`make build-linux` first runs `frontend-assets` (`npm ci`, CSS and vendor
build) and then `go build` with version ldflags. If your libpcap is installed
under a custom prefix (for example `~/tools/libpcap/root`), point CGO at it:

```bash
export CGO_CPPFLAGS="-I$HOME/tools/libpcap/root/usr/include"
export CGO_LDFLAGS="-L$HOME/tools/libpcap/root/usr/lib/x86_64-linux-gnu"
make build-linux
```

**Docker build (any host OS — also the path used on macOS/Windows):**

```bash
docker build -f Dockerfile.linux -o dist/ \
  --build-arg VERSION=2.3.0 --build-arg BUILD_TIME=2026-01-01T00:00:00Z .
# -> dist/OpenRadar-linux-amd64
```

Optional — both desktop binaries, platform READMEs and checksums in one go:

```bash
make all-in-one
```

Verify the result (version is injected as `main.Version`/`main.BuildTime`):

```bash
ls -lh dist/OpenRadar-linux-amd64
sha256sum dist/OpenRadar-linux-amd64
./dist/OpenRadar-linux-amd64 -version
```

## Run

```bash
# 1. Make the binary executable
chmod +x dist/OpenRadar-linux-amd64

# 2. Capture without root (once; re-run after replacing the binary)
sudo setcap cap_net_raw=eip ./dist/OpenRadar-linux-amd64

# 3. Run
./dist/OpenRadar-linux-amd64
```

The startup banner prints a localhost URL and, when available, an
`http://<your-lan-ip>:5001 (LAN)` one. Open **http://localhost:5001**, then
launch Albion. Interfaces are auto-selected; change them from
**Settings → Network** in the browser (persisted in `network.json` next to the
binary).

CLI options: `-version`, `-ip X.X.X.X`, `-dev`, `-mobile-pcap ""` (see
[ANDROID_RELAY.md](ANDROID_RELAY.md)).

<details>
<summary><code>libpcap.so.0.8: cannot open shared object file</code></summary>

Your distribution ships a different soname. Link it:

```bash
sudo ln -s /usr/lib/libpcap.so.1 /usr/lib/libpcap.so.0.8
# or, if that file does not exist
sudo ln -s /usr/lib/libpcap.so /usr/lib/libpcap.so.0.8
```

</details>

## Troubleshooting

- **Nothing is detected:** libpcap installed and the radar restarted
  afterwards? `setcap` applied (or running as root)? Check **Settings →
  Network** (at least one interface ticked/applied and a "Capturing on"
  banner). ExitLag/VPN/proxy in the way can also hide traffic.
- **Build fails with `pcap.h: No such file or directory`:** install
  `libpcap-dev`, or use the Docker build, or set `CGO_CPPFLAGS`/`CGO_LDFLAGS`
  to your libpcap prefix as shown above.
- **Detection broke after an Albion patch:** protocol shifts stop every build
  until the parser catches up. Check
  [Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases) for a
  newer version and hard-refresh the page (Ctrl+F5) after upgrading.
