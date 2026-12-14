// Windows helpers for the app plugins: one long-running PowerShell process
// ("host") that runs small scripts on request, key-combination conversion for
// SendKeys, and starting programs.
//
// Why one long-running PowerShell: starting powershell.exe takes 0.3-1 s, which
// is too slow for "next slide". The host starts once and then answers each
// request in milliseconds. Requests and replies are one base64 line each (UTF-8
// JSON inside), so text encoding and quoting can't break them. Scripts are
// constants in the plugins; user text only ever travels as data in `args`.
//
// Dry run: on macOS/Linux, or with TS115_DRYRUN=1, nothing is sent to Windows.
// Each script's `mock` answer is returned instead, so the plugins can be tested
// with the fake StreamDock in tools/test-host.
//
// Copied into every plugin by tools/gen-plugins.mjs. Edit src/shared, not the copies.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { log } = require("./sd");

const DRY = process.platform !== "win32" || !!process.env.TS115_DRYRUN;

// Base64 of UTF-16LE, the form powershell.exe -EncodedCommand expects.
function encodePs(script) {
  return Buffer.from(String(script), "utf16le").toString("base64");
}

// ---------------------------------------------------------------------------
// PowerShell host
// ---------------------------------------------------------------------------
const HOST_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace TS115 -Name U32 -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
[DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
[DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
'@
$script:WShell = New-Object -ComObject WScript.Shell

function Get-AppWindow([string[]]$Names) {
  Get-Process -Name $Names -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } |
    Select-Object -First 1
}

# Brings the app's main window to the front. Windows limits which programs may
# take focus, so this tries three ways, from the gentlest to the bluntest.
function Focus-App([string[]]$Names) {
  $p = Get-AppWindow $Names
  if (-not $p) { return $false }
  $h = $p.MainWindowHandle
  if ([TS115.U32]::IsIconic($h)) { [void][TS115.U32]::ShowWindowAsync($h, 9) }
  if ([TS115.U32]::GetForegroundWindow() -eq $h) { return $true }
  [void]$script:WShell.AppActivate($p.Id)
  Start-Sleep -Milliseconds 60
  if ([TS115.U32]::GetForegroundWindow() -eq $h) { return $true }
  $fg = [TS115.U32]::GetForegroundWindow()
  $t1 = [TS115.U32]::GetWindowThreadProcessId($fg, [IntPtr]::Zero)
  $t2 = [TS115.U32]::GetCurrentThreadId()
  if ($t1 -ne $t2) { [void][TS115.U32]::AttachThreadInput($t2, $t1, $true) }
  [void][TS115.U32]::BringWindowToTop($h)
  [void][TS115.U32]::SetForegroundWindow($h)
  if ($t1 -ne $t2) { [void][TS115.U32]::AttachThreadInput($t2, $t1, $false) }
  Start-Sleep -Milliseconds 60
  if ([TS115.U32]::GetForegroundWindow() -eq $h) { return $true }
  [TS115.U32]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [void][TS115.U32]::SetForegroundWindow($h)
  [TS115.U32]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 80
  return ([TS115.U32]::GetForegroundWindow() -eq $h)
}

function Get-ComApp([string]$ProgId, [string]$Label) {
  try { return [Runtime.InteropServices.Marshal]::GetActiveObject($ProgId) }
  catch { throw "$Label is not running" }
}

$stdin = [Console]::In
$stdout = [Console]::Out
while ($true) {
  $line = $stdin.ReadLine()
  if ($null -eq $line) { break }
  if ($line.Length -eq 0) { continue }
  $id = 0
  try {
    $req = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
    $id = $req.id
    $sb = [scriptblock]::Create($req.script)
    $res = & $sb $req.args
    $resp = @{ id = $id; ok = $true; result = $res }
  } catch {
    $resp = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
  $json = ConvertTo-Json -InputObject $resp -Depth 5 -Compress
  $stdout.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
  $stdout.Flush()
  # Drop COM references now, so Excel/PowerPoint can close normally later.
  $req = $null; $sb = $null; $res = $null; $resp = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
`;

const scripts = new Map(); // name -> { ps, mock }

// Registers a script. `ps` must start with param($a); `mock(args)` gives the
// dry-run answer.
function defineScript(name, ps, mock) {
  scripts.set(name, { ps, mock: mock || (() => null) });
}

class PsHost {
  constructor() {
    this.proc = null;
    this.pending = new Map();
    this.nextId = 1;
    this.buf = "";
  }

  _start() {
    log("[win] starting PowerShell host");
    const proc = spawn("powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encodePs(HOST_SCRIPT)],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.proc = proc;
    this.buf = "";
    proc.stdout.setEncoding("ascii");
    proc.stdout.on("data", (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (line) this._reply(line);
      }
    });
    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", (d) => log("[win] host stderr:", d.trim()));
    proc.on("error", (e) => { log("[win] host failed to start:", e.message); this._reset(`PowerShell could not start: ${e.message}`); });
    proc.on("exit", (code) => { log(`[win] host exited (${code})`); if (this.proc === proc) this._reset(`PowerShell stopped (exit ${code})`); });
  }

  _reply(line) {
    let msg;
    try { msg = JSON.parse(Buffer.from(line, "base64").toString("utf8")); } catch (_) { log("[win] unreadable host line:", line.slice(0, 200)); return; }
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error));
  }

  _reset(reason) {
    const proc = this.proc;
    this.proc = null;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error(reason)); }
    this.pending.clear();
    if (proc && proc.exitCode === null) killTree(proc.pid);
  }

  call(script, args, timeoutMs = 15000) {
    if (!this.proc) this._start();
    const id = this.nextId++;
    const line = Buffer.from(JSON.stringify({ id, script, args: args || {} }), "utf8").toString("base64");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // A COM call can hang behind a dialog box in Excel/PowerPoint. Start fresh.
        log(`[win] request ${id} timed out after ${timeoutMs} ms; restarting host`);
        this._reset("Timed out. Is a dialog box open in the app?");
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(line + "\n");
    });
  }

  stop() { this._reset("plugin stopping"); }
}

const host = new PsHost();

async function ps(name, args, timeoutMs) {
  const s = scripts.get(name);
  if (!s) throw new Error(`unknown script ${name}`);
  if (DRY) {
    log(`[dry-run] ps ${name}`, args || {});
    const r = s.mock(args || {});
    if (r instanceof Error) throw r;
    return r;
  }
  return host.call(s.ps, args, timeoutMs);
}

function stop() { if (!DRY) host.stop(); }

// ---------------------------------------------------------------------------
// Keys: "Ctrl+Shift+P", "F5", "Ctrl+K Ctrl+S" -> SendKeys strings
// ---------------------------------------------------------------------------
const NAMED = {
  enter: "{ENTER}", return: "{ENTER}", tab: "{TAB}", esc: "{ESC}", escape: "{ESC}", space: " ",
  backspace: "{BS}", bs: "{BS}", delete: "{DEL}", del: "{DEL}", insert: "{INS}", ins: "{INS}",
  home: "{HOME}", end: "{END}", pgup: "{PGUP}", pageup: "{PGUP}", pgdn: "{PGDN}", pagedown: "{PGDN}",
  up: "{UP}", down: "{DOWN}", left: "{LEFT}", right: "{RIGHT}", plus: "{+}", minus: "-",
  capslock: "{CAPSLOCK}", printscreen: "{PRTSC}", prtsc: "{PRTSC}", break: "{BREAK}", pause: "{BREAK}",
};
const MODS = { ctrl: "^", control: "^", strg: "^", shift: "+", alt: "%" };
const SPECIAL = new Set(["+", "^", "%", "~", "(", ")", "{", "}", "[", "]"]);

function escapeChar(c) {
  if (SPECIAL.has(c)) return `{${c}}`;
  if (c === "\n") return "{ENTER}";
  if (c === "\t") return "{TAB}";
  if (c === "\r") return "";
  return c;
}

// Returns one SendKeys string per chord.
function toSendKeys(spec) {
  const chords = String(spec || "").trim().split(/\s+/).filter(Boolean);
  if (!chords.length) throw new Error("No keys set");
  return chords.map((chord) => {
    const m = chord.match(/^((?:[A-Za-z]+\+)*)(.+)$/);
    const modNames = m[1] ? m[1].slice(0, -1).split("+") : [];
    let keyName = m[2];
    // "Ctrl+Shift" (only modifiers) is not a chord we can send.
    if (MODS[keyName.toLowerCase()] !== undefined) throw new Error(`"${chord}" has no key besides the modifiers`);
    let mods = "";
    for (const n of modNames) {
      const k = n.toLowerCase();
      if (k === "win" || k === "windows" || k === "meta" || k === "cmd") throw new Error("The Windows key can't be sent this way");
      if (MODS[k] === undefined) throw new Error(`Unknown modifier "${n}" in "${chord}"`);
      if (!mods.includes(MODS[k])) mods += MODS[k];
    }
    const lower = keyName.toLowerCase();
    let key;
    if (/^f([1-9]|1[0-6])$/.test(lower)) key = `{${lower.toUpperCase()}}`;
    else if (NAMED[lower]) key = NAMED[lower];
    else if ([...keyName].length === 1) key = escapeChar(keyName.toLowerCase());
    else throw new Error(`Unknown key "${keyName}" in "${chord}"`);
    return mods + key;
  });
}

// Text to type literally.
function escapeText(text) {
  return [...String(text || "")].map(escapeChar).join("");
}

defineScript("keys", String.raw`param($a)
if (-not (Focus-App $a.process)) { throw "$($a.label) is not running, or its window could not be brought to the front" }
foreach ($s in $a.steps) {
  if ($s.wait) { Start-Sleep -Milliseconds ([int]$s.wait) }
  if ($s.keys) { [System.Windows.Forms.SendKeys]::SendWait([string]$s.keys); Start-Sleep -Milliseconds 30 }
}
@{ focused = $true }`, (a) => ({ focused: true, dry: a.steps }));

// app = { process: ["Code"], label: "VS Code" }; steps = [{keys}, {wait}, ...]
function sendSteps(app, steps) {
  return ps("keys", { process: app.process, label: app.label, steps });
}

function sendHotkey(app, spec) {
  const chords = toSendKeys(spec);
  const steps = [];
  chords.forEach((k, i) => { if (i) steps.push({ wait: 120 }); steps.push({ keys: k }); });
  return sendSteps(app, steps);
}

// ---------------------------------------------------------------------------
// Opening URIs and starting programs
// ---------------------------------------------------------------------------
defineScript("openUri", String.raw`param($a)
Start-Process -FilePath ([string]$a.uri)
@{ opened = $true }`, (a) => ({ opened: true, uri: a.uri }));

function openUri(uri) {
  return ps("openUri", { uri });
}

function env(name) { return process.env[name] || ""; }

// First path that exists, or null.
function findExe(candidates) {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

// Starts a program and doesn't wait for it. Resolves once Windows has started it.
function launch(exe, args, opts = {}) {
  if (DRY) { log("[dry-run] launch", { exe, args, cwd: opts.cwd || null }); return Promise.resolve({ dry: true }); }
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(exe, args, { cwd: opts.cwd || undefined, detached: true, stdio: "ignore", windowsHide: false });
    } catch (e) { reject(e); return; }
    child.once("error", (e) => reject(new Error(`Could not start ${path.basename(exe)}: ${e.code || e.message}`)));
    child.once("spawn", () => { child.unref(); resolve({ pid: child.pid }); });
  });
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => {});
  } else {
    try { process.kill(-pid, "SIGTERM"); } catch (_) { try { process.kill(pid, "SIGTERM"); } catch (_) { /* gone */ } }
  }
}

// [exe, args] that run `command` in the chosen shell.
function shellCommand(shell, command, { keepOpen = false } = {}) {
  if (shell === "cmd") return ["cmd.exe", [keepOpen ? "/k" : "/c", command]];
  const exe = shell === "pwsh" ? "pwsh.exe" : "powershell.exe";
  return [exe, ["-NoLogo", ...(keepOpen ? ["-NoExit"] : []), "-EncodedCommand", encodePs(command)]];
}

// Windows Terminal treats ";" as "next command", so escape it in our arguments.
function wtArg(s) { return String(s).replace(/;/g, "\\;"); }

function wtExe() {
  return findExe([path.join(env("LOCALAPPDATA"), "Microsoft", "WindowsApps", "wt.exe")]) || "wt.exe";
}

module.exports = {
  DRY, ps, defineScript, stop, encodePs,
  toSendKeys, escapeText, sendSteps, sendHotkey,
  openUri, findExe, launch, killTree, shellCommand, wtArg, wtExe, env,
  tmpDir: os.tmpdir(),
};
