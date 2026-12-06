// Dil sistemi (ana süreç ve çekirdek): hata iletileri, bildirimler, pencere başlıkları. Arayüzdekiyle aynı kural:
// metin İngilizce yazılır, t("English text", { yer_tutucu }) ile sarılır; çeviriler core/lang/<kod>-*.mjs.
// Metin modül yüklenirken değil kullanılırken çevrilir (dil açılışta ayardan gelir).
import trA from "./lang/tr-a.mjs";
import trB from "./lang/tr-b.mjs";

const tables = { tr: { ...trA, ...trB } };
let lang = "en";

export function setLanguage(code) {
	lang = code === "tr" ? "tr" : "en";
}
export const getLanguage = () => lang;
export const locale = () => (lang === "tr" ? "tr-TR" : "en-US");

// Ayardaki dil ("system" | "en" | "tr") ve işletim sistemi dili -> kullanılacak dil
export function resolveLanguage(setting, systemLocale = "") {
	if (setting === "en" || setting === "tr") return setting;
	return String(systemLocale).toLowerCase().startsWith("tr") ? "tr" : "en";
}

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (whole, key) => (vars[key] == null ? whole : String(vars[key])));

export function t(text, vars) {
	const s = lang === "en" ? text : (tables[lang]?.[text] ?? text);
	return vars ? fill(s, vars) : s;
}

export function tn(n, one, many, vars) {
	const text = lang === "en" ? (n === 1 ? one : many) : (tables[lang]?.[many] ?? many);
	return fill(text, { n, ...vars });
}
