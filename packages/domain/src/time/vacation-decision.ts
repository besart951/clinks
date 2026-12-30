import { startOfWeek } from '../shared/dates.ts';
import type { VacationStatus } from './vacations.ts';

/** Only a direct approval can create a new, already decided request. */
export const vacationDecisions = {
	approve: { from: 'pending', to: 'approved', permission: 'time.approve' },
	direct: { from: null, to: 'approved', permission: 'time.approve' },
	reject: { from: 'pending', to: 'rejected', permission: 'time.approve' },
	withdraw: { from: 'pending', to: 'withdrawn', permission: 'time.track' },
	cancel: { from: 'approved', to: 'cancelled', permission: 'time.approve' },
} as const satisfies Record<
	string,
	{ from: VacationStatus | null; to: VacationStatus; permission: 'time.track' | 'time.approve' }
>;

type Action = keyof typeof vacationDecisions;
type StoredRequest = { revision: number; status: string; userId: string };
type Command = { action: Exclude<Action, 'direct'>; revision: number };

/** The transaction must inspect the current revision and status together. */
export function vacationDecisionError(cmd: Command, row: StoredRequest | null | undefined, actorId: string) {
	if (!row || row.revision !== cmd.revision || row.status !== vacationDecisions[cmd.action].from) return 'conflict';
	if (cmd.action === 'withdraw' && row.userId !== actorId) return 'forbidden';
	return null;
}

export function vacationAudience(status: VacationStatus) {
	return status === 'pending' || status === 'withdrawn' ? 'approvers' : 'employee';
}

export function vacationDayChanges<Day extends { date: string }>(
	dates: readonly { date: string; half: boolean }[],
	existing: readonly Day[],
) {
	const byDate = new Map(existing.map((d) => [d.date, d]));
	return dates.map((day) => ({ ...day, existing: byDate.get(day.date) }));
}

/** Reject the entire cancellation when any affected week has been submitted. */
export function vacationCancellation<Day extends { date: string; note: string; extras: readonly unknown[] }>(
	days: readonly Day[],
	weeks: readonly { weekStart: string }[],
) {
	const locked = new Set(weeks.map((w) => w.weekStart));
	const remove: Day[] = [],
		keep: Day[] = [];
	for (const day of days) {
		if (locked.has(startOfWeek(day.date))) return null;
		if (day.note || day.extras.length) keep.push(day);
		else remove.push(day);
	}
	return { remove, keep };
}
