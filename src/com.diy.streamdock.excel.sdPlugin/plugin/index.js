// Excel (DIY): works on the running Excel through COM automation.
// Excel refuses COM calls while you are typing in a cell; the key then shows
// an alert and the settings panel says why.
"use strict";

const sd = require("./lib/sd");
const win = require("./lib/win");

const XL = "$xl = Get-ComApp 'Excel.Application' 'Excel'";

win.defineScript("xlMacro", String.raw`param($a)
${XL}
[void]$xl.Run([string]$a.macro)
@{ done = $true }`, (a) => ({ done: true, macro: a.macro }));

win.defineScript("xlRecalc", String.raw`param($a)
${XL}
if ($a.scope -eq 'sheet') { $xl.ActiveSheet.Calculate() } else { $xl.CalculateFull() }
@{ done = $true }`, () => ({ done: true }));

win.defineScript("xlSave", String.raw`param($a)
${XL}
$wb = $xl.ActiveWorkbook
if ($null -eq $wb) { throw 'No workbook is open' }
if ([string]$wb.Path -eq '') { throw 'This workbook was never saved. Save it once by hand first.' }
$wb.Save()
@{ name = [string]$wb.Name }`, () => ({ name: "Book1.xlsx" }));

win.defineScript("xlSheet", String.raw`param($a)
${XL}
$wb = $xl.ActiveWorkbook
if ($null -eq $wb) { throw 'No workbook is open' }
$n = [int]$wb.Sheets.Count
$i = [int]$xl.ActiveSheet.Index
for ($k = 1; $k -le $n; $k++) {
  if ($a.dir -eq 'prev') { $i = $i - 1; if ($i -lt 1) { $i = $n } } else { $i = $i + 1; if ($i -gt $n) { $i = 1 } }
  $s = $wb.Sheets.Item($i)
  if ([int]$s.Visible -eq -1) { [void]$s.Activate(); return @{ name = [string]$s.Name } }
}
@{ name = [string]$xl.ActiveSheet.Name }`, (a) => ({ name: a.dir === "prev" ? "Sheet1" : "Sheet2" }));

win.defineScript("xlStamp", String.raw`param($a)
${XL}
$cell = $xl.ActiveCell
if ($null -eq $cell) { throw 'Select a cell first' }
$text = (Get-Date).ToString([string]$a.format)
$cell.Value2 = $text
@{ text = $text; address = [string]$cell.Address($false, $false) }`, () => ({ text: "2026-12-14 09:30", address: "B2" }));

sd.start({
  name: "excel",
  actions: {
    macro: {
      async press(key) {
        const macro = String(key.settings.macro || "").trim();
        if (!macro) throw new Error("Set the macro name in the key's settings");
        await win.ps("xlMacro", { macro }, 120000);
        key.ok();
      },
    },
    recalc: {
      defaults: { scope: "full" },
      async press(key) {
        await win.ps("xlRecalc", { scope: key.settings.scope === "sheet" ? "sheet" : "full" }, 120000);
        key.ok();
      },
    },
    save: {
      async press(key) {
        const r = await win.ps("xlSave", {}, 60000);
        key.ok();
        key.status(`Saved ${r && r.name ? r.name : ""}`);
      },
    },
    sheet: {
      defaults: { dir: "next" },
      async press(key) {
        const r = await win.ps("xlSheet", { dir: key.settings.dir === "prev" ? "prev" : "next" });
        key.status(`Sheet: ${r && r.name ? r.name : "?"}`);
      },
    },
    stamp: {
      defaults: { format: "yyyy-MM-dd HH:mm" },
      async press(key) {
        const r = await win.ps("xlStamp", { format: String(key.settings.format || "yyyy-MM-dd HH:mm") });
        key.status(`${r.address}: ${r.text}`);
      },
    },
  },
});

sd.onExit = win.stop;
