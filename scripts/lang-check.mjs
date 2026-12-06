// Dil denetimi (çalışan uygulamada): her sayfayı ve sekmeyi verilen dilde gezer, ekrandaki metni toplar. İngilizcede
// Türkçe harf içeren satırları listeler (oyun / place adı ve kayıtlı geçmiş gibi veri hariç tutulamaz: elle bakılır).
// Ekran görüntüleri shots/lang-<dil>-*.png. Dil ayarı sonunda eski haline döner.
//   node scripts/lang-check.mjs [en|tr]
import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const lang = process.argv[2] || "en";
const out = path.join(root, "shots");
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-lang-"));
const app = await electron.launch({ args: [root, "--user-data-dir=" + profile], cwd: root });
const page = await app.firstWindow();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.waitForSelector(".sidebar, .ob", { timeout: 30000 });
const api = (name, args) => page.evaluate(([n, a]) => window.backlot.call(n, a), [name, args]);
const before = (await api("app:info")).value.settings.language ?? "system";
const texts = new Map();
const settle = async () => {
	await page.waitForTimeout(700);
	for (let i = 0; i < 40 && (await page.locator(".content .skeleton").count()); i++) await page.waitForTimeout(400);
	await page.waitForTimeout(250);
};
const grab = async (name, selector = ".app, .ob, .modal") => {
	await settle();
	const text = (await page.locator(selector).allInnerTexts()).join("\n");
	for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) if (!texts.has(line)) texts.set(line, name);
	await page.screenshot({ path: path.join(out, "lang-" + lang + "-" + name + ".png") });
};
try {
	await page.evaluate((l) => window.backlot.call("settings:set", { language: l }), lang);
	await page.reload();
	await page.waitForSelector(".sidebar", { timeout: 30000 });
	const nav = page.locator(".nav > .nav-item");
	const count = await nav.count();
	const games = await page.locator(".nav > .nav-item:has(.game-icon)").count();
	await nav.nth(0).click();
	await grab("overview");
	if (games) {
		await nav.nth(1).click();
		await settle();
		const tabs = await page.locator(".tab").count();
		for (let i = 0; i < tabs; i++) {
			await page.locator(".tab").nth(i).click();
			await grab("game-tab" + i);
		}
	}
	// oyun ekle penceresi
	await nav.nth(1 + games).click();
	await grab("add-game", ".modal");
	await page.keyboard.press("Escape");
	for (let i = 2 + games; i < count; i++) {
		await nav.nth(i).click();
		await grab("page" + (i - 1 - games));
	}
	const info = (await api("app:info")).value;
	const tr = [...texts].filter(([line]) => /[çğışöüÇĞİŞÖÜ]/.test(line));
	console.log(JSON.stringify({ lang, resolved: info.language, htmlLang: await page.evaluate(() => document.documentElement.lang), lines: texts.size, turkishLines: tr.length, errors }, null, 1));
	if (lang !== "tr") console.log(tr.map(([line, where]) => where + " | " + line.slice(0, 150)).join("\n"));
	else console.log([...texts.keys()].slice(0, 40).join(" · "));
} finally {
	await page.evaluate((l) => window.backlot.call("settings:set", { language: l }), before).catch(() => {});
	await app.close();
}
