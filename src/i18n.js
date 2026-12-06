// Dil sistemi (arayüz). Kaynak dil İngilizce: metin koda İngilizce yazılır, t("English text") ile sarılır.
// Çeviriler src/lang/<kod>/*.js parçalarında ({ "English text": "çeviri" }); eksik çeviri İngilizce görünür.
//   t("Add game")                         düz metin
//   t("{n} places", { n: 7 })             yer tutucu (cümle parçalardan birleştirilmez: dil kelime sırasını değiştirebilsin)
//   tn(n, "{n} sale", "{n} sales")        tekil / çoğul (yer tutucu {n} kendiliğinden verilir)
//   tx("Read the {link} first", { link: <a>guide</a> })   içinde React öğesi olan cümle (dizi döner)
// Metin modül yüklenirken değil ÇİZİM sırasında çevrilir: dil açılışta ayardan gelir, sonradan da değişebilir.
import { Fragment, createElement } from "react";

const tables = {};
for (const [file, mod] of Object.entries(import.meta.glob("./lang/*/*.js", { eager: true }))) {
	const code = file.split("/")[2];
	Object.assign((tables[code] ||= {}), mod.default);
}

export const LANGUAGES = [
	{ code: "en", label: "English", locale: "en-US" },
	{ code: "tr", label: "Türkçe", locale: "tr-TR" },
];

let lang = "en";
export function setLanguage(code) {
	lang = LANGUAGES.some((l) => l.code === code) ? code : "en";
	document.documentElement.lang = lang; // büyük harfe çevirme kuralı (Türkçe i -> İ) dile göre
}
export const getLanguage = () => lang;
export const locale = () => LANGUAGES.find((l) => l.code === lang).locale;

const lookup = (text) => (lang === "en" ? text : (tables[lang]?.[text] ?? text));
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (whole, key) => (vars[key] == null ? whole : String(vars[key])));

export function t(text, vars) {
	const s = lookup(text);
	return vars ? fill(s, vars) : s;
}

export function tn(n, one, many, vars) {
	const text = lang === "en" ? (n === 1 ? one : many) : (tables[lang]?.[many] ?? many);
	return fill(text, { n, ...vars });
}

export function tx(text, vars = {}) {
	return lookup(text)
		.split(/(\{\w+\})/)
		.filter((part) => part !== "")
		.map((part, i) => {
			const m = part.match(/^\{(\w+)\}$/);
			return createElement(Fragment, { key: i }, m && m[1] in vars ? vars[m[1]] : part);
		});
}
