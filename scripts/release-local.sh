#!/usr/bin/env bash
#
# release-local.sh - Replikasi langkah-langkah GitHub Actions Release
#                    (.github/workflows/release.yml) di terminal lokal.
#
# Aliran kerja:
#   1. setup    - Persiapkan toolchain (Go, Node, deps)
#   2. lint     - Verifikasi nama file tes, lint Go, lint frontend
#   3. test     - Tes Go (dengan -race) + tes frontend
#   4. build    - Bangun semua artefak rilis (linux, windows via Docker,
#                 darwin lewat make build-darwin, readmes, checksums)
#   5. package  - Tampilkan isi dist/ dan daftar artefak siap rilis
#
# Usage: ./scripts/release-local.sh [setup|lint|test|build|package|all]
# Default: all
#
# Catatan: build-darwin (macOS) dan mobile-ios-framework (iOS) hanya
# berjalan pada host macOS. Pada host Linux/Windows mereka akan dilewati
# dengan pesan, sesuai perilaku Makefile.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# ---------- Warna / gaya output seperti GitHub Actions ----------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
BOLD='\033[1m'
RESET='\033[0m'

step() {
  echo ""
  echo "============================================================"
  echo -e "${BLUE}${BOLD}[STEP]${RESET} $*"
  echo "============================================================"
}

info() {
  echo -e "  ${YELLOW}->${RESET} $*"
}

ok() {
  echo -e "  ${GREEN}✔${RESET} $*"
}

err() {
  echo -e "  ${RED}✖${RESET} $*" >&2
}

# ---------- 1. setup ----------
run_setup() {
  step "Setup toolchain (mirip ./.github/actions/setup)"

  info "Periksa Go"
  if ! command -v go >/dev/null 2>&1; then
    err "Go belum terpasang. Pasang dari https://go.dev/doc/install"
    exit 1
  fi
  go version
  ok "Go tersedia"

  info "Periksa Node / npm"
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    err "Node.js / npm belum terpasang. Pasang dari https://nodejs.org/"
    exit 1
  fi
  node --version
  npm --version
  ok "Node + npm tersedia"

  info "Periksa libpcap-dev (CGO, diperlukan build Linux)"
  if ! command -v libpcap-config >/dev/null 2>&1 && ! dpkg -l libpcap-dev >/dev/null 2>&1; then
    err "libpcap-dev belum terpasang. Jalankan: sudo apt-get install -y libpcap-dev libasound2-dev"
  else
    ok "libpcap-dev tersedia"
  fi

  info "Instal dependensi npm (npm ci)"
  npm ci
  ok "Dependensi npm terpasang"

  ok "Setup selesai"
}

# ---------- 2. lint ----------
run_lint() {
  step "Lint (mirip job 'lint' di release.yml)"

  # 2a. Verifikasi nama berkas tes frontend
  info "Verifikasi konvensi penamaan berkas tes (web/scripts)"
  violations=$(find web/scripts -name '*.test.js' ! -name '_*.test.js' 2>/dev/null || true)
  if [ -n "$violations" ]; then
    err "Berkas tes harus diawali dengan '_' agar dikecualikan dari go:embed"
    echo "$violations"
    exit 1
  fi
  ok "Konvensi penamaan tes frontend valid"

  # 2b. Lint Go (golangci-lint)
  info "Lint Go (golangci-lint)"
  if ! command -v golangci-lint >/dev/null 2>&1; then
    err "golangci-lint belum terpasang. Pasang dengan:"
    echo "    go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@latest"
    exit 1
  fi
  golangci-lint run ./...
  ok "Lint Go lolos"

  # 2c. Lint frontend
  info "Lint frontend (npm run lint)"
  npm run lint
  ok "Lint frontend lolos"

  ok "Lint selesai"
}

