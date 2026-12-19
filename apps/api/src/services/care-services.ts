import { affectsClosedVisits } from '@clinks/domain/closed-care';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import {
	isKlvCategory,
	orderOn,
	monthSummary,
	needsReason,
	type CareOrderItem,
	type KlvCategory,
} from '@clinks/domain/care-services';
import type { AppointmentId, CareOrderId, PartyId } from '@clinks/domain/ids';
import type { RoleCheck } from '@clinks/domain/party-roles';
import type { Tx } from '@clinks/db/scope';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import { sql } from 'kysely';
import { ApiError, forbidden } from '../errors.ts';

type Fields = Record<string, unknown>;

export const careTables: ReadonlySet<SyncedTableName> = new Set(['visit_services', 'care_months', 'care_orders']);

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

async function monthClosed(tx: Tx, partyId: unknown, month: string) {
	if (typeof partyId !== 'string') return false;
	return !!(await tx
		.selectFrom('care_months')
		.select('id')
		.where('partyId', '=', partyId)
		.where('month', '=', month)
		.executeTakeFirst());
}

/**
 * Services of a visit: staff record only their own released visit's, planners (`spitex.write`) any; the client is the
 * visit's, and nothing changes in a month that is closed. A close needs a reason for uncovered visits or a total
 * exceeding the ordered minutes by more than five percent. Returns 'decide' when a month is closed, so the caller records who did.
 */
export async function careWrite(
	tx: Tx,
	table: SyncedTableName,
	op: { op: string; id: string },
	check: RoleCheck,
	scope: { tenantId: string; userId: string; timeZone: string },
	rows: { stored: Fields | null; merged: Fields },
): Promise<'decide' | 'outside' | undefined> {
	const { userId, timeZone } = scope;
	const { stored, merged } = rows;
	// A close and a new prescription must see each other even if they arrive from two devices.
	if (table === 'care_orders' || table === 'care_months') {
		const ids = [
			...new Set([stored?.partyId, merged.partyId].filter((value): value is string => typeof value === 'string')),
		].sort();
		for (const id of ids)
			await sql`select pg_advisory_xact_lock(hashtextextended(${scope.tenantId + ':care:' + id},0))`.execute(tx);
	}
	if (table === 'care_orders') {
		if (!check.grants('spitex.write')) throw forbidden();
		if (op.op !== 'PATCH' || stored)
			await guardOrder(tx, op.id as CareOrderId, { stored, merged: op.op === 'DELETE' ? null : merged }, timeZone);
		return undefined;
	}
	if (table === 'care_months') {
		if (op.op === 'DELETE') return undefined;
		if (stored) throw forbidden();
		await requireReason(tx, merged, timeZone);
		return 'decide';
	}
	const planner = check.grants('spitex.write');
	for (const candidate of [stored, op.op === 'DELETE' ? null : merged]) {
		if (!candidate) continue;
		if (!planner && candidate.userId !== userId) throw forbidden();
		if (typeof candidate.category === 'string' && !isKlvCategory(candidate.category))
			throw new ApiError(400, 'error.validation', { category: 'error.validation' });
		const visit = await visitMonth(tx, candidate.appointmentId, timeZone);
		// A visit the staff member cannot see is not theirs to record on.
		if (!visit && !planner) throw forbidden();
		if (!visit || visit.kind !== 'spitex' || visit.partyId !== candidate.partyId)
			throw new ApiError(400, 'error.validation', { appointmentId: 'error.validation' });
		if (!planner && (visit.assigneeId !== userId || !visit.published)) throw forbidden();
		if (await monthClosed(tx, candidate.partyId, visit.month)) throw new ApiError(409, 'error.ws.care.month_closed');
		// An explicit extra remains an extra even if its name matches an ordered item.
		if (candidate === merged && merged.outsideOrder === false) {
			const orders = await ordersFor(tx, visit.partyId);
			const order = orderOn(orders, visit.partyId as PartyId, visit.day);
			if (!order?.items.some((item) => item.category === merged.category && item.activity === merged.activity))
				return 'outside';
		}
	}
	return undefined;
}

async function requireReason(tx: Tx, month: Fields, timeZone: string) {
	if (typeof month.reason === 'string' && month.reason.trim()) return;
	const partyId = String(month.partyId);
	const orders = await ordersFor(tx, partyId);
	const rows = await sql<{ appointmentId: string; category: string; minutes: number; date: string }>`
		SELECT s.appointment_id AS "appointmentId", s.category, s.minutes,
			to_char(a.starts_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS "date"
		FROM visit_services s JOIN appointments a ON a.id = s.appointment_id
		WHERE s.party_id = ${partyId}`.execute(tx);
	const services = rows.rows
		.filter((s): s is typeof s & { category: KlvCategory } => isKlvCategory(s.category))
		.map((s) => ({ ...s, appointmentId: s.appointmentId as AppointmentId, partyId: partyId as PartyId }));
	const dates = new Map(services.map((s) => [s.appointmentId, s.date]));
	const [summary] = monthSummary(orders, services, dates, String(month.month));
	if (summary && needsReason(summary))
		throw new ApiError(422, 'error.ws.care.reason_required', { reason: 'error.ws.care.reason_required' });
}

async function ordersFor(tx: Tx, partyId: string) {
	return (
		await tx
			.selectFrom('care_orders')
			.select(['id', 'validFrom', 'validUntil', 'items'])
			.where('partyId', '=', partyId)
			.execute()
	).map((o) => ({
		id: o.id as CareOrderId,
		partyId: partyId as PartyId,
		validFrom: String(o.validFrom),
		validUntil: String(o.validUntil),
		items: o.items as CareOrderItem[],
	}));
}

async function guardOrder(
	tx: Tx,
	id: CareOrderId,
	{ stored, merged }: { stored: Fields | null; merged: Fields | null },
	timeZone: string,
) {
	const order = merged
		? workspaceSchemas.care_orders.safeParse({ referrerPartyId: null, assessedOn: null, ...merged })
		: null;
	if (order && !order.success) throw new ApiError(400, 'error.validation');
	const after = order ? { ...order.data, id, partyId: order.data.partyId as PartyId } : null;
	// A changed client must be checked on both sides. Scope and grants were checked in SyncService.
	const clients = new Set([stored?.partyId, after?.partyId]);
	for (const candidate of clients) {
		if (typeof candidate !== 'string') continue;
		const result = await sql<{ day: string }>`
   SELECT DISTINCT to_char(a.starts_at AT TIME ZONE ${timeZone},'YYYY-MM-DD') AS day
   FROM visit_services s JOIN appointments a ON a.id=s.appointment_id
   JOIN care_months c ON c.party_id=s.party_id AND c.month=date_trunc('month',a.starts_at AT TIME ZONE ${timeZone})::date
   WHERE s.party_id=${candidate}`.execute(tx);
		if (!result.rows.length) continue;
		const days = result.rows.map((r) => r.day);
		const orders = await ordersFor(tx, candidate);
		if (affectsClosedVisits(orders, candidate as PartyId, days, { id, after }))
			throw new ApiError(409, 'error.ws.care.month_closed');
	}
}
