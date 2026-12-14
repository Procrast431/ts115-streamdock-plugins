// Windows Terminal (DIY): open tabs, run a command in a tab, or run a hidden
// background job whose state (RUN / OK / FAIL) shows on the key.
"use strict";

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const sd = require("./lib/sd");
const win = require("./lib/win");

function wtBase(s) {
  const args = ["-w", s.window === "new" ? "new" : "0", "new-tab"];
  const profile = String(s.profile || "").trim();
  const folder = String(s.folder || "").trim().replace(/^"|"$/g, "");
  if (profile) args.push("-p", win.wtArg(profile));
  if (folder) args.push("-d", win.wtArg(folder));
  return args;
}

function fmtTime(ms) {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ---- background job ----
// Jobs are kept by key context, not on the key object, so a job keeps its
// status when you switch pages and come back (the context stays the same).
const jobs = new Map(); // context -> { child, startedAt, stopped, logFile, tick, key }

function startTick(job) {
  clearInterval(job.tick);
  job.tick = setInterval(() => job.key.title(`${jobLabel(job.key)}\nRUN ${fmtTime(Date.now() - job.startedAt)}`), 1000);
}

function jobLabel(key) {
  return String(key.settings.name || "").trim() || "Job";
}

function jobLogFile(key) {
  const safe = jobLabel(key).replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40) || "job";
  return path.join(win.tmpDir, `ts115-job-${safe}.log`);
}

function startJob(key) {
  const s = key.settings;
  const command = String(s.command || "").trim();
  if (!command) throw new Error("Set the command in the key's settings");
  const cwd = String(s.folder || "").trim().replace(/^"|"$/g, "") || undefined;
  if (cwd && !win.DRY && !fs.existsSync(cwd)) throw new Error(`Folder not found: ${cwd}`);

  let child;
  if (win.DRY) {
    // Fake host on macOS/Linux: run it with sh so the process handling gets exercised.
    child = spawn("/bin/sh", ["-c", command], { cwd, detached: true });
  } else if (s.shell === "cmd") {
    child = spawn("cmd.exe", ["/d", "/s", "/c", `"${command}"`], { cwd, windowsHide: true, windowsVerbatimArguments: true });
  } else {
    const [exe, args] = win.shellCommand(s.shell, command);
    child = spawn(exe, ["-NonInteractive", ...args], { cwd, windowsHide: true });
  }

  const logFile = jobLogFile(key);
  const out = fs.createWriteStream(logFile, { flags: "w" });
  out.write(`# ${new Date().toISOString()}  ${command}\n# folder: ${cwd || "(default)"}\n\n`);
  child.stdout && child.stdout.pipe(out, { end: false });
  child.stderr && child.stderr.pipe(out, { end: false });

  const job = { child, startedAt: Date.now(), stopped: false, logFile, tick: null, key };
  jobs.set(key.context, job);
  startTick(job);
  key.title(`${jobLabel(key)}\nRUN 0:00`);
  key.status(`Running since ${new Date().toLocaleTimeString()}. Log: ${logFile}`);
  sd.log(`[wterminal] job started pid ${child.pid}: ${command}`);

  let finished = false;
  const finish = (code, err) => {
    if (finished) return;
    finished = true;
    clearInterval(job.tick);
    jobs.delete(key.context);
    key = job.key; // the key object may have been replaced after a page switch
    const took = fmtTime(Date.now() - job.startedAt);
    out.end(`\n# exit ${err ? err.message : code} after ${took}\n`);
    if (job.stopped) {
      key.title(`${jobLabel(key)}\nSTOP`);
      key.status(`Stopped after ${took}. Log: ${logFile}`);
    } else if (!err && code === 0) {
      key.title(`${jobLabel(key)}\nOK ${took}`);
      key.ok();
      key.status(`OK after ${took}. Log: ${logFile}`);
    } else {
      key.title(`${jobLabel(key)}\nFAIL ${err ? "!" : code}`);
      key.alert();
      key.status(`Failed (${err ? err.message : "exit " + code}) after ${took}. Log: ${logFile}`);
    }
    sd.log(`[wterminal] job ended: ${err ? err.message : "exit " + code}, ${took}`);
  };
  child.on("error", (e) => finish(null, e));
  child.on("close", (code) => finish(code, null));
}

function stopJob(key) {
  const job = jobs.get(key.context);
  if (!job) return;
  job.stopped = true;
  win.killTree(job.child.pid);
}

sd.start({
  name: "wterminal",
  actions: {
    open: {
      defaults: { window: "tab" },
      async press(key) {
        await win.launch(win.wtExe(), wtBase(key.settings));
      },
    },

    run: {
      defaults: { shell: "powershell", keepOpen: true, window: "tab" },
      async press(key) {
        const s = key.settings;
        const command = String(s.command || "").trim();
        if (!command) throw new Error("Set the command in the key's settings");
        const [exe, args] = win.shellCommand(s.shell, command, { keepOpen: s.keepOpen !== false });
        await win.launch(win.wtExe(), [...wtBase(s), exe, ...args.map(win.wtArg)]);
      },
    },

    job: {
      defaults: { shell: "powershell" },
      appear(key) {
        const job = jobs.get(key.context);
        if (job) { job.key = key; startTick(job); } else key.title(jobLabel(key));
      },
      settingsChanged(key) { if (!jobs.has(key.context)) key.title(jobLabel(key)); },
      disappear(key) {
        // Leaving the page doesn't stop the job; it keeps running and writes its log.
        const job = jobs.get(key.context);
        if (job) clearInterval(job.tick);
      },
      async press(key) {
        if (jobs.has(key.context)) stopJob(key);
        else startJob(key);
      },
    },
  },
});

sd.onExit = win.stop;
