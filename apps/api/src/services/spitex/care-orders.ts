import { affectsClosedVisits } from '@clinks/domain/closed-care';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { type CareOrderItem } from '@clinks/domain/care-services';
import type { CareOrderId, PartyId } from '@clinks/domain/ids';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';

type Fields = Record<string, unknown>;

export async function ordersFor(tx: Tx, partyId: string) {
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

export async function guardOrder(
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
