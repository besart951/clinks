import type { Appointment } from '@clinks/domain/appointments';
import { addDays, today } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { ApiError } from '../../data/api-error.ts';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews } from '../../data/parties/directory.ts';
import { sessionScope } from '../../data/session-scope.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { unbilledVisit } from '../finance/unbilled-visits.ts';
import { dashboardAccess, ownVisitsPath } from './dashboard-access.ts';

export type DashboardSource = PartyReader &
	Pick<Workspace, 't'> & {
		readonly account: Pick<Workspace['account'], 'members'>;
		readonly api: ListQueries<'appointments' | 'audit' | 'invoices' | 'mails' | 'tasks'> &
			Pick<Workspace['api'], 'myVisits'>;
		readonly session: Pick<Workspace['session'], 'tenant' | 'tenantId' | 'user'>;
	};
async function optional<T>(enabled: boolean, load: () => Promise<T>, fallback: T): Promise<T> {
	if (!enabled) return fallback;
	try {
		return await load();
	} catch {
		return fallback;
	}
}

async function readAgenda(
	api: Pick<DashboardSource['api'], 'appointments' | 'myVisits'>,
	access: ReturnType<typeof dashboardAccess>,
	now: Date,
) {
	if (access.agenda === ownVisitsPath) {
		const plan = await optional(true, () => api.myVisits(), null);
		return { appointments: plan?.visits ?? [], clients: plan?.clients ?? [], attention: [] };
	}
	const day = today(now),
		from = addDays(day, -1),
		through = addDays(day, 1),
		instant = now.toISOString();
	const nearby = (row: Appointment) => row.start.slice(0, 10) >= from && row.start.slice(0, 10) <= through;
	const needsAttention = (row: Appointment) =>
		(access.physio && row.kind === 'physio' && row.status === 'done' && row.billedInvoiceId === null) ||
		(access.spitex && row.kind === 'spitex' && row.assigneeId === null && row.start >= instant) ||
		(access.reviewVisits && unbilledVisit(row, now));
	const rows = await optional(
		access.readCalendar,
		() => api.appointments.list((row) => nearby(row) || needsAttention(row)),
		[],
	);
	return { appointments: rows.filter(nearby), attention: rows.filter(needsAttention), clients: [] };
}

export async function dashboardRows(source: DashboardSource, now: Date) {
	const { api, session } = source;
	const scope = sessionScope(source);
	const me = scope.userId,
		tenant = session.tenant;
	if (tenant?.id !== scope.tenantId) throw new ApiError('unauthorized', source.t('error.unauthorized'));
	const access = dashboardAccess(session);
	const financeDay = calendarDateIn(now.toISOString(), tenantZone(session));
	const [calendar, tasks, mails, invoices, activity, contacts, members] = await Promise.all([
		readAgenda(api, access, now),
		optional(access.tasks, () => api.tasks.list(), []),
		optional(access.mail, () => api.mails.list((row) => row.folder === 'inbox'), []),
		optional(access.finance, () => api.invoices.list(), []),
		optional(access.audit, () => api.audit.list(), []),
		optional(access.contacts, () => loadPartyViews(source), []),
		optional(access.team, () => source.account.members(), null),
	]);
	// A slow optional module must not turn a workspace switch into a mixed report.
	scope.check();
	return { now, financeDay, me, tenant, access, ...calendar, tasks, mails, invoices, activity, contacts, members };
}

export type DashboardRows = Awaited<ReturnType<typeof dashboardRows>>;
