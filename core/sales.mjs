// Satışlar: Creator Hub'dan indirilen "SalesV2_*.csv" dosyaları (Roblox satış geçmişini API ile vermiyor).
// Dosyalar data/sales/ altına kopyalanır (alıcı kimliği içerir: yalnız yerelde durur, git dışı). Aynı satış iki dosyada
// varsa kimliğine göre tek sayılır (son içe alınan geçerli). Döküm kapsadığı aralıkta tek doğru kaynaktır: o aralıktaki
// canlı kayıtlar ve analitik günlük toplamı sayılmaz.
import fs from "node:fs";
import path from "node:path";
import { repoPath, dataPath } from "./paths.mjs";
import { getSettings, readJson, writeJson, readLines, appendLine } from "./store.mjs";
import { rbx, rbxAll } from "./http.mjs";
import { requireKey, keyFor } from "./keys.mjs";
import { loadRegistry } from "./registry.mjs";
import { query } from "./metrics.mjs";
import { pool } from "./http.mjs";
import { t } from "./i18n.mjs";

// ---- Canlı satış akışı: oyun her satışı MemoryStore'daki sıralı listeye yazar (extras/SalesFeed.luau, docs/live-sales.md),
// uygulama Open Cloud ile okur ve kendi kaydına ekler (data/sales/live-<oyun>.ndjson). Listedeki kayıtlar 14 günde silinir;
// uygulamanın kaydı kalıcıdır. Yalnız oyun sunucusunda tamamlanan satışlar gelir (siteden alınan game pass gelmez).
const liveFile = (game) => "sales/live-" + game.id + ".ndjson";
const state = {}; // gameId -> { lastPull, error, known:Set }

async function productNames(game, need) {
	const file = "cache/product-names-" + game.id + ".json";
	let cache = readJson(file, { at: 0, names: {} });
	const missing = need.some((id) => !cache.names[id]);
	if (Date.now() - cache.at > 3600000 || !cache.prices || (missing && Date.now() - cache.at > 60000)) {
		try {
			const [pk, dk] = await Promise.all([keyFor("passRead"), keyFor("productRead")]);
			const names = { ...cache.names }, prices = { ...cache.prices };
			if (pk) for (const p of await rbxAll("https://apis.roblox.com/game-passes/v1/universes/" + game.universeId + "/game-passes/creator?pageSize=50", "gamePasses", { key: pk })) names[p.gamePassId] = p.name;
			if (dk) for (const p of await rbxAll("https://apis.roblox.com/developer-products/v2/universes/" + game.universeId + "/developer-products/creator?pageSize=50", "developerProducts", { key: dk })) {
				names[p.productId] = p.name;
				if (p.priceInformation?.defaultPriceInRobux) prices[p.productId] = p.priceInformation.defaultPriceInRobux;
			}
			cache = { at: Date.now(), names, prices };
			writeJson(file, cache);
		} catch {
			cache.at = Date.now() - 3600000 + 120000; // 2 dk sonra yeniden dene
		}
	}
	return { names: cache.names, prices: cache.prices || {} };
}

// Roblox'un bize yazdığı tutar (satış dökümünde 372 satışta ölçüldü, 2026-12-06): game pass'te %70 yuvarlanır
// (234 -> 164, 149 -> 104), developer product'ta yukarı yuvarlanır (9 -> 7, 15 -> 11, 35 -> 25).
export function earnings(type, price) {
	if (!(price > 0)) return 0;
	return type === "Game Pass" ? Math.round(price * 0.7) : Math.ceil(price * 0.7 - 1e-9);
}

