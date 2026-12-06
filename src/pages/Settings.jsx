import React, { useState } from "react";
import { FolderOpen, Monitor, Moon, Sun, Volume2, Plus, Pencil, Upload, Download } from "lucide-react";
import { play } from "../sound.js";
import { useApp } from "../App.jsx";
import { call, useAsync } from "../api.js";
import { Card, Button, Badge, Field, Check, Async, Notice } from "../ui.jsx";
import { t, tn, tx } from "../i18n.js";
import UpdateCard from "./UpdateCard.jsx";

export default function Settings() {
	const { info, settings, setSettings, games, reloadInfo, showOnboarding, editGame } = useApp();
	const [repoError, setRepoError] = useState(null);
	const [linkResult, setLinkResult] = useState(null);
	const findFolders = async () => {
		setLinkResult(null);
		try {
			const r = await call("games:linkFolder");
			if (!r) return;
			const parts = [];
			if (r.linked.length) parts.push(t("Linked: {list}", { list: r.linked.map((x) => x.name).join(", ") }));
			if (r.unmatched.length) parts.push(t("No matching project found for: {list}. Use \"Choose folder\" on that game.", { list: r.unmatched.join(", ") }));
			if (!r.linked.length && !r.unmatched.length) parts.push(t("Every game already has a project folder."));
			setLinkResult({ tone: r.linked.length ? "good" : "warn", text: parts.join(" ") });
			reloadInfo();
		} catch (e) {
			setLinkResult({ tone: "bad", text: e.message });
		}
	};
	const [transfer, setTransfer] = useState(null); // içe / dışa aktarım sonucu
	const exportGames = async () => {
		try {
			const r = await call("games:export");
			if (r) setTransfer({ tone: "good", text: tn(r.games, "{n} game exported to {file}", "{n} games exported to {file}", { file: r.file }) });
		} catch (e) {
			setTransfer({ tone: "bad", text: e.message });
		}
	};
	const importGames = async () => {
		try {
			const r = await call("games:import");
			if (!r) return;
			const parts = [tn(r.added.length, "{n} game added", "{n} games added")];
			if (r.skipped.length) parts.push(t("{n} already in the list", { n: r.skipped.length }));
			if (r.failed.length) parts.push(t("could not add: {list}", { list: r.failed.join("; ") }));
			setTransfer({ tone: r.failed.length ? "warn" : "good", text: parts.join(" · ") });
		} catch (e) {
			setTransfer({ tone: "bad", text: e.message });
		}
	};
	const chooseRepo = async () => {
		setRepoError(null);
		try {
			if (await call("repo:choose")) reloadInfo();
		} catch (e) {
			setRepoError(e);
		}
	};
	const rs = info.repoStatus;
	const [rate, setRate] = useState(String(settings.devexRate));
	const [poll, setPoll] = useState(String(settings.pollMinutes));
	const themes = [
		{ value: "system", label: t("System"), icon: Monitor },
		{ value: "light", label: t("Light"), icon: Sun },
		{ value: "dark", label: t("Dark"), icon: Moon },
	];
	return (
		<div className="stack">
			<div className="page-head">
				<div className="grow">
					<h1>{t("Settings")}</h1>
				</div>
			</div>
			<div className="grid cols-2">
				<Card title={t("Appearance")}>
					<div className="row" style={{ marginBottom: 12 }}>
						<span className="grow t2">{t("Language")}</span>
						<div className="seg">
							<button className={!settings.language || settings.language === "system" ? "active" : ""} onClick={() => setSettings({ language: "system" })}>{t("System")}</button>
							<button className={settings.language === "en" ? "active" : ""} onClick={() => setSettings({ language: "en" })}>English</button>
							<button className={settings.language === "tr" ? "active" : ""} onClick={() => setSettings({ language: "tr" })}>Türkçe</button>
						</div>
					</div>
					<div className="row" style={{ marginBottom: 12 }}>
						<span className="grow t2">{t("Design style")}</span>
						<div className="seg">
							<button className={settings.overviewStyle === "classic" ? "active" : ""} onClick={() => setSettings({ overviewStyle: "classic" })}>{t("Classic")}</button>
							<button className={settings.overviewStyle !== "classic" ? "active" : ""} onClick={() => setSettings({ overviewStyle: "street" })}>{t("Street")}</button>
						</div>
					</div>
					<div className="grid cols-3">
						{themes.map((th) => (
							<button key={th.value} className={"card stat" + (settings.theme === th.value ? " selected" : "")} style={{ cursor: "pointer", textAlign: "center" }} onClick={() => setSettings({ theme: th.value })}>
								<th.icon size={22} />
								<div style={{ marginTop: 6, fontWeight: 600 }}>{th.label}</div>
							</button>
						))}
					</div>
				</Card>
				<Card title={t("Rates and sampling")}>
					<div className="stack">
						<Field label={t("DevEx rate ($ / R$)")} help={t("Revenue is converted to dollars at this rate.")}>
							<input className="input num" value={rate} onChange={(e) => setRate(e.target.value)} onBlur={() => Number(rate) > 0 && setSettings({ devexRate: Number(rate) })} />
						</Field>
						<Field label={t("Live player sampling (minutes)")} help={t("While the app is open, the current player count is recorded at this interval.")}>
							<input className="input num" value={poll} onChange={(e) => setPoll(e.target.value.replace(/[^0-9]/g, ""))} onBlur={() => Number(poll) > 0 && setSettings({ pollMinutes: Number(poll) })} />
						</Field>
						<Check checked={settings.runCheckBeforeRelease} onChange={(v) => setSettings({ runCheckBeforeRelease: v })}>{t("Run code checks before publishing by default")}</Check>
					</div>
				</Card>
			</div>
			<UpdateCard />
			<Card title={t("Notifications")} hint={t("while the app is running; also works in the background or minimized")}>
				<div className="grid cols-2">
					<div className="stack">
						<div style={{ fontWeight: 650 }}>{t("New sale")}</div>
						<Check checked={settings.saleNotifications !== false} onChange={(v) => setSettings({ saleNotifications: v })}>{t("Show notification")}</Check>
						<div className="row">
							<div className="grow"><Check checked={settings.saleSound !== false} onChange={(v) => setSettings({ saleSound: v })}>{t("Play sound (cash register bell)")}</Check></div>
							<Button icon={Volume2} onClick={() => play("sale")}>{t("Preview")}</Button>
						</div>
					</div>
					<div className="stack">
						<div style={{ fontWeight: 650 }}>{t("Player peak")}</div>
						<Check checked={settings.peakNotifications !== false} onChange={(v) => setSettings({ peakNotifications: v })}>{t("Show notification")}</Check>
						<div className="row">
							<div className="grow"><Check checked={settings.peakSound !== false} onChange={(v) => setSettings({ peakSound: v })}>{t("Play sound (four rising notes)")}</Check></div>
							<Button icon={Volume2} onClick={() => play("peak")}>{t("Preview")}</Button>
						</div>
					</div>
				</div>
				<div className="muted" style={{ fontSize: 12, marginTop: 10 }}>{t("Peak: when a game's current player count passes its 24-hour high (at least 10 players; at most once every 5 minutes while climbing).")}</div>
			</Card>
			<Card title={t("Games")} hint={t("saved on this computer")} actions={<><Button icon={Upload} title={t("Import a game list shared by a teammate")} onClick={importGames}>{t("Import")}</Button><Button icon={Download} disabled={games.length === 0} title={t("Save the game list to a file to share with your team (project folders are not included)")} onClick={exportGames}>{t("Export")}</Button><Button icon={Plus} onClick={() => editGame()}>{t("Add game")}</Button></>}>
				<div className="stack">
					{transfer && <Notice tone={transfer.tone}>{transfer.text}</Notice>}
					{games.map((g) => <GameRow key={g.id} game={g} onEdit={() => editGame(g)} />)}
					{games.length === 0 && <div className="muted">{t("No games added yet")}</div>}
				</div>
			</Card>
			<Card title={t("Project folders")} hint={t("only needed to publish from Backlot and for the event calendar")} actions={<Button icon={FolderOpen} onClick={findFolders}>{t("Find projects in a folder")}</Button>}>
				<div className="stack">
					<div className="t2">{t("Pick the folder where your game code lives. It can be one game's repository or a folder that holds several games: Backlot finds the Rojo projects inside and links each game to its own. You can also choose a folder per game in the list above.")}</div>
					{linkResult && <Notice tone={linkResult.tone}>{linkResult.text}</Notice>}
					{games.length > 0 && (
						<div className="row wrap" style={{ gap: 6 }}>
							<Badge tone={games.every((g) => g.dir || (rs.valid && rs.games.includes(g.id))) ? "good" : ""}>{t("{found} / {total} games linked", { found: games.filter((g) => g.dir || (rs.valid && rs.games.includes(g.id))).length, total: games.length })}</Badge>
						</div>
					)}
					{info.repo && games.some((g) => g.folder && !g.dir) && (
						<div className="row wrap muted" style={{ fontSize: 12.5 }}>
							<span>{t("Shared repository")}:</span>
							<span className="mono selectable ellipsis grow">{info.repo}</span>
							{["rojo", "lune", "git"].map((tool) => (
								<Badge key={tool} tone={rs.tools?.[tool] ? "good" : "bad"} title={rs.tools?.[tool] || t("not found")}>{tool} {rs.tools?.[tool] ? "✓" : t("not installed")}</Badge>
							))}
							<Button size="small" variant="ghost" onClick={chooseRepo}>{t("Change")}</Button>
						</div>
					)}
					{repoError && <Notice tone="bad">{repoError.message}</Notice>}
					<Notice tone="info" title={t("To publish you also need")}>
						{tx("{rokit} with {rojo} and {lune} in the project's {file} (or in a parent folder), and the project in a git repository.", { rokit: <a className="link" onClick={() => call("shell:open", "https://github.com/rojo-rbx/rokit/releases")}>Rokit</a>, rojo: <span className="mono">rojo</span>, lune: <span className="mono">lune</span>, file: <span className="mono">rokit.toml</span> })}
					</Notice>
				</div>
			</Card>
			<Card title={t("App data")}>
				<dl className="kv">
					<dt>{t("Folder")}</dt><dd className="mono selectable">{info.data}</dd>
				</dl>
				<div className="row" style={{ marginTop: 12 }}>
					<Button icon={FolderOpen} onClick={() => call("shell:open", "data")}>{t("Open data folder")}</Button>
					<Button onClick={showOnboarding}>{t("Show setup again")}</Button>
				</div>
				<div className="muted" style={{ fontSize: 12, marginTop: 10 }}>{t("The data folder holds release backups (last 5 per place), release history, the live player log and imported sales exports. It is not tracked by git.")}</div>
			</Card>
		</div>
	);
}

