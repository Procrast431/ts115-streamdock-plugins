Plugins for the Monstardeck TS115 (StreamDock format), installed by hand.

**Install one plugin:** download its `com.diy.streamdock.<name>.sdPlugin` file and double-click it, or unzip `TS115-<Name>-v<version>.zip` into the plugins folder.
**Install all of them:** unzip `TS115-All-Plugins.zip` into the plugins folder (this repo's own plugins; the two ports are separate downloads).

Plugins folder on Windows: `%APPDATA%\HotSpot\StreamDock\plugins\`. Then quit the app completely (including the tray icon) and start it again.

| File | What it is |
|------|------------|
| `com.diy.streamdock.ts115test` | Test plugin. Install this first to check the TS115 runs plugins at all. |
| `com.diy.streamdock.obsidian` | Obsidian: open note, new note, search, hotkey |
| `com.diy.streamdock.powerpoint` | PowerPoint: start/next/back/blank/end, slide counter with timer |
| `com.diy.streamdock.excel` | Excel: run macro, recalculate, save, next/previous sheet, insert date |
| `com.diy.streamdock.notepadpp` | Notepad++: open file at line, hotkey |
| `com.diy.streamdock.vscode` | VS Code: open folder/file, run command, hotkey |
| `com.diy.streamdock.wterminal` | Windows Terminal: open tab, run in tab, background job with status |
| `dev.jduabe.obsideck` | **Port** of [Obsideck](https://github.com/j4ckofalltrades/obsideck) (MIT, Jordan Duabe): run Obsidian commands, open files. Needs Obsidian's Local REST API plugin (use its HTTP server). |
| `com.nicollasr.streamdeckvsc` | **Port** of [decks-vscode](https://github.com/nicollasricas/decks-vscode) (MIT, Nicollas R.): VS Code commands, terminal commands, snippets. Also install `vscode-streamdeck-4.1.5.vsix`. |

The app plugins are Windows only and need the app's built-in Node.js (StreamDock 3.10.188.226 or newer). See the README for details and troubleshooting.

This repository is a patchwork (조각모음): most code was written with an AI assistant (Claude), a few files are copied from MiraBox's StreamDock SDK (MIT), and the plugin format follows existing SDKs. See "Where the pieces come from" in the README. The two ports are existing plugins by other authors with only small manifest changes (see `TS115-PORT.txt` inside each). Nothing here has been tested on a real TS115 yet.
