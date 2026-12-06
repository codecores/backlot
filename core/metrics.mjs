// Metrikler, uygulamanın kendi altyapısıyla:
//  - canlı sayılar (anlık oyuncu, ziyaret, favori, oy): Roblox'un açık uçları; her sorgu data/metrics/live.ndjson'a
//    yazılır, böylece anlık oyuncu geçmişi uygulamanın kendi kaydıdır
//  - günlük analitik (DAU, elde tutma, gelir, FPS...): Open Cloud Analytics Query API (universe.analytics: read)
import crypto from "node:crypto";
import { rbx, pool } from "./http.mjs";
import { requireKey } from "./keys.mjs";
import { loadRegistry } from "./registry.mjs";
import { appendLine, readLines, readJson, writeJson } from "./store.mjs";
import { t } from "./i18n.mjs";

// label / short İngilizce kaynak metindir; kpis() sonucu kurarken t() ile çevirir
export const KPIS = [
	{ id: "DailyActiveUsers", label: "Daily active players", short: "DAU", unit: "int", agg: "avg" },
	{ id: "Visits", label: "Visits", short: "Visits", unit: "int", agg: "sum" },
	{ id: "PeakConcurrentPlayers", label: "Peak concurrent players", short: "Peak CCU", unit: "int", agg: "max" },
	{ id: "D1Retention", label: "Day 1 retention", short: "D1", unit: "pct", agg: "median" },
	{ id: "D7Retention", label: "Day 7 retention", short: "D7", unit: "pct", agg: "median" },
	{ id: "AveragePlayTimeMinutesPerDAU", label: "Daily playtime per player", short: "Time / player", unit: "min", agg: "median" },
	{ id: "AverageSessionLengthMinutes", label: "Average session", short: "Session", unit: "min", agg: "median" },
	{ id: "DailyRevenue", label: "Daily revenue", short: "Revenue", unit: "robux", agg: "sum" },
	{ id: "PayingUsers", label: "Paying players", short: "Paying", unit: "int", agg: "sum" },
	{ id: "ClientFpsP50", label: "Client FPS (median)", short: "FPS", unit: "fps", agg: "avg" },
	{ id: "ClientCrashCount", label: "Client crashes", short: "Crashes", unit: "int", agg: "sum" },
];

const BASE = "https://apis.roblox.com/analytics-query-api/v1/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10) + "T00:00:00Z";

export async function query(universeId, q, { ttlMinutes = 30 } = {}) {
	const id = crypto.createHash("sha1").update(universeId + JSON.stringify(q)).digest("hex").slice(0, 20);
	// ttlMinutes 0: diske yazılmaz (dakikalık sorguların zaman aralığı her dakika değişir, önbellek dosyası birikirdi)
	const cached = ttlMinutes ? readJson("cache/analytics/" + id + ".json", null) : null;
	if (cached && Date.now() - cached.at < ttlMinutes * 60000) return cached.series;
	const key = await requireKey("analytics");
	let o = await rbx(BASE + "universes/" + universeId + "/metrics", { key, method: "POST", json: q });
	for (let i = 0; i < 40 && o?.done === false && o.path; i++) {
		await sleep(1200);
		o = await rbx(BASE + o.path.replace(/^\/?(analytics-query-api\/v1\/)?(v1\/)?/, ""), { key });
	}
	if (o?.error) throw new Error(o.error.message || t("Analytics query failed"));
	const series = (o?.response?.values || []).map((s) => ({
		label: (s.breakdowns || []).map((b) => b.displayValue ?? b.value).join(" / ") || "",
		points: (s.dataPoints || []).map((d) => ({ t: d.time.slice(0, 16), v: d.value })),
	}));
	if (ttlMinutes) writeJson("cache/analytics/" + id + ".json", { at: Date.now(), series });
	return series;
}

