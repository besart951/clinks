import { emptyAddress } from './address.ts';
import { startOfWeek } from './dates.ts';
import type { PartyId, UserId } from './ids.ts';
import type { Party } from './party.ts';
import { toAddress, type PartyAddress } from './party-addresses.ts';
import { contactableSources } from './party-contactable.ts';
import type { PartyContactPoint } from './party-contact-points.ts';
import type { PartyLink } from './party-links.ts';
import type { Appointment } from './appointments.ts';
import type { CareContact, MyVisits, VisitParty, WeekRelease } from './care.ts';
import type { CalendarDate, Timestamp } from './records.ts';

/** Reduced link projection synced to visit staff (`visit_links`). */
export type CareLink = Pick<PartyLink, 'id' | 'partyId' | 'linkedPartyId' | 'kind'>;

/** Reduced contact projection for linked care contacts (`visit_link_parties`). */
export type VisitLinkedParty = {
	id: PartyId;
	displayName: string;
	phone: string;
};

/** The calendar date of a moment in a time zone, e.g. the tenant's, wherever the code runs. */
export function calendarDateIn(value: Timestamp, timeZone: string): CalendarDate {
	return calendarDatesIn(timeZone)(value);
}

/** Reuse one formatter when grouping a list of timestamps into local calendar days. */
export function calendarDatesIn(timeZone: string) {
	const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
	return (value: Timestamp): CalendarDate => formatter.format(new Date(value));
}

/** The Monday of the week a visit falls into, in the tenant's time zone: a Sunday 23:30 visit stays in its week. */
export function visitWeek(start: Timestamp, timeZone: string): CalendarDate {
	return startOfWeek(calendarDateIn(start, timeZone));
}

export function isReleased(releases: readonly Pick<WeekRelease, 'weekStart'>[], weekStart: CalendarDate): boolean {
	return releases.some((release) => release.weekStart === weekStart);
}

/** The number to call on a visit: the phone of the care entries, else the mobile. */
export function carePhone(contactPoints: readonly PartyContactPoint[]): string {
	const { phone, mobile } = contactableSources({ contactPoints, addresses: [], employments: [] }, 'care');
	return phone?.value ?? mobile?.value ?? '';
}

/** What staff see of a client on a visit, read from the party's care entries. */
export function toVisitParty(
	party: Pick<Party, 'id' | 'tenantId' | 'kind' | 'displayName'>,
	parts: { contactPoints: readonly PartyContactPoint[]; addresses: readonly PartyAddress[] },
): VisitParty {
	const { address } = contactableSources({ ...parts, employments: [] }, 'care');
	return {
		id: party.id,
		tenantId: party.tenantId,
		kind: party.kind,
		displayName: party.displayName,
		phone: carePhone(parts.contactPoints),
		address: address ? toAddress(address) : emptyAddress(),
	};
}

/** Reduces a party projection to the six fields visit staff need. */
export function visitParty(party: VisitParty): VisitParty {
	const { id, tenantId, kind, displayName, phone, address } = party;
	return { id, tenantId, kind, displayName, phone, address };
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
		clients: readonly VisitParty[];
		releases: WeekRelease[];
		/** Care links of the clients and the parties they point at; both optional for callers without them. */
		links?: readonly CareLink[];
		linked?: readonly VisitLinkedParty[];
	},
	userId: UserId,
	timeZone: string,
): MyVisits {
	const visits = ownReleasedVisits(data.appointments, userId, data.releases, (start) => visitWeek(start, timeZone));
	const wanted = new Set(visits.map((visit) => visit.partyId));
	return {
		visits,
		clients: [
			...new Map(
				data.clients.filter((client) => wanted.has(client.id)).map((client) => [client.id, visitParty(client)]),
			).values(),
		],
		releases: data.releases,
		careContacts: [...new Map((data.links ?? []).map((link) => [link.id, link])).values()].flatMap(
			(link): CareContact[] => {
				const other = data.linked?.find((party) => party.id === link.linkedPartyId);
				if (!wanted.has(link.partyId) || !other || (link.kind !== 'emergency' && link.kind !== 'gp')) return [];
				return [{ id: link.id, clientId: link.partyId, kind: link.kind, name: other.displayName, phone: other.phone }];
			},
		),
	};
}

type Visit = Pick<Appointment, 'kind' | 'assigneeId' | 'start' | 'end' | 'status' | 'location' | 'partyId'>;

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
			from.partyId === to.partyId;
		if (same) return [];
	}
	return [...new Set([from?.assigneeId, to?.assigneeId].filter((id): id is UserId => id != null))];
}
