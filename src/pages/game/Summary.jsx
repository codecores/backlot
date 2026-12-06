import React, { useEffect, useState } from "react";
import { useApp } from "../../App.jsx";
import { call, useAsync } from "../../api.js";
import { Card, Segmented, Async, Delta, Refresh, Notice } from "../../ui.jsx";
import { LineChart, CandleChart, BarList, Sparkline } from "../../charts.jsx";
import { byUnit, compact, dayLabel, hourLabel, int, pct, robux, dec, money, usdOf } from "../../format.js";
import { t, tx, locale } from "../../i18n.js";

const clockLabel = (t) => new Date(t).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

const DIMENSIONS = [
	{ value: "Platform", label: "Device" },
	{ value: "OperatingSystem", label: "Operating system" },
	{ value: "Country", label: "Country" },
	{ value: "Locale", label: "Language" },
	{ value: "Gender", label: "Gender" },
];

export default function Summary({ game }) {
	const { go } = useApp();
	const [days, setDays] = useState(14);
	const [metric, setMetric] = useState("DailyActiveUsers");
	const [dimension, setDimension] = useState("Platform");
	const kpis = useAsync(() => call("metrics:kpis", { gameId: game.id, days }), [game.id, days]);
	// Anlık oyuncu: 60 = saatlik çizgi (72 saat); 1 / 5 / 15 / 30 = mum (dakikalık seriden), dakikada bir yenilenir
	const [span, setSpan] = useState(60);
	const hourly = useAsync(() => (span === 60 ? call("metrics:hourly", { gameId: game.id, hours: 72 }) : call("metrics:candles", { gameId: game.id, minutes: span })), [game.id, span]);
	useEffect(() => {
		if (span === 60) return;
		const timer = setInterval(hourly.reload, 60000);
		return () => clearInterval(timer);
	}, [game.id, span]);
	const split = useAsync(() => call("metrics:breakdown", { gameId: game.id, metric: "DailyActiveUsers", dimension, days: 7 }), [game.id, dimension]);
	const places = useAsync(() => call("metrics:breakdown", { gameId: game.id, metric: "PeakConcurrentPlayers", dimension: "Place", days: 7 }), [game.id]);
	const onKeys = () => go("keys");

	return (
		<div className="stack">
			<div className="row">
				<div className="grow muted">{t("Roblox analytics (Open Cloud). The latest day may be incomplete; data is cached for 30 min.")}</div>
				<Segmented value={days} onChange={setDays} options={[7, 14, 28].map((n) => ({ value: n, label: t("{n} days", { n }) }))} />
				<Refresh onClick={kpis.reload} loading={kpis.loading} />
			</div>
			<Async state={kpis} rows={4} onKeys={onKeys}>
				{(data) => {
					const k = data.kpis;
					const selected = k[metric]?.points ? k[metric] : Object.values(k).find((x) => x.points);
					const rev = k.DailyRevenue?.value, paying = k.PayingUsers?.value, dauSum = (k.DailyActiveUsers?.points || []).reduce((a, p) => a + p.v, 0);
					return (
						<>
							<div className="grid cols-4">
								{["DailyActiveUsers", "Visits", "PeakConcurrentPlayers", "D1Retention", "D7Retention", "AveragePlayTimeMinutesPerDAU", "DailyRevenue", "PayingUsers"].map((id) => (
									<KpiTile key={id} kpi={k[id]} selected={selected?.id === id} onClick={() => k[id]?.points && setMetric(id)} days={days} />
								))}
							</div>
							{selected && (
								<Card title={selected.label} hint={t("last {n} days, daily", { n: days })}>
									<LineChart points={selected.points} format={(v) => (selected.unit === "robux" ? usdOf(v) : byUnit(selected.unit, v))} tipFormat={(v) => byUnit(selected.unit, v)} label={dayLabel} />
								</Card>
							)}
							<div className="grid cols-4">
								<Mini label={t("Revenue per paying user (ARPPU)")} value={rev != null && paying ? money(rev / paying) : "–"} />
								<Mini label={t("Conversion rate")} value={paying != null && dauSum ? pct(paying / dauSum, 2) : "–"} hint={t("paying / daily players")} />
								<Mini label={t("Client FPS (median)")} value={k.ClientFpsP50?.value != null ? dec(k.ClientFpsP50.value) : "–"} />
								<Mini label={t("Client crashes")} value={k.ClientCrashCount?.value != null ? int(k.ClientCrashCount.value) : "–"} hint={t("last {n} days", { n: days })} />
							</div>
						</>
					);
				}}
			</Async>
			<div className="grid cols-2">
				<Card
					title={t("Concurrent players")}
					hint={span === 60 ? t("last 72 hours") : t("{n}-min candles", { n: span })}
					actions={<><Segmented value={span} onChange={setSpan} options={[...[1, 5, 15, 30].map((n) => ({ value: n, label: t("{n} min", { n }) })), { value: 60, label: t("{n} h", { n: 1 }) }]} /><Refresh onClick={hourly.reload} loading={hourly.loading} /></>}
				>
					<Async state={hourly} rows={3} onKeys={onKeys}>
						{(points) => (points[0]?.o != null || (span !== 60 && !points.length) ? <CandleChart key={span} candles={points} format={(v) => int(v)} label={span >= 15 ? hourLabel : clockLabel} labelWidth={span >= 15 ? 112 : 56} /> : span === 60 ? <LineChart points={points} height={210} format={(v) => compact(v)} label={hourLabel} labelWidth={112} /> : null)}
					</Async>
					{span !== 60 && <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>{t("Scroll to zoom · drag to move back in time · double-click to return to the latest")}</div>}
				</Card>
				<Card title={t("Players per place")} hint={t("peak concurrent players, 7-day average")}>
					<Async state={places} rows={4} onKeys={onKeys}>
						{(rows) => (rows.length ? <BarList rows={rows} format={(v) => int(v)} max={8} /> : <Notice>{t("This game has no per-place breakdown.")}</Notice>)}
					</Async>
				</Card>
			</div>
			<Card title={t("Who are the players?")} hint={t("daily active players, 7-day average")} actions={<Segmented value={dimension} onChange={setDimension} options={DIMENSIONS.map((d) => ({ ...d, label: t(d.label) }))} />}>
				<Async state={split} rows={4} onKeys={onKeys}>
					{(rows) => <BarList rows={rows} format={(v) => compact(v)} max={10} />}
				</Async>
			</Card>
		</div>
	);
}