function normalize(game, item, { names, prices }) {
	const v = typeof item.value === "string" ? JSON.parse(item.value) : item.value;
	if (!v || typeof v !== "object" || !v.t || v.st) return null; // Studio denemesi sayılmaz
	const ad = v.k === "ad";
	// Developer product'ta kazanç liste fiyatından hesaplanır: makbuzdaki ödenen tutar farklı olabiliyor
	// (Next Tool: liste 15, makbuz 14, Roblox'un yazdığı 11)
	const paid = ad ? 0 : Number(v.p) || 0;
	const price = ad ? 0 : (v.k === "product" && prices[v.id]) || paid;
	return {
		id: "live:" + (item.id ?? item.key ?? item.path),
		buyer: String(v.u ?? ""),
		time: new Date(Number(v.t)).toISOString(),
		location: "Game",
		locationId: String(v.pl ?? ""),
		universeId: game.universeId,
		universe: game.name,
		assetId: String(v.id ?? ""),
		asset: names[v.id] || String(v.s || "").replace(/^Pass_/, "") || "?",
		type: v.k === "pass" ? "Game Pass" : ad ? "Reklam ödülü" : "Developer Product",
		status: "Canlı",
		revenue: earnings(v.k === "pass" ? "Game Pass" : "Developer Product", price),
		price,
		paid,
		live: true,
	};
}

export function liveRows(game) {
	// Kazanç okurken yeniden hesaplanır: eski kayıtlar ödenen tutardan ve aşağı yuvarlanarak yazılmıştı
	const prices = readJson("cache/product-names-" + game.id + ".json", {}).prices || {};
	return readLines(liveFile(game)).map((r) => {
		if (r.type === "Reklam ödülü") return r;
		const price = r.paid == null && r.type === "Developer Product" && prices[r.assetId] ? prices[r.assetId] : r.price;
		return { ...r, price, revenue: earnings(r.type, price) };
	});
}

// Yeni satışları çeker, kayda ekler, yenilerini (eskiden yeniye) döndürür
export async function pullLive(game) {
	if (!game.salesFeed) return [];
	const st = (state[game.id] ||= { lastPull: null, error: null, known: null });
	try {
		const key = await requireKey("memoryRead");
		if (!st.known) st.known = new Set(liveRows(game).map((r) => r.id));
		const base = "https://apis.roblox.com/cloud/v2/universes/" + game.universeId + "/memory-store/sorted-maps/" + encodeURIComponent(game.salesFeed) + "/items?maxPageSize=100&orderBy=desc";
		const fresh = [];
		let token = "";
		for (let page = 0; page < 20; page++) {
			const data = await rbx(base + (token ? "&pageToken=" + encodeURIComponent(token) : ""), { key, retries: 1, timeout: 12000 });
			const items = data.items ?? [];
			const news = items.filter((i) => !st.known.has("live:" + (i.id ?? i.key ?? i.path)));
			fresh.push(...news);
			token = data.nextPageToken;
			if (!token || news.length < items.length) break; // bilinen kayda ulaşıldı
		}
		const names = await productNames(game, fresh.map((i) => (typeof i.value === "string" ? JSON.parse(i.value) : i.value)?.id));
		const rows = [];
		for (const item of fresh) {
			let row = null;
			try {
				row = normalize(game, item, names);
			} catch {}
			st.known.add("live:" + (item.id ?? item.key ?? item.path));
			if (row) rows.push(row);
		}
		rows.sort((a, b) => (a.time < b.time ? -1 : 1));
		for (const row of rows) appendLine(liveFile(game), row);
		st.lastPull = new Date().toISOString();
		st.error = null;
		st.errorCode = null;
		return rows;
	} catch (e) {
		st.error = e.message;
		st.errorCode = e.code ?? null;
		return [];
	}
}

export async function pullAllLive() {
	const out = [];
	for (const game of loadRegistry().games) if (game.salesFeed) out.push(...(await pullLive(game)));
	return out;
}

// Arayüz için canlı durum: son satışlar, bugün, son çekim
export function liveStatus() {
	const games = loadRegistry().games.filter((g) => g.salesFeed);
	const rows = games.flatMap((g) => liveRows(g)).sort((a, b) => (a.time < b.time ? 1 : -1));
	const today = new Date().toISOString().slice(0, 10);
	const isAd = (r) => r.type === "Reklam ödülü";
	const todays = rows.filter((r) => r.time.slice(0, 10) === today && !isAd(r));
	const ads = rows.filter(isAd);
	const adsToday = ads.filter((r) => r.time.slice(0, 10) === today);
	const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
	return {
		enabled: games.length > 0,
		games: games.map((g) => ({ id: g.id, name: g.name, lastPull: state[g.id]?.lastPull ?? null, error: state[g.id]?.error ?? null, errorCode: state[g.id]?.errorCode ?? null })),
		total: rows.length,
		first: rows.at(-1)?.time ?? null,
		// Reklam ödülü satış değildir (Robux harcanmaz): listede gösterilmez, yalnız sayılır
		latest: rows.filter((r) => !isAd(r)).slice(0, 25),
		ads: { today: adsToday.length, viewers: new Set(adsToday.map((r) => r.buyer)).size, yesterday: ads.filter((r) => r.time.slice(0, 10) === yesterday).length },
		today: { units: todays.length, revenue: todays.reduce((a, r) => a + r.revenue, 0), gross: todays.reduce((a, r) => a + r.price, 0) },
		rate: getSettings().devexRate,
	};
}

