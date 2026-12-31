# ============================================================================
# OpenRadar Makefile (cross-platform: Linux, macOS, Windows via Git Bash)
#
# Requirements:
#   - GNU Make, bash (Git Bash on Windows)
#   - Go 1.27+
#   - Node 26+
#   - Docker (only needed to build the non-native platform locally)
#   - git, gh, git-cliff, golangci-lint (see `make install-tools`)
# ============================================================================

SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c

HOST_OS := $(shell uname -s | tr '[:upper:]' '[:lower:]')

GIT_TAG := $(shell git describe --tags --exact-match 2>/dev/null || true)
GIT_BRANCH := $(shell git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)
GIT_COMMIT := $(shell git rev-parse --short HEAD 2>/dev/null || echo unknown)
VERSION ?= $(if $(GIT_TAG),$(patsubst v%,%,$(GIT_TAG)),$(GIT_BRANCH)-$(GIT_COMMIT))
BUILD_TIME := $(shell date -u +%Y-%m-%dT%H:%M:%SZ)

RELAY ?=
ifeq ($(RELAY),on)
  RELAY_ADDR := :5057
else ifeq ($(RELAY),off)
  RELAY_ADDR :=
else ifeq ($(RELAY),)
  RELAY_ADDR := :5057
else
  $(error RELAY must be empty, 'on', or 'off'; got '$(RELAY)')
endif

LDFLAGS := -s -w -X main.Version=$(VERSION) -X main.BuildTime=$(BUILD_TIME) -X main.RelayDefaultAddr=$(RELAY_ADDR)

# macOS binaries only exist on a macOS host (Apple EULA blocks macOS Docker images).
ifeq ($(HOST_OS),darwin)
DARWIN_BINARIES := OpenRadar-darwin-amd64 OpenRadar-darwin-arm64
DARWIN_README := README-darwin.txt
else
DARWIN_BINARIES :=
DARWIN_README :=
endif

DIST := dist

.PHONY: help dev run css css-watch vendors frontend-assets test lint lint-fix clean \
        install-tools install-mobile-tools assets restore-assets refresh-assets \
        update-ao-data download-icons download-spells download-map \
        refresh-codes gen-codes \
        build-linux build-windows build-darwin readmes checksums all-in-one \
        mobile-aar mobile-ios-framework build-apk \
        release release-dry-run

.DEFAULT_GOAL := help

help: ## Display help
	@echo ""
	@echo "OpenRadar v$(VERSION) (host: $(HOST_OS))"
	@echo "====================================="
	@echo ""
	@echo "Development:"
	@echo "  dev               Run with hot-reload (requires air)"
	@echo "  run               Run once without hot-reload"
	@echo "  css               Build Tailwind CSS"
	@echo "  css-watch         Watch Tailwind CSS"
	@echo "  vendors           Copy vendor JS + fonts"
	@echo ""
	@echo "Build:"
	@echo "  assets            Prepare embedded assets (CSS, vendors, gzip data)"
	@echo "  frontend-assets   Build CSS and copy vendor assets"
	@echo "  restore-assets    Restore source tree after assets step"
	@echo "  build-linux       Build Linux binary (native on Linux, Docker elsewhere)"
	@echo "  build-windows     Build Windows .exe (native on Windows, Docker elsewhere)"
	@echo "  build-darwin      Build macOS binaries (Intel + Apple Silicon; macOS host only)"
	@echo "  all-in-one        assets + both binaries + READMEs + checksums + restore"
	@echo "  mobile-aar        gomobile bind -> android/app/libs/mobilecore.aar (Android SDK+NDK)"
	@echo "  mobile-ios-framework gomobile bind -> ios/Frameworks/mobilecore.framework (macOS host only)"
	@echo "  build-apk         mobile-aar + Gradle assembleDebug (RELEASE=1 for release)"
	@echo "                    -> dist/OpenRadar-android-$(VERSION).apk"
	@echo ""
	@echo "Assets refresh (committed to repo):"
	@echo "  update-ao-data    Update Albion Online data JSON files"
	@echo "  download-icons    Download + optimize item icons"
	@echo "  download-spells   Download + optimize spell icons"
	@echo "  refresh-assets    Run all of the above sequentially"
	@echo ""
	@echo "Protocol codes (single source of truth):"
	@echo "  refresh-codes     Fetch upstream EventCodes.cs + OperationCodes.cs,"
	@echo "                    regen JS + Go mirrors"
	@echo "  gen-codes         Regen Go mirrors from current JS files (no fetch)"
	@echo ""
	@echo "Release:"
	@echo "  release-dry-run   all-in-one + generate dist/RELEASE.md (no tag, no GH call)"
	@echo "  release TAG=x.y.z all-in-one + tag + gh release create --draft"
	@echo ""
	@echo "Quality:"
	@echo "  test              Run Go + frontend tests"
	@echo "  lint              Lint Go + frontend"
	@echo "  lint-fix          Lint and auto-fix"
	@echo ""
	@echo "Utilities:"
	@echo "  clean             Remove dist/ and compressed .gz files"
	@echo "  install-tools     Install air, golangci-lint, git-cliff"
	@echo ""

