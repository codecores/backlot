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
	return { ...state, reload: load };
}
