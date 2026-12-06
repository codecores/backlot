// Boş kayıtla uçtan uca: boş durum -> oyun ekle (bağlantıdan) -> oyun sayfası -> gelir (yalnız Roblox analitiği) -> düzenle
// -> kaldır. Geçici veri klasörü kullanır; gerçek kayda dokunmaz. Anahtarlar depo kökündeki tokens.txt'ten.
//   node scripts/games-test.mjs
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "shots");
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-games-"));
const data = path.join(profile, "data");
fs.mkdirSync(data, { recursive: true });
fs.writeFileSync(path.join(data, "games.json"), JSON.stringify({ games: [] }));
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ onboarded: true, theme: "dark", language: "en" }));
// Depo yerine boş bir klasör: kökteki satış dökümü içe alınmasın (gelir sayfası yalnız analitikle denensin).
// Anahtarlar için tokens.txt oraya kopyalanır ve sonunda silinir.
const fakeRepo = path.join(profile, "repo");
fs.mkdirSync(fakeRepo);
const tokens = path.resolve(root, "..", "tokens.txt");
if (fs.existsSync(tokens)) fs.copyFileSync(tokens, path.join(fakeRepo, "tokens.txt"));
process.on("exit", () => fs.rmSync(path.join(fakeRepo, "tokens.txt"), { force: true }));
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root, env: { ...process.env, BACKLOT_DATA: data, BACKLOT_REPO: fakeRepo } });
const page = await app.firstWindow();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.waitForSelector(".sidebar", { timeout: 30000 });
await page.waitForTimeout(1500);
console.log("boş durum:", await page.getByText("No games yet").count(), "| kenar çubuğunda oyun:", await page.locator(".nav-item .game-icon").count());
await page.screenshot({ path: path.join(out, "games-empty.png") });
await page.locator(".empty button.primary").click();
await page.locator(".modal input").first().fill(process.argv[2] || "https://www.roblox.com/games/920587237");
await page.getByText("Find game").click();
await page.waitForSelector(".modal table", { timeout: 20000 });
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(out, "games-editor.png") });
console.log("bulunan place:", await page.locator(".modal tbody tr").count(), "| ad:", await page.locator(".modal input").first().inputValue());
await page.locator(".modal").getByText("Add this game").click();
await page.waitForSelector(".tabs", { timeout: 15000 });
await page.waitForTimeout(2500);
console.log("oyun sayfası:", await page.locator("h1").first().innerText(), "| sekmeler:", (await page.locator(".tab").allInnerTexts()).join(", "));
console.log("games.json:", JSON.stringify(JSON.parse(fs.readFileSync(path.join(data, "games.json"), "utf8")).games.map((g) => ({ id: g.id, universeId: g.universeId, places: g.places.length, root: g.places.find((p) => p.root)?.key }))));
await page.locator(".tab", { hasText: "Release" }).click();
await page.waitForTimeout(1500);
console.log("yayın sekmesi (klasör yok):", await page.getByText("Project folder required").count());
await page.locator(".nav-item", { hasText: "Revenue" }).click();
for (let i = 0; i < 60 && (await page.locator(".content .skeleton").count()); i++) await page.waitForTimeout(500);
await page.waitForTimeout(800);
const h = await page.locator(".content").evaluate((n) => n.scrollHeight);
await app.evaluate(({ BrowserWindow }, height) => BrowserWindow.getAllWindows()[0].setContentSize(1440, Math.min(2200, height + 60)), h);
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(out, "games-revenue-api.png") });
console.log("gelir kartları:", (await page.locator(".content .card-head h2").allInnerTexts()).map((t) => t.split("\n")[0]).join(" | "));
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
// Düzenle ve kaldır
await page.locator(".nav-item", { hasText: "Settings" }).click();
await page.getByText("Edit", { exact: true }).first().click();
await page.waitForSelector(".modal table");
await page.locator(".modal").getByText("Remove from list").click();
await page.locator(".modal").getByText("Yes, remove").click();
await page.waitForTimeout(1200);
console.log("kaldırınca kayıt:", JSON.parse(fs.readFileSync(path.join(data, "games.json"), "utf8")).games.length, "oyun | hatalar:", errors.length ? errors.join(" | ") : "yok");
await app.close();
