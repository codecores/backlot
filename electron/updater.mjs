// Otomatik güncelleme: GitHub Releases'teki son sürüme bakar (depo herkese açık, anahtar gerekmez).
//  - Windows (kurulu uygulama): arka planda indirir, kullanıcı "Yeniden başlat" deyince ya da uygulama kapanırken kurar.
//    Kurulum dosyası imzasızdır; bütünlük latest.yml'deki sha512 ile doğrulanır.
//  - macOS: Squirrel imza istediği için kullanılamaz. Uygulama disk görüntüsünü kendisi indirir (uygulamanın indirdiği
//    dosyaya karantina işareti konmaz, Gatekeeper yeniden sormaz), kullanıcı "Yeniden başlat" deyince küçük bir kabuk
//    betiği uygulama kapanınca paketi yerinde değiştirir ve yeniden açar. Paket yazılamıyorsa (disk görüntüsünden ya da
//    taşınmış geçici konumdan çalışıyorsa) yalnız haber verir ve indirme sayfasını açtırır ("available").
//  - Linux: yalnız haber verir.
//  - Kaynaktan çalışırken: "unsupported".
import updaterPkg from "electron-updater";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const { autoUpdater } = updaterPkg;
const SIX_HOURS = 6 * 3600 * 1000;
const LATEST = "https://api.github.com/repos/codecores/backlot/releases/latest";
const newer = (a, b) => {
	const x = String(a).replace(/^v/, "").split(".").map(Number), y = String(b).replace(/^v/, "").split(".").map(Number);
	for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
	return false;
};

