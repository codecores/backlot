// Oyuncu desteği: kullanıcıyı bul, kayıtlı verisini SALT OKU. DataStore adı ve anahtar biçimi oyun başına ayarlanır
// (varsayılan: PlayerData / player_{userId}); değer hangi kütüphaneyle yazılmış olursa olsun olduğu gibi gösterilir.
import { rbx } from "./http.mjs";
import { t } from "./i18n.mjs";
import { requireKey } from "./keys.mjs";
import { getGame } from "./registry.mjs";

export async function findUser(queryText) {
	const q = String(queryText).trim();
	if (!q) throw new Error(t("Enter a username or user ID"));
	let user;
	if (/^\d+$/.test(q)) {
		user = await rbx("https://users.roblox.com/v1/users/" + q, { retries: 1 });
	} else {
		const found = await rbx("https://users.roblox.com/v1/usernames/users", { method: "POST", json: { usernames: [q], excludeBannedUsers: false }, retries: 1 });
		if (!found.data?.length) throw new Error(t("User not found: {query}", { query: q }));
		user = await rbx("https://users.roblox.com/v1/users/" + found.data[0].id, { retries: 1 });
	}
	let avatar = null;
	try {
		const t = await rbx("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=" + user.id + "&size=150x150&format=Png", { retries: 1 });
		avatar = t.data?.[0]?.imageUrl ?? null;
	} catch {}
	return { id: user.id, name: user.name, displayName: user.displayName, created: user.created, banned: !!user.isBanned, avatar };
}

export async function stores(gameId) {
	const game = getGame(gameId);
	const key = await requireKey("datastoreList");
	const data = await rbx("https://apis.roblox.com/cloud/v2/universes/" + game.universeId + "/data-stores?maxPageSize=100", { key });
	return (data.dataStores || []).map((d) => ({ id: d.id, created: d.createTime, state: d.state }));
}

export async function profile(gameId, userId, store) {
	const game = getGame(gameId);
	const key = await requireKey("datastoreRead");
	const name = store || game.datastore || "PlayerData";
	const entryKey = (game.playerKey || "player_{userId}").replaceAll("{userId}", String(userId));
	const entry = await rbx("https://apis.roblox.com/cloud/v2/universes/" + game.universeId + "/data-stores/" + encodeURIComponent(name) + "/entries/" + encodeURIComponent(entryKey), { key, retries: 1 });
	return { store: name, key: entryKey, revision: entry.revisionId ?? null, updated: entry.revisionCreateTime ?? null, created: entry.createTime ?? null, value: entry.value };
}
