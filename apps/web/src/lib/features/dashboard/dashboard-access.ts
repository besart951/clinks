import type { PartyReader } from '../../data/parties/directory.ts';
import { calendarAccess } from '../calendar/calendar-views.ts';
import { canReviewVisits } from '../finance/unbilled-visits.ts';
import { canNavigate } from '../shell/navigation-items.ts';

/** The calendar's list of one's own released visits (formerly «Meine Einsätze»). */
export const ownVisitsPath = '/calendar?view=list&mine=1';

type DashboardSession = PartyReader['session'];
export function agendaPathFor(session: DashboardSession) {
	const access = calendarAccess(session);
	if (access.ownOnly) return ownVisitsPath;
	return access.displays.length ? ('/calendar' as const) : null;
}
export function dashboardAccess(session: DashboardSession) {
	const agenda = agendaPathFor(session);
	const can = (module: Parameters<typeof session.hasModule>[0], permission: Parameters<typeof session.can>[0]) =>
		canNavigate({ module, permission }, session);
	return {
		agenda,
		readCalendar: session.can('calendar.read'),
		writeCalendar: session.can('calendar.write'),
		physio: can('physio', 'physio.read'),
		spitex: can('spitex', 'spitex.read'),
		reviewVisits: canReviewVisits(session),
		tasks: can('planner', 'planner.read'),
		mail: can('mail', 'mail.read'),
		finance: can('finance', 'finance.read'),
		audit: session.can('audit.read'),
		contacts: session.can('contacts.read'),
		team: session.can('team.manage'),
		addContact: can('contacts', 'contacts.read') && session.can('contacts.write'),
		addInvoice: can('finance', 'finance.write'),
		billing: session.can('billing.manage'),
	};
}
