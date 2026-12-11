#!/usr/bin/env bash
# Packs the plugin for a GitHub release.
#
# Usage: scripts/build-release.sh
# Output in dist/:
#   com.diy.streamdock.ts115test.sdPlugin   installer file (ZIP data, no .zip ending,
#                                           as the StreamDock app expects)
#   TS115-Test-v<version>.zip               the same contents, for copying the
#                                           folder into the plugins folder by hand
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ID="com.diy.streamdock.ts115test"
SRC="$ROOT/src/$ID.sdPlugin"
DIST="$ROOT/dist"

VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["Version"])' "$SRC/manifest.json")"

# Basic checks: every file the manifest points to must exist.
python3 - "$SRC" <<'EOF'
import json, sys, os
src = sys.argv[1]
m = json.load(open(os.path.join(src, "manifest.json")))
paths = [m["Icon"], m["CategoryIcon"], m["CodePath"]]
for a in m["Actions"]:
    paths.append(a["Icon"])
    paths += [s["Image"] for s in a.get("States", []) if "Image" in s]
    if "PropertyInspectorPath" in a:
        paths.append(a["PropertyInspectorPath"])
missing = [p for p in paths if not os.path.isfile(os.path.join(src, p))]
if missing:
    sys.exit("missing files: " + ", ".join(missing))
print(f"manifest ok: {len(m['Actions'])} actions, {len(paths)} files referenced")
EOF

rm -rf "$DIST"
mkdir -p "$DIST/stage"
cp -R "$SRC" "$DIST/stage/"
find "$DIST/stage" \( -name '.DS_Store' -o -name '*.log' \) -delete

(cd "$DIST/stage" && zip -qr -X "../$ID.sdPlugin" "$ID.sdPlugin")
cp "$DIST/$ID.sdPlugin" "$DIST/TS115-Test-v$VERSION.zip"
rm -rf "$DIST/stage"

echo "built v$VERSION:"
ls -l "$DIST"
unzip -l "$DIST/$ID.sdPlugin" | tail -n +1 | head -40
