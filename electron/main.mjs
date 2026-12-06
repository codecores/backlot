// Önyükleme: kurulu uygulamada veri klasörü kullanıcı klasörüdür (uygulama dosyaları salt okunur). Çekirdek modüller
// yolu içe aktarılırken okuduğu için ortam değişkeni ONLARDAN ÖNCE verilir, sonra asıl uygulama yüklenir.
import { app } from "electron";
import path from "node:path";

if (app.isPackaged && !process.env.BACKLOT_DATA) process.env.BACKLOT_DATA = path.join(app.getPath("userData"), "data");
await import("./app.mjs");
