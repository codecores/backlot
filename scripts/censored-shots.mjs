// README için "sansürlü" ekran görüntüleri: gerçek veriyle çalışan uygulamada sayfaları açar, veriyi (rakam, oyun / ürün /
// place adı, kimlik, grafik) bulanıklaştırır ve üstüne CENSORED damgası basar. Yerleşim ve başlıklar okunur kalır.
// Kendi veri klasörünüzle çalışır; çıktı docs/screenshots/censored-*.png.   node scripts/censored-shots.mjs
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs", "screenshots");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-censor-"));
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root });
const page = await app.firstWindow();
await page.waitForSelector(".sidebar", { timeout: 30000 });
const api = (name, args) => page.evaluate(([n, a]) => window.backlot.call(n, a), [name, args]);
const before = (await api("app:info")).value.settings;
await api("settings:set", { language: "en", theme: "dark" });
await page.reload();
await page.waitForSelector(".sidebar");
const settle = async () => {
	await page.waitForTimeout(900);
	for (let i = 0; i < 60 && (await page.locator(".content .skeleton").count()); i++) await page.waitForTimeout(500);
	await page.waitForTimeout(600);
};
const CSS = `
	.nav-item [lang], .nav-item .game-icon, .nav-item .count, .topbar b[lang], .page-head h1[lang], .page-head .sub, .page-head .hero, .page-head .badge, .st-ticker { filter: blur(9px) !important; }
	.card { position: relative; overflow: hidden; }
	.card .card-body > *, .card.stat > :not(.stat-label):not(.censor), .card-head .hint, .select, .content .notice { filter: blur(10px) !important; }
	.card .card-body .card.stat > * { filter: none !important; }
	.censor { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; z-index: 5; }
	.censor span { transform: rotate(-7deg); font-family: Bahnschrift, "DIN Condensed", "Arial Narrow", sans-serif; font-stretch: condensed; font-weight: 700; letter-spacing: 0.14em; color: #ff4a1c; border: 4px solid #ff4a1c; background: rgba(11, 11, 12, 0.72); padding: 6px 18px 4px; font-size: 44px; line-height: 1; box-shadow: 5px 5px 0 #0b0b0c; white-space: nowrap; }
	.censor.small span { font-size: 17px; border-width: 3px; padding: 4px 9px 2px; box-shadow: 3px 3px 0 #0b0b0c; transform: rotate(-5deg); }
	.censor.mid span { font-size: 28px; }
`;
const censor = async () => {
	await page.addStyleTag({ content: CSS });
	await page.evaluate(() => {
		const words = ["CENSORED", "NICE TRY", "CLASSIFIED", "NOPE", "CENSORED", "TOP SECRET", "CENSORED"];
		let n = 0;
		for (const card of document.querySelectorAll(".content .card")) {
			if (card.parentElement.closest(".card") || card.querySelector(":scope > .censor")) continue;
			const r = card.getBoundingClientRect();
			if (r.height < 60) continue;
			const el = document.createElement("div");
			el.className = "censor" + (r.height < 150 || r.width < 300 ? " small" : r.width < 520 ? " mid" : "");
			el.innerHTML = "<span>" + (el.className.includes("small") ? "CENSORED" : words[n++ % words.length]) + "</span>";
			card.appendChild(el);
		}
	});
	await page.waitForTimeout(300);
};
const shot = async (name, maxHeight = 2000) => {
	await settle();
	await censor();
	const h = await page.locator(".content").evaluate((n) => n.scrollHeight);
	await app.evaluate(({ BrowserWindow }, height) => BrowserWindow.getAllWindows()[0].setContentSize(1440, height), Math.min(maxHeight, Math.max(900, h + 60)));
	await page.waitForTimeout(500);
	await censor();
	await page.screenshot({ path: path.join(out, "censored-" + name + ".png") });
	await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
};
try {
	const nav = page.locator(".nav > .nav-item");
	const games = await page.locator(".nav > .nav-item:has(.game-icon)").count();
	if (!games) throw new Error("kayıtlı oyun yok");
	await nav.nth(1).click();
	await shot("metrics");
	await nav.nth(2 + games).click(); // Revenue
	await shot("revenue", 1490);
	console.log("yazıldı:", fs.readdirSync(out).filter((f) => f.startsWith("censored-")).join(", "));
} finally {
	await api("settings:set", { language: before.language ?? "system", theme: before.theme ?? "system" }).catch(() => {});
	await app.close();
}
