import type { CalendarDate, TenantOwned, Timestamp } from './types.ts';
import type { UserId, WorkBlockId, WorkDayId, WorkWeekId } from './ids.ts';
import { addDays, isoWeekday, minutesBetween, startOfWeek } from './dates.ts';
import { unreachable } from './unreachable.ts';

/** Working time of staff (Zeiterfassung): stamped or entered blocks, the kind of a day, the handed-in week. */

export const workBlockKinds = ['work', 'break'] as const;
export type WorkBlockKind = (typeof workBlockKinds)[number];

export const workDayKinds = ['work', 'vacation', 'sick', 'training', 'compensation', 'holiday', 'off'] as const;
export type WorkDayKind = (typeof workDayKinds)[number];

export const workWeekStatuses = ['submitted', 'approved'] as const;
export type WorkWeekStatus = (typeof workWeekStatuses)[number];

export const workExtraKinds = ['expense', 'surcharge'] as const;
export type WorkExtraKind = (typeof workExtraKinds)[number];

export type WorkBlock = TenantOwned<WorkBlockId> & {
	userId: UserId;
	date: CalendarDate;
	startsAt: Timestamp;
	/** Null while the clock runs. */
	endsAt: Timestamp | null;
	kind: WorkBlockKind;
	note: string;
};

/** An expense (amount in Rappen) or a surcharge (amount in percent) recorded for a day. */
export type WorkExtra = { id: string; kind: WorkExtraKind; label: string; amount: number };

export type WorkDay = TenantOwned<WorkDayId> & {
	userId: UserId;
	date: CalendarDate;
	kind: WorkDayKind;
	half: boolean;
	note: string;
	extras: WorkExtra[];
};

export type WorkWeek = TenantOwned<WorkWeekId> & {
	userId: UserId;
	/** The Monday of the week. */
	weekStart: CalendarDate;
	status: WorkWeekStatus;
	decidedBy: UserId | null;
	decidedAt: Timestamp | null;
};

export const isWorkBlockKind = (value: string): value is WorkBlockKind =>
	(workBlockKinds as readonly string[]).includes(value);
export const isWorkDayKind = (value: string): value is WorkDayKind =>
	(workDayKinds as readonly string[]).includes(value);

/** A full-time week in Switzerland when the employment does not say otherwise: 42 hours. */
export const defaultWeeklyTargetMinutes = 42 * 60;

/** Minutes a block lasts; a running block lasts until `now`. */
export function blockMinutes(block: Pick<WorkBlock, 'startsAt' | 'endsAt'>, now: Timestamp): number {
	return Math.max(0, Math.floor(minutesBetween(block.startsAt, block.endsAt ?? now)));
}

export type DayTotals = { work: number; breaks: number; running: WorkBlockKind | null };

export function dayTotals(
	blocks: readonly Pick<WorkBlock, 'startsAt' | 'endsAt' | 'kind'>[],
	now: Timestamp,
): DayTotals {
	let work = 0,
		breaks = 0,
		running: WorkBlockKind | null = null;
	for (const block of blocks) {
		const minutes = blockMinutes(block, now);
		if (block.kind === 'work') work += minutes;
		else breaks += minutes;
		if (block.endsAt === null) running = block.kind;
	}
	return { work, breaks, running };
}

/** Minimum break by working time (ArG Art. 15): 15 min over 5½ h, 30 min over 7 h, 60 min over 9 h. */
export function requiredBreakMinutes(workMinutes: number): number {
	if (workMinutes > 9 * 60) return 60;
	if (workMinutes > 7 * 60) return 30;
	if (workMinutes > 5.5 * 60) return 15;
	return 0;
}

/** The planned time of a day: the weekly target spread over Monday to Friday. */
export function dailyTargetMinutes(date: CalendarDate, weeklyTargetMinutes: number | null): number {
	if (isoWeekday(date) > 5) return 0;
	return Math.round((weeklyTargetMinutes ?? defaultWeeklyTargetMinutes) / 5);
}

/** Time a day kind counts as worked: absences that are paid count as the planned time (half for half days). */
export function creditedMinutes(kind: WorkDayKind, half: boolean, target: number): number {
	switch (kind) {
		case 'vacation':
		case 'sick':
		case 'training':
		case 'holiday':
			return half ? Math.round(target / 2) : target;
		case 'work':
		case 'compensation':
		case 'off':
			return 0;
		default:
			return unreachable(kind);
	}
}

export type DayBalance = { target: number; worked: number; credited: number; balance: number; missingBreak: number };

/** Planned against worked time for one day; compensation days draw the balance down, free days plan nothing. */
export function dayBalance(
	date: CalendarDate,
	day: Pick<WorkDay, 'kind' | 'half'> | undefined,
	blocks: readonly Pick<WorkBlock, 'startsAt' | 'endsAt' | 'kind'>[],
	weeklyTargetMinutes: number | null,
	now: Timestamp,
): DayBalance {
	const kind = day?.kind ?? 'work';
	const target = kind === 'off' ? 0 : dailyTargetMinutes(date, weeklyTargetMinutes);
	const { work, breaks } = dayTotals(blocks, now);
	const credited = creditedMinutes(kind, day?.half ?? false, target);
	return {
		target,
		worked: work,
		credited,
		balance: work + credited - target,
		missingBreak: Math.max(0, requiredBreakMinutes(work) - breaks),
	};
}

/** The seven dates of the week a date falls in, Monday first. */
export function workWeekDates(date: CalendarDate): CalendarDate[] {
	const monday = startOfWeek(date);
	return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** A handed-in or approved week is closed: its blocks and days change only after it is handed back. */
export function weekLocked(week: Pick<WorkWeek, 'status'> | undefined): boolean {
	return week !== undefined;
}
