//go:build !dev

package assets

import "embed"

// Files holds what the web server serves, compiled into the binary, at its repository
// path. web/scripts has no `all:` so Go embed skips _*.test.js and __fixtures__/.
//
//go:embed all:web/images web/scripts all:web/ao-bin-dumps all:web/sounds all:web/styles all:internal/templates
var Files embed.FS
