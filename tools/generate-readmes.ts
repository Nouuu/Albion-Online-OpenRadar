import fs from "fs";
import path from "path";

// Parse CLI arguments
const args = process.argv.slice(2);

function getArg(name: string): string | null {
    const arg = args.find((a) => a.startsWith(`--${name}=`));
    return arg ? arg.split("=")[1] : null;
}

const OUTPUT_DIR = getArg("output-dir") || "dist";
const VERSION = getArg("version") || getVersionFromPackage();

function getVersionFromPackage(): string {
    try {
        const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));
        return packageJson.version || "dev";
    } catch {
        return "dev";
    }
}

console.log(`\n Generating README files in ${OUTPUT_DIR}/\n`);
console.log(` Version: ${VERSION}`);

// Ensure output directory exists
if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, {recursive: true});
}

// Platform configurations
interface PlatformConfig {
    exeName: string;
    platform: string;
    readmeFileName: string;
}

const platforms: Record<string, PlatformConfig> = {
    windows: {
        exeName: "OpenRadar-windows-amd64.exe",
        platform: "win64",
        readmeFileName: "README-windows.txt",
    },
    linux: {
        exeName: "OpenRadar-linux-amd64",
        platform: "linux-x64",
        readmeFileName: "README-linux.txt",
    },
    darwin: {
        exeName: "OpenRadar-darwin-amd64",
        platform: "darwin-x64",
        readmeFileName: "README-darwin.txt",
    },
};

function createWindowsReadme(exeName: string): string {
    return `# OpenRadar v${VERSION} - Albion Online Radar (Windows)

## About

A single Go binary with every asset embedded. The file is large because it holds
the map of every zone. Npcap is the only thing you install separately. The radar
reads Albion's network traffic and draws what it finds in your browser. It never
touches the game client.

## Installation

1. Install Npcap 1.87 or newer (REQUIRED)
   https://npcap.com/#download
   Keep the default options.

2. Launch ${exeName}
   A terminal window opens with a live dashboard. Leave it running.
   Your choice of interfaces (network.json) and the logs go in the folder the
   radar is started from.

3. Read the URLs at the top of that window
   http://localhost:5001                  from this PC
   http://<your-lan-ip>:5001  (LAN)       from a phone or a second PC

4. Open one of them in a browser.

5. Launch Albion.

Capture interfaces are picked automatically on first run. To change them, open
the radar in a browser and go to Settings -> Network.

## Using ExitLag

ExitLag's default redirection method (WFP) hides Albion's traffic from Npcap,
so the radar sees nothing. In ExitLag open
Settings -> Advanced options -> Redirection method and pick NDIS (legacy).

## Command-line Options

  ${exeName} -version     Show version information
  ${exeName} -ip X.X.X.X  Capture on the interface with this IP, this run only
  ${exeName} -dev         For contributors: read the web files from the source code

## Nothing is detected

- If the radar closes at once with "Failed to enumerate interfaces", Npcap is
  missing. Install it and start the radar again.
- Check Settings -> Network. At least one interface must be ticked and applied,
  and the page must say "Capturing on".
- If you use ExitLag, a VPN or a proxy, see the ExitLag section above.
- Detection often breaks the day Albion ships a patch. Check the releases page
  for a newer build before opening an issue.

## Players do not appear on the radar

That is expected. Albion encrypts live player positions, so the radar cannot
place other players on the map. It detects them, and lists them with their
guild, alliance and gear under "Detected players" on the Radar page. Threat
alerts work from that.

## Prerequisites

- Windows 10/11 (64-bit)
- Npcap 1.87 or newer

## Verification

This binary was built from open source code via GitHub Actions CI/CD.
Verify the integrity using the checksums file:

  certutil -hashfile ${exeName} SHA256

Compare with checksums-sha256.txt from the release.

## Support

GitHub: https://github.com/Nouuu/Albion-Online-OpenRadar

## Technical Details

- Single binary, assets embedded
- Server on port 5001 (HTTP + WebSocket on /ws)
- Captures UDP traffic on port 5056

Built for: win64
`;
}

