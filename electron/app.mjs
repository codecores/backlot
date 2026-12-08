// Backlot masaüstü uygulaması: ana süreç. Bütün Roblox istekleri ve API anahtarları burada kalır; arayüz
// (renderer) yalnız preload'daki dar köprüden "api" çağrısı yapar (contextIsolation açık, nodeIntegration kapalı).
import { app, BrowserWindow, ipcMain, nativeTheme, shell, dialog, Menu, safeStorage, Notification } from "electron";
import path from "node:path";
import fs from "node:fs";
import { APP_DIR, DATA, PACKAGED, repoPath, setRepo } from "../core/paths.mjs";
import { getSettings, setSettings, getActivity } from "../core/store.mjs";
import { describeKeys, setKeyProvider, resetKeys, inspectKey } from "../core/keys.mjs";
import * as keystore from "./keystore.mjs";
import { loadRegistry, getGame, checkGame, gameDirOrNull, lookupGame, saveGame, removeGame, projectFiles, exportGames, importGames, linkFolder, setGameDir } from "../core/registry.mjs";
import { gitInfo, recentCommits } from "../core/git.mjs";
import * as metrics from "../core/metrics.mjs";
import * as release from "../core/release.mjs";
import * as products from "../core/products.mjs";
import * as sales from "../core/sales.mjs";
import { isOnline, checkConnection, onConnectivity } from "../core/http.mjs";
import * as players from "../core/players.mjs";
import * as events from "../core/events.mjs";
import { t, tn, locale, setLanguage, getLanguage, resolveLanguage } from "../core/i18n.mjs";
import { initUpdater } from "./updater.mjs";

let win = null;
let splash = null;
let releasing = false;
let updater = null;
const send = (payload) => win && !win.isDestroyed() && win.webContents.send("event", payload);

const SURFACE = { dark: "#0d0f14", light: "#f4f5f7" };
const SYMBOL = { dark: "#c9cedb", light: "#30343f" };
const mode = () => (nativeTheme.shouldUseDarkColors ? "dark" : "light");

function applyTheme(theme) {
	nativeTheme.themeSource = theme === "dark" || theme === "light" ? theme : "system";
	if (win && process.platform === "win32") win.setTitleBarOverlay({ color: "#00000000", symbolColor: SYMBOL[mode()], height: 44 });
	send({ type: "theme", mode: mode() });
}

