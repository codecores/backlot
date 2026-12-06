// Admin Abuse takvimi: oyunun Config.luau'sundaki Config.ADMIN_ABUSE.schedule. Her sunucu saati kendi hesaplar,
// yani yeni etkinlik = Config değişikliği + yayın. Uygulama satırları okur, düzenler, farkı gösterir ve dosyaya yazar;
// commit ETMEZ, yayınlamaz (Yayın sekmesinden ayrıca gönderilir).
import fs from "node:fs";
import path from "node:path";
import { getGame, gameDir } from "./registry.mjs";
import { logActivity } from "./store.mjs";
import { t, tn } from "./i18n.mjs";

function locate(text) {
	const start = text.indexOf("Config.ADMIN_ABUSE = {");
	if (start < 0) return null;
	const sched = text.indexOf("schedule = {", start);
	if (sched < 0) return null;
	const open = sched + "schedule = {".length;
	let depth = 1, i = open;
	for (; i < text.length && depth > 0; i++) {
		// Satır yorumlarını atla (içindeki süslü parantez sayılmasın)
		if (text[i] === "-" && text[i + 1] === "-") { while (i < text.length && text[i] !== "\n") i++; continue; }
		if (text[i] === "{") depth++;
		else if (text[i] === "}") depth--;
	}
	if (depth !== 0) return null;
	const cd = text.slice(start, sched).match(/countdownDays\s*=\s*(\d+)/);
	return { open, close: i - 1, countdownDays: cd ? Number(cd[1]) : 7 };
}

function parseEntry(body) {
	const entry = { multipliers: {} };
	for (const m of body.matchAll(/(\w+)\s*=\s*("([^"]*)"|-?[\d.]+)/g)) {
		const value = m[3] !== undefined ? m[3] : Number(m[2]);
		if (m[1] === "id") entry.id = String(value);
		else if (m[1] === "startsAt") entry.startsAt = Number(value);
		else if (m[1] === "endsAt") entry.endsAt = Number(value);
		else entry.multipliers[m[1]] = value;
	}
	return entry.id && entry.startsAt && entry.endsAt ? entry : null;
}

export function read(gameId) {
	const game = getGame(gameId);
	const file = path.join(gameDir(game), game.configFile);
	const text = fs.readFileSync(file, "utf8");
	const loc = locate(text);
	if (!loc) return { supported: false, file: game.configFile, entries: [], knownKeys: [] };
	const block = text.slice(loc.open, loc.close);
	const entries = [], knownKeys = new Set();
	for (const line of block.split("\n")) {
		const commented = /^\s*--/.test(line);
		const m = line.match(/\{(.*)\}/);
		if (!m) continue;
		const entry = parseEntry(m[1]);
		if (!entry) continue;
		Object.keys(entry.multipliers).forEach((k) => knownKeys.add(k));
		if (!commented) entries.push(entry);
	}
	// Type tanımındaki alanlar da çarpan adı ipucudur
	const type = text.match(/export type AdminAbuse = \{([\s\S]*?)\n\}/);
	if (type) for (const m of type[1].matchAll(/^\s*(\w+)\s*:\s*number/gm)) if (!["startsAt", "endsAt"].includes(m[1])) knownKeys.add(m[1]);
	const now = Date.now() / 1000;
	return {
		supported: true,
		file: game.configFile,
		countdownDays: loc.countdownDays,
		knownKeys: [...knownKeys],
		entries: entries.sort((a, b) => a.startsAt - b.startsAt).map((e) => ({ ...e, state: now >= e.endsAt ? "past" : now >= e.startsAt ? "live" : "upcoming" })),
	};
}

function validate(entries) {
	const ids = new Set();
	for (const e of entries) {
		if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(e.id || "")) throw new Error(t("ID must start with a letter and contain only letters, digits and _: {id}", { id: e.id || t("(empty)") }));
		if (ids.has(e.id)) throw new Error(t("The same ID is used twice: {id}", { id: e.id }));
		ids.add(e.id);
		if (!Number.isFinite(e.startsAt) || !Number.isFinite(e.endsAt) || e.endsAt <= e.startsAt) throw new Error(t("{id}: end must be after start", { id: e.id }));
		for (const [k, v] of Object.entries(e.multipliers || {})) {
			if (!/^[a-z][A-Za-z0-9]*$/.test(k)) throw new Error(t("{id}: invalid multiplier name: {name}", { id: e.id, name: k }));
			if (typeof v !== "number" || !(v > 0) || v > 100) throw new Error(t("{id}: multiplier {name} must be between 0 and 100", { id: e.id, name: k }));
		}
	}
}

