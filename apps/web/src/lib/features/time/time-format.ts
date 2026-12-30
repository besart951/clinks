/** Minutes as «8:24», with a sign when asked («+0:33», «−1:05»). */
export function formatMinutes(minutes: number, signed = false): string {
	const sign = minutes < 0 ? '−' : signed && minutes > 0 ? '+' : '';
	const abs = Math.abs(Math.round(minutes));
	return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

/** Seconds as «05:12:09» for the live clock. */
export function formatClock(seconds: number): string {
	const s = Math.floor(seconds);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
