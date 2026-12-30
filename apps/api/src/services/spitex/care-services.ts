import type { Tx } from '@clinks/db/scope';
import { isKlvCategory, orderOn } from '@clinks/domain/care-services';
import type { CareOrderId, PartyId } from '@clinks/domain/ids';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { ApiError, forbidden } from '../../errors.ts';

type Fields = Record<string, unknown>;

import { monthClosed, requireReason } from './care-months.ts';
import { guardOrder, ordersFor } from './care-orders.ts';
import { assertAccessibleVisit } from './visit-access.ts';

type Actor = { tenantId: string; userId: string; timeZone: string };
type Change = {
	stored: Fields | null;
	merged: Fields | null;
	id: string;
	patch: boolean;
};
type Decision = 'decide' | 'outside' | undefined;
type CarePolicy = (tx: Tx, scope: Actor, check: RoleCheck, change: Change) => Promise<Decision>;

const order: CarePolicy = async (tx, scope, check, change) => {
	if (!check.grants('spitex.write')) throw forbidden();
	if (!change.patch || change.stored) await guardOrder(tx, change.id as CareOrderId, change, scope.timeZone);
	return undefined;
};

const close: CarePolicy = async (tx, scope, _check, { stored, merged }) => {
	if (!merged) return undefined;
	if (stored) throw forbidden();
	await requireReason(tx, merged, scope.timeZone);
	return 'decide';
};

/** The first of the month a visit falls in, in the tenant's time zone; undefined for a visit that is not there. */
async function visitMonth(tx: Tx, appointmentId: unknown, timeZone: string) {
	if (typeof appointmentId !== 'string') return undefined;
	const row = await sql<{
		partyId: string;
		assigneeId: string | null;
		kind: string;
		published: boolean;
		month: string;
		day: string;
	}>`
		SELECT party_id, assignee_id, kind, published,
			to_char(starts_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
			to_char(date_trunc('month', starts_at AT TIME ZONE ${timeZone}), 'YYYY-MM-DD') AS month
		FROM appointments WHERE id = ${appointmentId}`.execute(tx);
	return row.rows[0];
}

const service: CarePolicy = async (tx, { userId, timeZone }, check, { stored, merged }) => {
	const actor = { planner: check.grants('spitex.write'), userId };
	for (const candidate of [stored, merged]) {
		if (!candidate) continue;
		if (!actor.planner && candidate.userId !== userId) throw forbidden();
		if (typeof candidate.category === 'string' && !isKlvCategory(candidate.category))
			throw new ApiError(400, 'error.validation', { category: 'error.validation' });
		const visit = await visitMonth(tx, candidate.appointmentId, timeZone);
		assertAccessibleVisit(visit, candidate.partyId, actor);
		if (await monthClosed(tx, candidate.partyId, visit.month)) throw new ApiError(409, 'error.ws.care.month_closed');
		// Keep a deliberate extra, even if the order contains the same item.
		if (candidate === merged && merged.outsideOrder === false) {
			const orders = await ordersFor(tx, visit.partyId);
			const order = orderOn(orders, visit.partyId as PartyId, visit.day);
			if (!order?.items.some((item) => item.category === merged.category && item.activity === merged.activity))
				return 'outside';
		}
	}
	return undefined;
};

const policies = { care_orders: order, care_months: close, visit_services: service };
export type CareTable = keyof typeof policies;

/** An order, the visit services and a close use the same client lock.
 * A reassignment protects both clients in deterministic order. */
export async function careWrite(
	tx: Tx,
	table: CareTable,
	op: { op: string; id: string },
	check: RoleCheck,
	scope: Actor,
	{ stored, merged }: { stored: Fields | null; merged: Fields },
) {
	const ids = new Set([stored?.partyId, merged.partyId].filter((value): value is string => typeof value === 'string'));
	for (const id of [...ids].sort())
		await sql`select pg_advisory_xact_lock(hashtextextended(${scope.tenantId + ':care:' + id},0))`.execute(tx);
	return policies[table](tx, scope, check, {
		stored,
		merged: op.op === 'DELETE' ? null : merged,
		patch: op.op === 'PATCH',
		id: op.id,
	});
}
