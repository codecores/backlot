import React, { useState } from "react";
import { RotateCcw, Server } from "lucide-react";
import { useApp } from "../../App.jsx";
import { call, useAsync } from "../../api.js";
import { Card, Button, Badge, Notice, Modal, Async, Refresh } from "../../ui.jsx";
import { BarList } from "../../charts.jsx";
import { int, dec } from "../../format.js";
import { t, tn, tx } from "../../i18n.js";

export default function Servers({ game }) {
	const { live, go } = useApp();
	const servers = useAsync(() => call("metrics:servers", game.id), [game.id]);
	const places = useAsync(() => call("metrics:breakdown", { gameId: game.id, metric: "PeakConcurrentPlayers", dimension: "Place", days: 7 }), [game.id]);
	const keys = useAsync(() => call("keys:describe"), []);
	const [confirm, setConfirm] = useState(false);
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState(null);
	const playing = live?.games.find((g) => g.gameId === game.id)?.playing ?? 0;
	const canRestart = keys.data?.capabilities.restart.available;

	const restart = async () => {
		setBusy(true);
		try {
			await call("release:restart", game.id);
			setResult({ ok: true });
		} catch (e) {
			setResult({ ok: false, message: e.message });
		}
		setBusy(false);
		setConfirm(false);
	};

	return (
		<div className="stack">
			{result && <Notice tone={result.ok ? "good" : "bad"} title={result.ok ? t("Servers are restarting") : t("Restart failed")}>{result.message}</Notice>}
			<Card title={t("Running servers")} hint={t("public list")} actions={<Refresh onClick={servers.reload} loading={servers.loading} />}>
				<Async state={servers} rows={4}>
					{(rows) => {
						const total = rows.reduce((a, r) => a + r.players, 0);
						return (
							<>
								{total === 0 && playing > 0 && (
									<Notice tone="info" title={tn(playing, "{n} player online, but no servers in the public list", "{n} players online, but no servers in the public list", { n: int(playing) })}>
										{t("If the game moves players to reserved (private) servers, Roblox does not show them in the public list. See the analytics breakdown below for the per-place split.")}
									</Notice>
								)}
								<table className="table" style={{ marginTop: total === 0 && playing > 0 ? 12 : 0 }}>
									<thead><tr><th>{t("Place")}</th><th className="r">{t("Servers")}</th><th className="r">{t("Players")}</th><th className="r">{t("Server size")}</th><th className="r">{t("Avg FPS")}</th><th className="r">{t("Avg ping")}</th></tr></thead>
									<tbody>
										{rows.map((r) => (
											<tr key={r.key}>
												<td><b>{r.name}</b> {r.error && <Badge tone="bad" title={r.error}>{t("read failed")}</Badge>}</td>
												<td className="r">{int(r.servers)}</td>
												<td className="r">{int(r.players)}</td>
												<td className="r">{r.maxPlayers ?? "–"}</td>
												<td className="r">{r.avgFps ? dec(r.avgFps) : "–"}</td>
												<td className="r">{r.avgPing ? t("{n} ms", { n: int(r.avgPing) }) : "–"}</td>
											</tr>
										))}
									</tbody>
								</table>
							</>
						);
					}}
				</Async>
			</Card>
			<div className="grid cols-2">
				<Card title={t("Players per place")} hint={t("peak concurrent players, 7-day average")}>
					<Async state={places} rows={4} onKeys={() => go("keys")}>
						{(rows) => <BarList rows={rows} format={(v) => int(v)} max={10} />}
					</Async>
				</Card>
				<Card title={t("Restart servers")}>
					<div className="stack">
						<div className="t2">{t("All running servers shut down and players land on servers running the new version. Use it after updates that change the data schema, so old and new code never run side by side.")}</div>
						{!canRestart && <Notice tone="warn">{tx("This requires an API key with the {scope} permission.", { scope: <span className="mono">universe: write</span> })}</Notice>}
						<div><Button variant="danger" icon={RotateCcw} disabled={!canRestart} onClick={() => setConfirm(true)}>{t("Restart servers")}</Button></div>
					</div>
				</Card>
			</div>
			{confirm && (
				<Modal title={t("Restart servers")} onClose={() => setConfirm(false)} footer={<><Button onClick={() => setConfirm(false)}>{t("Cancel")}</Button><Button variant="danger" busy={busy} icon={Server} onClick={restart}>{t("Yes, restart")}</Button></>}>
					<Notice tone="warn" title={tn(playing, "{name} · {n} player online now", "{name} · {n} players online now", { name: game.name, n: int(playing) })}>{t("Everyone in the game is disconnected and has to reconnect.")}</Notice>
				</Modal>
			)}
		</div>
	);
}
