// Minimal WebSocket client (RFC 6455) using only Node's built-in modules.
//
// The StreamDock app's built-in Node 20 has no npm packages and no global
// WebSocket, and this repo has no bundling step, so the plugins carry this
// small client instead of the `ws` package. It does what the plugin needs:
// text messages, fragmentation, ping/pong and close.
//
// Copied into every plugin by tools/gen-plugins.mjs. Edit src/shared, not the copies.
"use strict";

const http = require("http");
const crypto = require("crypto");
const { EventEmitter } = require("events");

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

class MiniWebSocket extends EventEmitter {
  constructor(url) {
    super();
    const u = new URL(url);
    this.socket = null;
    this.buf = Buffer.alloc(0);
    this.frag = null;
    this.closed = false;
    const key = crypto.randomBytes(16).toString("base64");
    const req = http.request({
      host: u.hostname,
      port: u.port || 80,
      path: u.pathname + u.search,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Key": key,
        "Sec-WebSocket-Version": "13",
      },
    });
    req.on("upgrade", (res, socket, head) => {
      const expected = crypto.createHash("sha1").update(key + GUID).digest("base64");
      if (res.headers["sec-websocket-accept"] !== expected) {
        socket.destroy();
        this._fail(new Error("bad WebSocket handshake"));
        return;
      }
      this.socket = socket;
      socket.setNoDelay(true);
      socket.on("data", (d) => { this.buf = Buffer.concat([this.buf, d]); this._parse(); });
      socket.on("error", (e) => this.emit("error", e));
      socket.on("close", () => this._closed());
      this.emit("open");
      if (head && head.length) { this.buf = Buffer.concat([this.buf, head]); this._parse(); }
    });
    req.on("response", (res) => this._fail(new Error(`HTTP ${res.statusCode} instead of WebSocket upgrade`)));
    req.on("error", (e) => this._fail(e));
    req.end();
  }

  _fail(err) {
    this.emit("error", err);
    this._closed();
  }

  _closed() {
    if (this.closed) return;
    this.closed = true;
    this.emit("close");
  }

  _parse() {
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const op = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = Number(this.buf.readBigUInt64BE(2)); off = 10;
      }
      let mask = null;
      if (masked) {
        if (this.buf.length < off + 4) return;
        mask = this.buf.subarray(off, off + 4); off += 4;
      }
      if (this.buf.length < off + len) return;
      let payload = Buffer.from(this.buf.subarray(off, off + len));
      this.buf = this.buf.subarray(off + len);
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];

      if (op === 0x1 || op === 0x2) {
        if (fin) this.emit("message", payload.toString("utf8"));
        else this.frag = [payload];
      } else if (op === 0x0) {
        if (this.frag) this.frag.push(payload);
        if (fin && this.frag) { this.emit("message", Buffer.concat(this.frag).toString("utf8")); this.frag = null; }
      } else if (op === 0x8) {
        this._frame(0x8, Buffer.alloc(0));
        this.socket.end();
      } else if (op === 0x9) {
        this._frame(0xa, payload);
      }
    }
  }

  _frame(op, data) {
    if (!this.socket || this.socket.destroyed) return false;
    const len = data.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2); header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10); header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    header[0] = 0x80 | op;
    const mask = crypto.randomBytes(4);
    const body = Buffer.alloc(len);
    for (let i = 0; i < len; i++) body[i] = data[i] ^ mask[i & 3];
    this.socket.write(Buffer.concat([header, mask, body]));
    return true;
  }

  send(text) {
    return this._frame(0x1, Buffer.from(String(text), "utf8"));
  }

  close() {
    if (this.socket && !this.socket.destroyed) { this._frame(0x8, Buffer.alloc(0)); this.socket.end(); }
  }
}

module.exports = { MiniWebSocket };