const DIR = () => path.dirname(dataPath("sales", "x"));

function parseCsv(text) {
	const rows = [];
	let row = [], field = "", quoted = false;
	const src = text.replace(/^\uFEFF/, "");
	// Excel'de yeniden kaydedilen dosya noktalı virgülle ayrılabilir
	const first = src.slice(0, src.search(/[\r\n]|$/));
	const sep = !first.includes(",") && first.includes(";") ? ";" : ",";
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (quoted) {
			if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
			else if (c === '"') quoted = false;
			else field += c;
		} else if (c === '"') quoted = true;
		else if (c === sep) { row.push(field); field = ""; }
		else if (c === "\n" || c === "\r") {
			if (c === "\r" && src[i + 1] === "\n") i++;
			row.push(field); field = "";
			if (row.length > 1 || row[0] !== "") rows.push(row);
			row = [];
		} else field += c;
	}
	if (field !== "" || row.length) { row.push(field); rows.push(row); }
	return rows;
}

// Roblox'un iki döküm biçimi okunur:
//  - eski "SalesV2": Id, Buyer User Id, Date and Time, Location Id, Universe Id, Asset Id, Asset Name, Asset Type, Revenue, Price
//  - yeni (2026-12): transaction_id, issued_time, amount_robux, virtual_type, status, counterparty_id, product_name,
//    experience_name. Oyun kimliği, ürün türü, liste fiyatı ve place yoktur: ad üzerinden öbür kayıtlardan tamamlanır.
// İki biçim aynı satışı farklı kimlikle ve birkaç saniye farklı saatle verir (610 satışta ölçüldü: tutar aynı, fark en çok 30 sn).
function readExport(text) {
	const rows = parseCsv(text);
	const h = rows[0] || [];
	const col = (name) => h.indexOf(name);
	const fresh = h.includes("transaction_id") && h.includes("amount_robux") && h.includes("issued_time");
	if (!fresh && !(h.includes("Asset Id") && h.includes("Revenue"))) throw new Error(t("This file is not a Roblox sales export"));
	const ix = fresh
		? { id: col("transaction_id"), buyer: col("counterparty_id"), time: col("issued_time"), universe: col("experience_name"), asset: col("product_name"), status: col("status"), revenue: col("amount_robux"), kind: col("virtual_type") }
		: { id: col("Id"), buyer: col("Buyer User Id"), time: col("Date and Time"), location: col("Location"), locationId: col("Location Id"), universeId: col("Universe Id"), universe: col("Universe"), assetId: col("Asset Id"), asset: col("Asset Name"), type: col("Asset Type"), status: col("Status"), revenue: col("Revenue"), price: col("Price") };
	const body = rows.slice(1).filter((r) => r[ix.id]);
	if (body.some((r) => !/^\d{4}-\d{2}-\d{2}T/.test(r[ix.time] || ""))) throw new Error(t("The dates in this file are not in the original format (was it saved again in a spreadsheet?). Import the file as downloaded from Roblox."));
	const sales = [];
	for (const r of body) {
		const revenue = Number(r[ix.revenue]) || 0;
		if (fresh) {
			// 0 Robux'luk satırlar (ücretsiz avatar eşyası) satış değildir
			if (revenue <= 0) continue;
			sales.push({ id: r[ix.id], buyer: r[ix.buyer], time: new Date(r[ix.time]).toISOString(), location: "", locationId: "unknown", universeId: null, universe: r[ix.universe], assetId: "", asset: r[ix.asset], type: null, status: r[ix.status], revenue, price: null });
		} else sales.push({ id: r[ix.id], buyer: r[ix.buyer], time: r[ix.time], location: r[ix.location], locationId: r[ix.locationId], universeId: Number(r[ix.universeId]) || null, universe: r[ix.universe], assetId: r[ix.assetId], asset: r[ix.asset], type: r[ix.type], status: r[ix.status], revenue: Number(r[ix.revenue]) || 0, price: Number(r[ix.price]) || 0 });
	}
	return { fresh, sales };
}

