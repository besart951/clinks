/** A full working day: the end of a person's load bar. */
export const dayTargetMinutes = 8 * 60;
/** Beyond this a day counts as overbooked and shows in red. */
export const overloadMinutes = 8.5 * 60;

/** «7:30» rather than «07:30», for hours of work rather than a time of day. */
export function workHours(minutes: number): string {
	const sign = minutes < 0 ? '-' : '';
	const total = Math.abs(Math.round(minutes));
	return `${sign}${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** How full a person's day is: the bar's share (0–1) and whether it is overbooked. */
export function dayLoad(minutes: number): { share: number; over: boolean } {
	return { share: Math.min(1, Math.max(0, minutes / dayTargetMinutes)), over: minutes > overloadMinutes };
}

/** «1 Einsatz», «3 Einsätze». */
export function visitCount(
	workspace: { t(key: string, params?: Record<string, string | number>): string },
	count: number,
) {
	return count === 1 ? workspace.t('ui.ws.spitex.count_one') : workspace.t('ui.ws.spitex.count', { count });
}