function GameRow({ game, onEdit }) {
	const check = useAsync(() => call("registry:check", game.id), [game.id, game.dir]);
	const [dirError, setDirError] = useState(null);
	return (
		<div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 12 }}>
			<div className="row wrap">
				<b>{game.name}</b>
				<span className="mono muted selectable ellipsis" title={game.dir || game.folder || ""}>{game.dir || game.folder || t("no project folder")} · universe {game.universeId}</span>
				<span className="grow" />
				<Async state={check} rows={1}>
					{(c) => (c.issues.filter((i) => i.level !== "info").length === 0 ? <Badge tone="good">{t("registry, code and Roblox in sync")}</Badge> : <Badge tone="warn">{tn(c.issues.length, "{n} difference", "{n} differences")}</Badge>)}
				</Async>
				<Button size="small" icon={FolderOpen} onClick={() => call("games:chooseDir", game.id).then(() => setDirError(null)).catch(setDirError)}>{game.dir ? t("Change folder") : t("Choose folder")}</Button>
				<Button size="small" icon={Pencil} onClick={onEdit}>{t("Edit")}</Button>
			</div>
			{dirError && <Notice tone="bad">{dirError.message}</Notice>}
			<div className="row wrap" style={{ gap: 5, marginTop: 8 }}>
				{game.places.map((p) => <Badge key={p.key} title={p.placeId + " · " + p.project}>{p.name}</Badge>)}
			</div>
			{check.data?.issues.map((i, n) => (
				<div key={n} className="t2" style={{ marginTop: 6, fontSize: 12.5 }}>
					<Badge tone={i.level === "error" ? "bad" : i.level === "warn" ? "warn" : ""}>{i.level === "error" ? t("error") : i.level === "warn" ? t("warning") : t("info")}</Badge> {i.text}
				</div>
			))}
		</div>
	);
}