// Aynı satış mı: aynı alıcı, aynı tutar, en çok 60 sn arayla (biçimler arası saat kayması)
const TWIN_MS = 60000;
function twinIndex(sales) {
	const m = new Map();
	for (const s of sales) {
		const k = s.buyer + "|" + s.revenue;
		(m.get(k) || m.set(k, []).get(k)).push(new Date(s.time).getTime());
	}
	return (s) => (m.get(s.buyer + "|" + s.revenue) || []).some((at) => Math.abs(at - new Date(s.time).getTime()) <= TWIN_MS);
}

export function importFile(file) {
	const text = fs.readFileSync(file, "utf8");
	const parsed = readExport(text);
	// Döküm, kapsadığı aralıkta tek doğru kaynaktır: içe alınınca ne değiştiği bildirilir
	const before = loadAll();
	const known = new Set(before.sales.map((s) => s.id));
	const twin = twinIndex(before.sales);
	const liveBefore = liveKept(before.ranges).length;
	// Yeni biçim hep "export.csv" adıyla iner: üst üste yazılmasın diye kapsadığı tarihlerle adlandırılır
	const days = parsed.sales.map((s) => s.time.slice(0, 10)).sort();
	const name = /^export( ?\(\d+\))?\.csv$/i.test(path.basename(file)) && days.length ? "Sales_" + days[0] + "_" + days.at(-1) + ".csv" : path.basename(file);
	const target = path.join(DIR(), name);
	if (path.resolve(file) !== path.resolve(target)) fs.copyFileSync(file, target);
	// Son içe alınan dosya aynı satışın eski kopyasının önüne geçer (kopya, kaynağın tarihini koruyabiliyor)
	const now = new Date();
	fs.utimesSync(target, now, now);
	const after = loadAll();
	return { file: name, rows: parsed.sales.length, fresh: parsed.sales.filter((s) => !known.has(s.id) && !twin(s)).length, replaced: liveBefore - liveKept(after.ranges).length };
}

// Depo kökündeki SalesV2_*.csv dosyalarını kendiliğinden içe alır
export function autoImport() {
	const imported = [];
	const root = repoPath();
	if (!root) return imported;
	try {
		for (const f of fs.readdirSync(root)) {
			if (!/^SalesV2_.*\.csv$/i.test(f) || fs.existsSync(path.join(DIR(), f))) continue;
			// Bozuk bir dosya gelir sayfasını düşürmesin
			try {
				imported.push(importFile(path.join(root, f)));
			} catch {}
		}
	} catch {}
	return imported;
}

