import React, { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Info, KeyRound, Loader2, RefreshCw, X, XCircle, Inbox, FolderOpen } from "lucide-react";
import { t } from "./i18n.js";
import { pct } from "./format.js";

export function Card({ title, hint, actions, children, className = "", bodyClass = "" }) {
	return (
		<section className={"card " + className}>
			{(title || actions) && (
				<div className="card-head">
					<div className="grow">
						<h2>
							{title} {hint && <span className="hint">· {hint}</span>}
						</h2>
					</div>
					{actions}
				</div>
			)}
			<div className={"card-body " + bodyClass}>{children}</div>
		</section>
	);
}

export function Button({ variant = "", size = "", icon: Icon, busy, children, className = "", ...rest }) {
	return (
		<button className={["btn", variant, size, !children ? "icon" : "", className].join(" ")} disabled={busy || rest.disabled} {...rest}>
			{busy ? <Loader2 size={15} className="spin" /> : Icon ? <Icon size={15} /> : null}
			{children}
		</button>
	);
}

export const Refresh = ({ onClick, loading }) => <Button variant="ghost" icon={RefreshCw} busy={loading} onClick={onClick} title={t("Refresh")} />;

export function Badge({ tone = "", icon: Icon, children, title }) {
	return (
		<span className={"badge " + tone} title={title}>
			{Icon && <Icon size={12} />}
			{children}
		</span>
	);
}

const NOTICE_ICON = { warn: AlertTriangle, bad: XCircle, info: Info, good: CheckCircle2 };
export function Notice({ tone = "info", title, children, action }) {
	const Icon = NOTICE_ICON[tone] || Info;
	return (
		<div className={"notice " + tone}>
			<Icon size={17} />
			<div className="grow selectable">
				{title && <b>{title}</b>}
				{title && children ? <div style={{ marginTop: 2 }}>{children}</div> : children}
			</div>
			{action}
		</div>
	);
}

export function Loading({ rows = 3, height = 18 }) {
	return (
		<div className="stack" style={{ gap: 10 }}>
			{Array.from({ length: rows }, (_, i) => (
				<div key={i} className="skeleton" style={{ height, width: 100 - i * 14 + "%" }} />
			))}
		</div>
	);
}

export function Empty({ icon: Icon = Inbox, children }) {
	return (
		<div className="empty">
			<Icon size={28} />
			<div>{children}</div>
		</div>
	);
}

// Yükleme / hata / yetki eksikliği durumlarını tek yerden çizer
export function Async({ state, children, rows, onKeys }) {
	if (state.loading && !state.data) return <Loading rows={rows} />;
	if (state.error) return <Failure error={state.error} onRetry={state.reload} onKeys={onKeys} />;
	return children(state.data);
}

// Hata kutularındaki "Anahtarlar" / "Ayarlar" düğmeleri için: App açılışta sayfa değiştiriciyi verir
let navigate = null;
export function setNavigator(fn) {
	navigate = fn;
}

export function Failure({ error, onRetry, onKeys }) {
	if (error.code === "NO_REPO") {
		return (
			<Notice tone="info" title={t("Project folder required")} action={navigate && <Button size="small" icon={FolderOpen} onClick={() => navigate("settings")}>{t("Settings")}</Button>}>
				{t("This tab works with the game's source code (publishing, event schedule). Edit the game under Settings > Games and select the folder that contains its Rojo project. Metrics, products, player save data and revenue work without a folder.")}
			</Notice>
		);
	}
	if (error.code === "NO_KEY") {
		return (
			<Notice tone="warn" title={t("No API key with access")} action={(onKeys || navigate) && <Button size="small" icon={KeyRound} onClick={onKeys || (() => navigate("keys"))}>{t("API keys")}</Button>}>
				{error.message}
			</Notice>
		);
	}
	return (
		<Notice tone="bad" title={t("Could not load")} action={onRetry && <Button size="small" icon={RefreshCw} onClick={onRetry}>{t("Retry")}</Button>}>
			{error.message}
		</Notice>
	);
}

export function Tabs({ tabs, value, onChange }) {
	return (
		<div className="tabs">
			{tabs.map((t) => (
				<button key={t.id} className={"tab" + (t.id === value ? " active" : "")} onClick={() => onChange(t.id)}>
					{t.icon && <t.icon size={15} />}
					{t.label}
				</button>
			))}
		</div>
	);
}

export function Segmented({ options, value, onChange }) {
	return (
		<div className="seg">
			{options.map((o) => (
				<button key={o.value} className={o.value === value ? "active" : ""} onClick={() => onChange(o.value)}>
					{o.label}
				</button>
			))}
		</div>
	);
}

export function Modal({ title, onClose, children, footer, wide }) {
	useEffect(() => {
		const onKey = (e) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return (
		<div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
			<div className={"modal" + (wide ? " wide" : "")} role="dialog" aria-label={title}>
				<div className="modal-head">
					<h2 className="grow" style={{ fontSize: 16 }}>{title}</h2>
					<Button variant="ghost" size="small" icon={X} onClick={onClose} title={t("Close")} />
				</div>
				<div className="modal-body">{children}</div>
				{footer && <div className="modal-foot">{footer}</div>}
			</div>
		</div>
	);
}

export function Field({ label, help, children }) {
	return (
		<div className="field">
			<label>{label}</label>
			{children}
			{help && <div className="help">{help}</div>}
		</div>
	);
}

export function Check({ checked, onChange, disabled, children, title }) {
	return (
		<label className={"check" + (disabled ? " disabled" : "")} title={title}>
			<input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
			<span>{children}</span>
		</label>
	);
}

export function Delta({ value, invert }) {
	if (value == null || !Number.isFinite(value)) return null;
	const up = value >= 0;
	const good = invert ? !up : up;
	return <span className={"delta " + (good ? "up" : "down")}>{(up ? "▲ " : "▼ ") + pct(Math.abs(value), Math.abs(value) < 0.1 ? 1 : 0)}</span>;
}

export function DiffView({ removed = [], added = [] }) {
	return (
		<div className="diff">
			{removed.map((l, i) => (
				<div key={"r" + i} className="del">- {l}</div>
			))}
			{added.map((l, i) => (
				<div key={"a" + i} className="add">+ {l}</div>
			))}
		</div>
	);
}
