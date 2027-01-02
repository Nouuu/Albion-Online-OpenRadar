#!/bin/bash
set -e
cd "$(dirname "$0")"

if xattr -p com.apple.quarantine OpenRadar >/dev/null 2>&1; then
    echo "Removing the block macOS puts on this download."
    xattr -d com.apple.quarantine OpenRadar
fi

if [ -r /dev/bpf0 ] && [ -w /dev/bpf0 ]; then
    exec ./OpenRadar "$@"
fi

echo "Reading the game traffic needs your Mac password. Nothing shows while you type."
exec sudo ./OpenRadar "$@"
