// Güncelleme durumu: Ayarlar'daki kart ve kenar çubuğundaki "yeniden başlat" düğmesi aynı durumu okur.
import React, { useEffect, useState } from "react";
import { Download, RefreshCw, RotateCw } from "lucide-react";
import { call, onEvent } from "../api.js";
import { Card, Button, Badge, Notice } from "../ui.jsx";
import { ago } from "../format.js";
import { t } from "../i18n.js";

export function useUpdate() {
	const [state, setState] = useState(null);
	useEffect(() => {
		call("update:state").then(setState).catch(() => {});
		return onEvent((e) => e.type === "update" && setState(e.state));
	}, []);
	return state;
}

export const restartToUpdate = () => call("update:install");

export default function UpdateCard() {
	const u = useUpdate();
	const [busy, setBusy] = useState(false);
	if (!u) return null;
	const check = async () => {
		setBusy(true);
		try {
			await call("update:check");
		} catch {}
		setBusy(false);
	};
	const badge = {
		unsupported: <Badge>{t("running from source")}</Badge>,
		idle: <Badge>{t("not checked yet")}</Badge>,
		checking: <Badge tone="info">{t("checking…")}</Badge>,
		none: <Badge tone="good">{t("up to date")}</Badge>,
		downloading: <Badge tone="info">{t("downloading {version} · {percent}%", { version: u.version, percent: u.percent })}</Badge>,
		ready: <Badge tone="accent">{t("{version} ready to install", { version: u.version })}</Badge>,
		available: <Badge tone="accent">{t("{version} available", { version: u.version })}</Badge>,
		error: <Badge tone="bad">{t("check failed")}</Badge>,
	}[u.status];
	return (
		<Card title={t("Updates")} hint={t("from GitHub Releases")}>
			<div className="stack">
				<div className="row wrap">
					<span className="grow">
						{t("Installed version")} <b className="mono">{u.current}</b>
					</span>
					{badge}
					{u.status === "available" ? (
						<Button variant="primary" icon={Download} onClick={() => call("shell:open", u.url)}>{t("Open download page")}</Button>
					) : u.status === "ready" ? (
						<Button variant="primary" icon={RotateCw} onClick={restartToUpdate}>{t("Restart and update")}</Button>
					) : (
						<Button icon={u.status === "downloading" ? Download : RefreshCw} busy={busy || u.status === "checking"} disabled={u.status === "unsupported" || u.status === "downloading"} onClick={check}>{t("Check for updates")}</Button>
					)}
				</div>
				{u.status === "error" && <Notice tone="bad" title={t("Could not check for updates")}>{u.error}</Notice>}
				<div className="muted" style={{ fontSize: 12 }}>
					{u.status === "unsupported"
						? t("Updates are installed only in the packaged app. From source, pull the repository.")
						: u.manual
							? t("Backlot checks on start and every 6 hours and tells you when a new version is out. On this platform you install it yourself from the download page.")
							: t("Backlot checks on start and every 6 hours, downloads in the background and installs when you restart.") + (u.checkedAt ? " " + t("Last checked {when}.", { when: ago(u.checkedAt) }) : "")}
				</div>
			</div>
		</Card>
	);
}
