import { daysOverdue, outstandingBalance } from '@clinks/domain/insights';
import { calendarDateIn } from '@clinks/domain/spitex-release';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import { addDays, daysBetween, today } from '@clinks/domain/dates';
import type { PartyId, UserId } from '@clinks/domain/ids';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import type { AuditEntry } from '@clinks/domain/activity';
import type { Appointment } from '@clinks/domain/appointments';
import type { Invoice } from '@clinks/domain/invoices';
import type { CalendarDate, Rappen } from '@clinks/domain/records';
import type { Task } from '@clinks/domain/tasks';
import { canReviewVisits, unbilledVisit, visitsToBill } from '../finance/unbilled-visits.ts';
import { teamOnly } from '../contacts/contact-roles.ts';
import { canNavigate } from '../shell/navigation-items.ts';
import { calendarAccess, taskBoardPath } from '../calendar/calendar-views.ts';

/** The calendar's list of one's own released visits (formerly «Meine Einsätze»). */
export const ownVisitsPath = '/calendar?view=list&mine=1';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

export interface SetupStep {
	key: 'logo' | 'contact' | 'appointment' | 'invoice' | 'team' | 'payment';
	done: boolean;
	path: string;
}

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
	const groups = new Map<DashboardHint['kind'], DashboardHint[]>();
	for (const hint of hints) groups.set(hint.kind, [...(groups.get(hint.kind) ?? []), hint]);
	return [...groups].map(([kind, members]) => ({
		kind,
		count: members.length,
		names: [...new Set(members.map((hint) => hint.title).filter(Boolean))].slice(0, 3),
		path: members.length === 1 ? members[0].path : groupPaths[kind],
	}));
}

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

async function optional<T>(enabled: boolean, load: () => Promise<T>, fallback: T): Promise<T> {
	if (!enabled) return fallback;
	try {
		return await load();
	} catch {
		return fallback;
	}
}

const dismissKey = 'clinks.workspace.setup_dismissed';

