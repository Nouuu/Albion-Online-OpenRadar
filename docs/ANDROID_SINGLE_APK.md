# OpenRadar Android APK (single file, GoMobile + local VPN)

One APK that runs **all of OpenRadar on the phone** — no PC, no PCAPdroid, no
Npcap/libpcap:

- The same Go core as the desktop build (HTTP/WebSocket server, Photon parser,
  embedded web UI) is bound with **GoMobile** into an AAR containing native
  `.so` libraries.
- Capture goes through the **Android local VPN** (`VpnService`, no root/libpcap
  and no external VPN server): a TUN interface receives a copy of the device's
  IP traffic; the native **zdtun** library (C, vendored in
  `android/app/src/main/cpp/zdtun/`, LGPLv3) forwards packets out through
  `protect()`ed sockets and copies **UDP port 5056** payloads (both directions)
  via a JNI callback into the Go Photon parser.
- The UI is a fullscreen WebView loading the Go server at
  `http://127.0.0.1:5001` — the Radar, Players, Resources, Enemies, Chests,
  Ignore List and Settings pages are **exactly the same** as on desktop. The
  server binds to loopback only and is never exposed to the LAN/internet.

The old mode (PC + PCAPdroid) is still supported; see
[ANDROID_RELAY.md](ANDROID_RELAY.md). Full design:
[spec](superpowers/specs/2026-12-15-android-apk-gomobile-design.md).

```
Android (Java)                      Native (libopenradar_tun.so)   Go (AAR via gomobile)
MainActivity (WebView)              zdtun: parse IP, forward       mobilecore/appcore:
TunService (VpnService) ──fd int──▶ UDP/TCP via protected socket,  photon → WS → HTTP :5001
  establish() TUN                   observe UDP :5056 (2 ways)     (loopback 127.0.0.1 only)
  protectSocket(fd) ◀── callback ──▶ payload ──JNI──▶ TunService ──▶ core.handlePacket()
```

## Required Materials (Build)

| Requirement | Version | Notes |
|---|---|---|
| Go | 1.27+ | Same as the desktop build (`go.mod`). |
| Node.js | 26+ | Builds web assets (`make assets` runs `npm ci`, Tailwind CSS, vendored JS/fonts and game-data compression automatically). |
| JDK | 17 or 21 | Gradle wrapper 8.9 / Android Gradle Plugin 8.7.3. Gradle 8.9 does **not** support JDK 25+. |
| GNU Make + bash | current | Build entry point (`Makefile`). |
| Git | current | To clone the repository. |
| Android SDK | platform `android-35`, build-tools `35.0.0`, platform-tools | Installed via `sdkmanager`. |
| Android NDK | 26.3.11579264 | gomobile links the Go `.so` libraries with it; ndk-build compiles `libopenradar_tun.so` (zdtun) with it. |
| gomobile + gobind | latest | `make install-mobile-tools`, then `gomobile init` once. Newer gomobile requires `gobind` as a `go.mod` tool dependency (already pinned). |
| Internet access | — | First build only: Go modules, npm packages, Gradle/Android dependencies, SDK packages. |

Runtime (to *use* the APK, nothing to build): an Android phone/tablet on
**Android 8.0 (API 26) or newer** with Albion Online installed. Only one VPN
can be active at a time, so stop any other VPN while using OpenRadar.

Toolchains can live anywhere on `PATH`; for example they can be kept in
`~/tools/` (`go/`, `jdk17/`, `gradle/`, `node/`, `android-sdk/` symlinks or
extracts) and exported as shown in step 2 below.

## Build Steps

### 1. Clone the repository

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar
```

### 2. Point the environment at your toolchains

Adjust to where you installed them (example layout under `~/tools/`):

```bash
export ANDROID_HOME=$HOME/tools/android-sdk   # SDK dir containing platforms/android-35 + an NDK
export ANDROID_SDK_ROOT=$ANDROID_HOME
export JAVA_HOME=$HOME/tools/jdk17
export PATH=$HOME/tools/go/bin:$JAVA_HOME/bin:$HOME/tools/node/bin:$HOME/go/bin:$PATH
```

### 3. Install Android SDK packages (once)

If `sdkmanager` is not present yet, install the
[Android command-line tools](https://developer.android.com/tools/sdkmanager)
first, then accept licenses and install the required packages:

```bash
yes | $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --licenses
$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager \
  "platforms;android-35" "build-tools;35.0.0" "platform-tools" \
  "ndk;26.3.11579264"
