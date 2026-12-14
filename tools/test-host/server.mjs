// A fake StreamDock app for testing plugins on a normal computer.
//
//   cd tools/test-host && npm install && npm start
//   then open http://127.0.0.1:8765/tools/test-host/harness.html
//
// It speaks the same WebSocket protocol the real app uses. Pick a plugin in the
// harness page: the server puts one key per action on a 5 x 3 deck, starts the
// plugin, and relays key presses, settings and the settings panel.
//   - HTML plugins (CodePath *.html) are loaded by the harness page in an iframe.
//   - Node plugins (CodePath *.js) are started here as `node plugin/index.js
//     -port ... -pluginUUID ... -registerEvent registerPlugin -info {...}`
//     with TS115_DRYRUN=1, so nothing is sent to real Windows apps.
// It is only an approximation of the real app.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8765);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = path.join(ROOT, "src");
const DEVICE = "DEV-TS115";
const PLUGIN_UUID = "plugin-uuid-1";
const COLS = 5, ROWS = 3;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };

function listPlugins() {
  return fs.readdirSync(SRC)
    .filter((d) => d.endsWith(".sdPlugin") && fs.existsSync(path.join(SRC, d, "manifest.json")))
    .map((d) => {
      const m = JSON.parse(fs.readFileSync(path.join(SRC, d, "manifest.json"), "utf8"));
      return { dir: d, id: d.replace(/\.sdPlugin$/, ""), name: m.Name, codePath: m.CodePathWin || m.CodePath };
    });
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (urlPath === "/api/plugins") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(listPlugins()));
    return;
  }
  const file = path.join(ROOT, urlPath);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server });

// ---- current plugin ----
let current = null;          // { dir, id, manifest, keys, byContext, child }
let pluginSocket = null;
const piSockets = new Map(); // context -> socket
const controls = new Set();  // harness page sockets
let sentLog = [];            // every event the plugin sent

const toControls = (msg) => controls.forEach((s) => s.send(JSON.stringify(msg)));
const toPlugin = (msg) => pluginSocket && pluginSocket.readyState === 1 && pluginSocket.send(JSON.stringify(msg));

function keyPayload(k, extra = {}) {
  return { settings: k.settings, coordinates: k.coordinates, state: 0, isInMultiAction: false, width: 144, height: 144, ...extra };
}

function appInfo() {
  return {
    application: { language: "en", platform: process.platform === "win32" ? "windows" : "mac", version: "fake-1.0" },
    plugin: { uuid: current.id, version: current.manifest.Version },
    devices: [{ id: DEVICE, name: "Monstardeck TS115 (fake)", type: 0, size: { columns: COLS, rows: ROWS } }],
  };
}

function stopCurrent() {
  if (!current) return;
  if (current.child && current.child.exitCode === null) current.child.kill();
  if (pluginSocket) { try { pluginSocket.close(); } catch (_) { /* gone */ } }
  pluginSocket = null;
  piSockets.clear();
}

function selectPlugin(dir) {
  stopCurrent();
  const manifest = JSON.parse(fs.readFileSync(path.join(SRC, dir, "manifest.json"), "utf8"));
  const keys = manifest.Actions.slice(0, COLS * ROWS).map((a, i) => ({
    context: `ctx-${a.UUID.split(".").pop()}`,
    action: a.UUID,
    name: a.Name,
    image: `/src/${dir}/${a.States[0].Image}`,
    title: (a.States[0] && a.States[0].Title) || "",
    pi: a.PropertyInspectorPath ? `/src/${dir}/${a.PropertyInspectorPath}` : null,
    coordinates: { column: i % COLS, row: Math.floor(i / COLS) },
    settings: {},
  }));
  current = { dir, id: dir.replace(/\.sdPlugin$/, ""), manifest, keys, byContext: Object.fromEntries(keys.map((k) => [k.context, k])), child: null };
  sentLog = [];
  const codePath = manifest.CodePathWin || manifest.CodePath;
  const kind = codePath.endsWith(".js") ? "node" : "html";
  toControls({ type: "plugin", dir, kind, codePath: `/src/${dir}/${codePath}`, keys, info: appInfo(), pluginUUID: PLUGIN_UUID });
  if (kind === "node") {
    const child = spawn(process.execPath, [path.join(SRC, dir, codePath), "-port", String(PORT), "-pluginUUID", PLUGIN_UUID, "-registerEvent", "registerPlugin", "-info", JSON.stringify(appInfo())],
      { cwd: path.join(SRC, dir, path.dirname(codePath)), env: { ...process.env, TS115_DRYRUN: "1" } });
    current.child = child;
    const pipe = (stream) => stream.on("data", (d) => String(d).split("\n").filter(Boolean).forEach((l) => toControls({ type: "log", text: "  | " + l.replace(/^\S+Z /, "") })));
    pipe(child.stdout); pipe(child.stderr);
    child.on("exit", (code) => toControls({ type: "log", text: `plugin process exited (${code})` }));
  }
}

