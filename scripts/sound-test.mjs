// Bildirim sesi denemesi: ana süreçten gelen ses olayı arayüzde osilatör başlatıyor mu (kulakla dinlenmez).   node scripts/sound-test.mjs
import { _electron as electron } from "playwright";
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
const root = path.resolve(import.meta.dirname, "..");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-snd-"));
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root });
const page = await app.firstWindow();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.waitForSelector(".sidebar", { timeout: 30000 });
// AudioContext'i sar: kaç osilatör başlatıldığını say
await page.evaluate(() => { window.__osc = 0; const s = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__osc++; return s.apply(this, a); }; });
for (const kind of ["sale", "peak"]) {
  await app.evaluate(({ BrowserWindow }, k) => BrowserWindow.getAllWindows()[0].webContents.send("event", { type: "sound", kind: k }), kind);
  await page.waitForTimeout(900);
  console.log(kind, "-> başlatılan osilatör:", await page.evaluate(() => { const n = window.__osc; window.__osc = 0; return n; }));
}
await page.locator(".nav > .nav-item").last().click(); // Ayarlar (dilden bağımsız: son öğe)
await page.waitForTimeout(800);
const card = page.locator("section.card:has(.lucide-volume-2)");
await card.scrollIntoViewIfNeeded();
await card.screenshot({ path: path.join(root, "shots", "settings-bildirim.png") });
await card.locator("button:has(.lucide-volume-2)").first().click(); await page.waitForTimeout(300);
console.log("Dinle düğmesi osilatör:", await page.evaluate(() => window.__osc), "| hatalar:", errors.length ? errors.join(" | ") : "yok");
await app.close();