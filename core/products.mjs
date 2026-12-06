// Game pass ve developer product'lar: Roblox'taki canlı liste + depodaki ürün dosyalarıyla (tools/store-products*.json)
// eşleştirme. Düzenleme (ad, açıklama, fiyat, satışta mı) Open Cloud ile; her değişiklik etkinlik kaydına yazılır.
import fs from "node:fs";
import path from "node:path";
import { rbx, rbxAll } from "./http.mjs";
import { requireKey } from "./keys.mjs";
import { getGame, gameDir } from "./registry.mjs";
import { logActivity } from "./store.mjs";
import { t } from "./i18n.mjs";

const API = "https://apis.roblox.com";

// Depodaki ürün dosyaları: kimlik -> { key, file, spec }
function localSpecs(game) {
	const map = { passes: {}, products: {} };
	let files = [], dir = "";
	try {
		dir = path.join(gameDir(game), "tools"); // depo seçilmemişse eşleştirme yapılmaz
		files = fs.readdirSync(dir).filter((f) => /^store-products.*\.ids\.json$/.test(f));
	} catch {
		return map;
	}
	for (const idsFile of files) {
		try {
			const ids = JSON.parse(fs.readFileSync(path.join(dir, idsFile), "utf8"));
			const specFile = idsFile.replace(/\.ids\.json$/, ".json");
			let spec = {};
			try {
				spec = JSON.parse(fs.readFileSync(path.join(dir, specFile), "utf8"));
			} catch {}
			for (const kind of ["passes", "products"]) {
				for (const [key, id] of Object.entries(ids[kind] || {})) map[kind][id] = { key, file: specFile, spec: spec[kind]?.[key] ?? null };
			}
		} catch {}
	}
	return map;
}

export async function list(gameId) {
	const game = getGame(gameId);
	const [passKey, productKey] = await Promise.all([requireKey("passRead"), requireKey("productRead")]);
	const u = game.universeId;
	const [passes, products] = await Promise.all([
		rbxAll(API + "/game-passes/v1/universes/" + u + "/game-passes/creator?pageSize=50", "gamePasses", { key: passKey }),
		rbxAll(API + "/developer-products/v2/universes/" + u + "/developer-products/creator?pageSize=50", "developerProducts", { key: productKey }),
	]);
	const local = localSpecs(game);
	const norm = (kind, item, id, icon) => {
		const spec = local[kind][id];
		const price = item.priceInformation?.defaultPriceInRobux ?? null;
		return {
			kind,
			id,
			name: item.name,
			description: item.description ?? "",
			price,
			forSale: item.isForSale !== false,
			iconAssetId: icon ?? null,
			created: item.createdTimestamp ?? null,
			updated: item.updatedTimestamp ?? null,
			localKey: spec?.key ?? null,
			localFile: spec?.file ?? null,
			localPrice: spec?.spec?.price ?? null,
			localName: spec?.spec?.name ?? null,
			drift: spec?.spec ? (spec.spec.price !== price || spec.spec.name !== item.name) : false,
		};
	};
	return {
		passes: passes.map((p) => norm("passes", p, p.gamePassId, p.iconAssetId)).sort((a, b) => (b.price ?? 0) - (a.price ?? 0)),
		products: products.map((p) => norm("products", p, p.productId, p.iconImageAssetId)).sort((a, b) => (b.price ?? 0) - (a.price ?? 0)),
	};
}

export async function icons(assetIds) {
	const ids = [...new Set(assetIds.filter(Boolean))];
	const out = {};
	for (let i = 0; i < ids.length; i += 50) {
		try {
			const data = await rbx("https://thumbnails.roblox.com/v1/assets?assetIds=" + ids.slice(i, i + 50).join(",") + "&size=150x150&format=Png", { retries: 1, timeout: 15000 });
			for (const d of data.data || []) out[d.targetId] = d.imageUrl;
		} catch {}
	}
	return out;
}

// patch: { name?, description?, price?, forSale? }. Verilmeyen alan mevcut değerle gönderilir (API hepsini ister).
export async function update(gameId, kind, id, current, patch) {
	const game = getGame(gameId);
	const key = await requireKey(kind === "passes" ? "passWrite" : "productWrite");
	const next = { ...current, ...patch };
	if (!next.name || !String(next.name).trim()) throw new Error(t("Name cannot be empty"));
	if (!Number.isInteger(next.price) || next.price < 1 || next.price > 1000000) throw new Error(t("Price must be a whole number between 1 and 1,000,000 R$"));
	const form = new FormData();
	form.append("name", next.name);
	form.append("description", next.description ?? "");
	form.append("price", String(next.price));
	form.append("isForSale", next.forSale ? "true" : "false");
	const url = kind === "passes" ? "/game-passes/v1/universes/" + game.universeId + "/game-passes/" + id : "/developer-products/v2/universes/" + game.universeId + "/developer-products/" + id;
	await rbx(API + url, { key, method: "PATCH", body: form, retries: 1 });
	const changes = Object.keys(patch).filter((k) => patch[k] !== current[k]).map((k) => k + ": " + JSON.stringify(current[k]) + " → " + JSON.stringify(patch[k]));
	logActivity("product", t("{game} · {product} updated ({changes})", { game: game.name, product: current.name, changes: changes.join(", ") }), { kind, id, before: current, after: next });
	return next;
}
