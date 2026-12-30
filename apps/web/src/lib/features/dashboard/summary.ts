import type { AuditEntry } from '@clinks/domain/activity';
import type { Appointment } from '@clinks/domain/appointments';
import type { PartyId } from '@clinks/domain/ids';
import { daysOverdue, outstandingBalance } from '@clinks/domain/insights';
import type { Rappen } from '@clinks/domain/records';
import type { Task } from '@clinks/domain/tasks';
import { type PartyView } from '../../data/parties/directory.ts';
import { visitsToBill } from '../finance/unbilled-visits.ts';
import { type DashboardHint, dashboardHints } from './hints.ts';
import { type DashboardRows } from './queries.ts';
import { type SetupStep, setupSteps } from './setup.ts';

export interface DashboardData {
	appointmentsToday: Appointment[];
	myTasks: Task[];
	openTaskCount: number;
	unreadMails: number;
	openInvoices: { count: number; total: Rappen; overdue: number };
	activity: AuditEntry[];
	hints: DashboardHint[];
	billing: ReturnType<typeof visitsToBill>;
	contacts: Map<PartyId, PartyView>;
	/** Who each appointment of today is for, also for staff who only see their own visit plan. */
	names: Map<PartyId, string>;
	setup: SetupStep[];
}

function todaysAppointments({ appointments, now, me, access }: DashboardRows) {
	const day = now.toDateString();
	const visible = appointments
		.filter(
			(row) =>
				row.status !== 'cancelled' &&
				new Date(row.start).toDateString() === day &&
				(row.assigneeId === me || access.writeCalendar),
		)
		.toSorted((a, b) => a.start.localeCompare(b.start));
	const own = visible.filter((row) => row.assigneeId === me);
	return own.length ? own : visible.slice(0, 8);
}

export function dashboardSummary(rows: DashboardRows): DashboardData {
	const { now, financeDay, me, access, clients, attention, tasks, mails, invoices, activity, contacts } = rows;
	const contactMap = new Map(contacts.map((contact) => [contact.id, contact]));
	const names = new Map<PartyId, string>([
		...clients.map((client) => [client.id, client.displayName] as const),
		...contacts.map((contact) => [contact.id, contact.name] as const),
	]);
	const open = tasks.filter((task) => task.status !== 'done');
	const unpaid = invoices.filter((invoice) => outstandingBalance(invoice) > 0);
	return {
		appointmentsToday: todaysAppointments(rows),
		myTasks: open
			.filter((task) => task.assigneeIds.includes(me))
			.toSorted((left, right) => (left.dueDate ?? '9999').localeCompare(right.dueDate ?? '9999'))
			.slice(0, 6),
		openTaskCount: open.length,
		unreadMails: mails.filter((mail) => !mail.read).length,
		openInvoices: {
			count: unpaid.length,
			total: unpaid.reduce((sum, invoice) => sum + outstandingBalance(invoice), 0),
			overdue: unpaid.filter((invoice) => daysOverdue(invoice, financeDay) > 0).length,
		},
		activity: activity.toSorted((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 8),
		billing: access.reviewVisits ? visitsToBill(attention, now, invoices) : new Map(),
		hints: dashboardHints({
			financeDay,
			invoices,
			tasks,
			appointments: attention,
			contacts: contactMap,
			me,
			now,
		}),
		contacts: contactMap,
		names,
		setup: setupSteps(rows),
	};
}