// Oyunun özet ekranı: her KPI'nın günlük serisi + önceki dönemle karşılaştırma
export async function kpis(universeId, days = 28) {
	const startTime = day(-days * 2), endTime = day(0);
	const results = await pool(KPIS, 3, (k) => query(universeId, { metric: k.id, granularity: "OneDay", startTime, endTime }));
	const cut = day(-days).slice(0, 10);
	const out = {};
	KPIS.forEach((k, i) => {
		const r = results[i];
		if (!r.ok) {
			out[k.id] = { ...k, label: t(k.label), short: t(k.short), error: r.error };
			return;
		}
		const all = r.value[0]?.points || [];
		const current = all.filter((p) => p.t.slice(0, 10) >= cut), previous = all.filter((p) => p.t.slice(0, 10) < cut);
		const agg = (pts) => {
			if (!pts.length) return null;
			const vs = pts.map((p) => p.v);
			if (k.agg === "sum") return vs.reduce((a, b) => a + b, 0);
			if (k.agg === "max") return Math.max(...vs);
			if (k.agg === "median") {
				// Oranlar: henüz ölçülmemiş günler 0 gelir ve ilk günün birkaç oyuncusu uç değer verir; ortanca ikisine de dayanıklı
				const nz = vs.filter((v) => v > 0).sort((a, b) => a - b);
				return nz.length ? nz[Math.floor((nz.length - 1) / 2)] : null;
			}
			return vs.reduce((a, b) => a + b, 0) / vs.length;
		};
		const value = agg(current), before = agg(previous);
		out[k.id] = { ...k, label: t(k.label), short: t(k.short), points: current, value, previous: before, change: value != null && before ? (value - before) / before : null, last: current.at(-1)?.v ?? null };
	});
	return { days, generatedAt: new Date().toISOString(), kpis: out };
}

export async function hourlyCcu(universeId, hours = 72) {
	const end = new Date(Math.ceil(Date.now() / 36e5) * 36e5), start = new Date(end - hours * 36e5);
	const series = await query(universeId, { metric: "ConcurrentPlayers", granularity: "OneHour", startTime: start.toISOString().slice(0, 19) + "Z", endTime: end.toISOString().slice(0, 19) + "Z" }, { ttlMinutes: 10 });
	return series[0]?.points || [];
}

// Anlık oyuncu mumları: Roblox dakikalık seriyi en fazla 72 saat geriye verir (ölçüldü 2026-12-06; 5/15/30 dk
// ayrıntısı yok, 7 gün 429). Dakikalık seri çekilir, istenen aralığa burada toplanır. Açılış = önceki mumun kapanışı.
// Pencere geniş tutulur: arayüzde geçmişe kaydırılabiliyor
const CANDLE_WINDOW_HOURS = { 1: 24, 5: 72, 15: 72, 30: 72 };
const candleCache = new Map(); // universeId|dakika -> { at, value }
export async function candles(universeId, minutes = 5) {
	const hours = CANDLE_WINDOW_HOURS[minutes];
	if (!hours) throw new Error(t("Unsupported candle interval: {minutes}", { minutes }));
	const ck = universeId + "|" + minutes;
	const hit = candleCache.get(ck);
	if (hit && Date.now() - hit.at < 30000) return hit.value;
	const end = Math.ceil(Date.now() / 60000) * 60000, start = end - hours * 36e5;
	const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
	const series = await query(universeId, { metric: "ConcurrentPlayers", granularity: "OneMinute", startTime: iso(start), endTime: iso(end) }, { ttlMinutes: 0 });
	const size = minutes * 60000;
	const buckets = new Map();
	for (const p of series[0]?.points || []) {
		const ms = new Date(p.t + "Z").getTime();
		if (ms > Date.now()) continue;
		const b = Math.floor(ms / size) * size;
		let c = buckets.get(b);
		if (!c) buckets.set(b, (c = { t: new Date(b).toISOString(), first: p.v, h: p.v, l: p.v, c: p.v, n: 0 }));
		c.h = Math.max(c.h, p.v);
		c.l = Math.min(c.l, p.v);
		c.c = p.v;
		c.n++;
	}
	const out = [];
	let prev = null;
	for (const c of [...buckets.values()].sort((a, b) => (a.t < b.t ? -1 : 1))) {
		const o = prev ?? c.first;
		out.push({ t: c.t, o, h: Math.max(c.h, o), l: Math.min(c.l, o), c: c.c });
		prev = c.c;
	}
	candleCache.set(ck, { at: Date.now(), value: out });
	return out;
}

export async function breakdown(universeId, metric, dimension, days = 7) {
	const series = await query(universeId, { metric, granularity: "OneDay", breakdown: [dimension], startTime: day(-days), endTime: day(0) });
	return series
		.map((s) => ({ label: s.label || "?", value: s.points.reduce((a, p) => a + p.v, 0) / Math.max(1, s.points.length) }))
		.sort((a, b) => b.value - a.value);
}

// Harita (place) başına oyuncu: Place kırılımı yalnız PeakConcurrentPlayers gibi performans metriklerinde var
export async function byPlace(universeId, days = 7) {
	return breakdown(universeId, "PeakConcurrentPlayers", "Place", days);
}

let slow = null;

