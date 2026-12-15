# Albion Online on Android with OpenRadar on PC

This guide connects Albion Online running on Android to OpenRadar on a Windows
or Linux PC. PCAPdroid captures traffic on the phone and sends a PCAP stream
over the local network to OpenRadar. No OpenRadar app needs to be installed on
Android.

## What You Need

- A Windows or Linux PC running an OpenRadar build that supports the Android
  PCAP receiver (see [Build the PC Binary](#build-the-pc-binary) below, or
  download it from [Releases](https://github.com/Nouuu/Albion-Online-OpenRadar/releases)).
- An Android phone with Albion Online and
  [PCAPdroid](https://github.com/emanuele-f/PCAPdroid) installed.
- The phone and the PC on the same Wi-Fi/LAN.
- TCP port `5057` reachable from the phone to the PC.

The game's internet connection stays on the Android network. The PC and phone
only exchange capture data on the LAN.

## Build the PC Binary

There is nothing to build on Android for this mode — you only build (or
download) the desktop binary. Full per-platform guides:
[WINDOWS.md](WINDOWS.md) · [LINUX.md](LINUX.md).

### Required materials

| Requirement | Version | Notes |
|---|---|---|
| Go | 1.27+ | Backend toolchain (`go.mod`). |
| Node.js | 26+ | Builds the web assets (`npm ci` + Tailwind/vendored JS run automatically via the Makefile). |
| GNU Make + bash | current | Build entry point. On Windows use Git Bash. |
| Git | current | To clone the repository. |
| Docker | latest | Recommended (and required on non-native hosts) to cross-build the other OS binary. |
| libpcap dev headers + ALSA dev headers | distro latest | **Linux native build only:** `libpcap-dev` and `libasound2-dev` (Debian/Ubuntu) — the Docker build installs them itself. |
| mingw-w64 GCC + Npcap SDK | SDK 1.16 | **Windows native build only.** The Docker build (`Dockerfile.windows`) downloads the SDK and installs mingw automatically. |

Internet access is needed on the first build for Go modules, npm packages and
Docker images.

### Steps

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar

make build-linux    # Linux binary  -> dist/OpenRadar-linux-amd64
make build-windows  # Windows .exe  -> dist/OpenRadar-windows-amd64.exe (Docker on Linux/macOS)

# Optional: control the Android PCAP-over-TCP receiver (port 5057) at build time
# RELAY=on  (default)  - enable receiver, listens on :5057
# RELAY=off            - disable receiver (can still enable at runtime with -mobile-pcap :5057)
make build-linux RELAY=off
make build-windows RELAY=on
```

Optional — both binaries, platform READMEs and a `checksums-sha256.txt`:

```bash
make all-in-one
```

Verify a download or local build:

```bash
cd dist && sha256sum OpenRadar-linux-amd64 OpenRadar-windows-amd64.exe
```

Runtime prerequisites on the PC (not needed to build): [Npcap](https://npcap.com/)
on Windows; `libpcap` on Linux (see [LINUX.md](LINUX.md) for install and the
`setcap` step).

## 1. Run OpenRadar on the PC

1. Make sure OpenRadar can capture local traffic as usual. On Windows, install
   Npcap if you haven't. On Linux, install the `libpcap` dependency and grant
   capture permission as described in [LINUX.md](LINUX.md).
2. Start OpenRadar.
3. Note the PC LAN address from the `Server: http://<address>:5001 (LAN)` line
   printed in the terminal. Use the same IP as the PCAPdroid destination, but
   with port `5057`.
4. Confirm the terminal shows `Android PCAP receiver: :5057 (TCP)`. If the
   address/port differ, use the values shown.

Example: if the PC LAN address is `192.168.1.20`, the PCAPdroid destination is
`192.168.1.20`, port `5057`.

## 2. Allow the Connection in the PC Firewall

Allow inbound **TCP port `5057`** from your trusted local network in the
Windows or Linux firewall. Apply the rule to the private profile/network and,
where the firewall supports it, restrict the source to the home Wi-Fi/LAN
subnet in use.

Port `5001` is the OpenRadar dashboard; port `5057` is the Android capture
receiver. The phone must be able to reach port `5057` for game packets to be
forwarded.

## 3. Configure PCAPdroid on Android

1. Open PCAPdroid and open the **Dump mode** settings.
2. Choose **TCP Exporter (pcap-over-ip)**. Do not choose UDP Exporter.
3. In the exporter settings, enter the PC LAN IP and port `5057`.
4. Return to the PCAPdroid main screen and start the capture.
5. When Android asks for VPN connection permission, review the request and
   allow it so PCAPdroid can capture local traffic. Android allows only one
   active VPN at a time; stop any other VPN temporarily if needed.

> Menu names or locations can differ slightly between PCAPdroid versions. Make
> sure the selected mode is TCP Exporter/PCAP-over-IP, not a file-export or UDP
> mode.

## 4. Start Playing and Open the Radar

1. Start the capture in PCAPdroid first.
2. Open Albion Online on the phone and log in.
3. Open the OpenRadar dashboard on the PC at `http://localhost:5001`.
4. Wait for game events to arrive. To view the dashboard from the phone browser
   or another device, open the OpenRadar LAN URL on port `5001`.

OpenRadar picks Albion UDP port `5056` packets from the PCAPdroid stream and
ignores everything else. TLS decryption does not need to be enabled in
PCAPdroid.

## Troubleshooting

- **OpenRadar receives no packets:** make sure OpenRadar is running, the
  terminal shows the receiver on port `5057`, and the PCAPdroid destination IP
  is the correct PC LAN IP.
- **PCAPdroid cannot connect:** make sure the phone and PC are on the same
  Wi-Fi/LAN, TCP `5057` is allowed by the firewall, and the router does not
  have client/AP isolation enabled.
- **Capture runs but the radar stays empty:** make sure Albion was opened after
  the capture started and PCAPdroid uses TCP Exporter. Try moving to another
  area or taking an in-game action to generate traffic.
- **Cannot use another VPN:** Android allows only one active VPN. Stop other
  VPNs while using the PCAPdroid capture mode.
- **Dashboard won't open from the phone:** this is separate from capture
  delivery. Use the OpenRadar LAN URL on port `5001`; the phone dashboard is
  not required for capture.

## Limitations and Security

- The OpenRadar receiver does not authenticate senders. Restrict TCP port
  `5057` to your trusted local network and never forward it to the internet.
- PCAPdroid captures traffic on the device, but OpenRadar cannot decrypt
  encrypted game packets. Results remain subject to the protocol and detection
  limits of OpenRadar.
- To disable the Android receiver, run OpenRadar with `-mobile-pcap ""`. For a
  different port, use `-mobile-pcap ":<port>"` and configure the same port in
  PCAPdroid and the firewall.
