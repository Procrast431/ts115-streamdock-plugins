// StreamDock plugin runtime for the Node.js backend (no npm packages needed).
//
// The app starts the plugin as
//   node plugin/index.js -port <p> -pluginUUID <u> -registerEvent <e> -info <json>
// and the plugin talks to it over ws://127.0.0.1:<p>.
//
// Usage in plugin/index.js:
//   const sd = require("./lib/sd");
//   sd.start({ name: "excel", actions: { save: { defaults: {}, async press(key) { ... } } } });
//
// Each action may define: defaults, appear(key), disappear(key), press(key),
// down(key), settingsChanged(key). `key` is one key instance:
//   key.context, key.settings, key.payload
//   key.title(text), key.image(dataUrl), key.ok(), key.alert(), key.save(), key.status(text)
// If press() throws, the key shows an alert and the error goes to the log and
// to the settings panel's status line.
//
// Copied into every plugin by tools/gen-plugins.mjs. Edit src/shared, not the copies.
"use strict";

const fs = require("fs");
const path = require("path");
const { MiniWebSocket } = require("./ws");

// ---------- logging (plugin/log/plugin.log, capped at ~1 MB) ----------
const LOG_DIR = path.join(__dirname, "..", "log");
const LOG_FILE = path.join(LOG_DIR, "plugin.log");
function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" ")}\n`;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    try { if (fs.statSync(LOG_FILE).size > 1_000_000) fs.renameSync(LOG_FILE, LOG_FILE + ".old"); } catch (_) { /* no file yet */ }
    fs.appendFileSync(LOG_FILE, line);
  } catch (_) { /* logging must never crash the plugin */ }
  if (process.env.TS115_DRYRUN) process.stdout.write(line);
}
process.on("uncaughtException", (e) => log("uncaughtException", String(e && e.stack || e)));
process.on("unhandledRejection", (e) => log("unhandledRejection", String(e && e.stack || e)));

// ---------- arguments ----------
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length - 1; i++) {
    if (argv[i].startsWith("-") && !argv[i + 1].startsWith("-")) out[argv[i].replace(/^-+/, "")] = argv[i + 1];
  }
  // MiraBox's template reads fixed positions; use them as a fallback.
  out.port ??= argv[3]; out.pluginUUID ??= argv[5]; out.registerEvent ??= argv[7]; out.info ??= argv[9];
  return out;
}

// ---------- runtime ----------
let socket = null;
function send(msg) {
  if (socket) socket.send(JSON.stringify(msg));
}

class Key {
  constructor(actionName, data) {
    this.actionName = actionName;
    this.action = data.action;
    this.context = data.context;
    this.device = data.device;
    this.payload = data.payload || {};
    this.settings = {};
    this.state = {}; // scratch space for the action (timers, process handles, ...)
    this.lastTitle = null;
  }
  title(text) {
    const t = text == null ? "" : String(text);
    if (t === this.lastTitle) return;
    this.lastTitle = t;
    send({ event: "setTitle", context: this.context, payload: { title: t, target: 0 } });
  }
  image(dataUrl) { send({ event: "setImage", context: this.context, payload: { image: dataUrl, target: 0 } }); }
  ok() { send({ event: "showOk", context: this.context }); }
  alert() { send({ event: "showAlert", context: this.context }); }
  save() { send({ event: "setSettings", context: this.context, payload: this.settings }); }
  status(text) {
    this.state.lastStatus = String(text);
    send({ event: "sendToPropertyInspector", action: this.action, context: this.context, payload: { status: String(text) } });
  }
}

function start({ name, actions }) {
  const args = parseArgs(process.argv);
  let info = {};
  try { info = JSON.parse(args.info || "{}"); } catch (_) { /* ignore */ }
  const keys = new Map(); // context -> Key

  const actionOf = (uuid) => (uuid ? uuid.split(".").pop() : null);

  function withDefaults(actionName, settings) {
    const a = actions[actionName] || {};
    return Object.assign({}, a.defaults || {}, settings || {});
  }

  async function run(key, fn, label) {
    const a = actions[key.actionName];
    if (!a || !a[fn]) return;
    try {
      await a[fn](key);
      if (label) key.status(`${label}: done ${new Date().toLocaleTimeString()}`);
    } catch (e) {
      const msg = (e && e.message) || String(e);
      log(`[${name}] ${key.actionName}.${fn} failed:`, msg);
      key.alert();
      key.status(`Error: ${msg}`);
      send({ event: "logMessage", payload: { message: `[${name}] ${key.actionName}: ${msg}` } });
    }
  }

  function onMessage(raw) {
    let m;
    try { m = JSON.parse(raw); } catch (_) { return; }
    const actionName = actionOf(m.action);
    let key = m.context ? keys.get(m.context) : null;

    switch (m.event) {
      case "willAppear": {
        if (!actions[actionName]) { log(`[${name}] unknown action ${m.action}`); return; }
        key = new Key(actionName, m);
        key.settings = withDefaults(actionName, m.payload && m.payload.settings);
        keys.set(m.context, key);
        run(key, "appear");
        break;
      }
      case "willDisappear":
        if (key) { run(key, "disappear"); keys.delete(m.context); }
        break;
      case "keyDown":
        if (key) run(key, "down");
        break;
      case "keyUp":
        if (key) { key.payload = m.payload || key.payload; run(key, "press"); }
        break;
      case "didReceiveSettings":
        if (key) { key.settings = withDefaults(actionName, m.payload && m.payload.settings); run(key, "settingsChanged"); }
        break;
      case "sendToPlugin":
        if (key && m.payload && m.payload.cmd === "test") run(key, "press", "Test");
        break;
      case "propertyInspectorDidAppear":
        if (key && key.state.lastStatus) key.status(key.state.lastStatus);
        break;
      default:
        break;
    }
  }

  log(`[${name}] starting, node ${process.version}, platform ${process.platform}, app ${info.application && info.application.version}`);
  if (!args.port) { log(`[${name}] no -port argument; exiting`); process.exit(1); }

  socket = new MiniWebSocket(`ws://127.0.0.1:${args.port}`);
  socket.on("open", () => {
    send({ event: args.registerEvent || "registerPlugin", uuid: args.pluginUUID });
    log(`[${name}] connected on port ${args.port}`);
  });
  socket.on("message", onMessage);
  socket.on("error", (e) => log(`[${name}] socket error`, String(e && e.message || e)));
  socket.on("close", () => {
    log(`[${name}] app closed the connection; exiting`);
    for (const key of keys.values()) { const a = actions[key.actionName]; try { a && a.disappear && a.disappear(key); } catch (_) { /* ignore */ } }
    if (typeof module.exports.onExit === "function") { try { module.exports.onExit(); } catch (_) { /* ignore */ } }
    setTimeout(() => process.exit(0), 50);
  });

  return { keys, info, log };
}

// Fills {date}, {time} and {datetime} in user text.
function fillTokens(text) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const time = `${p(d.getHours())}${p(d.getMinutes())}`;
  return String(text || "").replace(/\{date\}/g, date).replace(/\{time\}/g, time).replace(/\{datetime\}/g, `${date} ${time}`);
}

module.exports = { start, log, fillTokens, onExit: null };