function onPluginMessage(msg) {
  sentLog.push(msg.event);
  const k = current && current.byContext[msg.context];
  switch (msg.event) {
    case "setImage":
      toControls({ type: "image", context: msg.context, image: msg.payload.image });
      break;
    case "setTitle":
      toControls({ type: "title", context: msg.context, title: msg.payload.title });
      break;
    case "setSettings":
      if (k) {
        k.settings = msg.payload;
        const pi = piSockets.get(msg.context);
        if (pi) pi.send(JSON.stringify({ event: "didReceiveSettings", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }));
      }
      toControls({ type: "settings", context: msg.context, settings: msg.payload });
      break;
    case "sendToPropertyInspector": {
      const pi = piSockets.get(msg.context);
      if (pi) pi.send(JSON.stringify({ event: "sendToPropertyInspector", action: msg.action, context: msg.context, payload: msg.payload }));
      toControls({ type: "log", text: `to settings panel ${msg.context}: ${JSON.stringify(msg.payload)}` });
      break;
    }
    case "logMessage":
      toControls({ type: "log", text: `logMessage: ${msg.payload.message}` });
      break;
    case "showOk":
    case "showAlert":
      toControls({ type: "flash", context: msg.context, kind: msg.event });
      toControls({ type: "log", text: `${msg.event} on ${msg.context}` });
      break;
  }
}

function onPiMessage(context, msg) {
  const k = current && current.byContext[context];
  if (msg.event === "setSettings" && k) {
    k.settings = msg.payload;
    toControls({ type: "settings", context, settings: msg.payload });
    toPlugin({ event: "didReceiveSettings", action: k.action, context, device: DEVICE, payload: keyPayload(k) });
  } else if (msg.event === "sendToPlugin" && k) {
    toPlugin({ event: "sendToPlugin", action: k.action, context, payload: msg.payload });
  }
}

wss.on("connection", (ws) => {
  let role = null, piContext = null;
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (!role) {
      if (msg.event === "registerPlugin") {
        role = "plugin"; pluginSocket = ws;
        toControls({ type: "log", text: `plugin registered (${current && current.id})` });
        toPlugin({ event: "deviceDidConnect", device: DEVICE, deviceInfo: { name: "Monstardeck TS115 (fake)", type: 0, size: { columns: COLS, rows: ROWS } } });
        current.keys.forEach((k) => toPlugin({ event: "willAppear", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }));
        return;
      }
      if (msg.event === "registerPropertyInspector") {
        role = "pi"; piContext = msg.uuid; piSockets.set(piContext, ws);
        const k = current.byContext[piContext];
        ws.send(JSON.stringify({ event: "didReceiveSettings", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }));
        toPlugin({ event: "propertyInspectorDidAppear", action: k.action, context: k.context, device: DEVICE });
        toControls({ type: "log", text: `settings panel opened for ${piContext}` });
        return;
      }
      if (msg.type === "control") {
        role = "control"; controls.add(ws);
        const plugins = listPlugins();
        const want = plugins.find((p) => p.dir === msg.plugin) || plugins.find((p) => p.dir === (current && current.dir)) || plugins[0];
        if (!current || current.dir !== want.dir || msg.restart) selectPlugin(want.dir);
        else ws.send(JSON.stringify({ type: "plugin", dir: current.dir, kind: current.child ? "node" : "html", codePath: `/src/${current.dir}/${current.manifest.CodePathWin || current.manifest.CodePath}`, keys: current.keys, info: appInfo(), pluginUUID: PLUGIN_UUID, reattach: true }));
        return;
      }
    }
    if (role === "plugin") onPluginMessage(msg);
    else if (role === "pi") onPiMessage(piContext, msg);
    else if (role === "control") {
      const k = current && current.byContext[msg.context];
      if (msg.type === "press" && k) {
        toPlugin({ event: "keyDown", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) });
        setTimeout(() => toPlugin({ event: "keyUp", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }), 120);
      } else if (msg.type === "page" && current) {
        // Simulate switching the deck page away and back: willDisappear then willAppear.
        current.keys.forEach((k2) => toPlugin({ event: "willDisappear", action: k2.action, context: k2.context, device: DEVICE, payload: keyPayload(k2) }));
        setTimeout(() => current.keys.forEach((k2) => toPlugin({ event: "willAppear", action: k2.action, context: k2.context, device: DEVICE, payload: keyPayload(k2) })), 1500);
      } else if (msg.type === "state") {
        ws.send(JSON.stringify({ type: "state", keys: current ? current.keys : [], sentLog }));
      }
    }
  });
  ws.on("close", () => {
    if (role === "control") controls.delete(ws);
    if (role === "pi") piSockets.delete(piContext);
    if (role === "plugin" && pluginSocket === ws) pluginSocket = null;
  });
});

process.on("SIGTERM", () => { stopCurrent(); process.exit(0); });
process.on("SIGINT", () => { stopCurrent(); process.exit(0); });

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Fake StreamDock on http://127.0.0.1:${PORT}/tools/test-host/harness.html`);
});
