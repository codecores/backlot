// Roblox uçlarına istek: 429'da bekleyip yeniden dener, zaman aşımı vardır. Anahtar asla log'a yazılmaz.
import { t } from "./i18n.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class RbxError extends Error {
	constructor(status, message, url) {
		super(message);
		this.status = status;
		this.url = url;
	}
}

export function explain(status, text) {
	let detail = "";
	try {
		const j = JSON.parse(text);
		detail = j.message || j.error?.message || j.errors?.[0]?.message || "";
	} catch {
		detail = (text || "").slice(0, 160);
	}
	if (status === 401) return detail ? t("API key is invalid or expired ({detail})", { detail }) : t("API key is invalid or expired");
	if (status === 403) return detail ? t("The API key lacks permission for this action ({detail})", { detail }) : t("The API key lacks permission for this action");
	if (status === 404) return detail ? t("Not found ({detail})", { detail }) : t("Not found");
	if (status === 429) return t("Roblox rate limit reached, try again shortly");
	return "Roblox " + status + (detail ? ": " + detail : "");
}

export async function rbx(url, { key, method = "GET", json, body, headers = {}, retries = 4, timeout = 60000, raw = false } = {}) {
	const init = {
		method,
		headers: { ...(key ? { "x-api-key": key } : {}), ...(json !== undefined ? { "content-type": "application/json" } : {}), ...headers },
		body: json !== undefined ? JSON.stringify(json) : body,
	};
	let last;
	for (let attempt = 0; attempt <= retries; attempt++) {
		let response;
		try {
			response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
		} catch (e) {
			last = new RbxError(0, t("Network error: {error}", { error: e.cause?.code || e.message }), url);
			await sleep(800 * (attempt + 1));
			continue;
		}
		if (response.status === 429 || response.status >= 502) {
			const wait = Number(response.headers.get("retry-after")) * 1000 || 1500 * (attempt + 1);
			last = new RbxError(response.status, explain(response.status, ""), url);
			await sleep(Math.min(wait, 15000));
			continue;
		}
		if (raw) {
			if (!response.ok) throw new RbxError(response.status, explain(response.status, await response.text()), url);
			return Buffer.from(await response.arrayBuffer());
		}
		const text = await response.text();
		if (!response.ok) throw new RbxError(response.status, explain(response.status, text), url);
		try {
			return text ? JSON.parse(text) : {};
		} catch {
			return { text };
		}
	}
	throw last;
}

// Sayfalı liste (nextPageToken / nextPageCursor)
export async function rbxAll(url, field, options = {}, max = 20) {
	const items = [];
	let token = "";
	for (let page = 0; page < max; page++) {
		const sep = url.includes("?") ? "&" : "?";
		const data = await rbx(url + (token ? sep + (options.cursor ? "cursor=" : "pageToken=") + encodeURIComponent(token) : ""), options);
		items.push(...(data[field] ?? []));
		token = data.nextPageToken ?? data.nextPageCursor ?? "";
		if (!token) break;
	}
	return items;
}

export async function pool(items, limit, fn) {
	const results = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const i = next++;
				try {
					results[i] = { ok: true, value: await fn(items[i], i) };
				} catch (e) {
					results[i] = { ok: false, error: e.message, status: e.status };
				}
			}
		}),
	);
	return results;
}
