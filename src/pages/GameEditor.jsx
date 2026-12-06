// Oyun ekleme / düzenleme penceresi. Ekleme: kimlik ya da bağlantı yapıştırılır, oyun ve place'leri Roblox'tan bulunur.
// Kayıt kullanıcının bilgisayarında durur. Proje klasörü ve alttaki alanlar isteğe bağlıdır: yalnız ilgili özelliği açar.
import React, { useState } from "react";
import { Search, FolderOpen, Trash2, X } from "lucide-react";
import { call } from "../api.js";
import { Modal, Button, Badge, Field, Check, Notice } from "../ui.jsx";
import { t } from "../i18n.js";

export default function GameEditor({ game, onClose, onSaved }) {
	const editing = !!game;
	const [query, setQuery] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const [draft, setDraft] = useState(game ? { ...game, places: game.places.map((p) => ({ ...p, on: true })) } : null);
	const [projects, setProjects] = useState(null);
	const [confirmRemove, setConfirmRemove] = useState(false);
	const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
	const setPlace = (placeId, patch) => setDraft((d) => ({ ...d, places: d.places.map((p) => (p.placeId === placeId ? { ...p, ...patch } : p)) }));

	const run = async (fn) => {
		setBusy(true);
		setError(null);
		try {
			await fn();
		} catch (e) {
			setError(e);
		}
		setBusy(false);
	};
	const lookup = () => run(async () => {
		const found = await call("games:lookup", query);
		if (found.existingId) throw new Error(t("{name} is already added.", { name: found.name }));
		setDraft({ name: found.name, universeId: found.universeId, owner: found.owner || "", private: found.private, places: found.places.map((p) => ({ ...p, project: "default.project.json", on: true })) });
	});
	// Roblox'taki place listesini yeniden okur: yeni açılan place'ler eklenir
	const refreshPlaces = () => run(async () => {
		const found = await call("games:lookup", String(draft.universeId));
		const known = new Set(draft.places.map((p) => p.placeId));
		const fresh = found.places.filter((p) => !known.has(p.placeId)).map((p) => ({ ...p, root: false, project: draft.places[0]?.project || "default.project.json", on: false, isNew: true }));
		if (!fresh.length) throw new Error(t("Roblox has no places that aren't already listed."));
		set({ places: [...draft.places, ...fresh] });
	});
	const pickDir = () => run(async () => {
		const r = await call("games:pickDir");
		if (!r) return;
		set({ dir: r.dir });
		setProjects(r.projects);
		// Kayıtlı proje dosyası klasörde yoksa ilk bulunana çek
		if (r.projects.length) setDraft((d) => ({ ...d, places: d.places.map((p) => (r.projects.includes(p.project) ? p : { ...p, project: r.projects[0] })) }));
	});
	const save = () => run(async () => {
		const saved = await call("games:save", { ...draft, places: draft.places.filter((p) => p.on) });
		onSaved?.(saved);
		onClose();
	});
	const remove = () => run(async () => {
		await call("games:remove", game.id);
		onSaved?.(null);
		onClose();
	});

	if (!draft) {
		return (
			<Modal title={t("Add game")} onClose={onClose} footer={<><Button onClick={onClose}>{t("Cancel")}</Button><Button variant="primary" icon={Search} busy={busy} disabled={!query.trim()} onClick={lookup}>{t("Find game")}</Button></>}>
				<div className="stack">
					<Field label={t("Game link, place ID or universe ID")} help={t("Example: roblox.com/games/1234567890/Game-Name. A public game needs no API key; for a private game, add a key with the 'universe: read' permission so its name can be read.")}>
						<input className="input" autoFocus value={query} placeholder="https://www.roblox.com/games/…" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && query.trim() && lookup()} />
					</Field>
					{error && <Notice tone="bad">{error.message}</Notice>}
				</div>
			</Modal>
		);
	}
	const selected = draft.places.filter((p) => p.on);
	return (
		<Modal
			wide
			title={editing ? t("Edit game") : t("Add game")}
			onClose={onClose}
			footer={
				<>
					{editing && !confirmRemove && <Button variant="ghost" icon={Trash2} onClick={() => setConfirmRemove(true)}>{t("Remove from list")}</Button>}
					{confirmRemove && <><span className="t2">{t("The game is removed from the list; the game on Roblox and stored data are not touched.")}</span><Button variant="danger" busy={busy} onClick={remove}>{t("Yes, remove")}</Button></>}
					<span className="grow" />
					<Button onClick={onClose}>{t("Cancel")}</Button>
					<Button variant="primary" busy={busy} disabled={!draft.name.trim() || !selected.length} onClick={save}>{editing ? t("Save") : t("Add this game")}</Button>
				</>
			}
		>
			<div className="stack">
				{error && <Notice tone="bad">{error.message}</Notice>}
				<div className="grid cols-2">
					<Field label={t("Game name")}><input className="input" value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
					<Field label={t("Universe ID")}><div className="input mono selectable" style={{ display: "flex", alignItems: "center" }}>{draft.universeId}{draft.owner ? <span className="muted" style={{ marginLeft: 10, fontFamily: "inherit" }}>· {draft.owner}</span> : null}</div></Field>
				</div>
				<div>
					<div className="row" style={{ marginBottom: 6 }}>
						<b className="grow">{t("Places")} <span className="muted" style={{ fontWeight: 400 }}>· {t("{selected} / {total} selected", { selected: selected.length, total: draft.places.length })}</span></b>
						{editing && <Button size="small" variant="ghost" busy={busy} onClick={refreshPlaces}>{t("Refresh from Roblox")}</Button>}
					</div>
					<table className="table">
						<thead><tr><th style={{ width: 28 }} /><th>{t("Name")}</th><th>{t("Place ID")}</th><th>{t("Rojo project file")}</th><th /></tr></thead>
						<tbody>
							{draft.places.map((p) => (
								<tr key={p.placeId} style={p.on ? undefined : { opacity: 0.5 }}>
									<td><input type="checkbox" checked={p.on} onChange={(e) => setPlace(p.placeId, { on: e.target.checked })} /></td>
									<td><input className="input" style={{ height: 30 }} value={p.name} onChange={(e) => setPlace(p.placeId, { name: e.target.value })} /></td>
									<td className="mono selectable">{p.placeId}</td>
									<td>
										{projects?.length ? (
											<select className="select" style={{ height: 30 }} value={p.project} onChange={(e) => setPlace(p.placeId, { project: e.target.value })}>{projects.map((f) => <option key={f} value={f}>{f}</option>)}</select>
										) : (
											<input className="input mono" style={{ height: 30 }} value={p.project} onChange={(e) => setPlace(p.placeId, { project: e.target.value })} />
										)}
									</td>
									<td>{p.root && <Badge tone="accent">{t("start place")}</Badge>} {p.isNew && <Badge tone="info">{t("new")}</Badge>}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<Field label={t("Project folder (optional)")} help={t("The folder that holds the Rojo project file. Only needed for publishing without opening Studio and for the event schedule; the metrics, products, revenue and players pages work without it.")}>
					<div className="row">
						<div className="input mono selectable grow ellipsis" style={{ display: "flex", alignItems: "center" }}>{draft.dir || (draft.folder ? t("shared repository / {folder}", { folder: draft.folder }) : t("not selected"))}</div>
						<Button icon={FolderOpen} onClick={pickDir}>{t("Select")}</Button>
						{draft.dir && <Button icon={X} title={t("Remove folder")} onClick={() => { set({ dir: "" }); setProjects(null); }} />}
					</div>
				</Field>
				<div className="grid cols-2">
					<Field label={t("Player data DataStore name")} help={t("For the Player data tab. Defaults to PlayerData.")}><input className="input mono" value={draft.datastore || ""} placeholder="PlayerData" onChange={(e) => set({ datastore: e.target.value })} /></Field>
					<Field label={t("Player key format")} help={t("The DataStore key of one player's record; {userId} is replaced with the player's user ID. Default: player_{userId}.", { userId: "{userId}" })}><input className="input mono" value={draft.playerKey || ""} placeholder="player_{userId}" onChange={(e) => set({ playerKey: e.target.value })} /></Field>
					<Field label={t("Live sales feed")} help={t("The MemoryStore list name, if the SalesFeed module is added to the game. If empty, revenue comes daily from Roblox analytics.")}><input className="input mono" value={draft.salesFeed || ""} placeholder={t("none")} onChange={(e) => set({ salesFeed: e.target.value })} /></Field>
					<Field label={t("Event schedule file")} help={t("The file that holds the Config.ADMIN_ABUSE schedule (relative to the project folder). If empty, the Events tab is hidden.")}><input className="input mono" value={draft.configFile || ""} placeholder={t("none")} onChange={(e) => set({ configFile: e.target.value })} /></Field>
				</div>
			</div>
		</Modal>
	);
}
