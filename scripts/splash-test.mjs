// Açılış ekranı ve bildirim sesi denemesi (shots/splash.png).   node scripts/splash-test.mjs
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "shots");
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-splash-"));
const t0 = Date.now();
// BACKLOT_EXE verilirse paketlenmiş uygulama denenir (release/win-unpacked/Backlot.exe)
const exe = process.env.BACKLOT_EXE;
const app = await electron.launch({ ...(exe ? { executablePath: exe, args: ["--user-data-dir=" + profile] } : { args: [root, "--user-data-dir=" + profile], cwd: root }), env: { ...process.env, BACKLOT_SPLASH: "1" } });
const first = await app.firstWindow();
const isSplash = (p) => p.url().includes("splash.html");
let splash = isSplash(first) ? first : app.windows().find(isSplash);
if (!splash) splash = await app.waitForEvent("window", { predicate: isSplash, timeout: 5000 });
await splash.waitForTimeout(900);
await splash.screenshot({ path: path.join(out, "splash.png"), omitBackground: true });
console.log("açılış ekranı:", await splash.locator("h1").innerText(), "|", await splash.locator("#v").innerText(), "| logo yüklendi:", await splash.locator("img").evaluate((i) => i.naturalWidth > 0));
const visibleEarly = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => w.getTitle()));
console.log("0,9 sn'de görünen pencereler:", visibleEarly.join(", "));
const main = app.windows().find((p) => !isSplash(p)) ?? (await app.waitForEvent("window", { predicate: (p) => !isSplash(p) }));
await main.waitForSelector(".sidebar, .ob", { timeout: 30000 });
await main.waitForTimeout(2200);
const after = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle(), visible: w.isVisible() })));
console.log("sonra:", JSON.stringify(after), "| toplam", Date.now() - t0, "ms");
// Ses: kullanıcı dokunuşu olmadan AudioContext çalışıyor mu, iki ses de hata vermeden kuruluyor mu
const sound = await main.evaluate(async () => {
	const ac = new AudioContext();
	const state = ac.state;
	await ac.close();
	return state;
});
console.log("AudioContext (dokunuş yok):", sound);
await app.close();
