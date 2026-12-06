import React, { useState } from "react";
import { ExternalLink, Hammer, Settings2 } from "lucide-react";
import { call, useAsync } from "../../api.js";
import { Card, Button, Badge, Notice, Refresh } from "../../ui.jsx";
import { int } from "../../format.js";
import { t, tn } from "../../i18n.js";

// Oyunun bütün place'leri: kimlik, açık sunucu / oyuncu (herkese açık liste) ve kısayollar
export default function Places({ game }) {
	const servers = useAsync(() => call("metrics:servers", game.id), [game.id]);
	const [error, setError] = useState(null);
	const [opened, setOpened] = useState(null);
	const stat = (key) => servers.data?.find((r) => r.key === key);
	const openStudio = async (place) => {
		setError(null);
		try {
			await call("studio:open", { gameId: game.id, placeKey: place.key });
			setOpened(place.key);
			setTimeout(() => setOpened((k) => (k === place.key ? null : k)), 4000);
		} catch (e) {
			setError(e);
		}
	};
	return (
		<div className="stack">
			{error && <Notice tone="bad" title={t("Could not open Studio")}>{error.message}</Notice>}
			<Card title={t("Places")} hint={tn(game.places.length, "{n} place · universe {id}", "{n} places · universe {id}", { id: game.universeId })} actions={<Refresh onClick={servers.reload} loading={servers.loading} />}>
				<table className="table">
					<thead><tr><th>{t("Place")}</th><th>{t("Place ID")}</th><th>{t("Rojo project")}</th><th className="r">{t("Servers")}</th><th className="r">{t("Players")}</th><th /></tr></thead>
					<tbody>
						{game.places.map((p) => {
							const s = stat(p.key);
							return (
								<tr key={p.key}>
									<td>
										<b lang="en">{p.name}</b>{" "}
										{p.root && <Badge tone="accent" title={t("The place players join first")}>{t("start place")}</Badge>}{" "}
										{p.hidden && <Badge title={t("Not available in the game yet")}>{t("hidden")}</Badge>}
									</td>
									<td className="mono selectable">{p.placeId}</td>
									<td className="t2 mono">{p.project}</td>
									<td className="r">{s ? int(s.servers) : "–"}</td>
									<td className="r">{s ? int(s.players) : "–"}</td>
									<td>
										<div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
											<Button variant="primary" icon={Hammer} onClick={() => openStudio(p)}><span lang="en">{opened === p.key ? t("Opening…") : t("Open in Studio")}</span></Button>
											<Button icon={ExternalLink} title={t("Open on Roblox")} onClick={() => call("shell:open", "https://www.roblox.com/games/" + p.placeId)} />
											<Button icon={Settings2} title={t("Place settings in Creator Hub")} onClick={() => call("shell:open", "https://create.roblox.com/dashboard/creations/experiences/" + game.universeId + "/places/" + p.placeId + "/configure")} />
										</div>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
				<div className="muted" style={{ fontSize: 12, marginTop: 10 }}>{t("Server and player counts come from Roblox's public server list; reserved (private) servers are not shown here. \"Open in Studio\" launches Roblox Studio on this computer with that place (Studio must be signed in with an account that has access to the place).")}</div>
			</Card>
		</div>
	);
}
