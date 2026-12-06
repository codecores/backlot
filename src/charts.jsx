// Grafikler: elde yazılmış SVG (bağımlılık yok). Tek seri = tek renk (--series-1), ince işaretler, silik ızgara,
// çizgi grafikte artı imleç + ipucu, çubuklarda çubuk başına ipucu. Yazılar seri rengini değil metin rengini giyer.
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { t, tn, tx } from "./i18n.js";
import { pct } from "./format.js";

function useWidth() {
	const ref = useRef(null);
	const [width, setWidth] = useState(600);
	useLayoutEffect(() => {
		if (!ref.current) return;
		const ro = new ResizeObserver(([e]) => setWidth(Math.max(120, e.contentRect.width)));
		ro.observe(ref.current);
		return () => ro.disconnect();
	}, []);
	return [ref, width];
}

function niceMax(v) {
	if (!(v > 0)) return 1;
	const p = Math.pow(10, Math.floor(Math.log10(v)));
	const n = v / p;
	return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// points: [{ t, v }]; format: değer metni; label: zaman metni
// format: eksen yazısı (düz metin, SVG içinde); tipFormat: ipucundaki değer (öğe olabilir: simge, iki para birimi)
export function LineChart({ points, height = 220, format = (v) => v, tipFormat, label = (t) => t, color = "var(--series-1)", area = true, labelWidth = 70 }) {
	const [ref, width] = useWidth();
	const [hover, setHover] = useState(null);
	const pad = { l: 46, r: 12, t: 10, b: 24 };
	const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
	const max = niceMax(Math.max(...points.map((p) => p.v), 0));
	const x = (i) => pad.l + (points.length <= 1 ? w / 2 : (i / (points.length - 1)) * w);
	const y = (v) => pad.t + h - (v / max) * h;
	const path = useMemo(() => points.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.v).toFixed(1)).join(" "), [points, width, height, max]);
	if (!points.length) return <div className="empty" style={{ height }}>{t("No data")}</div>;
	const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
	// Eksen etiketleri: genişliğe sığan sayıda, eşit aralıklı (ilk ve son dahil)
	const labelCount = Math.max(2, Math.min(points.length, Math.floor(w / labelWidth)));
	const labelAt = new Set(points.length === 1 ? [0] : Array.from({ length: labelCount }, (_, i) => Math.round((i * (points.length - 1)) / (labelCount - 1))));
	const onMove = (e) => {
		const rect = e.currentTarget.getBoundingClientRect();
		const px = e.clientX - rect.left;
		const i = Math.round(((px - pad.l) / Math.max(1, w)) * (points.length - 1));
		setHover(Math.min(points.length - 1, Math.max(0, i)));
	};
	const hp = hover != null ? points[hover] : null;
	return (
		<div className="chart" ref={ref}>
			<svg height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
				{ticks.map((t, i) => (
					<g key={i}>
						<line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth="1" />
						<text x={pad.l - 8} y={y(t) + 3.5} textAnchor="end">{format(t)}</text>
					</g>
				))}
				{points.map((p, i) => labelAt.has(i) ? (
					<text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>{label(p.t)}</text>
				) : null)}
				{area && <path d={path + " L" + x(points.length - 1).toFixed(1) + " " + (pad.t + h) + " L" + x(0).toFixed(1) + " " + (pad.t + h) + " Z"} fill={color} opacity="0.1" />}
				<path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
				{points.length === 1 && <circle cx={x(0)} cy={y(points[0].v)} r="4" fill={color} />}
				{hp && (
					<g>
						<line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + h} stroke="var(--border-strong)" strokeWidth="1" />
						<circle cx={x(hover)} cy={y(hp.v)} r="4.5" fill={color} stroke="var(--surface)" strokeWidth="2" />
					</g>
				)}
			</svg>
			{hp && (
				<div className="tip" style={{ left: Math.min(width - 60, Math.max(60, x(hover))), top: y(hp.v) - 10 }}>
					<b>{(tipFormat ?? format)(hp.v)}</b>
					<span>{label(hp.t)}</span>
				</div>
			)}
		</div>
	);
}

