import type { ArrivalWindow } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { VitalLimitSet } from '@clinks/domain/care-record';
import type { CareOrderItem } from '@clinks/domain/care-services';
import type { ShiftWindow } from '@clinks/domain/spitex-capacity';
import type { ColumnType, Generated } from 'kysely';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

export interface SpitexTables {
	'auth.weeklyPlanQueue': { tenantId: string; checkAfter: Timestamp };
	'auth.orderReviewQueue': { tenantId: string; checkAfter: Timestamp };
	'auth.orderNotices': SyncedRow & {
		userId: string;
		orderId: string;
		validUntil: string;
		threshold: number;
		retiredAt: Date | null;
	};
	'auth.reportTaskChecks': { appointmentId: string; tenantId: string; dueAt: Date };
	care_orders: SyncedRow & {
		partyId: string;
		doctor: Defaulted<string>;
		referrerPartyId: string | null;
		diagnoses: Defaulted<string>;
		validFrom: string;
		validUntil: string;
		assessedOn: string | null;
		items: Json<CareOrderItem[]>;
	};
	visit_services: SyncedRow & {
		appointmentId: string;
		partyId: string;
		userId: string;
		category: string;
		activity: string;
		minutes: number;
		outsideOrder: Defaulted<boolean>;
	};
	care_months: SyncedRow & {
		partyId: string;
		month: string;
		reason: Defaulted<string>;
		releasedBy: string | null;
		releasedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
	care_goals: SyncedRow & {
		partyId: string;
		title: string;
		measures: Defaulted<string>;
		status: Defaulted<string>;
		note: Defaulted<string>;
	};
	medications: SyncedRow & {
		partyId: string;
		name: string;
		form: Defaulted<string>;
		doseMorning: Defaulted<string>;
		doseNoon: Defaulted<string>;
		doseEvening: Defaulted<string>;
		doseNight: Defaulted<string>;
		asNeeded: Defaulted<string>;
		handling: Defaulted<string>;
		prescribedBy: Defaulted<string>;
		validFrom: string;
		stoppedOn: string | null;
	};
	vital_limits: SyncedRow & {
		partyId: string;
		limits: Json<VitalLimitSet>;
	};
	vital_signs: SyncedRow & {
		partyId: string;
		appointmentId: string | null;
		measuredAt: ColumnType<Date, Date | string, Date | string>;
		measuredBy: string;
		systolic: number | null;
		diastolic: number | null;
		pulse: number | null;
		weightGrams: number | null;
		temperatureTenths: number | null;
		glucoseTenths: number | null;
		spo2: number | null;
		note: Defaulted<string>;
	};
	wounds: SyncedRow & {
		partyId: string;
		location: string;
		kind: Defaulted<string>;
		since: string | null;
		healedOn: string | null;
	};
	wound_entries: SyncedRow & {
		woundId: string;
		partyId: string;
		appointmentId: string | null;
		recordedAt: ColumnType<Date, Date | string, Date | string>;
		recordedBy: string;
		lengthMm: number | null;
		widthMm: number | null;
		condition: Defaulted<string>;
		material: Defaulted<string>;
		changeEveryDays: number | null;
		photoDocumentId: string | null;
	};
	spitex_visit_needs: SyncedRow & {
		weeklyPlan: Json<NonNullable<VisitNeed['weeklyPlan']> | null, undefined>;
		service: Defaulted<string | null>;
		durationOnly: Defaulted<boolean>;
		retired: Defaulted<boolean>;
		visitRules: Json<NonNullable<VisitNeed['visitRules']> | null, undefined>;
		partyId: string;
		title: string;
		notes: Defaulted<string>;
		startsOn: string;
		endsOn: string;
		weekdays: Json<VisitNeed['weekdays']>;
		intervalDays: number | null;
		intervalWeeks: number | null;
		startTime: string;
		durationMinutes: number;
		arrivalWindow: Json<ArrivalWindow | null>;
	};
	spitex_week_releases: SyncedRow & {
		weekStart: string;
		releasedBy: string;
	};
	spitexWorkWindows: SyncedRow & { userId: string; weekStart: string; windows: Json<ShiftWindow[]> };
	spitexVisitReserves: SyncedRow & { sourceLabel: string | null };
	spitexReserveCandidates: Omit<SyncedRow, 'id'> & {
		id: Generated<string>;
		appointmentId: string;
		userId: string;
		position: number;
		status: Defaulted<import('@clinks/domain/spitex-reserve').ReserveCandidate['status']>;
	};
}
