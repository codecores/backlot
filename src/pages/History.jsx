import React, { useState } from "react";
import { Rocket, Activity, ChevronDown, ChevronRight } from "lucide-react";
import { call, useAsync } from "../api.js";
import { Card, Badge, Async, Empty, Segmented } from "../ui.jsx";
import { dateTime, ago } from "../format.js";
import { t, tn } from "../i18n.js";

export default function History() {
	const [view, setView] = useState("releases");
	const releases = useAsync(() => call("release:history"), []);
	const activity = useAsync(() => call("activity:list"), []);
	const [open, setOpen] = useState(null);
	return (
		<div className="stack">
			<div className="page-head">
				<div className="grow">
					<h1>{t("History")}</h1>
					<div className="sub">{t("Releases and changes made from this app")}</div>
				</div>
				<Segmented value={view} onChange={setView} options={[{ value: "releases", label: t("Releases") }, { value: "activity", label: t("All activity") }]} />
			</div>
			{view === "releases" ? (
				<Card>
					<Async state={releases} rows={4}>
						{(list) =>
							list.length === 0 ? (
								<Empty icon={Rocket}>{t("Nothing has been released from this app yet.")}</Empty>
							) : (
								<table className="table">
									<thead><tr><th style={{ width: 28 }} /><th>{t("Time")}</th><th>{t("Game")}</th><th>{t("Type")}</th><th>{t("Code")}</th><th>Place</th><th>{t("Note")}</th></tr></thead>
									<tbody>
										{list.map((r) => {
											const ok = r.places.filter((p) => p.status === "uploaded").length;
											return (
												<React.Fragment key={r.id}>
													<tr onClick={() => setOpen(open === r.id ? null : r.id)} style={{ cursor: "pointer" }}>
														<td>{open === r.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
														<td title={dateTime(r.time)}>{ago(r.time)}</td>
														<td><b>{r.game}</b></td>
														<td><Badge tone={r.mode === "published" ? "accent" : "info"}>{r.mode === "published" ? t("published") : t("saved draft")}</Badge></td>
														<td><span className="mono">{r.commit}</span> {r.dirty > 0 && <Badge tone="warn">{tn(r.dirty, "+{n} file", "+{n} files")}</Badge>}</td>
														<td><Badge tone={r.aborted ? "bad" : ok === r.places.length ? "good" : "warn"}>{r.aborted ? t("aborted") : ok + " / " + r.places.length}</Badge></td>
														<td className="t2 ellipsis" style={{ maxWidth: 260 }}>{r.note || r.aborted || ""}</td>
													</tr>
													{open === r.id && (
														<tr>
															<td />
															<td colSpan={6} style={{ background: "var(--raised)" }}>
																<div className="t2" style={{ marginBottom: 6 }}>{r.subject}</div>
																{r.places.map((p) => (
																	<div key={p.key} className="row" style={{ padding: "3px 0" }}>
																		<Badge tone={p.status === "uploaded" ? "good" : "bad"}>{p.status === "uploaded" ? t("uploaded") : t("error")}</Badge>
																		<span style={{ width: 230 }}>{p.name}</span>
																		<span className="mono muted">{p.versionNumber ? "v" + p.versionNumber : ""}</span>
																		<span className="muted">{p.diff ? t("{changed} changed, {added} new scripts", { changed: p.diff.changed.length, added: p.diff.added.length }) : ""}</span>
																		<span className="grow" style={{ color: "var(--bad)" }}>{p.error || ""}</span>
																	</div>
																))}
															</td>
														</tr>
													)}
												</React.Fragment>
											);
										})}
									</tbody>
								</table>
							)
						}
					</Async>
				</Card>
			) : (
				<Card>
					<Async state={activity} rows={4}>
						{(list) =>
							list.length === 0 ? (
								<Empty icon={Activity}>{t("No activity yet")}</Empty>
							) : (
								<table className="table">
									<thead><tr><th>{t("Time")}</th><th>{t("Type")}</th><th>{t("Action")}</th></tr></thead>
									<tbody>
										{list.map((a, i) => (
											<tr key={i}>
												<td style={{ whiteSpace: "nowrap" }}>{dateTime(a.time)}</td>
												<td><Badge>{{ release: t("release"), product: t("product"), event: t("event"), restart: t("server") }[a.kind] || a.kind}</Badge></td>
												<td className="selectable">{a.summary}</td>
											</tr>
										))}
									</tbody>
								</table>
							)
						}
					</Async>
				</Card>
			)}
		</div>
	);
}
