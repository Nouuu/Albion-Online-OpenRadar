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
    create: (exeName: string) => string;
}

const platforms: Record<string, PlatformConfig> = {
    windows: {
        exeName: "OpenRadar-windows-amd64.exe",
        platform: "win64",
        readmeFileName: "README-windows.txt",
        create: createWindowsReadme,
    },
    linux: {
        exeName: "OpenRadar-linux-amd64",
        platform: "linux-x64",
        readmeFileName: "README-linux.txt",
        create: createLinuxReadme,
    },
    macos: {
        exeName: "start.command",
        platform: "macos",
        readmeFileName: "README-macos.txt",
        create: createMacosReadme,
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

function createMacosReadme(exeName: string): string {
    return `# OpenRadar v${VERSION} - Albion Online Radar (macOS, experimental)

## About

A single program with every asset embedded. macOS already has the capture
library: there is nothing else to install. The radar reads Albion's network
traffic and draws what it finds in your browser. It never touches the game
client.

This macOS build is experimental. I have no Mac, so it is tested on GitHub's Mac
machines only. If you try it, tell me how it goes:
https://github.com/Nouuu/Albion-Online-OpenRadar/issues/182

## Which file

  OpenRadar-macos-arm64.zip   Mac with an Apple chip (M1 or newer)
  OpenRadar-macos-amd64.zip   Mac with an Intel processor

Apple menu -> About This Mac tells you which one you have.

## Installation

1. Unzip the file. Keep ${exeName} and OpenRadar in the same folder.

2. Double click ${exeName}. The first time, macOS blocks it: open
   System Settings -> Privacy & Security and click Open Anyway.

3. A Terminal window opens. Type your Mac password and press Enter. Nothing
   shows while you type. Reading network traffic needs it, and your account
   must be an administrator.

4. Read the URLs in that window:
   http://localhost:5001                  from this Mac
   http://<your-lan-ip>:5001  (LAN)       from a phone or a second computer

5. Open one of them in a browser, then launch Albion. Already in game? Open the
   map of your zone there, so that the radar knows where you are.

If the macOS firewall asks whether OpenRadar may accept incoming connections,
click Allow. A phone cannot open the page without it.

Your choice of interfaces (network.json) and the logs go in the folder of
${exeName}.

## If Open Anyway is not offered

In Terminal, type cd and a space, drag the folder into the window, press Enter,
then run:

  xattr -d com.apple.quarantine ${exeName}

## Starting without a password

With Wireshark's ChmodBPF package your account may capture, and the radar then
starts without asking. If you started it with the password before, move the
logs folder to the Trash first: it belongs to the administrator and the radar
cannot write in it any more.

## Command-line Options

  ./${exeName} -ip X.X.X.X  Capture on the interface with this IP, this run only

## Nothing is detected

- Open Settings -> Network. At least one interface must be ticked and applied,
  and the page must say "Capturing on".
- Detection often breaks the day Albion ships a patch. Check the releases page
  for a newer build before opening an issue.

## Players do not appear on the radar

That is expected. Albion encrypts live player positions, so the radar cannot
place other players on the map. It detects them, and lists them with their
guild, alliance and gear under "Detected players" on the Radar page. Threat
alerts work from that.

## Prerequisites

- macOS 13 or newer
- An administrator account

## Verification

This program was built from open source code via GitHub Actions CI/CD.
Compare the result of this command with checksums-sha256.txt from the release:

  shasum -a 256 OpenRadar-macos-arm64.zip
  shasum -a 256 OpenRadar-macos-amd64.zip

## Support

GitHub: https://github.com/Nouuu/Albion-Online-OpenRadar

## Technical Details

- Single binary, assets embedded
- Server on port 5001 (HTTP + WebSocket on /ws)
- Captures UDP traffic on port 5056

Built for: macos
`;
}

// Generate README for each platform
for (const config of Object.values(platforms)) {
    const readmePath = path.join(OUTPUT_DIR, config.readmeFileName);
    fs.writeFileSync(readmePath, config.create(config.exeName), "utf8");
    console.log(` ${config.readmeFileName} created`);
}

console.log("\n README generation completed!\n");