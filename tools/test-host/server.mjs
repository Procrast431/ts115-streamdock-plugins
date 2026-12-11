// A fake StreamDock app for testing the plugin in a normal browser.
//
//   cd tools/test-host && npm install && npm start
//   then open http://127.0.0.1:8765/tools/test-host/harness.html
//
// It speaks the same WebSocket protocol the real app uses: it loads the plugin,
// sends willAppear / keyDown / keyUp, stores settings, and shows each key image
// the plugin sends back. It is only an approximation of the real app.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8765);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PLUGIN_DIR = "src/com.diy.streamdock.ts115test.sdPlugin";
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, PLUGIN_DIR, "manifest.json"), "utf8"));

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.join(ROOT, urlPath);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server });

const DEVICE = "DEV-TS115";
const PLUGIN_UUID = "plugin-uuid-1";
const keys = [
  // One instance of each action, like dragging them onto the deck.
  { context: "ctx-counter", action: manifest.Actions[0].UUID, coordinates: { column: 0, row: 0 }, settings: {} },
  { context: "ctx-info", action: manifest.Actions[1].UUID, coordinates: { column: 2, row: 1 }, settings: {} },
];
const byContext = Object.fromEntries(keys.map(k => [k.context, k]));

let pluginSocket = null;
const piSockets = new Map();   // context -> socket
const controls = new Set();    // harness page sockets
const sentLog = [];            // everything the plugin sent

const toControls = (msg) => controls.forEach(s => s.send(JSON.stringify(msg)));
const toPlugin = (msg) => pluginSocket && pluginSocket.send(JSON.stringify(msg));

function keyPayload(k, extra = {}) {
  return { settings: k.settings, coordinates: k.coordinates, state: 0, isInMultiAction: false, width: 144, height: 144, ...extra };
}

function onPluginMessage(msg) {
  sentLog.push(msg.event);
  const k = byContext[msg.context];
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
        // The real app echoes settings to the settings panel when it is open.
        const pi = piSockets.get(msg.context);
        if (pi) pi.send(JSON.stringify({ event: "didReceiveSettings", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }));
      }
      toControls({ type: "settings", context: msg.context, settings: msg.payload });
      break;
    case "logMessage":
      toControls({ type: "log", text: msg.payload.message });
      break;
    case "showOk":
    case "showAlert":
      toControls({ type: "log", text: `${msg.event} on ${msg.context}` });
      break;
  }
}

function onPiMessage(context, msg) {
  const k = byContext[context];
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
        toControls({ type: "log", text: "plugin registered" });
        toPlugin({ event: "deviceDidConnect", device: DEVICE, deviceInfo: { name: "Monstardeck TS115 (fake)", type: 0, size: { columns: 5, rows: 3 } } });
        keys.forEach(k => toPlugin({ event: "willAppear", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }));
        return;
      }
      if (msg.event === "registerPropertyInspector") {
        role = "pi"; piContext = msg.uuid; piSockets.set(piContext, ws);
        const k = byContext[piContext];
        ws.send(JSON.stringify({ event: "didReceiveSettings", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }));
        toPlugin({ event: "propertyInspectorDidAppear", action: k.action, context: k.context, device: DEVICE });
        toControls({ type: "log", text: `settings panel opened for ${piContext}` });
        return;
      }
      if (msg.type === "control") { role = "control"; controls.add(ws); return; }
    }
    if (role === "plugin") onPluginMessage(msg);
    else if (role === "pi") onPiMessage(piContext, msg);
    else if (role === "control") {
      const k = byContext[msg.context];
      if (msg.type === "press" && k) {
        toPlugin({ event: "keyDown", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) });
        setTimeout(() => toPlugin({ event: "keyUp", action: k.action, context: k.context, device: DEVICE, payload: keyPayload(k) }), 120);
      } else if (msg.type === "state") {
        ws.send(JSON.stringify({ type: "state", keys, sentLog }));
      }
    }
  });
  ws.on("close", () => {
    if (role === "control") controls.delete(ws);
    if (role === "pi") piSockets.delete(piContext);
    if (role === "plugin") pluginSocket = null;
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Fake StreamDock on http://127.0.0.1:${PORT}/tools/test-host/harness.html`);
});

export { PORT, PLUGIN_DIR, PLUGIN_UUID, DEVICE };
