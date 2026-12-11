# TS115 Test: a StreamDock plugin for the Monstardeck TS115

A small test plugin. It checks whether the Monstardeck TS115 software loads plugins built with
MiraBox's [StreamDock Plugin SDK](https://github.com/MiraboxSpace/StreamDock-Plugin-SDK), so you
can install plugins from GitHub instead of the marketplace.

It adds two keys under the **TS115 Test** category:

| Key | What it does | What it proves |
|-----|--------------|----------------|
| **Counter** | Counts presses. The settings panel has a step size and a reset button. | The plugin runs, gets key presses, draws on the key and saves settings. |
| **Device Info** | Each press shows the next page: device name, key grid, this key's position and pixel size, app version, plugin version. | What the app reports about the TS115. That's useful for building the next plugins. |

The plugin is plain HTML and JavaScript (`CodePath: plugin/index.html`). It needs no Node.js and
no build step, and it makes no network calls.

## Install

1. Download the latest release from this repository's **Releases** page.
2. Install it one of two ways:
   - **Installer:** double-click `com.diy.streamdock.ts115test.sdPlugin`. If the app doesn't
     open it, use the manual way.
   - **Manual:** unzip `TS115-Test-v<version>.zip`. Then copy the
     `com.diy.streamdock.ts115test.sdPlugin` **folder** into the plugins folder:
     - Windows: press `Win + R` and enter `%APPDATA%\HotSpot\StreamDock\plugins`
     - macOS: `~/Library/Application Support/HotSpot/StreamDock/plugins`
     - If your Monstardeck app uses a different folder, put it next to the other
       `*.sdPlugin` folders there.
3. **Quit the Monstardeck/StreamDock app completely (including from the tray) and start it again.**
   The app only finds new plugin folders when it starts.
4. Find the **TS115 Test** category in the action list. Drag **Counter** and **Device Info** onto keys.

### Did it work?

- **Counter's number goes up on each press:** plugins work. Check that the number survives an app restart.
- **The keys show their picture but nothing changes on press:** the app loaded the manifest, but the
  plugin's code isn't running. Send a screenshot.
- **No TS115 Test category:** the app didn't load the plugin. Check the folder path and name, and
  that you restarted the app.

Write down what the **Device Info** pages show (device name, grid, key size, app version). Those
details decide how the next plugins and icons should be made.

## 설치 방법 (한국어)

1. 이 저장소의 **Releases**에서 최신 버전을 내려받습니다.
2. 둘 중 하나로 설치합니다.
   - `com.diy.streamdock.ts115test.sdPlugin` 파일을 더블클릭합니다.
   - 또는 `TS115-Test-v<버전>.zip`의 압축을 풀고, 안에 있는 `com.diy.streamdock.ts115test.sdPlugin`
     **폴더**를 플러그인 폴더에 복사합니다.
     - Windows: `Win + R` → `%APPDATA%\HotSpot\StreamDock\plugins`
     - macOS: `~/Library/Application Support/HotSpot/StreamDock/plugins`
3. 몬스타덱 앱을 **트레이까지 완전히 종료한 뒤 다시 실행**합니다.
4. 동작 목록의 **TS115 Test** 카테고리에서 **Counter**와 **Device Info**를 키에 끌어다 놓습니다.
   Counter를 누를 때마다 숫자가 올라가면 성공입니다.

## Develop

```
src/com.diy.streamdock.ts115test.sdPlugin/   the plugin (copy this folder to install)
  manifest.json                              actions, icons, supported OS
  plugin/index.js                            key logic (one object per action)
  plugin/draw.js                             draws key images on a canvas
  plugin/utils/                              MiraBox SDK helpers (MIT)
  propertyInspector/counter/                 Counter settings panel
  static/                                    icons (made by tools/make_icons.py)
tools/make_icons.py                          regenerates the icons (needs Pillow)
tools/test-host/                             fake StreamDock app for testing in a browser
scripts/build-release.sh                     builds the files in dist/
.github/workflows/release.yml                publishes a release when you push a v* tag
```

**Test without the device:**

```bash
cd tools/test-host && npm install && npm start
```

Then open <http://127.0.0.1:8765/tools/test-host/harness.html>. It runs the plugin against a fake
5 x 3 deck. You can click keys, change the Counter's settings and watch the log. It only
approximates the real app, so always confirm on the TS115 itself.

**Release:** bump `Version` in `manifest.json`, then push a tag:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

GitHub Actions builds `dist/` and attaches both files to the release. To build locally, run
`scripts/build-release.sh`.

## License

The files in `plugin/utils/`, `propertyInspector/utils/` and `static/css/` come from MiraBox's
StreamDock Plugin SDK (MIT). See `THIRD_PARTY_LICENSE_MiraBox.txt`.
