#!/usr/bin/env bash
#
# ci-local.sh - Replikasi langkah-langkah GitHub Actions CI (.github/workflows/ci.yml)
#               di terminal lokal.
#
# Aliran kerja:
#   1. setup     - Persiapkan toolchain (Go, Node, deps)
#   2. lint      - Verifikasi nama file tes, lint Go, lint frontend
#   3. test      - Tes Go (dengan -race) + tes frontend
#
# Usage: ./scripts/ci-local.sh [setup|lint|test|all]
# Default: all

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

  info "Periksa libpcap-dev (CGO, hanya diperlukan build Linux)"
  if ! command -v libpcap-config >/dev/null 2>&1 && ! dpkg -l libpcap-dev >/dev/null 2>&1; then
    err "libpcap-dev belum terpasang. Jalankan: sudo apt-get install -y libpcap-dev libasound2-dev"
  else
    ok "libpcap-dev tersedia (atau akan diabaikan untuk tes)"
  fi

  info "Instal dependensi npm (npm ci)"
  npm ci
  ok "Dependensi npm terpasang"

  ok "Setup selesai"
}

# ---------- 2. lint ----------
run_lint() {
  step "Lint (mirip job 'lint' di ci.yml)"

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
  step "Test (mirip job 'test' di ci.yml)"

  info "Tes Go dengan race detector (go test -race ./...)"
  go test -race ./...
  ok "Tes Go lolos"

  info "Tes frontend (npm test)"
  npm test
  ok "Tes frontend lolos"

  ok "Test selesai"
}

# ---------- main ----------
MODE="${1:-all}"

case "$MODE" in
  setup) run_setup ;;
  lint)  run_lint ;;
  test)  run_test ;;
  all)
    run_setup
    run_lint
    run_test
    echo ""
    echo -e "${GREEN}${BOLD}✔ Semua langkah CI lokal selesai${RESET}"
    ;;
  *)
    echo "Usage: $0 {setup|lint|test|all}"
    exit 1
    ;;
esac
