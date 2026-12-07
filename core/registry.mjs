// Oyun kaydı: kullanıcının eklediği oyunlar (oyun -> universe, place'ler, her place'in Rojo proje dosyası).
// Kayıt veri klasöründe durur (games.json) ve uygulamadan düzenlenir. Uygulamayla birlikte bir studio.json gelmişse
// (stüdyonun kendi dağıtımı) ilk açılışta bir kez içe alınır; sonrasında tek kaynak games.json'dır.
// Kaynak koddaki place kimlikleriyle (Config.PLACES...) ve Roblox'taki place listesiyle karşılaştırılır; fark uyarıdır.
import fs from "node:fs";
import path from "node:path";
import { APP_DIR, repoPath } from "./paths.mjs";
import { rbx } from "./http.mjs";
import { readJson, writeJson } from "./store.mjs";
import { keyFor } from "./keys.mjs";
import { t } from "./i18n.mjs";

const BUNDLED = path.join(APP_DIR, "studio.json");
const FILE = "games.json";

export function loadRegistry() {
	let registry = readJson(FILE, null);
	if (!registry || !Array.isArray(registry.games)) {
		try {
			registry = JSON.parse(fs.readFileSync(BUNDLED, "utf8"));
		} catch {
			registry = { games: [] };
		}
		writeJson(FILE, registry);
	}
	return registry;
}

export function saveRegistry(registry) {
	writeJson(FILE, registry);
}

export function getGame(id) {
	const game = loadRegistry().games.find((g) => g.id === id);
	if (!game) throw new Error(t("Game is not registered: {id}", { id }));
	return game;
}

// Oyunun proje klasörü: oyuna özel seçilmiş klasör (dir) ya da ortak depo + alt klasör (folder). Yoksa null.
export function gameDirOrNull(game) {
	const dir = game.dir || (repoPath() && game.folder ? path.join(repoPath(), game.folder) : null);
	return dir && fs.existsSync(dir) ? dir : null;
}

// Proje klasörü gerektiren işler (yayın, takvim, git): yoksa NO_REPO hatası
export function gameDir(game) {
	const dir = gameDirOrNull(game);
	if (!dir) {
		const error = new Error(game.dir ? t("Project folder not found: {dir}", { dir: game.dir }) : t("This feature needs the game's project folder. Edit the game in Settings > Games and select the folder."));
		error.code = "NO_REPO";
		throw error;
	}
	return dir;
}

// rojo / lune sürümünü rokit.toml'dan bulur: araçlar, proje klasöründen yukarı doğru ilk araç dosyasının olduğu yerde çalışır
export function toolCwd(dir) {
	let at = dir;
	for (let i = 0; i < 4; i++) {
		if (["rokit.toml", "aftman.toml", "foreman.toml"].some((f) => fs.existsSync(path.join(at, f)))) return at;
		const up = path.dirname(at);
		if (up === at) break;
		at = up;
	}
	return dir;
}

// Kaynak kodda geçen place kimlikleri (12+ haneli sayılar; yorum satırları hariç)
function idsInSources(game, dir) {
	const ids = new Set();
	for (const rel of game.placeSources || []) {
		let text = "";
		try {
			text = fs.readFileSync(path.join(dir, rel), "utf8");
		} catch {
			continue;
		}
		for (const line of text.split("\n")) {
			const code = line.replace(/--.*$/, "");
			const m = code.match(/(?:^|[\s{,])(\w+)\s*=\s*(\d{12,17})\b/);
			if (m && /place|^[a-z]\w*$/i.test(m[1]) && !/asset|mesh|texture|image|sound|icon|id$/i.test(m[1].replace(/placeId/i, ""))) ids.add(Number(m[2]));
		}
	}
	return ids;
}

// Kayıt / kod / Roblox arasındaki farklar
export async function checkGame(game) {
	const issues = [];
	const registered = new Set(game.places.map((p) => p.placeId));
	const dir = gameDirOrNull(game);
	if (!dir) issues.push({ level: "info", text: t("No project folder selected: publishing and source code comparison are off") });
	const inCode = dir ? idsInSources(game, dir) : new Set();
	for (const place of dir ? game.places : []) {
		if (inCode.size && !inCode.has(place.placeId) && !place.root) issues.push({ level: "warn", text: t("{name} ({id}) does not appear in the source code", { name: place.name, id: place.placeId }) });
		if (!fs.existsSync(path.join(dir, place.project))) issues.push({ level: "error", text: t("{name}: project file is missing ({project})", { name: place.name, project: place.project }) });
	}
	let remote = [];
	try {
		remote = await remotePlaces(game.universeId);
		for (const r of remote) if (!registered.has(r.id)) issues.push({ level: "warn", text: t("Unregistered place on Roblox: {name} ({id})", { name: r.name, id: r.id }) });
		for (const place of game.places) if (!remote.some((r) => r.id === place.placeId)) issues.push({ level: "error", text: t("{name} is not a place of this game ({id})", { name: place.name, id: place.placeId }) });
	} catch (e) {
		issues.push({ level: "info", text: t("Could not fetch the Roblox place list: {error}", { error: e.message }) });
	}
	return { issues, remote: remote.map((r) => ({ id: r.id, name: r.name })) };
}

async function remotePlaces(universeId) {
	const out = [];
	let cursor = "";
	for (let page = 0; page < 5; page++) {
		const data = await rbx("https://develop.roblox.com/v1/universes/" + universeId + "/places?limit=100&sortOrder=Asc" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), { retries: 1, timeout: 15000 });
		out.push(...(data.data || []));
		cursor = data.nextPageCursor;
		if (!cursor) break;
	}
	return out;
}

