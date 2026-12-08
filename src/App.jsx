import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { LayoutDashboard, Coins, History as HistoryIcon, KeyRound, Settings as SettingsIcon, Plus, WifiOff, Wifi } from "lucide-react";
import { call, onEvent, useOnline } from "./api.js";
import { setNavigator } from "./ui.jsx";
import { compact, setRate } from "./format.js";
import { play } from "./sound.js";
import { t, setLanguage, locale } from "./i18n.js";
import Overview from "./pages/Overview.jsx";
import Game from "./pages/Game.jsx";
import Revenue from "./pages/Revenue.jsx";
import History from "./pages/History.jsx";
import Keys from "./pages/Keys.jsx";
import Settings from "./pages/Settings.jsx";
import logo from "./assets/logo.png";
import Onboarding from "./pages/Onboarding.jsx";
import GameEditor from "./pages/GameEditor.jsx";
import { useUpdate, restartToUpdate } from "./pages/UpdateCard.jsx";

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export default function App() {
	const [info, setInfo] = useState(null);
	const [route, setRoute] = useState({ page: "overview" });
	const [live, setLive] = useState(null);
	const [liveError, setLiveError] = useState(null);
	const [onboarding, setOnboarding] = useState(false);
	const update = useUpdate();
	// Bağlantı: kesilince kalıcı uyarı, gelince kısa süreli "yeniden kuruldu" bilgisi
	const online = useOnline();
	const [restored, setRestored] = useState(false);
	const wasOnline = React.useRef(true);
	useEffect(() => {
		if (online === wasOnline.current) return;
		wasOnline.current = online;
		if (!online) return setRestored(false);
		setRestored(true);
		refreshLive();
		const timer = setTimeout(() => setRestored(false), 6000);
		return () => clearTimeout(timer);
	}, [online]);
	const [editor, setEditor] = useState(null); // null | { game: null (yeni) | oyun }

	const refreshLive = () =>
		call("metrics:live")
			.then((d) => {
				setLive(d);
				setLiveError(null);
			})
			.catch(setLiveError);

	useEffect(() => {
		call("app:info").then((i) => {
			setLanguage(i.language);
			document.documentElement.dataset.platform = i.platform; // macOS'ta pencere düğmeleri solda: yerleşim ona göre
			setInfo(i);
			document.documentElement.dataset.theme = i.mode;
			// İlk açılış: kurulum sihirbazı (bitirilmemişse ve hiç anahtar yoksa)
			if (!i.settings.onboarded && !i.hasKeys) setOnboarding(true);
		});
		setNavigator((page) => setRoute({ page }));
		refreshLive();
		const timer = setInterval(refreshLive, 15000); // anlık oyuncu sayısı 15 sn'de bir
		const off = onEvent((e) => {
			if (e.type === "theme") document.documentElement.dataset.theme = e.mode;
			if (e.type === "live") setLive(e.data);
			if (e.type === "sound") play(e.kind);
			// Oyun kaydı değişti: liste ve canlı sayılar yenilenir
			if (e.type === "registry") call("app:info").then(setInfo).then(refreshLive);
		});
		return () => {
			clearInterval(timer);
			off();
		};
	}, []);

	const ctx = useMemo(
		() => ({
			info,
			games: info?.registry.games ?? [],
			settings: info?.settings,
			live,
			liveError,
			refreshLive,
			route,
			go: (page, extra = {}) => setRoute({ page, ...extra }),
			reloadInfo: () => call("app:info").then(setInfo),
			showOnboarding: () => setOnboarding(true),
			editGame: (game = null) => setEditor({ game }),
			setSettings: async (patch) => {
				const next = await call("settings:set", patch);
				// Dil değişince ana süreç de dilini değiştirir; arayüz yeni dille baştan çizilir (kök öğenin anahtarı dil)
				if (patch.language) {
					const fresh = await call("app:info");
					setLanguage(fresh.language);
					return setInfo(fresh);
				}
				setInfo((i) => ({ ...i, settings: next }));
			},
		}),
		[info, live, liveError, route],
	);

	if (!info) return null;
	setRate(info.settings.devexRate);
	if (onboarding) {
		return (
			<Onboarding
				games={info.registry.games}
				onDone={async () => {
					setInfo(await call("app:info"));
					setOnboarding(false);
					setRoute({ page: "overview" });
					refreshLive();
				}}
			/>
		);
	}
	const liveOf = (g) => live?.games.find((x) => x.gameId === g.id);
	const game = route.page === "game" ? ctx.games.find((g) => g.id === route.gameId) : null;
	const titles = { overview: t("Overview"), revenue: t("Revenue"), history: t("History"), keys: t("API keys"), settings: t("Settings") };

	return (
		<Ctx.Provider value={ctx}>
			<div key={info.language} className={"app" + (info.settings.overviewStyle !== "classic" ? " street" : "")}>
				<aside className="sidebar">
					<div className="brand">
						<div className="brand-mark"><img src={logo} alt="Backlot" /></div>
						<div>
							<div className="brand-name" lang="en">BACKLOT</div>
							<div className="brand-sub">{t("Control panel")}</div>
						</div>
					</div>
					<nav className="nav">
						<NavItem icon={LayoutDashboard} label={t("Overview")} active={route.page === "overview"} onClick={() => ctx.go("overview")} />
						<div className="nav-label">{t("Games")}</div>
						{ctx.games.map((g) => {
							const l = liveOf(g);
							return (
								<button key={g.id} className={"nav-item" + (route.page === "game" && route.gameId === g.id ? " active" : "")} onClick={() => ctx.go("game", { gameId: g.id, tab: route.page === "game" ? route.tab : "summary" })}>
									{l?.icon ? <img className="game-icon" src={l.icon} alt="" /> : <span className="game-icon" />}
									<span className="ellipsis" lang="en">{g.name}</span>
									<span className="count">
										<span className={"dot" + (l?.playing ? " live" : "")} />
										{l ? compact(l.playing) : ""}
									</span>
								</button>
							);
						})}
						<button className="nav-item nav-add" onClick={() => setEditor({ game: null })}>
							<Plus size={17} />
							{t("Add game")}
						</button>
						<div className="nav-label">{t("Your studio")}</div>
						<NavItem icon={Coins} label={t("Revenue")} active={route.page === "revenue"} onClick={() => ctx.go("revenue")} />
						<NavItem icon={HistoryIcon} label={t("History")} active={route.page === "history"} onClick={() => ctx.go("history")} />
						<NavItem icon={KeyRound} label={t("API keys")} active={route.page === "keys"} onClick={() => ctx.go("keys")} />
						<NavItem icon={SettingsIcon} label={t("Settings")} active={route.page === "settings"} onClick={() => ctx.go("settings")} />
					</nav>
					{update?.status === "available" && (
						<button className="update-ready" onClick={() => call("shell:open", update.url)} title={"v" + update.version}>
							{t("Update available · download")}
						</button>
					)}
					{update?.status === "ready" && (
						<button className="update-ready" onClick={restartToUpdate} title={"v" + update.version}>
							{t("Update ready · restart")}
						</button>
					)}
					<div className="sidebar-foot">
						<span>v{info.version}</span>
						<span>{!online ? t("offline") : live ? t("live · {time}", { time: new Date(live.time).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }) : liveError ? t("offline") : t("connecting…")}</span>
					</div>
				</aside>
				<div className="main">
					<div className="topbar">
						<span lang="en">Backlot</span> <span>/</span> <b lang={game ? "en" : undefined}>{game ? game.name : titles[route.page]}</b>
					</div>
					{!online && (
						<div className="notice bad net-bar" role="status">
							<WifiOff size={17} />
							<div className="grow"><b>{t("No internet connection")}</b> · {t("Data will refresh by itself when the connection is back.")}</div>
						</div>
					)}
					{online && restored && (
						<div className="notice good net-bar" role="status">
							<Wifi size={17} />
							<div className="grow"><b>{t("Connection restored")}</b> · {t("Data is being refreshed.")}</div>
						</div>
					)}
					<div className="content" key={route.page + (route.gameId || "")}>
						<PageBoundary key={route.page + (route.gameId || "") + (route.tab || "")}>
						{route.page === "overview" && <Overview />}
						{route.page === "game" && game && <Game game={game} tab={route.tab || "summary"} />}
						{route.page === "revenue" && <Revenue />}
						{route.page === "history" && <History />}
						{route.page === "keys" && <Keys welcome={route.welcome} />}
						{route.page === "settings" && <Settings />}
						</PageBoundary>
					</div>
				</div>
				{editor && <GameEditor game={editor.game} onClose={() => setEditor(null)} onSaved={(saved) => (saved && !editor.game ? setRoute({ page: "game", gameId: saved.id, tab: "summary" }) : !saved && setRoute({ page: "overview" }))} />}
			</div>
		</Ctx.Provider>
	);
}

// Bir sayfa çizilirken hata verirse bütün pencere boşalmasın: hatayı gösterir, başka sayfaya geçilebilir
class PageBoundary extends React.Component {
	state = { error: null };
	static getDerivedStateFromError(error) {
		return { error };
	}
	render() {
		if (!this.state.error) return this.props.children;
		return (
			<div className="notice bad" style={{ marginTop: 20 }}>
				<div className="grow selectable">
					<b>{t("This page failed to render")}</b>
					<div style={{ marginTop: 4 }}>{String(this.state.error?.message || this.state.error)}</div>
					<button className="btn small" style={{ marginTop: 10 }} onClick={() => this.setState({ error: null })}>{t("Retry")}</button>
				</div>
			</div>
		);
	}
}

function NavItem({ icon: Icon, label, active, onClick }) {
	return (
		<button className={"nav-item" + (active ? " active" : "")} onClick={onClick}>
			<Icon size={17} />
			{label}
		</button>
	);
}