function loadAll() {
	let kept = []; // içe alma sırasıyla birikir; yeni dosya kapsadığı aralıkta eskilerin yerine geçer
	const files = [];
	const ranges = {}; // universeId -> [[ilk satış, son satış] (ms), ...]: dökümün o oyun için kapsadığı aralıklar
	let list = [];
	try {
		// Eskiden yeniye: son içe alınan dosya geçerlidir
		list = fs.readdirSync(DIR()).filter((x) => x.toLowerCase().endsWith(".csv")).map((x) => ({ x, at: fs.statSync(path.join(DIR(), x)).mtimeMs })).sort((a, b) => a.at - b.at || a.x.localeCompare(b.x)).map((e) => e.x);
	} catch {}
	const parsed = [];
	for (const f of list) {
		try {
			parsed.push({ f, ...readExport(fs.readFileSync(path.join(DIR(), f), "utf8")) });
		} catch {}
	}
	// Yeni biçimde olmayan alanlar ada göre tamamlanır: oyun kimliği (kayıtlı oyunlar + eski dökümler), ürün türü ve
	// liste fiyatı (eski dökümler + canlı akış). Bulunamazsa tür "Unknown", fiyat kazançtan geri hesaplanır (yaklaşık).
	const games = loadRegistry().games;
	const norm = (s) => String(s || "").trim().toLowerCase();
	const universeOf = new Map(games.map((g) => [norm(g.name), Number(g.universeId)]));
	const typeOf = new Map(), priceOf = new Map();
	const learn = (s) => {
		if (!s.type || s.type === "Reklam ödülü") return;
		typeOf.set(s.universeId + "|" + s.asset, s.type);
		if (s.price > 0) priceOf.set(s.universeId + "|" + s.asset, s.price);
	};
	for (const g of games.filter((x) => x.salesFeed)) liveRows(g).forEach(learn);
	for (const p of parsed) if (!p.fresh) for (const s of p.sales) {
		if (s.universeId && !universeOf.has(norm(s.universe))) universeOf.set(norm(s.universe), s.universeId);
		learn(s);
	}
	for (const p of parsed) {
		if (p.fresh) for (const s of p.sales) {
			s.universeId = universeOf.get(norm(s.universe)) ?? null;
			s.type = typeOf.get(s.universeId + "|" + s.asset) || "Unknown";
			s.price = priceOf.get(s.universeId + "|" + s.asset) || Math.round(s.revenue / 0.7);
		}
		if (!p.sales.length) {
			files.push({ file: p.f, rows: 0 });
			continue;
		}
		const times = p.sales.map((s) => new Date(s.time).getTime());
		const min = Math.min(...times), max = Math.max(...times);
		const universes = new Set(p.sales.map((s) => s.universeId));
		// Bu dosyanın kapsadığı aralıktaki eski kayıtlar çıkar; sınırın hemen dışındakiler ancak aynı satışsa
		const ids = new Set(p.sales.map((s) => s.id));
		const twin = twinIndex(p.sales);
		kept = kept.filter((s) => {
			if (ids.has(s.id)) return false;
			if (!universes.has(s.universeId)) return true;
			const at = new Date(s.time).getTime();
			if (at >= min && at <= max) return false;
			return !(at >= min - TWIN_MS && at <= max + TWIN_MS && twin(s));
		});
		kept.push(...p.sales);
		files.push({ file: p.f, rows: p.sales.length });
		for (const u of universes) (ranges[u] ||= []).push([min, max]);
	}
	return { sales: kept.sort((a, b) => (a.time < b.time ? -1 : 1)), files, ranges };
}

const inRanges = (ranges, universeId, at) => (ranges[universeId] || []).some(([a, b]) => at >= a && at <= b);

// Dökümün kapsadığı aralıkta canlı kayıt sayılmaz (döküm Roblox'un kesin kaydıdır; canlı akış kaçırabilir, ürün
// kimliği dökümdekinden farklı olduğu için aynı satış iki kez de sayılabiliyordu). Reklam ödülü dökümde yoktur: kalır.
function liveKept(ranges) {
	return loadRegistry().games.filter((g) => g.salesFeed).flatMap((g) => liveRows(g)).filter((r) => r.type === "Reklam ödülü" || !inRanges(ranges, r.universeId, new Date(r.time).getTime()));
}

// Bir gün döküm tarafından baştan sona kapsanıyor mu (o oyun için)
function dayCovered(ranges, universeId, day) {
	const start = new Date(day).getTime();
	return (ranges[universeId] || []).some(([a, b]) => a <= start && b >= start + 864e5);
}

