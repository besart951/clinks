import type { PartyId, PrescriptionId, UserId } from '@clinks/domain/ids';
import {
	blocksIssuing,
	checkPhysioInvoice,
	physioCheckInput,
	type PhysioBillingData,
} from '@clinks/domain/physio-billing';
import type { PhysioTariff, Prescription } from '@clinks/domain/physio';
import type { Tx } from '@clinks/db/scope';
import { physioContext, type BillingInvoice } from '@clinks/domain/physio-context';
import { tenantMeta } from '../row-meta.ts';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';
import { loadPartyAggregates } from '../parties/aggregate.ts';

async function billingParties(tx: Tx, partyId: PartyId) {
	const link = await tx
		.selectFrom('party_links')
		.select('linkedPartyId')
		.where('partyId', '=', partyId)
		.where('kind', '=', 'insurer')
		.executeTakeFirst();
	const insurerId = link?.linkedPartyId as PartyId | undefined;
	const parties = await loadPartyAggregates(tx, insurerId ? [partyId, insurerId] : [partyId]);
	return { patient: parties.get(partyId) ?? null, insurer: insurerId ? (parties.get(insurerId) ?? null) : null };
}

async function prescriptionFor(tx: Tx, partyId: PartyId, id: PrescriptionId): Promise<Prescription | null> {
	const row = await tx
		.selectFrom('prescriptions')
		.selectAll()
		.where('id', '=', id)
		.where('partyId', '=', partyId)
		.executeTakeFirst();
	if (!row) return null;
	return { ...row, ...tenantMeta<PrescriptionId>(row), partyId, tariff: row.tariff as PhysioTariff };
}

async function providersFor(tx: Tx) {
	const rows = await tx
		.selectFrom('employee_facets as e')
		.innerJoin('users as u', 'u.id', 'e.userId')
		.select(['e.userId', 'e.gln', 'e.zsr', 'u.firstName', 'u.lastName'])
		.execute();
	return rows.map((row) => ({ ...row, userId: row.userId as UserId }));
}

function billsFor(tx: Tx, partyId: PartyId, id: PrescriptionId) {
	return tx
		.selectFrom('invoices')
		.select(['id', 'partyId', 'kind', 'status', 'physioCase', 'lines'])
		.where('partyId', '=', partyId)
		.where(sql<string>`physio_case->>'prescriptionId'`, '=', id)
		.execute();
}

/** All input comes from the caller's scoped transaction, including the linked insurer. */
export async function loadPhysioBilling(
	tx: Tx,
	tenantId: string,
	invoice: BillingInvoice,
): Promise<PhysioBillingData | null> {
	if (!invoice.physioCase) return null;
	const { prescriptionId } = invoice.physioCase;
	const [tenant, settings, providers, parties, prescription, invoices] = await Promise.all([
		tx
			.selectFrom('tenants')
			.select(['name', 'address', 'iban', 'qrIban', 'invoiceSettings'])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow(),
		tx.selectFrom('physio_tariff_settings').select(['canton', 'gln', 'zsr']).executeTakeFirst(),
		providersFor(tx),
		billingParties(tx, invoice.partyId),
		prescriptionId ? prescriptionFor(tx, invoice.partyId, prescriptionId) : null,
		prescriptionId ? billsFor(tx, invoice.partyId, prescriptionId) : [],
	]);
	return physioContext({ invoice, tenant, settings, providers, ...parties, prescription, invoices });
}

/** An invoice with errors in the check is not issued (the app shows them before; the server holds the rule). */
export async function assertPhysioIssuable(tx: Tx, tenantId: string, invoice: BillingInvoice) {
	const data = await loadPhysioBilling(tx, tenantId, invoice);
	if (data && blocksIssuing(checkPhysioInvoice(physioCheckInput(data))))
		throw new ApiError(422, 'error.ws.physio.issue_blocked');
}
