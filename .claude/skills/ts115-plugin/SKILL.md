---
name: ts115-plugin
description: Build, change, test and release StreamDock-format plugins for the Monstardeck TS115 (MiraBox StreamDock family) in this repo, installed by hand from GitHub Releases instead of the marketplace. Use when asked to make a new TS115/Monstardeck/StreamDock plugin or key action, add icons, choose between an HTML-only and a Node.js backend (e.g. for PowerShell, Excel or PowerPoint control), package a release, or explain how the plugin is structured. Triggers include "플러그인 만들어", "새 키 추가", "몬스타덱", "StreamDock", "sdPlugin".
---

# TS115 plugin builder

The TS115 app is assumed to be a MiraBox StreamDock rebrand. Plugins are Elgato-style
`.sdPlugin` folders that the app launches and talks to over a local WebSocket. This repo's
reference implementation is `src/com.diy.streamdock.ts115test.sdPlugin/`. Copy its patterns
instead of inventing new ones.

Check `memory` / the README for the latest real-device test result before assuming
anything works on the TS115. If the test plugin has not been confirmed on the device, say so.

## 1. How a plugin works

```
TS115 keys ─USB─ Monstardeck app ─ws://127.0.0.1:<port>─ plugin (HTML page or Node process)
```

1. The app starts each plugin and calls `connectElgatoStreamDeckSocket(port, uuid, registerEvent, info)`.
2. The plugin opens the WebSocket and sends `{event: registerEvent, uuid}`.
3. The app sends events: `willAppear`, `keyDown`, `keyUp`, `didReceiveSettings`, `sendToPlugin`,
   `deviceDidConnect`, `propertyInspectorDidAppear`, `willDisappear`.
4. The plugin replies with commands: `setImage`, `setTitle`, `setSettings`, `setState`,
   `showOk`, `showAlert`, `openUrl`, `logMessage`, `sendToPropertyInspector`.