// Oyun ekleme: universe kimliği, place kimliği ya da oyun bağlantısından oyunu ve place'lerini bulur (anahtar gerekmez;
// gizli oyunda ad açık API'den gelmez, anahtar varsa Open Cloud'dan okunur)
export async function lookupGame(input) {
	const text = String(input || "").trim();
	const m = text.match(/\d{3,20}/);
	if (!m) throw new Error(t("Enter a universe ID, place ID or game link."));
	const number = m[0];
	let universeId = null;
	// Önce place kimliği olarak dene (bağlantılar ve Studio'daki kimlik çoğu zaman place'tir)
	try {
		const r = await rbx("https://apis.roblox.com/universes/v1/places/" + number + "/universe", { retries: 1, timeout: 12000 });
		if (r?.universeId) universeId = r.universeId;
	} catch {}
	if (!universeId) universeId = Number(number);
	let places = [];
	try {
		places = await remotePlaces(universeId);
	} catch {}
	if (!places.length) throw new Error(t("No game found with this ID: {id}. Try the universe ID from Creator Hub or the game's link.", { id: number }));
	let name = null, owner = null, rootPlaceId = null;
	try {
		const g = (await rbx("https://games.roblox.com/v1/games?universeIds=" + universeId, { retries: 1, timeout: 12000 })).data?.[0];
		if (g && g.id) {
			name = g.name;
			rootPlaceId = g.rootPlaceId;
			owner = g.creator?.name ? (g.creator.type === "Group" ? t("{name} (group {id})", { name: g.creator.name, id: g.creator.id }) : g.creator.name) : null;
		}
	} catch {}
	if (!name) {
		try {
			const key = await keyFor("universeRead");
			if (key) {
				const u = await rbx("https://apis.roblox.com/cloud/v2/universes/" + universeId, { key, retries: 1, timeout: 12000 });
				name = u.displayName || null;
				rootPlaceId = Number(String(u.rootPlace || "").split("/").pop()) || null;
				owner = u.group ? t("group {id}", { id: String(u.group).split("/").pop() }) : u.user ? t("user {id}", { id: String(u.user).split("/").pop() }) : null;
			}
		} catch {}
	}
	if (!rootPlaceId) rootPlaceId = places[0].id;
	const existing = loadRegistry().games.find((g) => Number(g.universeId) === Number(universeId));
	return {
		universeId: Number(universeId),
		name: name || places.find((p) => p.id === rootPlaceId)?.name || t("Game {id}", { id: universeId }),
		owner,
		private: !name,
		existingId: existing?.id ?? null,
		places: places.map((p) => ({ placeId: p.id, name: p.name, root: p.id === rootPlaceId })).sort((a, b) => Number(b.root) - Number(a.root)),
	};
}

const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "oyun";

