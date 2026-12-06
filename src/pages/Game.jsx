import React from "react";
import { BarChart3, Rocket, ShoppingBag, CalendarClock, UserSearch, Server, ExternalLink, Map as MapIcon } from "lucide-react";
import { useApp } from "../App.jsx";
import { call } from "../api.js";
import { Tabs, Button, Badge } from "../ui.jsx";
import { int } from "../format.js";
import { t, tn } from "../i18n.js";
import Summary from "./game/Summary.jsx";
import Release from "./game/Release.jsx";
import Products from "./game/Products.jsx";
import Events from "./game/Events.jsx";
import Players from "./game/Players.jsx";
import Servers from "./game/Servers.jsx";
import Places from "./game/Places.jsx";

// Etiketler İngilizce kaynak metin; çizilirken t() ile çevrilir
const TABS = [
	{ id: "summary", label: "Summary", icon: BarChart3 },
	{ id: "places", label: "Places", icon: MapIcon },
	{ id: "release", label: "Release", icon: Rocket },
	{ id: "products", label: "Products", icon: ShoppingBag },
	{ id: "events", label: "Events", icon: CalendarClock },
	{ id: "players", label: "Player data", icon: UserSearch },
	{ id: "servers", label: "Live servers", icon: Server },
];

export default function Game({ game, tab }) {
	const { live, go } = useApp();
	const l = live?.games.find((x) => x.gameId === game.id);
	const root = game.places.find((p) => p.root) ?? game.places[0];
	return (
		<div>
			<div className="page-head">
				{l?.icon ? <img className="hero" src={l.icon} alt="" /> : <span className="hero skeleton" style={{ width: 44, height: 44 }} />}
				<div className="grow">
					<h1 className="ellipsis" lang="en">{game.name}</h1>
					<div className="sub">
						{game.owner} · universe <span className="mono selectable">{game.universeId}</span>
					</div>
				</div>
				<Badge tone={l?.playing ? "good" : ""}>
					<span className={"dot" + (l?.playing ? " live" : "")} />
					{l ? tn(l.playing, "{n} player", "{n} players", { n: int(l.playing) }) : "…"}
				</Badge>
				<Button icon={ExternalLink} onClick={() => call("shell:open", "https://www.roblox.com/games/" + root.placeId)}>{t("Open on Roblox")}</Button>
				<Button icon={ExternalLink} onClick={() => call("shell:open", "https://create.roblox.com/dashboard/creations/experiences/" + game.universeId + "/overview")}>Creator Hub</Button>
			</div>
			<Tabs tabs={TABS.filter((x) => x.id !== "events" || game.configFile).map((x) => ({ ...x, label: t(x.label) }))} value={tab} onChange={(id) => go("game", { gameId: game.id, tab: id })} />
			{tab === "summary" && <Summary game={game} />}
			{tab === "places" && <Places game={game} />}
			{tab === "release" && <Release game={game} />}
			{tab === "products" && <Products game={game} />}
			{tab === "events" && game.configFile && <Events game={game} />}
			{tab === "players" && <Players game={game} />}
			{tab === "servers" && <Servers game={game} />}
		</div>
	);
}
