import type { ArrivalWindow } from '@clinks/domain/appointments';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow } from './columns.ts';

export interface CalendarTables {
	'auth.appointmentReminders': {
		appointmentId: string;
		tenantId: string;
		dueAt: Date;
		lockedUntil: Date | null;
	};
	appointments: SyncedRow & {
		preferredTimes: Json<{ start: string; end: string } | null, undefined>;
		durationOnly: Defaulted<boolean>;
		planWithdrawn: Defaulted<boolean>;
		visitOrigin: Json<{ date: string; revision: number; conflict?: boolean } | null, undefined>;
		reserveState: Defaulted<import('@clinks/domain/spitex-reserve').ReserveState | null>;
		bookingTypeId: Defaulted<string | null>;
		bookingSource: Defaulted<'internal' | 'online'>;
		bookingApprovalStatus: Defaulted<'pending' | 'approved' | 'declined' | null>;
		bookingMeta: Json<Record<string, unknown> | null, undefined>;
		title: string;
		kind: string;
		status: string;
		partyId: string | null;
		assigneeId: string | null;
		startsAt: ColumnType<Date, Date | string, Date | string>;
		endsAt: ColumnType<Date, Date | string, Date | string>;
		location: Defaulted<string>;
		notes: Defaulted<string>;
		seriesId: string | null;
		service: string | null;
		arrivalWindow: Json<ArrivalWindow | null>;
		billedInvoiceId: string | null;
		published: Defaulted<boolean>;
		remindedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
	};
}
