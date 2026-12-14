// Generic settings panel for the app plugins.
//
// The app loads propertyInspector/index.html for a key and calls
// connectElgatoStreamDeckSocket(port, uuid, registerEvent, info, actionInfo).
// This script reads window.PI_SCHEMA (from schema.js, generated from
// tools/app-plugins.json), builds the fields for that key's action, and saves
// every change with setSettings. "Test" asks the plugin to run the action now;
// the plugin answers with a status line.
//
// Copied into every plugin by tools/gen-plugins.mjs. Edit src/shared, not the copies.
(function () {
  "use strict";
  let ws = null, uuid = null, action = null, settings = {}, lang = "en", schema = null;
  const $ = (sel) => document.querySelector(sel);
  const t = (obj) => (obj == null ? "" : typeof obj === "string" ? obj : obj[lang] || obj.en || "");

  const UI = {
    en: { test: "Test", run: "Run now", status: "Status", ready: "Ready", saved: "Saved", none: "No settings for this key." },
    ko: { test: "테스트", run: "지금 실행", status: "상태", ready: "준비됨", saved: "저장됨", none: "이 키는 설정이 없습니다." },
  };
  const ui = (k) => (UI[lang] || UI.en)[k];

  function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      send({ event: "setSettings", context: uuid, payload: settings });
      setStatus(ui("saved"));
    }, 250);
  }

  function setStatus(text) { const el = $("#status"); if (el) el.textContent = text; }

  function fieldValue(f) {
    if (settings[f.key] !== undefined) return settings[f.key];
    return f.default !== undefined ? f.default : (f.type === "checkbox" ? false : "");
  }

  function build() {
    const root = $("#fields");
    root.innerHTML = "";
    $("#heading").textContent = t(schema.name);
    if (!schema.fields.length) {
      const p = document.createElement("div");
      p.className = "sdpi-item";
      p.innerHTML = `<div class="sdpi-item-label"></div><div class="sdpi-item-value muted"></div>`;
      p.lastChild.textContent = ui("none");
      root.appendChild(p);
    }
    schema.fields.forEach((f, i) => {
      const id = `f${i}`;
      const item = document.createElement("div");
      item.className = "sdpi-item" + (f.type === "textarea" ? " textarea" : "");
      const label = document.createElement("div");
      label.className = "sdpi-item-label";
      label.textContent = t(f.label);
      item.appendChild(label);

      let input;
      if (f.type === "select") {
        input = document.createElement("select");
        input.className = "sdpi-item-value select";
        f.options.forEach(([value, text]) => {
          const o = document.createElement("option");
          o.value = value; o.textContent = t(text);
          input.appendChild(o);
        });
        input.value = fieldValue(f);
        input.onchange = () => { settings[f.key] = input.value; save(); };
        item.appendChild(input);
      } else if (f.type === "checkbox") {
        const wrap = document.createElement("div");
        wrap.className = "sdpi-item-value";
        wrap.innerHTML = `<div class="sdpi-item-child"><input type="checkbox" id="${id}"><label for="${id}" class="sdpi-item-label"><span></span></label></div>`;
        input = wrap.querySelector("input");
        wrap.querySelector("label").appendChild(document.createTextNode(t(f.text)));
        input.checked = !!fieldValue(f);
        input.onchange = () => { settings[f.key] = input.checked; save(); };
        item.appendChild(wrap);
      } else {
        input = document.createElement(f.type === "textarea" ? "textarea" : "input");
        input.className = "sdpi-item-value";
        if (f.type !== "textarea") input.type = "text";
        input.placeholder = f.placeholder || "";
        input.value = fieldValue(f);
        input.oninput = () => { settings[f.key] = input.value; save(); };
        item.appendChild(input);
      }
      input.id = id;
      root.appendChild(item);

      if (f.help) {
        const help = document.createElement("div");
        help.className = "sdpi-item help";
        help.innerHTML = `<div class="sdpi-item-label"></div><div class="sdpi-item-value muted"></div>`;
        help.lastChild.textContent = t(f.help);
        root.appendChild(help);
      }
    });
    $("#testLabel").textContent = ui("test");
    $("#test").textContent = ui("run");
    $("#statusLabel").textContent = ui("status");
    setStatus(ui("ready"));
    $(".sdpi-wrapper").style.display = "";
  }

  // Values typed before the panel had settings should still be saved with defaults filled in.
  function fillDefaults() {
    schema.fields.forEach((f) => { if (settings[f.key] === undefined && f.default !== undefined) settings[f.key] = f.default; });
  }

  window.connectElgatoStreamDeckSocket = function (port, inUuid, registerEvent, info, actionInfo) {
    uuid = inUuid;
    try { const i = JSON.parse(info); lang = String(i.application && i.application.language || "en").slice(0, 2); } catch (_) { /* default en */ }
    if (!UI[lang]) lang = "en";
    try {
      const a = JSON.parse(actionInfo);
      action = a.action; settings = (a.payload && a.payload.settings) || {};
    } catch (_) { /* filled by didReceiveSettings */ }
    const name = String(action || "").split(".").pop();
    schema = (window.PI_SCHEMA || {})[name] || { name: name, fields: [] };
    fillDefaults();
    build();

    ws = new WebSocket("ws://127.0.0.1:" + port);
    ws.onopen = () => send({ event: registerEvent, uuid: inUuid });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.event === "didReceiveSettings" && m.payload) {
        settings = m.payload.settings || {};
        fillDefaults();
        // Don't rebuild under the user's cursor; the fields already show what they typed.
        const active = document.activeElement;
        if (!(active && active.closest && active.closest("#fields"))) build();
      } else if (m.event === "sendToPropertyInspector" && m.payload && m.payload.status) {
        setStatus(m.payload.status);
      }
    };
  };

  document.addEventListener("DOMContentLoaded", () => {
    $("#test").onclick = () => {
      // Save first so the plugin runs with what is on screen.
      clearTimeout(saveTimer);
      send({ event: "setSettings", context: uuid, payload: settings });
      setTimeout(() => send({ event: "sendToPlugin", action, context: uuid, payload: { cmd: "test" } }), 100);
      setStatus("…");
    };
  });
})();
