package server

import (
	"bytes"
	"cmp"
	"compress/gzip"
	"context"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/nospy/albion-openradar/internal/capture"
	"github.com/nospy/albion-openradar/internal/logger"
	"github.com/nospy/albion-openradar/internal/templates"
)

// HTTPServer serves static files and WebSocket from embedded assets or filesystem
type HTTPServer struct {
	port      int
	bindAddr  string // optional full listen address; empty means ":<port>"
	mux       *http.ServeMux
	server    *http.Server
	listener  net.Listener
	logger    *logger.Logger
	wsHandler *WebSocketHandler
	images    fs.FS
	scripts   fs.FS
	data      fs.FS
	sounds    fs.FS
	styles    fs.FS
	// Template engine
	tmpl        *templates.Engine
	version     string
	assetID     string
	devMode     bool
	networkAPI  *NetworkAPI
	settingsAPI *SettingsAPI
	alertAPI    *AlertAPI
	applyMu     sync.Mutex
}

// buildID fingerprints the embedded assets. It is empty for an unversioned build,
// whose Version stays "dev" and would collide with the next one. BuildTime is folded
// in because two builds of the same git tag can embed different assets.
func buildID(version, buildTime string) string {
	if version == "" || version == "dev" {
		return ""
	}
	return etagSafe(version + "-" + buildTime)
}

// etagSafe keeps only the bytes RFC 9110 allows inside an opaque-tag.
func etagSafe(s string) string {
	return strings.Map(func(r rune) rune {
		if r > 0x20 && r < 0x7f && r != '"' {
			return r
		}
		return '-'
	}, s)
}

// HTTPServerConfig is what the server needs from the application.
type HTTPServerConfig struct {
	Port    int
	Files   fs.FS // web/ and internal/templates/, embedded or on disk
	DevMode bool  // templates are read again on every page and assets carry no ETag

	Version   string
	BuildTime string

	AppDir     string // holds network.json
	CaptureDir string
	Interfaces []capture.NetworkInterface
	Manager    NetworkManager
	Recorder   Recorder

	WebSocket *WebSocketHandler
	Logger    *logger.Logger
}

func NewHTTPServer(cfg *HTTPServerConfig) (*HTTPServer, error) {
	// fs.Sub only fails on a malformed path, and these are constants.
	sub := func(dir string) fs.FS {
		files, _ := fs.Sub(cfg.Files, dir)
		return files
	}
	tmpl, err := templates.NewEngine(sub("internal/templates"), cfg.DevMode)
	if err != nil {
		return nil, fmt.Errorf("failed to load templates: %w", err)
	}

	s := &HTTPServer{
		port:      cfg.Port,
		mux:       http.NewServeMux(),
		logger:    cfg.Logger,
		wsHandler: cfg.WebSocket,
		images:    sub("web/images"),
		scripts:   sub("web/scripts"),
		data:      sub("web/ao-bin-dumps"),
		sounds:    sub("web/sounds"),
		styles:    sub("web/styles"),
		tmpl:      tmpl,
		version:   cfg.Version,
		assetID:   buildID(cfg.Version, cfg.BuildTime),
		devMode:   cfg.DevMode,
	}
	s.networkAPI = NewNetworkAPI(cfg.Manager, cfg.Interfaces, cfg.AppDir, capture.LANAddresses, &s.applyMu)
	s.settingsAPI = NewSettingsAPI(cfg.AppDir, cfg.Logger, cfg.Recorder, cfg.CaptureDir, &s.applyMu)
	s.alertAPI = NewAlertAPI(newAlertPlayer(s.sounds))
	s.setupRoutes()
	return s, nil
}