function entryLine(indent, e) {
	const mult = Object.entries(e.multipliers || {}).map(([k, v]) => ", " + k + " = " + v).join("");
	return indent + '{ id = "' + e.id + '", startsAt = ' + Math.round(e.startsAt) + ", endsAt = " + Math.round(e.endsAt) + mult + " },";
}

// Değişmeyen etkinliğin satırı ve üstündeki yorumu aynen kalır; yeni / değişen etkinliğe tarih yorumu yazılır.
// Bir etkinliğe bağlı olmayan yorumlar (örnek satır, açıklama) başta korunur. Satır sonu (LF / CRLF) dosyadan alınır.
function render(entries, original) {
	const loc = locate(original);
	const eol = original.includes("\r\n") ? "\r\n" : "\n";
	const block = original.slice(loc.open, loc.close);
	const indent = (block.match(/\n([ \t]+)\S/) || [, "\t\t"])[1];
	const existing = new Map(); // id -> { comments, line, entry }
	const orphans = [];
	let pending = [];
	for (const raw of block.split(/\r?\n/)) {
		const line = raw.replace(/\s+$/, "");
		if (!line.trim()) continue;
		// Yorum satırına alınmış örnek etkinlik hiçbir etkinliğe bağlı değildir, hep korunur
		if (/^\s*--/.test(line)) { if (/\{.*\bid\s*=/.test(line)) orphans.push(...pending.splice(0), line); else pending.push(line); continue; }
		const m = line.match(/\{(.*)\}/);
		const entry = m && parseEntry(m[1]);
		if (entry) existing.set(entry.id, { comments: pending, line, entry });
		else orphans.push(...pending, line);
		pending = [];
	}
	orphans.push(...pending);
	const iso = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
	// Kaldırılan etkinliğin elle yazılmış yorumu kaybolmaz; yalnız uygulamanın yazdığı tarih yorumu onunla gider
	const AUTO = /^\s*-- \d{4}-\d{2}-\d{2} \d{2}:\d{2} → \d{2}:\d{2} UTC$/;
	for (const [id, old] of existing) if (!entries.some((e) => e.id === id)) orphans.push(...old.comments.filter((c) => !AUTO.test(c)));
	const lines = [...orphans];
	for (const e of [...entries].sort((a, b) => a.startsAt - b.startsAt)) {
		const old = existing.get(e.id);
		const line = entryLine(indent, e);
		if (old && entryLine(indent, old.entry) === line) lines.push(...old.comments, old.line);
		else lines.push(indent + "-- " + iso(e.startsAt) + " → " + iso(e.endsAt).slice(11) + " UTC", line);
	}
	return original.slice(0, loc.open) + eol + lines.join(eol) + eol + indent.slice(0, -1) + original.slice(loc.close);
}

// Yazmadan önce: yeni blok ve satır farkı
export function preview(gameId, entries) {
	const game = getGame(gameId);
	validate(entries);
	const file = path.join(gameDir(game), game.configFile);
	const original = fs.readFileSync(file, "utf8");
	const next = render(entries, original);
	const a = original.split(/\r?\n/), b = next.split(/\r?\n/);
	let head = 0;
	while (head < a.length && a[head] === b[head]) head++;
	let tail = 0;
	while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	return { file: game.configFile, changed: original !== next, line: head + 1, removed: a.slice(head, a.length - tail), added: b.slice(head, b.length - tail), next };
}

export function apply(gameId, entries) {
	const game = getGame(gameId);
	const p = preview(gameId, entries);
	if (!p.changed) return { written: false };
	// Sonuç yeniden okunabiliyor mu (yazmadan önce)
	const check = locate(p.next);
	if (!check) throw new Error(t("The generated Config could not be read back, nothing was written"));
	fs.writeFileSync(path.join(gameDir(game), game.configFile), p.next);
	logActivity("event", tn(entries.length, "{game}: Admin Abuse schedule updated ({n} event)", "{game}: Admin Abuse schedule updated ({n} events)", { game: game.name }), { added: p.added, removed: p.removed });
	return { written: true, file: p.file };
}
