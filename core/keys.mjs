// API anahtarları: depo kökündeki tokens.txt'ten okunur, yalnız ana süreçte kalır (arayüze hiç gitmez).
// Her anahtarın izinleri Roblox'a sorulur (introspect); bir iş için uygun anahtar izne göre seçilir, ada göre değil.
import fs from "node:fs";
import path from "node:path";
import { repoPath } from "./paths.mjs";
import { rbx } from "./http.mjs";
import { t } from "./i18n.mjs";

// Kaynak 1: depo kökündeki tokens.txt (depo varsa). Kaynak 2: uygulamaya eklenen kişisel anahtarlar (ana süreç
// Windows şifrelemesiyle saklar, buraya sağlayıcı olarak verir). Exe'nin içinde anahtar yoktur.
const TOKENS = () => (repoPath() ? path.join(repoPath(), "tokens.txt") : null);
let provider = () => [];
export function setKeyProvider(fn) {
	provider = fn;
	cache = null;
}
export function resetKeys() {
	cache = null;
}
let cache = null; // { at, keys: [{ name, value, info }] }

// Özellik -> gereken izin (ad adaylarından biri + işlem)
export const CAPABILITIES = {
	publish: { label: "Publish places", scopes: ["universe-places", "universe.place"], op: "write", hint: "universe-places: write" },
	download: { label: "Download places", scopes: ["legacy-asset"], op: "manage", hint: "legacy-asset: manage" },
	analytics: { label: "Analytics", scopes: ["universe.analytics"], op: "read", hint: "universe.analytics: read" },
	universeRead: { label: "Game info", scopes: ["universe"], op: "read", hint: "universe: read" },
	restart: { label: "Restart servers", scopes: ["universe"], op: "write", hint: "universe: write" },
	passRead: { label: "Read game passes", scopes: ["game-pass"], op: "read", hint: "game-pass: read" },
	passWrite: { label: "Edit game passes", scopes: ["game-pass"], op: "write", hint: "game-pass: write" },
	productRead: { label: "Read products", scopes: ["developer-product"], op: "read", hint: "developer-product: read" },
	productWrite: { label: "Edit products", scopes: ["developer-product"], op: "write", hint: "developer-product: write" },
	datastoreRead: { label: "Read player save data", scopes: ["universe-datastores.objects"], op: "read", hint: "universe-datastores.objects: read" },
	memoryRead: { label: "Live sales feed", scopes: ["memory-store.sorted-map"], op: "read", hint: "memory-store.sorted-map: read" },
	datastoreList: { label: "DataStore list", scopes: ["universe-datastores.control"], op: "list", hint: "universe-datastores.control: list" },
};

function readTokens() {
	const out = [];
	for (const p of provider()) out.push({ name: p.name, value: p.value, source: "app" });
	let text = "";
	try {
		text = fs.readFileSync(TOKENS(), "utf8");
	} catch {
		return out;
	}
	for (const line of text.split(/\r?\n/)) {
		const m = line.match(/^\s*((?:OPEN_CLOUD|ROBLOX)[A-Z0-9_]*)\s*[:=]\s*(\S+)\s*$/);
		if (m && !out.some((o) => o.value === m[2])) out.push({ name: m[1], value: m[2], source: "tokens.txt" });
	}
	return out;
}

export async function loadKeys(force = false) {
	if (cache && !force && Date.now() - cache.at < cache.ttl) return cache.keys;
	const tokens = readTokens();
	const keys = await Promise.all(
		tokens.map(async (t) => {
			try {
				const info = await rbx("https://apis.roblox.com/api-keys/v1/introspect", { method: "POST", json: { apiKey: t.value }, retries: 2 });
				return { ...t, info };
			} catch (e) {
				return { ...t, info: null, error: e.message };
			}
		}),
	);
	// Bir anahtarın izinleri okunamadıysa (geçici ağ / istek sınırı) sonuç kısa süre tutulur: yoksa o anahtarın
	// açtığı özellikler 10 dakika boyunca "anahtar yok" görünür
	cache = { at: Date.now(), keys, ttl: keys.some((k) => !k.info) ? 15000 : 10 * 60 * 1000 };
	return keys;
}

function has(key, cap) {
	const c = CAPABILITIES[cap];
	if (!key.info || key.info.enabled === false || key.info.expired) return false;
	return (key.info.scopes || []).some((s) => c.scopes.includes(s.name) && (s.operations || []).includes(c.op));
}

// İş için anahtar değeri; yoksa null
export async function keyFor(cap) {
	const keys = await loadKeys();
	const found = keys.find((k) => has(k, cap));
	return found ? found.value : null;
}

export async function requireKey(cap) {
	const value = await keyFor(cap);
	if (!value) {
		const c = CAPABILITIES[cap];
		const error = new Error(t("No API key with permission for: {capability}. Required permission: {hint}", { capability: t(c.label), hint: c.hint }));
		error.code = "NO_KEY";
		error.capability = cap;
		throw error;
	}
	return value;
}

// Arayüze giden özet: anahtar DEĞERİ yok
export async function describeKeys(force = false) {
	const keys = await loadKeys(force);
	const capabilities = {};
	for (const cap of Object.keys(CAPABILITIES)) {
		const owner = keys.find((k) => has(k, cap));
		capabilities[cap] = { ...CAPABILITIES[cap], label: t(CAPABILITIES[cap].label), available: !!owner, key: owner?.name ?? null };
	}
	return {
		tokensFile: TOKENS(),
		found: !!TOKENS() && fs.existsSync(TOKENS()),
		keys: keys.map((k) => ({
			name: k.name,
			source: k.source,
			label: k.info?.name ?? null,
			enabled: k.info ? k.info.enabled !== false : false,
			expired: !!k.info?.expired,
			userId: k.info?.authorizedUserId ?? null,
			error: k.error ?? null,
			masked: "…" + k.value.slice(-4),
			scopes: (k.info?.scopes || []).map((s) => ({ name: s.name, operations: s.operations || [] })),
		})),
		capabilities,
	};
}

// Yeni anahtarı kaydetmeden önce Roblox'a sorar: geçersizse hata, geçerliyse adı ve izinleri
export async function inspectKey(value) {
	let info;
	try {
		info = await rbx("https://apis.roblox.com/api-keys/v1/introspect", { method: "POST", json: { apiKey: value }, retries: 1 });
	} catch (e) {
		throw new Error(t("Roblox did not recognize this key: {error}", { error: e.message }));
	}
	if (info.enabled === false) throw new Error(t("This key is disabled (enable it in Creator Hub)"));
	if (info.expired) throw new Error(t("This key has expired"));
	return { label: info.name ?? null, userId: info.authorizedUserId ?? null, scopes: (info.scopes || []).map((s) => ({ name: s.name, operations: s.operations || [] })) };
}