function createLinuxReadme(exeName: string): string {
    return `# OpenRadar v${VERSION} - Albion Online Radar (Linux)

## About

A single Go binary with every asset embedded. The file is large because it holds
the map of every zone. It needs libpcap, and a sound system for the alert sound.
The radar reads Albion's network traffic and draws what it finds in your browser.
It never touches the game client.

## Installation

1. **Install dependencies** (REQUIRED)

   Ubuntu/Debian:
     sudo apt-get install libpcap0.8 libcap2-bin

   Fedora/RHEL:
     sudo dnf install libpcap libcap

   Arch Linux:
     sudo pacman -S libpcap libcap

   The alert sound uses PulseAudio or PipeWire when one is running. Without
   them, install ALSA. With none of the three, the radar works without sound.

     Ubuntu/Debian: sudo apt-get install libasound2
                    (libasound2t64 on Ubuntu 24.04 and newer)
     Fedora/RHEL:   sudo dnf install alsa-lib
     Arch Linux:    sudo pacman -S alsa-lib

2. **Make executable**
   chmod +x ${exeName}

3. **Grant capture permissions** (choose ONE option)

   Option A - Run as root (simple):
     sudo ./${exeName}

   Option B - Grant the capture capability (recommended, run as normal user):
     # Grant the network capture capability
     sudo setcap cap_net_raw=eip ./${exeName}

     # Verify it was applied (optional)
     getcap ./${exeName}

     # Run as normal user
     ./${exeName}

   Note: a new version or a copy of the file does not have the capability.
   Run setcap again after an update.

4. **Read the URLs at the top of the dashboard**
   http://localhost:5001                  from this machine
   http://<your-lan-ip>:5001  (LAN)       from a phone or a second machine

5. **Open one of them in a browser, then launch Albion.**

Your choice of interfaces (network.json) and the logs go in the folder the radar
is started from.

Capture interfaces are picked automatically on first run. To change them, open
the radar in a browser and go to Settings -> Network.

## Command-line Options

  ./${exeName} -version     Show version information
  ./${exeName} -ip X.X.X.X  Capture on the interface with this IP, this run only
  ./${exeName} -dev         For contributors: read the web files from the source code

## Prerequisites

- Linux 64-bit (x86-64) with glibc 2.34 or newer: Ubuntu 22.04+, Debian 12+,
  Fedora 35+, Arch, etc.
- libpcap installed
- libcap installed (for setcap command)
- Network capture permissions (root or setcap)
- For the alert sound: PulseAudio, PipeWire or ALSA

## Troubleshooting

If you get "libpcap.so.0.8: cannot open shared object file", install libpcap.
If it is installed, your distribution names the library differently. Link it:
  Fedora/RHEL: sudo ln -s /usr/lib64/libpcap.so.1 /usr/lib64/libpcap.so.0.8
  Arch Linux:  sudo ln -s /usr/lib/libpcap.so.1 /usr/lib/libpcap.so.0.8

If Settings -> Network says "Capture not running", or answers "You don't have
permission to perform this capture on that device":
  sudo setcap cap_net_raw=eip ./${exeName}
Then start the radar again.

If setcap is not found, install libcap:
  Ubuntu/Debian: sudo apt-get install libcap2-bin
  Fedora/RHEL:   sudo dnf install libcap
  Arch Linux:    sudo pacman -S libcap

If setcap doesn't work, run as root:
  sudo ./${exeName}

If nothing is detected at all:
  - Check Settings -> Network. At least one interface must be ticked and applied,
    and the page must say "Capturing on".
  - Detection often breaks the day Albion ships a patch. Check the releases page
    for a newer build before opening an issue.

## Players do not appear on the radar

That is expected. Albion encrypts live player positions, so the radar cannot
place other players on the map. It detects them, and lists them with their
guild, alliance and gear under "Detected players" on the Radar page. Threat
alerts work from that.

## Verification

This binary was built from open source code via GitHub Actions CI/CD.
Verify the integrity using the checksums file:

  sha256sum ${exeName}

Compare with checksums-sha256.txt from the release.

## Support

GitHub: https://github.com/Nouuu/Albion-Online-OpenRadar

## Technical Details

- Single binary, assets embedded
- Server on port 5001 (HTTP + WebSocket on /ws)
- Captures UDP traffic on port 5056

Built for: linux-x64
`;
}

