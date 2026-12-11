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
For Node, use MiraBox's `SDNodeJsSDKV2` template
(https://github.com/MiraboxSpace/StreamDock-Plugin-SDK). Bundle dependencies (`ws`, etc.) with
`@vercel/ncc` into `plugin/build/index.js`, because the app's built-in Node has no npm packages.
On Windows, run PowerShell with
`spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", cmd])`.
Never build a command by concatenating user text into a string without quoting. Pass a
script file path or use `-EncodedCommand`.
Office control: PowerShell `New-Object -ComObject Excel.Application` /
`[Runtime.InteropServices.Marshal]::GetActiveObject("PowerPoint.Application")`.
Warn the user that work PCs may block unsigned scripts and COM automation.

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
2. HTML backends: run the fake host (`tools/test-host`, preview config `fake-streamdock`), open
   `http://localhost:8765/tools/test-host/harness.html`, then click keys, change settings and
   read the log. Point `server.mjs`/`harness.html` at the new plugin folder and action UUIDs if needed.
   Check the console for errors.
3. The fake host is only an approximation. Tell the user that the real check is on the TS115.

## 8. Release (GitHub, no marketplace)

- Bump `Version` in manifest.json and update the plugin path in `scripts/build-release.sh` /
  the workflow if you add a plugin.
- The release has two assets: `<id>.sdPlugin` (ZIP bytes, no `.zip` ending, with exactly one
  same-named folder inside) and `<Name>-v<ver>.zip` (same contents).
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