const AGG_LABELS = { sum: "total", avg: "daily average", max: "peak", median: "daily median" };

function KpiTile({ kpi, selected, onClick, days }) {
	if (!kpi) return null;
	if (kpi.error) {
		return (
			<div className="card stat">
				<div className="stat-label">{kpi.label}</div>
				<div className="stat-value muted">–</div>
				<div className="stat-foot" title={kpi.error}>{t("no data")}</div>
			</div>
		);
	}
	return (
		<button className={"card stat" + (selected ? " selected" : "")} onClick={onClick}>
			<div className="stat-label">{kpi.label}</div>
			<div className="stat-value">{byUnit(kpi.unit, kpi.value)}</div>
			<div className="stat-foot">
				{kpi.change != null ? tx("{delta} vs previous {n} days", { delta: <Delta value={kpi.change} />, n: days }) : <span>{kpi.agg in AGG_LABELS ? t(AGG_LABELS[kpi.agg]) : null}</span>}
			</div>
			<Sparkline values={kpi.points.map((p) => p.v)} />
		</button>
	);
}

function Mini({ label, value, hint }) {
	return (
		<div className="card stat">
			<div className="stat-label">{label}</div>
			<div className="stat-value" style={{ fontSize: 20 }}>{value}</div>
			{hint && <div className="stat-foot">{hint}</div>}
		</div>
	);
}
