// README görselleri (docs/screenshots): geçici veri klasörü, İngilizce, anahtarsız. Oyun olarak Roblox'un kendi klasik
// deneyimleri eklenir (yalnız herkese açık sayılar görünür); hiçbir stüdyonun özel verisi kullanılmaz.
//   node scripts/readme-shots.mjs
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs", "screenshots");
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-readme-"));
const data = path.join(profile, "data");
fs.mkdirSync(data, { recursive: true });
fs.writeFileSync(path.join(data, "games.json"), JSON.stringify({ games: [] }));
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ onboarded: true, theme: "dark", language: "en" }));
const empty = path.join(profile, "norepo");
fs.mkdirSync(empty);
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root, env: { ...process.env, BACKLOT_DATA: data, BACKLOT_REPO: empty } });
const page = await app.firstWindow();
await page.waitForSelector(".sidebar", { timeout: 30000 });
const api = (name, args) => page.evaluate(([n, a]) => window.backlot.call(n, a), [name, args]);
const added = [];
for (const id of (process.argv[2] || "1818,14403,41324860").split(",")) {
	const found = await api("games:lookup", id);
	if (!found.ok) { console.log(id, "bulunamadı:", found.error); continue; }
	const g = found.value;
	await api("games:save", { name: g.name, universeId: g.universeId, owner: g.owner, places: g.places.map((p) => ({ ...p, project: "default.project.json" })) });
	added.push(g.name + " (" + g.places.length + ")");
}
console.log("eklendi:", added.join(", "));
await page.waitForTimeout(4000);
const shot = async (name) => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, name + ".png") }); };
await page.locator(".nav > .nav-item").first().click();
await page.waitForTimeout(2500);
await shot("overview");
await page.locator(".nav > .nav-item:has(.game-icon)").first().click();
await page.locator(".tab").nth(1).click();
await page.waitForTimeout(3500);
await shot("places");
await page.locator(".nav > .nav-item.nav-add").click();
await page.locator(".modal input").first().fill("https://www.roblox.com/games/1234567890/Your-Game");
await shot("add-game");
await page.keyboard.press("Escape");
await page.locator(".nav > .nav-item").last().click();
await shot("settings");
await app.close();
