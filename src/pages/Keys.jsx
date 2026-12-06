import React, { useState } from "react";
import { CheckCircle2, XCircle, ExternalLink, Plus, Trash2, ShieldCheck } from "lucide-react";
import { useApp } from "../App.jsx";
import { call, useAsync } from "../api.js";
import { Card, Badge, Button, Notice, Async, Refresh, Field } from "../ui.jsx";
import { t, tn, tx } from "../i18n.js";

export default function Keys({ welcome }) {
	const { reloadInfo, refreshLive } = useApp();
	const keys = useAsync(() => call("keys:describe", true), []);
	const [value, setValue] = useState("");
	const [busy, setBusy] = useState(false);
	const [added, setAdded] = useState(null);
	const [error, setError] = useState(null);
	const add = async (e) => {
		e.preventDefault();
		setBusy(true);
		setError(null);
		setAdded(null);
		try {
			setAdded(await call("keys:add", { value }));
			setValue("");
			keys.reload();
			reloadInfo();
			refreshLive();
		} catch (err) {
			setError(err);
		}
		setBusy(false);
	};
	const remove = async (name) => {
		await call("keys:remove", name);
		keys.reload();
		reloadInfo();
	};
	return (
		<div className="stack">
			<div className="page-head">
				<div className="grow">
					<h1>{t("API keys")}</h1>
					<div className="sub">{t("Open Cloud API keys and which key the app uses for each feature")}</div>
				</div>
				<Button icon={ExternalLink} onClick={() => call("shell:open", "https://create.roblox.com/dashboard/credentials")}>Creator Hub · API Keys</Button>
				<Refresh onClick={keys.reload} loading={keys.loading} />
			</div>
			{welcome && (
				<Notice tone="info" title={t("Welcome")}>
					{t("The app ships without any API key: everyone adds their own Roblox API key. Features unlock according to your key's permissions (a read-only key shows metrics, a key with publish permission can publish).")}
				</Notice>
			)}
			<Card title={t("Add API key")} hint={t("stored encrypted on this computer")}>
				<form className="stack" onSubmit={add}>
					<Field label={t("Open Cloud API key")} help={t("The value of the key you created under Creator Hub > API Keys. For group games, create the key with your own account; your role's permissions in the group apply.")}>
						<div className="row">
							<input className="input mono" type="password" autoComplete="off" spellCheck={false} placeholder={t("Paste your API key here")} value={value} onChange={(e) => setValue(e.target.value)} />
							<Button variant="primary" icon={Plus} busy={busy} disabled={value.trim().length < 20} type="submit">{t("Add")}</Button>
						</div>
					</Field>
					{error && <Notice tone="bad" title={t("Could not add the API key")}>{error.message}</Notice>}
					{added && (
						<Notice tone="good" title={t("\"{name}\" added", { name: added.label || added.name })}>
							{added.scopes.length ? t("Permissions: {list}", { list: added.scopes.map((s) => s.name + " (" + s.operations.join(", ") + ")").join(" · ") }) : t("Permissions: none")}
						</Notice>
					)}
					<div className="row muted" style={{ fontSize: 12 }}>
						<ShieldCheck size={14} /> {t("The key is saved with Windows' own encryption for this user account only; it never reaches the interface, the logs or another computer.")}
					</div>
				</form>
			</Card>
			<Async state={keys} rows={5}>
				{(d) => {
					const missing = Object.values(d.capabilities).filter((c) => !c.available);
					return (
						<>
							{d.keys.length > 0 && d.capabilities.publish && !d.capabilities.publish.available && (
								<Notice tone="warn" title={t("To publish, add an API key with publish permission")}>
									<ol style={{ margin: "6px 0 0", paddingLeft: 18 }}>
										<li>{t("Under Creator Hub > API Keys, edit a key (or create a new one).")}</li>
										<li>{tx("Under Access Permissions, add {scope}, select the games you will publish, and check {write}.", { scope: <b>universe-places</b>, write: <b>Write</b> })}</li>
										<li>{tx("To restart servers as well, add {scope} > {write}.", { scope: <b>universe</b>, write: <b>Write</b> })}</li>
										<li>{t("Paste the key's value into the \"Add API key\" box above.")}</li>
									</ol>
								</Notice>
							)}
							<Card title={t("Features")} hint={missing.length ? t("{n} missing", { n: missing.length }) : t("all ready")}>
								<table className="table">
									<thead><tr><th>{t("Feature")}</th><th>{t("Required permission")}</th><th>{t("Key in use")}</th><th>{t("Status")}</th></tr></thead>
									<tbody>
										{Object.entries(d.capabilities).map(([id, c]) => (
											<tr key={id}>
												<td><b>{c.label}</b></td>
												<td className="mono">{c.hint}</td>
												<td className="mono">{c.key ?? "–"}</td>
												<td>{c.available ? <Badge tone="good" icon={CheckCircle2}>{t("ready")}</Badge> : <Badge tone="warn" icon={XCircle}>{t("no key")}</Badge>}</td>
											</tr>
										))}
									</tbody>
								</table>
							</Card>
							<Card title={t("API keys")} hint={d.found ? tn(d.keys.length, "{n} key · tokens.txt: {file}", "{n} keys · tokens.txt: {file}", { file: d.tokensFile }) : tn(d.keys.length, "{n} key", "{n} keys")}>
								{d.keys.length === 0 && <div className="muted">{t("No API keys yet")}</div>}
								<div className="stack">
									{d.keys.map((k) => (
										<div key={k.name} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 12 }}>
											<div className="row wrap">
												<b className="mono">{k.name}</b>
												{k.label && <span className="t2">"{k.label}"</span>}
												<span className="mono muted">{k.masked}</span>
												<Badge tone={k.source === "app" ? "accent" : ""}>{k.source === "app" ? t("on this computer") : "tokens.txt"}</Badge>
												<span className="grow" />
												{k.error ? <Badge tone="bad" title={k.error}>{t("unreadable")}</Badge> : k.expired ? <Badge tone="bad">{t("expired")}</Badge> : !k.enabled ? <Badge tone="warn">{t("disabled")}</Badge> : <Badge tone="good">{t("active")}</Badge>}
												{k.source === "app" && <Button size="small" variant="ghost" icon={Trash2} title={t("Remove from this computer")} onClick={() => remove(k.name)} />}
											</div>
											<div className="row wrap" style={{ gap: 5, marginTop: 8 }}>
												{k.scopes.map((s) => (
													<Badge key={s.name} title={s.operations.join(", ")}>{s.name}<span className="muted" style={{ fontWeight: 500 }}>{s.operations.join(" ")}</span></Badge>
												))}
											</div>
										</div>
									))}
								</div>
								<div className="muted" style={{ fontSize: 12, marginTop: 10 }}>{t("Key values are never sent to the interface; only the app's background process reads them and passes them to Roblox.")}</div>
							</Card>
						</>
					);
				}}
			</Async>
		</div>
	);
}
