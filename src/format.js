import { createElement as h } from "react";
import { t, locale } from "./i18n.js";

// Sayı ve tarih biçimi etkin dile göre (1,234.5 / 1.234,5); biçimleyiciler dil başına bir kez kurulur
const cache = {};
const fmt = (name, options) => (cache[locale() + name] ||= new Intl.NumberFormat(locale(), options));
const nf = { format: (v) => fmt("int").format(v) };
const nf1 = { format: (v) => fmt("one", { maximumFractionDigits: 1 }).format(v) };
const nf2 = { format: (v) => fmt("two", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) };

export const int = (v) => (v == null || Number.isNaN(v) ? "–" : nf.format(Math.round(v)));
export const dec = (v) => (v == null || Number.isNaN(v) ? "–" : nf1.format(v));
export const usd = (v) => (v == null ? "–" : "$" + nf2.format(v));
// Robux simgesi (altıgen + kare): "R$" yazısı yerine. Yazının rengini ve boyunu alır.
export const RobuxIcon = ({ size = "0.92em" } = {}) =>
	h("svg", { viewBox: "0 0 16 16", width: size, height: size, className: "rbx", "aria-label": "Robux", role: "img" },
		h("path", { d: "M8 1 14.1 4.5v7L8 15 1.9 11.5v-7z", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinejoin: "round" }),
		h("rect", { x: 5.9, y: 5.9, width: 4.2, height: 4.2, rx: 0.7, fill: "currentColor" }));

// Robux tutarı: simge + sayı (React öğesi; yazıya eklenecekse robuxText)
export const robux = (v) => (v == null || Number.isNaN(v) ? "–" : h("span", { className: "rbx-amount" }, h(RobuxIcon), nf.format(Math.round(v))));
export const robuxText = (v) => (v == null ? "–" : nf.format(Math.round(v)) + " Robux");

// Kazanç (net Robux) -> dolar: DevEx oranı Ayarlar'dan (App açılışta ve değişince setRate ile verir)
let rate = 0.0038;
export const setRate = (r) => { if (r > 0) rate = r; };
export const toUsd = (netRobux) => (netRobux == null ? null : netRobux * rate);
export const usdOf = (netRobux) => usd(toUsd(netRobux));
// Kazanç gösterimi: önce dolar, yanında Robux
export const money = (netRobux) => (netRobux == null || Number.isNaN(netRobux) ? "–" : h("span", { className: "money" }, h("b", null, usdOf(netRobux)), h("span", { className: "money-rbx" }, h(RobuxIcon), nf.format(Math.round(netRobux)))));
export const pct = (v, digits = 1) => (v == null || Number.isNaN(v) ? "–" : (locale() === "tr-TR" ? "%" + fmt("pct" + digits, { maximumFractionDigits: digits }).format(v * 100) : fmt("pct" + digits, { maximumFractionDigits: digits }).format(v * 100) + "%"));

export function compact(v) {
	if (v == null || Number.isNaN(v)) return "–";
	const a = Math.abs(v);
	if (a >= 1e9) return t("{v}B", { v: nf1.format(v / 1e9) });
	if (a >= 1e6) return t("{v}M", { v: nf1.format(v / 1e6) });
	if (a >= 1e4) return t("{v}K", { v: nf1.format(v / 1e3) });
	return nf.format(Math.round(v));
}

export function byUnit(unit, v) {
	if (v == null) return "–";
	if (unit === "pct") return pct(v);
	if (unit === "robux") return money(v);
	if (unit === "min") return t("{v} min", { v: dec(v) });
	if (unit === "fps") return dec(v);
	return compact(v);
}

export function ago(iso) {
	if (!iso) return "–";
	const s = (Date.now() - new Date(iso).getTime()) / 1000;
	if (s < 0) return until(iso);
	if (s < 60) return t("just now");
	if (s < 3600) return t("{n} min ago", { n: Math.floor(s / 60) });
	if (s < 86400) return t("{n} h ago", { n: Math.floor(s / 3600) });
	if (s < 86400 * 30) return t("{n} d ago", { n: Math.floor(s / 86400) });
	return new Date(iso).toLocaleDateString(locale());
}

export function until(isoOrMs) {
	const s = (new Date(isoOrMs).getTime() - Date.now()) / 1000;
	if (s <= 0) return t("now");
	const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
	if (d > 0) return t("{d} d {h} h", { d, h });
	if (h > 0) return t("{h} h {m} min", { h, m });
	return t("{m} min", { m });
}

export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "–");
export const dayLabel = (t) => new Date(t.length <= 10 ? t + "T00:00:00Z" : t.endsWith("Z") || t.includes("+") ? t : t + "Z").toLocaleDateString(locale(), { day: "numeric", month: "short", timeZone: "UTC" });
export const hourLabel = (t) => new Date(t.endsWith("Z") ? t : t + "Z").toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
