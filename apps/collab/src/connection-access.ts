export const accessIntervalMs = 15_000;

/** One decision per authenticated connection, shared by parallel frames and its idle timer. */
export function connectionAccess(exp: number, check: () => Promise<boolean>, now = Date.now) {
	let validUntil = 0;
	let pending: Promise<boolean> | undefined;
	let write = false;
	return async () => {
		const at = now();
		if (at >= exp * 1000) throw Error('expired');
		if (at < validUntil) return write;
		pending ??= check()
			.then((allowed) => {
				if (now() >= exp * 1000) throw Error('expired');
				write = allowed;
				validUntil = Math.min(at + accessIntervalMs, exp * 1000);
				return allowed;
			})
			.finally(() => {
				pending = undefined;
			});
		return pending;
	};
}
