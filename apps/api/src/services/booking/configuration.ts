import { sql } from 'kysely';
import { type Tx } from '@clinks/db/scope';
import { withPermission } from '../permissions.ts';
import type { Services } from '../context.ts';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError } from '../../errors.ts';
import { therapists } from './catalog.ts';

export async function lockConfiguration(tx: Tx, tenantId: string) {
	await sql`select pg_advisory_xact_lock(hashtextextended(${'booking-config:' + tenantId},0))`.execute(tx);
}
export async function assertStaff(tx: Tx, ids: string[]) {
	if (!ids.length) return;
	const staff = await therapists(tx);
	if (!ids.every((id) => staff.some((s) => s.userId === id))) throw new ApiError(400, 'error.validation');
}

export function asBookingManager<T>(
	db: Services['db'],
	claims: AccessClaims,
	work: (tx: Tx, tenantId: string) => Promise<T>,
) {
	return withPermission(db, claims, 'booking.manage', (tx, scope) => work(tx, scope.tenantId));
}
