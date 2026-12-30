import { toCalendarDate } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import { reportRange, reportVisits, type ReportSpan, type ReportTemplate } from '@clinks/domain/spitex-report';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitParty, WeekRelease } from '@clinks/domain/care';
import type { CalendarDate } from '@clinks/domain/records';
import type { Workspace } from '../../workspace-context.ts';
import { visitClock } from './visit-plan.ts';

export type ReportBuilderContext = Pick<Workspace, 't'> & {
	readonly i18n: Pick<Workspace['i18n'], 'date' | 'dateTime' | 'format' | 'locale'>;
	readonly session: { readonly tenant: { timeZone: string } | null };
};

/** Who a printout is about: the people chosen, or everyone (open visits included). */
export interface ReportPerson {
	id: UserId;
	name: string;
}

/** Everything a printout is made from, loaded when it is printed. */
export interface ReportData {
	visits: Appointment[];
	clients: VisitParty[];
	people: ReportPerson[];
	releases: WeekRelease[];
}

/** The printout as chosen in the dialog. */
export interface ReportChoice {
	template: ReportTemplate;
	span: ReportSpan;
	anchor: CalendarDate;
	/** Null: everyone. */
	people: ReadonlySet<UserId> | null;
}

/** Use the same local day for filtering, publication, headings and time totals. */
export function reportDay(zone?: string) {
	return zone ? calendarDatesIn(zone) : toCalendarDate;
}

export function prepareReport(context: ReportBuilderContext, choice: ReportChoice, data: ReportData) {
	const { i18n } = context;
	const zone = context.session.tenant?.timeZone;
	const dayOf = reportDay(zone);
	const range = reportRange(choice.span, choice.anchor);
	const visits = reportVisits(data.visits, range, choice.people, dayOf);
	const selected = data.people.filter((person) => choice.people === null || choice.people.has(person.id));
	const clients = new Map(data.clients.map((client) => [client.id, client]));
	const names = new Map(data.people.map((person) => [person.id, person.name]));
	const t: Workspace['t'] = (key, params) => context.t(key, params);
	const display = new Intl.DateTimeFormat(i18n.locale, { timeZone: zone, hour: '2-digit', minute: '2-digit' });
	const clock = visitClock(zone ?? display.resolvedOptions().timeZone);
	return {
		choice,
		data,
		range,
		visits,
		selected,
		t,
		dayOf,
		clientOf: (visit: Appointment) => (visit.partyId ? clients.get(visit.partyId) : undefined),
		personName: (visit: Appointment) => (visit.assigneeId ? (names.get(visit.assigneeId) ?? '') : ''),
		service: (visit: Appointment) => (visit.service ? t(`ui.ws.spitex.service.${visit.service}`) : ''),
		day: (value: CalendarDate) => i18n.format(value, { weekday: 'short', day: 'numeric', month: 'numeric' }),
		weekday: (value: CalendarDate) => i18n.format(value, { weekday: 'short' }),
		time: (timestamp: string) => display.format(new Date(timestamp)),
		cellTime: (timestamp: string) => clock.format(new Date(timestamp)),
	};
}
export type PreparedReport = ReturnType<typeof prepareReport>;
