# OpenRadar on Windows

Download `OpenRadar-windows-amd64.exe` from
[Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases/latest),
or build it yourself with the steps below.

## Runtime Requirements (to run)

| Requirement | Notes |
|---|---|
| Windows 10/11, amd64 | The exe is a 64-bit binary. |
| [Npcap](https://npcap.com/#download) 1.87+ | Packet capture driver. Install it before first run. It must be present at **runtime** on the machine that plays Albion — the exe does not bundle the driver. |
| Albion Online | Running on the same PC (capture is local). |

No other runtime libraries are needed: the web UI, fonts, icons and game data
are embedded in the single exe. Once Albion connects, the radar needs no
internet.

## Build Requirements

| Requirement | Version | Notes |
|---|---|---|
| Go | 1.27+ | Backend toolchain (`go.mod`). |
| Node.js | 26+ | Web assets (`npm ci`, Tailwind CSS, vendors run automatically via the Makefile/Docker build). |
| GNU Make + bash | current | Build entry point. On Windows, use **Git Bash**. |
| Git | current | To clone the repository. |
| Docker | latest | **Recommended** cross-build path on Linux/macOS/WSL2: `Dockerfile.windows` installs mingw-w64 and downloads the Npcap SDK automatically. |
| mingw-w64 GCC (x86-64) | current | **Native Windows build only** (e.g. MSYS2 `mingw-w64-x86_64-gcc`), used as the CGO compiler. |
| Npcap SDK | 1.16 | **Native Windows build only:** provides `pcap.h`/`wpcap.lib` for linking (`%NPCAP_SDK%\Include`, `%NPCAP_SDK%\Lib\x64`). The Docker build downloads it. |

Internet access is needed on the first build for Go modules, npm packages,
Docker images and (Docker path) the Npcap SDK.

## Build Steps

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar
```

Then pick one path:

**Path A — Docker (recommended from Linux/macOS/WSL2):**

```bash
make build-windows   # -> dist/OpenRadar-windows-amd64.exe
```

On a non-Windows host the Makefile automatically uses `Dockerfile.windows`
(node:26 frontend build → golang:1.27 + mingw-w64 + Npcap SDK 1.16 → exe).

**Path B — Native in Git Bash on Windows:**

```bash
# prerequisites in PATH: Go 1.27+, Node 26+, mingw-w64 GCC, GNU Make
export CGO_CFLAGS="-I$NPCAP_SDK/Include"
export CGO_LDFLAGS="-L$NPCAP_SDK/Lib/x64 -lwpcap"
make build-windows   # -> dist/OpenRadar-windows-amd64.exe (CGO_ENABLED=1, GOOS=windows)
```

Set `NPCAP_SDK` to the extracted Npcap SDK directory
(`https://npcap.com/dist/npcap-sdk-1.16.zip`).

Optional — both desktop binaries, platform READMEs and checksums in one go:

```bash
make all-in-one
```

Verify the result (version is injected as `main.Version`/`main.BuildTime`):

```bash
ls -lh dist/OpenRadar-windows-amd64.exe
cd dist && sha256sum OpenRadar-windows-amd64.exe
./OpenRadar-windows-amd64.exe -version   # (in Git Bash or PowerShell)
```

## Run

1. Install [Npcap](https://npcap.com/#download) (default options are fine).
2. Run `OpenRadar-windows-amd64.exe`. The startup banner prints a localhost URL
   and, when available, an `http://<your-lan-ip>:5001 (LAN)` one.
3. Open **http://localhost:5001** in a browser.
4. Launch Albion and play. Interfaces are auto-selected; change them from
   **Settings → Network** in the browser (persisted in `network.json` next to
   the exe).

CLI options: `-version`, `-ip X.X.X.X`, `-dev`, `-mobile-pcap ""` (see
[ANDROID_RELAY.md](ANDROID_RELAY.md)).

## Troubleshooting

- **Nothing is detected:** Npcap installed and the radar restarted afterwards?
  Check **Settings → Network** (at least one interface ticked/applied and a
  "Capturing on" banner). ExitLag/VPN/proxy in the way? ExitLag's WFP
  redirection hides traffic from Npcap — switch it to **NDIS (legacy)**.
- **Build fails with `pcap.h: No such file or directory`:** the Npcap SDK
  headers are missing — use the Docker path, or native-build with
  `CGO_CFLAGS`/`CGO_LDFLAGS` pointing at the SDK as in Path B.
- **`make` not found on Windows:** run the build from Git Bash, which provides
  GNU Make and bash.
- **Detection broke after an Albion patch:** protocol shifts stop every build
  until the parser catches up. Check
  [Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases) for a
  newer version and hard-refresh the page (Ctrl+F5) after upgrading.
