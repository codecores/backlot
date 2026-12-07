// Bir oyun klasörünün git durumu (alt modül olabilir): yayınlanan kodun hangi commit olduğu kayda geçer.
import { execFile } from "node:child_process";
import { toolEnv } from "./paths.mjs";
import { t } from "./i18n.mjs";

export function exec(cmd, args, options = {}) {
	return new Promise((resolve) => {
		execFile(cmd, args, { env: toolEnv(), maxBuffer: 64 * 1024 * 1024, windowsHide: true, ...options }, (error, stdout, stderr) => {
			resolve({ code: error ? (error.code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr), error });
		});
	});
}

// cwd: oyunun proje klasörü (tam yol) ya da null
export async function gitInfo(cwd) {
	if (!cwd) return { ok: false, error: t("project folder not selected"), noRepo: true };
	const [head, status, branch] = await Promise.all([
		exec("git", ["log", "-1", "--format=%h%x1f%s%x1f%cI%x1f%an"], { cwd }),
		exec("git", ["status", "--porcelain"], { cwd }),
		exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd }),
	]);
	if (head.code !== 0) {
		// git'in kendi sözü (ya da git hiç çalışmadıysa süreç hatası): sebep ekranda görünsün
		const detail = (head.stderr.trim() || head.error?.message || "").split("\n").slice(0, 3).join(" ").slice(0, 400);
		return { ok: false, error: t("could not read git"), detail, denied: /operation not permitted|permission denied|EPERM|EACCES/i.test(detail) };
	}
	const [hash, subject, date, author] = head.stdout.trim().split("\x1f");
	const dirty = status.stdout.split("\n").filter(Boolean).map((l) => ({ state: l.slice(0, 2).trim(), file: l.slice(3) }));
	return { ok: true, hash, subject, date, author, branch: branch.stdout.trim(), dirty, dirtyCount: dirty.length };
}

export async function recentCommits(cwd, n = 15) {
	if (!cwd) return [];
	const r = await exec("git", ["log", "-" + n, "--format=%h%x1f%s%x1f%cI%x1f%an"], { cwd });
	return r.stdout.split("\n").filter(Boolean).map((l) => {
		const [hash, subject, date, author] = l.split("\x1f");
		return { hash, subject, date, author };
	});
}

// Yerel kod uzak depoya göre nerede: geride (pull gerek) / ileride (push edilmemiş). Yayın yereldeki kodu gönderdiği için
// geride kalan kopyayla yayınlamak başkasının değişikliğini canlıdan geri alır. Ağ yoksa "bilinmiyor" döner, engellemez.
export async function remoteState(cwd) {
	if (!cwd) return { known: false, reason: t("project folder not selected") };
	const env = { ...toolEnv(), GIT_TERMINAL_PROMPT: "0" };
	const fetched = await exec("git", ["fetch", "--quiet"], { cwd, env, timeout: 20000 });
	let ref = null;
	const up = await exec("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], { cwd });
	if (up.code === 0) ref = up.stdout.trim();
	else {
		// Alt modül çoğu zaman dalsız (detached) durur: uzak deponun varsayılan dalıyla karşılaştır
		const head = await exec("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], { cwd });
		if (head.code === 0) ref = head.stdout.trim();
	}
	if (!ref) return { known: false, reason: t("remote branch not found"), fetched: fetched.code === 0 };
	const count = await exec("git", ["rev-list", "--left-right", "--count", "HEAD..." + ref], { cwd });
	if (count.code !== 0) return { known: false, reason: t("could not compare"), fetched: fetched.code === 0 };
	const [ahead, behind] = count.stdout.trim().split(/\s+/).map(Number);
	let commits = [];
	if (behind > 0) {
		const log = await exec("git", ["log", "--format=%h%x1f%s%x1f%an%x1f%cI", "-6", "HEAD.." + ref], { cwd });
		commits = log.stdout.split("\n").filter(Boolean).map((l) => {
			const [hash, subject, author, date] = l.split("\x1f");
			return { hash, subject, author, date };
		});
	}
	return { known: true, ref, ahead, behind, commits, fetched: fetched.code === 0 };
}
