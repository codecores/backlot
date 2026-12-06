// Çeviri denetimi: (1) parçalar arasında aynı İngilizce anahtara farklı çeviri var mı, (2) kodda kullanılan her anahtarın
// çevirisi var mı, (3) çeviride kullanılmayan anahtar var mı, (4) yer tutucular iki dilde aynı mı.
//   node scripts/i18n-check.mjs
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
let failed = false;
const report = (title, list) => { if (list.length) { failed = true; console.log("\n" + title + " (" + list.length + ")\n  " + list.slice(0, 60).join("\n  ")); } };

async function side(name, fragmentFiles, sourceFiles) {
	const table = new Map(), conflicts = [];
	for (const f of fragmentFiles) {
		const mod = (await import(pathToFileURL(f).href)).default;
		for (const [k, v] of Object.entries(mod)) {
			if (table.has(k) && table.get(k).v !== v) conflicts.push(JSON.stringify(k) + ": " + JSON.stringify(table.get(k).v) + " (" + table.get(k).f + ") != " + JSON.stringify(v) + " (" + path.basename(f) + ")");
			table.set(k, { v, f: path.basename(f) });
		}
	}
	const used = new Map();
	const call = /\bt[nx]?\(\s*(?:[A-Za-z_.$\[\]]+\s*,\s*)?("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(?:\s*,\s*("(?:[^"\\]|\\.)*"))?/g;
	for (const f of sourceFiles) {
		const text = fs.readFileSync(f, "utf8");
		for (const m of text.matchAll(call)) {
			const isTn = text.slice(m.index, m.index + 3) === "tn(";
			const key = new Function("return " + (isTn && m[2] ? m[2] : m[1]))();
			used.set(key, path.relative(root, f));
		}
	}
	const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
	report(name + ": aynı anahtara farklı çeviri", conflicts);
	report(name + ": yer tutucu uyuşmuyor", [...table].filter(([k, x]) => ph(k) !== ph(x.v)).map(([k, x]) => JSON.stringify(k) + " -> " + JSON.stringify(x.v)));
	console.log(name + ": " + table.size + " çeviri, kodda " + used.size + " düz metin anahtarı");
	return { table, used };
}

const ui = await side("arayüz", walk(path.join(root, "src", "lang", "tr")), walk(path.join(root, "src")).filter((f) => /\.(jsx|js)$/.test(f) && !f.includes(path.join("src", "lang")) && !f.endsWith("i18n.js")));
const core = await side("çekirdek", walk(path.join(root, "core", "lang")), [...walk(path.join(root, "core")).filter((f) => f.endsWith(".mjs") && !f.includes(path.join("core", "lang")) && !f.endsWith("i18n.mjs")), ...walk(path.join(root, "electron")).filter((f) => f.endsWith(".mjs")), path.join(root, "engine", "rbxl-inspect.mjs")]);
// Kodda geçen ama çevirisi olmayan düz metin anahtarları (değişkenle çağrılanlar burada görünmez)
const same = new Set(["Place", "Place ID", "DataStore", "Robux", "UTC", "FPS", "DAU", "D1", "D7"]);
report("arayüz: çevirisi olmayan anahtar", [...ui.used].filter(([k]) => !ui.table.has(k) && !same.has(k)).map(([k, f]) => JSON.stringify(k) + "  " + f));
report("çekirdek: çevirisi olmayan anahtar", [...core.used].filter(([k]) => !core.table.has(k) && !same.has(k)).map(([k, f]) => JSON.stringify(k) + "  " + f));
console.log(failed ? "\nSORUN VAR" : "\ntemiz");
process.exit(failed ? 1 : 0);
