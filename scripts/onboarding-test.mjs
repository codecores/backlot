// Kurulum sihirbazı, hiç oyunu ve anahtarı olmayan yeni kullanıcıyla: karşılama -> oyun ekle -> rol -> anahtar -> bitiş ->
// ana ekran. Geçici veri klasörü; anahtar eklenmez (gerçek anahtar gerektirir). Görüntüler shots/onb-<dil>-*.png.
//   node scripts/onboarding-test.mjs [en|tr]
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const lang = process.argv[2] || "en";
const out = path.join(root, "shots");
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-onb-"));
const data = path.join(profile, "data");
fs.mkdirSync(data, { recursive: true });
fs.writeFileSync(path.join(data, "games.json"), JSON.stringify({ games: [] }));
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ theme: "dark", language: lang }));
const empty = path.join(profile, "norepo");
fs.mkdirSync(empty);
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root, env: { ...process.env, BACKLOT_DATA: data, BACKLOT_REPO: empty } });
const page = await app.firstWindow();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.waitForSelector(".ob", { timeout: 30000 });
const texts = [];
const shot = async (name) => {
	await page.waitForTimeout(2600);
	texts.push(...(await page.locator(".ob").innerText()).split("\n").map((l) => l.trim()).filter(Boolean));
	await page.screenshot({ path: path.join(out, "onb-" + lang + "-" + name + ".png") });
};
const next = () => page.locator(".ob-btn.primary").last().click();
const step = async () => (await page.locator(".ob").getAttribute("class")).replace("ob step-", "");
const seen = [await step()];
await shot("1-welcome");
await next();
seen.push(await step());
await page.locator(".ob-input").fill(process.argv[3] || "https://www.roblox.com/games/1818");
await page.locator(".ob-form .ob-btn.primary").click();
await page.waitForSelector(".ob-game", { timeout: 20000 });
await shot("2-game");
await next();
seen.push(await step());
await page.locator(".ob-role").nth(1).click();
await shot("3-role");
await next();
seen.push(await step());
await shot("4-key");
await next();
seen.push(await step());
await shot("5-done");
await next();
await page.waitForSelector(".sidebar", { timeout: 15000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(out, "onb-" + lang + "-6-app.png") });
const info = await page.evaluate(() => window.backlot.call("app:info").then((r) => r.value));
console.log(JSON.stringify({ lang, steps: seen, games: info.registry.games.map((g) => g.name), onboarded: !!info.settings.onboarded, sidebarGames: await page.locator(".nav-item .game-icon").count(), turkishLines: lang === "en" ? [...new Set(texts)].filter((l) => /[çğışöüÇĞİŞÖÜ]/.test(l)) : undefined, errors }, null, 1));
await app.close();
