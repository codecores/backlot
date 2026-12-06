// Yerel kalıcılık: düz JSON ve satır satır JSON (NDJSON). Yerel modül (sqlite) yok: Windows'ta derleme istemesin.
import fs from "node:fs";
import { dataPath } from "./paths.mjs";

export function readJson(rel, fallback) {
	try {
		return JSON.parse(fs.readFileSync(dataPath(rel), "utf8"));
	} catch {
		return fallback;
	}
}

export function writeJson(rel, value) {
	const file = dataPath(rel);
	fs.writeFileSync(file + ".tmp", JSON.stringify(value, null, 1));
	fs.renameSync(file + ".tmp", file);
}

export function appendLine(rel, value) {
	fs.appendFileSync(dataPath(rel), JSON.stringify(value) + "\n");
}

export function readLines(rel) {
	try {
		return fs
			.readFileSync(dataPath(rel), "utf8")
			.split("\n")
			.filter(Boolean)
			.map((l) => {
				try {
					return JSON.parse(l);
				} catch {
					return null;
				}
			})
			.filter(Boolean);
	} catch {
		return [];
	}
}

const DEFAULT_SETTINGS = {
	theme: "system", // system | dark | light
	devexRate: 0.0038, // 1 Robux = $ (DevEx)
	pollMinutes: 5, // canlı oyuncu sayısı kaydı
	runCheckBeforeRelease: true,
};

export function getSettings() {
	return { ...DEFAULT_SETTINGS, ...readJson("settings.json", {}) };
}

export function setSettings(patch) {
	const next = { ...getSettings(), ...patch };
	writeJson("settings.json", next);
	return next;
}

// Kim ne yaptı: yayın, fiyat değişikliği, takvim düzenlemesi
export function logActivity(kind, summary, detail) {
	appendLine("history/activity.ndjson", { time: new Date().toISOString(), kind, summary, detail });
}

export function getActivity(limit = 200) {
	return readLines("history/activity.ndjson").reverse().slice(0, limit);
}