/** Today at a glance: own appointments, tasks, unread mail, receivables and recent activity. */
export class DashboardModel {
	readonly resource: Resource<DashboardData>;
	setupDismissed = $state(false);
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.setupDismissed = workspace.platform.preferences.read(`${dismissKey}.${workspace.session.tenantId}`, false);
		this.resource = new Resource(
			workspace.db,
			[
				'appointments',
				'tasks',
				'mails',
				'invoices',
				'audit',
				...partyTableNames,
				'tenants',
				'invitations',
				'roles',
				'memberships',
			],
			() => this.#load(),
		);
	}

	/** Staff with only their own visit plan open it directly from the agenda: the calendar's list of their visits. */
	get agendaPath() {
		const access = calendarAccess(this.#workspace.session);
		if (access.ownOnly) return ownVisitsPath;
		return access.displays.length > 0 ? '/calendar' : null;
	}

	greeting(now: Date = new Date()): string {
		const hour = now.getHours();
		return hour < 11
			? 'ui.ws.dashboard.good_morning'
			: hour < 17
				? 'ui.ws.dashboard.good_day'
				: 'ui.ws.dashboard.good_evening';
	}

	dismissSetup() {
		this.setupDismissed = true;
		this.#workspace.platform.preferences.write(`${dismissKey}.${this.#workspace.session.tenantId}`, true);
	}

	async #load(): Promise<DashboardData> {
		const { api, session } = this.#workspace;
		const me = session.user!.id;
		const day = today();
		const can = (module: Parameters<typeof session.hasModule>[0], permission: Parameters<typeof session.can>[0]) =>
			canNavigate({ module, permission }, session);
		const agendaPath = this.agendaPath;
		const canOpenCalendar = agendaPath === '/calendar';
		const canOpenSpitex = can('spitex', 'spitex.read');
		const reviewVisits = canReviewVisits(session);
		const now = new Date();
		const canOpenPhysio = can('physio', 'physio.read');
		// Staff without the calendar still see their own released visits of today, with their clients' names.
		const planLoad = optional(agendaPath === ownVisitsPath, () => api.myVisits(), null);
		const [appointments, tasks, mails, invoices, activity, contacts, members, attention] = await Promise.all([
			canOpenCalendar
				? optional(
						true,
						() =>
							api.appointments.list(
								(row) => row.start.slice(0, 10) >= addDays(day, -1) && row.start.slice(0, 10) <= addDays(day, 1),
							),
						[],
					)
				: planLoad.then((plan) => plan?.visits ?? []),
			optional(can('planner', 'planner.read'), () => api.tasks.list(), []),
			optional(can('mail', 'mail.read'), () => api.mails.list((row) => row.folder === 'inbox'), []),
			optional(can('finance', 'finance.read'), () => api.invoices.list(), []),
			optional(session.can('audit.read'), () => api.audit.list(), []),
			optional(session.can('contacts.read'), () => loadPartyViews(this.#workspace), []),
			optional(session.can('team.manage'), () => this.#workspace.account.members(), null),
			optional(
				canOpenCalendar && (canOpenPhysio || canOpenSpitex),
				() =>
					api.appointments.list(
						(row) =>
							(canOpenPhysio && row.kind === 'physio' && row.status === 'done' && row.billedInvoiceId === null) ||
							(canOpenSpitex && row.kind === 'spitex' && row.assigneeId === null && row.start >= now.toISOString()) ||
							(reviewVisits && unbilledVisit(row, now)),
					),
				[],
			),
		]);
		const contactMap = new Map(contacts.map((contact) => [contact.id, contact]));
		const plan = await planLoad;
		const names = new Map<PartyId, string>([
			...(plan?.clients ?? []).map((client) => [client.id, client.displayName] as const),
			...contacts.map((contact) => [contact.id, contact.name] as const),
		]);
		const appointmentsToday = appointments
			.filter((row) => new Date(row.start).toDateString() === new Date().toDateString() && row.status !== 'cancelled')
			.filter((row) => row.assigneeId === me || session.can('calendar.write'))
			.sort((left, right) => left.start.localeCompare(right.start));
		const open = tasks.filter((task) => task.status !== 'done');
		const financeDay = calendarDateIn(new Date().toISOString(), tenantZone(session));
		const unpaid = invoices.filter((invoice) => outstandingBalance(invoice) > 0);
		const tenant = session.tenant!;
		const setup: SetupStep[] = [{ key: 'logo', done: tenant.logoDataUrl !== null, path: '/settings' }];
		if (can('contacts', 'contacts.read') && session.can('contacts.write'))
			// Everyone in the team is a party as well: the step is done with the first contact from outside.
			setup.push({ key: 'contact', done: contacts.some((contact) => !teamOnly(contact)), path: '/contacts?new=1' });
		if (canOpenCalendar && session.can('calendar.write'))
			setup.push({ key: 'appointment', done: appointments.length > 0, path: '/calendar?new=1' });
		if (can('finance', 'finance.write'))
			setup.push({ key: 'invoice', done: invoices.length > 0, path: '/finance/invoices/new' });
		if (session.can('team.manage'))
			setup.push({
				key: 'team',
				done: members === null || members.members.length > 1 || members.invitations.length > 0,
				path: '/settings/team',
			});
		if (session.can('billing.manage'))
			setup.push({ key: 'payment', done: tenant.paymentMethod !== null, path: '/settings/billing' });
		return {
			appointmentsToday:
				appointmentsToday.filter((row) => row.assigneeId === me).length > 0
					? appointmentsToday.filter((row) => row.assigneeId === me)
					: appointmentsToday.slice(0, 8),
			myTasks: open
				.filter((task) => task.assigneeIds.includes(me))
				.sort((left, right) => (left.dueDate ?? '9999').localeCompare(right.dueDate ?? '9999'))
				.slice(0, 6),
			openTaskCount: open.length,
			unreadMails: mails.filter((mail) => !mail.read).length,
			openInvoices: {
				count: unpaid.length,
				total: unpaid.reduce((sum, invoice) => sum + outstandingBalance(invoice), 0),
				overdue: unpaid.filter((invoice) => daysOverdue(invoice, financeDay) > 0).length,
			},
			activity: activity.sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 8),
			billing: reviewVisits ? visitsToBill(attention, now, invoices) : new Map(),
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
			setup,
		};
	}
}
