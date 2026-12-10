import type { WorkBlockKind, WorkDayKind, WorkExtraKind, WorkWeekStatus } from '@clinks/domain/work-time';
import type { Tone } from '../../components/common/StatusBadge.svelte';

export const workDayKindLabels = {
	work: 'ui.ws.time.kind.work',
	vacation: 'ui.ws.time.kind.vacation',
	sick: 'ui.ws.time.kind.sick',
	training: 'ui.ws.time.kind.training',
	compensation: 'ui.ws.time.kind.compensation',
	holiday: 'ui.ws.time.kind.holiday',
	off: 'ui.ws.time.kind.off',
} as const satisfies Record<WorkDayKind, string>;

export const workBlockKindLabels = {
	work: 'ui.ws.time.block.work',
	break: 'ui.ws.time.block.break',
} as const satisfies Record<WorkBlockKind, string>;

export const workExtraKindLabels = {
	expense: 'ui.ws.time.extra.expense',
	surcharge: 'ui.ws.time.extra.surcharge',
} as const satisfies Record<WorkExtraKind, string>;

export const workWeekStatusLabels = {
	submitted: 'ui.ws.time.week_submitted',
	approved: 'ui.ws.time.week_approved',
} as const satisfies Record<WorkWeekStatus, string>;

export const teamFilterLabels = {
	all: 'ui.ws.time.filter_all',
	submitted: 'ui.ws.time.filter_submitted',
	hints: 'ui.ws.time.filter_hints',
} as const;

/** Dot colours per state of a day or block, shared by the week list, the blocks and the timeline. */
export const timeDots = {
	work: 'bg-foreground/40',
	running: 'bg-emerald-500',
	break: 'bg-amber-500',
	done: 'bg-emerald-500',
	warning: 'bg-amber-500',
	absence: 'bg-sky-500',
	none: 'bg-transparent',
} as const;

/** A submitted week waits for approval and is marked; an approved one is plain text (`null`). */
export const weekStatusTone = { submitted: 'info', approved: null } as const satisfies Record<
	'submitted' | 'approved',
	Tone | null
>;
