import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
	constructor(r) {
		super(r.error);
		this.code = r.code;
		this.capability = r.capability;
		this.status = r.status;
	}
}

export async function call(name, args) {
	const r = await window.backlot.call(name, args);
	if (!r.ok) throw new ApiError(r);
	return r.value;
}

export function onEvent(callback) {
	return window.backlot.on(callback);
}

// ---- Bağlantı durumu: ana süreç (isteklerin sonucu + yoklama) ve tarayıcının online/offline olayları.
// Bağlantı gelince hata vermiş bütün açık yüklemeler kendiliğinden yeniden denenir.
let online = true;
const netWatchers = new Set();
const mounted = new Set(); // açık useAsync'ler: { reload, failed }
function setNet(value) {
	if (value === online) return;
	online = value;
	for (const fn of netWatchers) fn(value);
	if (value) for (const h of mounted) if (h.failed()) h.reload();
}
if (typeof window !== "undefined" && window.backlot) {
	const ask = (name) => window.backlot.call(name).then((r) => r.ok && setNet(!!r.value)).catch(() => {});
	window.backlot.on((e) => e.type === "net" && setNet(e.online));
	window.addEventListener("offline", () => ask("net:check"));
	window.addEventListener("online", () => ask("net:check"));
	ask("net:status");
}
export function useOnline() {
	const [value, setValue] = useState(online);
	useEffect(() => {
		setValue(online);
		netWatchers.add(setValue);
		return () => netWatchers.delete(setValue);
	}, []);
	return value;
}

// Veri yükleme: { data, error, loading, reload }. Bağımlılık değişince yeniden yükler; eski yanıt yenisini ezmez.
export function useAsync(fn, deps = []) {
	const [state, setState] = useState({ data: null, error: null, loading: true });
	const ticket = useRef(0);
	const load = useCallback(() => {
		const mine = ++ticket.current;
		setState((s) => ({ ...s, loading: true, error: null }));
		Promise.resolve()
			.then(fn)
			.then((data) => mine === ticket.current && setState({ data, error: null, loading: false }))
			.catch((error) => mine === ticket.current && setState({ data: null, error, loading: false }));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, deps);
	useEffect(load, [load]);
	const live = useRef({});
	live.current = { reload: load, failed: () => !!state.error };
	useEffect(() => {
		const handle = { reload: () => live.current.reload(), failed: () => live.current.failed() };
		mounted.add(handle);
		return () => mounted.delete(handle);
	}, []);
	return { ...state, reload: load };
}
