import { serverColumns, type SyncedTable } from './tables/columns.ts';
import { readOnlyColumns } from './tables/projections.ts';
import { bookingTables } from './tables/booking.ts';
import { partyTables, labelTables } from './tables/parties.ts';
import { calendarTables } from './tables/calendar.ts';
import { documentTables } from './tables/documents.ts';
import { financeTables } from './tables/finance.ts';
import { plannerTables } from './tables/planner.ts';
import { commentTables, notificationTables } from './tables/activity.ts';
import { mailTables } from './tables/mail.ts';
import { clinicalTables } from './tables/clinical.ts';
import { workTimeTables } from './tables/time.ts';
import { careTables, visitPlanTables } from './tables/spitex.ts';

export type { Column, ColumnType, SyncedTable } from './tables/columns.ts';
export { bookingTables, readOnlyColumns, serverColumns };

/** The registration order is part of both generated client schemas.
 * Each domain declares its columns, permissions and references together. */
export const syncedTables = {
	...partyTables,
	...calendarTables,
	...documentTables,
	...financeTables,
	...plannerTables,
	...labelTables,
	...commentTables,
	...mailTables,
	...clinicalTables,
	...workTimeTables,
	...careTables,
	...visitPlanTables,
	...notificationTables,
} as const satisfies Record<string, SyncedTable>;

export type SyncedTableName = keyof typeof syncedTables;

export const syncedTableNames = Object.keys(syncedTables) as SyncedTableName[];

/** Columns only the server keeps: they are neither uploaded nor part of the client schema. */
export const serverOnlyColumns: { readonly [table in SyncedTableName]?: readonly string[] } = {
	// Set by triggers from the week's release; sync streams and row-level security read it.
	appointments: ['published', 'booking_meta', 'plan_withdrawn'],
	// Discriminator enforced against `parties.kind` via Composite FK `(tenant_id, party_id, kind)`.
	party_people: ['kind'],
	party_organizations: ['kind'],
	party_links: ['insurer_organization_id'],
};

export function isSyncedTable(name: string): name is SyncedTableName {
	return Object.hasOwn(syncedTables, name);
}

export const localRecordTables = { ...syncedTables, ...bookingTables };
export type LocalRecordTableName = keyof typeof localRecordTables;
export type LocalTableName = LocalRecordTableName | keyof typeof readOnlyColumns;
export const localTableNames: LocalTableName[] = [
	...(Object.keys(localRecordTables) as LocalRecordTableName[]),
	...(Object.keys(readOnlyColumns) as (keyof typeof readOnlyColumns)[]),
];
