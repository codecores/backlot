import React, { useEffect, useMemo, useState } from "react";
import { Rocket, FlaskConical, UploadCloud, GitCommitHorizontal, ChevronDown, ChevronRight, ShieldCheck, KeyRound } from "lucide-react";
import { useApp } from "../../App.jsx";
import { call, onEvent, useAsync } from "../../api.js";
import { Card, Button, Badge, Notice, Check, Modal, Async, Refresh, Field } from "../../ui.jsx";
import { ago, int } from "../../format.js";
import { t, tn, tx, getLanguage } from "../../i18n.js";

const STEPS = ["download", "merge", "verify", "upload"];
const STEP_TEXT = { download: "downloading", merge: "merging code", verify: "verifying", upload: "uploading" };

export default function Release({ game }) {
	const { settings, go } = useApp();
	const plan = useAsync(() => call("release:plan", game.id), [game.id]);
	const lastDry = useAsync(() => call("release:lastDry", game.id), [game.id]);
	const [selected, setSelected] = useState(() => new Set(game.places.filter((p) => !p.hidden).map((p) => p.key)));
	const [check, setCheck] = useState(settings.runCheckBeforeRelease);
	const [restart, setRestart] = useState(false);
	const [note, setNote] = useState("");
	const [running, setRunning] = useState(null); // "dry" | "saved" | "published"
	const [progress, setProgress] = useState({}); // key -> { step, status, message, data }
	const [global, setGlobal] = useState([]); // genel adımlar (kontrol, derleme)
	const [confirm, setConfirm] = useState(null);
	const [open, setOpen] = useState(null);
	const [error, setError] = useState(null);

	useEffect(
		() =>
			onEvent((e) => {
				if (e.type !== "release" || e.gameId !== game.id) return;
				if (e.place) setProgress((p) => ({ ...p, [e.place]: { step: e.step, status: e.status, message: e.message, data: e.data ?? p[e.place]?.data } }));
				else if (e.step !== "finished") setGlobal((g) => [...g.filter((x) => x.step !== e.step), { step: e.step, status: e.status, message: e.message, output: e.data?.output }]);
			}),
		[game.id],
	);

	// Son deneme sonucu (uygulama yeniden açılınca da görünsün)
	const results = useMemo(() => {
		const out = {};
		for (const p of lastDry.data?.places ?? []) out[p.key] = { step: "done", status: p.status === "failed" ? "failed" : "ok", message: p.status === "failed" ? p.error : t("Ready (dry run: nothing uploaded)"), data: p, stale: lastDry.data.time };
		return { ...out, ...progress };
	}, [lastDry.data, progress, getLanguage()]);

	const start = async (mode) => {
		setConfirm(null);
		setError(null);
		setRunning(mode);
		setProgress({});
		setGlobal([]);
		try {
			await call("release:run", { gameId: game.id, placeKeys: [...selected], mode, check, restart: restart && mode === "published", note });
		} catch (e) {
			setError(e);
		}
		setRunning(null);
		plan.reload();
	};

	const toggle = (key) => setSelected((s) => {
		const n = new Set(s);
		n.has(key) ? n.delete(key) : n.add(key);
		return n;
	});

	return (
		<Async state={plan} rows={5}>
			{(p) => {
				const places = game.places;
				const chosen = places.filter((x) => selected.has(x.key));
				const blocked = !p.canDownload || !p.tools.rojo || !p.tools.lune;
				return (
					<div className="stack">
						{!p.canDownload && (
							<Notice tone="bad" title={t("No permission to download places")} action={<Button size="small" icon={KeyRound} onClick={() => go("keys")}>{t("API keys")}</Button>}>
								{tx("Downloading the place from the cloud requires an API key with the {scope} permission.", { scope: <span className="mono">legacy-asset: manage</span> })}
							</Notice>
						)}
						{!p.canPublish && (
							<Notice tone="warn" title={t("No API key with publish permission")} action={<Button size="small" icon={KeyRound} onClick={() => go("keys")}>{t("How to add one")}</Button>}>
								{tx("For now only the {preview} dry run works: the place is downloaded, the code is merged and verified, but nothing is uploaded. To publish, add the {scope} permission to an API key.", { preview: <b>{t("\"Preview changes\"")}</b>, scope: <span className="mono">universe-places: write</span> })}
							</Notice>
						)}
						{(!p.tools.rojo || !p.tools.lune) && (
							<Notice tone="bad" title={t("Missing tools: {tools}", { tools: ["rojo", "lune"].filter((x) => !p.tools[x]).join(", ") })}>
								{tx("Run {cmd} in the repository root (install Rokit first if it is missing). Without these tools the code cannot be built and merged.", { cmd: <span className="mono">rokit install</span> })}
							</Notice>
						)}
						{p.remote.known && p.remote.behind > 0 && (
							<Notice tone="bad" title={tn(p.remote.behind, "Your code is behind: the remote has {n} commit you don't have", "Your code is behind: the remote has {n} commits you don't have")}>
								{tx("Publishing sends the code on this computer. If you publish now, these changes are reverted in the live game. First run {cmd} in the project folder, then refresh this page.", { cmd: <span className="mono">git pull --recurse-submodules</span> })}
								<div className="log" style={{ marginTop: 8 }}>{p.remote.commits.map((c) => c.hash + "  " + c.subject + "  (" + c.author + ", " + ago(c.date) + ")").join("\n")}{p.remote.behind > p.remote.commits.length ? "\n" + tn(p.remote.behind - p.remote.commits.length, "… +{n} more commit", "… +{n} more commits") : ""}</div>
							</Notice>
						)}
						{p.studioRunning && (
							<Notice tone="warn" title={t("Roblox Studio is open")}>
								{tx("If a place you are publishing is open in Studio, save it with {key} and close it first. A Studio session left open overwrites the uploaded version when it is saved later, and unsaved map changes are not included in the release.", { key: <b>Ctrl+S</b> })}
							</Notice>
						)}

						<Card
							title={t("Code to send")}
							actions={<Refresh onClick={plan.reload} loading={plan.loading} />}
						>
							<div className="row wrap">
								<GitCommitHorizontal size={16} className="muted" />
								<span className="mono selectable">{p.git.hash}</span>
								<span className="grow ellipsis" title={p.git.subject}>{p.git.subject}</span>
								<span className="muted">{p.git.branch} · {ago(p.git.date)}</span>
								{p.git.dirtyCount > 0 ? <Badge tone="warn">{tn(p.git.dirtyCount, "{n} uncommitted file", "{n} uncommitted files")}</Badge> : <Badge tone="good">{t("clean")}</Badge>}
								{p.remote.known ? (
									p.remote.behind > 0 ? <Badge tone="bad" title={p.remote.ref}>{tn(p.remote.behind, "{n} commit behind", "{n} commits behind")}</Badge> : p.remote.ahead > 0 ? <Badge tone="info" title={t("These commits exist only on this computer: {ref}", { ref: p.remote.ref })}>{t("{n} unpushed", { n: p.remote.ahead })}</Badge> : <Badge tone="good" title={p.remote.ref}>{t("in sync with remote")}</Badge>
								) : <Badge title={p.remote.reason}>{t("remote unknown")}</Badge>}
								{p.remote.known && !p.remote.fetched && <Badge tone="warn" title={t("git fetch failed: compared against stale data")}>{t("not fetched")}</Badge>}
							</div>
							{p.git.dirtyCount > 0 && (
								<details style={{ marginTop: 10 }}>
									<summary className="muted" style={{ cursor: "pointer" }}>{t("Working tree changes are published too (the code on disk is sent). Show files")}</summary>
									<div className="log" style={{ marginTop: 8 }}>{p.git.dirty.map((d) => d.state.padEnd(3) + d.file).join("\n")}</div>
								</details>
							)}
						</Card>

						<Card
							title={t("Places")}
							hint={t("{n} of {total} selected", { n: chosen.length, total: places.length })}
							actions={
								<div className="row">
									<button className="link" onClick={() => setSelected(new Set(places.map((x) => x.key)))}>{t("All")}</button>
									<button className="link" onClick={() => setSelected(new Set())}>{t("None")}</button>
								</div>
							}
							bodyClass=""
						>
							<table className="table">
								<thead>
									<tr>
										<th style={{ width: 28 }} />
										<th>{t("Place")}</th>
										<th>{t("Last upload")}</th>
										<th>{t("Code diff")}</th>
										<th>{t("Place verification")}</th>
										<th style={{ width: 210 }}>{t("Status")}</th>
									</tr>
								</thead>
								<tbody>
									{places.map((place) => {
										const r = results[place.key];
										const d = r?.data?.diff, v = r?.data?.verify;
										const last = p.lastByPlace[place.key];
										const isOpen = open === place.key;
										return (
											<React.Fragment key={place.key}>
												<tr>
													<td><input type="checkbox" style={{ accentColor: "var(--accent)", width: 16, height: 16 }} checked={selected.has(place.key)} disabled={!!running} onChange={() => toggle(place.key)} /></td>
													<td>
														<div className="row" style={{ gap: 7 }}>
															<button className="btn ghost small icon" onClick={() => setOpen(isOpen ? null : place.key)} disabled={!d} title={t("Details")}>{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
															<div>
																<div style={{ fontWeight: 600 }}>{place.name} {place.hidden && <Badge>{t("hidden")}</Badge>} {place.root && <Badge tone="accent">{t("start place")}</Badge>}</div>
																<div className="mono muted selectable">{place.placeId} · {place.project}</div>
															</div>
														</div>
													</td>
													<td className="t2">{last ? <span title={last.commit}>{ago(last.time)} · {last.mode === "published" ? t("published") : t("saved draft")}{last.version ? " v" + last.version : ""}</span> : <span className="muted">{t("none from this app")}</span>}</td>
													<td className="num">
														{d ? (
															d.added.length + d.changed.length + d.removed.length === 0 ? <Badge tone="good">{t("up to date")}</Badge> : (
																<span title={t("scripts added / changed / removed")}>
																	<Badge tone="info">{t("{n} changed", { n: d.changed.length })}</Badge>{" "}
																	{d.added.length > 0 && <Badge tone="good">+{d.added.length}</Badge>} {d.removed.length > 0 && <Badge tone="bad">−{d.removed.length}</Badge>}
																</span>
															)
														) : <span className="muted">–</span>}
													</td>
													<td>
														{v ? (v.ok ? <Badge tone="good" icon={ShieldCheck} title={tn(v.values, "{n} value compared", "{n} values compared", { n: int(v.values) })}>{tn(v.instances, "{n} instance identical", "{n} instances identical", { n: int(v.instances) })}</Badge> : <Badge tone="bad">{tn(v.problems.length, "{n} problem", "{n} problems")}</Badge>) : <span className="muted">–</span>}
													</td>
													<td><PlaceStatus r={r} running={running && selected.has(place.key)} /></td>
												</tr>
												{isOpen && d && (
													<tr>
														<td />
														<td colSpan={5} style={{ background: "var(--raised)" }}>
															<PlaceDetail d={d} v={v} />
														</td>
													</tr>
												)}
											</React.Fragment>
										);
									})}
								</tbody>
							</table>
						</Card>

						{global.length > 0 && (
							<Card title={t("Preparation")}>
								<div className="stack" style={{ gap: 8 }}>
									{global.map((g) => (
										<div key={g.step}>
											<div className="row">
												<Badge tone={g.status === "ok" ? "good" : g.status === "failed" ? "bad" : "accent"}>{g.status === "ok" ? t("done") : g.status === "failed" ? t("error") : t("running")}</Badge>
												<span>{g.message}</span>
											</div>
											{g.status === "failed" && g.output && <div className="log" style={{ marginTop: 8 }}>{g.output}</div>}
										</div>
									))}
								</div>
							</Card>
						)}
						{error && <Notice tone="bad" title={t("Could not start the release")}>{error.message}</Notice>}

						<Card title={t("Send to Roblox")}>
							<div className="stack">
								<div className="row wrap" style={{ gap: 22 }}>
									<Check checked={check} onChange={setCheck} disabled={!!running}>{t("Run code checks first (selene, stylua, luau-lsp)")}</Check>
									<Check checked={restart} onChange={setRestart} disabled={!!running || !p.canRestart} title={p.canRestart ? "" : t("No API key with the universe: write permission")}>{t("Restart servers after publishing")}</Check>
								</div>
								<Field label={t("Note (optional)")} help={t("Saved to the release history.")}>
									<input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("e.g. new map music, 2x product")} disabled={!!running} />
								</Field>
								<div className="row wrap">
									<Button icon={FlaskConical} busy={running === "dry"} disabled={!!running || blocked || !chosen.length} onClick={() => start("dry")}>{t("Preview changes (dry run, nothing is uploaded)")}</Button>
									<div className="grow" />
									<Button icon={UploadCloud} busy={running === "saved"} disabled={!!running || blocked || !p.canPublish || !chosen.length} onClick={() => setConfirm("saved")} title={t("Not sent to players; visible when you open the place in Studio")}>{t("Upload saved draft")}</Button>
									<Button variant="primary" icon={Rocket} busy={running === "published"} disabled={!!running || blocked || !p.canPublish || !chosen.length} onClick={() => setConfirm("published")}>{tn(chosen.length, "Publish {n} place", "Publish {n} places")}</Button>
								</div>
								<div className="muted" style={{ fontSize: 12 }}>
									{t("For each place: the place is downloaded from the cloud → only the folders managed by Rojo are replaced with the current code → every instance outside the code is separately verified to be unchanged → a backup is taken → the place is uploaded. A place that fails verification is not uploaded.")}
								</div>
							</div>
						</Card>

						{confirm && (
							<Modal
								title={confirm === "published" ? t("Publish to players") : t("Upload saved draft")}
								onClose={() => setConfirm(null)}
								footer={
									<>
										<Button onClick={() => setConfirm(null)}>{t("Cancel")}</Button>
										<Button variant={confirm === "published" ? "primary" : ""} icon={confirm === "published" ? Rocket : UploadCloud} onClick={() => start(confirm)}>{confirm === "published" ? t("Yes, publish") : t("Upload")}</Button>
									</>
								}
							>
								<div className="stack">
									<div>
										<b>{game.name}</b> · <span className="mono">{p.git.hash}</span> {p.git.subject}
									</div>
									<div className="row wrap">{chosen.map((c) => <Badge key={c.key} tone="accent">{c.name}</Badge>)}</div>
									{confirm === "published" ? (
										<Notice tone="warn" title={t("This goes to players")}>{restart ? t("New servers start with this version. Running servers are restarted. To roll back, use Creator Hub > Version History or the backup kept by the app.") : t("New servers start with this version. Running servers stay on the old version (until they close on their own). To roll back, use Creator Hub > Version History or the backup kept by the app.")}</Notice>
									) : (
										<Notice tone="info">{t("A saved draft is not sent to players. You can open the place in Studio to check the map and the code, then publish from Studio or from here.")}</Notice>
									)}
									{confirm === "published" && p.downloadReturns === "unknown" && <Notice tone="warn" title={t("Upload a saved draft before the first publish")}>{t("Whether Roblox's download endpoint returns the \"last save\" or the \"last publish\" has not been measured yet. Once a saved draft is uploaded, the app measures this itself. If you publish before that, map changes you saved in Studio but did not publish may be left behind.")}</Notice>}
									{confirm === "published" && p.downloadReturns === "published" && <Notice tone="warn" title={t("The place is taken from the last PUBLISHED version")}>{t("If you have map changes saved in Studio but not published, publish from Studio first; otherwise they are not included in this release.")}</Notice>}
									{p.remote.known && p.remote.behind > 0 && <Notice tone="bad" title={tn(p.remote.behind, "Your code is {n} commit behind", "Your code is {n} commits behind")}>{t("You don't have these changes from the remote; if you publish, they are reverted in the live game. Running git pull first is recommended.")}</Notice>}
									{p.git.dirtyCount > 0 && <Notice tone="warn">{tn(p.git.dirtyCount, "{n} uncommitted file will be sent too.", "{n} uncommitted files will be sent too.")}</Notice>}
									{p.studioRunning && <Notice tone="warn">{t("Roblox Studio is open: if these places are open in Studio, save and close them first.")}</Notice>}
								</div>
							</Modal>
						)}
					</div>
				);
			}}
		</Async>
	);
}