# ---------- 3. test ----------
run_test() {
  step "Test (mirip job 'test' di release.yml)"

  info "Tes Go dengan race detector (go test -race ./...)"
  go test -race ./...
  ok "Tes Go lolos"

  info "Tes frontend (npm test)"
  npm test
  ok "Tes frontend lolos"

  ok "Test selesai"
}

# ---------- 4. build ----------
run_build() {
  step "Build (mirip job 'build' + 'enhance-windows' + 'android' + 'macos' di release.yml)"

  HOST_OS="$(uname -s | tr '[:upper:]' '[:lower:]')"

  # 4a. Build Linux (native di Linux, Docker di macOS/Windows)
  if [ "$HOST_OS" = "linux" ]; then
    info "Build Linux (native)"
    make build-linux ASSETS_READY=1
    ok "Build Linux selesai -> dist/OpenRadar-linux-amd64"
  else
    info "Build Linux (lewati, bukan host Linux)"
  fi

  # 4b. Build Windows (Docker cross-build dari non-Windows, native di Windows)
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    info "Build Windows (Docker cross-build)"
    make build-windows
    ok "Build Windows selesai -> dist/OpenRadar-windows-amd64.exe"
  else
    info "Build Windows (lewati, Docker tidak tersedia)"
  fi

  # 4c. Build macOS (native di macOS saja; dilewati di Linux/Windows)
  info "Build macOS (make build-darwin)"
  make build-darwin ASSETS_READY=1 || true
  ok "Build macOS selesai (atau dilewati pada host non-macOS)"

  # 4d. Generate readmes platform-specific
  info "Generate platform README (make readmes)"
  make readmes
  ok "README platform tersedia di dist/"

  # 4e. Regenerate checksums
  info "Regenerate checksums (make checksums)"
  make checksums
  ok "checksums-sha256.txt tersedia di dist/"

  ok "Build selesai"
}

# ---------- 5. package ----------
run_package() {
  step "Package (tampilkan artefak siap rilis di dist/)"

  if [ ! -d dist ]; then
    err "dist/ belum ada. Jalankan langkah build terlebih dahulu."
    exit 1
  fi

  info "Isi dist/:"
  ls -lh dist/

  echo ""
  info "Artefak yang tersedia untuk rilis:"
  if [ -f dist/OpenRadar-linux-amd64 ]; then
    echo "  - dist/OpenRadar-linux-amd64"
  fi
  if [ -f dist/OpenRadar-windows-amd64.exe ]; then
    echo "  - dist/OpenRadar-windows-amd64.exe"
  fi
  if ls dist/OpenRadar-darwin-amd64 dist/OpenRadar-darwin-arm64 >/dev/null 2>&1; then
    echo "  - dist/OpenRadar-darwin-amd64"
    echo "  - dist/OpenRadar-darwin-arm64"
  fi
  if ls dist/OpenRadar-android-*.apk >/dev/null 2>&1; then
    echo "  - dist/OpenRadar-android-*.apk"
  fi
  if [ -f dist/README-linux.txt ]; then
    echo "  - dist/README-linux.txt"
  fi
  if [ -f dist/README-windows.txt ]; then
    echo "  - dist/README-windows.txt"
  fi
  if [ -f dist/README-darwin.txt ]; then
    echo "  - dist/README-darwin.txt"
  fi
  if [ -f dist/checksums-sha256.txt ]; then
    echo "  - dist/checksums-sha256.txt"
  fi

  ok "Package selesai"
}

# ---------- main ----------
MODE="${1:-all}"

case "$MODE" in
  setup) run_setup ;;
  lint)  run_lint ;;
  test)  run_test ;;
  build) run_build ;;
  package) run_package ;;
  all)
    run_setup
    run_lint
    run_test
    run_build
    run_package
    echo ""
    echo -e "${GREEN}${BOLD}✔ Semua langkah release lokal selesai${RESET}"
    ;;
  *)
    echo "Usage: $0 {setup|lint|test|build|package|all}"
    exit 1
    ;;
esac