function createDarwinReadme(exeName: string): string {
    return `# OpenRadar v${VERSION} - Albion Online Radar (macOS)

## About

A single Go binary with every asset embedded. The file is large because it holds
the map of every zone. It needs libpcap (install via Homebrew). The radar reads
Albion's network traffic and draws what it finds in your browser. It never
touches the game client.

## Installation

1. **Install dependencies** (REQUIRED)

   Install libpcap via Homebrew:

     brew install libpcap

   Go 1.27+ and Node 26+ are needed to build from source.

2. **Build** (macOS host required)

     git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
     cd Albion-Online-OpenRadar
     make build-darwin

   This produces two binaries:

     dist/OpenRadar-darwin-amd64   (Intel Mac)
     dist/OpenRadar-darwin-arm64   (Apple Silicon)

   The embedded web assets are built automatically by the Makefile.

3. **Run** (packet capture needs root on macOS)

     sudo ./dist/OpenRadar-darwin-amd64

   or, on Apple Silicon:

     sudo ./dist/OpenRadar-darwin-arm64

   A terminal window opens with a live dashboard. Leave it running.

4. **Read the URLs at the top of that window**

     http://localhost:5001                  from this Mac
     http://<your-lan-ip>:5001  (LAN)       from a phone or a second Mac

5. **Open one in a browser, then launch Albion.**

Your choice of interfaces (network.json) and the logs go in the folder the
radar is started from.

Capture interfaces are picked automatically on first run. To change them, open
the radar in a browser and go to Settings -> Network.

## Prerequisites

- macOS (Intel or Apple Silicon)
- Homebrew: brew install libpcap
- Go 1.27+ and Node 26+ (to build from source)
- Root/sudo for packet capture (no setcap equivalent on macOS)

## Command-line Options

  ./OpenRadar-darwin-<arch> -version     Show version information
  ./OpenRadar-darwin-<arch> -ip X.X.X.X  Capture on the interface with this IP, this run only
  ./OpenRadar-darwin-<arch> -dev         For contributors: read the web files from the source code

## Nothing is detected

- Check Settings -> Network. At least one interface must be ticked and applied,
  and the page must say "Capturing on".
- If you use a VPN or a proxy, see the README (main repo) for guidance.
- Detection often breaks the day Albion ships a patch. Check the releases page
  for a newer build before opening an issue.

## Players do not appear on the radar

That is expected. Albion encrypts live player positions, so the radar cannot
place other players on the map. It detects them, and lists them with their
guild, alliance and gear under "Detected players" on the Radar page. Threat
alerts work from that.

## Verification

This binary was built from open source code via GitHub Actions CI/CD.
Verify the integrity using the checksums file:

  sha256sum ./OpenRadar-darwin-<arch>

Compare with checksums-sha256.txt from the release.

## Support

GitHub: https://github.com/Nouuu/Albion-Online-OpenRadar

## Technical Details

- Single binary, assets embedded
- Server on port 5001 (HTTP + WebSocket on /ws)
- Captures UDP traffic on port 5056

Built for: darwin
`;
}

// Generate README for each platform
for (const [key, config] of Object.entries(platforms)) {
    const readmePath = path.join(OUTPUT_DIR, config.readmeFileName);
    const content =
        key === "windows"
            ? createWindowsReadme(config.exeName)
            : key === "darwin"
                ? createDarwinReadme(config.exeName)
                : createLinuxReadme(config.exeName);

    fs.writeFileSync(readmePath, content, "utf8");
    console.log(` ${config.readmeFileName} created`);
}

console.log("\n README generation completed!\n");