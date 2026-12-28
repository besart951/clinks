import { emptyAddress } from '@clinks/domain/address';
import type { PartyId, PrescriptionId, UserId } from '@clinks/domain/ids';
import { toContactable } from '@clinks/domain/party-contactable';
import {
	blocksIssuing,
	checkPhysioInvoice,
	physioCheckInput,
	sessionCount,
	type PhysioBillingData,
} from '@clinks/domain/physio-billing';
import type { Invoice } from '@clinks/domain/invoices';
import type { PhysioTariff, Prescription } from '@clinks/domain/physio';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { ApiError } from '../errors.ts';
import { loadPartyAggregate, loadPartyAggregates } from './party-loader.ts';

/**
 * Loads what the check, the generalInvoice XML and the Rückforderungsbeleg need of a physio invoice: practice,
 * therapists, patient, insurer, prescription and the sessions already billed on it. Null for other invoices.
 */
export async function loadPhysioBilling(
	tx: Tx,
	tenantId: string,
	invoice: Pick<
		Invoice,
		| 'id'
		| 'number'
		| 'issueDate'
		| 'dueDate'
		| 'lines'
		| 'payments'
		| 'serviceFrom'
		| 'serviceTo'
		| 'partyId'
		| 'physioCase'
	>,
): Promise<PhysioBillingData | null> {
	const physioCase = invoice.physioCase;
	if (!physioCase) return null;
	const [tenant, settings, employees, aggregate, prescriptionRow, others] = await Promise.all([
		tx
			.selectFrom('tenants')
			.select(['name', 'address', 'iban', 'qrIban', 'invoiceSettings'])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow(),
		tx.selectFrom('physio_tariff_settings').selectAll().executeTakeFirst(),
		tx
			.selectFrom('employee_facets as e')
			.innerJoin('users as u', 'u.id', 'e.userId')
			.select(['e.userId', 'e.gln', 'e.zsr', 'u.firstName', 'u.lastName'])
			.execute(),
		loadPartyAggregate(tx, invoice.partyId),
		physioCase.prescriptionId
			? tx
					.selectFrom('prescriptions')
					.selectAll()
					.where('id', '=', physioCase.prescriptionId)
					.where('partyId', '=', invoice.partyId)
					.executeTakeFirst()
			: undefined,
		physioCase.prescriptionId
			? tx
					.selectFrom('invoices')
					.select(['lines'])
					.where('id', '!=', invoice.id)
					.where('partyId', '=', invoice.partyId)
					// Billed: issued and not cancelled; drafts bill nothing yet.
					.where('status', 'not in', ['draft', 'cancelled'])
					.where('kind', '=', 'invoice')
					.where(sql<string>`physio_case->>'prescriptionId'`, '=', physioCase.prescriptionId)
					.execute()
			: [],
	]);
	const links = aggregate
		? await tx.selectFrom('party_links').selectAll().where('partyId', '=', invoice.partyId).execute()
		: [];
	const insurerId = links.find((link) => link.kind === 'insurer')?.linkedPartyId as PartyId | undefined;
	const insurer = insurerId ? (await loadPartyAggregates(tx, [insurerId])).get(insurerId) : undefined;
	const person = aggregate?.identity.kind === 'person' ? aggregate.identity.person : null;
	const patientFacet = aggregate?.facets.patient;
	const prescription: Prescription | null = prescriptionRow
		? {
				id: prescriptionRow.id as PrescriptionId,
				tenantId: prescriptionRow.tenantId as never,
				revision: prescriptionRow.revision,
				createdAt: String(prescriptionRow.createdAt),
				updatedAt: String(prescriptionRow.updatedAt),
				partyId: prescriptionRow.partyId as never,
				doctor: prescriptionRow.doctor,
				diagnosis: prescriptionRow.diagnosis,
				tariff: prescriptionRow.tariff as PhysioTariff,
				sessionsPrescribed: prescriptionRow.sessionsPrescribed,
				issuedOn: prescriptionRow.issuedOn,
				validUntil: prescriptionRow.validUntil,
			}
		: null;
	return {
		invoice: { ...invoice, physioCase },
		practice: {
			name: tenant.name,
			address: tenant.address,
			iban: tenant.iban,
			qrIban: tenant.qrIban,
			paymentTermDays: tenant.invoiceSettings.paymentTermDays,
		},
		settings: { canton: settings?.canton ?? null, gln: settings?.gln ?? '', zsr: settings?.zsr ?? '' },
		providers: employees.map((row) => ({
			userId: row.userId as UserId,
			firstName: row.firstName,
			lastName: row.lastName,
			gln: row.gln,
			zsr: row.zsr,
		})),
		patient: {
			firstName: person?.firstName ?? aggregate?.party.displayName ?? '',
			lastName: person?.lastName ?? '',
			salutation: person?.salutation ?? '',
			birthday: person?.birthday ?? null,
			address: aggregate ? (toContactable(aggregate, 'billing').address ?? emptyAddress()) : emptyAddress(),
			ahvNumber: patientFacet?.ahvNumber ?? '',
			insuranceNumber: patientFacet?.insuranceNumber ?? '',
		},
		insurer: insurer
			? { name: insurer.party.displayName, address: toContactable(insurer, 'billing').address ?? emptyAddress() }
			: null,
		prescription,
		sessionsBefore: others.reduce((total, row) => total + sessionCount(row.lines), 0),
	};
}

/** An invoice with errors in the check is not issued (the app shows them before; the server holds the rule). */
export async function assertPhysioIssuable(tx: Tx, tenantId: string, invoice: Parameters<typeof loadPhysioBilling>[2]) {
	const data = await loadPhysioBilling(tx, tenantId, invoice);
	if (data && blocksIssuing(checkPhysioInvoice(physioCheckInput(data))))
		throw new ApiError(422, 'error.ws.physio.issue_blocked');
}

/** Tiers payant goes to the insurer through an intermediary, which CLinks does not have yet. */
export function assertSendable(invoice: Pick<Invoice, 'physioCase'>) {
	if (invoice.physioCase?.billingMode === 'tiers_payant')
		throw new ApiError(409, 'error.ws.physio.intermediary_needed');
}
