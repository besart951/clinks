import type { Appointment } from '@clinks/domain/appointments';
import { daysBetween, today } from '@clinks/domain/dates';
import type { PartyId, UserId } from '@clinks/domain/ids';
import { daysOverdue } from '@clinks/domain/insights';
import type { Invoice } from '@clinks/domain/invoices';
import type { CalendarDate } from '@clinks/domain/records';
import type { Task } from '@clinks/domain/tasks';
import { type PartyView } from '../../data/parties/directory.ts';
import { taskBoardPath } from '../calendar/calendar-views.ts';

/** One actionable notice in the "Hinweise" list. */
export interface DashboardHint {
	id: string;
	kind: 'invoice' | 'task' | 'visit' | 'billing';
	title: string;
	key: string;
	params: { [name: string]: string | number };
	path: string;
}

export interface HintSources {
	invoices: Invoice[];
	tasks: Task[];
	appointments: Appointment[];
	contacts: Map<PartyId, PartyView>;
	me: UserId;
	now: Date;
	financeDay?: CalendarDate;
}

/** Things that need someone's attention, most urgent first. */
export function dashboardHints(sources: HintSources): DashboardHint[] {
	const day = today(sources.now);
	const financeDay = sources.financeDay ?? day;
	const name = (id: PartyId | null) => (id ? sources.contacts.get(id)?.name : undefined) ?? '';
	const overdue: DashboardHint[] = sources.invoices
		.filter((invoice) => daysOverdue(invoice, financeDay) > 0)
		.map((invoice) => ({
			id: `invoice-${invoice.id}`,
			kind: 'invoice',
			title: name(invoice.partyId),
			key: 'ui.ws.dashboard.hint_overdue',
			params: { number: invoice.number },
			path: `/finance/invoices/${invoice.id}`,
		}));
	const lateTasks: DashboardHint[] = sources.tasks
		.filter(
			(task) =>
				task.status !== 'done' && task.dueDate !== null && task.dueDate < day && task.assigneeIds.includes(sources.me),
		)
		.map((task) => ({
			id: `task-${task.id}`,
			kind: 'task',
			title: task.title,
			key: 'ui.ws.dashboard.hint_task_late',
			params: { days: daysBetween(task.dueDate!, day) },
			path: `/planner/${task.id}`,
		}));
	const openVisits: DashboardHint[] = sources.appointments
		.filter((entry) => entry.kind === 'spitex' && entry.assigneeId === null && entry.start >= sources.now.toISOString())
		.map((entry) => ({
			id: `visit-${entry.id}`,
			kind: 'visit',
			title: name(entry.partyId) || entry.title,
			key: 'ui.ws.dashboard.hint_open_visit',
			params: { date: entry.start },
			path: `/spitex?date=${entry.start.slice(0, 10)}`,
		}));
	const unbilled = new Map<PartyId, number>();
	for (const entry of sources.appointments)
		if (entry.kind === 'physio' && entry.status === 'done' && entry.billedInvoiceId === null && entry.partyId)
			unbilled.set(entry.partyId, (unbilled.get(entry.partyId) ?? 0) + 1);
	const billing: DashboardHint[] = [...unbilled].map(([partyId, count]) => ({
		id: `billing-${partyId}`,
		kind: 'billing',
		title: name(partyId),
		key: 'ui.ws.dashboard.hint_unbilled',
		params: { count },
		path: `/physio/${partyId}`,
	}));
	return [...overdue, ...lateTasks, ...openVisits, ...billing];
}

/** The hints of one kind as one line: «Überfällige Rechnungen: 7», leading to the list filtered to them. */
export interface HintGroup {
	kind: DashboardHint['kind'];
	count: number;
	/** The names in it, the first few. */
	names: string[];
	path: string;
}

const groupPaths = {
	invoice: '/finance?status=late',
	task: taskBoardPath,
	visit: '/calendar?view=team',
	billing: '/physio',
} as const satisfies Record<DashboardHint['kind'], string>;

/** One line per kind of hint, in the order of urgency; a single hint keeps its own target. */
export function groupHints(hints: readonly DashboardHint[]): HintGroup[] {
	const groups = Map.groupBy(hints, (hint) => hint.kind);
	return [...groups].map(([kind, members]) => ({
		kind,
		count: members.length,
		names: [...new Set(members.map((hint) => hint.title).filter(Boolean))].slice(0, 3),
		path: members.length === 1 ? members[0].path : groupPaths[kind],
	}));
}