function PlaceStatus({ r, running }) {
	if (!r) return running ? <span className="muted">{t("queued")}</span> : <span className="muted">–</span>;
	if (r.step === "done") {
		return (
			<div>
				<Badge tone={r.status === "ok" ? "good" : "bad"}>{r.status === "ok" ? (r.data?.status === "uploaded" ? t("uploaded") : t("ready")) : t("error")}</Badge>
				<div className={r.status === "ok" ? "muted" : ""} style={{ fontSize: 12, marginTop: 3, color: r.status === "ok" ? undefined : "var(--bad)" }} title={r.message}>
					{r.status === "ok" ? (r.stale ? t("dry run · {when}", { when: ago(r.stale) }) : r.message) : r.message}
				</div>
			</div>
		);
	}
	const at = STEPS.indexOf(r.step);
	return (
		<div>
			<div className="steps">
				{STEPS.map((s, i) => (
					<span key={s} className={"step-pip " + (i < at ? "done" : i === at ? "run" : "")} />
				))}
			</div>
			<div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{STEP_TEXT[r.step] ? t(STEP_TEXT[r.step]) : r.message}</div>
		</div>
	);
}

function PlaceDetail({ d, v }) {
	const list = (title, items, tone) =>
		items.length > 0 && (
			<div>
				<div className="row" style={{ marginBottom: 4 }}><Badge tone={tone}>{title} · {items.length}</Badge></div>
				<div className="mono selectable t2" style={{ columns: 2, columnGap: 24 }}>{items.map((s) => <div key={s} className="ellipsis" title={s}>{s.replace(/^\//, "")}</div>)}</div>
			</div>
		);
	return (
		<div className="stack" style={{ gap: 12, padding: "4px 0" }}>
			{d.added.length + d.changed.length + d.removed.length === 0 && <span className="t2">{t("The code in this place matches the code on disk; publishing changes nothing.")}</span>}
			{list(t("Changed scripts"), d.changed, "info")}
			{list(t("New scripts"), d.added, "good")}
			{list(t("Removed scripts"), d.removed, "bad")}
			{list(t("Created instances"), d.created, "accent")}
			{list(t("Removed duplicates"), d.duplicatesRemoved, "warn")}
			{list(t("Warnings"), d.warnings, "warn")}
			<div className="muted" style={{ fontSize: 12 }}>
				{[
					tn(d.unchanged, "{n} script unchanged", "{n} scripts unchanged"),
					tn(d.managed, "{n} folder from Rojo", "{n} folders from Rojo"),
					v && t("verification: {instances} instances, {values} values compared (including {refs} instance references)", { instances: int(v.instances), values: int(v.values), refs: int(v.refs ?? 0) }),
					v?.migrated?.length ? tn(v.migrated.length, "{n} property migrated to the new format", "{n} properties migrated to the new format") : null,
					v?.relaxed?.length ? t("cache rounding: {list}", { list: v.relaxed.join(", ") }) : null,
				].filter(Boolean).join(" · ")}
			</div>
			{v && !v.ok && <div className="log" style={{ color: "var(--bad)" }}>{v.problems.join("\n")}</div>}
		</div>
	);
}
