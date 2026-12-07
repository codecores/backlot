// Yayın hattı: Studio'da "sync + Publish" işinin otomatiği. Her place için:
//   1) buluttaki place dosyasını indir (harita orada)   2) rojo build ile güncel kodu derle
//   3) merge.luau: yalnız Rojo'nun yönettiği düğümleri değiştir   4) rbxl-inspect: kod dışındaki her şey aynı mı (bağımsız kanıt)
//   5) yedeği sakla   6) Open Cloud ile yükle (Saved = deneme, Published = oyunculara)
// Doğrulama geçmeyen place YÜKLENMEZ. "dry" kipinde hiçbir şey yüklenmez (ne değişecek raporu).
import fs from "node:fs";
import path from "node:path";
import { ENGINE, dataPath } from "./paths.mjs";
import { exec, gitInfo, remoteState } from "./git.mjs";
import { getGame, gameDir, toolCwd } from "./registry.mjs";
import { keyFor, requireKey } from "./keys.mjs";
import { rbx } from "./http.mjs";
import { readJson, writeJson, logActivity, setSettings, getSettings } from "./store.mjs";
import { inspect, compare } from "../engine/rbxl-inspect.mjs";
import { t } from "./i18n.mjs";

// rbx-dom'un tanımadığı için düşürdüğü, boş olduğu bilinen özellikler (gövdenin hex'i). Başka kayıp = yükleme durur.
const BENIGN_LOST = { VoxelGridAssetContentMap: "020000000000000000" };

export async function studioRunning() {
	if (process.platform === "win32") {
		const r = await exec("tasklist", ["/FI", "IMAGENAME eq RobloxStudioBeta.exe", "/NH"]);
		return /RobloxStudioBeta/i.test(r.stdout);
	}
	const r = await exec("pgrep", ["-f", "RobloxStudio"]);
	return r.code === 0 && r.stdout.trim() !== "";
}

// Yayın için gereken araçlar bu bilgisayarda var mı
export async function tools(dir) {
	const cwd = toolCwd(dir);
	const [rojo, lune, git] = await Promise.all([exec("rojo", ["--version"], { cwd }), exec("lune", ["--version"], { cwd }), exec("git", ["--version"], { cwd })]);
	const v = (r) => (r.code === 0 ? r.stdout.trim().split("\n")[0] : null);
	return { rojo: v(rojo), lune: v(lune), git: v(git) };
}

export async function plan(gameId) {
	const game = getGame(gameId);
	const dir = gameDir(game); // proje klasörü yoksa NO_REPO
	const [git, publishKey, downloadKey, restartKey, studio, toolState, remote] = await Promise.all([gitInfo(dir), keyFor("publish"), keyFor("download"), keyFor("restart"), studioRunning(), tools(dir), remoteState(dir)]);
	if (!git.ok) {
		const parts = [t("The project folder could not be read as a git repository: {dir}. Publishing needs git to record which commit was shipped (for a submodule: git submodule update --init).", { dir })];
		if (git.detail) parts.push(t("git said: {detail}", { detail: git.detail }));
		if (git.denied && process.platform === "darwin") parts.push(t("macOS is blocking Backlot from this folder. Allow it in System Settings > Privacy & Security > Files and Folders (or Full Disk Access), or move the project out of Desktop, Documents and Downloads, then restart Backlot."));
		throw new Error(parts.join(" "));
	}
	const history = getHistory().filter((h) => h.gameId === gameId);
	const last = {};
	for (const run of history) for (const p of run.places) if (p.status === "uploaded" && !last[p.key]) last[p.key] = { time: run.time, mode: run.mode, version: p.versionNumber, commit: run.commit };
	return { game, git, canPublish: !!publishKey, canDownload: !!downloadKey, canRestart: !!restartKey, studioRunning: studio, lastByPlace: last, tools: toolState, remote, downloadReturns: getSettings().downloadReturns ?? "unknown" };
}

