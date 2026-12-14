#!/usr/bin/env bash
# Packs every plugin in src/*.sdPlugin for a GitHub release.
#
# Usage: scripts/build-release.sh
# Output in dist/, for each plugin <id>:
#   <id>.sdPlugin                 installer file (ZIP data, no .zip ending, as the
#                                 StreamDock app expects; one <id>.sdPlugin folder inside)
#   TS115-<Name>-v<version>.zip   the same contents, for copying the folder by hand
# plus TS115-All-Plugins.zip with every plugin folder, to unzip into the plugins
# folder in one go.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"

# Generated files (manifests, shared lib copies) must match tools/app-plugins.json and src/shared.
node "$ROOT/tools/gen-plugins.mjs" --check

rm -rf "$DIST"
mkdir -p "$DIST/stage" "$DIST/all"

for SRC in "$ROOT"/src/*.sdPlugin; do
  FOLDER="$(basename "$SRC")"
  ID="${FOLDER%.sdPlugin}"

  # Checks: valid JSON, every file the manifest points to exists, JS parses.
  python3 - "$SRC" <<'EOF'
import json, sys, os
src = sys.argv[1]
for f in os.listdir(src):
    if f.endswith(".json"):
        json.load(open(os.path.join(src, f), encoding="utf-8"))
m = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
paths = [m["Icon"], m["CategoryIcon"], m.get("CodePathWin") or m["CodePath"]]
for a in m["Actions"]:
    paths.append(a["Icon"])
    paths += [s["Image"] for s in a.get("States", []) if "Image" in s]
    if "PropertyInspectorPath" in a:
        paths.append(a["PropertyInspectorPath"])
missing = [p for p in paths if not os.path.isfile(os.path.join(src, p))]
if missing:
    sys.exit(f"{os.path.basename(src)}: missing files: " + ", ".join(missing))
print(f"{os.path.basename(src)}: manifest ok, {len(m['Actions'])} actions, {len(paths)} files referenced")
EOF
  find "$SRC" -name '*.js' -not -path '*/node_modules/*' -print0 | xargs -0 -n1 node --check

  read -r NAME VERSION < <(python3 -c '
import json, re, sys
m = json.load(open(sys.argv[1], encoding="utf-8"))
name = re.sub(r"^TS115-", "", re.sub(r"[^A-Za-z0-9]+", "-", m["Name"].replace("++", "pp")).strip("-"))
print(name, m["Version"])' "$SRC/manifest.json")

  rm -rf "$DIST/stage"/*
  cp -R "$SRC" "$DIST/stage/"
  # Leave out local logs and macOS clutter.
  find "$DIST/stage" -name '.DS_Store' -delete
  find "$DIST/stage" -type d -name log -prune -exec rm -rf {} +
  (cd "$DIST/stage" && zip -qr -X "../$ID.sdPlugin" "$FOLDER")
  cp "$DIST/$ID.sdPlugin" "$DIST/TS115-$NAME-v$VERSION.zip"
  cp -R "$DIST/stage/$FOLDER" "$DIST/all/"
done

(cd "$DIST/all" && zip -qr -X "../TS115-All-Plugins.zip" .)
rm -rf "$DIST/stage" "$DIST/all"

echo
echo "built:"
ls -l "$DIST"
