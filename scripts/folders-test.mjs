// Proje klasörü eşleme (çekirdek, geçici klasörler).   node scripts/folders-test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-folders-"));
process.env.BACKLOT_DATA = path.join(base, "data");
process.env.BACKLOT_REPO = path.join(base, "none");
const { saveGame, saveRegistry, loadRegistry, linkFolder, setGameDir } = await import("../core/registry.mjs");
const mk = (dir, files) => { fs.mkdirSync(dir, { recursive: true }); for (const [f, json] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), JSON.stringify(json)); };
const checks = [];
const ok = (name, pass) => checks.push((pass ? "OK   " : "HATA ") + name);
const game = (name, universeId, placeId) => saveGame({ name, universeId, places: [{ placeId, name: "Main", project: "default.project.json" }] });

// 1) birkaç oyunun durduğu üst klasör: ada göre + servePlaceIds'e göre
const mono = path.join(base, "mono");
mk(path.join(mono, "sky-race"), { "default.project.json": { name: "sky-race", tree: {} } });
mk(path.join(mono, "weird-folder-name"), { "game.project.json": { name: "x", servePlaceIds: [2000001], tree: {} } });
mk(path.join(mono, "docs"), {});
saveRegistry({ games: [] });
game("Sky Race", 111, 1000001);
game("Pet Arena", 222, 2000001);
game("No Source", 333, 3000001);
const r1 = linkFolder(mono);
const g = () => Object.fromEntries(loadRegistry().games.map((x) => [x.name, x]));
ok("ada göre eşleşti", g()["Sky Race"].dir === path.join(mono, "sky-race"));
ok("servePlaceIds ile eşleşti, proje dosyası düzeltildi", g()["Pet Arena"].dir === path.join(mono, "weird-folder-name") && g()["Pet Arena"].places[0].project === "game.project.json");
ok("eşleşmeyen oyun bildirildi", r1.linked.length === 2 && r1.unmatched.join() === "No Source" && !g()["No Source"].dir);

// 2) tek oyunun kendi deposu seçilirse (adı tutmasa da)
const single = path.join(base, "my-repo");
mk(single, { "default.project.json": { name: "whatever", tree: {} } });
saveRegistry({ games: [] });
game("Totally Different", 444, 4000001);
const r2 = linkFolder(single);
ok("tek proje + tek oyun bağlandı", r2.linked.length === 1 && g()["Totally Different"].dir === single);

// 3) oyun başına seçim ve hata durumları
saveRegistry({ games: [] });
const g3 = game("Third", 555, 5000001);
let threw = false;
try { setGameDir(g3.id, path.join(mono, "docs")); } catch { threw = true; }
ok("proje dosyası olmayan klasör reddedildi", threw);
ok("oyun başına klasör seçildi", setGameDir(g3.id, single).projects.join() === "default.project.json" && g()["Third"].dir === single);
threw = false;
try { linkFolder(path.join(mono, "docs")); } catch { threw = true; }
ok("içinde proje olmayan klasör reddedildi", threw);
console.log(checks.join("\n"));
fs.rmSync(base, { recursive: true, force: true });
process.exit(checks.some((c) => c.startsWith("HATA")) ? 1 : 0);
