# StreamDock plugins for the Monstardeck TS115

Plugins for the Monstardeck TS115, built with MiraBox's
[StreamDock Plugin SDK](https://github.com/MiraboxSpace/StreamDock-Plugin-SDK) format so they can be
installed from this repository's Releases instead of the marketplace.

| Plugin | Keys | Needs |
|--------|------|-------|
| **TS115 Test** | Counter, Device Info | Nothing. Install this first. |
| **Obsidian (DIY)** | Open Note, New Note, Search, Obsidian Hotkey | Windows, Node.js in the app |
| **PowerPoint (DIY)** | Start Show, Next, Back, Blank Screen, End Show, Slide Counter (with timer) | Windows, Node.js, PowerPoint desktop |
| **Excel (DIY)** | Run Macro, Recalculate, Save, Next/Previous Sheet, Insert Date/Time | Windows, Node.js, Excel desktop |
| **Notepad++ (DIY)** | Open File (at a line), Notepad++ Hotkey | Windows, Node.js |
| **VS Code (DIY)** | Open Folder/File, Run Command (palette), VS Code Hotkey | Windows, Node.js |
| **Windows Terminal (DIY)** | Open Tab, Run in Tab, Background Job (RUN / OK / FAIL on the key) | Windows, Node.js |
| **Obsideck (TS115 port)** | Run Command, Open File. An existing open-source plugin, repacked. | Obsidian's Local REST API plugin |
| **VS Code decks (TS115 port)** | Execute Command, Terminal Command, Snippet, Language, Create Terminal, Open Folder. Existing, repacked. | Windows, the included VS Code extension |

Every key has a settings panel with a **Run now** button and a status line that says what went
wrong, e.g. "PowerPoint is not running" or "Set the vault name in the key's settings".

## Install

1. Download from this repository's **Releases** page.
2. Install one of these ways:
   - **One plugin, installer:** double-click `com.diy.streamdock.<name>.sdPlugin`. If the app
     doesn't open it, use a manual way.
   - **One plugin, manual:** unzip `TS115-<Name>-v<version>.zip` and copy the
     `com.diy.streamdock.<name>.sdPlugin` **folder** into the plugins folder.
   - **All plugins:** unzip `TS115-All-Plugins.zip` into the plugins folder.

   Plugins folder:
   - Windows: press `Win + R` and enter `%APPDATA%\HotSpot\StreamDock\plugins`
   - macOS: `~/Library/Application Support/HotSpot/StreamDock/plugins` (TS115 Test only)
   - If your Monstardeck app uses a different folder, put them next to the other `*.sdPlugin` folders there.
3. **Quit the Monstardeck/StreamDock app completely (including from the tray) and start it again.**
   The app only finds new plugin folders when it starts.
4. Find the categories (e.g. **PowerPoint (DIY)**) in the action list and drag keys onto the deck.
   Click a key to fill in its settings (vault name, file path, command, ...).

### Check the TS115 Test plugin first

- **Counter's number goes up on each press:** plugins work. Check that the number survives an app restart.
- **The keys show their picture but nothing changes on press:** the app loaded the manifest, but the
  plugin's code isn't running. Send a screenshot.
- **No TS115 Test category:** the app didn't load the plugin. Check the folder path and name, and
  that you restarted the app.

Note the **APP** page of Device Info: it shows the app version. The app plugins need the app's
built-in Node.js, which MiraBox added in StreamDock **3.10.188.226** (Windows). If the version is
older, the app plugins' keys will show their pictures but do nothing.

### If an app plugin key does nothing

1. Open the key's settings and press **Run now**. The status line shows the error.
2. Look at the plugin's log: `%APPDATA%\HotSpot\StreamDock\plugins\com.diy.streamdock.<name>.sdPlugin\plugin\log\plugin.log`.
3. Common causes:
   - **"... is not running"**: Excel/PowerPoint/the app must already be open. The plugins don't start them.
   - **Timed out / "call was rejected"**: Excel is in cell-edit mode or a dialog box is open. Press Esc and try again.
   - **PowerShell errors about policy or "language mode"**: your PC's IT policy blocks PowerShell
     or COM automation. Most keys go through PowerShell; only VS Code's Open, Notepad++'s Open and
     the Windows Terminal keys don't. Ask IT, or use the app's built-in Hotkey action instead.
   - **Hotkey keys type into the wrong window**: Windows sometimes refuses to switch windows.
     Click the app once, then use the key.

## Ports of existing open-source plugins

Two plugins in the release were **not written here**. They are existing MIT-licensed Stream Deck
plugins, repacked so the TS115's StreamDock app has a better chance of loading them. Only a few
manifest fields are changed; their code is exactly as the authors released it. Each folder has
`TS115-PORT.txt` (what changed and why) and `LICENSE-upstream.txt`. The build downloads the
original release files and checks their SHA-256 (`third_party/ports.json`,
`tools/build-third-party.py`), so no copy of them is stored in this repository.

| Port | Original | Changed | To use it |
|------|----------|---------|-----------|
| **Obsideck (TS115 port)** | [j4ckofalltrades/obsideck](https://github.com/j4ckofalltrades/obsideck) v1.1.4, MIT, by Jordan Duabe | Minimum app version 6.4 → 2.9 (6.4 is an Elgato app version), name | Install Obsidian's **Local REST API** community plugin, turn on its **non-encrypted (HTTP) server**, then put `http://127.0.0.1:27123` and its API key in the key settings. HTTPS may fail because of its self-signed certificate. |
| **VS Code decks (TS115 port)** | [nicollasricas/decks-vscode](https://github.com/nicollasricas/decks-vscode) 5.1.3, MIT, by Nicollas R. | Program path gets `.exe` (MiraBox templates always write it), minimum app version 4.1 → 2.9, zip paths `\` → `/`, name | Also install the VS Code extension from the release: `code --install-extension vscode-streamdeck-4.1.5.vsix`. Last updated upstream in 2020. |

**Compatibility was checked by reading the code, not by running it on a TS115.** Both use the
same connection protocol, events and argument names as MiraBox's own templates, and lowercase
UUIDs (a MiraBox requirement). Whether the app really loads them is still unknown. They are not
made or endorsed by their authors: report TS115 problems here, not upstream.

## How the app plugins work

```
TS115 key ─USB─ Monstardeck app ─WebSocket─ plugin (Node.js, started by the app)
                                              └─ one hidden PowerShell process
                                                   ├─ COM automation: Excel, PowerPoint
                                                   ├─ bring a window to the front + SendKeys
                                                   └─ open obsidian:// links
                                              └─ starts programs: Code.exe, notepad++.exe, wt.exe
```

- The app starts each plugin with its built-in Node.js 20 (`CodePath: plugin/index.js`). The
  plugins use no npm packages and need no build step.
- One PowerShell process starts on the first key press and stays running, so "next slide" takes
  milliseconds instead of the second it takes to start PowerShell each time.
- Your settings travel to PowerShell as data, never pasted into script text. Commands you type
  for Windows Terminal run exactly as typed, the same as typing them in a terminal.
- **Background Job** runs the command hidden. The key shows `RUN 0:12`, then `OK 1:05` or `FAIL 1`.
  Press it while it runs to stop it. Output goes to `%TEMP%\ts115-job-<label>.log`.

## 설치 방법 (한국어)

1. 이 저장소의 **Releases**에서 내려받습니다.
2. 하나만 설치: `com.diy.streamdock.<이름>.sdPlugin` 더블클릭, 또는 zip을 풀어 폴더를 플러그인 폴더에 복사.
   전부 설치: `TS115-All-Plugins.zip`을 플러그인 폴더에 압축 해제.
   - Windows 플러그인 폴더: `Win + R` → `%APPDATA%\HotSpot\StreamDock\plugins`
3. 몬스타덱 앱을 **트레이까지 완전히 종료한 뒤 다시 실행**합니다.
4. 동작 목록에서 카테고리(예: **PowerPoint (DIY)**)를 찾아 키에 끌어다 놓고, 키를 눌러 설정(보관함 이름, 파일 경로, 명령 등)을 채웁니다.
   설정 패널의 **지금 실행** 버튼과 상태 줄로 바로 시험해 볼 수 있습니다.

먼저 **TS115 Test**로 플러그인이 동작하는지 확인하세요. 앱 플러그인(Obsidian, PowerPoint 등)은
앱에 내장된 Node.js가 필요합니다(StreamDock 3.10.188.226 이상, Windows). Device Info의 APP 페이지에서 버전을 확인할 수 있습니다.

**기존 오픈소스 이식판(TS115 port) 2개**는 따로 내려받습니다. 코드는 원작자의 것이고, 설정 몇 줄만 바꿨습니다.
- **Obsideck (TS115 port)**: Obsidian에 **Local REST API** 커뮤니티 플러그인을 설치하고, 그 설정에서 **HTTP(비암호화) 서버**를 켠 뒤
  키 설정에 `http://127.0.0.1:27123`과 API 키를 넣습니다.
- **VS Code decks (TS115 port)**: 릴리스의 `vscode-streamdeck-4.1.5.vsix`도 설치합니다
  (`code --install-extension vscode-streamdeck-4.1.5.vsix`).

## Develop

```
src/com.diy.streamdock.ts115test.sdPlugin/   test plugin (HTML backend)
src/com.diy.streamdock.<app>.sdPlugin/       app plugins (Node backend)
  plugin/index.js                            the plugin's actions (written by hand)
  plugin/lib/  propertyInspector/pi.js       copies of src/shared (generated)
  manifest.json  en.json  ko.json            generated from tools/app-plugins.json
  propertyInspector/index.html, schema.js    generated settings panel
  static/                                    icons (tools/make_app_icons.py)
src/shared/                                  code shared by the app plugins: WebSocket client,
                                             runtime, PowerShell host, settings panel
tools/app-plugins.json                       names, tooltips, settings fields and icons of every app action
tools/gen-plugins.mjs                        writes the generated files (--check verifies them)
tools/make_app_icons.py, tools/make_icons.py icons (need Pillow)
tools/test-host/                             fake StreamDock app for testing in a browser
scripts/build-release.sh                     builds the files in dist/
.github/workflows/release.yml                publishes a release when you push a v* tag
```

**Add or change an action:** edit `tools/app-plugins.json` and the plugin's `plugin/index.js`, then run

```bash
node tools/gen-plugins.mjs && python3 tools/make_app_icons.py
```

**Test without the device:**

```bash
cd tools/test-host && npm install && npm start
```

Then open <http://127.0.0.1:8765/tools/test-host/harness.html> and pick a plugin. Node plugins run
in **dry-run mode** there: each key press logs the PowerShell request or program it would start
instead of touching real apps (Background Job really runs, with `sh`). It only approximates the
real app, and PowerShell/COM code only runs on Windows, so always confirm on the TS115's PC.

**Release:** bump `version` in `tools/app-plugins.json` (or `Version` in the test plugin's
manifest), regenerate, then push a tag:

```bash
git tag v0.2.0 && git push origin v0.2.0
```

GitHub Actions builds `dist/` and attaches every file to the release. To build locally, run
`scripts/build-release.sh`.

## Where the pieces come from (조각모음)

This repository is a patchwork: most of it was written with an AI assistant, some files are
copied from an existing open-source SDK, and the rest follows formats and ideas that already
existed. Nothing here is an official Monstardeck, MiraBox or Elgato product.

| Part | Origin |
|------|--------|
| `src/shared/` (WebSocket client, runtime, PowerShell host, settings panel), every `plugin/index.js`, the test plugin's `draw.js` and Counter settings panel, `tools/`, `scripts/`, `.github/`, this README | **Written with AI** (Claude, Anthropic's coding assistant), at the repo owner's direction. Tested only against the fake StreamDock in `tools/test-host`, not yet on the TS115. |
| Icons (`static/*.png`) | **Drawn by scripts** written with AI (`tools/make_icons.py`, `tools/make_app_icons.py`). Plain letters and shapes, not the apps' logos. |
| `plugin/utils/`, `propertyInspector/utils/` (test plugin), `static/css/` (every plugin) | **Copied unchanged** from MiraBox's [StreamDock Plugin SDK](https://github.com/MiraboxSpace/StreamDock-Plugin-SDK) (MIT). See `THIRD_PARTY_LICENSE_MiraBox.txt`, also included in each plugin folder. |
| Plugin format: `manifest.json`, the WebSocket protocol, how the app starts Node plugins | **Follows existing formats** from MiraBox's SDK and docs, which follow Elgato's Stream Deck SDK. No code copied beyond the row above. |
| The plan (test plugin first, StreamDock folders, icons and plugins as separate jobs) | Started from a **ChatGPT** conversation, then checked against MiraBox's SDK. |
| Feature ideas for the DIY plugins | Looked at existing plugins ([Obsideck](https://github.com/j4ckofalltrades/obsideck), [vscode-deck](https://github.com/nicollasricas/vscode-deck), Elgato's PowerPoint plugin). **No code taken** from them into the DIY plugins. |
| **Obsideck (TS115 port)**, **VS Code decks (TS115 port)** | **Existing open-source plugins** (MIT) by their authors, downloaded from their releases at build time and repacked with small manifest changes. See "Ports of existing open-source plugins". |

**한국어 요약:** 이 저장소는 조각모음입니다. 대부분의 코드는 AI(Claude)로 작성했고, 일부 파일은
MiraBox StreamDock SDK(MIT 라이선스)에서 그대로 가져왔으며, Obsideck과 VS Code decks 두 개는
기존 오픈소스 플러그인(MIT)을 원본 그대로 받아 설정 몇 줄만 TS115에 맞게 고쳐 다시 묶은 것이고, 플러그인 형식과 아이디어는 기존 SDK와
플러그인을 따랐습니다. 아이콘은 스크립트로 그린 단순한 글자와 도형이며 각 앱의 로고가 아닙니다.
실제 TS115에서는 아직 검증하지 않았습니다.

Obsidian, PowerPoint, Excel, Notepad++, VS Code, Windows Terminal, Stream Deck, StreamDock and
Monstardeck are trademarks of their owners. Their names here only say which app a plugin controls.