// Arayüzden gelen oyunu doğrular ve kaydeder (id varsa günceller). Arayüzün bilmediği alanlar (accent, placeSources) korunur.
export function saveGame(input) {
	const registry = loadRegistry();
	const old = input.id ? registry.games.find((g) => g.id === input.id) : null;
	if (input.id && !old) throw new Error(t("Game is not registered: {id}", { id: input.id }));
	const universeId = Number(input.universeId);
	if (!Number.isSafeInteger(universeId) || universeId <= 0) throw new Error(t("Invalid universe ID"));
	if (!old && registry.games.some((g) => Number(g.universeId) === universeId)) throw new Error(t("This game is already registered"));
	const name = String(input.name || "").trim();
	if (!name) throw new Error(t("Game name cannot be empty"));
	const places = (input.places || []).map((p) => ({ placeId: Number(p.placeId), name: String(p.name || "").trim() || t("Place {id}", { id: p.placeId }), project: String(p.project || "default.project.json").trim(), root: !!p.root, hidden: !!p.hidden, key: p.key }));
	if (!places.length) throw new Error(t("Select at least one place"));
	if (places.some((p) => !Number.isSafeInteger(p.placeId) || p.placeId <= 0)) throw new Error(t("Invalid place ID"));
	if (!places.some((p) => p.root)) places[0].root = true;
	const used = new Set();
	for (const p of places) {
		let key = p.key || slug(p.name), n = 2;
		while (used.has(key)) key = (p.key || slug(p.name)) + "-" + n++;
		used.add(key);
		p.key = key;
		if (!p.root) delete p.root;
		if (!p.hidden) delete p.hidden;
	}
	const dir = String(input.dir || "").trim();
	if (dir && !fs.existsSync(dir)) throw new Error(t("Project folder not found: {dir}", { dir }));
	let id = old?.id;
	if (!id) {
		id = slug(name);
		for (let n = 2; registry.games.some((g) => g.id === id); n++) id = slug(name) + "-" + n;
	}
	const text = (v) => String(v || "").trim() || undefined;
	const playerKey = text(input.playerKey);
	if (playerKey && !playerKey.includes("{userId}")) throw new Error(t("The player key format must contain {userId}", { userId: "{userId}" }));
	const game = { ...old, id, name, universeId, owner: text(input.owner) ?? old?.owner ?? "", places, dir: dir || undefined, datastore: text(input.datastore), playerKey, salesFeed: text(input.salesFeed), configFile: text(input.configFile) };
	if (game.dir) delete game.folder; // oyuna özel klasör seçildiyse ortak depo yolu kullanılmaz
	for (const k of Object.keys(game)) if (game[k] === undefined) delete game[k];
	registry.games = old ? registry.games.map((g) => (g.id === id ? game : g)) : [...registry.games, game];
	saveRegistry(registry);
	return game;
}

export function removeGame(id) {
	const registry = loadRegistry();
	if (!registry.games.some((g) => g.id === id)) throw new Error(t("Game is not registered: {id}", { id }));
	registry.games = registry.games.filter((g) => g.id !== id);
	saveRegistry(registry);
	return true;
}

// Proje klasöründeki Rojo proje dosyaları
export function projectFiles(dir) {
	try {
		return fs.readdirSync(dir).filter((f) => f.endsWith(".project.json")).sort((a, b) => (a === "default.project.json" ? -1 : b === "default.project.json" ? 1 : a.localeCompare(b)));
	} catch {
		return [];
	}
}

// Oyun listesini paylaşma: dışa aktarılan dosyada bu bilgisayara özel alan (proje klasörü) olmaz. İçe alırken kayıtta
// olan oyunlar (aynı universe) atlanır; dosya biçimi studio.json ile aynıdır ({ games: [...] }).
export function exportGames() {
	return { format: "backlot-games", version: 1, exported: new Date().toISOString(), games: loadRegistry().games.map(({ dir, ...game }) => game) };
}

