import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';

/** Calendar writes take the same transaction lock in check_booking_calendar_conflict. */
export async function reserveStaff(tx: Tx, tenantId: string, staff: string[]) {
	for (const id of [...new Set(staff)].sort())
		await sql`select pg_advisory_xact_lock(hashtextextended(${tenantId + ':staff:' + id},0))`.execute(tx);
}