Every event for a key carries `context` (that key instance's id). Keep all per-key state in
maps keyed by `context`, and clear them on `willDisappear`.

## 2. Pick the backend first

| Need | Backend | Manifest |
|------|---------|----------|
| Draw on keys, counters, timers, open URLs, settings | **HTML/JS** (like the test plugin) | `"CodePath": "plugin/index.html"` |
| Run PowerShell/terminal commands, read files/logs, control Excel/PowerPoint (COM), system stats | **Node.js** | `"CodePath": "plugin/index.js"` + `"Nodejs": {"Version": "20"}`; app ≥ 3.10.188.226 (Win) |
| Plain hotkeys (next slide = `→`, `Ctrl+S`) | **No plugin** | Use the app's built-in hotkey action |

HTML plugins cannot start processes or touch files. Do not try to work around this. Switch to Node.
For Node, follow this repo's app plugins (`src/com.diy.streamdock.{obsidian,powerpoint,excel,notepadpp,vscode,wterminal}.sdPlugin`),
not MiraBox's ncc-bundled template:
- Shared code lives in `src/shared/` and is copied into each plugin by `node tools/gen-plugins.mjs`:
  `plugin/lib/ws.js` (WebSocket client with no dependencies; Node 20 has no global WebSocket),
  `plugin/lib/sd.js` (runtime: `sd.start({name, actions})`, each action has
  `defaults/appear/disappear/press/settingsChanged(key)`; a thrown error shows an alert and appears on the panel's status line),
  `plugin/lib/win.js` (one persistent PowerShell host: `win.defineScript(name, ps, mock)` + `win.ps(name, args)`;
  `sendHotkey`, `sendSteps`, `openUri`, `launch`, `shellCommand`, `wtArg`), and
  `propertyInspector/pi.js` (one generic settings panel built from `schema.js`).
- Names, tooltips (en/ko), settings fields, glyphs and labels are in `tools/app-plugins.json`. Run
  `node tools/gen-plugins.mjs` (manifest, lang files, panel) and `python3 tools/make_app_icons.py --sheet <png>`.
  Only `plugin/index.js` is handwritten. Never edit the copies in `plugin/lib/`.
- PowerShell scripts start with `param($a)`. User text travels only in `$a` (JSON), never in script text.
  The host defines `Focus-App` and `Get-ComApp` for scripts. User commands for a shell go through
  `-EncodedCommand` (`win.shellCommand`).
- Office: `Get-ComApp 'Excel.Application' 'Excel'` / `'PowerPoint.Application'` (GetActiveObject; it never starts the app).
- Off Windows, or with `TS115_DRYRUN=1`, `win.ps` returns each script's `mock` and `launch` only logs, so the fake host can run Node plugins.
Warn the user that work PCs may block PowerShell (Constrained Language Mode) and COM automation.

## 3. Folder layout

```
src/com.diy.streamdock.<name>.sdPlugin/
  manifest.json
  en.json, ko.json                 names/tooltips per action UUID ("Localization": {})
  plugin/index.html                HTML backend: loads utils/common.js, draw.js, index.js
  plugin/index.js                  one object per action
  plugin/draw.js                   canvas → PNG key images
  plugin/utils/                    MiraBox SDK helpers (MIT, copy unchanged)
  propertyInspector/<action>/      settings panel (index.html + index.js)
  propertyInspector/utils/         MiraBox PI helpers (copy unchanged)
  static/                          icons + static/css/sdpi.css
```

Naming rules, all of which must match or the action silently does nothing:
- Folder `com.diy.streamdock.<name>.sdPlugin`, all lowercase.
- Action UUID `com.diy.streamdock.<name>.<action>`.
- The **last UUID segment** is the property name in `plugin/index.js`: `...<name>.counter` → `plugin.counter`.
- The same UUID is a key in every `<lang>.json`.

## 4. manifest.json essentials

- `SDKVersion: 3`, `Version`, `Author: "DIY"`, `Category`, `OS` (windows + mac), `Software.MinimumVersion`.
- Icons: plugin `Icon` 128×128, `CategoryIcon` 48×48, action `Icon` 40×40, `States[].Image` 72×72
  (draw at 144 for sharpness). Add `@2x` copies. Use real `.png` paths that exist.
- Actions that draw their own image: `"UserTitleEnabled": false` so the user's title doesn't cover it.
- `"Controllers": ["Keypad"]` for the TS115's 15 keys (5 × 3).

## 5. Code patterns (HTML backend)

```js
const plugin = new Plugins("<name>");
plugin.<action> = new Actions({
  default: { /* default settings */ },
  _willAppear({ context, payload }) { /* store payload (width/height), draw */ },
  _willDisappear({ context }) { /* clear timers + maps */ },
  keyUp({ context }) { /* do the thing, setSettings, redraw */ },
  didReceiveSettings({ context, payload }) { /* merge settings, redraw */ },
  sendToPlugin({ context, payload }) { /* messages from the settings panel */ },
});
```

- `Actions` fills `this.data[context]` from defaults + saved settings before `_willAppear`.
- Persist with `window.socket.setSettings(context, data)`; it survives app restarts.
- Draw keys with a `<canvas>` sized from `payload.width/height` (fallback 144) and send
  `toDataURL("image/png")` via `setImage`. Avoid SVG: StreamDock only renders SVG Tiny 1.2.
- Timers: use `plugin.setInterval(id, fn, ms)` (worker-based, not throttled), keyed by context.
- Settings panel: set `$local = false` (English-only page), read/write via `$settings.x = ...`
  (auto-saved), and send actions with `$websocket.sendToPlugin({...})`.

## 6. Icons

Generate icons with a script, not by hand. Extend `tools/make_icons.py` (Pillow, 4× supersampled,
dark theme `#14161c` / panel `#1f232c` / accent `#3ddc97`). Then render a contact sheet and
**look at it** before shipping.

## 7. Test before release

1. `python3 -m json.tool` on every JSON file. `scripts/build-release.sh` also checks that every
   manifest path exists.
2. Run the fake host (`tools/test-host`, preview config `fake-streamdock`), open
   `http://localhost:8765/tools/test-host/harness.html?plugin=<id>`, pick the plugin, click keys, use ⚙ for
   settings and read the log. It lists every `src/*.sdPlugin` and starts Node plugins itself in dry-run mode.
   Check the console for errors.
3. The fake host is only an approximation. Tell the user that the real check is on the TS115.

## 8. Release (GitHub, no marketplace)

- Bump `version` in `tools/app-plugins.json` (app plugins) or `Version` in the test plugin's manifest.
  `scripts/build-release.sh` packs every `src/*.sdPlugin` automatically and fails if
  `gen-plugins.mjs --check` finds stale generated files.
- Per plugin the release has `<id>.sdPlugin` (ZIP bytes, no `.zip` ending, with exactly one
  same-named folder inside) and `TS115-<Name>-v<ver>.zip` (same contents), plus `TS115-All-Plugins.zip`.
  Release notes come from `.github/release-notes.md`.
- Commit, then `git tag vX.Y.Z && git push origin vX.Y.Z`. `.github/workflows/release.yml`
  builds and publishes. Commit and push only when the user asks.
- User install: copy the folder to `%APPDATA%\HotSpot\StreamDock\plugins\`
  (macOS `~/Library/Application Support/HotSpot/StreamDock/plugins/`), fully quit the app
  (including the tray), and restart it. The app only scans for plugins at startup.

## 9. Common failures

| Symptom | Cause |
|---------|-------|
| Category missing | Wrong folder name/path, invalid JSON, or the app wasn't restarted |
| Key shows its static image but presses do nothing | Code didn't load: bad `CodePath`, a JS error, or the UUID's last segment doesn't match `plugin.<x>` |
| Blank key after `setImage` | Bad data URL, or an SVG with unsupported features |
| Settings lost | Forgot `setSettings`, or overwrote `this.data[context]` without merging |
| Node plugin dies on start | Dependencies not bundled, or `Nodejs` block missing / app too old |
| Plugin stops restarting | The app allows ~50 restarts per session. Restart the app. |