// Canlı sayılar (anahtar gerektirmez)
export async function live() {
	const games = loadRegistry().games;
	if (!games.length) return { time: new Date().toISOString(), games: [] };
	const ids = games.map((g) => g.universeId).join(",");
	// Oyuncu sayısı her çağrıda (arayüz 15 sn'de bir sorar); oy ve ikon yavaş değişir, 5 dakikada bir yenilenir
	if (!slow || Date.now() - slow.at > 5 * 60000) {
		const [v, i] = await Promise.all([
			rbx("https://games.roblox.com/v1/games/votes?universeIds=" + ids, { retries: 1, timeout: 15000 }).catch(() => null),
			rbx("https://thumbnails.roblox.com/v1/games/icons?universeIds=" + ids + "&size=256x256&format=Png", { retries: 1, timeout: 15000 }).catch(() => null),
		]);
		slow = { at: v && i ? Date.now() : 0, votes: v ?? slow?.votes ?? { data: [] }, icons: i ?? slow?.icons ?? { data: [] } };
	}
	const { votes, icons } = slow;
	const info = await rbx("https://games.roblox.com/v1/games?universeIds=" + ids, { retries: 1, timeout: 12000 });
	const now = new Date().toISOString();
	const snapshot = { t: now, u: {} };
	const out = games.map((g) => {
		const i = (info.data || []).find((x) => x.id === g.universeId) || {};
		const v = (votes.data || []).find((x) => x.id === g.universeId) || {};
		const icon = (icons.data || []).find((x) => x.targetId === g.universeId);
		const row = {
			gameId: g.id,
			universeId: g.universeId,
			title: i.name ?? g.name,
			playing: i.playing ?? 0,
			visits: i.visits ?? 0,
			favorites: i.favoritedCount ?? 0,
			maxPlayers: i.maxPlayers ?? null,
			updated: i.updated ?? null,
			created: i.created ?? null,
			genre: i.genre_l1 || i.genre || null,
			upVotes: v.upVotes ?? 0,
			downVotes: v.downVotes ?? 0,
			icon: icon?.imageUrl ?? null,
			rootPlaceId: i.rootPlaceId ?? null,
		};
		snapshot.u[g.universeId] = [row.playing, row.visits, row.favorites, row.upVotes, row.downVotes];
		return row;
	});
	const lines = readLines("metrics/last.json");
	const last = readJson("metrics/last-live.json", null);
	if (!last || Date.now() - new Date(last.t).getTime() > 55000) {
		appendLine("metrics/live.ndjson", snapshot);
		writeJson("metrics/last-live.json", { t: now });
	}
	void lines;
	return { time: now, games: out };
}

// Uygulamanın kendi kaydından anlık oyuncu geçmişi
export function liveHistory(universeId, hours = 48) {
	const since = Date.now() - hours * 36e5;
	return readLines("metrics/live.ndjson")
		.filter((s) => new Date(s.t).getTime() >= since && s.u?.[universeId])
		.map((s) => ({ t: s.t, playing: s.u[universeId][0], visits: s.u[universeId][1], favorites: s.u[universeId][2], up: s.u[universeId][3], down: s.u[universeId][4] }));
}

// Açık sunucular (place başına; anahtar gerektirmez)
export async function servers(game) {
	const results = await pool(game.places, 3, async (place) => {
		const list = [];
		let cursor = "";
		for (let page = 0; page < 5; page++) {
			const data = await rbx("https://games.roblox.com/v1/games/" + place.placeId + "/servers/Public?limit=100&sortOrder=Desc" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), { retries: 2, timeout: 15000 });
			list.push(...(data.data || []));
			cursor = data.nextPageCursor;
			if (!cursor) break;
		}
		return list.map((s) => ({ id: s.id, playing: s.playing ?? 0, maxPlayers: s.maxPlayers, fps: s.fps, ping: s.ping }));
	});
	return game.places.map((place, i) => {
		const r = results[i];
		const list = r.ok ? r.value : [];
		const players = list.reduce((a, s) => a + s.playing, 0);
		return {
			key: place.key,
			name: place.name,
			placeId: place.placeId,
			error: r.ok ? null : r.error,
			servers: list.length,
			players,
			avgFps: list.length ? list.reduce((a, s) => a + (s.fps || 0), 0) / list.length : null,
			avgPing: list.length ? list.reduce((a, s) => a + (s.ping || 0), 0) / list.length : null,
			maxPlayers: list[0]?.maxPlayers ?? null,
			list: list.slice(0, 50),
		};
	});
}
