// Otomatik güncelleme: GitHub Releases'teki son sürüme bakar (depo herkese açık, anahtar gerekmez).
//  - Windows (kurulu uygulama): arka planda indirir, kullanıcı "Yeniden başlat" deyince ya da uygulama kapanırken kurar.
//    Kurulum dosyası imzasızdır; bütünlük latest.yml'deki sha512 ile doğrulanır.
//  - macOS / Linux: imzasız uygulama kendini güncelleyemez (macOS imza ister). Yalnız yeni sürüm olduğunu haber verir ve
//    indirme sayfasını açtırır ("available").
//  - Kaynaktan çalışırken: "unsupported".
import updaterPkg from "electron-updater";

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
	const state = { status: app.isPackaged ? "idle" : "unsupported", manual, current: app.getVersion(), version: null, percent: 0, error: null, checkedAt: null, notes: null, url: null };
	const set = (patch) => {
		Object.assign(state, patch);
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
			const r = await fetch(LATEST, { headers: { accept: "application/vnd.github+json", "user-agent": "backlot" }, signal: AbortSignal.timeout(15000) });
			if (!r.ok) throw new Error("GitHub " + r.status);
			const release = await r.json();
			const version = String(release.tag_name || "").replace(/^v/, "");
			set(newer(version, state.current) ? { status: "available", version, url: release.html_url, checkedAt: new Date().toISOString() } : { status: "none", version: null, checkedAt: new Date().toISOString() });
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
	if (app.isPackaged) {
		setTimeout(check, 8000); // açılışı yavaşlatmasın
		setInterval(check, SIX_HOURS);
	}
	return {
		state: () => ({ ...state }),
		check,
		install: () => {
			if (state.status !== "ready") return false;
			setImmediate(() => autoUpdater.quitAndInstall(true, true)); // sessiz kur, bitince yeniden aç
			return true;
		},
	};
}
