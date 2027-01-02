# OpenRadar iPhone/iPad (iOS)

One iOS app that runs **all of OpenRadar on the device** — no PC, no PCAPdroid,
no Npcap/libpcap:

- The same Go core as the desktop build (HTTP/WebSocket server, Photon parser,
  embedded web UI) is bound with **GoMobile** into an iOS framework
  (`ios/Frameworks/mobilecore.framework`, built via `make mobile-ios-framework`).
- Capture goes through **Apple NetworkExtension** (`NEVPNManager`, packet
  tunnel provider): a VPN TUN (utun) receives a copy of the device's IP traffic;
  UDP port 5056 payloads (both directions) are fed into the Go Photon parser.
- The UI is a fullscreen `WKWebView` loading the Go server at
  `http://127.0.0.1:5001` — the Radar, Players, Resources, Enemies, Chests,
  Ignore List and Settings pages are **exactly the same** as on desktop. The
  server binds to loopback only and is never exposed to the LAN/internet.

The old mode (PC + PCAPdroid relay) is still supported; see
[ANDROID_RELAY.md](ANDROID_RELAY.md). The iOS app mirrors the
[Android single-APK design](ANDROID_SINGLE_APK.md).

## Required Materials (Build)

| Requirement | Version | Notes |
|---|---|---|
| macOS | any current release | **Required** — Xcode and the iOS SDK only run on macOS |
| Xcode | 15+ | From the Mac App Store |
| Apple Developer account | paid | Needed for the `com.apple.developer.networking.networkextension` entitlement and device provisioning |
| Physical iOS device | iOS 15+ | Simulator does **not** support NetworkExtension packet capture |
| Go | 1.27+ | For `make mobile-ios-framework` (gomobile bind) |
| Node.js | 26+ | For web assets (`make assets`) |
| gomobile + gobind | latest | `make install-mobile-tools`, then `gomobile init` |

Toolchains can live anywhere on `PATH`; see [ANDROID_SINGLE_APK.md](ANDROID_SINGLE_APK.md) for an example `~/tools/` layout.

## Build Steps

### 1. Clone the repository

```bash
git clone https://github.com/Nouuu/Albion-Online-OpenRadar.git
cd Albion-Online-OpenRadar
```

### 2. Point the environment at your toolchains

```bash
export ANDROID_HOME=$HOME/tools/android-sdk   # SDK dir (needed by gomobile init even for iOS)
export JAVA_HOME=$HOME/tools/jdk17
export PATH=$HOME/tools/go/bin:$JAVA_HOME/bin:$HOME/tools/node/bin:$HOME/go/bin:$PATH
```

`ANDROID_HOME` is required by gomobile even when targeting iOS (it uses the
Android SDK's build tools for some host-side steps).

### 3. Install gomobile/gobind (once)

```bash
make install-mobile-tools   # gomobile + gobind install, go get -tool gobind, gomobile init
```

### 4. Build the iOS framework (macOS host only)

```bash
make mobile-ios-framework   # -> ios/Frameworks/mobilecore.framework
```

This runs `gomobile bind -target=ios/arm64` on the `mobilecore` package,
embedding the Go server + Photon parser + web assets into an iOS framework.

### 5. Create / configure the Xcode project

Open `ios/OpenRadar.xcodeproj` in Xcode (macOS). On first open:

1. **Select your development team** under Signing & Capabilities (requires a
   paid Apple Developer account — free accounts cannot use NetworkExtension).
2. **Add the NetworkExtension capability** (entitlement
   `com.apple.developer.networking.networkextension` is already in
   `ios/OpenRadar/OpenRadar.entitlements`; Xcode must map it to your team's
   provisioning profile).
3. **Add `ios/Frameworks/mobilecore.framework`** to the project (Embed & Sign,
   do not embed if it's a static framework — check gomobile output).
4. **Bundle identifier**: `com.nospy.openradar` (from `Info.plist`); change if
   your team prefix requires it.
5. **Build & run** on a physical iOS device (iOS 15+). The Simulator cannot
   capture packets.

### 6. Manual build without Makefile (framework only)

```bash
make assets                                     # .gz files for go:embed
gomobile bind -target=ios/arm64 \
  -ldflags "-s -w -X github.com/nospy/albion-openradar/mobilecore.Version=2.4.1 \
    -X github.com/nospy/albion-openradar/mobilecore.BuildTime=2026-01-01T00:00:00Z" \
  -o ios/Frameworks/mobilecore.framework ./mobilecore
make restore-assets
```

## Install & Use

1. Build & run from Xcode on a physical iOS device, or export an IPA and
   install via Apple Configurator / TestFlight / Apple Business Manager.
2. On first launch the iOS VPN permission dialog appears — tap **Allow**.
   iOS allows only one active VPN at a time; stop any other VPN first.
3. The Go server starts automatically; the WebView loads
   `http://127.0.0.1:5001/`. Wait for the radar to appear.
4. Open **Albion Online** and log in as usual. Game traffic flows through this
   app's VPN tunnel; its UDP 5056 payloads feed the radar while the game
   connection stays intact.
5. The radar fills in the WebView. Alert sounds are played by the WebView.
6. The VPN keeps running while the app is in the background. To stop it, close
   the app or swipe it away from the app switcher.

## Features & Limitations

Same as desktop: resources, mobs, player list (guild/gear/IP detection —
**positions stay encrypted by Albion**, as on PC), zones, mists, dungeons,
fishing, chests, per-zone alerts, ignore list, logging & recording settings.

iOS-specific:

- **NetworkExtension entitlement gate**: requires a paid Apple Developer
  account; cannot be sideloaded freely. Free accounts get a 7-day provisioning
  window and cannot enable NetworkExtension.
- **Physical device required**: the Simulator does not support packet tunnel
  capture (NetworkExtension).
- **One VPN at a time** (bawaan iOS): stop any other VPN before using.
- **Battery**: a userspace VPN uses more power than passive capture on a PC.
- **WebView alert sounds**: audio alert is played by WKWebView, not the backend
  (same as Android).
- **DNS mode picker** in the top bar: "DNS: ISP" (default) or "DNS: Publik".
  On iOS this is a UI preference; actual DNS handling is managed by the
  system VPN stack.

## Troubleshooting

| Symptom | Cause & fix |
|---|---|
| Xcode won't open the project | The `.xcodeproj/project.pbxproj` is hand-written; if Xcode rejects it, create a new iOS App project in Xcode and add the Swift files, entitlements, and Info.plist from `ios/OpenRadar/`. |
| "NetworkExtension capability not enabled" | Add the NetworkExtension capability in Xcode Signing & Capabilities; ensure your team's provisioning profile includes it. |
| VPN dialog does not appear | The app requests `NEVPNManager` on launch; if denied, close and reopen the app. |
| Radar empty, no packets | Open Albion *after* the VPN is connected. Check the status bar for "VPN on". |
| Build fails: `gomobile not found` | Run `make install-mobile-tools` then `gomobile init`. |
| Build fails: iOS SDK not found | You need a macOS host with Xcode installed; `make mobile-ios-framework` cannot run on Linux/Windows. |

## On-Device Test Checklist

Verify manually once per release (needs physical iOS device + Apple Developer account):

- [ ] App installs and opens without crashing; WebView loads the radar.
- [ ] VPN dialog appears on first launch → Allow → VPN icon in status bar.
- [ ] Albion can log in and enter the world with the VPN on.
- [ ] Radar shows resources/mobs after a few seconds.
- [ ] App to background and back: tunnel keeps running, radar keeps updating.
- [ ] Swipe away from app switcher → VPN icon disappears, Albion stays online.