// bars: [{ key, v, label }]
export function BarChart({ bars, height = 200, format = (v) => v, tipFormat, color = "var(--series-1)" }) {
	const [ref, width] = useWidth();
	const [hover, setHover] = useState(null);
	const pad = { l: 46, r: 8, t: 10, b: 24 };
	const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
	if (!bars.length) return <div className="empty" style={{ height }}>{t("No data")}</div>;
	const max = niceMax(Math.max(...bars.map((b) => b.v), 0));
	const slot = w / bars.length;
	const bw = Math.max(2, Math.min(28, slot - 2));
	const ticks = [0, 0.5, 1].map((f) => f * max);
	const xl = Math.max(1, Math.ceil(bars.length / Math.max(2, Math.floor(w / 70))));
	return (
		<div className="chart" ref={ref}>
			<svg height={height} onMouseLeave={() => setHover(null)}>
				{ticks.map((t, i) => (
					<g key={i}>
						<line x1={pad.l} x2={width - pad.r} y1={pad.t + h - (t / max) * h} y2={pad.t + h - (t / max) * h} stroke="var(--grid)" />
						<text x={pad.l - 8} y={pad.t + h - (t / max) * h + 3.5} textAnchor="end">{format(t)}</text>
					</g>
				))}
				{bars.map((b, i) => {
					const bh = Math.max(b.v > 0 ? 2 : 0, (b.v / max) * h);
					const cx = pad.l + slot * i + slot / 2;
					return (
						<g key={b.key} onMouseEnter={() => setHover(i)}>
							<rect x={pad.l + slot * i} y={pad.t} width={slot} height={h} fill="transparent" />
							<path d={roundedTop(cx - bw / 2, pad.t + h - bh, bw, bh, Math.min(4, bw / 2, bh))} fill={color} opacity={hover == null || hover === i ? 1 : 0.45} />
							{i % xl === 0 && <text x={cx} y={height - 6} textAnchor="middle">{b.label}</text>}
						</g>
					);
				})}
			</svg>
			{hover != null && (
				<div className="tip" style={{ left: Math.min(width - 60, Math.max(60, pad.l + slot * hover + slot / 2)), top: pad.t + h - (bars[hover].v / max) * h - 8 }}>
					<b>{(tipFormat ?? format)(bars[hover].v, bars[hover])}</b>
					<span>{bars[hover].tip ?? bars[hover].label}</span>
				</div>
			)}
		</div>
	);
}

