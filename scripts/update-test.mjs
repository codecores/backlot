// Güncelleme denemesi: eski sürümle paketlenmiş uygulamayı (release-test/win-unpacked) açar, GitHub'daki son sürümü
// bulup indirdiğini ölçer. KURMAZ (yeniden başlatma düğmesine basılmaz).
//   hazırlık: package.json sürümünü geçici olarak düşür, npx electron-builder --win --dir -c.directories.output=release-test,
//   release-test/win-unpacked/resources/app-update.yml dosyasını release/win-unpacked'ten kopyala.
//   node scripts/update-test.mjs
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-update-"));
const data = path.join(profile, "data");
fs.mkdirSync(data, { recursive: true });
fs.writeFileSync(path.join(data, "games.json"), JSON.stringify({ games: [] }));
fs.writeFileSync(path.join(data, "settings.json"), JSON.stringify({ onboarded: true, language: "en" }));
const app = await electron.launch({ executablePath: path.join(root, "release-test", "win-unpacked", "Backlot.exe"), args: ["--user-data-dir=" + profile], env: { ...process.env, BACKLOT_DATA: data } });
const page = await app.firstWindow();
await page.waitForSelector(".sidebar", { timeout: 30000 });
const api = (name, args) => page.evaluate(([n, a]) => window.backlot.call(n, a), [name, args]);
const seen = [];
const t0 = Date.now();
let state = (await api("update:state")).value;
console.log("başlangıç:", JSON.stringify(state));
await api("update:check");
while (Date.now() - t0 < 8 * 60000) {
	state = (await api("update:state")).value;
	const tag = state.status + (state.status === "downloading" ? " " + Math.floor(state.percent / 25) * 25 + "%" : "");
	if (seen.at(-1) !== tag) { seen.push(tag); console.log(Math.round((Date.now() - t0) / 1000) + " sn:", tag, state.version ?? "", state.error ?? ""); }
	if (["ready", "error", "none", "unsupported"].includes(state.status)) break;
	await page.waitForTimeout(1500);
}
await page.locator(".nav > .nav-item").last().click();
await page.waitForTimeout(800);
const card = page.locator("section.card", { hasText: "Updates" }).first();
await card.scrollIntoViewIfNeeded();
fs.mkdirSync(path.join(root, "shots"), { recursive: true });
await page.screenshot({ path: path.join(root, "shots", "update-ready.png") });
console.log(JSON.stringify({ final: state.status, from: state.current, to: state.version, sidebarButton: await page.locator(".update-ready").count() }));
await app.close();
