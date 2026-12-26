//go:build dev

package assets

import "embed"

// Files is empty in a dev build, which compiles faster: -dev reads the disk instead.
var Files embed.FS