// Mum grafiği: candles [{ t, o, h, l, c }]. Yükselen yeşil, düşen kırmızı (renk tek başına değil: ipucunda açılış /
// kapanış yazar). Eksen sıfırdan değil, görünen aralıktan başlar. Gezinme: tekerlek imlecin altındaki mumu sabit tutarak
// yakınlaştırır, sürüklemek geçmişe kaydırır, çift tık son mumlara döner. Sağa yaslıyken yeni mum gelince görünüm izler.
export function CandleChart({ candles, height = 210, format = (v) => v, label = (t) => t, labelWidth = 60 }) {
	const [ref, width] = useWidth();
	const svgRef = useRef(null);
	const [hover, setHover] = useState(null);
	const [view, setView] = useState({ count: null, offset: 0 }); // count: görünen mum sayısı; offset: sağda gizlenen mum
	const drag = useRef(null);
	const [dragging, setDragging] = useState(false);
	const pad = { l: 46, r: 8, t: 10, b: 24 };
	const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
	const total = candles.length;
	const minCount = Math.min(total, 10), maxCount = Math.max(minCount, Math.min(total, Math.floor(w / 2.5)));
	const count = Math.min(maxCount, Math.max(minCount, view.count ?? Math.floor(w / 7)));
	const offset = Math.min(Math.max(0, total - count), Math.max(0, view.offset));
	const slot = w / Math.max(1, count);
	const live = useRef({});
	live.current = { count, offset, slot, total, minCount, maxCount, w };
	useLayoutEffect(() => {
		const el = svgRef.current;
		if (!el) return;
		// Tekerlek React'te edilgen dinlenir (sayfa da kayardı): doğrudan bağlanır
		const onWheel = (e) => {
			e.preventDefault();
			const s = live.current;
			const px = Math.min(s.w, Math.max(0, e.clientX - el.getBoundingClientRect().left - pad.l));
			const fromRight = (s.w - px) / s.slot; // imleç sağ kenardan kaç mum içeride
			const next = Math.min(s.maxCount, Math.max(s.minCount, Math.round(s.count * (e.deltaY > 0 ? 1.18 : 1 / 1.18))));
			if (next === s.count) return;
			const anchor = s.offset + fromRight; // imlecin altındaki mumun sondan sırası
			const off = Math.round(anchor - ((s.w - px) / (s.w / next)));
			setView({ count: next, offset: Math.min(Math.max(0, s.total - next), Math.max(0, off)) });
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, [total > 0]);
	if (!total) return <div className="empty" style={{ height }}>{t("No data")}</div>;
	const shown = candles.slice(total - offset - count, total - offset);
	const hi = Math.max(...shown.map((c) => c.h)), lo = Math.min(...shown.map((c) => c.l));
	const span = Math.max(hi - lo, Math.max(2, hi * 0.02));
	const top = hi + span * 0.08, bottom = Math.max(0, lo - span * 0.08);
	const y = (v) => pad.t + h - ((v - bottom) / (top - bottom)) * h;
	const bw = Math.max(1, Math.min(14, slot - (slot > 4 ? 2 : 1)));
	const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => bottom + f * (top - bottom));
	const every = Math.max(1, Math.ceil(shown.length / Math.max(2, Math.floor(w / labelWidth))));
	const hc = hover != null && !dragging ? shown[hover] : null;
	const tone = (c) => (c.c >= c.o ? "var(--good)" : "var(--bad)");
	const onDown = (e) => {
		drag.current = { x: e.clientX, offset, count };
		setDragging(true);
		const move = (ev) => {
			const d = drag.current;
			if (!d) return;
			const s = live.current;
			setView({ count: d.count, offset: Math.min(Math.max(0, s.total - d.count), Math.max(0, d.offset + Math.round((ev.clientX - d.x) / s.slot))) });
		};
		const up = () => {
			drag.current = null;
			setDragging(false);
			window.removeEventListener("mousemove", move);
			window.removeEventListener("mouseup", up);
		};
		window.addEventListener("mousemove", move);
		window.addEventListener("mouseup", up);
	};
	return (
		<div className="chart" ref={ref}>
			<svg ref={svgRef} height={height} style={{ cursor: dragging ? "grabbing" : "grab", userSelect: "none" }} onMouseDown={onDown} onDoubleClick={() => setView({ count: null, offset: 0 })} onMouseLeave={() => setHover(null)} onMouseMove={(e) => {
				const px = e.clientX - e.currentTarget.getBoundingClientRect().left - pad.l;
				setHover(px < 0 || px > w ? null : Math.min(shown.length - 1, Math.max(0, Math.floor(px / slot))));
			}}>
				{ticks.map((t, i) => (
					<g key={i}>
						<line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth="1" />
						<text x={pad.l - 8} y={y(t) + 3.5} textAnchor="end">{format(t)}</text>
					</g>
				))}
				{hc && <line x1={pad.l + slot * hover + slot / 2} x2={pad.l + slot * hover + slot / 2} y1={pad.t} y2={pad.t + h} stroke="var(--border-strong)" strokeWidth="1" />}
				{shown.map((c, i) => {
					const cx = pad.l + slot * i + slot / 2;
					const y1 = y(Math.max(c.o, c.c)), y2 = y(Math.min(c.o, c.c));
					return (
						<g key={c.t} opacity={hc == null || hover === i ? 1 : 0.55}>
							<line x1={cx} x2={cx} y1={y(c.h)} y2={y(c.l)} stroke={tone(c)} strokeWidth={bw < 2 ? 1 : 1.25} />
							<rect x={cx - bw / 2} y={y1} width={bw} height={Math.max(1.5, y2 - y1)} rx={bw > 3 ? 1 : 0} fill={tone(c)} />
							{(shown.length - 1 - i) % every === 0 && <text x={cx} y={height - 6} textAnchor={i === shown.length - 1 ? "end" : "middle"}>{label(c.t)}</text>}
						</g>
					);
				})}
			</svg>
			{hc && (
				<div className="tip" style={{ left: Math.min(width - 90, Math.max(90, pad.l + slot * hover + slot / 2)), top: y(hc.h) - 10 }}>
					<b>{format(hc.c)} <span style={{ color: tone(hc), fontWeight: 600 }}>{hc.c >= hc.o ? "▲" : "▼"} {format(Math.abs(hc.c - hc.o))}</span></b>
					<span>{tx("open {open} · high {high} · low {low}", { open: format(hc.o), high: format(hc.h), low: format(hc.l) })}</span>
					<span>{label(hc.t)}</span>
				</div>
			)}
		</div>
	);
}

function roundedTop(x, y, w, h, r) {
	if (h <= 0) return "";
	return "M" + x + " " + (y + h) + " V" + (y + r) + " Q" + x + " " + y + " " + (x + r) + " " + y + " H" + (x + w - r) + " Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) + " V" + (y + h) + " Z";
}

// Yatay sıralı liste: [{ label, value }]. Büyüklük tek renk; değer her satırda yazılı (tablo görünümü de bu)
export function BarList({ rows, format = (v) => v, max = 8, total }) {
	if (!rows.length) return <div className="empty">{t("No data")}</div>;
	const top = rows.slice(0, max);
	const peak = Math.max(...top.map((r) => r.value), 1e-9);
	const sum = total ?? rows.reduce((a, r) => a + r.value, 0);
	return (
		<div>
			{top.map((r) => (
				<div className="hbar" key={r.label} title={r.label}>
					<div className="ellipsis">{r.label}</div>
					<div className="hbar-track">
						<div className="hbar-fill" style={{ width: (r.value / peak) * 100 + "%" }} />
					</div>
					<div className="num t2">
						{format(r.value)}
						{sum > 0 && <span className="muted"> · {pct(r.value / sum, 0)}</span>}
					</div>
				</div>
			))}
			{rows.length > max && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{tn(rows.length - max, "+{n} more row", "+{n} more rows")}</div>}
		</div>
	);
}

export function Sparkline({ values, width = 84, height = 28, color = "var(--series-1)" }) {
	if (!values || values.length < 2) return null;
	const max = Math.max(...values), min = Math.min(...values);
	const span = max - min || 1;
	const d = values.map((v, i) => (i ? "L" : "M") + ((i / (values.length - 1)) * (width - 2) + 1).toFixed(1) + " " + (height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)).join(" ");
	return (
		<svg width={width} height={height} className="spark" aria-hidden="true">
			<path d={d} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
		</svg>
	);
}
