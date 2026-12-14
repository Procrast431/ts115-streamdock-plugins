// VS Code (DIY): open folders/files, run Command Palette commands, send shortcuts.
"use strict";

const path = require("path");
const sd = require("./lib/sd");
const win = require("./lib/win");

const APP = { process: ["Code"], label: "VS Code" };

function codeExe(custom) {
  const c = String(custom || "").trim().replace(/^"|"$/g, "");
  if (c) return c;
  const found = win.findExe([
    path.join(win.env("LOCALAPPDATA"), "Programs", "Microsoft VS Code", "Code.exe"),
    path.join(win.env("ProgramFiles"), "Microsoft VS Code", "Code.exe"),
    path.join(win.env("ProgramFiles(x86)"), "Microsoft VS Code", "Code.exe"),
  ]);
  if (found) return found;
  if (win.DRY) return "Code.exe";
  throw new Error("VS Code not found. Put the path to Code.exe in the key's settings.");
}

sd.start({
  name: "vscode",
  actions: {
    open: {
      defaults: { newWindow: false },
      async press(key) {
        const s = key.settings;
        const target = String(s.path || "").trim().replace(/^"|"$/g, "");
        if (!target) throw new Error("Set the folder or file path in the key's settings");
        const args = [s.newWindow ? "--new-window" : "--reuse-window"];
        const line = parseInt(String(s.line || "").trim(), 10);
        if (Number.isFinite(line) && line > 0) args.push("--goto", `${target}:${line}`);
        else args.push(target);
        await win.launch(codeExe(s.exe), args);
      },
    },

    command: {
      defaults: { command: "View: Toggle Terminal" },
      async press(key) {
        const text = String(key.settings.command || "").trim().replace(/^>\s*/, "");
        if (!text) throw new Error("Set the command in the key's settings");
        // Ctrl+Shift+P opens the palette with ">" already typed.
        await win.sendSteps(APP, [
          { keys: "^+p" },
          { wait: 350 },
          { keys: win.escapeText(text) },
          { wait: 300 },
          { keys: "{ENTER}" },
        ]);
      },
    },

    hotkey: {
      defaults: { keys: "Ctrl+Shift+`" },
      async press(key) {
        await win.sendHotkey(APP, key.settings.keys);
      },
    },
  },
});

sd.onExit = win.stop;
