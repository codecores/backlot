import React from "react";
import { Users, Eye, ThumbsUp, Star, Rocket, GitCommitHorizontal, ArrowRight, KeyRound, Activity, Plus, Gamepad2 } from "lucide-react";
import { useApp } from "../App.jsx";
import { call, useAsync } from "../api.js";
import { Card, Badge, Button, Notice, Refresh, Async, Empty } from "../ui.jsx";
import { Sparkline } from "../charts.jsx";
import { compact, int, pct, ago, robux, usd, usdOf } from "../format.js";
import { t, tn, tx } from "../i18n.js";

export default function Overview() {
	const { games, live, liveError, refreshLive, go, editGame } = useApp();
	const history = useAsync(() => call("release:history"), []);
	const keys = useAsync(() => call("keys:describe"), []);
	const sales = useAsync(() => call("sales:summary", { days: 30 }), []);
	const activity = useAsync(() => call("activity:list"), []);
	const rows = live?.games ?? [];
	const total = (f) => rows.reduce((a, r) => a + (r[f] || 0), 0);
	const up = total("upVotes"), down = total("downVotes");
	const missing = keys.data ? Object.entries(keys.data.capabilities).filter(([, c]) => !c.available) : [];

	return (
		<div className="stack">
			{rows.length > 0 && (
				<div className="st-ticker" aria-hidden="true">
					<div>
						{Array.from({ length: 2 }, (_, k) => (
							<span key={k}>
								{rows.map((r) => (
									<em key={r.gameId}><b lang="en">{games.find((g) => g.id === r.gameId)?.name}</b> {tn(r.playing, "{n} player", "{n} players", { n: int(r.playing) })} <i>✦</i> {tn(r.visits, "{n} visit", "{n} visits", { n: compact(r.visits) })} <i>✦</i></em>
								))}
							</span>
						))}
					</div>
				</div>
			)}
			<div className="page-head">
				<div className="grow">
					<h1><span className="st-tape">{t("Overview")}</span></h1>
					<div className="sub">{tn(games.length, "{n} game", "{n} games")} · {tn(games.reduce((a, g) => a + g.places.length, 0), "{n} place", "{n} places")}</div>
				</div>
				<Refresh onClick={refreshLive} />
			</div>

			{liveError && <Notice tone="bad" title={t("Could not load live data")}>{liveError.message}</Notice>}

			<div className="grid cols-4 ov-tiles">
				<Tile icon={Users} label={t("Playing now")} value={live ? int(total("playing")) : "…"} foot={tn(rows.filter((r) => r.playing > 0).length, "{n} game live", "{n} games live")} />
				<Tile icon={Eye} label={t("Total visits")} value={live ? compact(total("visits")) : "…"} foot={t("all games")} />
				<Tile icon={ThumbsUp} label={t("Like ratio")} value={live ? pct(up + down ? up / (up + down) : null, 0) : "…"} foot={t("{up} likes · {down} dislikes", { up: int(up), down: int(down) })} />
				<Tile
					icon={Star}
					label={t("30-day revenue")}
					value={sales.data && !sales.data.empty ? usdOf(sales.data.totals.revenue) : "–"}
					foot={sales.data && !sales.data.empty ? tx("{amount} · through {date}", { amount: robux(sales.data.totals.revenue), date: sales.data.range.to }) : t("no recorded sales")}
				/>
			</div>

			{games.length === 0 && (
				<Card>
					<Empty icon={Gamepad2}>
						<b>{t("No games yet")}</b>
						<div style={{ margin: "6px 0 12px" }}>{t("Paste your game's link or ID; its places are fetched from Roblox. Live player counts don't need an API key.")}</div>
						<div className="row" style={{ justifyContent: "center" }}>
							<Button variant="primary" icon={Plus} onClick={() => editGame()}>{t("Add game")}</Button>
							<Button onClick={() => call("games:import").catch(() => {})}>{t("Import a list")}</Button>
						</div>
					</Empty>
				</Card>
			)}
			<div className="grid cols-3">
				{games.map((g) => (
					<GameCard key={g.id} game={g} live={rows.find((r) => r.gameId === g.id)} lastRelease={history.data?.find((h) => h.gameId === g.id && h.places.some((p) => p.status === "uploaded"))} onOpen={(tab) => go("game", { gameId: g.id, tab })} />
				))}
			</div>

			<div className="grid cols-2">
				<Card title={t("Permissions")} hint={t("from your API keys")} actions={<Button size="small" variant="ghost" icon={KeyRound} onClick={() => go("keys")}>{t("API keys")}</Button>}>
					<Async state={keys} rows={2}>
						{() =>
							missing.length === 0 ? (
								<Notice tone="good">{t("Every feature has an API key with the required permissions.")}</Notice>
							) : (
								<div className="stack" style={{ gap: 8 }}>
									{missing.map(([id, c]) => (
										<div key={id} className="row">
											<Badge tone="warn">{t("missing")}</Badge>
											<span className="grow">{c.label}</span>
											<span className="mono muted">{c.hint}</span>
										</div>
									))}
								</div>
							)
						}
					</Async>
				</Card>
				<Card title={t("Recent activity")} actions={<Button size="small" variant="ghost" onClick={() => go("history")}>{t("View all")}</Button>}>
					<Async state={activity} rows={3}>
						{(list) =>
							list.length === 0 ? (
								<Empty icon={Activity}>{t("No activity yet. Releases, price changes and schedule changes show up here.")}</Empty>
							) : (
								<div className="stack" style={{ gap: 10 }}>
									{list.slice(0, 6).map((a, i) => (
										<div key={i} className="row">
											<Badge tone={a.kind === "release" ? "accent" : a.kind === "product" ? "info" : ""}>{{ release: t("release"), product: t("product"), event: t("event"), restart: t("server") }[a.kind] || a.kind}</Badge>
											<span className="grow ellipsis" title={a.summary}>{a.summary}</span>
											<span className="muted">{ago(a.time)}</span>
										</div>
									))}
								</div>
							)
						}
					</Async>
				</Card>
			</div>
		</div>
	);
}