// setupRoutes configures all HTTP routes
func (s *HTTPServer) setupRoutes() {
	// WebSocket endpoint
	if s.wsHandler != nil {
		s.mux.Handle("/ws", s.wsHandler)
	}

	// Page routes - SSR with Go templates, one per menu entry
	for _, item := range templates.DefaultNavItems() {
		page := cmp.Or(strings.TrimPrefix(item.Path, "/"), "radar")
		s.mux.HandleFunc(item.Path, func(w http.ResponseWriter, r *http.Request) {
			s.renderPage(w, r, page)
		})
	}
	s.mux.HandleFunc("/home", func(w http.ResponseWriter, r *http.Request) {
		s.renderPage(w, r, "radar")
	})

	// Items and Spells: serve fallback image if not found
	s.mux.Handle("/images/Items/", s.fsHandlerWithFallback("/images/Items/", s.images, "Items", "_default.webp"))
	s.mux.Handle("/images/Spells/", s.fsHandlerWithFallback("/images/Spells/", s.images, "Spells", "_default.webp"))
	s.mux.Handle("/images/", s.fsHandler("/images/", s.images))
	// Alert sounds: the backend plays them on desktop, but on Android the
	// player is a stub (player_android.go) and the WebView — same phone as
	// the server, loopback only — plays them itself (see AlertSound.js).
	s.mux.Handle("/sounds/", s.fsHandler("/sounds/", s.sounds))
	s.mux.Handle("/scripts/", s.gzipFSHandlerDirect("/scripts/", s.scripts))
	s.mux.Handle("/styles/", s.gzipFSHandlerDirect("/styles/", s.styles))

	// ao-bin-dumps with gzip support (data FS is already the ao-bin-dumps directory)
	s.mux.Handle("/ao-bin-dumps/", s.gzipFSHandlerDirect("/ao-bin-dumps/", s.data))

	// API endpoints
	apiMux := http.NewServeMux()
	s.settingsAPI.Register(apiMux)
	if s.alertAPI != nil {
		s.alertAPI.Register(apiMux)
	}
	if s.networkAPI != nil {
		s.networkAPI.Register(apiMux)
	}
	// Any page open on this PC reaches the API from localhost, so other sites are refused by origin.
	s.mux.Handle("/api/", noStore(http.NewCrossOriginProtection().Handler(apiMux)))
}

func noStore(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		h.ServeHTTP(w, r)
	})
}

// renderPage renders a page template
func (s *HTTPServer) renderPage(w http.ResponseWriter, r *http.Request, page string) {
	data := templates.NewPageData(page).WithVersion(s.version).WithIsHost(isHost(r))

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Vary", "Hx-Request")

	// Check if this is an HTMX request (SPA navigation)
	isHTMX := r.Header.Get("Hx-Request") == "true"

	var err error
	if isHTMX {
		// HTMX request: return only the page content (partial render)
		err = s.tmpl.RenderPartial(w, data)
	} else {
		// Normal request: return full page with layout
		err = s.tmpl.RenderPage(w, data)
	}

	if err != nil {
		s.logger.Error("http", "render", fmt.Sprintf("Failed to render page %s: %v", page, err), nil)
		http.Error(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}
}

// assetETag returns "" when the build carries no trustworthy fingerprint.
// An ETag identifies a representation, so the gzip variant needs its own.
func (s *HTTPServer) assetETag(gzipped bool) string {
	if s.devMode || s.assetID == "" {
		return ""
	}
	if gzipped {
		return `"` + s.assetID + `-gz"`
	}
	return `"` + s.assetID + `"`
}

func (s *HTTPServer) setStaticCacheHeaders(w http.ResponseWriter, vary string, gzipped bool) {
	w.Header().Set("Cache-Control", "no-cache")
	if etag := s.assetETag(gzipped); etag != "" {
		w.Header().Set("ETag", etag)
	}
	if vary != "" {
		w.Header().Set("Vary", vary)
	}
}

// fsHandler creates a file server handler from fs.FS
func (s *HTTPServer) fsHandler(prefix string, fsys fs.FS) http.Handler {
	handler := http.StripPrefix(prefix, http.FileServerFS(fsys))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.setStaticCacheHeaders(w, "", false)
		handler.ServeHTTP(w, r)
	})
}

// fsHandlerWithFallback serves files from fs.FS with a fallback image for missing files
func (s *HTTPServer) fsHandlerWithFallback(
	prefix string,
	fsys fs.FS,
	subdir string,
	fallbackFile string,
) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Extract filename from path
		urlPath := strings.TrimPrefix(r.URL.Path, prefix)
		filePath := subdir + "/" + urlPath

		// Try to read the requested file
		data, err := fs.ReadFile(fsys, filePath)
		if err != nil {
			// File not found - serve fallback
			fallbackPath := subdir + "/" + fallbackFile
			data, err = fs.ReadFile(fsys, fallbackPath)
			if err != nil {
				http.NotFound(w, r)
				return
			}
		}

		s.setStaticCacheHeaders(w, "", false)
		w.Header().Set("Content-Type", "image/webp")
		http.ServeContent(w, r, urlPath, time.Time{}, bytes.NewReader(data))
	})
}

