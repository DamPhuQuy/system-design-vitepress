#!/usr/bin/env bash
set -euo pipefail
mkdir -p store
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 -m zipapp src -o "$tmp/job.pyz"
check() {
    local result
    result=$(printf '%b' "$1" | python3 "$tmp/job.pyz")
    if [[ $result != "$2" ]]; then
        printf 'expected %s, got %s\n' "$2" "$result" >&2
        exit 1
    fi
}
check '60\n40\n' 100
check '' 0
if printf 'oops\n' | python3 "$tmp/job.pyz" 2>/dev/null; then
    echo 'accepted malformed input' >&2
    exit 1
fi
digest=$(sha256sum "$tmp/job.pyz" | cut -d' ' -f1)
cp "$tmp/job.pyz" "store/$digest.pyz"
printf '%s\n' "$digest"
