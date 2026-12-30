import type { Appointment, ArrivalWindow } from '../calendar/appointments.ts';
import type {
	AppointmentId,
	PartyId,
	PartyLinkId,
	SeriesId,
	TenantId,
	TimeEntryId,
	UserId,
	WeekReleaseId,
} from '../shared/ids.ts';
import type { PartyKind } from '../contacts/party.ts';
import type { CalendarDate, TenantOwned } from '../shared/records.ts';
import type { Address } from '../shared/address.ts';

// Spitex care: time entries, visits as care staff see them, visit needs and week releases.

export type TimeEntry = TenantOwned<TimeEntryId> & {
	userId: UserId;
	appointmentId: AppointmentId | null;
	date: CalendarDate;
	minutes: number;
	description: string;
};

/** What staff see of a client they visit: enough to get there and call, not the client's record. */
export type VisitParty = {
	id: PartyId;
	tenantId: TenantId;
	kind: PartyKind;
	displayName: string;
	phone: string;
	address: Address;
};

/** A staff member's own plan: their visits in released weeks, the clients of those visits and the releases. */
export interface MyVisits {
	visits: Appointment[];
	clients: VisitParty[];
	releases: WeekRelease[];
	/** Emergency contact and GP of those clients, with a phone to call. */
	careContacts: CareContact[];
}

/** Who to call for a client on a visit (`partyCareKinds`): just a name and a number. */
export interface CareContact {
	id: PartyLinkId;
	clientId: PartyId;
	kind: 'emergency' | 'gp';
	name: string;
	phone: string;
}

/** A bounded planning period for a recurring client activity. Visits retain their own snapshot. */
export type WeeklyVisitPlan = {
	until: CalendarDate | null;
	overrides?: {
		weekday: number;
		from: CalendarDate;
		values:
			| (Pick<
					VisitNeedFields,
					'title' | 'notes' | 'durationOnly' | 'startTime' | 'durationMinutes' | 'arrivalWindow'
			  > & { service: import('../calendar/appointments.ts').SpitexService | null })
			| null;
	}[];
};

export type VisitNeed = TenantOwned<SeriesId> &
	VisitNeedFields & {
		/** Calendar rule beyond the first materialized period. Absent for legacy fixed periods. */
		weeklyPlan?: WeeklyVisitPlan | null;
	};

type VisitNeedFields = {
	service?: import('../calendar/appointments.ts').SpitexService | null;
	durationOnly?: boolean;
	retired?: boolean;
	partyId: PartyId;
	title: string;
	notes: string;
	startsOn: CalendarDate;
	endsOn: CalendarDate;
	weekdays: number[];
	/** When set, startsOn is the first visit and weekdays is empty. */
	intervalDays?: number | null;
	/** Fixed weekdays repeat weekly when omitted. */
	intervalWeeks?: number | null;
	visitRules?: import('./visit-rules.ts').VisitRules | null;
	startTime: string;
	durationMinutes: number;
	arrivalWindow: ArrivalWindow | null;
};

/**
 * A released week of the Spitex plan: while the record exists, staff see their own visits of that week.
 * `createdAt` is when it was released.
 */
export type WeekRelease = TenantOwned<WeekReleaseId> & {
	/** The Monday of the week. */
	weekStart: CalendarDate;
	releasedBy: UserId;
};