export function initUpdater({ app, send }) {
	const auto = app.isPackaged && process.platform === "win32";
	const manual = app.isPackaged && !auto;
	// Sınama için: BACKLOT_FAKE_VERSION kurulu sürümü eski gösterir (güncelleme akışı aynı sürümle baştan sona denenir)
	const current = process.env.BACKLOT_FAKE_VERSION || app.getVersion();
	// macOS'ta paket (.app) yerinde değiştirilebiliyor mu
	const bundle = process.platform === "darwin" ? path.resolve(process.execPath, "..", "..", "..") : null;
	const canSelfUpdate = (() => {
		if (!manual || !bundle || !bundle.endsWith(".app") || bundle.includes("/AppTranslocation/") || bundle.startsWith("/Volumes/")) return false;
		try {
			fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
			fs.accessSync(bundle, fs.constants.W_OK);
			return true;
		} catch {
			return false;
		}
	})();
	let downloaded = null; // macOS: indirilen disk görüntüsünün yolu
	const state = { status: app.isPackaged ? "idle" : "unsupported", manual: manual && !canSelfUpdate, current, version: null, percent: 0, error: null, checkedAt: null, notes: null, url: null };
	const set = (patch) => {
		Object.assign(state, patch);
		// Sınamada durum geçişleri kayda yazılır (yüzde ilerlemesi hariç)
		if (process.env.BACKLOT_UPDATE_LOG && patch.status) {
			try {
				fs.appendFileSync(process.env.BACKLOT_UPDATE_LOG, "state: " + state.status + (state.version ? " " + state.version : "") + (state.error ? " | " + state.error : "") + "\n");
			} catch {}
		}
		send({ type: "update", state: { ...state } });
	};
	if (auto) {
		autoUpdater.autoDownload = true;
		autoUpdater.autoInstallOnAppQuit = true;
		autoUpdater.on("checking-for-update", () => set({ status: "checking", error: null }));
		autoUpdater.on("update-available", (info) => set({ status: "downloading", version: info.version, percent: 0, notes: typeof info.releaseNotes === "string" ? info.releaseNotes : null, checkedAt: new Date().toISOString() }));
		autoUpdater.on("update-not-available", () => set({ status: "none", version: null, checkedAt: new Date().toISOString() }));
		autoUpdater.on("download-progress", (p) => set({ status: "downloading", percent: Math.round(p.percent) }));
		autoUpdater.on("update-downloaded", (info) => set({ status: "ready", version: info.version, percent: 100 }));
		autoUpdater.on("error", (e) => set({ status: "error", error: String(e?.message || e).split("\n")[0].slice(0, 300), checkedAt: new Date().toISOString() }));
	}
	const checkManual = async () => {
		set({ status: "checking", error: null });
		try {
			// BACKLOT_GITHUB_TOKEN yalnız otomatik sınama için (paylaşılan adreslerde anonim istek sınırı çabuk dolar)
			const r = await fetch(LATEST, { headers: { accept: "application/vnd.github+json", "user-agent": "backlot", ...(process.env.BACKLOT_GITHUB_TOKEN ? { authorization: "Bearer " + process.env.BACKLOT_GITHUB_TOKEN } : {}) }, signal: AbortSignal.timeout(15000) });
			if (!r.ok) throw new Error("GitHub " + r.status);
			const release = await r.json();
			const version = String(release.tag_name || "").replace(/^v/, "");
			if (!newer(version, state.current)) return set({ status: "none", version: null, checkedAt: new Date().toISOString() });
			// Apple silicon'da Rosetta ile çalışan Intel kurulumu arm64 sürümüne geçer: Intel süreçten başlatılan git
			// (xcrun) Komut Satırı Araçları'nın arm64 kitaplığını yükleyemiyor, yayın ekranı açılmıyordu
			const asset = canSelfUpdate ? (release.assets || []).find((a) => a.name.endsWith("-mac-" + (process.arch === "arm64" || app.runningUnderARM64Translation ? "arm64" : "x64") + ".dmg")) : null;
			if (!asset) return set({ status: "available", version, url: release.html_url, checkedAt: new Date().toISOString() });
			// macOS: disk görüntüsünü indir (ilerleme ile), boyutu sürümdeki kayıtla karşılaştır
			set({ status: "downloading", version, percent: 0, url: release.html_url, checkedAt: new Date().toISOString() });
			const file = path.join(os.tmpdir(), "backlot-update-" + version + ".dmg");
			const res = await fetch(asset.browser_download_url, { headers: { "user-agent": "backlot" }, signal: AbortSignal.timeout(15 * 60000) });
			if (!res.ok || !res.body) throw new Error("GitHub " + res.status);
			const out = fs.createWriteStream(file);
			let got = 0, shown = -1;
			for await (const chunk of res.body) {
				if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
				got += chunk.length;
				const percent = Math.floor((got / asset.size) * 100);
				if (percent >= shown + 5) set({ percent: (shown = percent) });
			}
			await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
			if (got !== asset.size) throw new Error("download incomplete (" + got + " / " + asset.size + " bytes)");
			downloaded = file;
			set({ status: "ready", percent: 100 });
		} catch (e) {
			set({ status: "error", error: String(e?.message || e).slice(0, 300), checkedAt: new Date().toISOString() });
		}
	};
	const check = async () => {
		if (!app.isPackaged || ["checking", "downloading", "ready"].includes(state.status)) return { ...state };
		if (manual) await checkManual();
		else {
			try {
				await autoUpdater.checkForUpdates();
			} catch {} // hata "error" olayıyla duruma yazılır
		}
		return { ...state };
	};
	if (app.isPackaged && process.env.BACKLOT_UPDATE_NOW) {
		// Otomatik sınama: hemen bak, indirme bitince kullanıcıya sormadan kur
		const timer = setInterval(() => {
			if (state.status === "ready") {
				clearInterval(timer);
				api.install();
			}
		}, 1000);
		setTimeout(check, 1500);
	} else if (app.isPackaged) {
		setTimeout(check, 8000); // açılışı yavaşlatmasın
		setInterval(check, SIX_HOURS);
	}
	const api = {
		state: () => ({ ...state }),
		check,
		install: () => {
			if (state.status !== "ready") return false;
			if (downloaded) {
				// macOS: uygulama kapanınca paketi değiştirip yeniden açan betik (uygulamadan bağımsız süreç)
				const log = process.env.BACKLOT_UPDATE_LOG || path.join(os.tmpdir(), "backlot-update.log");
				const script = path.join(os.tmpdir(), "backlot-update.sh");
				const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
				fs.writeFileSync(script, [
					"#!/bin/bash",
					"APP=" + q(bundle), "DMG=" + q(downloaded), "PID=" + process.pid,
					"exec >> " + q(log) + " 2>&1",
					'echo "--- $(date) update to ' + state.version + '"',
					"for i in $(seq 1 100); do kill -0 $PID 2>/dev/null || break; sleep 0.3; done",
					'MNT=$(mktemp -d)',
					'hdiutil attach "$DMG" -nobrowse -quiet -mountpoint "$MNT" || { echo "mount failed"; open "$APP"; exit 1; }',
					'NEW=$(ls -d "$MNT"/*.app | head -n 1)',
					'rm -rf "$APP.old"',
					'if mv "$APP" "$APP.old" && cp -R "$NEW" "$APP"; then rm -rf "$APP.old"; xattr -cr "$APP" 2>/dev/null; echo "updated"; else echo "copy failed, restoring"; rm -rf "$APP"; mv "$APP.old" "$APP"; fi',
					'hdiutil detach "$MNT" -quiet; rmdir "$MNT" 2>/dev/null; rm -f "$DMG"',
					process.env.BACKLOT_UPDATE_NO_RELAUNCH ? 'echo "relaunch skipped"' : 'open "$APP"; echo "relaunched"',
					"",
				].join("\n"), { mode: 0o755 });
				spawn("/bin/bash", [script], { detached: true, stdio: "ignore" }).unref();
				setImmediate(() => app.quit());
				return true;
			}
			setImmediate(() => autoUpdater.quitAndInstall(true, true)); // sessiz kur, bitince yeniden aç
			return true;
		},
	};
	return api;
}
