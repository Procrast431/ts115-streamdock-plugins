/// <reference path="./utils/common.js" />
/// <reference path="./draw.js" />

// TS115 Test plugin.
// The method names below must match the last part of each action UUID in
// manifest.json: "...ts115test.counter" -> plugin.counter, "...ts115test.info" -> plugin.info.

const PLUGIN_VERSION = "0.1.0";
const plugin = new Plugins("ts115test");

// Devices the app reports, by device id (from the launch info and deviceDidConnect).
const devices = {};
let eventsSeen = 0;

function log(message) {
    try { window.socket.logMessage("[TS115 Test] " + message); } catch (e) { /* not connected yet */ }
    console.log("[TS115 Test]", message);
}

// ---------------------------------------------------------------- Counter

plugin.counter = new Actions({
    default: { count: 0, step: 1 },
    payloads: {},

    _willAppear({ context, payload }) {
        this.payloads[context] = payload;
        drawCounter(context, payload, this.data[context].count, false);
    },
    _willDisappear({ context }) {
        delete this.payloads[context];
    },
    keyDown({ context }) {
        drawCounter(context, this.payloads[context], this.data[context].count, true);
    },
    keyUp({ context }) {
        const d = this.data[context];
        const step = Math.max(1, parseInt(d.step, 10) || 1);
        d.count = (Number(d.count) || 0) + step;
        window.socket.setSettings(context, d);
        drawCounter(context, this.payloads[context], d.count, false);
        log(`counter pressed, now ${d.count}`);
    },
    didReceiveSettings({ context, payload }) {
        this.data[context] = Object.assign({ ...this.default }, payload.settings);
        if (this.payloads[context]) {
            drawCounter(context, this.payloads[context], this.data[context].count, false);
        }
    },
    // Messages from the settings panel.
    sendToPlugin({ context, payload }) {
        if (payload && payload.reset) {
            this.data[context].count = 0;
            window.socket.setSettings(context, this.data[context]);
            drawCounter(context, this.payloads[context], 0, false);
            window.socket.showOk(context);
            log("counter reset");
        }
    }
});

// ---------------------------------------------------------------- Device info

const INFO_PAGES = 5;

function infoPage(page, msg) {
    const p = msg.payload || {};
    const dev = devices[msg.device] || {};
    const app = (window.info && window.info.application) || {};
    switch (page) {
        case 0:
            return ["DEVICE", dev.name || "unknown", dev.type !== undefined ? `type ${dev.type}` : ""];
        case 1: {
            const size = dev.size || {};
            const cols = size.columns, rows = size.rows;
            return ["GRID", cols && rows ? `${cols} x ${rows}` : "?", cols && rows ? `${cols * rows} keys` : ""];
        }
        case 2: {
            const c = p.coordinates || {};
            const where = c.row !== undefined ? `R${c.row + 1} C${c.column + 1}` : "?";
            return ["THIS KEY", where, p.width ? `${p.width}x${p.height}px` : "size not sent"];
        }
        case 3:
            return ["APP", app.version || "?", [app.platform, app.language].filter(Boolean).join(" ")];
        default:
            return ["PLUGIN", `v${PLUGIN_VERSION}`, `${eventsSeen} events`];
    }
}

plugin.info = new Actions({
    default: {},
    state: {},

    render(context) {
        const st = this.state[context];
        const [heading, line1, line2] = infoPage(st.page, st.msg);
        drawInfo(context, st.msg.payload, heading, line1, line2, st.page, INFO_PAGES);
    },
    _willAppear(msg) {
        this.state[msg.context] = { page: 0, msg };
        this.render(msg.context);
    },
    _willDisappear({ context }) {
        delete this.state[context];
    },
    keyUp({ context }) {
        const st = this.state[context];
        if (!st) return;
        st.page = (st.page + 1) % INFO_PAGES;
        this.render(context);
    }
});

// ---------------------------------------------------------------- Plugin-wide events

plugin.deviceDidConnect = (msg) => {
    devices[msg.device] = Object.assign({ id: msg.device }, msg.deviceInfo);
    log(`device connected: ${JSON.stringify(msg.deviceInfo)}`);
};
plugin.deviceDidDisconnect = (msg) => {
    log(`device disconnected: ${msg.device}`);
};

// Count every event, and record the devices listed in the launch info.
// common.js calls window.connectElgatoStreamDeckSocket; wrap it so we can hook in.
(function hookConnect() {
    const original = window.connectElgatoStreamDeckSocket;
    window.connectElgatoStreamDeckSocket = function () {
        original.apply(this, arguments);
        (window.info.devices || []).forEach(d => { devices[d.id] = d; });
        const handler = window.socket.onmessage;
        window.socket.onmessage = (e) => {
            eventsSeen++;
            handler(e);
        };
        window.socket.addEventListener("open", () => {
            const app = window.info.application || {};
            log(`started v${PLUGIN_VERSION} on app ${app.version} (${app.platform}), devices: ${JSON.stringify(window.info.devices || [])}`);
        });
    };
})();