```

### 4. Install gomobile/gobind (once)

```bash
make install-mobile-tools   # gomobile + gobind install, go get -tool gobind, gomobile init
```

### 5. Build the APK

```bash
make build-apk
# -> dist/OpenRadar-android-<version>-<abi>.apk  (debug build, one APK per ABI,
#    signed with the debug key, installable as-is)
```

The build now produces **one APK per ABI** (`arm64-v8a`, `armeabi-v7a`,
`x86_64`) instead of a single fat APK. Each file only carries the native
libraries for its own ABI, so each download is ~227 MB instead of ~600 MB+.

For a release build:

```bash
make build-apk RELEASE=1
```

An installable release build needs a signing key. Create
`android/keystore.properties` (already git-ignored) at the `android/` root:

```properties
storeFile=keystore.jks
storePassword=secret
keyAlias=openradar
keyPassword=secret
```

The `storeFile` path is resolved relative to `android/`, so `keystore.jks`
lives next to `keystore.properties`. Without it, the release build falls back
to the debug key and still produces an installable APK.

> Each split APK is ~227 MB (down from ~600 MB+ for one fat APK containing all
> three ABIs). The embedded web assets (`web/images`, ~257 MB) are compiled into
> the Go binary once per ABI. For a slim APK for modern phones only, limit
> `-target=android/arm64` in the gomobile step — then only `arm64-v8a` is
> built.

Manual build without the Makefile (the same steps `make build-apk` performs):

```bash
make assets                                     # .gz files for go:embed
gomobile bind -target=android/arm64,android/arm,android/amd64 -androidapi 26 \
  -ldflags "-s -w -X github.com/nospy/albion-openradar/mobilecore.Version=2.4.1 \
    -X github.com/nospy/albion-openradar/mobilecore.BuildTime=2026-01-01T00:00:00Z" \
  -o android/app/libs/mobilecore.aar ./mobilecore
make restore-assets
cd android && ./gradlew assembleRelease
```

Quick verification of a build:

```bash
$ANDROID_HOME/build-tools/35.0.0/aapt2 dump badging \
  dist/OpenRadar-android-*.apk | head -5
