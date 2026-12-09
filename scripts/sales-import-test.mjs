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
// Döküm kapsadığı aralıkta tek doğru kaynaktır: aynı aralıktaki canlı kayıt sayılmaz, sonrasındaki sayılır
saveRegistry({ games: [{ id: "demo", name: "Demo Game", universeId: 4242, salesFeed: "Feed", places: [{ key: "main", placeId: 5001, name: "Main", project: "default.project.json", root: true }] }] });
const liveRow = (id, time, type = "Developer Product") => JSON.stringify({ id: "live:" + id, buyer: "9002", time, location: "Game", locationId: "5001", universeId: 4242, universe: "Demo Game", assetId: "999", asset: "Speed Boost, 10 min", type, status: "Canlı", revenue: 7, price: 9, paid: 9, live: true });
fs.writeFileSync(path.join(process.env.BACKLOT_DATA, "sales", "live-demo.ndjson"), [liveRow("a", day(1, 2)), liveRow("ad", day(1, 2), "Reklam ödülü"), liveRow("b", day(0, 0))].join("\n") + "\n");
const s2 = summary({ days: 30 });
ok("döküm aralığındaki canlı kayıt sayılmadı, sonraki sayıldı", s2.totals.units === 4 && s2.totals.revenue === 125 && s2.adRewards === 1);
// Düzeltilmiş döküm yeniden içe alınır: aynı satışın yeni değeri geçerli olur
const fixed = path.join(base, "fixed", "SalesV2_fix.csv");
fs.mkdirSync(path.dirname(fixed));
fs.writeFileSync(fixed, csv.replace(',"Speed Boost, 10 min",Developer Product,Completed,7,9', ',"Speed Boost, 10 min",Developer Product,Completed,11,15'));
const r2 = importFile(fixed);
ok("düzeltilmiş döküm öncekinin yerine geçti", r2.fresh === 0 && summary({ days: 30 }).totals.revenue === 129);
// Noktalı virgülle ayrılmış kopya da okunur
const semi = path.join(base, "SalesV2_semi.csv");
fs.writeFileSync(semi, rows.map((r) => r.map((c) => (/[";]/.test(c) ? '"' + c + '"' : c)).join(";")).join("\r\n") + "\r\n");
ok("noktalı virgüllü dosya okundu", importFile(semi).rows === 3);
// Yeni döküm biçimi (transaction_id, issued_time, amount_robux...): aynı satışlar başka kimlik ve birkaç saniye kayık
// saatle gelir; eski dökümün yerine geçer, çift sayılmaz. Oyun, tür ve fiyat ada göre tamamlanır.
const shift = (iso, ms) => new Date(new Date(iso).getTime() + ms).toISOString().replace("Z", "0000Z");
const neu = [
	["transaction_id", "issued_time", "amount_robux", "virtual_type", "status", "counterparty_type", "counterparty_id", "counterparty_name", "product_name", "experience_name"],
	["vt_4", shift(day(0, 1), 0), "25", "ItemSale", "Pending", "User", "9003", "c", "Brand New Thing", "Demo Game"],
	["vt_0", shift(day(1, 3), 0), "0", "ItemSale", "Cleared", "User", "9004", "d", "Free Hat", "Demo Game"],
	["vt_1", shift(day(1, 1), -3200), "104", "ItemSale", "Cleared", "User", "9001", "a", "Double Coins", "Demo Game"],
	["vt_2", shift(day(1, 2), -2900), "7", "ItemSale", "Cleared", "User", "9002", "b", "Speed Boost, 10 min", "Demo Game"],
	["vt_3", shift(day(2, 3), -3100), "7", "ItemSale", "Cleared", "User", "9001", "a", "Speed Boost, 10 min", "Demo Game"],
];
const exp = path.join(base, "export.csv");
fs.writeFileSync(exp, neu.map((r) => r.map((c) => (/[",]/.test(c) ? '"' + c + '"' : c)).join(",")).join("\n") + "\n");
const r3 = importFile(exp);
const s3 = summary({ days: 30 });
ok("yeni biçim okundu, 0 Robux'luk satır atlandı", r3.rows === 4 && /^Sales_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/.test(r3.file));
ok("yeni biçim eskinin yerine geçti, çift sayılmadı", r3.fresh === 1 && s3.totals.units === 4 && s3.totals.revenue === 143);
ok("oyun, tür ve fiyat ada göre tamamlandı", s3.byUniverse.length === 1 && s3.byUniverse[0].key === "4242" && s3.byAsset.find((a) => a.name === "Double Coins")?.type === "Game Pass" && s3.byAsset.find((a) => a.name === "Double Coins")?.price === 149 && s3.byAsset.find((a) => a.name === "Brand New Thing")?.type === "Unknown");
let threw = false;
const bad = path.join(base, "other.csv");
fs.writeFileSync(bad, "a,b,c\n1,2,3\n");
try { importFile(bad); } catch { threw = true; }
ok("başka biçimdeki dosya reddedildi", threw);
console.log(checks.join("\n"));
fs.rmSync(base, { recursive: true, force: true });
process.exit(checks.some((c) => c.startsWith("HATA")) ? 1 : 0);
