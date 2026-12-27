package server

import (
	"html"
	"net/http"
	"strings"
	"testing"

	"github.com/nospy/albion-openradar/internal/templates"
)

// The catch-all route answers any path with the radar page, so a 200 alone proves nothing.
func TestEveryMenuPathServesItsOwnPage(t *testing.T) {
	s := newTestServer(t, "2.2.3", false)

	for _, item := range templates.DefaultNavItems() {
		page := strings.TrimPrefix(item.Path, "/")
		if page == "" {
			page = "radar"
		}

		full := do(s, http.MethodGet, item.Path, nil)
		if full.Code != http.StatusOK {
			t.Fatalf("%s: status %d", item.Path, full.Code)
		}
		if !strings.Contains(full.Body.String(), `data-page="`+page+`"`) {
			t.Errorf("%s does not render the page %q", item.Path, page)
		}
		if title := `<title id="page-title">OpenRadar - ` + html.EscapeString(item.Label) + `</title>`; !strings.Contains(full.Body.String(), title) {
			t.Errorf("%s: no %s", item.Path, title)
		}

		partial := do(s, http.MethodGet, item.Path, map[string]string{"Hx-Request": "true"}).Body.String()
		if !strings.Contains(partial, "pc.dataset.page = '"+page+"'") || strings.Contains(partial, "<html") {
			t.Errorf("%s: the HTMX part is not the page %q alone", item.Path, page)
		}
		if n := strings.Count(partial, "registerBoundPage('"+page+"'"); n != 1 || strings.Count(partial, "registerBoundPage('") != 1 {
			t.Errorf("%s registers the page %q %d times", item.Path, page, n)
		}
		if s.tmpl.HasTemplate("scripts/"+page) && !strings.Contains(partial, "registerBoundPage('"+page+"', {") {
			t.Errorf("%s has a script of its own that the page never runs", item.Path)
		}
		if page != "radar" && strings.Contains(partial, `id="radarLayout"`) {
			t.Errorf("%s falls back to the radar content", item.Path)
		}
	}
}

func TestHomeIsTheRadar(t *testing.T) {
	s := newTestServer(t, "2.2.3", false)
	if home := do(s, http.MethodGet, "/home", nil); !strings.Contains(home.Body.String(), `<title id="page-title">OpenRadar - Radar</title>`) {
		t.Errorf("/home does not serve the radar, status %d", home.Code)
	}
}
