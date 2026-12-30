import type { Tx } from '@clinks/db/scope';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { ApiError, forbidden } from '../../errors.ts';

type Fields = Record<string, unknown>;

function canBillVisits(check: RoleCheck) {
	return (
		check.booked('spitex') &&
		check.grants('spitex.read') &&
		check.grants('calendar.read') &&
		check.booked('finance') &&
		check.grants('finance.read') &&
		check.grants('finance.write')
	);
}

function conflict() {
	return new ApiError(409, 'error.ws.invoice.visit_unavailable');
}

/** A snapshot can reference appointments later in the same import. It still has to match
 * the patient, but must not reserve historical visits again. Live drafts take locks in ID
 * order, then a new READ COMMITTED statement sees the previous writer's reservation. */
export async function checkInvoiceAppointments(
	tx: Tx,
	invoice: Fields,
	reservation: { check: RoleCheck; id: string } | null,
) {
	const ids = (invoice.appointmentIds as string[]).map((value) => value.toLowerCase());
	if (!ids.length) return;
	if (new Set(ids).size !== ids.length) throw conflict();
	const appointments = await tx
		.selectFrom('appointments')
		.select(['id', 'kind', 'partyId', 'status', 'billedInvoiceId'])
		.where('id', 'in', ids)
		.orderBy('id')
		.forUpdate()
		.execute();
	if (appointments.length !== ids.length) throw forbidden();
	if (appointments.some((row) => row.kind === 'physio' && row.partyId !== invoice.partyId))
		throw new ApiError(400, 'error.ws.invoice.recipient_mismatch');
	if (!reservation || invoice.kind !== 'invoice' || invoice.status === 'cancelled') return;
	const { check, id } = reservation;
	const visits = appointments.filter((row) => row.kind === 'spitex');
	if (!visits.length) return;
	if (!canBillVisits(check)) throw forbidden();
	if (
		visits.some(
			(row) =>
				row.status !== 'done' || row.partyId !== invoice.partyId || (row.billedInvoiceId && row.billedInvoiceId !== id),
		)
	)
		throw conflict();

	const visitIds = visits.map((row) => row.id);
	const proofs = await tx
		.selectFrom('visit_services')
		.select('appointmentId')
		.distinct()
		.where('appointmentId', 'in', visitIds)
		.where('partyId', '=', String(invoice.partyId))
		.execute();
	if (proofs.length !== visits.length) throw conflict();
	const other = await tx
		.selectFrom('invoices')
		.select('id')
		.where('kind', '=', 'invoice')
		.where('status', '!=', 'cancelled')
		.where('id', '!=', id)
		.where(
			sql<boolean>`exists (select 1 from jsonb_array_elements_text(appointment_ids) as entry(value)
            where lower(entry.value) = any(${visitIds}::text[]))`,
		)
		.executeTakeFirst();
	if (other) throw conflict();
}

/** The appointment update can arrive separately. A rejected upload must never
 * overwrite the calendar link with the losing device's invoice ID. */
export async function checkVisitInvoiceLink(tx: Tx, check: RoleCheck, visitId: string, visit: Fields) {
	if (!canBillVisits(check)) throw forbidden();
	if (!visit.billedInvoiceId) throw conflict();
	const invoice = await tx
		.selectFrom('invoices')
		.select(['appointmentIds', 'partyId', 'status', 'kind'])
		.where('id', '=', String(visit.billedInvoiceId))
		.executeTakeFirst();
	if (
		!invoice ||
		invoice.kind !== 'invoice' ||
		invoice.status === 'draft' ||
		invoice.status === 'cancelled' ||
		invoice.partyId !== visit.partyId ||
		!(invoice.appointmentIds as string[]).includes(visitId)
	)
		throw conflict();
}
