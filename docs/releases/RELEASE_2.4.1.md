# OpenRadar 2.4.1 — Smaller Android APKs

This is a small but practical release: the Android APK is now built **per ABI**
instead of one fat file, so each download is roughly a third of the size.

---

## 📱 Android: one APK per architecture

Previously `make build-apk RELEASE=1` produced a single APK containing native
libraries for all three ABIs (`arm64-v8a`, `armeabi-v7a`, `x86_64`) — over
600 MB. Now Gradle emits **three separate APKs**, each ~227 MB:

```
dist/OpenRadar-android-2.4.1-arm64-v8a.apk   (~227 MB)
dist/OpenRadar-android-2.4.1-armeabi-v7a.apk (~227 MB)
dist/OpenRadar-android-2.4.1-x86_64.apk      (~228 MB)
```

Pick the one matching your phone: `arm64-v8a` covers nearly all modern
devices. The CI release workflow (`release.yml`) uploads all three as release
assets.

### What changed under the hood

- `android/app/build.gradle`: enabled `splits.abi` (one APK per ABI,
  `universalApk false`) and removed the now-conflicting `ndk.abiFilters`.
  `storeFile` is resolved relative to the `android/` project root, matching
  where CI writes `keystore.jks`.
- `Makefile` `build-apk`: copies each `app-{abi}-release.apk` with an ABI
  suffix (`OpenRadar-android-<version>-<abi>.apk`), with a fallback to the
  single APK if Gradle ever emits just one.

---

## 🔧 EventRouter synced from upstream

`web/scripts/core/EventRouter.js` and `web/scripts/core/_EventRouter.test.js`
were synced with `upstream/main`. The router now dispatches `NewLootChest`
(392), its legacy code `391`, and `NewTreasureChest` (117) all to
`chestsHandler.addChestEvent`, so chests are not dropped on servers still
sending the older event code.

---

## ⚠️ Before you upgrade

- Android users: download the APK matching your device's ABI from the release
  assets. `arm64-v8a` is the right choice for almost every phone sold in the
  last several years.
- The release APK still needs `android/keystore.properties` (git-ignored) for
  proper signing. Without it, Gradle falls back to the debug key and the APK
  remains installable.

---

### Verification

```bash
sha256sum -c checksums-sha256.txt
```

### Requirements

**Windows:** Windows 10/11 (64-bit), [Npcap 1.87+](https://npcap.com/)
**Linux:** glibc 2.34+, libpcap (`apt install libpcap0.8`), plus `libasound2`
without PulseAudio or PipeWire

---

**Full Changelog**:
https://github.com/Nouuu/Albion-Online-OpenRadar/compare/2.4.0...2.4.1