// universeId verilmezse bütün stüdyo. days: son N gün (verinin son gününden geriye)
export function summary({ universeId = null, days = 30 } = {}) {
	autoImport();
	const loaded = loadAll();
	const files = loaded.files;
	// Döküm + canlı akış: dökümün kapsadığı aralıkta döküm, dışında (dökümden sonraki günler) canlı akış sayılır
	const live = liveKept(loaded.ranges);
	const sales = [...loaded.sales, ...live].sort((a, b) => (a.time < b.time ? -1 : 1));
	const rate = getSettings().devexRate;
	const all = universeId ? sales.filter((s) => s.universeId === Number(universeId)) : sales;
	if (!all.length) return { empty: true, files, rate };
	// Pencere bugünde biter (UTC): eski bir döküm pencereyi geçmişe çekmesin
	const lastDay = new Date().toISOString().slice(0, 10);
	const from = new Date(new Date(lastDay).getTime() - (days - 1) * 864e5).toISOString().slice(0, 10);
	const rows = all.filter((s) => s.time.slice(0, 10) >= from && s.type !== "Reklam ödülü");
	const adRewards = all.filter((s) => s.time.slice(0, 10) >= from && s.type === "Reklam ödülü").length;
	const group = (keyFn, init) => {
		const m = new Map();
		for (const s of rows) {
			const k = keyFn(s);
			let g = m.get(k);
			if (!g) m.set(k, (g = { key: k, revenue: 0, gross: 0, units: 0, buyers: new Set(), ...init(s) }));
			g.revenue += s.revenue;
			g.gross += s.price;
			g.units++;
			g.buyers.add(s.buyer);
		}
		return [...m.values()].map((g) => ({ ...g, buyers: g.buyers.size }));
	};
	const byDayMap = new Map(group((s) => s.time.slice(0, 10), () => ({})).map((g) => [g.key, g]));
	const byDay = [];
	for (let t = new Date(from).getTime(); t <= new Date(lastDay).getTime(); t += 864e5) {
		const d = new Date(t).toISOString().slice(0, 10);
		byDay.push(byDayMap.get(d) ?? { key: d, revenue: 0, gross: 0, units: 0, buyers: 0 });
	}
	const buyers = new Set(rows.map((s) => s.buyer));
	const revenue = rows.reduce((a, s) => a + s.revenue, 0);
	const perBuyer = new Map();
	for (const s of rows) perBuyer.set(s.buyer, (perBuyer.get(s.buyer) || 0) + s.revenue);
	const top = [...perBuyer.entries()].sort((a, b) => b[1] - a[1]);
	return {
		empty: false,
		// gün -> oyun -> net gelir (API ile birleştirmek için)
		dayUniverse: (() => {
			const m = {};
			for (const s of rows) ((m[s.time.slice(0, 10)] ||= {})[s.universeId] = (m[s.time.slice(0, 10)][s.universeId] || 0) + s.revenue);
			return m;
		})(),
		liveCount: live.length,
		// gün -> dökümün baştan sona kapsadığı oyunlar (o günlerde analitik yerine döküm sayılır)
		exportDays: (() => {
			const m = {};
			for (let x = new Date(from).getTime(); x <= new Date(lastDay).getTime(); x += 864e5) {
				const d = new Date(x).toISOString().slice(0, 10);
				const ids = Object.keys(loaded.ranges).filter((id) => dayCovered(loaded.ranges, id, d));
				if (ids.length) m[d] = ids;
			}
			return m;
		})(),
		adRewards,
		files,
		rate,
		coverage: { from: all[0].time.slice(0, 10), to: lastDay, total: all.length },
		range: { from, to: lastDay, days },
		totals: {
			revenue,
			gross: rows.reduce((a, s) => a + s.price, 0),
			usd: revenue * rate,
			units: rows.length,
			buyers: buyers.size,
			arppu: buyers.size ? revenue / buyers.size : 0,
			repeatBuyers: [...perBuyer.values()].length ? rows.length - buyers.size : 0,
			topBuyerShare: revenue ? (top[0]?.[1] ?? 0) / revenue : 0,
			pending: rows.filter((s) => s.status === "Pending").reduce((a, s) => a + s.revenue, 0),
		},
		byDay,
		// Ada göre: dökümdeki "Asset Id" developer product'ta ürün kimliğinden farklıdır, canlı akışla ancak adla birleşir
		byAsset: group((s) => s.type + "|" + s.asset, (s) => ({ name: s.asset, type: s.type, price: s.price, assetId: s.assetId })).sort((a, b) => b.revenue - a.revenue),
		byType: group((s) => s.type, () => ({})).sort((a, b) => b.revenue - a.revenue),
		byPlace: group((s) => s.locationId, (s) => ({ location: s.location })).sort((a, b) => b.revenue - a.revenue),
		byUniverse: universeId ? [] : group((s) => String(s.universeId), (s) => ({ name: s.universe })).sort((a, b) => b.revenue - a.revenue),
		byHour: (() => {
			const h = Array.from({ length: 24 }, (_, i) => ({ key: i, revenue: 0, units: 0 }));
			for (const s of rows) { const x = h[new Date(s.time).getUTCHours()]; x.revenue += s.revenue; x.units++; }
			return h;
		})(),
		recent: rows.slice(-40).reverse().map((s) => ({ time: s.time, asset: s.asset, type: s.type, revenue: s.revenue, price: s.price, status: s.status, universe: s.universe, locationId: s.locationId })),
	};
}

