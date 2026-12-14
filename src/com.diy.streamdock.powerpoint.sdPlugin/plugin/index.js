// PowerPoint (DIY): controls the running PowerPoint through COM automation,
// so keys work even when PowerPoint is not the window in front.
"use strict";

const sd = require("./lib/sd");
const win = require("./lib/win");

// ---- PowerShell scripts (run in the shared PowerShell host) ----

// Current state: is a show running, which slide, how many.
win.defineScript("pptState", String.raw`param($a)
try { $pp = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch { return @{ running = $false } }
$r = @{ running = $true; show = $false; slide = 0; total = 0; state = 0 }
if ($pp.SlideShowWindows.Count -gt 0) {
  $w = $pp.SlideShowWindows.Item(1)
  $r.show = $true
  $r.state = [int]$w.View.State
  $r.total = [int]$w.Presentation.Slides.Count
  try { $r.slide = [int]$w.View.Slide.SlideIndex } catch { $r.slide = $r.total }
} elseif ($pp.Presentations.Count -gt 0) {
  try {
    $aw = $pp.ActiveWindow
    $r.total = [int]$aw.Presentation.Slides.Count
    $r.slide = [int]$aw.View.Slide.SlideIndex
  } catch { }
}
$r`, () => mock.state());

// Moves through the show (or the editor, when no show is running).
win.defineScript("pptNav", String.raw`param($a)
$pp = Get-ComApp 'PowerPoint.Application' 'PowerPoint'
if ($pp.SlideShowWindows.Count -gt 0) {
  $v = $pp.SlideShowWindows.Item(1).View
  switch ([string]$a.op) {
    'next'  { $v.Next() }
    'prev'  { $v.Previous() }
    'end'   { $v.Exit() }
    'blank' { if ([int]$v.State -eq [int]$a.blank) { $v.State = 1 } else { $v.State = [int]$a.blank } }
  }
} else {
  if ($a.op -eq 'end' -or $a.op -eq 'blank') { throw 'No slide show is running' }
  if ($pp.Presentations.Count -eq 0) { throw 'No presentation is open' }
  $aw = $pp.ActiveWindow
  $i = [int]$aw.View.Slide.SlideIndex
  $n = [int]$aw.Presentation.Slides.Count
  if ($a.op -eq 'next' -and $i -lt $n) { $aw.View.GotoSlide($i + 1) }
  if ($a.op -eq 'prev' -and $i -gt 1) { $aw.View.GotoSlide($i - 1) }
}
@{ done = $true }`, (a) => mock.nav(a));

win.defineScript("pptStart", String.raw`param($a)
$pp = Get-ComApp 'PowerPoint.Application' 'PowerPoint'
if ($pp.Presentations.Count -eq 0) { throw 'No presentation is open' }
$idx = 1
if ($a.from -eq 'current') { try { $idx = [int]$pp.ActiveWindow.View.Slide.SlideIndex } catch { $idx = 1 } }
if ($pp.SlideShowWindows.Count -gt 0) { $w = $pp.SlideShowWindows.Item(1) } else { $w = $pp.ActivePresentation.SlideShowSettings.Run() }
$w.View.GotoSlide($idx)
@{ slide = $idx }`, (a) => mock.start(a));

// ---- dry-run stand-in for PowerPoint, so the fake host shows something sensible ----
const mock = {
  s: { running: true, show: false, slide: 1, total: 12, state: 0 },
  state() { return { ...this.s }; },
  start(a) { this.s.show = true; this.s.state = 1; if (a.from !== "current") this.s.slide = 1; return { slide: this.s.slide }; },
  nav(a) {
    const s = this.s;
    if ((a.op === "end" || a.op === "blank") && !s.show) return new Error("No slide show is running");
    if (a.op === "next") s.slide = Math.min(s.total, s.slide + 1);
    if (a.op === "prev") s.slide = Math.max(1, s.slide - 1);
    if (a.op === "end") { s.show = false; s.state = 0; }
    if (a.op === "blank") s.state = s.state === a.blank ? 1 : a.blank;
    return { done: true };
  },
};

// ---- slide counter keys ----
const counters = new Set(); // keys of the "status" action
let pollTimer = null;
let polling = false;
let showStartedAt = null;

function fmtTime(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

function render(state) {
  if (state.show && !showStartedAt) showStartedAt = Date.now();
  if (!state.show) showStartedAt = null;
  for (const key of counters) {
    let text;
    if (!state.running) text = "PPT\noff";
    else if (!state.total) text = "PPT\n--";
    else {
      text = `${state.slide}/${state.total}`;
      if (state.show && key.settings.timer !== false) text += `\n${fmtTime(Date.now() - showStartedAt)}`;
      else if (state.show) text += state.state === 3 || state.state === 4 ? "\nblank" : "\nshow";
      else text += "\nedit";
    }
    key.title(text);
  }
  return state;
}

async function poll() {
  if (polling || !counters.size) return null;
  polling = true;
  try {
    return render(await win.ps("pptState", {}, 8000));
  } catch (e) {
    sd.log("[powerpoint] poll failed:", e.message);
    for (const key of counters) key.title("PPT\n?");
    return null;
  } finally {
    polling = false;
  }
}

// Every second during a show (for the timer), every 3 s otherwise.
function schedule(lastState) {
  clearTimeout(pollTimer);
  if (!counters.size) return;
  const ms = lastState && lastState.show ? 1000 : 3000;
  pollTimer = setTimeout(async () => schedule(await poll()), ms);
}

async function refreshSoon() {
  if (counters.size) schedule(await poll());
}

async function nav(op, extra = {}) {
  await win.ps("pptNav", { op, ...extra });
  refreshSoon();
}

sd.start({
  name: "powerpoint",
  actions: {
    start: {
      defaults: { from: "beginning" },
      async press(key) {
        await win.ps("pptStart", { from: key.settings.from === "current" ? "current" : "beginning" }, 20000);
        showStartedAt = Date.now();
        refreshSoon();
      },
    },
    next: { async press() { await nav("next"); } },
    prev: { async press() { await nav("prev"); } },
    black: {
      defaults: { color: "black" },
      async press(key) { await nav("blank", { blank: key.settings.color === "white" ? 4 : 3 }); },
    },
    end: { async press() { await nav("end"); } },
    status: {
      defaults: { timer: true },
      appear(key) { counters.add(key); key.title("PPT\n…"); refreshSoon(); },
      disappear(key) { counters.delete(key); if (!counters.size) clearTimeout(pollTimer); },
      settingsChanged() { refreshSoon(); },
      async press(key) {
        showStartedAt = Date.now();
        key.ok();
        refreshSoon();
      },
    },
  },
});

sd.onExit = () => { clearTimeout(pollTimer); win.stop(); };
