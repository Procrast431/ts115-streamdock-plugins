// Obsidian (DIY): open/create/search notes through obsidian:// links, and
// send shortcuts to the Obsidian window.
"use strict";

const sd = require("./lib/sd");
const win = require("./lib/win");

const APP = { process: ["Obsidian"], label: "Obsidian" };

// Builds obsidian://<verb>?a=b&c=d, skipping empty values.
function uri(verb, params) {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
  return `obsidian://${verb}${q ? "?" + q : ""}`;
}

function vaultOf(s) {
  const v = String(s.vault || "").trim();
  if (!v) throw new Error("Set the vault name in the key's settings");
  return v;
}

sd.start({
  name: "obsidian",
  actions: {
    open: {
      async press(key) {
        const s = key.settings;
        await win.openUri(uri("open", { vault: vaultOf(s), file: String(s.file || "").trim() }));
      },
    },

    newnote: {
      defaults: { name: "{date} {time}" },
      async press(key) {
        const s = key.settings;
        const name = sd.fillTokens(s.name || "{date} {time}").trim() || sd.fillTokens("{date} {time}");
        const folder = String(s.folder || "").trim().replace(/[\\/]+$/, "");
        const file = folder ? `${folder}/${name}` : name;
        await win.openUri(uri("new", { vault: vaultOf(s), file, content: sd.fillTokens(s.content || "") }));
      },
    },

    search: {
      async press(key) {
        const s = key.settings;
        await win.openUri(uri("search", { vault: vaultOf(s), query: String(s.query || "") }));
      },
    },

    hotkey: {
      defaults: { keys: "Ctrl+P" },
      async press(key) {
        await win.sendHotkey(APP, key.settings.keys);
      },
    },
  },
});

sd.onExit = win.stop;
