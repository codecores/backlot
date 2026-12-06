// Uygulamaya eklenen kişisel API anahtarları: işletim sisteminin şifrelemesiyle (Windows DPAPI, macOS Anahtar Zinciri)
// kullanıcı klasöründe saklanır. Dosya başka bilgisayarda / başka Windows hesabında açılamaz; exe'nin içinde anahtar yoktur.
import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { t } from "../core/i18n.mjs";

const file = () => path.join(app.getPath("userData"), "keys.json");

function read() {
	try {
		return JSON.parse(fs.readFileSync(file(), "utf8"));
	} catch {
		return [];
	}
}

function save(items) {
	fs.mkdirSync(path.dirname(file()), { recursive: true });
	fs.writeFileSync(file(), JSON.stringify(items, null, 1));
}

export function list(safeStorage) {
	if (!safeStorage.isEncryptionAvailable()) return [];
	const out = [];
	for (const item of read()) {
		try {
			out.push({ name: item.name, value: safeStorage.decryptString(Buffer.from(item.enc, "base64")) });
		} catch {}
	}
	return out;
}

export function add(safeStorage, label, value) {
	if (!safeStorage.isEncryptionAvailable()) throw new Error(t("Encrypted storage is not available on this computer; the key was not saved"));
	const items = read();
	const base = "KISISEL_" + (label.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "ANAHTAR");
	let name = base;
	for (let n = 2; items.some((i) => i.name === name); n++) name = base + "_" + n;
	items.push({ name, enc: safeStorage.encryptString(value).toString("base64"), added: new Date().toISOString() });
	save(items);
	return name;
}

export function remove(name) {
	save(read().filter((i) => i.name !== name));
}