function Tile({ icon: Icon, label, value, foot }) {
	return (
		<div className="card stat">
			<div className="stat-label">
				<Icon size={14} />
				{label}
			</div>
			<div className="stat-value">{value}</div>
			<div className="stat-foot">{foot}</div>
		</div>
	);
}

function GameCard({ game, live, lastRelease, onOpen }) {
	const history = useAsync(() => call("metrics:liveHistory", { gameId: game.id, hours: 48 }), [game.id, live?.playing]);
	const git = useAsync(() => call("git:info", game.id), [game.id]);
	const ratio = live && live.upVotes + live.downVotes ? live.upVotes / (live.upVotes + live.downVotes) : null;
	return (
		<section className={"card ov-game" + (live?.playing ? " is-live" : "")}>
			<div className="card-body stack" style={{ gap: 12 }}>
				<div className="row">
					{live?.icon ? <img className="thumb" style={{ width: 44, height: 44, borderRadius: 11 }} src={live.icon} alt="" /> : <span className="thumb" style={{ width: 44, height: 44 }} />}
					<div className="grow">
						<div className="ellipsis ov-name" lang="en" style={{ fontWeight: 650, fontSize: 15 }}>{game.name}</div>
						<div className="muted ellipsis" style={{ fontSize: 12 }}>{game.owner} · {tn(game.places.length, "{n} place", "{n} places")}</div>
					</div>
					<Badge tone={live?.playing ? "good" : ""}>
						<span className={"dot" + (live?.playing ? " live" : "")} />
						{live?.playing ? t("live") : t("idle")}
					</Badge>
				</div>
				<div className="row" style={{ alignItems: "flex-end" }}>
					<div className="grow">
						<div className="stat-value" style={{ fontSize: 30 }}>{live ? int(live.playing) : "…"}</div>
						<div className="muted" style={{ fontSize: 12 }}>{t("playing now")}</div>
					</div>
					<Sparkline values={(history.data || []).map((p) => p.playing)} width={120} height={36} />
				</div>
				<div className="row num t2" style={{ fontSize: 12.5, gap: 14 }}>
					<span title={t("Total visits")}><Eye size={13} style={{ verticalAlign: -2 }} /> {live ? compact(live.visits) : "–"}</span>
					<span title={t("Like ratio")}><ThumbsUp size={13} style={{ verticalAlign: -2 }} /> {pct(ratio, 0)}</span>
					<span title={t("Favorites")}><Star size={13} style={{ verticalAlign: -2 }} /> {live ? compact(live.favorites) : "–"}</span>
				</div>
				<div className="stack" style={{ gap: 6, fontSize: 12.5, borderTop: "1px solid var(--border)", paddingTop: 12 }}>
					<div className="row" style={{ minHeight: 22 }}>
						<Rocket size={14} className="muted" />
						<span className="grow ellipsis t2">{lastRelease ? t("Last release {when} · {commit}", { when: ago(lastRelease.time), commit: lastRelease.commit }) : live?.updated ? t("Last updated on Roblox {when}", { when: ago(live.updated) }) : "–"}</span>
					</div>
					<div className="row" style={{ minHeight: 22 }}>
						<GitCommitHorizontal size={14} className="muted" />
						<span className="grow ellipsis t2" title={git.data?.subject}>{git.data?.ok ? git.data.hash + " · " + git.data.subject : git.data?.noRepo ? t("no project folder selected") : "…"}</span>
						{git.data?.dirtyCount > 0 && <Badge tone="warn" title={t("Uncommitted files")}>{tn(git.data.dirtyCount, "{n} change", "{n} changes")}</Badge>}
					</div>
				</div>
				<div className="row">
					<Button className="grow" onClick={() => onOpen("summary")}>{t("Metrics")}</Button>
					<Button className="grow" variant="primary" icon={Rocket} onClick={() => onOpen("release")}>{t("Release")}</Button>
					<Button icon={ArrowRight} onClick={() => onOpen("products")} title={t("Products")} />
				</div>
			</div>
		</section>
	);
}
