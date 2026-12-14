#!/usr/bin/env python3
"""Builds the TS115 ports of existing open-source plugins listed in third_party/ports.json.

Usage: python3 tools/build-third-party.py [OUT_DIR]      (default: build/third_party)

For each port:
  1. download the original release file and check its SHA-256 (stops on mismatch),
  2. unpack it with every path normalized to "/" (some originals use "\\"),
  3. change only the manifest fields listed under "patch" (nothing else is edited),
  4. add the upstream LICENSE and a TS115-PORT.txt that says what changed and why.
Extra release assets (e.g. a companion VS Code extension) are downloaded,
checked and copied to OUT_DIR/assets/.
The archive is only unpacked and repacked here; nothing in it is executed.
"""
import copy
import hashlib
import json
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / "third_party" / "ports.json").read_text(encoding="utf-8"))
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "build" / "third_party"
CACHE = ROOT / "build" / "cache"


def fetch(url, sha256):
    CACHE.mkdir(parents=True, exist_ok=True)
    target = CACHE / sha256
    if not target.exists():
        print(f"  downloading {url}")
        req = urllib.request.Request(url, headers={"User-Agent": "ts115-plugin-build"})
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
        got = hashlib.sha256(data).hexdigest()
        if got != sha256:
            sys.exit(f"SHA-256 mismatch for {url}\n  expected {sha256}\n  got      {got}")
        target.write_bytes(data)
    return target


def merge(dst, patch):
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict):
            merge(dst[k], v)
        else:
            dst[k] = v


def safe_extract(zip_path, dest, folder):
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            name = info.filename.replace("\\", "/")
            parts = PurePosixPath(name).parts
            if not parts or parts[0] != folder or ".." in parts or name.startswith("/"):
                sys.exit(f"unexpected path in archive: {info.filename!r}")
            out = dest.joinpath(*parts)
            if name.endswith("/"):
                out.mkdir(parents=True, exist_ok=True)
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(z.read(info))


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "assets").mkdir(parents=True)
    for p in SPEC["ports"]:
        folder = f"{p['id']}.sdPlugin"
        print(f"{p['title']}:")
        safe_extract(fetch(p["release"]["url"], p["release"]["sha256"]), OUT, folder)
        d = OUT / folder

        mpath = d / "manifest.json"
        manifest = json.loads(mpath.read_text(encoding="utf-8-sig"))
        before = copy.deepcopy({k: manifest.get(k) for k in p["patch"]})
        merge(manifest, p["patch"])
        mpath.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        shutil.copyfile(fetch(p["licenseFile"]["url"], p["licenseFile"]["sha256"]), d / "LICENSE-upstream.txt")
        lines = [
            f"{p['title']}, repacked for the Monstardeck TS115 (MiraBox StreamDock app).",
            "",
            f"Original: {p['upstream']}",
            f"Author:   {p['author']}",
            f"License:  {p['license']} (see LICENSE-upstream.txt)",
            f"Release:  {p['release']['url']}",
            f"SHA-256:  {p['release']['sha256']}",
            "",
            "Changed in manifest.json (nothing else was edited):",
        ]
        for k, v in p["patch"].items():
            lines.append(f"  {k}: {json.dumps(before.get(k))} -> {json.dumps(v)}")
        lines += ["", "Why:"] + [f"  {k}: {v}" for k, v in p["why"].items()]
        lines += ["", f"Needs: {p['needs']}", "",
                  "This port is not made or endorsed by the original author. Report TS115 problems to",
                  "https://github.com/Procrast431/ts115-streamdock-plugins, not upstream."]
        (d / "TS115-PORT.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

        for a in p.get("extraAssets", []):
            shutil.copyfile(fetch(a["url"], a["sha256"]), OUT / "assets" / a["name"])
            print(f"  asset {a['name']}")
        print(f"  -> {d.relative_to(ROOT) if d.is_relative_to(ROOT) else d}")


if __name__ == "__main__":
    main()
