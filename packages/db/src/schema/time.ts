import type { WorkExtra } from '@clinks/domain/work-time';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow } from './columns.ts';

export interface TimeTables {
	work_time_blocks: SyncedRow & {
		userId: string;
		date: string;
		startsAt: ColumnType<Date, Date | string, Date | string>;
		endsAt: ColumnType<Date | null, Date | string | null, Date | string | null>;
		kind: string;
		note: Defaulted<string>;
		startLat?: number | null;
		startLng?: number | null;
		startAccuracyM?: number | null;
		endLat?: number | null;
		endLng?: number | null;
		endAccuracyM?: number | null;
	};
	work_time_days: SyncedRow & {
		vacationRequestId: string | null;
		userId: string;
		date: string;
		kind: string;
		half: Defaulted<boolean>;
		note: Defaulted<string>;
		extras: Json<WorkExtra[]>;
	};
	work_time_weeks: SyncedRow & {
		userId: string;
		weekStart: string;
		status: string;
		decidedBy: string | null;
		decidedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
	employee_target_times: SyncedRow & {
		userId: string;
		validFrom: string;
		weeklyTargetMinutes: number;
	};
	vacation_requests: SyncedRow & {
		userId: string;
		startsOn: string;
		endsOn: string;
		startsPm: boolean;
		endsAm: boolean;
		note: string;
		status: Defaulted<import('@clinks/domain/vacations').VacationStatus>;
		reason: Defaulted<string>;
		decidedBy: string | null;
		decidedAt: Date | null;
	};
	work_time_accounts: SyncedRow & {
		employedFrom: string | null;
		employedUntil: string | null;
		userId: string;
		year: number;
		vacationTenths: Defaulted<number>;
		carryoverVacationTenths: Defaulted<number>;
		carryoverMinutes: Defaulted<number>;
		startsOn: string | null;
		canton: string | null;
	};
}
