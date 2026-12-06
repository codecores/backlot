// İlk açılış kurulum sihirbazı: tam pencere, her zaman koyu. Karşılama → rol → anahtar → (yayın yapacaksa) depo → hazır.
// Hiçbir adım zorunlu değil ("Sonra yaparım"); bitince settings.onboarded yazılır ve bir daha açılmaz
// (Ayarlar > "Kurulumu yeniden göster" ile tekrar açılır).
import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowLeft, BarChart3, Rocket, KeyRound, FolderOpen, Check, X, ExternalLink, ShieldCheck, Loader2, Sparkles, Plus, Gamepad2 } from "lucide-react";
import { call, onEvent } from "../api.js";
import logo from "../assets/logo.png";
import Fx from "./OnboardingFx.jsx";
import { t, tn, tx } from "../i18n.js";
import { int } from "../format.js";

// Sayının 0'dan hedefe yumuşak yükselişi (hedef değişince kaldığı yerden)
function useCountUp(target, ms = 1600, delay = 0) {
	const [value, setValue] = useState(0);
	const from = useRef(0);
	useEffect(() => {
		if (target == null) return;
		let raf;
		const start = performance.now() + delay, a = from.current;
		const tick = (now) => {
			const t = Math.max(0, Math.min(1, (now - start) / ms));
			const v = a + (target - a) * (1 - Math.pow(1 - t, 4));
			from.current = v;
			setValue(v);
			if (t < 1) raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	}, [target, ms, delay]);
	return Math.round(value);
}
const CONFETTI = ["#d9ff3d", "#f2efe6", "#ff4a1c", "#d9ff3d", "#ffffff"];

const FEATURES = [
	{ id: "analytics", label: "Metrics and analytics", caps: ["analytics"], role: "viewer" },
	{ id: "products", label: "Product and game pass list", caps: ["passRead", "productRead"], role: "viewer" },
	{ id: "players", label: "View player save data", caps: ["datastoreRead"], role: "viewer" },
	{ id: "edit", label: "Edit product prices", caps: ["passWrite", "productWrite"], role: "publisher" },
	{ id: "download", label: "Download places from the cloud", caps: ["download"], role: "publisher" },
	{ id: "publish", label: "Publish to places", caps: ["publish"], role: "publisher" },
	{ id: "restart", label: "Restarting servers", caps: ["restart"], role: "publisher", optional: true },
];
// Her izin, onu açan yetenekle (core/keys.mjs CAPABILITIES) eşlenir: eklenen anahtarlardan biri bu izni taşıyorsa
// rozet yeşile döner, eksik kalanlar böylece görünür.
const PERMS = {
	viewer: [
		{ text: "universe.analytics · Read", cap: "analytics" },
		{ text: "universe · Read", cap: "universeRead" },
		{ text: "game-pass · Read", cap: "passRead" },
		{ text: "developer-product · Read", cap: "productRead" },
		{ text: "universe-datastores.objects · Read", cap: "datastoreRead" },
	],
	publisher: [
		{ text: "universe-places · Write", cap: "publish" },
		{ text: "legacy-asset · Manage", cap: "download" },
		{ text: "game-pass · Write", cap: "passWrite" },
		{ text: "developer-product · Write", cap: "productWrite" },
		{ text: "universe · Write (optional)", cap: "restart" },
	],
};

export default function Onboarding({ games: initialGames, onDone }) {
	// Sihirbazda eklenen oyunlar hemen görünsün diye liste burada tutulur
	const [games, setGames] = useState(initialGames);
	const [gameQuery, setGameQuery] = useState("");
	const [gameBusy, setGameBusy] = useState(false);
	const [gameError, setGameError] = useState(null);
	const reloadGames = async () => {
		const i = await call("app:info");
		setGames(i.registry.games);
		call("metrics:live").then(setLive).catch(() => {});
	};
	const addGame = async (e) => {
		e.preventDefault();
		setGameBusy(true);
		setGameError(null);
		try {
			const found = await call("games:lookup", gameQuery);
			if (found.existingId) throw new Error(t("{name} is already in your list.", { name: found.name }));
			await call("games:save", { name: found.name, universeId: found.universeId, owner: found.owner, places: found.places.map((p) => ({ ...p, project: "default.project.json" })) });
			setGameQuery("");
			await reloadGames();
		} catch (err) {
			setGameError(err.message);
		}
		setGameBusy(false);
	};
	const importList = async () => {
		setGameError(null);
		try {
			if (await call("games:import")) await reloadGames();
		} catch (err) {
			setGameError(err.message);
		}
	};
	const [step, setStep] = useState("welcome");
	const [role, setRole] = useState(null);
	const [keys, setKeys] = useState(null);
	const [value, setValue] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const [added, setAdded] = useState([]);
	const [repo, setRepo] = useState(null);
	const [repoError, setRepoError] = useState(null);
	const [live, setLive] = useState(null);
	const fx = useRef(null);
	const root = useRef(null);
	// Ortak depo adımı yalnız oyunları ortak depoda tutan kayıtta; diğerlerinde proje klasörü oyun eklenirken seçilir
	const order = ["welcome", "game", "role", "key", ...(role === "publisher" && games.some((g) => g.folder) ? ["repo"] : []), "done"];
	const index = order.indexOf(step);
	const go = (d) => setStep(order[Math.max(0, Math.min(order.length - 1, index + d))]);

	const refresh = () => call("keys:describe", true).then(setKeys).catch(() => {});
	useEffect(() => {
		call("window:chrome", "dark").catch(() => {});
		call("metrics:live").then(setLive).catch(() => {});
		refresh();
		call("app:info").then((i) => setRepo(i.repoStatus.set ? { ...i.repoStatus, path: i.repo } : null));
		return () => void call("window:chrome", "auto").catch(() => {});
	}, []);

	// Depo seçilince (bu ekrandan ya da başka yerden) durum yenilenir
	useEffect(() => onEvent((e) => {
		if (e.type === "repo") {
			call("app:info").then((i) => setRepo(i.repoStatus.set ? { ...i.repoStatus, path: i.repo } : null));
			refresh();
		}
	}), []);
	// Depo adımına her girişte durum yeniden okunur (klasör başka yerden seçilmiş olabilir)
	useEffect(() => {
		if (step === "repo" || step === "done") call("app:info").then((i) => setRepo(i.repoStatus.set ? { ...i.repoStatus, path: i.repo } : null));
	}, [step]);

	const has = (f) => !!keys && f.caps.every((c) => keys.capabilities[c]?.available);
	const wanted = FEATURES.filter((f) => f.role === "viewer" || role === "publisher");
	const ready = wanted.filter(has).length;

	// Fareyle hafif derinlik: arka plan ve logo imleci izler
	const onMove = (e) => {
		const el = root.current;
		if (!el) return;
		el.style.setProperty("--mx", (e.clientX / window.innerWidth - 0.5).toFixed(3));
		el.style.setProperty("--my", (e.clientY / window.innerHeight - 0.5).toFixed(3));
	};
	const burstAt = (el, options) => {
		if (!el || !fx.current) return;
		const r = el.getBoundingClientRect();
		fx.current.burst(r.left + r.width / 2, r.top + r.height / 2, options);
	};
	// Açılış: logo yere çarptığı anda kıvılcım
	useEffect(() => {
		if (step !== "welcome") return;
		const t = setTimeout(() => burstAt(root.current?.querySelector(".ob-logo"), { count: 90, speed: 13, gravity: 0.12, life: 80 }), 520);
		return () => clearTimeout(t);
	}, [step]);
	// Yeni açılan her özellikte işaretinden kıvılcım
	const unlocked = useRef(new Set());
	useEffect(() => {
		if (step !== "key") return;
		let n = 0;
		for (const f of wanted) {
			if (has(f) && !unlocked.current.has(f.id)) {
				unlocked.current.add(f.id);
				const el = root.current?.querySelector('[data-feature="' + f.id + '"] .ob-tick');
				setTimeout(() => burstAt(el, { count: 22, speed: 6, gravity: 0.1, life: 45, colors: ["#0b0b0c", "#ff4a1c", "#0b0b0c"] }), 120 + n++ * 140);
			}
		}
	}, [keys, step]);
	// Bitiş: konfeti
	useEffect(() => {
		if (step !== "done" || ready === 0) return;
		const w = window.innerWidth, h = window.innerHeight;
		const timers = [
			setTimeout(() => fx.current?.burst(w * 0.5, h * 0.42, { count: 140, speed: 17, gravity: 0.32, life: 150, shapes: true, colors: CONFETTI }), 250),
			setTimeout(() => fx.current?.burst(w * 0.12, h * 0.95, { count: 80, speed: 22, gravity: 0.34, life: 160, shapes: true, colors: CONFETTI, spread: 0.9, angle: -1.05 }), 520),
			setTimeout(() => fx.current?.burst(w * 0.88, h * 0.95, { count: 80, speed: 22, gravity: 0.34, life: 160, shapes: true, colors: CONFETTI, spread: 0.9, angle: -2.09 }), 640),
		];
		return () => timers.forEach(clearTimeout);
	}, [step]);

	const playing = useCountUp(live ? live.games.reduce((a, g) => a + g.playing, 0) : null, 1800, 1500);
	const visits = useCountUp(live ? live.games.reduce((a, g) => a + g.visits, 0) : null, 2200, 1650);
	const iconOf = (g) => live?.games.find((x) => x.gameId === g.id)?.icon;

	const addKey = async (e) => {
		e.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const r = await call("keys:add", { value });
			setAdded((a) => [...a, r.label || r.name]);
			setValue("");
			await refresh();
		} catch (err) {
			setError(err.message);
		}
		setBusy(false);
	};
	const chooseRepo = async () => {
		setRepoError(null);
		try {
			const r = await call("repo:choose");
			if (r) {
				const i = await call("app:info");
				setRepo({ ...r, path: i.repo });
				refresh();
			}
		} catch (err) {
			setRepoError(err.message);
		}
	};
	// Yayın için klasör: ortak depo seçili ve araçlar tamam, ya da en az bir oyunun kendi proje klasörü var
	const folderReady = (repo?.valid && repo.tools?.rojo && repo.tools?.lune) || games.some((g) => g.dir);
	const finish = async () => {
		await call("settings:set", { onboarded: true, role: role || "viewer" });
		onDone();
	};

	return (
		<div className={"ob step-" + step} ref={root} onMouseMove={onMove}>
			<div className="ob-bg">
				<span className="ob-blob a" />
				<span className="ob-blob b" />
				<span className="ob-blob c" />
				<span className="ob-grid" />
				<span className="ob-rays" />
				<span className="ob-vignette" />
			</div>
			<Fx ref={fx} />
			<div className="ob-drag" />
			<div className="ob-top">
				<div className="ob-dots">
					{order.map((s, i) => (
						<span key={s} className={"ob-dot" + (i === index ? " on" : i < index ? " past" : "")} />
					))}
				</div>
				{step !== "done" && <button className="ob-skip" onClick={finish}>{t("I'll do this later")}</button>}
			</div>

			{step === "welcome" && (
				<div className="ob-ticker" aria-hidden="true">
					<div>
						{Array.from({ length: 2 }, (_, k) => (
							<span key={k}>
								{[...games.map((g) => g.name.toUpperCase()), t("PUBLISH"), t("MEASURE"), t("GROW")].map((word, i) => <em key={i}>{word} <i>✦</i></em>)}
							</span>
						))}
					</div>
				</div>
			)}
			<div className="ob-stage" key={step}>
				{step === "welcome" && (
					<div className="ob-center ob-hero">
						<div className="ob-logo-wrap">
							<span className="ob-ring r1" />
							<span className="ob-ring r2" />
							<span className="ob-ring r3" />
							<div className="ob-logo"><img src={logo} alt="Backlot" /></div>
						</div>
						<div className="ob-kicker">{"BACKLOT".split("").map((ch, i) => <span key={i} style={{ animationDelay: 0.75 + i * 0.035 + "s" }}>{ch === " " ? "\u00a0" : ch}</span>)}</div>
						<h1 className="ob-title">
							<span className="ob-line"><span style={{ animationDelay: "0.95s" }}>{t("Every game.")}</span></span>
							<span className="ob-line"><span className="grad" style={{ animationDelay: "1.1s" }}>{t("One control room.")}</span></span>
						</h1>
						{games.length === 0 && <div className="ob-fine ob-late" style={{ fontSize: 17, maxWidth: 560, margin: "22px auto 26px" }}>{t("Publish without opening Studio, watch live numbers and revenue, manage products. For every game you run.")}</div>}
						{games.length > 0 && <div className="ob-live">
							<div className="ob-live-item">
								<b className="num">{live ? int(playing) : "…"}</b>
								<span><i className="ob-pulse" /> {t("playing now")}</span>
							</div>
							<div className="ob-live-sep" />
							<div className="ob-live-item">
								<b className="num">{live ? int(visits) : "…"}</b>
								<span>{t("total visits")}</span>
							</div>
							<div className="ob-live-sep" />
							<div className="ob-live-item">
								<b className="num">{games.reduce((a, g) => a + g.places.length, 0)}</b>
								<span>{t("places, one-click publish")}</span>
							</div>
						</div>}
						<div className="ob-games">
							{games.map((g, i) => (
								<span key={g.id} className="ob-game" style={{ animationDelay: 1.75 + i * 0.12 + "s", "--tilt": (i - (games.length - 1) / 2) * 5 + "deg" }}>
									{iconOf(g) ? <img src={iconOf(g)} alt="" /> : <span className="ob-game-ph" />}
									<span><b lang="en">{g.name}</b><i>{tn(g.places.length, "{n} place", "{n} places")}</i></span>
								</span>
							))}
						</div>
						<button className="ob-btn primary big ob-cta" onClick={() => go(1)}><span>{t("Let's get started")}</span> <ArrowRight size={19} /></button>
						<div className="ob-fine ob-late">{t("Takes two minutes. No API keys are bundled; you'll add your own.")}</div>
					</div>
				)}

				{step === "game" && (
					<div className="ob-panel">
						<h2 className="ob-h2"><Gamepad2 size={22} /> {t("Add your games")}</h2>
						<p className="ob-sub">{t("Paste a game link, a place ID or a universe ID. Backlot finds the game and all of its places. Public games need no API key.")}</p>
						<form className="ob-form" onSubmit={addGame}>
							<input className="ob-input" autoFocus spellCheck={false} placeholder="https://www.roblox.com/games/…" value={gameQuery} onChange={(e) => setGameQuery(e.target.value)} />
							<button className="ob-btn primary" disabled={gameBusy || !gameQuery.trim()} type="submit">{gameBusy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} {t("Add")}</button>
						</form>
						{gameError && <div className="ob-msg bad"><X size={15} /> {gameError}</div>}
						{games.length > 0 && (
							<div className="ob-games" style={{ justifyContent: "flex-start", marginTop: 16 }}>
								{games.map((g) => (
									<span key={g.id} className="ob-game" style={{ animation: "none", opacity: 1 }}>
										{iconOf(g) ? <img src={iconOf(g)} alt="" /> : <span className="ob-game-ph" />}
										<span><b lang="en">{g.name}</b><i>{tn(g.places.length, "{n} place", "{n} places")}</i></span>
									</span>
								))}
							</div>
						)}
						<button className="ob-link" onClick={importList}><FolderOpen size={14} /> {t("Import a game list shared by a teammate")}</button>
						<Nav onBack={() => go(-1)} onNext={() => go(1)} nextLabel={games.length ? t("Continue") : t("I'll add games later")} />
					</div>
				)}

				{step === "role" && (
					<div className="ob-panel wide">
						<h2 className="ob-h2">{t("How will you use the app?")}</h2>
						<p className="ob-sub">{t("Setup adapts to your choice. You can change it later.")}</p>
						<div className="ob-roles">
							<button className={"ob-role" + (role === "viewer" ? " on" : "")} onClick={() => setRole("viewer")}>
								<span className="ob-role-icon"><BarChart3 size={26} /></span>
								<b>{t("I'll just monitor")}</b>
								<span>{t("Metrics, revenue, products and player save data. A read-only API key is all you need.")}</span>
								<em>{t("~1 min")}</em>
							</button>
							<button className={"ob-role" + (role === "publisher" ? " on" : "")} onClick={() => setRole("publisher")}>
								<span className="ob-role-icon hot"><Rocket size={26} /></span>
								<b>{t("I'll publish too")}</b>
								<span>{t("Everything above, plus pushing code to places, editing prices and the event schedule. Requires the shared repository and an API key with publish permissions.")}</span>
								<em>{t("~5 min")}</em>
							</button>
						</div>
						<Nav onBack={() => go(-1)} onNext={() => go(1)} nextDisabled={!role} />
					</div>
				)}

				{step === "key" && (
					<div className="ob-panel wide">
						<div className="ob-split">
							<div>
								<h2 className="ob-h2"><KeyRound size={22} /> {t("Add your API key")}</h2>
								<p className="ob-sub">{t("Create an Open Cloud API key with your own account in Creator Hub and paste its value here. You can add more than one key.")}</p>
								<form className="ob-form" onSubmit={addKey}>
									<input className="ob-input" type="password" autoComplete="off" spellCheck={false} autoFocus placeholder={t("Paste your API key here")} value={value} onChange={(e) => setValue(e.target.value)} />
									<button className="ob-btn primary" disabled={busy || value.trim().length < 20} type="submit">{busy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} {t("Add")}</button>
								</form>
								{error && <div className="ob-msg bad"><X size={15} /> {error}</div>}
								{added.map((a, i) => (
									<div key={i} className="ob-msg good"><Check size={15} /> {t('"{name}" added', { name: a })}</div>
								))}
								<button className="ob-link" onClick={() => call("shell:open", "https://create.roblox.com/dashboard/credentials")}><ExternalLink size={14} /> {t("Open the API Keys page in Creator Hub")}</button>
								<div className="ob-perms">
									<div className="ob-perms-title">{t("Permissions the API key needs")}{keys?.keys.length > 0 && <span className="ob-perms-count"> · {t("{ready} of {total} ready", { ready: [...PERMS.viewer, ...(role === "publisher" ? PERMS.publisher : [])].filter((p) => keys.capabilities[p.cap]?.available).length, total: PERMS.viewer.length + (role === "publisher" ? PERMS.publisher.length : 0) })}</span>}</div>
									{[...PERMS.viewer, ...(role === "publisher" ? PERMS.publisher : [])].map((p) => {
										const granted = !!keys?.capabilities[p.cap]?.available;
										return (
											<code key={p.text} className={granted ? "on" : ""} title={granted ? t("An added key has this permission") : t("No added key has this permission yet")}>
												{granted && <Check size={12} />} {t(p.text)}
											</code>
										);
									})}
									<div className="ob-fine" style={{ textAlign: "left", marginTop: 8 }}>{t("Add each of your games to every permission. For group games, your role's permissions in the group apply.")}</div>
								</div>
							</div>
							<div className="ob-unlock">
								<div className="ob-unlock-head">
									<span>{t("Unlocked features")}</span>
									<b>{ready} / {wanted.length}</b>
								</div>
								<div className={"ob-meter" + (ready > 0 ? " live" : "")}><span style={{ width: (wanted.length ? (ready / wanted.length) * 100 : 0) + "%" }} /></div>
								{wanted.map((f) => (
									<div key={f.id} data-feature={f.id} className={"ob-feature" + (has(f) ? " on" : "")}>
										<span className="ob-tick">{has(f) ? <Check size={14} /> : null}</span>
										{t(f.label)}
										{f.optional && <i>{t("optional")}</i>}
									</div>
								))}
								<div className="ob-safe"><ShieldCheck size={15} /> {t("The key is encrypted by your operating system and stored only on this computer, under this user account.")}</div>
							</div>
						</div>
						<Nav onBack={() => go(-1)} onNext={() => go(1)} nextLabel={ready === 0 ? t("Continue without a key") : t("Continue")} />
					</div>
				)}

				{step === "repo" && (
					<div className="ob-panel">
						<h2 className="ob-h2"><FolderOpen size={22} /> {t("Point to your shared repository")}</h2>
						<p className="ob-sub">{t("Publishing sends the current code on your computer to your places. It needs the repository and two small tools.")}</p>
						<ol className="ob-steps">
							<li><b>{t("Clone the repository")}</b><code>git clone --recurse-submodules &lt;{t("repository URL")}&gt;</code></li>
							<li>{tx("{step}, then run this in the repository folder", { step: <b>{t("Install Rokit")}</b> })}<code>rokit install</code><button className="ob-link" onClick={() => call("shell:open", "https://github.com/rojo-rbx/rokit/releases")}><ExternalLink size={14} /> {t("Download Rokit")}</button></li>
							<li><b>{t("Select the folder")}</b></li>
						</ol>
						<div className="ob-repo">
							<button className="ob-btn" onClick={chooseRepo}><FolderOpen size={16} /> {repo?.valid ? t("Change") : t("Select shared repository folder")}</button>
							<span className="ob-path">{repo?.path || t("not selected yet")}</span>
						</div>
						{repoError && <div className="ob-msg bad"><X size={15} /> {repoError}</div>}
						{repo?.valid && (
							<div className="ob-tools">
								{["git", "rojo", "lune"].map((tool) => (
									<span key={tool} className={"ob-tool" + (repo.tools?.[tool] ? " on" : " off")} title={repo.tools?.[tool] || t("not found")}>
										{repo.tools?.[tool] ? <Check size={13} /> : <X size={13} />} {tool}
									</span>
								))}
								<span className="ob-tool on"><Check size={13} /> {tn(repo.games.length, "{n} game folder", "{n} game folders")}</span>
								{repo.tools && (!repo.tools.rojo || !repo.tools.lune) && <div className="ob-msg bad" style={{ width: "100%" }}><X size={15} /> {tx("Run {command} in the repository folder, then select the folder again.", { command: <code>rokit install</code> })}</div>}
							</div>
						)}
						<Nav onBack={() => go(-1)} onNext={() => go(1)} nextLabel={repo?.valid ? t("Continue") : t("I'll select the folder later")} />
					</div>
				)}

				{step === "done" && (
					<div className="ob-center ob-finale">
						<div className="ob-logo-wrap small">
							<span className="ob-ring r1" />
							<span className="ob-ring r2" />
							<div className="ob-done"><Sparkles size={34} /></div>
						</div>
						<h1 className="ob-title small"><span className="ob-line"><span className="grad" style={{ animationDelay: "0.25s" }}>{ready > 0 ? t("You're all set") : t("Setup isn't finished")}</span></span></h1>
						<p className="ob-lead">{ready > 0 ? t("Everything your API key allows is unlocked.") : t("Without an API key you only see live player counts. You can add one anytime from the API keys page.")}</p>
						<div className="ob-summary">
							{wanted.map((f) => (
								<div key={f.id} className={"ob-feature" + (has(f) ? " on" : "")}>
									<span className="ob-tick">{has(f) ? <Check size={14} /> : null}</span>
									{t(f.label)}
									{!has(f) && <i>{f.optional ? t("optional") : t("missing key permission")}</i>}
								</div>
							))}
							{role === "publisher" && (
								<div className={"ob-feature" + (folderReady ? " on" : "")}>
									<span className="ob-tick">{folderReady ? <Check size={14} /> : null}</span>
									{t("Shared repository and tools")}
									{!(folderReady) && <i>{t("Set per game in Settings > Games")}</i>}
								</div>
							)}
						</div>
						<div className="ob-row">
							<button className="ob-btn" onClick={() => go(-1)}><ArrowLeft size={16} /> {t("Back")}</button>
							<button className="ob-btn primary big ob-cta now" onClick={finish}><span>{t("The stage is yours")}</span> <ArrowRight size={18} /></button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}

function Nav({ onBack, onNext, nextDisabled, nextLabel = t("Continue") }) {
	return (
		<div className="ob-nav">
			<button className="ob-btn ghost" onClick={onBack}><ArrowLeft size={16} /> {t("Back")}</button>
			<button className="ob-btn primary" onClick={onNext} disabled={nextDisabled}>{nextLabel} <ArrowRight size={16} /></button>
		</div>
	);
}
