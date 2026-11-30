import { startOfWeek } from './dates.ts';
import type { UserId } from './ids.ts';
import { contactName } from './contacts.ts';
import type {
	Appointment,
	CalendarDate,
	CareContact,
	CareLink,
	Contact,
	MyVisits,
	Timestamp,
	VisitClient,
	WeekRelease,
} from './types.ts';

/** The calendar date of a moment in a time zone, e.g. the tenant's, wherever the code runs. */
function calendarDateIn(value: Timestamp, timeZone: string): CalendarDate {
	// en-CA formats as YYYY-MM-DD.
	return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
		new Date(value),
	);
}

/** The Monday of the week a visit falls into, in the tenant's time zone: a Sunday 23:30 visit stays in its week. */
export function visitWeek(start: Timestamp, timeZone: string): CalendarDate {
	return startOfWeek(calendarDateIn(start, timeZone));
}

export function isReleased(releases: readonly Pick<WeekRelease, 'weekStart'>[], weekStart: CalendarDate): boolean {
	return releases.some((release) => release.weekStart === weekStart);
}

/** Reduces a contact to what staff get of a client. */
export function visitClient(contact: Contact | VisitClient): VisitClient {
	const { id, tenantId, kind, firstName, lastName, companyName, phone, address } = contact;
	return { id, tenantId, kind, firstName, lastName, companyName, phone, address };
}

/**
 * A person's own visits out of a set of appointments: assigned to them and in a released week. `weekOf` gives
 * the Monday of a visit's week.
 */
export function ownReleasedVisits<T extends Pick<Appointment, 'kind' | 'assigneeId' | 'start'>>(
	appointments: readonly T[],
	userId: UserId,
	releases: readonly Pick<WeekRelease, 'weekStart'>[],
	weekOf: (start: Timestamp) => CalendarDate,
): T[] {
	return appointments
		.filter((row) => row.kind === 'spitex' && row.assigneeId === userId && isReleased(releases, weekOf(row.start)))
		.sort((left, right) => left.start.localeCompare(right.start));
}

/**
 * A person's own plan out of what a device holds: their visits of released weeks, the clients of those visits
 * and the releases. Weeks use the tenant's time zone, as on the server.
 */
export function myVisits(
	data: {
		appointments: readonly Appointment[];
		clients: readonly (Contact | VisitClient)[];
		releases: WeekRelease[];
		/** Care links of the clients and the contacts they point at; both optional for callers without them. */
		links?: readonly CareLink[];
		linked?: readonly VisitClient[];
	},
	userId: UserId,
	timeZone: string,
): MyVisits {
	const visits = ownReleasedVisits(data.appointments, userId, data.releases, (start) => visitWeek(start, timeZone));
	const wanted = new Set(visits.map((visit) => visit.contactId));
	return {
		visits,
		clients: [
			...new Map(
				data.clients.filter((client) => wanted.has(client.id)).map((client) => [client.id, visitClient(client)]),
			).values(),
		],
		releases: data.releases,
		careContacts: [...new Map((data.links ?? []).map((link) => [link.id, link])).values()].flatMap(
			(link): CareContact[] => {
				const other = data.linked?.find((contact) => contact.id === link.linkedId);
				if (!wanted.has(link.contactId) || !other || (link.kind !== 'emergency' && link.kind !== 'gp')) return [];
				return [
					{ id: link.id, clientId: link.contactId, kind: link.kind, name: contactName(other), phone: other.phone },
				];
			},
		),
	};
}

type Visit = Pick<Appointment, 'kind' | 'assigneeId' | 'start' | 'end' | 'status' | 'location' | 'contactId'>;

/**
 * Who has to hear about a change to the plan: the people whose released visits changed. `before` or `after`
 * is `null` for a new or a removed visit. A visit moved to someone else concerns both; drafts concern nobody.
 */
export function changedVisitRecipients(
	before: Visit | null,
	after: Visit | null,
	released: (start: Timestamp) => boolean,
): UserId[] {
	const concerns = (visit: Visit | null): visit is Visit & { assigneeId: UserId } =>
		visit !== null && visit.kind === 'spitex' && visit.assigneeId !== null && released(visit.start);
	const from = concerns(before) ? before : null;
	const to = concerns(after) ? after : null;
	if (from && to) {
		const same =
			from.assigneeId === to.assigneeId &&
			from.start === to.start &&
			from.end === to.end &&
			from.status === to.status &&
			from.location === to.location &&
			from.contactId === to.contactId;
		if (same) return [];
	}
	return [...new Set([from?.assigneeId, to?.assigneeId].filter((id): id is UserId => id != null))];
}