$ANDROID_HOME/build-tools/35.0.0/apksigner verify dist/OpenRadar-android-*.apk
sha256sum dist/OpenRadar-android-<version>-<abi>.apk
```

## Install & Use

```bash
adb install dist/OpenRadar-android-<version>-<abi>.apk
# or copy the APK for your phone's ABI to the phone and open it from a file manager
# (allow "install from unknown sources" for that file manager first).
# Choose the right ABI: arm64-v8a for most modern phones, armeabi-v7a for older 32-bit,
# x86_64 for emulators.
```

1. Open **OpenRadar**. The Go server starts automatically; wait for the WebView
   to show the radar. The top status bar shows `HTTP ●` and the packet count.
2. The VPN **starts automatically** when the app opens: on first launch the
   Android VPN connection dialog appears — tap **Allow**. Android allows only
   one active VPN — stop any other VPN first if one is running.
3. Open **Albion Online** and log in as usual. Game traffic flows through this
   app's TUN; its UDP 5056 payloads feed the radar while the game connection
   stays intact.
4. The radar fills in the WebView. Alert sounds are played by the WebView, not
   the backend.
5. The VPN keeps running while the app is in the background/PiP. To stop it,
   close the app or swipe it away from Recents — core and VPN shut down with it.

> Battery: a userspace VPN uses more power than passive capture on a PC. That
> is expected.

## Features & Limitations

Same as desktop: resources, mobs, player list (guild/gear/IP detection —
**positions stay encrypted by Albion**, as on PC), zones, mists, dungeons,
fishing, chests, per-zone alerts, ignore list, logging & recording settings.

Android-specific:

- **DNS: ISP / DNS: Publik** picker in the top bar (the second label is shown
  in the app as `DNS: Publik`, i.e. Public). Default **DNS: ISP**: the
  Builder only installs a virtual DNS `10.215.173.2`, then the native tunnel
  `DNAT`s queries to the real resolver of the network currently in use
  (detected from the non-VPN network's `LinkProperties`) — so it keeps working
  on ISPs that block public resolvers. **DNS: Publik** (Public) installs
  `8.8.8.8`/`1.1.1.1` in the Builder directly (previous behaviour). The choice
  is saved and applies after the app is closed and reopened; if no ISP resolver
  is found, ISP mode automatically falls back to public DNS.
- The VPN runs automatically as long as the app is not removed from Recents
  (foreground service; continues in background/PiP). Screen rotation does not
  drop the tunnel. The connection type in use is the current physical
  connection: the best underlying network (Wi-Fi/cellular data/ethernet,
  mirroring PCAPdroid's `UnderlyingNetworkTracker`) is attached to the Builder
  via `setUnderlyingNetworks`, shown in the status bar (e.g. `VPN on (Wi-Fi)`),
  and underlying-network changes while the tunnel runs update the ISP-mode DNS
  resolver without restarting the tunnel.
- The **PiP Mode** and **Fullscreen** buttons in the web header appear as in
  Chrome. WebView has no Fullscreen/PiP web API, so the app injects a bridge
  `window.OpenRadarNative`: clicking Fullscreen hides the app control bar
  (immersive), clicking PiP puts the activity into real Android PiP. Button
  labels are synced back to the web when the mode changes (including exiting
  PiP via the system controls). App PiP mirrors browser PiP: a square 1:1
  window showing only the radar map (header/sidebar/panels/player list hidden
  via the `openradar-native-pip` class), so the map fills the PiP window.
- **Settings → Network** shows a single synthetic interface
  `tun0 — VPN local (TUN)`; selecting it does not affect VPN capture.
- Pcap recording records raw IP packets from the TUN (`LinkTypeRaw`); the
  native side only reports raw packets while recording is active.
- TCP/UDP/ICMP forwarding (IPv4+IPv6) is handled by zdtun (the same library
  PCAPdroid uses): its TCP convention relies on system sockets for
  retransmission, so the internet keeps working while the VPN is on.
  Fragmented IP packets are dropped (zdtun does no reassembly).
- The HTTP server binds to `127.0.0.1:5001` only — the dashboard cannot be
  opened from other devices (and does not need to be; the radar runs on the
  same phone).

iOS shares the same design: Go core bound via gomobile, WKWebView UI, local VPN
for capture. See [docs/IOS.md](IOS.md) for the iPhone/iPad build guide.

## Troubleshooting

| Symptom | Cause & fix |
|---|---|
| VPN dialog does not appear / was denied | Per-app VPN permission in Android Settings can be revoked by the system; close and reopen the app and tap Allow. After a denial the app does not ask again until reopened. |
| "another VPN active" / establish failed | Another VPN/proxy is still active. Android allows exactly one; disable it first. |
| Radar empty, `pkts` counter in the bar does not rise | Albion was opened before the VPN became active, or the VPN was not allowed. Close the app → reopen it (VPN auto-starts) → reopen Albion. |
| Counter rises but radar stays empty | 5056 payloads arrive but do not decode: check whether Albion was patched (protocol shift) — same limitation as desktop. Check `err` in the status bar. |
| WebView "Server not ready" | Port 5001 conflicts with another app, or the core failed to start (see logcat, tag `OpenRadarMain`). |
| Internet dies while the VPN is on, radar empty | Tunnel forwarding problem. Check logcat tags `OpenRadarTun`/`zdtun` and whether `libopenradar_tun.so` failed to load (`UnsatisfiedLinkError`). |
| Internet dies on networks that block public DNS (8.8.8.8/1.1.1.1) | Select **DNS: ISP** in the top bar (default), then close and reopen the app. Check logcat `OpenRadarTun` line `DNS mode AUTO: virtual ... -> upstream ...`. |
| Build: `NDK not found` | `ANDROID_HOME` is not exported or the NDK is not installed: repeat the sdkmanager steps above, then `gomobile init`. |
| Build: `.json` assets missing after `make mobile-aar` | The target runs `restore-assets` automatically at the end; if a build was force-cancelled, run `make restore-assets` manually. |

## On-Device Test Checklist

The build/CI environment has no Android device, so verify the following
manually once per release:

- [ ] APK installs and opens without crashing; WebView loads the radar.
- [ ] Open the app → VPN dialog appears → Allow → key/VPN icon in the status bar (no Start button).
- [ ] Albion can log in and enter the world with the VPN on (TCP + UDP intact).
- [ ] Radar shows resources/mobs after a few seconds.
- [ ] PiP/Fullscreen buttons are visible in the in-app radar header: Fullscreen hides the control bar, PiP shrinks the radar into a PiP window, exiting PiP restores the button label.
- [ ] Home/PiP and back to the app: tunnel keeps running, radar keeps updating.
- [ ] Remove the app from Recents → VPN icon disappears, Albion stays online.
- [ ] (Optional) Enable pcap recording in Settings; a `.pcap` file appears in `<filesDir>/logs/captures/`.
