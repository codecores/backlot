// Oyun listesi dışa / içe aktarım (çekirdek, geçici veri klasörü).   node scripts/transfer-test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const a = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-transfer-"));
process.env.BACKLOT_DATA = a;
const { saveGame, exportGames, importGames, loadRegistry, saveRegistry } = await import("../core/registry.mjs");
saveRegistry({ games: [] });
saveGame({ name: "Game One", universeId: 111111, owner: "Studio", dir: a, datastore: "Saves", salesFeed: "Feed", places: [{ placeId: 1000001, name: "Lobby", project: "default.project.json", root: true }, { placeId: 1000002, name: "Map 2", project: "map.project.json" }] });
saveGame({ name: "Game Two", universeId: 222222, places: [{ placeId: 2000001, name: "Main", project: "default.project.json" }] });
const out = exportGames();
const checks = [];
const ok = (name, pass) => checks.push((pass ? "OK   " : "HATA ") + name);
ok("iki oyun dışa aktarıldı", out.games.length === 2);
ok("proje klasörü dosyada yok", out.games.every((g) => !("dir" in g)));
ok("alanlar korundu", out.games[0].datastore === "Saves" && out.games[0].salesFeed === "Feed" && out.games[0].places[1].project === "map.project.json");
saveRegistry({ games: [loadRegistry().games[1]] }); // yalnız ikinci oyun kalsın
const r = importGames(JSON.parse(JSON.stringify(out)));
ok("eksik oyun eklendi, var olan atlandı", r.added.join() === "Game One" && r.skipped.join() === "Game Two" && r.failed.length === 0);
const g = loadRegistry().games.find((x) => x.universeId === 111111);
ok("içe alınan oyun tam", g && g.places.length === 2 && g.places.some((p) => p.root) && g.datastore === "Saves" && !g.dir);
let threw = false;
try { importGames({ nope: 1 }); } catch { threw = true; }
ok("geçersiz dosya reddedildi", threw);
ok("studio.json biçimi (folder alanı) içe alınıyor", (() => { saveRegistry({ games: [] }); const x = importGames({ games: [{ id: "x", name: "Legacy", folder: "legacy", universeId: 333333, places: [{ key: "a", placeId: 3000001, name: "A", project: "default.project.json", root: true }] }] }); return x.added.length === 1 && loadRegistry().games[0].folder === "legacy"; })());
console.log(checks.join("\n"));
fs.rmSync(a, { recursive: true, force: true });
process.exit(checks.some((c) => c.startsWith("HATA")) ? 1 : 0);