export function importGames(payload) {
	const list = Array.isArray(payload) ? payload : payload?.games;
	if (!Array.isArray(list)) throw new Error(t("This file is not a Backlot game list"));
	const result = { added: [], skipped: [], failed: [] };
	for (const game of list) {
		const name = String(game?.name || game?.universeId || "?");
		if (loadRegistry().games.some((g) => Number(g.universeId) === Number(game?.universeId))) {
			result.skipped.push(name);
			continue;
		}
		try {
			// id verilmez: kayıtta çakışmayan yenisi üretilir. folder (ortak depo düzeni) korunur, dir alınmaz.
			const saved = saveGame({ ...game, id: undefined, dir: undefined });
			if (game.folder || game.placeSources || game.accent) {
				const registry = loadRegistry();
				registry.games = registry.games.map((g) => (g.id === saved.id ? { ...g, ...(game.folder ? { folder: game.folder } : {}), ...(game.placeSources ? { placeSources: game.placeSources } : {}), ...(game.accent ? { accent: game.accent } : {}) } : g));
				saveRegistry(registry);
			}
			result.added.push(saved.name);
		} catch (e) {
			result.failed.push(name + ": " + e.message);
		}
	}
	return result;
}

// ---- Proje klasörlerini bulma. Kullanıcı tek bir klasör seçer: o klasör bir oyunun deposu da olabilir, birkaç oyunun
// durduğu bir üst klasör de. İçindeki Rojo projeleri (klasörün kendisi + bir alt düzey) kayıtlı oyunlarla eşleştirilir:
// proje dosyasındaki servePlaceIds oyunun place'lerinden birini içeriyorsa, ya da klasör / proje adı oyunun adıyla aynıysa.
function projectCandidates(root) {
	const dirs = [root];
	try {
		for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules") dirs.push(path.join(root, e.name));
	} catch {}
	const out = [];
	for (const dir of dirs) {
		const projects = projectFiles(dir);
		if (!projects.length) continue;
		const placeIds = new Set(), names = new Set([slug(path.basename(dir))]);
		for (const f of projects) {
			try {
				const json = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
				for (const id of json.servePlaceIds || []) placeIds.add(Number(id));
				if (json.name) names.add(slug(json.name));
			} catch {}
		}
		out.push({ dir, projects, placeIds, names });
	}
	return out;
}

function assignDir(game, candidate) {
	const next = { ...game, dir: candidate.dir };
	delete next.folder;
	// Kayıtlı proje dosyası bu klasörde yoksa ilk bulunana çekilir
	next.places = game.places.map((p) => (candidate.projects.includes(p.project) ? p : { ...p, project: candidate.projects[0] }));
	return next;
}

export function linkFolder(root) {
	const candidates = projectCandidates(root);
	if (!candidates.length) throw new Error(t("No Rojo project file (*.project.json) in this folder or its subfolders"));
	const registry = loadRegistry();
	const result = { linked: [], unmatched: [], projects: candidates.length };
	const free = registry.games.filter((g) => !gameDirOrNull(g) || !g.dir);
	registry.games = registry.games.map((game) => {
		if (game.dir && fs.existsSync(game.dir)) return game;
		const places = new Set(game.places.map((p) => Number(p.placeId)));
		const names = new Set([slug(game.name), game.id, game.folder ? slug(game.folder) : ""]);
		let best = null, score = 0;
		for (const c of candidates) {
			const s = ([...c.placeIds].some((id) => places.has(id)) ? 3 : 0) + ([...c.names].some((n) => n && names.has(n)) ? 2 : 0);
			if (s > score) (best = c), (score = s);
		}
		// Tek proje + klasörü olmayan tek oyun: ad tutmasa da o oyundur
		if (!best && candidates.length === 1 && free.length === 1) best = candidates[0];
		if (!best) {
			result.unmatched.push(game.name);
			return game;
		}
		result.linked.push({ name: game.name, dir: best.dir });
		return assignDir(game, best);
	});
	if (result.linked.length) saveRegistry(registry);
	return result;
}

// Tek oyun için klasör seçimi (içinde Rojo proje dosyası olmalı)
export function setGameDir(gameId, dir) {
	// Okunamayan klasör (izin, silinmiş) "proje dosyası yok" gibi görünmesin
	try {
		fs.readdirSync(dir);
	} catch (e) {
		throw new Error(t("Could not read this folder: {dir} ({error})", { dir, error: e.code || e.message }));
	}
	const projects = projectFiles(dir);
	if (!projects.length) throw new Error(t("No Rojo project file (*.project.json) in this folder: {dir}", { dir }));
	const registry = loadRegistry();
	if (!registry.games.some((g) => g.id === gameId)) throw new Error(t("Game is not registered: {id}", { id: gameId }));
	registry.games = registry.games.map((g) => (g.id === gameId ? assignDir(g, { dir, projects }) : g));
	saveRegistry(registry);
	return { dir, projects };
}