// Kod kontrolü: proje klasöründe ya da bir üstünde check.ps1 / check.sh varsa çalıştırılır (argüman: oyun klasörü).
// Betik yoksa kontrol atlanır (her projenin kendi denetim düzeni olur).
export async function runCheck(game) {
	const dir = gameDir(game);
	const name = process.platform === "win32" ? "check.ps1" : "check.sh";
	const home = [dir, path.dirname(dir)].find((d) => fs.existsSync(path.join(d, name)));
	if (!home) return { ok: true, skipped: true, output: t("{file} not found: code check skipped", { file: name }) };
	const arg = path.relative(home, dir) || ".";
	const r = process.platform === "win32" ? await exec("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(home, name), arg], { cwd: home }) : await exec("bash", [path.join(home, name), arg], { cwd: home });
	return { ok: r.code === 0, output: (r.stdout + r.stderr).trim() };
}

async function build(game, project, workDir) {
	const out = path.join(workDir, "code-" + project.replace(/\W+/g, "_") + ".rbxl");
	const r = await exec("rojo", ["build", path.join(gameDir(game), project), "-o", out], { cwd: toolCwd(gameDir(game)) });
	if (r.error?.code === "ENOENT") throw new Error(t("rojo not found: install rokit and run 'rokit install' in the repository root"));
	if (r.code !== 0) throw new Error(t("rojo build failed: {error}", { error: (r.stderr || r.stdout).trim().slice(0, 500) }));
	return out;
}

export async function downloadPlace(placeId, file) {
	const key = await requireKey("download");
	const meta = await rbx("https://apis.roblox.com/asset-delivery-api/v1/assetId/" + placeId, { key });
	if (!meta.location) throw new Error(t("No download URL was returned"));
	const bytes = await rbx(meta.location, { raw: true, timeout: 180000 });
	if (bytes.subarray(0, 8).toString("latin1") !== "<roblox!") throw new Error(t("The downloaded file is not a place file"));
	fs.writeFileSync(file, bytes);
	return bytes.length;
}

// rbxl-inspect fark türü (kod) -> okunur ad
const KIND_LABEL = { instance: "instance mismatch", opaque: "undecodable type, bytes differ", value: "value mismatch" };

function verify(original, merged, report) {
	const skip = report.managed.map((m) => m.path.replace(/^\//, ""));
	const result = compare(inspect(original), inspect(merged), skip);
	const created = report.created.length || 0;
	const problems = [];
	let addedAllowed = 0;
	for (const d of result.differences) {
		if (d.kind === "instance" && d.removed === 0 && addedAllowed + d.added <= created) {
			addedAllowed += d.added;
			continue;
		}
		problems.push(d.class + (d.prop ? "." + d.prop : "") + ": " + (KIND_LABEL[d.kind] ? t(KIND_LABEL[d.kind]) : d.kind) + (d.samples ? " (" + d.samples[0] + ")" : ""));
	}
	const benign = [];
	for (const l of result.lostProps) {
		const expected = BENIGN_LOST[l.prop];
		if (expected && l.hex === expected && l.bytes === expected.length / 2) benign.push(l.class + "." + l.prop);
		else problems.push(t("{prop}: property lost ({n} bytes)", { prop: l.class + "." + l.prop, n: l.bytes }));
	}
	// Gevşek eksen yuvarlaması yalnız motorun kendi yeniden ürettiği önbellek özelliklerinde kabul edilir
	const INTERNAL = new Set(["ModelMeshCFrame"]);
	const relaxed = [];
	for (const r of result.relaxed) {
		if (INTERNAL.has(r.prop)) relaxed.push(r.class + "." + r.prop + " x" + r.count);
		else problems.push(t("{prop}: rotation rounded x{count} ({sample})", { prop: r.class + "." + r.prop, count: r.count, sample: r.samples[0] }));
	}
	for (const n of result.newProps) problems.push(t("{prop}: unexpected new property ({n} bytes)", { prop: n.class + "." + n.prop, n: n.bytes }));
	if (Object.keys(report.outsideDiff || {}).length) problems.push(t("instance count changed outside the code: {diff}", { diff: JSON.stringify(report.outsideDiff) }));
	return { ok: problems.length === 0, problems, refs: result.refs, instances: result.instances, values: result.values, properties: result.properties, benign, relaxed, migrated: result.migrated.map((m) => m.class + "." + m.from + " → " + m.to) };
}

function summarize(report) {
	return {
		added: report.scripts.added,
		changed: report.scripts.changed,
		removed: report.scripts.removed,
		unchanged: report.scripts.unchanged,
		created: report.created,
		duplicatesRemoved: report.duplicatesRemoved,
		warnings: report.warnings,
		managed: report.managed.length,
	};
}

function asList(value) {
	return Array.isArray(value) ? value : [];
}

export function getHistory() {
	return readJson("history/releases.json", []);
}

// mode: "dry" (yükleme yok) | "saved" (deneme sürümü, oyunculara gitmez) | "published" (oyunculara)
export async function run({ gameId, placeKeys, mode = "dry", check = true, restart = false, note = "" }, emit = () => {}) {
	const game = getGame(gameId);
	const places = game.places.filter((p) => placeKeys.includes(p.key));
	if (!places.length) throw new Error(t("No place selected"));
	const runId = new Date().toISOString().replace(/[:.]/g, "-");
	const workDir = path.dirname(dataPath("work", game.id, "x"));
	const say = (place, step, status, message, data) => emit({ type: "release", runId, gameId, place, step, status, message, data });
	const git = await gitInfo(gameDir(game));
	const record = { id: runId, time: new Date().toISOString(), gameId, game: game.name, mode, note, commit: git.hash, subject: git.subject, dirty: git.dirtyCount, places: [], check: null, restarted: false };

	if (mode !== "dry") await requireKey("publish");

	if (check) {
		say(null, "check", "running", t("Code check (selene, stylua, luau-lsp)"));
		const result = await runCheck(game);
		record.check = result.ok;
		say(null, "check", result.ok ? "ok" : "failed", result.skipped ? t("Code check skipped (no check script)") : result.ok ? t("Checks passed") : t("Code check failed"), { output: result.output.slice(-4000) });
		if (!result.ok && mode !== "dry") {
			record.aborted = t("Code check failed");
			saveRecord(record);
			return record;
		}
	}

	const builds = {};
	for (const project of new Set(places.map((p) => p.project))) {
		say(null, "build", "running", t("Building code ({project})", { project }));
		try {
			builds[project] = await build(game, project, workDir);
			say(null, "build", "ok", t("{project} built", { project }));
		} catch (e) {
			say(null, "build", "failed", e.message);
			record.aborted = e.message;
			saveRecord(record);
			return record;
		}
	}

	for (const place of places) {
		const entry = { key: place.key, name: place.name, placeId: place.placeId, status: "pending" };
		record.places.push(entry);
		const original = path.join(workDir, place.key + ".original.rbxl");
		const merged = path.join(workDir, place.key + ".merged.rbxl");
		const reportFile = path.join(workDir, place.key + ".report.json");
		try {
			say(place.key, "download", "running", t("Downloading place"));
			entry.bytes = await downloadPlace(place.placeId, original);
			say(place.key, "merge", "running", t("Merging code"));
			const r = await exec("lune", ["run", path.join(ENGINE, "merge.luau"), original, builds[place.project], path.join(gameDir(game), place.project), merged, reportFile], { cwd: toolCwd(gameDir(game)) });
			if (r.error?.code === "ENOENT") throw new Error(t("lune not found: run 'rokit install' in the repository root"));
			if (r.code !== 0) throw new Error(t("Merge failed: {error}", { error: (r.stderr || r.stdout).trim().slice(-400) }));
			const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
			for (const k of ["created", "duplicatesRemoved", "warnings", "managed", "properties"]) report[k] = asList(report[k]);
			for (const k of ["added", "changed", "removed"]) report.scripts[k] = asList(report.scripts[k]);
			entry.diff = summarize(report);
			say(place.key, "verify", "running", t("Verifying place integrity"));
			entry.verify = verify(original, merged, report);
			if (!entry.verify.ok) throw new Error(t("Verification failed: {problems}", { problems: entry.verify.problems.slice(0, 3).join("; ") }));
			entry.mergedBytes = fs.statSync(merged).size;
			if (mode === "dry") {
				entry.status = "ready";
				say(place.key, "done", "ok", t("Ready (dry run: nothing uploaded)"), entry);
				continue;
			}
			const backup = dataPath("backups", game.id, place.key, runId + ".rbxl");
			fs.copyFileSync(original, backup);
			pruneBackups(path.dirname(backup), 5);
			entry.backup = backup;
			say(place.key, "upload", "running", mode === "published" ? t("Publishing") : t("Uploading saved draft"));
			const key = await requireKey("publish");
			const result = await rbx("https://apis.roblox.com/universes/v1/" + game.universeId + "/places/" + place.placeId + "/versions?versionType=" + (mode === "published" ? "Published" : "Saved"), {
				key,
				method: "POST",
				body: fs.readFileSync(merged),
				headers: { "content-type": "application/octet-stream" },
				timeout: 300000,
				retries: 1,
			});
			entry.versionNumber = result.versionNumber ?? null;
			entry.status = "uploaded";
			if (mode === "saved") {
				// Kendi kendini sınama: yüklenen deneme sürümü geri indirilince aynı mı? Aynıysa indirme "son kaydı" veriyor
				// demektir (Studio'da kaydedilip yayınlanmamış harita değişikliği de yayına girer); değilse "son yayını"
				// veriyordur ve kaydedilmiş ama yayınlanmamış harita değişiklikleri yayında geride kalır.
				try {
					say(place.key, "upload", "running", t("Reading back the uploaded version"));
					await new Promise((r) => setTimeout(r, 4000));
					const again = path.join(workDir, place.key + ".roundtrip.rbxl");
					await downloadPlace(place.placeId, again);
					// Roblox dosyayı kendi biçiminde yeniden yazar: bayt / özellik kümesi değil, script kaynakları karşılaştırılır
					// (geri indirilen dosyaya aynı kod yeniden yerleştirilince hiçbir script değişmemeli). Yalnız bu
					// yükleme en az bir script değiştirdiyse sonuç anlamlıdır; değilse "unknown" kalır.
					const rtReport = path.join(workDir, place.key + ".roundtrip.json");
					const rr = await exec("lune", ["run", path.join(ENGINE, "merge.luau"), again, builds[place.project], path.join(gameDir(game), place.project), "-", rtReport], { cwd: toolCwd(gameDir(game)) });
					if (rr.code !== 0) throw new Error((rr.stderr || rr.stdout).trim().slice(-200));
					const s = JSON.parse(fs.readFileSync(rtReport, "utf8")).scripts;
					const pending = asList(s.added).length + asList(s.changed).length + asList(s.removed).length;
					const hadChanges = entry.diff.added.length + entry.diff.changed.length + entry.diff.removed.length > 0;
					entry.roundtrip = !hadChanges ? "unknown: " + t("no script changed in this upload, could not be measured") : pending === 0 ? "saved" : "published";
					if (hadChanges) setSettings({ downloadReturns: entry.roundtrip });
				} catch (e) {
					entry.roundtrip = "unknown: " + e.message;
				}
			}
			say(place.key, "done", "ok", entry.versionNumber ? (mode === "published" ? t("Published · v{version}", { version: entry.versionNumber }) : t("Saved draft uploaded · v{version}", { version: entry.versionNumber })) : mode === "published" ? t("Published") : t("Saved draft uploaded"), entry);
		} catch (e) {
			entry.status = "failed";
			entry.error = e.message;
			say(place.key, "done", "failed", e.message, entry);
		}
	}

	if (restart && mode === "published" && record.places.every((p) => p.status === "uploaded")) {
		try {
			const key = await requireKey("restart");
			await rbx("https://apis.roblox.com/cloud/v2/universes/" + game.universeId + ":restartServers", { key, method: "POST", json: {} });
			record.restarted = true;
			say(null, "restart", "ok", t("Restarting servers"));
		} catch (e) {
			say(null, "restart", "failed", t("Could not restart servers: {error}", { error: e.message }));
		}
	}

	saveRecord(record);
	if (mode !== "dry") {
		const ok = record.places.filter((p) => p.status === "uploaded").length;
		logActivity("release", t(mode === "published" ? "{game}: {ok}/{total} places published ({commit})" : "{game}: {ok}/{total} places saved as draft ({commit})", { game: game.name, ok, total: record.places.length, commit: git.hash }), { runId });
	}
	emit({ type: "release", runId, gameId, step: "finished", status: "ok", data: record });
	return record;
}

function saveRecord(record) {
	if (record.mode === "dry") {
		writeJson("history/last-dry-" + record.gameId + ".json", record);
		return;
	}
	const history = getHistory();
	history.unshift(record);
	writeJson("history/releases.json", history.slice(0, 300));
}

function pruneBackups(dir, keep) {
	const files = fs.readdirSync(dir).filter((f) => f.endsWith(".rbxl")).sort().reverse();
	for (const f of files.slice(keep)) fs.unlinkSync(path.join(dir, f));
}

export function getLastDry(gameId) {
	return readJson("history/last-dry-" + gameId + ".json", null);
}

export async function restartServers(gameId) {
	const game = getGame(gameId);
	const key = await requireKey("restart");
	await rbx("https://apis.roblox.com/cloud/v2/universes/" + game.universeId + ":restartServers", { key, method: "POST", json: {} });
	logActivity("restart", t("{game}: servers restarted", { game: game.name }));
	return true;
}
