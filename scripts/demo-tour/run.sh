#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-$ROOT/pagedex-tour-$(date +%Y-%m-%d).mp4}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/pagedex-tour.XXXXXX")"

cleanup() {
  if [[ "${TOUR_KEEP:-0}" != "1" ]]; then
    rm -rf "$WORK"
  else
    echo "Kept frames in $WORK"
  fi
}
trap cleanup EXIT

cd "$ROOT"
echo "Building PageDex client..."
pnpm build

echo "Recording tour chapters..."
node --no-warnings "$ROOT/scripts/demo-tour/record.mjs" "$WORK"

echo "Composing MP4 with chapters..."
node --no-warnings "$ROOT/scripts/demo-tour/compose.mjs" "$ROOT" "$WORK" "$OUT"
echo "Saved: $OUT"
