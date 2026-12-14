// Notepad++ (DIY): open files (at a line) and send shortcuts.
"use strict";

const path = require("path");
const sd = require("./lib/sd");
const win = require("./lib/win");

const APP = { process: ["notepad++"], label: "Notepad++" };

function nppExe(custom) {
  const c = String(custom || "").trim().replace(/^"|"$/g, "");
  if (c) return c;
  const found = win.findExe([
    path.join(win.env("ProgramFiles"), "Notepad++", "notepad++.exe"),
    path.join(win.env("ProgramFiles(x86)"), "Notepad++", "notepad++.exe"),
    path.join(win.env("LOCALAPPDATA"), "Programs", "Notepad++", "notepad++.exe"),
  ]);
  if (found) return found;
  if (win.DRY) return "notepad++.exe";
  throw new Error("Notepad++ not found. Put the path to notepad++.exe in the key's settings.");
}

sd.start({
  name: "notepadpp",
  actions: {
    open: {
      async press(key) {
        const s = key.settings;
        const file = String(s.file || "").trim().replace(/^"|"$/g, "");
        const args = [];
        const line = parseInt(String(s.line || "").trim(), 10);
        if (Number.isFinite(line) && line > 0) args.push(`-n${line}`);
        if (file) args.push(file);
        await win.launch(nppExe(s.exe), args);
      },
    },
    hotkey: {
      defaults: { keys: "Ctrl+N" },
      async press(key) {
        await win.sendHotkey(APP, key.settings.keys);
      },
    },
  },
});

sd.onExit = win.stop;
