import { timeToMinutes } from './dates.ts';
import type { CalendarDate, Timestamp } from './records.ts';

/** The calendar date of a moment in a time zone, e.g. the tenant's, wherever the code runs. */
export function calendarDateIn(value: Timestamp, timeZone: string): CalendarDate {
	return calendarDatesIn(timeZone)(value);
}

/** Reuse one formatter when grouping a list of timestamps into local calendar days. */
export function calendarDatesIn(timeZone: string) {
	const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
	return (value: Timestamp): CalendarDate => formatter.format(new Date(value));
}

const minute = 60_000;

/** Convert the wall clock in a workspace to instants. Reuse the formatter for every day of a schedule. */
export function zonedDays(timeZone: string) {
	const offsets = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' });
	function offsetAt(ms: number): number {
		const part = offsets.formatToParts(ms).find((p) => p.type === 'timeZoneName')!.value;
		const match = /^GMT([+-])(\d+)(?::(\d+))?$/.exec(part);
		return match ? (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3] ?? 0)) * minute : 0;
	}
	return function localDay(date: CalendarDate) {
		const utc = Date.parse(date + 'T00:00Z'),
			early = offsetAt(utc - 12 * 60 * minute),
			late = offsetAt(utc + 16 * 60 * minute);
		// On a clock change one wall-clock minute can name two instants, or none.
		function instants(wallMinute: number): number[] {
			const wall = utc + wallMinute * minute;
			if (early === late) return [wall - early];
			return [early, late].filter((offset) => offsetAt(wall - offset) === offset).map((offset) => wall - offset);
		}
		function boundary(wallMinute: number, latest: boolean) {
			let options = instants(wallMinute);
			// Advance a boundary inside the spring gap to the first actual instant.
			while (!options.length) options = instants(++wallMinute);
			return latest ? Math.max(...options) : Math.min(...options);
		}
		return { instants, boundary, weekday: new Date(utc).getUTCDay() || 7 };
	};
}

/** One office clock for every instant in a plan, independent of the device's local time. */
export function wallMinutesIn(timeZone: string) {
	const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	return (instant: string) => timeToMinutes(clock.format(new Date(instant)));
}
