// Bağlantı kesilmesi ve geri gelmesi: uyarı çıkar, bağlantı gelince "yeniden kuruldu" bilgisi çıkar ve kaybolur.
// Yoklama adresi yerel bir sunucuya çevrilir (BACKLOT_PROBE_URL); sunucu kapatılıp açılarak kesinti taklit edilir.
//   node scripts/net-test.mjs
import { _electron as electron } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "shots");
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-net-"));
const data = path.join(profile, "data");
fs.mkdirSync(data, { recursive: true });
fs.writeFileSync(path.join(data, "games.json"), JSON.stringify({ games: [] }));
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ onboarded: true, theme: "dark", language: "en" }));
const fakeRepo = path.join(profile, "repo");
fs.mkdirSync(fakeRepo);

const listen = (port = 0) => new Promise((resolve) => { const s = http.createServer((_q, r) => r.end("ok")); s.listen(port, "127.0.0.1", () => resolve(s)); });
let server = await listen();
const port = server.address().port;
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root, env: { ...process.env, BACKLOT_DATA: data, BACKLOT_REPO: fakeRepo, BACKLOT_PROBE_URL: "http://127.0.0.1:" + port + "/" } });
const page = await app.firstWindow();
await page.waitForSelector(".sidebar", { timeout: 30000 });
await page.waitForTimeout(1500);
const checks = [];
const ok = (name, pass) => checks.push((pass ? "OK   " : "HATA ") + name);
ok("başta uyarı yok", (await page.locator(".net-bar").count()) === 0);
// Kesinti
server.closeAllConnections?.();
await new Promise((r) => server.close(r));
await page.evaluate(() => window.dispatchEvent(new Event("offline")));
await page.waitForSelector(".net-bar.bad", { timeout: 8000 }).catch(() => {});
ok("bağlantı kesilince uyarı çıktı", (await page.getByText("No internet connection").count()) === 1);
await page.screenshot({ path: path.join(out, "net-offline.png") });
// Geri gelme: uygulama 5 sn'de bir kendisi yoklar
server = await listen(port);
await page.waitForSelector(".net-bar.good", { timeout: 12000 }).catch(() => {});
ok("bağlantı gelince bilgi çıktı", (await page.getByText("Connection restored").count()) === 1 && (await page.locator(".net-bar.bad").count()) === 0);
await page.screenshot({ path: path.join(out, "net-restored.png") });
await page.waitForTimeout(7000);
ok("bilgi kendiliğinden kayboldu", (await page.locator(".net-bar").count()) === 0);
console.log(checks.join("\n"));
await app.close();
server.close();
fs.rmSync(profile, { recursive: true, force: true });
process.exit(checks.some((c) => c.startsWith("HATA")) ? 1 : 0);