const api = {
	"net:status": () => isOnline(),
	"net:check": () => checkConnection(),
	"app:info": async () => ({ language: getLanguage(), version: app.getVersion(), repo: repoPath(), repoStatus: await repoStatus(), packaged: PACKAGED, data: DATA, platform: process.platform, mode: mode(), settings: getSettings(), registry: loadRegistry(), hasKeys: (await describeKeys()).keys.length > 0 }),
	"window:chrome": (which) => {
		if (win && process.platform === "win32") win.setTitleBarOverlay({ color: "#00000000", symbolColor: which === "dark" ? SYMBOL.dark : SYMBOL[mode()], height: 44 });
		return true;
	},
	"repo:choose": async () => {
		const r = await dialog.showOpenDialog(win, { title: t("Shared repository folder (the root that holds the game folders)"), properties: ["openDirectory"] });
		if (r.canceled) return null;
		return chooseRepo(r.filePaths[0]);
	},
	"repo:set": (dir) => chooseRepo(dir),
	"keys:add": async ({ value, name }) => {
		const v = String(value || "").trim();
		if (v.length < 20) throw new Error(t("The API key value looks incomplete"));
		const info = await inspectKey(v);
		const saved = keystore.add(safeStorage, (name || info.label || t("KEY")).toString(), v);
		resetKeys();
		return { name: saved, ...info };
	},
	"keys:remove": (name) => {
		keystore.remove(name);
		resetKeys();
		return true;
	},
	"settings:set": (patch) => {
		const next = setSettings(patch);
		if (patch.theme) applyTheme(next.theme);
		if (patch.language) setLanguage(resolveLanguage(next.language, app.getLocale()));
		if (patch.pollMinutes) schedulePoll();
		return next;
	},
	"keys:describe": (force) => describeKeys(!!force),
	"registry:check": (gameId) => checkGame(getGame(gameId)),
	"git:info": (gameId) => gitInfo(gameDirOrNull(getGame(gameId))),
	"git:commits": (gameId) => recentCommits(gameDirOrNull(getGame(gameId))),
	// Oyun kaydı: ekleme / düzenleme / kaldırma (kayıt kullanıcının veri klasöründe)
	"games:lookup": (input) => lookupGame(input),
	"games:save": (game) => {
		const saved = saveGame(game);
		send({ type: "registry" });
		return saved;
	},
	"games:remove": (id) => {
		removeGame(id);
		send({ type: "registry" });
		return true;
	},
	"games:pickDir": async () => {
		const r = await dialog.showOpenDialog(win, { title: t("Game project folder (the folder that contains the Rojo project file)"), properties: ["openDirectory"] });
		if (r.canceled) return null;
		return { dir: r.filePaths[0], projects: projectFiles(r.filePaths[0]) };
	},
	"games:projects": (dir) => projectFiles(dir),
	// Bir klasördeki Rojo projelerini kayıtlı oyunlarla eşleştirir (tek oyunun deposu ya da birkaç oyunun üst klasörü)
	"games:linkFolder": async () => {
		const r = await dialog.showOpenDialog(win, { title: t("Folder that holds your game projects"), properties: ["openDirectory"] });
		if (r.canceled) return null;
		const result = linkFolder(r.filePaths[0]);
		if (result.linked.length) send({ type: "registry" });
		return { ...result, root: r.filePaths[0] };
	},
	"games:chooseDir": async (gameId) => {
		const r = await dialog.showOpenDialog(win, { title: t("Game project folder (the folder that contains the Rojo project file)"), properties: ["openDirectory"] });
		if (r.canceled) return null;
		const result = setGameDir(gameId, r.filePaths[0]);
		send({ type: "registry" });
		return result;
	},
	"games:export": async () => {
		const r = await dialog.showSaveDialog(win, { title: t("Export game list"), defaultPath: "backlot-games.json", filters: [{ name: t("Backlot game list"), extensions: ["json"] }] });
		if (r.canceled || !r.filePath) return null;
		const payload = exportGames();
		fs.writeFileSync(r.filePath, JSON.stringify(payload, null, 1) + "\n");
		return { file: r.filePath, games: payload.games.length };
	},
	"games:import": async () => {
		const r = await dialog.showOpenDialog(win, { title: t("Import game list"), filters: [{ name: t("Backlot game list"), extensions: ["json"] }], properties: ["openFile"] });
		if (r.canceled) return null;
		let payload;
		try {
			payload = JSON.parse(fs.readFileSync(r.filePaths[0], "utf8"));
		} catch {
			throw new Error(t("This file is not a Backlot game list"));
		}
		const result = importGames(payload);
		if (result.added.length) send({ type: "registry" });
		return result;
	},
	"metrics:live": () => liveNow(),
	"metrics:liveHistory": ({ gameId, hours }) => metrics.liveHistory(getGame(gameId).universeId, hours),
	"metrics:kpis": ({ gameId, days }) => metrics.kpis(getGame(gameId).universeId, days),
	"metrics:candles": ({ gameId, minutes }) => metrics.candles(getGame(gameId).universeId, minutes),
	"metrics:hourly": ({ gameId, hours }) => metrics.hourlyCcu(getGame(gameId).universeId, hours),
	"metrics:breakdown": ({ gameId, metric, dimension, days }) => metrics.breakdown(getGame(gameId).universeId, metric, dimension, days),
	"metrics:servers": (gameId) => metrics.servers(getGame(gameId)),
	"release:plan": (gameId) => release.plan(gameId),
	"release:history": () => release.getHistory(),
	"release:lastDry": (gameId) => release.getLastDry(gameId),
	"release:run": async (options) => {
		if (releasing) throw new Error(t("Another release is in progress"));
		releasing = true;
		try {
			return await release.run(options, send);
		} finally {
			releasing = false;
		}
	},
	"release:restart": (gameId) => release.restartServers(gameId),
	"products:list": async (gameId) => {
		const list = await products.list(gameId);
		const icons = await products.icons([...list.passes, ...list.products].map((p) => p.iconAssetId));
		for (const p of [...list.passes, ...list.products]) p.icon = icons[p.iconAssetId] ?? null;
		return list;
	},
	"products:update": ({ gameId, kind, id, current, patch }) => products.update(gameId, kind, id, current, patch),
	"sales:summary": (options) => sales.summaryWithApi(options || {}),
	"sales:live": () => sales.liveStatus(),
	"sales:import": async () => {
		const r = await dialog.showOpenDialog(win, { title: t("Roblox sales export (SalesV2 CSV)"), filters: [{ name: "CSV", extensions: ["csv"] }], properties: ["openFile", "multiSelections"] });
		if (r.canceled) return [];
		return r.filePaths.map((f) => sales.importFile(f));
	},
	"players:find": (q) => players.findUser(q),
	"players:profile": ({ gameId, userId, store }) => players.profile(gameId, userId, store),
	"players:stores": (gameId) => players.stores(gameId),
	"events:read": (gameId) => events.read(gameId),
	"events:preview": ({ gameId, entries }) => {
		const p = events.preview(gameId, entries);
		return { file: p.file, changed: p.changed, line: p.line, removed: p.removed, added: p.added };
	},
	"events:apply": ({ gameId, entries }) => events.apply(gameId, entries),
	"activity:list": () => getActivity(300),
	"update:state": () => updater?.state() ?? { status: "unsupported", current: app.getVersion() },
	"update:check": () => updater.check(),
	"update:install": () => updater.install(),
	// Roblox Studio'yu place ile açar (Studio'nun kendi protokolü; kimlikler kayıttan gelir, arayüzden adres alınmaz)
	"studio:open": async ({ gameId, placeKey }) => {
		const game = getGame(gameId);
		const place = game.places.find((p) => p.key === placeKey);
		if (!place) throw new Error(t("Unknown place: {key}", { key: placeKey }));
		if (!app.getApplicationNameForProtocol("roblox-studio://")) throw new Error(t("Roblox Studio does not appear to be installed on this computer."));
		await shell.openExternal("roblox-studio:1+launchmode:edit+task:EditPlace+placeId:" + place.placeId + "+universeId:" + game.universeId);
		return true;
	},
	"shell:open": (target) => {
		if (/^https:\/\/([a-z0-9-]+\.)*(roblox\.com|github\.com)\//i.test(target)) return shell.openExternal(target);
		if (target === "data") return shell.openPath(DATA);
		if (target === "repo" && repoPath()) return shell.openPath(repoPath());
		throw new Error(t("Cannot open: {target}", { target }));
	},
};

// Depo klasörü: içinde kayıtlı oyun klasörlerinden en az biri olmalı
async function repoStatus() {
	const dir = repoPath();
	if (!dir) return { set: false, valid: false, games: [], tools: null };
	const games = loadRegistry().games.filter((g) => g.folder && fs.existsSync(path.join(dir, g.folder, g.places[0].project))).map((g) => g.id);
	let tools = null;
	try {
		tools = await release.tools(dir);
	} catch {}
	return { set: true, valid: games.length > 0, games, tools, hasTokens: fs.existsSync(path.join(dir, "tokens.txt")) };
}
async function chooseRepo(dir) {
	const games = loadRegistry().games.filter((g) => g.folder && fs.existsSync(path.join(dir, g.folder, g.places[0].project)));
	if (!games.length) throw new Error(t("This folder contains none of the registered games' folders. Select the root of the shared repository that holds several games; for a single game, edit the game and set its project folder there."));
	setSettings({ repoPath: dir });
	setRepo(dir);
	resetKeys();
	send({ type: "repo" });
	return repoStatus();
}

ipcMain.handle("api", async (_event, name, args) => {
	const fn = api[name];
	if (!fn) return { ok: false, error: t("Unknown call: {name}", { name }) };
	try {
		return { ok: true, value: await fn(args) };
	} catch (e) {
		return { ok: false, error: e.message || String(e), code: e.code || null, capability: e.capability || null, status: e.status || null };
	}
});

// Canlı oyuncu sayısı uygulama açıkken düzenli kaydedilir (anlık oyuncu geçmişi uygulamanın kendi verisi)
let pollTimer = null;
function schedulePoll() {
	clearInterval(pollTimer);
	const minutes = Math.max(1, Number(getSettings().pollMinutes) || 5);
	pollTimer = setInterval(async () => {
		try {
			send({ type: "live", data: await liveNow() });
		} catch {}
	}, minutes * 60000);
}

// Oyuncu zirvesi: anlık oyuncu son 24 saatin en yükseğini geçince ses + bildirim. Eşik Roblox'un dakikalık serisinden
// (anahtar yoksa uygulamanın kendi kaydından) kurulur ve 30 dakikada bir yenilenir: 24 saatlik pencere kayar.
const peaks = {}; // universeId -> { high, seededAt, alertedAt }
let peakBusy = false;
async function liveNow() {
	const data = await metrics.live();
	checkPeaks(data).catch(() => {});
	return data;
}
async function checkPeaks(data) {
	if (peakBusy) return;
	peakBusy = true;
	try {
		const s = getSettings();
		for (const g of data.games) {
			const p = (peaks[g.universeId] ||= { high: null, seededAt: 0, alertedAt: 0 });
			if (Date.now() - p.seededAt > 30 * 60000) {
				p.seededAt = Date.now();
				let high = 0;
				try {
					const since = Date.now() - 864e5;
					high = Math.max(0, ...(await metrics.candles(g.universeId, 30)).filter((c) => new Date(c.t).getTime() >= since).map((c) => c.h));
				} catch {
					high = Math.max(0, ...metrics.liveHistory(g.universeId, 24).map((x) => x.playing));
				}
				// Kurulurken alarm verilmez: şu anki sayı eşiğin altında kalamaz
				p.high = Math.max(Math.ceil(high), g.playing);
				continue;
			}
			// İki kaynak (analitik serisi / canlı sayaç) birkaç oyuncu ayrışabiliyor: %1 pay
			if (g.playing < 10 || g.playing <= p.high + Math.max(1, p.high * 0.01)) continue;
			const previous = p.high;
			p.high = g.playing;
			if (Date.now() - p.alertedAt < 5 * 60000) continue; // tırmanırken en çok 5 dakikada bir
			p.alertedAt = Date.now();
			const sound = s.peakSound !== false;
			if (sound) send({ type: "sound", kind: "peak" });
			send({ type: "peak", gameId: g.gameId, playing: g.playing, previous });
			if (s.peakNotifications !== false && Notification.isSupported()) new Notification({ title: t("{game} · new peak: {n} players", { game: g.title, n: g.playing }), body: t("Highest in the last 24 hours (previous high: {n})", { n: previous }), silent: sound }).show();
		}
	} finally {
		peakBusy = false;
	}
}

// Canlı satış akışı: 15 sn'de bir çekilir (uygulama açıkken), yeni satış arayüze ve bildirime gider
let salesTimer = null, salesBusy = false, salesFirst = true;
async function pollSales() {
	if (salesBusy) return;
	salesBusy = true;
	try {
		const rows = await sales.pullAllLive();
		if (rows.length) {
			send({ type: "sales", rows });
			// İlk çekimde birikmiş eski kayıtlar için bildirim yağmasın: yalnız son 2 dakikanın satışı
			const recent = rows.filter((r) => r.type !== "Reklam ödülü" && Date.now() - new Date(r.time).getTime() < 120000);
			// Kendi sesimiz çalıyorsa Windows bildirimi sessiz gösterilir (iki ses üst üste binmesin)
			const sound = !salesFirst && recent.length > 0 && getSettings().saleSound !== false;
			if (sound) send({ type: "sound", kind: "sale" });
			if (!salesFirst && recent.length && getSettings().saleNotifications !== false && Notification.isSupported()) {
				const last = recent.at(-1);
				const usd = (robux) => (robux * getSettings().devexRate).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
				new Notification({ title: recent.length === 1 ? t("New sale · ${usd} ({price} Robux)", { usd: usd(last.revenue), price: last.price }) : tn(recent.length, "{n} new sale · ${usd}", "{n} new sales · ${usd}", { usd: usd(recent.reduce((a, r) => a + r.revenue, 0)) }), body: recent.length === 1 ? last.asset + " · " + last.universe : recent.map((r) => r.asset).slice(-3).join(", "), silent: sound }).show();
			}
		}
		salesFirst = false;
	} catch {}
	salesBusy = false;
}

// Açılış ekranı: ana pencere hazırlanırken küçük çerçevesiz pencere. Otomatik testler (--user-data-dir ile açılır)
// ilk pencereyi ana pencere sanar, orada gösterilmez; BACKLOT_SPLASH=1 ile zorlanır.
function createSplash() {
	if (process.env.BACKLOT_SPLASH !== "1" && process.argv.some((a) => a.startsWith("--user-data-dir"))) return;
	splash = new BrowserWindow({ width: 440, height: 280, frame: false, transparent: true, resizable: false, movable: true, center: true, show: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, icon: path.join(APP_DIR, "assets", process.platform === "win32" ? "icon.ico" : "icon.png"), webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
	splash.loadFile(path.join(APP_DIR, "electron", "splash.html"));
	splash.once("ready-to-show", () => splash && !splash.isDestroyed() && splash.show());
	splash.webContents.once("did-finish-load", () => splash.webContents.executeJavaScript("document.getElementById('v').textContent = " + JSON.stringify("v" + app.getVersion()) + "; document.getElementById('tag').textContent = " + JSON.stringify(t("Control panel")) + "; document.getElementById('opening').textContent = " + JSON.stringify(t("Starting"))).catch(() => {}));
	splash.on("closed", () => (splash = null));
}

function createWindow() {
	const settings = getSettings();
	const started = Date.now();
	nativeTheme.themeSource = settings.theme === "dark" || settings.theme === "light" ? settings.theme : "system";
	win = new BrowserWindow({
		width: 1440,
		height: 900,
		minWidth: 1100,
		minHeight: 700,
		show: false,
		title: "Backlot",
		icon: path.join(APP_DIR, "assets", process.platform === "win32" ? "icon.ico" : "icon.png"),
		backgroundColor: SURFACE[mode()],
		titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
		...(process.platform === "darwin" ? { trafficLightPosition: { x: 16, y: 16 } } : {}),
		...(process.platform === "win32" ? { titleBarOverlay: { color: "#00000000", symbolColor: SYMBOL[mode()], height: 44 } } : {}),
		webPreferences: { preload: path.join(APP_DIR, "electron", "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
	});
	// macOS'ta menü kaldırılırsa Cmd+C / Cmd+V / Cmd+Q de gider: en küçük menü bırakılır
	Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }]) : null);
	win.once("ready-to-show", () => {
		// Açılış ekranı en az 1,7 sn görünür (animasyon bitsin), sonra ana pencere gelir
		setTimeout(() => {
			if (!win || win.isDestroyed()) return;
			win.show();
			if (splash && !splash.isDestroyed()) splash.close();
		}, splash ? Math.max(0, 1700 - (Date.now() - started)) : 0);
	});
	win.webContents.setWindowOpenHandler(({ url }) => {
		if (/^https:\/\//.test(url)) shell.openExternal(url);
		return { action: "deny" };
	});
	win.webContents.on("will-navigate", (e) => e.preventDefault());
	const index = path.join(APP_DIR, "dist", "index.html");
	if (!fs.existsSync(index)) {
		win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent("<body style='font-family:sans-serif;padding:40px'>" + t("The interface has not been built. Run {command} in the app's source folder.", { command: "<b>npm run build</b>" })));
	} else win.loadFile(index);
	if (process.env.BACKLOT_DEVTOOLS) win.webContents.openDevTools({ mode: "detach" });
}

nativeTheme.on("updated", () => {
	if (win && process.platform === "win32") win.setTitleBarOverlay({ color: "#00000000", symbolColor: SYMBOL[mode()], height: 44 });
	send({ type: "theme", mode: mode() });
});

// Bildirim sesi kullanıcı pencereye dokunmadan da çalabilsin (uygulama arkadayken satış gelir)
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
if (process.platform === "win32") app.setAppUserModelId("dev.codecores.backlot");
if (!app.requestSingleInstanceLock()) app.quit();
else {
	app.on("second-instance", () => {
		if (win) {
			if (win.isMinimized()) win.restore();
			win.focus();
		}
	});
	app.whenReady().then(() => {
		setLanguage(resolveLanguage(getSettings().language, app.getLocale()));
		setRepo(getSettings().repoPath);
		setKeyProvider(() => keystore.list(safeStorage));
		createSplash();
		createWindow();
		updater = initUpdater({ app, send });
		schedulePoll();
		// Bağlantı kesilince / gelince arayüze haber verilir; gelince canlı sayılar ve satışlar hemen yenilenir
		onConnectivity((online) => {
			send({ type: "net", online });
			if (!online) return;
			liveNow().then((data) => send({ type: "live", data })).catch(() => {});
			pollSales();
		});
		sales.autoImport();
		pollSales();
		salesTimer = setInterval(pollSales, 15000);
	});
	app.on("window-all-closed", () => app.quit());
}
