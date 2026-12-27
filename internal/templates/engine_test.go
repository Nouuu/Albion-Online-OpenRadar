package templates

import (
	"strings"
	"testing"
	"testing/fstest"
)

// synthetic
func TestEngine_ReloadShowsAnEditWithoutARestart(t *testing.T) {
	page := func(text string) *fstest.MapFile {
		return &fstest.MapFile{Data: []byte(`{{define "layouts/base.gohtml"}}` + text + ` {{.Title}}{{end}}`)}
	}
	for _, tc := range []struct {
		name   string
		reload bool
		want   string
	}{
		{"dev", true, "after Radar"},
		{"production", false, "before Radar"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			files := fstest.MapFS{"layouts/base.gohtml": page("before")}
			e, err := NewEngine(files, tc.reload)
			if err != nil {
				t.Fatal(err)
			}
			files["layouts/base.gohtml"] = page("after")

			var out strings.Builder
			if err := e.RenderPage(&out, &PageData{Title: "Radar"}); err != nil {
				t.Fatal(err)
			}
			if out.String() != tc.want {
				t.Errorf("page = %q, want %q", out.String(), tc.want)
			}
		})
	}
}

// synthetic
func TestNewEngine_ReportsABrokenTemplate(t *testing.T) {
	if _, err := NewEngine(fstest.MapFS{"pages/x.gohtml": {Data: []byte(`{{if}}`)}}, false); err == nil {
		t.Error("a template that does not parse must stop the start")
	}
}
