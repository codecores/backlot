import React, { useState } from "react";
import { Search, UserSearch, ExternalLink } from "lucide-react";
import { useApp } from "../../App.jsx";
import { call } from "../../api.js";
import { Card, Button, Badge, Notice, Empty, Failure } from "../../ui.jsx";
import { dateTime, ago, int } from "../../format.js";
import { t } from "../../i18n.js";

export default function Players({ game }) {
	const { go } = useApp();
	const [query, setQuery] = useState("");
	const [busy, setBusy] = useState(false);
	const [user, setUser] = useState(null);
	const [profile, setProfile] = useState(null);
	const [error, setError] = useState(null);
	const [profileError, setProfileError] = useState(null);

	const search = async (e) => {
		e?.preventDefault();
		if (!query.trim()) return;
		setBusy(true);
		setError(null);
		setProfileError(null);
		setUser(null);
		setProfile(null);
		try {
			const u = await call("players:find", query);
			setUser(u);
			try {
				setProfile(await call("players:profile", { gameId: game.id, userId: u.id }));
			} catch (pe) {
				setProfileError(pe);
			}
		} catch (err) {
			setError(err);
		}
		setBusy(false);
	};

	const data = profile?.value?.Data ?? profile?.value;
	const meta = profile?.value?.MetaData;
	return (
		<div className="stack">
			<Card title={t("Find a player")} hint={t("for support: reads save data, never changes it")}>
				<form className="row" onSubmit={search}>
					<div className="grow" style={{ position: "relative" }}>
						<Search size={14} className="muted" style={{ position: "absolute", left: 10, top: 10 }} />
						<input className="input" style={{ paddingLeft: 30 }} placeholder={t("Username or user ID")} value={query} onChange={(e) => setQuery(e.target.value)} />
					</div>
					<Button variant="primary" icon={Search} busy={busy} type="submit">{t("Search")}</Button>
				</form>
			</Card>
			{error && <Failure error={error} onKeys={() => go("keys")} />}
			{!user && !error && !busy && <Empty icon={UserSearch}>{t("Enter a username or user ID to view a player's {game} save data.", { game: game.name })}</Empty>}
			{user && (
				<div className="grid" style={{ gridTemplateColumns: "300px minmax(0, 1fr)" }}>
					<Card>
						<div className="stack" style={{ alignItems: "center", textAlign: "center", gap: 8 }}>
							{user.avatar ? <img src={user.avatar} alt="" style={{ width: 96, height: 96, borderRadius: "50%", background: "var(--hover)" }} /> : null}
							<div>
								<div style={{ fontWeight: 650, fontSize: 16 }}>{user.displayName}</div>
								<div className="muted selectable">@{user.name} · {user.id}</div>
							</div>
							{user.banned && <Badge tone="bad">{t("Banned on Roblox")}</Badge>}
							<div className="muted" style={{ fontSize: 12 }}>{t("Account created: {date}", { date: dateTime(user.created) })}</div>
							<Button size="small" icon={ExternalLink} onClick={() => call("shell:open", "https://www.roblox.com/users/" + user.id + "/profile")}>{t("Open profile")}</Button>
						</div>
						{profile && (
							<dl className="kv" style={{ marginTop: 16, gridTemplateColumns: "110px 1fr" }}>
								<dt>DataStore</dt><dd className="mono">{profile.store}</dd>
								<dt>{t("DataStore key")}</dt><dd className="mono selectable">{profile.key}</dd>
								<dt>{t("Last saved")}</dt><dd>{ago(profile.updated)}</dd>
								{meta?.ActiveSession && <><dt>{t("Session")}</dt><dd><Badge tone="good">{t("may be in game right now")}</Badge></dd></>}
							</dl>
						)}
					</Card>
					<Card title={t("Save data")} hint={game.name}>
						{profileError ? (
							profileError.status === 404 ? <Notice>{t("This player has no save data in this game (never played).")}</Notice> : <Failure error={profileError} onKeys={() => go("keys")} />
						) : profile ? (
							<>
								<Highlights data={data} />
								<div className="tree" style={{ marginTop: 12 }}><Tree value={data} depth={0} /></div>
							</>
						) : null}
					</Card>
				</div>
			)}
		</div>
	);
}

// Üst düzeydeki sayılar ve para birimleri öne çıkar
function Highlights({ data }) {
	if (!data || typeof data !== "object") return null;
	const items = [];
	for (const [k, v] of Object.entries(data.currencies ?? {})) if (typeof v === "number") items.push([k, v]);
	for (const [k, v] of Object.entries(data)) if (typeof v === "number" && items.length < 8) items.push([k, v]);
	if (!items.length) return null;
	return (
		<div className="row wrap" style={{ gap: 8 }}>
			{items.slice(0, 8).map(([k, v]) => (
				<div key={k} className="card" style={{ padding: "8px 12px", boxShadow: "none" }}>
					<div className="muted" style={{ fontSize: 11.5 }}>{k}</div>
					<div className="num" style={{ fontWeight: 650, fontSize: 16 }}>{int(v)}</div>
				</div>
			))}
		</div>
	);
}

function Tree({ value, depth }) {
	if (value === null || typeof value !== "object") {
		return <span className={typeof value === "string" ? "s" : "n"}>{typeof value === "string" ? JSON.stringify(value) : String(value)}</span>;
	}
	const entries = Object.entries(value);
	if (!entries.length) return <span className="muted">{Array.isArray(value) ? "[]" : "{}"}</span>;
	return (
		<div>
			{entries.map(([k, v]) =>
				v !== null && typeof v === "object" && Object.keys(v).length ? (
					<details key={k} open={depth < 1 && Object.keys(v).length <= 12}>
						<summary><span className="k">{k}</span> <span className="muted">{Array.isArray(v) ? "[" + v.length + "]" : "{" + Object.keys(v).length + "}"}</span></summary>
						<div className="kids"><Tree value={v} depth={depth + 1} /></div>
					</details>
				) : (
					<div key={k} style={{ paddingLeft: 14 }}><span className="k">{k}</span>: <Tree value={v} depth={depth + 1} /></div>
				),
			)}
		</div>
	);
}
