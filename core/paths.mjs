// Uygulamanın yolları. İki çalışma biçimi:
//  - kaynaktan (geliştirme): ortak depo = proje klasörünün bir üstü (varsa), veri = <proje>/data
//  - kurulu exe: depo Ayarlar'dan seçilir (yayın yapacak kişide), veri = kullanıcı klasörü (BACKLOT_DATA, main.mjs verir)
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { t } from "./i18n.mjs";

export const APP_DIR = path.resolve(import.meta.dirname, "..");
export const PACKAGED = /app\.asar/.test(APP_DIR);
export const DATA = process.env.BACKLOT_DATA || path.join(APP_DIR, "data");
// Lune dışarıdan çalışır, asar arşivinin içini okuyamaz: engine/ arşiv dışına açılır (asarUnpack)
export const ENGINE = path.join(APP_DIR.replace("app.asar", "app.asar.unpacked"), "engine");
export const TOOL_BIN = path.join(os.homedir(), ".rokit", "bin");

let chosen = null;
export function setRepo(dir) {
	chosen = dir || null;
}

// Depo klasörü ya da null (seçilmemiş)
export function repoPath() {
	// Kaynaktan çalışırken üst klasör ancak bir oyun deposuysa (tokens.txt ya da rokit.toml var) ortak depo sayılır
	const parent = path.resolve(APP_DIR, "..");
	const dir = process.env.BACKLOT_REPO || chosen || (!PACKAGED && ["tokens.txt", "rokit.toml"].some((f) => fs.existsSync(path.join(parent, f))) ? parent : null);
	return dir && fs.existsSync(dir) ? dir : null;
}

// Depo gerektiren işler (yayın, takvim, git): yoksa NO_REPO hatası
export function repo() {
	const dir = repoPath();
	if (!dir) {
		const error = new Error(t("This feature needs the shared repository. Select its folder in Settings."));
		error.code = "NO_REPO";
		throw error;
	}
	return dir;
}

export function dataPath(...parts) {
	const file = path.join(DATA, ...parts);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	return file;
}

// rojo / lune / git çalıştırırken PATH'e rokit eklenir
export function toolEnv() {
	return { ...process.env, PATH: TOOL_BIN + path.delimiter + (process.env.PATH || process.env.Path || "") };
}