// gzipFSHandlerDirect serves files directly from fs.FS with gzip support
// It looks for pre-compressed .gz files first
func (s *HTTPServer) gzipFSHandlerDirect(prefix string, fsys fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		urlPath := strings.TrimPrefix(r.URL.Path, prefix)
		acceptsGzip := strings.Contains(r.Header.Get("Accept-Encoding"), "gzip")

		// Only an asset already served gzipped carries this tag: answer before compressing it again.
		if etag := s.assetETag(true); acceptsGzip && etag != "" && r.Header.Get("If-None-Match") == etag {
			s.setStaticCacheHeaders(w, "Accept-Encoding", true)
			w.WriteHeader(http.StatusNotModified)
			return
		}

		body, gzipped, err := readAsset(fsys, urlPath, acceptsGzip)
		if err != nil {
			http.NotFound(w, r)
			return
		}

		if gzipped {
			w.Header().Set("Content-Encoding", "gzip")
			// ServeContent would slice the gzip stream, and a slice of it cannot be inflated.
			r.Header.Del("Range")
		}
		setContentType(w, urlPath)
		s.setStaticCacheHeaders(w, "Accept-Encoding", gzipped)
		http.ServeContent(w, r, urlPath, time.Time{}, bytes.NewReader(body))
	})
}

// readAsset prefers a pre-compressed sibling, then falls back to compressing on
// the fly. It reports whether the returned bytes are gzip-encoded.
func readAsset(fsys fs.FS, urlPath string, acceptsGzip bool) (body []byte, gzipped bool, err error) {
	if acceptsGzip {
		if data, err := fs.ReadFile(fsys, urlPath+".gz"); err == nil {
			return data, true, nil
		}
	}

	data, err := fs.ReadFile(fsys, urlPath)
	if err != nil {
		return nil, false, err
	}

	if !acceptsGzip || len(data) <= 1024 {
		return data, false, nil
	}

	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	if _, err := gz.Write(data); err != nil {
		return nil, false, err
	}
	if err := gz.Close(); err != nil {
		return nil, false, err
	}
	return buf.Bytes(), true, nil
}

// setContentType sets Content-Type header based on file extension
func setContentType(w http.ResponseWriter, path string) {
	switch {
	case strings.HasSuffix(path, ".js"):
		w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	case strings.HasSuffix(path, ".css"):
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
	case strings.HasSuffix(path, ".json"):
		w.Header().Set("Content-Type", "application/json")
	case strings.HasSuffix(path, ".xml"):
		w.Header().Set("Content-Type", "application/xml")
	}
}

// Listen creates the listener and HTTP server, so a caller knows the port is
// free before it announces the address. SetListenAddr must be called first if
// a specific address is required.
func (s *HTTPServer) Listen() error {
	if s.listener != nil {
		return nil
	}
	addr := s.bindAddr
	if addr == "" {
		addr = fmt.Sprintf(":%d", s.port)
	}
	listener, err := (&net.ListenConfig{}).Listen(context.Background(), "tcp", addr)
	if err != nil {
		return err
	}
	s.listener = listener
	s.server = &http.Server{
		Handler:           s.mux,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	return nil
}

// SetListenAddr overrides the listen address (e.g. "127.0.0.1:5001" on
// Android). Empty keeps the default ":<port>". Call before Listen/Start.
func (s *HTTPServer) SetListenAddr(addr string) { s.bindAddr = addr }

// Start listens and serves until Shutdown or an error. It blocks, matching
// the previous server behavior.
func (s *HTTPServer) Start() error {
	if err := s.Listen(); err != nil {
		return err
	}
	return s.Serve()
}

// Serve answers requests until Shutdown. Listen must have succeeded.
func (s *HTTPServer) Serve() error {
	return s.server.Serve(s.listener)
}

// Shutdown gracefully shuts down the HTTP server
func (s *HTTPServer) Shutdown(ctx context.Context) error {
	// Close all WebSocket connections first
	if s.wsHandler != nil {
		s.wsHandler.CloseAllClients()
	}

	if s.server != nil {
		return s.server.Shutdown(ctx)
	}
	return nil
}
