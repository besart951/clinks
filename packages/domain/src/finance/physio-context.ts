import { emptyAddress } from '../shared/address.ts';
import { toContactable, type PartyAggregate } from '../contacts/party-contactable.ts';
import type { Prescription } from '../physio/physio.ts';
import { sessionCount, type PhysioBillingData } from './physio-billing.ts';
import type { Invoice, InvoiceLine } from './invoices.ts';

export type BillingInvoice = Pick<
	Invoice,
	| 'id'
	| 'partyId'
	| 'number'
	| 'issueDate'
	| 'dueDate'
	| 'lines'
	| 'payments'
	| 'serviceFrom'
	| 'serviceTo'
	| 'physioCase'
>;

/** Both storage adapters can preselect the prescription, but the counting rule belongs here. */
interface PriorBill {
	id: string;
	partyId: string;
	kind: string;
	status: string;
	lines: readonly InvoiceLine[];
	physioCase?: Invoice['physioCase'];
}

export interface PhysioContext {
	invoice: BillingInvoice;
	tenant: Pick<PhysioBillingData['practice'], 'name' | 'address' | 'iban' | 'qrIban'> & {
		invoiceSettings: { paymentTermDays: number };
	};
	settings: PhysioBillingData['settings'] | undefined;
	providers: PhysioBillingData['providers'];
	patient: PartyAggregate | null;
	insurer: PartyAggregate | null;
	prescription: Prescription | null;
	invoices: readonly PriorBill[];
}

export function earlierSessions(invoice: Pick<Invoice, 'id' | 'partyId' | 'physioCase'>, bills: readonly PriorBill[]) {
	const prescription = invoice.physioCase?.prescriptionId;
	if (!prescription) return 0;
	let total = 0;
	for (const bill of bills) {
		if (bill.id === invoice.id || bill.partyId !== invoice.partyId || bill.physioCase?.prescriptionId !== prescription)
			continue;
		if (bill.kind !== 'invoice' || bill.status === 'draft' || bill.status === 'cancelled') continue;
		total += sessionCount(bill.lines);
	}
	return total;
}

/** Shared projection for review, issue, generalInvoice XML and the reimbursement slip. */
export function physioContext(sources: PhysioContext): PhysioBillingData | null {
	const { invoice, tenant, settings } = sources;
	const patient = sources.patient?.party.id === invoice.partyId ? sources.patient : null;
	if (!invoice.physioCase) return null;
	const person = patient?.identity.kind === 'person' ? patient.identity.person : null;
	const prescriptionId = invoice.physioCase.prescriptionId;
	return {
		invoice: { ...invoice, physioCase: invoice.physioCase },
		practice: {
			name: tenant.name,
			address: tenant.address,
			iban: tenant.iban,
			qrIban: tenant.qrIban,
			paymentTermDays: tenant.invoiceSettings.paymentTermDays,
		},
		settings: { canton: settings?.canton ?? null, gln: settings?.gln ?? '', zsr: settings?.zsr ?? '' },

		providers: sources.providers,
		patient: {
			firstName: person?.firstName ?? patient?.party.displayName ?? '',
			lastName: person?.lastName ?? '',
			salutation: person?.salutation ?? '',
			birthday: person?.birthday ?? null,
			address: patient ? (toContactable(patient, 'billing').address ?? emptyAddress()) : emptyAddress(),
			ahvNumber: patient?.facets.patient?.ahvNumber ?? '',
			insuranceNumber: patient?.facets.patient?.insuranceNumber ?? '',
		},
		insurer: sources.insurer
			? {
					name: sources.insurer.party.displayName,
					address: toContactable(sources.insurer, 'billing').address ?? emptyAddress(),
				}
			: null,
		prescription:
			sources.prescription?.partyId === invoice.partyId && sources.prescription.id === prescriptionId
				? sources.prescription
				: null,

		sessionsBefore: earlierSessions(invoice, sources.invoices),
	};
}
