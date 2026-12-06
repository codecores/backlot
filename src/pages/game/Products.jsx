import React, { useMemo, useState } from "react";
import { Pencil, Search, ShoppingBag } from "lucide-react";
import { useApp } from "../../App.jsx";
import { call, useAsync } from "../../api.js";
import { Card, Button, Badge, Notice, Modal, Async, Refresh, Field, Check, Segmented, Empty } from "../../ui.jsx";
import { int, robux, usd, money, robuxText, usdOf } from "../../format.js";
import { t, tn, tx } from "../../i18n.js";

export default function Products({ game }) {
	const { go, settings } = useApp();
	const list = useAsync(() => call("products:list", game.id), [game.id]);
	const sales = useAsync(() => call("sales:summary", { universeId: game.universeId, days: 30 }), [game.id]);
	const keys = useAsync(() => call("keys:describe"), []);
	const [kind, setKind] = useState("passes");
	const [query, setQuery] = useState("");
	const [editing, setEditing] = useState(null);
	const sold = useMemo(() => {
		const m = {};
		for (const a of sales.data?.byAsset ?? []) {
			m[a.assetId] = a;
			m[a.name] = a;
		}
		return m;
	}, [sales.data]);
	const canWrite = (k) => keys.data?.capabilities[k === "passes" ? "passWrite" : "productWrite"]?.available;

	return (
		<div className="stack">
			<Async state={list} rows={6} onKeys={() => go("keys")}>
				{(data) => {
					const rows = data[kind].filter((p) => !query || (p.name + " " + (p.localKey || "")).toLowerCase().includes(query.toLowerCase()));
					const drift = [...data.passes, ...data.products].filter((p) => p.drift);
					return (
						<>
							{drift.length > 0 && (
								<Notice tone="warn" title={tn(drift.length, "{n} product differs between the project folder and Roblox", "{n} products differ between the project folder and Roblox")}>
									{tx("{list}. The {file} file in the project folder and the product on Roblox do not match (this may be a change that has not been sent yet, or an edit made in the dashboard).", { list: drift.map((d) => d.localKey + " (" + [d.localPrice !== d.price ? t("price: {local} R$ in the project folder, {remote} R$ on Roblox", { local: d.localPrice, remote: d.price }) : null, d.localName !== d.name ? t("name: \"{local}\" in the project folder, \"{remote}\" on Roblox", { local: d.localName, remote: d.name }) : null].filter(Boolean).join("; ") + ")").join(" · "), file: <span className="mono">tools/store-products*.json</span> })}
								</Notice>
							)}
							<Card
								title={<Segmented value={kind} onChange={setKind} options={[{ value: "passes", label: "Game pass · " + data.passes.length }, { value: "products", label: "Developer product · " + data.products.length }]} />}
								actions={
									<div className="row">
										<div style={{ position: "relative", width: 220 }}>
											<Search size={14} className="muted" style={{ position: "absolute", left: 10, top: 10 }} />
											<input className="input" style={{ paddingLeft: 30 }} placeholder={t("Search products")} value={query} onChange={(e) => setQuery(e.target.value)} />
										</div>
										<Refresh onClick={list.reload} loading={list.loading} />
									</div>
								}
							>
								{rows.length === 0 ? (
									<Empty icon={ShoppingBag}>{t("No products")}</Empty>
								) : (
									<table className="table">
										<thead>
											<tr>
												<th>{t("Product")}</th>
												<th>{t("Code key")}</th>
												<th className="r">{t("Price")}</th>
												<th className="r">{t("Our share")}</th>
												<th className="r" title={t("From the imported sales export")}>{t("30-day sales")}</th>
												<th className="r">{t("30-day earnings")}</th>
												<th>{t("Status")}</th>
												<th />
											</tr>
										</thead>
										<tbody>
											{rows.map((p) => {
												const s = sold[String(p.id)] ?? sold[p.name];
												return (
													<tr key={p.id}>
														<td>
															<div className="row">
																{p.icon ? <img className="thumb" src={p.icon} alt="" /> : <span className="thumb" />}
																<div style={{ minWidth: 0, maxWidth: 300 }}>
																	<div className="ellipsis" style={{ fontWeight: 600 }}>{p.name}</div>
																	<div className="muted ellipsis" style={{ fontSize: 12 }} title={p.description}>{p.description || t("no description")}</div>
																</div>
															</div>
														</td>
														<td>{p.localKey ? <span className="mono">{p.localKey}</span> : <span className="muted">–</span>}</td>
														<td className="r">
															<b>{robux(p.price)}</b>
															<div className="muted" style={{ fontSize: 11.5 }}>{t("≈ {amount} for the player", { amount: usd((p.price ?? 0) * 0.0125) })}</div>
														</td>
														<td className="r t2">{money((p.price ?? 0) * 0.7)}</td>
														<td className="r">{s ? int(s.units) : <span className="muted">–</span>}</td>
														<td className="r">{s ? money(s.revenue) : <span className="muted">–</span>}</td>
														<td>
															<div className="row" style={{ gap: 5 }}>
																<Badge tone={p.forSale ? "good" : ""}>{p.forSale ? t("for sale") : t("not for sale")}</Badge>
																{p.drift && <Badge tone="warn" title={t("In the project folder: {name} · {price} R$", { name: p.localName, price: p.localPrice })}>{t("project folder differs")}</Badge>}
															</div>
														</td>
														<td className="r"><Button size="small" icon={Pencil} disabled={!canWrite(p.kind)} title={canWrite(p.kind) ? t("Edit") : t("No API key with edit permission")} onClick={() => setEditing(p)} /></td>
													</tr>
												);
											})}
										</tbody>
									</table>
								)}
							</Card>
							<div className="muted" style={{ fontSize: 12 }}>
								{sales.data && !sales.data.empty
									? t("\"Our share\" is 70% of the price; the dollar value uses the DevEx rate ({rate} $/R$, change it in Settings). Sales figures come from the imported sales export ({from} – {to}).", { rate: settings.devexRate, from: sales.data.range.from, to: sales.data.range.to })
									: t("\"Our share\" is 70% of the price; the dollar value uses the DevEx rate ({rate} $/R$, change it in Settings). Sales figures come from the imported sales export (not imported yet: see the Revenue page).", { rate: settings.devexRate })}
							</div>
						</>
					);
				}}
			</Async>
			{editing && <EditProduct game={game} product={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />}
		</div>
	);
}

function EditProduct({ game, product, onClose, onSaved }) {
	const [name, setName] = useState(product.name);
	const [description, setDescription] = useState(product.description);
	const [price, setPrice] = useState(String(product.price ?? ""));
	const [forSale, setForSale] = useState(product.forSale);
	const [step, setStep] = useState("edit");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const patch = {};
	if (name !== product.name) patch.name = name;
	if (description !== product.description) patch.description = description;
	if (Number(price) !== product.price) patch.price = Number(price);
	if (forSale !== product.forSale) patch.forSale = forSale;
	const changes = Object.keys(patch);
	const valid = name.trim() && Number.isInteger(Number(price)) && Number(price) >= 1;
	const label = { name: t("Name"), description: t("Description"), price: t("Price"), forSale: t("For sale") };
	const show = (k, v) => (k === "forSale" ? (v ? t("yes") : t("no")) : k === "price" ? v + " Robux" : String(v));
	const save = async () => {
		setBusy(true);
		setError(null);
		try {
			await call("products:update", { gameId: game.id, kind: product.kind, id: product.id, current: { name: product.name, description: product.description, price: product.price, forSale: product.forSale }, patch });
			onSaved();
		} catch (e) {
			setError(e);
			setBusy(false);
		}
	};
	return (
		<Modal
			title={step === "edit" ? t("Edit product") : t("Confirm change")}
			onClose={onClose}
			footer={
				step === "edit" ? (
					<>
						<Button onClick={onClose}>{t("Cancel")}</Button>
						<Button variant="primary" disabled={!changes.length || !valid} onClick={() => setStep("confirm")}>{t("Continue")}</Button>
					</>
				) : (
					<>
						<Button onClick={() => setStep("edit")} disabled={busy}>{t("Back")}</Button>
						<Button variant="primary" busy={busy} onClick={save}>{t("Update on Roblox")}</Button>
					</>
				)
			}
		>
			{step === "edit" ? (
				<div className="stack">
					<div className="row">
						{product.icon && <img className="thumb" src={product.icon} alt="" />}
						<div className="muted mono selectable">{product.kind === "passes" ? "game pass" : "developer product"} · {product.id}{product.localKey ? " · " + product.localKey : ""}</div>
					</div>
					<Field label={t("Name")}><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} /></Field>
					<Field label={t("Description")} help={t("The description should state what the product actually does.")}><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></Field>
					<div className="grid cols-2">
						<Field label={t("Price (Robux)")} help={valid ? t("≈ {usd} for the player · {robux} for us ({net})", { usd: usd(Number(price) * 0.0125), robux: robuxText(Number(price) * 0.7), net: usdOf(Number(price) * 0.7) }) : t("A whole number, 1 or greater")}>
							<input className="input num" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))} />
						</Field>
						<Field label={t("Availability")}><div style={{ height: 34, display: "flex", alignItems: "center" }}><Check checked={forSale} onChange={setForSale}>{t("For sale")}</Check></div></Field>
					</div>
				</div>
			) : (
				<div className="stack">
					<div>{tx("{name} changes in the live game immediately:", { name: <b>{product.name}</b> })}</div>
					<table className="table">
						<thead><tr><th>{t("Field")}</th><th>{t("Current")}</th><th>{t("New")}</th></tr></thead>
						<tbody>
							{changes.map((k) => (
								<tr key={k}><td>{label[k]}</td><td className="t2">{show(k, product[k])}</td><td><b>{show(k, patch[k])}</b></td></tr>
							))}
						</tbody>
					</table>
					{product.localKey && patch.price !== undefined && <Notice tone="info">{tx("The price in {file} in the project folder must be updated separately (if the game code shows the price from there).", { file: <span className="mono">{product.localFile}</span> })}</Notice>}
					{error && <Notice tone="bad" title={t("Update failed")}>{error.message}</Notice>}
				</div>
			)}
		</Modal>
	);
}
