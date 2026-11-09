#!/bin/bash
# Smoke-tests a built Elemental Brawl .dmg or .zip on macOS:
#   verifies + mounts the image (or unpacks the zip the way Archive Utility does),
#   checks architectures and the code signature, then launches the packaged app
#   and plays full bot-driven matches.
# Usage: scripts/smoke-test-mac.sh path/to/Elemental-Brawl.dmg|.zip
set -euo pipefail
PKG="$1"
APP_DIR="$(mktemp -d)"

if [[ "$PKG" == *.zip ]]; then
  ditto -x -k "$PKG" "$APP_DIR"
else
  MNT="$(mktemp -d)/eb"
  hdiutil verify "$PKG"
  hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$PKG"
  ls -la "$MNT"
  cp -R "$MNT/Elemental Brawl.app" "$APP_DIR/"
  hdiutil detach "$MNT"
fi

APP="$APP_DIR/Elemental Brawl.app"
BIN="$APP/Contents/MacOS/Elemental Brawl"
lipo -info "$BIN"
lipo -info "$APP/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework"
codesign -dv "$APP" 2>&1 | head -6
codesign --verify --deep --strict --verbose=2 "$APP"
plutil -p "$APP/Contents/Info.plist" | grep -E 'CFBundle(Name|Identifier|ShortVersionString|IconFile)'

run_match() {
  local test="$1" extra="${2:-}"
  local log
  log="$(mktemp)"
  echo "=== Playing: $test $extra"
  env EB_AUTOTEST="$test" EB_AUTOQUIT=1 $extra "$BIN" >"$log" 2>&1 &
  local pid=$!
  for _ in $(seq 1 360); do
    if grep -q MATCH_RESULT "$log"; then break; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 1
  done
  kill "$pid" 2>/dev/null || true
  if grep -q MATCH_RESULT "$log"; then
    grep MATCH_RESULT "$log"
    return 0
  fi
  echo "--- no result; last log lines:"
  tail -40 "$log"
  return 1
}

for t in "autotest=duel&char=vesta&opp=juno&speed=4&difficulty=hard" \
         "autotest=ffa&char=halvard&bots=5&ko=2&speed=4&difficulty=medium"; do
  # Prefer the real GPU; fall back to software WebGL if the VM has none.
  run_match "$t" || run_match "$t" "EB_SWIFTSHADER=1"
done
echo "Smoke test passed."
