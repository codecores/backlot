import React, { useEffect, useState } from "react";
import { FileUp, Coins, Radio } from "lucide-react";
import { useApp } from "../App.jsx";
import { call, onEvent, useAsync } from "../api.js";
import { Card, Button, Badge, Notice, Segmented, Async, Empty, Failure } from "../ui.jsx";
import { BarChart, BarList } from "../charts.jsx";
import { t, tn, tx, locale } from "../i18n.js";
import { int, robux, usd, pct, dayLabel, dateTime, compact, ago, money, usdOf, toUsd } from "../format.js";

export default function Revenue() {
	const { games } = useApp();
	const [days, setDays] = useState(30);
	const [universeId, setUniverseId] = useState("");
	const sales = useAsync(() => call("sales:summary", { days, universeId: universeId || null }), [days, universeId]);
	const [imported, setImported] = useState(null);
	const live = useAsync(() => call("sales:live"), []);
	const [flash, setFlash] = useState(null);
	// Canlı akış: ana süreç 15 sn'de bir çeker; yeni satış gelince liste ve özet yenilenir
	useEffect(() => {
		const off = onEvent((e) => {
			if (e.type !== "sales") return;
			setFlash(e.rows.at(-1)?.id ?? null);
			live.reload();
			sales.reload();
		});
		const timer = setInterval(live.reload, 15000);
		return () => {
			off();
			clearInterval(timer);
		};
	}, []);
	const placeName = (id) => {
		for (const g of games) {
			const p = g.places.find((x) => String(x.placeId) === String(id));
			if (p) return p.name;
		}
		if (id === "unknown") return t("place not in the export");
		return id && id !== "Null" ? t("place {id}", { id }) : t("outside the game (website)");
	};
	const [importError, setImportError] = useState(null);
	const importFiles = async () => {
		setImportError(null);
		try {
			const r = await call("sales:import");
			if (r.length) {
				setImported(r);
				sales.reload();
				live.reload();
			}
		} catch (e) {
			setImported(null);
			setImportError(e);
		}
	};

	return (
		<div className="stack">
			<div className="page-head">
				<div className="grow">
					<h1>{t("Revenue")}</h1>
					<div className="sub">{t("Daily revenue comes from Roblox analytics; games with the live sales feed also show individual sales. Records stay on this computer only.")}</div>
				</div>
				<select className="select" style={{ width: 190 }} value={universeId} onChange={(e) => setUniverseId(e.target.value)}>
					<option value="">{t("All games")}</option>
					{games.map((g) => <option key={g.id} value={g.universeId}>{g.name}</option>)}
				</select>
				<Segmented value={days} onChange={setDays} options={[7, 30, 90].map((n) => ({ value: n, label: t("{n} days", { n }) }))} />
				<Button icon={FileUp} onClick={importFiles}>{t("Import sales export")}</Button>
			</div>
			<LiveCard live={live} flash={flash} placeName={placeName} />
			{imported && <Notice tone="good" title={t("Imported")}>{imported.map((f) => [tn(f.rows, "{file} ({n} sale)", "{file} ({n} sales)", { file: f.file }), t("{n} new", { n: int(f.fresh) }), f.replaced > 0 ? t("{n} live records replaced by the export", { n: int(f.replaced) }) : ""].filter(Boolean).join(", ")).join(" · ")}<div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{t("The export is the source of truth for the period it covers: live records and analytics totals inside it are not counted.")}</div></Notice>}
			{importError && <Notice tone="bad" title={t("Could not import")}>{importError.message}</Notice>}
			<Async state={sales} rows={5}>
				{(s) =>
					s.empty ? (
						<Card>
							<Empty icon={Coins}>
								{universeId ? t("No revenue data for this game") : t("No revenue data yet")}
								<div style={{ marginTop: 6 }}>{s.api?.errors?.some((e) => e.code === "NO_KEY") ? t("To fetch daily revenue from Roblox, add an API key with the 'universe.analytics: read' permission (API keys page).") : s.api?.errors?.length ? t("Could not read analytics: {errors}", { errors: s.api.errors.map((e) => (e.game ? e.game + ": " : "") + e.error).join(" · ") }) : t("Roblox analytics publishes revenue about 2 days behind; a new game's first figures appear then.")}</div>
							</Empty>
						</Card>
					) : (
						<>
							{s.noDetail ? (
								<div className="grid cols-4">
									<Tile label={t("Net revenue")} value={usdOf(s.totals.revenue)} foot={<>{robux(s.totals.revenue)} · DevEx {s.rate}</>} />
									<Tile label={t("Daily average")} value={usdOf(s.totals.revenue / Math.max(1, s.byDay.filter((d) => d.source !== "none").length))} foot={t("days with data")} />
									<Tile label={t("Best day")} value={usdOf(Math.max(0, ...s.byDay.map((d) => d.revenue)))} foot={dayLabel(s.byDay.reduce((a, d) => (d.revenue > a.revenue ? d : a), s.byDay[0]).key)} />
									<Tile label={t("Paying players")} value={int(s.api.payingDays)} foot={t("sum of daily counts")} />
								</div>
							) : (
								<div className="grid cols-4">
									<Tile label={t("Net revenue")} value={usdOf(s.totals.revenue)} foot={<>{robux(s.totals.revenue)} · DevEx {s.rate}</>} />
									<Tile label={t("Sales")} value={int(s.totals.units)} foot={tx("player spend {amount}", { amount: robux(s.totals.gross) })} />
									<Tile label={t("Buyers")} value={int(s.totals.buyers)} foot={tn(s.totals.repeatBuyers, "{n} repeat buyer", "{n} repeat buyers", { n: int(s.totals.repeatBuyers) })} />
									<Tile label={t("Revenue per buyer")} value={usdOf(s.totals.arppu)} foot={tx("{amount} · top buyer's share {share}", { amount: robux(s.totals.arppu), share: pct(s.totals.topBuyerShare, 0) })} />
								</div>
							)}
							{s.forecast && (
								<div className="grid cols-2">
									<Tile label={t("Estimated monthly revenue")} value={usdOf(s.forecast.monthly)} foot={<>{robux(s.forecast.monthly)} · {tx("average of the last {n} full days ({amount} a day) × 30", { n: s.forecast.days, amount: usdOf(s.forecast.perDay) })}</>} />
									<Tile label={t("Monthly at the last day's pace")} value={usdOf(s.forecast.lastDay.monthly)} foot={<>{robux(s.forecast.lastDay.monthly)} · {tx("{day} earned {amount} × 30", { day: dayLabel(s.forecast.lastDay.day), amount: usdOf(s.forecast.lastDay.perDay) })}</>} />
								</div>
							)}
							<Card title={t("Daily earnings")} hint={s.range.from + " – " + s.range.to}>
								<BarChart bars={s.byDay.map((d) => ({ key: d.key, v: toUsd(d.revenue), robux: d.revenue, label: dayLabel(d.key), tip: [dayLabel(d.key), d.units ? tn(d.units, "{n} sale", "{n} sales") : "", d.source === "api" ? t("Roblox analytics") : d.source === "export" ? t("sales export") : d.source === "detail" ? t("recorded sales") : ""].filter(Boolean).join(" · ") }))} format={(v) => (v === 0 ? "$0" : "$" + (Number.isInteger(v) ? v : v.toLocaleString(locale(), { minimumFractionDigits: v < 10 ? 2 : 1, maximumFractionDigits: v < 10 ? 2 : 1, useGrouping: false })))} tipFormat={(v, bar) => money(bar.robux)} height={220} />
							</Card>
							{s.api.used && (
								<div className="grid cols-3">
									<Card title={t("Source")} hint={t("Roblox analytics")}><BarList rows={s.api.source.map((x) => ({ label: { GamePass: "Game pass", DevProduct: "Developer product" }[x.key] || x.key, value: x.revenue }))} format={(v) => money(v)} /></Card>
									<Card title={t("Device")} hint={t("Roblox analytics")}><BarList rows={s.api.platform.map((x) => ({ label: { Phone: t("Phone"), Tablet: t("Tablet"), Computer: t("Computer"), Console: t("Console") }[x.key] || x.key, value: x.revenue }))} format={(v) => money(v)} /></Card>
									<Card title={t("Country")} hint={t("Roblox analytics")}><BarList rows={s.api.country.map((x) => ({ label: x.key, value: x.revenue }))} format={(v) => money(v)} max={6} /></Card>
								</div>
							)}
							{s.noDetail && (
								<>
									{s.byUniverse.length > 1 && <Card title={t("Game")}><BarList rows={s.byUniverse.map((u) => ({ label: u.name, value: u.revenue }))} format={(v) => money(v)} /></Card>}
									<Notice tone="info" title={t("Per-product and individual sales")}>
										{t("Roblox's API reports revenue only as daily totals. To see how much each product sold and to see every sale as it happens, add the live sales module (SalesFeed) to your game and publish it.")}
										<ol style={{ margin: "8px 0 0", paddingLeft: 18 }}>
											<li>{tx("Add the module to your game: {guide}.", { guide: <a className="link" onClick={() => call("shell:open", "https://github.com/codecores/backlot/blob/main/docs/live-sales.md")}>{t("setup guide")}</a> })}</li>
											<li>{t("Publish the game. From that moment each sale appears here within 15 seconds.")}</li>
											<li>{tx("Fill in the sales from before that: in Creator Hub open {path}, press the download button at the top right of the list, and bring the file in with \"Import sales export\".", { path: <b>Finances &gt; Transactions</b> })}</li>
										</ol>
									</Notice>
								</>
							)}
							{!s.noDetail && <>
							<div className="grid cols-2">
								<Card title={t("Products")} hint={t("by net revenue")}>
									<table className="table">
										<thead><tr><th>{t("Product")}</th><th>{t("Type")}</th><th className="r">{t("Price")}</th><th className="r">{t("Sales")}</th><th className="r">{t("Earnings")}</th></tr></thead>
										<tbody>
											{s.byAsset.slice(0, 12).map((a) => (
												<tr key={a.key}>
													<td><div className="ellipsis" style={{ maxWidth: 220, fontWeight: 600 }} title={a.name}>{a.name}</div></td>
													<td><Badge tone={a.type === "Game Pass" ? "accent" : "info"}>{a.type === "Game Pass" ? t("game pass") : a.type === "Unknown" ? t("unknown") : t("product")}</Badge></td>
													<td className="r">{robux(a.price)}</td>
													<td className="r">{int(a.units)}</td>
													<td className="r"><b>{money(a.revenue)}</b></td>
												</tr>
											))}
										</tbody>
									</table>
									{s.byAsset.length > 12 && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{tn(s.byAsset.length - 12, "+{n} more product", "+{n} more products")}</div>}
								</Card>
								<div className="stack">
									<Card title={t("Place where the sale was made")}><BarList rows={s.byPlace.map((p) => ({ label: placeName(p.key), value: p.revenue }))} format={(v) => money(v)} max={8} /></Card>
									<Card title={t("Type")}><BarList rows={s.byType.map((x) => ({ label: x.key === "Game Pass" ? "Game pass" : x.key === "Unknown" ? t("unknown") : x.key, value: x.revenue }))} format={(v) => money(v)} /></Card>
									{s.byUniverse.length > 1 && <Card title={t("Game")}><BarList rows={s.byUniverse.map((u) => ({ label: u.name, value: u.revenue }))} format={(v) => money(v)} /></Card>}
								</div>
							</div>
							<Card title={t("Sales by hour of day")} hint={t("times in UTC")}>
								<BarChart bars={s.byHour.map((h) => ({ key: h.key, v: h.units, label: String(h.key).padStart(2, "0"), tip: <>{String(h.key).padStart(2, "0")}:00 UTC · {money(h.revenue)}</> }))} format={(v) => int(v)} tipFormat={(v) => tn(v, "{n} sale", "{n} sales", { n: int(v) })} height={160} />
							</Card>
							<Card title={t("Recent sales")}>
								<table className="table">
									<thead><tr><th>{t("Time")}</th><th>{t("Product")}</th><th>{t("Place")}</th><th className="r">{t("Price")}</th><th className="r">{t("Earnings")}</th><th>{t("Status")}</th></tr></thead>
									<tbody>
										{s.recent.slice(0, 15).map((r, i) => (
											<tr key={i}>
												<td className="t2">{dateTime(r.time)}</td>
												<td>{r.asset}</td>
												<td className="t2">{placeName(r.locationId)}</td>
												<td className="r">{robux(r.price)}</td>
												<td className="r">{money(r.revenue)}</td>
												<td><Badge tone={r.status === "Pending" ? "warn" : "good"}>{r.status === "Pending" ? t("pending") : r.status === "Canlı" ? t("live") : r.status}</Badge></td>
											</tr>
										))}
									</tbody>
								</table>
							</Card>
							</>}
							<div className="muted" style={{ fontSize: 12 }}>{s.api.used ? t(s.noDetail ? "Daily revenue comes from Roblox analytics through {date} (about 2 days behind); the most recent days are not published yet." : "Daily revenue comes from Roblox analytics through {date} (about 2 days behind); later days come from recorded sales.", { date: s.api.through }) + " " : ""}{s.api.errors.length ? t("Analytics unavailable for: {games}.", { games: s.api.errors.map((e) => e.game || e.error).join(", ") }) + " " : ""}{s.coverage && [
								tn(s.coverage.total, "Recorded sales: {from} – {to}, {n} sale", "Recorded sales: {from} – {to}, {n} sales", { from: s.coverage.from, to: s.coverage.to, n: int(s.coverage.total) }),
								t("{n} from the live feed", { n: int(s.liveCount) }),
								s.adRewards ? tn(s.adRewards, "{n} ad reward (not counted as revenue)", "{n} ad rewards (not counted as revenue)", { n: int(s.adRewards) }) : "",
								s.files.length ? t("exports: {files}", { files: s.files.map((f) => f.file).join(", ") }) : "",
							].filter(Boolean).join(" · ")}</div>
						</>
					)
				}
			</Async>
		</div>
	);
}