# ============================================================================
# Development
# ============================================================================

dev: css vendors ## Run with hot-reload
	air

run: css vendors ## Run without hot-reload
	go run ./cmd/radar -dev

css: ## Build Tailwind CSS
	npm run css

css-watch: ## Watch and rebuild Tailwind CSS
	npm run css:watch

vendors: ## Copy vendor libraries
	npm run vendors

frontend-assets: ## Install deps, build CSS, copy vendors
	npm ci
	npm run build

# ============================================================================
# Quality
# ============================================================================

test: ## Run Go + frontend tests
	go test ./...
	npm test

lint: ## Lint Go + frontend
	golangci-lint run ./...
	npm run lint

lint-fix: ## Lint and auto-fix
	golangci-lint run --fix ./...
	npm run lint:fix

# ============================================================================
# Assets (prepares web/ao-bin-dumps/*.gz for go:embed)
# ============================================================================

assets: frontend-assets ## Prepare embedded assets (CSS, vendors, gzip data)
	npx tsx tools/compress-game-data.ts web/ao-bin-dumps --delete-originals

restore-assets: ## Restore web/ao-bin-dumps/*.json from git, remove *.gz
	git checkout -- web/ao-bin-dumps/
	rm -f web/ao-bin-dumps/*.gz

update-ao-data: ## Refresh web/ao-bin-dumps/*.json from upstream
	npx tsx tools/update-ao-data.ts --replace-existing

download-icons: ## Refresh item icons (web/images/icons/)
	npx tsx tools/download-and-optimize-item-icons.ts

download-spells: ## Refresh spell icons (web/images/spells/)
	npx tsx tools/download-and-optimize-spell-icons.ts

refresh-assets: update-ao-data download-icons download-spells ## Refresh all network-sourced assets
	@echo ""
	@echo "All assets refreshed. Review changes with 'git status' before committing."

# ============================================================================
# Protocol codes (Albion EventCodes + OperationCodes, single source of truth)
#
# Upstream is the StatisticsAnalysis GitHub master. The JS files under
# web/scripts/utils/ are the committed source of truth; the Go packages under
# internal/photon/{eventcodes,operationcodes}/ are generated mirrors.
# ============================================================================

gen-codes: ## Regen Go mirrors from current JS files (no fetch)
	go generate ./internal/photon/eventcodes/...
	@echo ""
	@echo "Go mirrors regenerated. Run 'make test' to verify."

refresh-codes: ## Fetch upstream, regen JS + Go mirrors
	npx tsx tools/refresh-codes.ts
	$(MAKE) gen-codes
	@echo ""
	@echo "Protocol codes refreshed. Review with 'git diff web/scripts/utils/ internal/photon/'"
	@echo "then 'make test' to catch dispatch regressions."

# ============================================================================
# Build
# ============================================================================

$(DIST):
	mkdir -p $(DIST)

build-linux: | $(DIST) ## Build Linux binary
ifeq ($(HOST_OS),linux)
ifneq ($(ASSETS_READY),1)
build-linux: frontend-assets
endif
	CGO_ENABLED=1 GOOS=linux GOARCH=amd64 \
		go build -ldflags="$(LDFLAGS)" -o $(DIST)/OpenRadar-linux-amd64 ./cmd/radar
else
	docker build -f Dockerfile.linux -o $(DIST)/ \
		--build-arg VERSION=$(VERSION) --build-arg BUILD_TIME=$(BUILD_TIME) --build-arg RELAY_ADDR=$(RELAY_ADDR) .
endif

build-windows: | $(DIST) ## Build Windows .exe
ifneq (,$(findstring mingw,$(HOST_OS))$(findstring msys,$(HOST_OS)))
	CGO_ENABLED=1 GOOS=windows GOARCH=amd64 \
		go build -ldflags="$(LDFLAGS)" -o $(DIST)/OpenRadar-windows-amd64.exe ./cmd/radar
else
	docker build -f Dockerfile.windows -o $(DIST)/ \
		--build-arg VERSION=$(VERSION) --build-arg BUILD_TIME=$(BUILD_TIME) --build-arg RELAY_ADDR=$(RELAY_ADDR) .
endif

build-darwin: | $(DIST) ## Build macOS binaries (Intel + Apple Silicon; macOS host only)
ifeq ($(HOST_OS),darwin)
ifneq ($(ASSETS_READY),1)
build-darwin: frontend-assets
endif
# 	CGO_ENABLED=1 GOOS=darwin GOARCH=amd64 \
# 		go build -ldflags="$(LDFLAGS)" -o $(DIST)/OpenRadar-darwin-amd64 ./cmd/radar
# 	CGO_ENABLED=1 GOOS=darwin GOARCH=arm64 \
# 		go build -ldflags="$(LDFLAGS)" -o $(DIST)/OpenRadar-darwin-arm64 ./cmd/radar
else
	@echo "skipping build-darwin: macOS host required (Apple EULA blocks macOS Docker images; libpcap via Homebrew)"
endif

readmes: | $(DIST) ## Generate platform-specific README files
	npx tsx tools/generate-readmes.ts --output-dir=$(DIST) --version=$(VERSION)

checksums: | $(DIST) ## Generate SHA256 checksums for dist/ contents
	cd $(DIST) && sha256sum OpenRadar-linux-amd64 OpenRadar-windows-amd64.exe $(DARWIN_BINARIES) README-linux.txt README-windows.txt $(DARWIN_README) > checksums-sha256.txt

MOBILECORE_PKG := github.com/nospy/albion-openradar/mobilecore

mobile-aar: | $(DIST) ## gomobile bind the Go core into android/app/libs/mobilecore.aar
	trap '$(MAKE) restore-assets' EXIT; \
	$(MAKE) assets && \
	mkdir -p android/app/libs && \
	export PATH="$$HOME/go/bin:$$PATH"; \
	command -v gomobile >/dev/null || { echo "gomobile not found: run 'make install-mobile-tools'"; exit 1; }; \
	{ [ -n "$${ANDROID_HOME:-}" ] || [ -n "$${ANDROID_SDK_ROOT:-}" ]; } || { \
		echo "Set ANDROID_HOME (Android SDK dir containing platforms;android-35 + an NDK)"; exit 1; }; \
	gomobile bind -target=android/arm64,android/arm,android/amd64 -androidapi 26 \
		-ldflags "-s -w -X $(MOBILECORE_PKG).Version=$(VERSION) -X $(MOBILECORE_PKG).BuildTime=$(BUILD_TIME) -X $(MOBILECORE_PKG).RelayDefaultAddr=$(RELAY_ADDR)" \
		-o android/app/libs/mobilecore.aar ./mobilecore
	@echo ""
	@echo "AAR built: android/app/libs/mobilecore.aar"

mobile-ios-framework: | $(DIST) ## gomobile bind -> ios/Frameworks/mobilecore.framework (macOS host only)
ifeq ($(HOST_OS),darwin)
# 	trap '$(MAKE) restore-assets' EXIT; \
# 	$(MAKE) assets && \
# 	mkdir -p ios/Frameworks && \
# 	export PATH="$$HOME/go/bin:$$PATH"; \
# 	command -v gomobile >/dev/null || { echo "gomobile not found: run 'make install-mobile-tools'"; exit 1; }; \
# 	gomobile bind -target=ios/arm64 \
# 		-ldflags "-s -w -X $(MOBILECORE_PKG).Version=$(VERSION) -X $(MOBILECORE_PKG).BuildTime=$(BUILD_TIME) -X $(MOBILECORE_PKG).RelayDefaultAddr=$(RELAY_ADDR)" \
# 		-o ios/Frameworks/mobilecore.framework ./mobilecore
# 	@echo ""
# 	@echo "iOS framework built: ios/Frameworks/mobilecore.framework"
else
	@echo "skipping mobile-ios-framework: macOS host required (Xcode + iOS SDK only available on macOS)"
endif

build-apk: mobile-aar | $(DIST) ## Build installable APK into dist/ (RELEASE=1 for release build)
ifeq ($(RELEASE),1)
	cd android && ./gradlew assembleRelease -Popenradar.versionName=$(VERSION)
	# Locate release APK(s) - prefer per-ABI splits (app-{abi}-release.apk),
	# fall back to single universal APK (app-release.apk).
	APK_FILES=$$(find android/app/build/outputs/apk/release -maxdepth 1 -name 'app*.apk' 2>/dev/null | sort); \
	if [ -n "$$APK_FILES" ]; then \
		for apk in $$APK_FILES; do \
			name=$$(basename "$$apk"); \
			case "$$name" in \
				app-release.apk) abi="universal" ;; \
				app-*-release.apk) abi=$$(echo "$$name" | sed -e 's/^app-//' -e 's/-release\.apk$$//') ;; \
				*) abi="unknown" ;; \
			esac; \
			cp "$$apk" $(DIST)/OpenRadar-android-$(VERSION)-$$abi.apk; \
		done; \
	else \
		echo "ERROR: No release APK found in android/app/build/outputs/apk/release/"; \
		ls -la android/app/build/outputs/apk/release/; \
		exit 1; \
	fi
else
	cd android && ./gradlew assembleDebug -Popenradar.versionName=$(VERSION)
	cp android/app/build/outputs/apk/debug/app-debug.apk $(DIST)/OpenRadar-android-$(VERSION).apk
endif
	@echo ""
	@echo "APK built: $(DIST)/OpenRadar-android-$(VERSION)-*.apk"
	@ls -lh $(DIST)/OpenRadar-android-$(VERSION)-*.apk 2>/dev/null || ls -lh $(DIST)/OpenRadar-android-$(VERSION).apk

all-in-one: ## Full release artifacts (both binaries + READMEs + checksums)
	trap '$(MAKE) restore-assets' EXIT; \
	$(MAKE) assets && \
	$(MAKE) build-linux ASSETS_READY=1 && \
	$(MAKE) build-windows && \
	$(MAKE) build-darwin ASSETS_READY=1 && \
	$(MAKE) readmes && \
	$(MAKE) checksums
	@echo ""
	@echo "Build complete. Artifacts in $(DIST)/:"
	@ls -la $(DIST)/

# ============================================================================
# Release
# ============================================================================

release-dry-run: all-in-one ## Full build + generate RELEASE.md for review
	git-cliff --unreleased --config cliff.toml --output $(DIST)/RELEASE.md
	@echo ""
	@echo "Release notes (unreleased commits since last tag): $(DIST)/RELEASE.md"
	@echo "Review before running 'make release TAG=x.y.z'"

release: ## Create draft GitHub release (requires TAG=x.y.z)
ifndef TAG
	$(error TAG is required, e.g. make release TAG=2.2.0)
endif
	@echo "Building release $(TAG)..."
	$(MAKE) all-in-one VERSION=$(TAG)
	git-cliff --unreleased --tag $(TAG) --config cliff.toml --output $(DIST)/RELEASE.md
	git tag $(TAG)
	git push origin $(TAG)
	gh release create $(TAG) \
		--draft \
		--title "OpenRadar v$(TAG)" \
		--notes-file $(DIST)/RELEASE.md \
		$(DIST)/OpenRadar-linux-amd64 \
		$(DIST)/OpenRadar-windows-amd64.exe \
		$(DIST)/README-linux.txt \
		$(DIST)/README-windows.txt \
		$(addprefix $(DIST)/,$(DARWIN_BINARIES)) \
		$(addprefix $(DIST)/,$(DARWIN_README)) \
		$(DIST)/checksums-sha256.txt
	@echo ""
	@echo "Draft release created. Review and publish at:"
	@echo "  https://github.com/Nouuu/Albion-Online-OpenRadar/releases"

# ============================================================================
# Utilities
# ============================================================================

clean: ## Remove build artifacts
	rm -rf $(DIST) tmp android/app/build android/.gradle
	rm -f web/ao-bin-dumps/*.gz android/app/libs/*.aar

install-mobile-tools: ## Install gomobile/gobind (Android SDK + NDK still required)
	go install golang.org/x/mobile/cmd/gomobile@latest
	go install golang.org/x/mobile/cmd/gobind@latest
	go get -tool golang.org/x/mobile/cmd/gobind@latest
	gomobile init

install-tools: ## Install air, golangci-lint, git-cliff
	go install github.com/air-verse/air@latest
	go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@latest
	@echo ""
	@echo "git-cliff must be installed separately (Rust binary):"
	@echo "  - Linux/macOS: brew install git-cliff  OR  cargo install git-cliff"
	@echo "  - Binary:     https://github.com/orhun/git-cliff/releases"
