package templates

import (
	"html/template"
	"io"
	"io/fs"
)

// Engine renders the pages from the .gohtml files.
type Engine struct {
	files     fs.FS
	reload    bool
	templates *template.Template
}

// NewEngine parses every template of files. With reload, each render parses them
// again, so an edit shows on the next page load.
func NewEngine(files fs.FS, reload bool) (*Engine, error) {
	t, err := parse(files)
	if err != nil {
		return nil, err
	}
	return &Engine{files: files, reload: reload, templates: t}, nil
}

func parse(files fs.FS) (*template.Template, error) {
	return template.ParseFS(files, "*/*.gohtml")
}

func (e *Engine) render(w io.Writer, name string, data *PageData) error {
	t := e.templates
	if e.reload {
		var err error
		if t, err = parse(e.files); err != nil {
			return err
		}
	}
	return t.ExecuteTemplate(w, name, data)
}

// RenderPage renders a page inside the base layout.
func (e *Engine) RenderPage(w io.Writer, data *PageData) error {
	return e.render(w, "layouts/base.gohtml", data)
}

// RenderPartial renders the page content alone, for HTMX requests.
func (e *Engine) RenderPartial(w io.Writer, data *PageData) error {
	return e.render(w, "layouts/content.gohtml", data)
}

// HasTemplate checks if a template exists.
func (e *Engine) HasTemplate(name string) bool {
	return e.templates.Lookup(name) != nil
}