function Tile({ label, value, foot }) {
	return (
		<div className="card stat">
			<div className="stat-label">{label}</div>
			<div className="stat-value">{value}</div>
			<div className="stat-foot">{foot}</div>
		</div>
	);
}

function LiveCard({ live, flash, placeName }) {
	const { games, editGame } = useApp();
	const [, tick] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => tick((x) => x + 1), 5000);
		return () => clearInterval(timer);
	}, []);
	const d = live.data;
	if (!d) return null;
	// Hiçbir oyunda canlı satış listesi tanımlı değilse kart gizlenmez: nasıl bağlanacağını söyler (oyun elle eklenince
	// bu alan boş gelir; modül oyunda kurulu olsa bile liste adı girilmeden akış okunmaz)
	if (!d.enabled) {
		return (
			<Card title={<span className="row" style={{ gap: 8 }}><span className="dot" /> {t("Live sales")}</span>} hint={t("not connected")}>
				<Notice tone="info" title={t("No game has a live sales list set")} action={games.length > 0 && <Button size="small" onClick={() => editGame(games[0])}>{games.length === 1 ? t("Edit game") : t("Edit {name}", { name: games[0].name })}</Button>}>
					{tx("If your game already reports sales with the SalesFeed module, open the game in Settings > Games > Edit and enter the module's list name under \"Live sales list\" (the value of {name} in the module). You also need an API key with {scope}. Not set up yet? See the {guide}.", { name: <span className="mono">MAP_NAME</span>, scope: <span className="mono">memory-store.sorted-map: read</span>, guide: <a className="link" onClick={() => call("shell:open", "https://github.com/codecores/backlot/blob/main/docs/live-sales.md")}>{t("setup guide")}</a> })}
				</Notice>
			</Card>
		);
	}
	const g = d.games[0];
	const noKey = d.games.find((x) => x.error && x.errorCode === "NO_KEY");
	const error = d.games.find((x) => x.error && x.errorCode !== "NO_KEY");
	const last = d.latest[0];
	return (
		<Card
			title={<span className="row" style={{ gap: 8 }}><span className={"dot" + (error || noKey ? "" : " live")} /> {t("Live sales")}</span>}
			hint={d.games.map((x) => x.name).join(", ") + (g?.lastPull ? " · " + t("last fetched {when}", { when: ago(g.lastPull) }) : "")}
		>
			{noKey ? (
				<Failure error={{ code: "NO_KEY", message: t("No API key with access to the live sales feed. Required permission: memory-store.sorted-map: read") }} />
			) : error ? (
				<Notice tone="bad" title={t("Could not read the live feed")}>{error.error}</Notice>
			) : d.total === 0 ? (
				<Notice tone="info" title={t("No live sales yet")}>
					{t("The feed starts with the first sale after the game version that reports sales is published. Only sales completed in-game appear; a game pass bought on the website does not show up here.")}
				</Notice>
			) : (
				<div className="stack">
					<div className="grid cols-4">
						<div className="card stat" style={{ boxShadow: "none" }}>
							<div className="stat-label"><Radio size={13} /> {t("Latest sale")}</div>
							<div className="stat-value" style={{ fontSize: 20 }}>{last ? last.asset : "–"}</div>
							<div className="stat-foot">{last ? <>{money(last.revenue)} · {ago(last.time)}</> : ""}</div>
						</div>
						<div className="card stat" style={{ boxShadow: "none" }}>
							<div className="stat-label">{t("Sales today")}</div>
							<div className="stat-value" style={{ fontSize: 20 }}>{int(d.today.units)}</div>
							<div className="stat-foot">{t("by UTC day")}</div>
						</div>
						<div className="card stat" style={{ boxShadow: "none" }}>
							<div className="stat-label">{t("Net revenue today")}</div>
							<div className="stat-value" style={{ fontSize: 20 }}>{usdOf(d.today.revenue)}</div>
							<div className="stat-foot">{tx("{net} · player spend {gross}", { net: robux(d.today.revenue), gross: robux(d.today.gross) })}</div>
						</div>
						<div className="card stat" style={{ boxShadow: "none" }}>
							<div className="stat-label">{t("Ads watched today")}</div>
							<div className="stat-value" style={{ fontSize: 20 }}>{int(d.ads.today)}</div>
							<div className="stat-foot">{t("{players} players · {yesterday} yesterday", { players: int(d.ads.viewers), yesterday: int(d.ads.yesterday) })}</div>
						</div>
					</div>
					<table className="table">
						<thead><tr><th>{t("Time")}</th><th>{t("Product")}</th><th>{t("Type")}</th><th>{t("Place")}</th><th className="r">{t("Price")}</th><th className="r">{t("Earnings")}</th></tr></thead>
						<tbody>
							{d.latest.slice(0, 10).map((r) => (
								<tr key={r.id} style={r.id === flash ? { background: "var(--good-soft)" } : undefined}>
									<td className="t2" title={dateTime(r.time)}>{ago(r.time)}</td>
									<td><b>{r.asset}</b></td>
									<td><Badge tone={r.type === "Game Pass" ? "accent" : "info"}>{r.type === "Game Pass" ? t("game pass") : t("product")}</Badge></td>
									<td className="t2">{placeName(r.locationId)}</td>
									<td className="r">{robux(r.price)}</td>
									<td className="r">{money(r.revenue)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</Card>
	);
}