// ---- Roblox analitiğinden gelir (anahtar: universe.analytics read). Döküm ya da oyun tarafında kurulum gerektirmez.
// Verdiği: günlük net gelir (Robux; satış dökümünün günlük toplamıyla birebir aynı çıktı, 10 günde ölçüldü 2026-12-06),
// kaynak (pass / ürün), cihaz ve ülke kırılımı. Vermediği: ürün bazında satış, tek tek satışlar, alıcı, gün içi.
// Roblox bu seriyi yaklaşık 2 gün geriden yayınlar.
async function apiRevenue(game, from, to) {
	const startTime = from + "T00:00:00Z", endTime = new Date(new Date(to).getTime() + 864e5).toISOString().slice(0, 10) + "T00:00:00Z";
	const base = { metric: "DailyRevenue", granularity: "OneDay", startTime, endTime };
	const daily = await query(game.universeId, base);
	const days = {};
	for (const p of daily[0]?.points || []) days[p.t.slice(0, 10)] = Math.round(p.v);
	const split = async (dimension) => {
		try {
			return (await query(game.universeId, { ...base, breakdown: [dimension] }))
				.map((s) => ({ key: s.label, revenue: Math.round(s.points.reduce((a, p) => a + p.v, 0)) }))
				.filter((s) => s.revenue > 0 && !/RESERVED|UNKNOWN/i.test(s.key));
		} catch {
			return [];
		}
	};
	const [source, platform, country, paying] = await Promise.all([split("RevenueSource"), split("Platform"), split("Country"), query(game.universeId, { ...base, metric: "PayingUsers" }).catch(() => [])]);
	return { days, source, platform, country, payingDays: Math.round((paying[0]?.points || []).reduce((a, p) => a + p.v, 0)) };
}

function monthlyForecast(byDay, today) {
	const full = byDay.filter((d) => d.key < today && d.source !== "none").slice(-7);
	if (full.length < 3) return null; // çok az veriyle tahmin yanıltır
	const perDay = full.reduce((a, d) => a + d.revenue, 0) / full.length;
	// Yanında yalnız son biten güne göre tahmin: oyun hızlı büyürken (ya da düşerken) 7 günlük ortalama geride kalır
	const last = full.at(-1);
	return { monthly: Math.round(perDay * 30), perDay, days: full.length, from: full[0].key, to: last.key, lastDay: { monthly: Math.round(last.revenue * 30), perDay: last.revenue, day: last.key } };
}

const addInto = (list, rows) => {
	for (const r of rows) {
		const hit = list.find((x) => x.key === r.key);
		if (hit) hit.revenue += r.revenue;
		else list.push({ ...r });
	}
};

