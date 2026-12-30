import type { Tx } from '@clinks/db/scope';
import { isKlvCategory, monthSummary, needsReason, type KlvCategory } from '@clinks/domain/care-services';
import type { AppointmentId, PartyId } from '@clinks/domain/ids';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';

type Fields = Record<string, unknown>;

import { ordersFor } from './care-orders.ts';
export async function monthClosed(tx: Tx, partyId: unknown, month: string) {
	if (typeof partyId !== 'string') return false;
	return !!(await tx
		.selectFrom('care_months')
		.select('id')
		.where('partyId', '=', partyId)
		.where('month', '=', month)
		.executeTakeFirst());
}

export async function requireReason(tx: Tx, month: Fields, timeZone: string) {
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
