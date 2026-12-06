import React, { useEffect, useState } from "react";
import { CalendarClock, Plus, Pencil, Trash2, FileDiff, Zap } from "lucide-react";
import { useApp } from "../../App.jsx";
import { call, useAsync } from "../../api.js";
import { Card, Button, Badge, Notice, Modal, Async, Field, Empty, DiffView } from "../../ui.jsx";
import { until, dateTime } from "../../format.js";
import { t, tn, tx } from "../../i18n.js";

const pad = (n) => String(n).padStart(2, "0");
// <input type="datetime-local"> yerel saatle çalışır (bilgisayarın saat dilimi)
const toLocalInput = (epoch) => {
	const d = new Date(epoch * 1000);
	return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
};
const fromLocalInput = (s) => Math.round(new Date(s).getTime() / 1000);
const utc = (epoch) => new Date(epoch * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default function Events({ game }) {
	const { go } = useApp();
	const data = useAsync(() => call("events:read", game.id), [game.id]);
	const [entries, setEntries] = useState(null);
	const [editing, setEditing] = useState(null); // { index, entry }
	const [preview, setPreview] = useState(null);
	const [error, setError] = useState(null);
	const [saved, setSaved] = useState(false);
	const [, tick] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => tick((x) => x + 1), 30000);
		return () => clearInterval(timer);
	}, []);
	useEffect(() => {
		if (data.data) setEntries(data.data.entries.map(({ state, ...e }) => e));
	}, [data.data]);

	const dirty = data.data && entries && JSON.stringify(entries) !== JSON.stringify(data.data.entries.map(({ state, ...e }) => e));
	const now = Date.now() / 1000;
	const stateOf = (e) => (now >= e.endsAt ? "past" : now >= e.startsAt ? "live" : "upcoming");

	const openPreview = async () => {
		setError(null);
		try {
			setPreview(await call("events:preview", { gameId: game.id, entries }));
		} catch (e) {
			setError(e);
		}
	};
	const apply = async () => {
		try {
			await call("events:apply", { gameId: game.id, entries });
			setPreview(null);
			setSaved(true);
			data.reload();
		} catch (e) {
			setError(e);
			setPreview(null);
		}
	};

	return (
		<Async state={data} rows={4}>
			{(d) => {
				if (!d.supported) return <Notice tone="info" title={t("This game has no Admin Abuse schedule")}>{tx("{config} was not found in {file}.", { file: <span className="mono">{d.file}</span>, config: <span className="mono">Config.ADMIN_ABUSE.schedule</span> })}</Notice>;
				const list = [...(entries ?? [])].map((e, index) => ({ e, index })).sort((a, b) => a.e.startsAt - b.e.startsAt);
				const next = list.find((x) => stateOf(x.e) !== "past");
				return (
					<div className="stack">
						<Notice tone="info" title={t("How Admin Abuse works")}>
							{tx("The schedule lives in the game's code ({file}): each server works out the time itself, and a countdown appears in the game {days} days before the start. Changes made here are written to the file; to reach players they must be sent from the {tab} tab.", { file: <span className="mono">{d.file}</span>, days: d.countdownDays, tab: <button className="link" onClick={() => go("game", { gameId: game.id, tab: "release" })}>{t("Release")}</button> })}
						</Notice>
						{saved && !dirty && <Notice tone="good" title={t("Written to Config")}>{t("The change is on disk. It is not committed or published: send it from the Release tab.")}</Notice>}
						{error && <Notice tone="bad" title={t("Error")}>{error.message}</Notice>}

						{next && (
							<div className="card stat">
								<div className="stat-label"><Zap size={14} />{stateOf(next.e) === "live" ? t("Live now") : t("Next event")}</div>
								<div className="stat-value">{next.e.id}</div>
								<div className="stat-foot">{stateOf(next.e) === "live" ? t("ends in {time}", { time: until(next.e.endsAt * 1000) }) : t("starts in {time}", { time: until(next.e.startsAt * 1000) })} · {dateTime(new Date(next.e.startsAt * 1000).toISOString())}</div>
							</div>
						)}

						<Card
							title={t("Schedule")}
							hint={tn(list.length, "{n} event", "{n} events")}
							actions={
								<div className="row">
									{dirty && <Button icon={FileDiff} variant="primary" onClick={openPreview}>{t("Review diff and write")}</Button>}
									{dirty && <Button onClick={() => setEntries(d.entries.map(({ state, ...e }) => e))}>{t("Revert")}</Button>}
									<Button icon={Plus} onClick={() => setEditing({ index: -1, entry: defaults(d) })}>{t("Add event")}</Button>
								</div>
							}
						>
							{list.length === 0 ? (
								<Empty icon={CalendarClock}>{t("No events scheduled. A 30-60 minute Admin Abuse before an update brings a planned player peak.")}</Empty>
							) : (
								<table className="table">
									<thead>
										<tr><th>{t("Event")}</th><th>{t("Start (local)")}</th><th>{t("Duration")}</th><th>{t("Multipliers")}</th><th>{t("Status")}</th><th /></tr>
									</thead>
									<tbody>
										{list.map(({ e, index }) => {
											const s = stateOf(e);
											return (
												<tr key={e.id + index}>
													<td><b>{e.id}</b></td>
													<td>{dateTime(new Date(e.startsAt * 1000).toISOString())}<div className="muted mono">{utc(e.startsAt)}</div></td>
													<td className="num">{t("{m} min", { m: Math.round((e.endsAt - e.startsAt) / 60) })}</td>
													<td><div className="row wrap" style={{ gap: 5 }}>{Object.entries(e.multipliers).map(([k, v]) => <Badge key={k} tone="accent">{k} ×{v}</Badge>)}{Object.keys(e.multipliers).length === 0 && <span className="muted">{t("none")}</span>}</div></td>
													<td><Badge tone={s === "live" ? "good" : s === "upcoming" ? "info" : ""}>{s === "live" ? t("in progress") : s === "upcoming" ? t("in {time}", { time: until(e.startsAt * 1000) }) : t("ended")}</Badge></td>
													<td className="r">
														<div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
															<Button size="small" icon={Pencil} onClick={() => setEditing({ index, entry: e })} title={t("Edit")} />
															<Button size="small" icon={Trash2} onClick={() => setEntries((x) => x.filter((_, i) => i !== index))} title={t("Remove")} />
														</div>
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							)}
						</Card>

						{editing && (
							<EditEvent
								initial={editing.entry}
								knownKeys={d.knownKeys}
								isNew={editing.index < 0}
								onClose={() => setEditing(null)}
								onSave={(entry) => {
									setEntries((x) => (editing.index < 0 ? [...x, entry] : x.map((old, i) => (i === editing.index ? entry : old))));
									setEditing(null);
									setSaved(false);
								}}
							/>
						)}
						{preview && (
							<Modal
								wide
								title={t("Config change")}
								onClose={() => setPreview(null)}
								footer={<><Button onClick={() => setPreview(null)}>{t("Cancel")}</Button><Button variant="primary" disabled={!preview.changed} onClick={apply}>{t("Write to file")}</Button></>}
							>
								<div className="stack">
									<div className="muted">{tx("{file} · line {line}", { file: <span className="mono">{game.folder}/{preview.file}</span>, line: preview.line })}</div>
									{preview.changed ? <DiffView removed={preview.removed} added={preview.added} /> : <Notice>{t("No changes")}</Notice>}
									<Notice tone="warn">{t("This is written to the file; it is not committed or published. To reach players, send it from the Release tab.")}</Notice>
								</div>
							</Modal>
						)}
					</div>
				);
			}}
		</Async>
	);
}

// Varsayılan: gelecek cumartesi 18:00 (yerel), 60 dakika
function defaults(d) {
	const day = new Date();
	day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7 || 7));
	day.setHours(18, 0, 0, 0);
	const startsAt = Math.round(day.getTime() / 1000);
	const multipliers = {};
	for (const k of d.knownKeys) multipliers[k] = 2;
	return { id: "", startsAt, endsAt: startsAt + 3600, multipliers };
}

function EditEvent({ initial, knownKeys, isNew, onClose, onSave }) {
	const [id, setId] = useState(initial.id);
	const [start, setStart] = useState(toLocalInput(initial.startsAt));
	const [minutes, setMinutes] = useState(String(Math.round((initial.endsAt - initial.startsAt) / 60)));
	const [mult, setMult] = useState(() => {
		const m = {};
		for (const k of new Set([...knownKeys, ...Object.keys(initial.multipliers)])) m[k] = initial.multipliers[k] != null ? String(initial.multipliers[k]) : "";
		return m;
	});
	const startsAt = fromLocalInput(start);
	const valid = /^[A-Za-z][A-Za-z0-9_]*$/.test(id) && Number.isFinite(startsAt) && Number(minutes) > 0;
	const save = () => {
		const multipliers = {};
		for (const [k, v] of Object.entries(mult)) if (v !== "" && Number(v) > 0) multipliers[k] = Number(v);
		onSave({ id, startsAt, endsAt: startsAt + Math.round(Number(minutes) * 60), multipliers });
	};
	return (
		<Modal title={isNew ? t("Add event") : t("Edit event")} onClose={onClose} footer={<><Button onClick={onClose}>{t("Cancel")}</Button><Button variant="primary" disabled={!valid} onClick={save}>{isNew ? t("Add to schedule") : t("OK")}</Button></>}>
			<div className="stack">
				<Field label={t("ID")} help={t("The name used in code: starts with a letter, no spaces (e.g. Winter2026).")}>
					<input className="input mono" value={id} onChange={(e) => setId(e.target.value)} placeholder="Winter2026" autoFocus />
				</Field>
				<div className="grid cols-2">
					<Field label={t("Start (this computer's time)")} help={Number.isFinite(startsAt) ? utc(startsAt) : ""}>
						<input className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
					</Field>
					<Field label={t("Duration (minutes)")} help={t("30-60 min recommended.")}>
						<input className="input num" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, ""))} />
					</Field>
				</div>
				<Field label={t("Multipliers")} help={t("A multiplier left empty is not applied. Names are read from the game's Config.")}>
					<div className="grid cols-3">
						{Object.keys(mult).map((k) => (
							<div key={k} className="row" style={{ gap: 6 }}>
								<span className="mono" style={{ width: 60 }}>{k}</span>
								<input className="input num" value={mult[k]} onChange={(e) => setMult((m) => ({ ...m, [k]: e.target.value.replace(/[^0-9.]/g, "") }))} placeholder="–" />
							</div>
						))}
					</div>
				</Field>
			</div>
		</Modal>
	);
}
