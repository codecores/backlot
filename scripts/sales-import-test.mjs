// Roblox satış dökümünün (Creator Hub > Finances > Transactions, indir düğmesi; SalesV2 CSV) içe alınması.
// Uydurma bir dökümle, geçici veri klasöründe.   node scripts/sales-import-test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "backlot-sales-"));
process.env.BACKLOT_DATA = path.join(base, "data");
process.env.BACKLOT_REPO = path.join(base, "none");
const { saveRegistry } = await import("../core/registry.mjs");
const { importFile, summary } = await import("../core/sales.mjs");
saveRegistry({ games: [{ id: "demo", name: "Demo Game", universeId: 4242, places: [{ key: "main", placeId: 5001, name: "Main", project: "default.project.json", root: true }] }] });
const now = Date.now();
const day = (n, h) => new Date(now - n * 864e5 + h * 3600e3).toISOString().replace(/\.\d+Z$/, "Z");
const rows = [
	["Id", "Buyer User Id", "Date and Time", "Location", "Location Id", "Universe Id", "Universe", "Asset Id", "Asset Name", "Asset Type", "Status", "Revenue", "Price"],
	["s1", "9001", day(1, 1), "Game", "5001", "4242", "Demo Game", "701", "Double Coins", "Game Pass", "Completed", "104", "149"],
	["s2", "9002", day(1, 2), "Game", "5001", "4242", "Demo Game", "801", "Speed Boost, 10 min", "Developer Product", "Completed", "7", "9"],
	["s3", "9001", day(2, 3), "Game", "5001", "4242", "Demo Game", "801", "Speed Boost, 10 min", "Developer Product", "Pending", "7", "9"],
];
const csv = "\uFEFF" + rows.map((r) => r.map((c) => (/[",]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(",")).join("\r\n") + "\r\n";
const file = path.join(base, "SalesV2_demo.csv");
fs.writeFileSync(file, csv);
const checks = [];
const ok = (name, pass) => checks.push((pass ? "OK   " : "HATA ") + name);
const r = importFile(file);
ok("3 satış içe alındı", r.rows === 3);
importFile(file); // aynı dosya ikinci kez: çift sayılmamalı
const s = summary({ days: 30 });
ok("toplam gelir ve satış sayısı", !s.empty && s.totals.revenue === 118 && s.totals.units === 3);
ok("alıcı sayısı ve tekrar alım", s.totals.buyers === 2);
ok("ürün tablosu (virgüllü ad dahil)", s.byAsset.some((a) => a.name === "Speed Boost, 10 min" && a.units === 2) && s.byAsset.some((a) => a.name === "Double Coins" && a.units === 1));
ok("tür kırılımı", s.byType.length === 2);
let threw = false;
const bad = path.join(base, "other.csv");
fs.writeFileSync(bad, "a,b,c\n1,2,3\n");
try { importFile(bad); } catch { threw = true; }
ok("başka biçimdeki dosya reddedildi", threw);
console.log(checks.join("\n"));
fs.rmSync(base, { recursive: true, force: true });
process.exit(checks.some((c) => c.startsWith("HATA")) ? 1 : 0);