// Gelir özeti: kayıtlı satışlar (canlı akış + döküm) + Roblox analitiği. Bir oyunun bir günü tek kaynaktan sayılır,
// kaynaklar toplanmaz: analitikte o gün varsa o (Roblox'un kesin toplamı), yoksa kayıtlı satışlar (son ~2 gün).
export async function summaryWithApi({ universeId = null, days = 30 } = {}) {
	const detail = summary({ universeId, days });
	const today = new Date().toISOString().slice(0, 10);
	const from = new Date(new Date(today).getTime() - (days - 1) * 864e5).toISOString().slice(0, 10);
	const games = loadRegistry().games.filter((g) => !universeId || Number(g.universeId) === Number(universeId));
	const api = { used: false, through: null, games: [], errors: [], source: [], platform: [], country: [], payingDays: 0 };
	const perGame = {};
	if (games.length && (await keyFor("analytics"))) {
		const results = await pool(games, 2, (g) => apiRevenue(g, from, today));
		results.forEach((r, i) => {
			const g = games[i];
			if (!r.ok) return void api.errors.push({ game: g.name, error: r.error });
			const dates = Object.keys(r.value.days);
			if (!dates.length) return;
			perGame[g.universeId] = r.value.days;
			api.used = true;
			api.games.push(g.name);
			const last = dates.sort().at(-1);
			if (!api.through || last > api.through) api.through = last;
			addInto(api.source, r.value.source);
			addInto(api.platform, r.value.platform);
			addInto(api.country, r.value.country);
			api.payingDays += r.value.payingDays;
		});
	} else if (games.length) api.errors.push({ game: null, error: t("No API key with analytics access (universe.analytics: read)"), code: "NO_KEY" });
	for (const k of ["source", "platform", "country"]) api[k].sort((a, b) => b.revenue - a.revenue);
	if (detail.empty && !api.used) return { ...detail, api };
	const base = detail.empty
		? { empty: false, noDetail: true, liveCount: 0, adRewards: 0, files: detail.files, rate: detail.rate, dayUniverse: {}, exportDays: {}, coverage: null, range: { from, to: today, days }, totals: { revenue: 0, gross: 0, units: 0, buyers: 0, arppu: 0, repeatBuyers: 0, topBuyerShare: 0, pending: 0 }, byDay: [], byAsset: [], byType: [], byPlace: [], byUniverse: [], byHour: [], recent: [] }
		: detail;
	// Gün gün birleştir
	const detailUnits = new Map(base.byDay.map((d) => [d.key, d.units]));
	const byDay = [];
	const perUniverse = {};
	for (let t = new Date(from).getTime(); t <= new Date(today).getTime(); t += 864e5) {
		const d = new Date(t).toISOString().slice(0, 10);
		let revenue = 0, fromApi = 0, fromDetail = 0, fromExport = 0;
		const exported = new Set(base.exportDays[d] || []);
		const ids = new Set([...Object.keys(perGame), ...Object.keys(base.dayUniverse[d] || {}), ...exported]);
		for (const id of ids) {
			const a = perGame[id]?.[d], b = base.dayUniverse[d]?.[id];
			// İçe alınan döküm o günü baştan sona kapsıyorsa döküm sayılır (analitik kaymış olabilir)
			const v = exported.has(id) ? (b ?? 0) : (a ?? b ?? 0);
			if (exported.has(id)) fromExport++;
			else if (a != null) fromApi++;
			else if (b != null) fromDetail++;
			revenue += v;
			perUniverse[id] = (perUniverse[id] || 0) + v;
		}
		byDay.push({ key: d, revenue, units: detailUnits.get(d) ?? 0, source: [fromApi, fromDetail, fromExport].filter(Boolean).length > 1 ? "mixed" : fromApi ? "api" : fromExport ? "export" : fromDetail ? "detail" : "none" });
	}
	const revenue = byDay.reduce((a, d) => a + d.revenue, 0);
	// Tahmini aylık gelir: bitmiş son 7 günün (bugün hariç; hafta içi / sonu farkı dengelensin) ortalaması × 30.
	// 7 günlük görünümde 7 tam gün olmaz: tahmin 8 günlük özetten alınır, seçilen aralıkla değişmesin.
	const forecast = days < 8 ? (await summaryWithApi({ universeId, days: 8 })).forecast ?? null : monthlyForecast(byDay, today);
	const names = Object.fromEntries(loadRegistry().games.map((g) => [String(g.universeId), g.name]));
	return {
		...base,
		dayUniverse: undefined,
		exportDays: undefined,
		api,
		byDay,
		// Kayıtlı satışların toplamı ayrıca kalır: ürün tablosu ve satış sayısı ondan gelir
		detailRevenue: base.totals.revenue,
		forecast,
		totals: { ...base.totals, revenue, usd: revenue * base.rate },
		byUniverse: universeId ? [] : Object.entries(perUniverse).map(([id, v]) => ({ key: id, name: names[id] || base.byUniverse.find((u) => u.key === id)?.name || id, revenue: v })).filter((u) => u.revenue > 0).sort((a, b) => b.revenue - a.revenue),
	};
}
